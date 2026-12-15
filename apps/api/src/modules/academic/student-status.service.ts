/**
 * Status mahasiswa di luar jalur normal (AKD-180 s.d. AKD-197) sesuai prototipe
 * alur akademik Bab 17–18.
 *
 * Alur:
 *   Cuti:               mahasiswa → PA (pertimbangan) → Akademik (setuju/tolak)
 *   Aktif kembali:      mahasiswa → Akademik
 *   Mengundurkan diri:  mahasiswa (+ persetujuan ortu/wali) → Akademik (cek bebas
 *                       tanggungan) → Direksi
 *   DO:                 Akademik (usulan + bukti, setelah surat peringatan) → Direksi
 */
import { and, desc, eq, inArray, lt, ne, notInArray, sql } from "drizzle-orm";
import { db } from "../../db";
import {
	academicTerms,
	auditLogs,
	financeCustomFields,
	studentSemesterRegistrations,
	studentStatusRequests,
	students,
	studentWarnings,
} from "../../db/schema";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { getUserRoles, hasRole } from "../../lib/permissions";
import { notifyStudent } from "../notifications/notify.service";
import { getActiveAcademicTerm } from "./curriculum.service";
import { todayIso } from "./krs.service";

// Peran yang memutuskan DO & pengunduran diri. Belum ada peran "direksi" di
// sistem; keputusan user 1 Des 2026: pakai peran Evaluator (tampil "Direksi") + Superadmin.
export const DIREKSI_ROLES = ["superadmin", "evaluator"];
export const MAX_LEAVE_SEMESTERS = 2;
// AKD-185: batas lama studi (D3, 6 semester normal). Semester cuti tidak dihitung.
// shortcut: konstanta untuk semua kurikulum; jadikan kolom kurikulum bila kampus
// ingin batas berbeda per program, dan konfirmasi angkanya ke kampus.
export const MAX_STUDY_SEMESTERS = 10;

export type StatusRequestType =
	| "cuti"
	| "aktif_kembali"
	| "mengundurkan_diri"
	| "dropout";

export class StatusRequestError extends Error {
	constructor(
		message: string,
		public status = 400,
	) {
		super(message);
		this.name = "StatusRequestError";
	}
}

type Actor = { id: number; username: string; role: string; roles?: string[] };

async function audit(
	actorId: number,
	studentId: number,
	action: string,
	details: object,
) {
	await db.insert(auditLogs).values({
		userId: actorId,
		action,
		entity: "students",
		entityId: studentId,
		details,
	});
}

/** Total semester cuti yang sudah disetujui. */
async function approvedLeaveSemesters(studentId: number) {
	const rows = await db.query.studentStatusRequests.findMany({
		where: and(
			eq(studentStatusRequests.studentId, studentId),
			eq(studentStatusRequests.type, "cuti"),
			eq(studentStatusRequests.status, "disetujui"),
		),
		columns: { semesters: true },
	});
	return rows.reduce((sum, r) => sum + (r.semesters || 1), 0);
}

