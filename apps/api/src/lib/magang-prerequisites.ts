import { eq } from "drizzle-orm";
import { db } from "../db";
import {
	academicData,
	crmData,
	financeData,
	internshipData,
	pmbData,
	students,
} from "../db/schema";
import { notifyStudent } from "../modules/notifications/notify.service";
import { recordGraduationStatusAudit } from "./audit.service";
import { getInternshipChecks, internshipStatusFor } from "./internship-rules";
import { notifyChange } from "./realtime";

/**
 * Prasyarat mahasiswa diproses Panel Magang:
 * ACC PMB + ACC CRM + ACC Akademik + Finance sebagian (Registrasi & SPP Semester 1 lunas).
 * Termin Kontrak/Suhan & Keberangkatan dibayar selama proses magang, jadi bukan prasyarat.
 *
 * Cermin di web: getMagangPrerequisites (apps/web/src/utils/panel-logic.ts).
 */
export interface MagangPrereqInput {
	pmb?: { isAcc?: boolean | null } | null;
	crm?: { isAcc?: boolean | null } | null;
	academic?: { isAcc?: boolean | null } | null;
	finance?: {
		registrasiStatus?: boolean | null;
		metodePembayaran?: string | null;
		talanganTipe?: string | null;
		mandiriSemesterStatus?: boolean | null;
		t1SemesterStatus?: boolean | null;
	} | null;
}

export interface MagangPrerequisites {
	items: { key: string; label: string; ok: boolean }[];
	ok: boolean;
	missing: string[];
}

/** SPP Semester 1 lunas — aturan sama dengan ACC Finance (routes/student/finance.ts). */
export function isSemester1Paid(f: MagangPrereqInput["finance"]): boolean {
	const isTalangan = f?.metodePembayaran === "dana_talangan";
	if (isTalangan) {
		return (
			f?.talanganTipe === "1_tahap" ||
			Boolean(f?.t1SemesterStatus || f?.mandiriSemesterStatus)
		);
	}
	return Boolean(f?.mandiriSemesterStatus);
}

export function computeMagangPrerequisites(
	input: MagangPrereqInput,
): MagangPrerequisites {
	const items = [
		{ key: "pmb", label: "ACC PMB", ok: Boolean(input.pmb?.isAcc) },
		{ key: "crm", label: "ACC CRM", ok: Boolean(input.crm?.isAcc) },
		{
			key: "akademik",
			label: "ACC Akademik",
			ok: Boolean(input.academic?.isAcc),
		},
		{
			key: "registrasi",
			label: "Registrasi lunas",
			ok: Boolean(input.finance?.registrasiStatus),
		},
		{
			key: "spp1",
			label: "SPP Semester 1 lunas",
			ok: isSemester1Paid(input.finance),
		},
	];
	const missing = items.filter((i) => !i.ok).map((i) => i.label);
	return { items, ok: missing.length === 0, missing };
}

export async function getMagangPrerequisites(
	studentId: number,
): Promise<MagangPrerequisites> {
	const [pmb, crm, academic, finance] = await Promise.all([
		db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, studentId),
			columns: { isAcc: true },
		}),
		db.query.crmData.findFirst({
			where: eq(crmData.studentId, studentId),
			columns: { isAcc: true },
		}),
		db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
			columns: { isAcc: true },
		}),
		db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
			columns: {
				registrasiStatus: true,
				metodePembayaran: true,
				talanganTipe: true,
				mandiriSemesterStatus: true,
				t1SemesterStatus: true,
			},
		}),
	]);
	return computeMagangPrerequisites({ pmb, crm, academic, finance });
}

/**
 * ACC Magang (siap berangkat) hanya berlaku selama prasyarat dan checklist
 * keberangkatan tetap terpenuhi. Dipanggil setelah data panel lain berubah
 * (ACC PMB/CRM/Akademik dibatalkan, pembayaran dikoreksi); bila salah satu
 * gugur, ACC dicabut dan dicatat. Aman dipanggil berulang.
 */
export async function reconcileInternshipAcc(
	studentId: number,
	context: { user?: unknown; request?: Request } = {},
): Promise<boolean> {
	const current = await db.query.internshipData.findFirst({
		where: eq(internshipData.studentId, studentId),
		columns: { isAcc: true },
	});
	if (!current?.isAcc) return false;

	const prereq = await getMagangPrerequisites(studentId);
	const [student, pmb] = await Promise.all([
		db.query.students.findFirst({
			where: eq(students.id, studentId),
			columns: { destinationCountry: true },
		}),
		db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, studentId),
			columns: { isGapYear: true },
		}),
	]);

	const revoked = await db.transaction(async (tx) => {
		const [row] = await tx
			.select()
			.from(internshipData)
			.where(eq(internshipData.studentId, studentId))
			.for("update");
		if (!row?.isAcc) return null;
		const checks = getInternshipChecks(
			row,
			Boolean(pmb?.isGapYear),
			student?.destinationCountry,
		);
		if (prereq.ok && checks.isAllCompleted) return null;
		const status = internshipStatusFor(false, checks.completed, checks.total);
		await tx
			.update(internshipData)
			.set({ isAcc: false, accAt: null, accBy: null, status })
			.where(eq(internshipData.studentId, studentId));
		return { before: row.status, status, checks };
	});
	if (!revoked) return false;

	const reasons = [
		...prereq.missing,
		...(revoked.checks.isAllCompleted
			? []
			: [
					`checklist keberangkatan ${revoked.checks.completed}/${revoked.checks.total}`,
				]),
	];
	await recordGraduationStatusAudit({
		...(context.user
			? { user: context.user as never }
			: { userId: null, actorName: "Sistem", actorRole: "system" }),
		studentId,
		panel: "magang",
		action: "INTERNSHIP_ACC_REVOKED",
		entity: "internship_data",
		entityId: studentId,
		targetLabel: "Persetujuan (ACC) Panel Magang",
		beforeData: { isAcc: true, status: revoked.before ?? null },
		afterData: { isAcc: false, status: revoked.status, missing: reasons },
		summary: `ACC Magang dicabut otomatis: syarat tidak terpenuhi lagi (${reasons.join(", ")})`,
		request: context.request,
	});
	// M3: pencabutan otomatis tetap berjalan, mahasiswa diberi tahu alasannya
	await notifyStudent(studentId, {
		title: "ACC Magang dicabut otomatis",
		body: `Syarat keberangkatan belum terpenuhi lagi: ${reasons.join(", ")}.`,
		link: "/mahasiswa/panel/magang",
	});
	notifyChange("internship", studentId);
	return true;
}
