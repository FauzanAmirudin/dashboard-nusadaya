import { recordGraduationStatusAudit } from "./audit.service";

/**
 * Satu-satunya definisi checklist CRM di server. Harus sama dengan
 * `calculateCrmChecklist` di apps/web/src/utils/panel-logic.ts (12 indikator).
 * Dipakai PATCH, ACC, batal ACC, halaman Status, dan portal mahasiswa.
 */

type CrmRow = Record<string, unknown> | null | undefined;

function parseList(raw: unknown): any[] {
	let value = raw;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return [];
		}
	}
	return Array.isArray(value) ? value : [];
}

export function computeCrmChecklist(crm: CrmRow) {
	const c = (crm ?? {}) as Record<string, any>;
	const ods = parseList(c.odsDetails);
	const triDharma = parseList(c.triDharmaDetails);
	const items = [
		{ name: "Monitoring Orang Tua", done: Boolean(c.isMonitoringParent) },
		{ name: "Monitoring Industri", done: Boolean(c.isMonitoringIndustry) },
		{ name: "Kendali Vocab/Bahasa", done: Boolean(c.isVocabComplete) },
		{ name: "Kehadiran & Pembiasaan", done: Boolean(c.practiceAttendance) },
		...[0, 1, 2, 3, 4].map((i) => ({
			name: `Laporan ODS ${i + 1}`,
			done: Boolean(c[`isOds${i + 1}Report`] || ods[i]?.isDone),
		})),
		{
			name: "Laporan Pra-Magang",
			done: Boolean(
				c.isPrammagangReport || c.pramagangVideoStatus === "DISETUJUI",
			),
		},
		{
			name: "Video Konten Bulanan",
			done: Boolean(c.isMonthlyVideo || c.monthlyVideoStatus === "DISETUJUI"),
		},
		{
			name: "Kegiatan Tri Dharma",
			done: Boolean(
				c.isTriDharma ||
					triDharma.some((t: any) => t?.isDone || t?.status === "DISETUJUI"),
			),
		},
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isComplete: completed === items.length,
		missing: items.filter((i) => !i.done).map((i) => i.name),
	};
}

export type CrmPanelStatus = "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN";

/** Status panel dari progres; ACC hanya bila isAcc benar-benar true */
export function crmStatusFor(
	isAcc: boolean,
	completed: number,
	total: number,
): CrmPanelStatus {
	if (isAcc) return "ACC";
	if (completed === total) return "AMAN";
	return (completed / total) * 100 > 30 ? "PROSES" : "BUTUH_PERHATIAN";
}

/**
 * Hitung ulang status sesudah data CRM berubah. Bila checklist tidak lagi
 * lengkap, ACC dicabut dan pencabutannya dicatat di audit trail.
 * Mengembalikan kolom yang perlu ditulis (kosong bila tidak ada perubahan).
 */
export async function reconcileCrmStatus(options: {
	crm: CrmRow;
	studentId: number;
	user?: any;
	request?: Request;
	reason: string;
}) {
	const c = (options.crm ?? {}) as Record<string, any>;
	const checklist = computeCrmChecklist(c);
	const keepAcc = Boolean(c.isAcc) && checklist.isComplete;
	const status = crmStatusFor(keepAcc, checklist.completed, checklist.total);
	const updates: Record<string, unknown> = {};
	if (c.status !== status) updates.status = status;
	if (c.isAcc && !keepAcc) {
		updates.isAcc = false;
		updates.accAt = null;
		updates.accBy = null;
		await recordGraduationStatusAudit({
			// Tanpa pengguna = perubahan dari sistem (mis. sinkron presensi)
			...(options.user
				? { user: options.user }
				: { userId: null, actorName: "Sistem", actorRole: "system" }),
			studentId: options.studentId,
			panel: "crm",
			action: "CRM_ACC_REVOKED",
			entity: "crm_data",
			entityId: options.studentId,
			targetLabel: "Persetujuan (ACC) Panel CRM",
			beforeData: { isAcc: true, status: c.status ?? null },
			afterData: { isAcc: false, status, missing: checklist.missing },
			summary: `ACC CRM dicabut otomatis: checklist tidak lengkap setelah ${options.reason} (${checklist.missing.join(", ")})`,
			request: options.request,
		});
	}
	return { updates, checklist, status };
}