/** Mahasiswa mengajukan cuti / aktif kembali / mengundurkan diri (AKD-181, 186, 193). */
export async function submitStudentRequest(params: {
	studentId: number;
	actorId: number;
	type: Exclude<StatusRequestType, "dropout">;
	reason: string;
	semesters?: number;
	parentConsent?: string;
}) {
	const { studentId, actorId, type, reason } = params;
	const student = await db.query.students.findFirst({
		where: eq(students.id, studentId),
	});
	if (!student)
		throw new StatusRequestError("Data mahasiswa tidak ditemukan", 404);
	if (!reason.trim()) throw new StatusRequestError("Alasan wajib diisi.");

	const open = await db.query.studentStatusRequests.findFirst({
		where: and(
			eq(studentStatusRequests.studentId, studentId),
			inArray(studentStatusRequests.status, [
				"menunggu_pa",
				"menunggu_akademik",
				"menunggu_direksi",
			]),
		),
	});
	if (open) {
		throw new StatusRequestError(
			"Masih ada pengajuan yang sedang diproses. Tunggu keputusannya dulu.",
		);
	}

	const term = await getActiveAcademicTerm();
	const today = todayIso();
	let status = "menunggu_akademik";
	let semesters: number | null = null;

	if (type === "cuti") {
		if (student.studentStatus !== "aktif") {
			throw new StatusRequestError(
				"Cuti hanya bisa diajukan oleh mahasiswa aktif.",
			);
		}
		if ((student.currentSemester || 1) <= 1) {
			throw new StatusRequestError("Cuti tidak bisa diambil di Semester 1.");
		}
		semesters = Math.max(
			1,
			Math.min(MAX_LEAVE_SEMESTERS, params.semesters || 1),
		);
		const used = await approvedLeaveSemesters(studentId);
		if (used + semesters > MAX_LEAVE_SEMESTERS) {
			throw new StatusRequestError(
				`Batas cuti ${MAX_LEAVE_SEMESTERS} semester selama masa kuliah. Sudah terpakai ${used} semester.`,
			);
		}
		// Diajukan sebelum masa KRS dibuka
		if (term?.krsStartDate && today >= term.krsStartDate) {
			throw new StatusRequestError(
				`Cuti harus diajukan sebelum masa KRS dibuka (${term.krsStartDate}).`,
			);
		}
		status = "menunggu_pa";
	}

	if (type === "aktif_kembali") {
		if (student.studentStatus !== "cuti") {
			throw new StatusRequestError(
				"Aktif kembali hanya untuk mahasiswa yang sedang cuti.",
			);
		}
		if (term?.krsStartDate && today >= term.krsStartDate) {
			throw new StatusRequestError(
				`Aktif kembali harus diajukan sebelum masa KRS dibuka (${term.krsStartDate}).`,
			);
		}
	}

	if (type === "mengundurkan_diri") {
		if (!params.parentConsent?.trim()) {
			throw new StatusRequestError(
				"Tuliskan nama dan hubungan orang tua/wali yang menyetujui pengunduran diri.",
			);
		}
	}

	const [created] = await db
		.insert(studentStatusRequests)
		.values({
			studentId,
			type,
			status,
			reason: reason.trim(),
			semesters,
			parentConsent: params.parentConsent?.trim() || null,
			termId: term?.id ?? null,
			createdBy: actorId,
		})
		.returning();
	return created;
}

/** Akademik mengusulkan DO dengan alasan & bukti (AKD-192). */
export async function proposeDropout(params: {
	studentId: number;
	actor: Actor;
	reason: string;
	evidence: string;
}) {
	const { studentId, actor, reason, evidence } = params;
	if (!hasRole(actor, "akademik", "superadmin")) {
		throw new StatusRequestError("Forbidden", 403);
	}
	if (!reason.trim() || !evidence.trim()) {
		throw new StatusRequestError("Alasan dan bukti usulan DO wajib diisi.");
	}
	const warnings = await db.query.studentWarnings.findMany({
		where: eq(studentWarnings.studentId, studentId),
	});
	if (warnings.length === 0) {
		throw new StatusRequestError(
			"Beri surat peringatan terlebih dahulu sebelum mengusulkan DO.",
		);
	}
	const [created] = await db
		.insert(studentStatusRequests)
		.values({
			studentId,
			type: "dropout",
			status: "menunggu_direksi",
			reason: reason.trim(),
			evidence: evidence.trim(),
			akademikBy: actor.id,
			akademikAt: new Date(),
			createdBy: actor.id,
		})
		.returning();
	await audit(actor.id, studentId, "DO_PROPOSED", { requestId: created.id });
	return created;
}

/** Terapkan keputusan akhir ke status mahasiswa. */
async function applyApproval(
	request: typeof studentStatusRequests.$inferSelect,
	actorId: number,
) {
	const studentId = request.studentId;
	if (request.type === "cuti") {
		await db
			.update(students)
			.set({ studentStatus: "cuti", updatedAt: new Date() })
			.where(eq(students.id, studentId));
	} else if (request.type === "aktif_kembali") {
		await db
			.update(students)
			.set({ studentStatus: "aktif", updatedAt: new Date() })
			.where(eq(students.id, studentId));
	} else {
		// Mengundurkan diri / DO: arsip & akun ditutup (login ditolak oleh status)
		await db
			.update(students)
			.set({
				studentStatus:
					request.type === "dropout" ? "dropout" : "mengundurkan_diri",
				isArchived: true,
				updatedAt: new Date(),
			})
			.where(eq(students.id, studentId));
	}
	await audit(
		actorId,
		studentId,
		`STATUS_${request.type.toUpperCase()}_APPROVED`,
		{
			requestId: request.id,
		},
	);
}

async function loadRequest(id: number) {
	const request = await db.query.studentStatusRequests.findFirst({
		where: eq(studentStatusRequests.id, id),
	});
	if (!request) throw new StatusRequestError("Pengajuan tidak ditemukan", 404);
	return request;
}

/** PA memberi pertimbangan atas pengajuan cuti (AKD-182). */
export async function paReview(params: {
	requestId: number;
	actor: Actor;
	recommendation: "setuju" | "tidak_setuju";
	note?: string;
}) {
	const request = await loadRequest(params.requestId);
	if (request.status !== "menunggu_pa") {
		throw new StatusRequestError(
			"Pengajuan ini tidak menunggu pertimbangan PA.",
		);
	}
	const student = await db.query.students.findFirst({
		where: eq(students.id, request.studentId),
		columns: { paId: true },
	});
	const roles = getUserRoles(params.actor);
	const isPrivileged =
		roles.includes("akademik") || roles.includes("superadmin");
	if (!isPrivileged && student?.paId !== params.actor.id) {
		throw new StatusRequestError("Mahasiswa ini bukan bimbingan Anda", 403);
	}
	const [updated] = await db
		.update(studentStatusRequests)
		.set({
			paRecommendation: params.recommendation,
			paNote: params.note?.trim() || null,
			paBy: params.actor.id,
			paAt: new Date(),
			status: "menunggu_akademik",
			updatedAt: new Date(),
		})
		.where(eq(studentStatusRequests.id, request.id))
		.returning();
	return updated;
}

/**
 * Keputusan Bagian Akademik (AKD-183, 184, 186, 194, 195).
 * Cuti & aktif kembali diputuskan Akademik. Pengunduran diri diteruskan ke
 * Direksi setelah bebas tanggungan dicek.
 */
/** Notifikasi keputusan akhir untuk pengajuan yang dibuat mahasiswa sendiri. */
const OWN_REQUEST_LABEL: Record<string, string> = {
	cuti: "Pengajuan cuti",
	aktif_kembali: "Pengajuan aktif kembali",
	mengundurkan_diri: "Pengajuan pengunduran diri",
};
async function notifyDecision(
	request: { studentId: number; type: string },
	approved: boolean,
	note?: string | null,
) {
	const label = OWN_REQUEST_LABEL[request.type];
	if (!label) return; // usulan DO dari staf tidak dikirim otomatis
	await notifyStudent(request.studentId, {
		title: `${label} ${approved ? "disetujui" : "ditolak"}`,
		body: note?.trim() || undefined,
		link: "/mahasiswa/kuliah#pengajuan",
	});
}

export async function akademikDecision(params: {
	requestId: number;
	actor: Actor;
	decision: "approve" | "reject";
	note?: string;
	fee?: number;
	clearanceFinance?: boolean;
	clearanceItems?: boolean;
}) {
	const { actor, decision } = params;
	if (!hasRole(actor, "akademik", "superadmin")) {
		throw new StatusRequestError("Forbidden", 403);
	}
	const request = await loadRequest(params.requestId);
	if (request.status !== "menunggu_akademik") {
		throw new StatusRequestError(
			"Pengajuan ini tidak menunggu keputusan Akademik.",
		);
	}
	if (decision === "reject") {
		if (!params.note?.trim())
			throw new StatusRequestError("Tulis alasan penolakan.");
		const [updated] = await db
			.update(studentStatusRequests)
			.set({
				status: "ditolak",
				decisionNote: params.note.trim(),
				decidedBy: actor.id,
				decidedAt: new Date(),
				akademikBy: actor.id,
				akademikAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(studentStatusRequests.id, request.id))
			.returning();
		await notifyDecision(request, false, params.note);
		return updated;
	}

	if (request.type === "mengundurkan_diri") {
		// Bebas tanggungan dicek Bagian Akademik (AKD-194): tidak ada tunggakan
		// biaya di Keuangan & barang/buku pinjaman sudah dikembalikan.
		if (!params.clearanceFinance || !params.clearanceItems) {
			throw new StatusRequestError(
				"Centang bebas tanggungan: tidak ada tunggakan biaya dan semua pinjaman (barang/buku) sudah dikembalikan.",
			);
		}
		const [updated] = await db
			.update(studentStatusRequests)
			.set({
				status: "menunggu_direksi",
				clearanceFinance: true,
				clearanceItems: true,
				akademikNote: params.note?.trim() || null,
				akademikBy: actor.id,
				akademikAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(studentStatusRequests.id, request.id))
			.returning();
		return updated;
	}

	const [updated] = await db
		.update(studentStatusRequests)
		.set({
			status: "disetujui",
			fee: request.type === "cuti" ? (params.fee ?? null) : null,
			decisionNote: params.note?.trim() || null,
			decidedBy: actor.id,
			decidedAt: new Date(),
			akademikBy: actor.id,
			akademikAt: new Date(),
			updatedAt: new Date(),
		})
		.where(eq(studentStatusRequests.id, request.id))
		.returning();
	await applyApproval(updated, actor.id);
	await notifyDecision(request, true, params.note);
	// AKD-184: biaya cuti yang diisi Akademik otomatis jadi tagihan di Keuangan
	// (Biaya Tambahan, belum lunas), tampil di panel Keuangan & akun mahasiswa.
	if (request.type === "cuti" && params.fee && params.fee > 0) {
		await db.insert(financeCustomFields).values({
			studentId: request.studentId,
			fieldType: "biaya_tambahan",
			label: `Biaya cuti (${request.semesters || 1} semester)`,
			nominal: params.fee,
			status: false,
			notes: `Pengajuan cuti #${request.id}`,
		});
		await Promise.all([
			cacheDel(`cache:student:${request.studentId}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
		]);
	}
	return updated;
}

/** Keputusan Direksi untuk DO & pengunduran diri (AKD-192, 195). */
export async function direksiDecision(params: {
	requestId: number;
	actor: Actor;
	decision: "approve" | "reject";
	note?: string;
}) {
	const { actor, decision } = params;
	if (!hasRole(actor, ...DIREKSI_ROLES)) {
		throw new StatusRequestError("Forbidden", 403);
	}
	const request = await loadRequest(params.requestId);
	if (request.status !== "menunggu_direksi") {
		throw new StatusRequestError(
			"Pengajuan ini tidak menunggu keputusan Direksi.",
		);
	}
	if (decision === "reject" && !params.note?.trim()) {
		throw new StatusRequestError("Tulis alasan penolakan.");
	}
	const [updated] = await db
		.update(studentStatusRequests)
		.set({
			status: decision === "approve" ? "disetujui" : "ditolak",
			decisionNote: params.note?.trim() || null,
			decidedBy: actor.id,
			decidedAt: new Date(),
			updatedAt: new Date(),
		})
		.where(eq(studentStatusRequests.id, request.id))
		.returning();
	if (decision === "approve") await applyApproval(updated, actor.id);
	await notifyDecision(request, decision === "approve", params.note);
	return updated;
}

/** Tandai sudah dilaporkan ke PDDIKTI (AKD-197). */
export async function markPddiktiReported(requestId: number, actor: Actor) {
	if (!hasRole(actor, "akademik", "superadmin")) {
		throw new StatusRequestError("Forbidden", 403);
	}
	const [updated] = await db
		.update(studentStatusRequests)
		.set({ pddiktiReported: true, updatedAt: new Date() })
		.where(eq(studentStatusRequests.id, requestId))
		.returning();
	return updated;
}

/** Daftar pengajuan sesuai peran yang membuka. */
export async function listRequests(actor: Actor, scope?: string) {
	const roles = getUserRoles(actor);
	const isAkademik = roles.includes("akademik") || roles.includes("superadmin");
	const isDireksi = roles.some((r) => DIREKSI_ROLES.includes(r));

	const rows = await db
		.select({
			request: studentStatusRequests,
			student: {
				id: students.id,
				name: students.name,
				nim: students.nim,
				cohort: students.cohort,
				currentSemester: students.currentSemester,
				studentStatus: students.studentStatus,
				paId: students.paId,
			},
		})
		.from(studentStatusRequests)
		.innerJoin(students, eq(students.id, studentStatusRequests.studentId))
		.orderBy(desc(studentStatusRequests.createdAt));

	return rows.filter((r) => {
		const st = r.request.status;
		if (scope === "riwayat") return isAkademik;
		if (st === "menunggu_pa") return isAkademik || r.student.paId === actor.id;
		if (st === "menunggu_akademik") return isAkademik;
		if (st === "menunggu_direksi") return isAkademik || isDireksi;
		// Selesai: Akademik melihat yang perlu dilapor ke PDDIKTI
		return (
			isAkademik &&
			st === "disetujui" &&
			(r.request.type === "dropout" ||
				r.request.type === "mengundurkan_diri") &&
			!r.request.pddiktiReported
		);
	});
}

/** Pengajuan milik seorang mahasiswa (untuk akunnya). */
export async function listOwnRequests(studentId: number) {
	return db.query.studentStatusRequests.findMany({
		where: eq(studentStatusRequests.studentId, studentId),
		orderBy: [desc(studentStatusRequests.createdAt)],
	});
}

/**
 * Daftar pantau Akademik (AKD-187, AKD-190):
 * - tidak aktif > 1 semester: tidak punya KRS di 2 periode terakhir yang
 *   sudah ditutup dan tidak sedang cuti;
 * - cuti habis: cuti disetujui, jumlah semesternya sudah lewat, belum aktif lagi.
 */
export async function getStatusWatchlist() {
	const closedTerms = await db.query.academicTerms.findMany({
		where: eq(academicTerms.status, "ditutup"),
		orderBy: [desc(academicTerms.endDate)],
		limit: 2,
	});
	const closedIds = closedTerms.map((t) => t.id);

	let inactive: {
		id: number;
		name: string;
		nim: string | null;
		cohort: number;
	}[] = [];
	if (closedIds.length === 2) {
		const withKrs = await db
			.selectDistinct({ studentId: studentSemesterRegistrations.studentId })
			.from(studentSemesterRegistrations)
			.where(
				and(
					inArray(studentSemesterRegistrations.termId, closedIds),
					ne(studentSemesterRegistrations.krsStatus, "draf"),
				),
			);
		const activeIds = withKrs.map((r) => r.studentId);
		inactive = await db
			.select({
				id: students.id,
				name: students.name,
				nim: students.nim,
				cohort: students.cohort,
			})
			.from(students)
			.where(
				and(
					eq(students.studentStatus, "aktif"),
					eq(students.isArchived, false),
					activeIds.length ? notInArray(students.id, activeIds) : undefined,
					lt(students.currentSemester, 7),
				),
			);
	}

	// Cuti habis: hitung periode yang sudah lewat sejak cuti disetujui
	const leaves = await db
		.select({
			request: studentStatusRequests,
			student: { id: students.id, name: students.name, nim: students.nim },
		})
		.from(studentStatusRequests)
		.innerJoin(students, eq(students.id, studentStatusRequests.studentId))
		.where(
			and(
				eq(studentStatusRequests.type, "cuti"),
				eq(studentStatusRequests.status, "disetujui"),
				eq(students.studentStatus, "cuti"),
			),
		);
	const allTerms = await db.query.academicTerms.findMany();
	const cutiExpired = leaves
		.filter((l) => {
			const decided = l.request.decidedAt;
			if (!decided) return false;
			const passed = allTerms.filter(
				(t) => t.status === "ditutup" && new Date(t.endDate) > decided,
			).length;
			return passed >= (l.request.semesters || 1);
		})
		.map((l) => l.student);

	// Batas lama studi (AKD-185): periode ber-registrasi, tidak termasuk semester cuti
	const usedRows = await db
		.select({
			id: students.id,
			name: students.name,
			nim: students.nim,
			cohort: students.cohort,
			used: sql<number>`count(${studentSemesterRegistrations.id})::int`,
		})
		.from(students)
		.innerJoin(
			studentSemesterRegistrations,
			and(
				eq(studentSemesterRegistrations.studentId, students.id),
				ne(studentSemesterRegistrations.status, "cuti"),
			),
		)
		.where(
			and(
				inArray(students.studentStatus, ["aktif", "cuti"]),
				eq(students.isArchived, false),
			),
		)
		.groupBy(students.id)
		.having(
			sql`count(${studentSemesterRegistrations.id}) >= ${MAX_STUDY_SEMESTERS}`,
		);
	const overStudyLimit = usedRows.map(({ used, ...s }) => ({
		...s,
		note: `${used} semester terpakai (batas ${MAX_STUDY_SEMESTERS})`,
	}));

	const warnings = await db.query.studentWarnings.findMany({
		orderBy: [desc(studentWarnings.issuedAt)],
	});

	return { inactive, cutiExpired, overStudyLimit, warnings };
}

/** Catat surat peringatan (AKD-191). */
export async function addWarning(params: {
	actor: Actor;
	studentId: number;
	letterNumber: string;
	level: number;
	issuedAt: string;
	reason: string;
	evidence?: string;
	considerationNote?: string;
}) {
	if (!hasRole(params.actor, "akademik", "superadmin")) {
		throw new StatusRequestError("Forbidden", 403);
	}
	const [created] = await db
		.insert(studentWarnings)
		.values({
			studentId: params.studentId,
			letterNumber: params.letterNumber.trim(),
			level: params.level,
			issuedAt: params.issuedAt,
			reason: params.reason.trim(),
			evidence: params.evidence?.trim() || null,
			considerationNote: params.considerationNote?.trim() || null,
			createdBy: params.actor.id,
		})
		.returning();
	await audit(params.actor.id, params.studentId, "WARNING_LETTER_ISSUED", {
		letterNumber: created.letterNumber,
	});
	await notifyStudent(params.studentId, {
		title: `Surat peringatan ${created.level} dari Bagian Akademik`,
		body: `No. ${created.letterNumber}: ${created.reason}. Silakan temui Bagian Akademik.`,
	});
	return created;
}
