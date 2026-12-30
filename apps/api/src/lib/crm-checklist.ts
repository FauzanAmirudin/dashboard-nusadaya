import { recordGraduationStatusAudit } from "./audit.service";
import { type CrmRules, getCrmRules } from "./crm-rules";

/**
 * Satu-satunya definisi checklist CRM di sisi API (PATCH, ACC, status, portal
 * mahasiswa, Evaluator). Cermin di web: calculateCrmChecklist (panel-logic.ts).
 *
 * 16 butir tetap + 1 butir opsional:
 * - Monitoring Ortu/Industri: flag yang diisi otomatis dari catatan di crm_logs
 * - Vocab: flag hasil sinkron sesi hafalan PA
 * - ODS 1–10: odsDetails[i].isDone (flag isOdsNReport 1–5 hanya cadangan)
 * - Pra-Magang / Video Bulanan: flag, atau status video DISETUJUI
 * - Tri Dharma: flag, atau ada kegiatan disetujui
 * - Kehadiran & Pembiasaan (practiceAttendance): hanya ikut dihitung bila
 *   superadmin mewajibkannya (lihat crm-rules.ts)
 */
/** Total sesi ODS; ODS >= ODS_MIN_PRAMAGANG membuka hak ambil pra magang. */
export const ODS_TOTAL = 10;
export const ODS_MIN_PRAMAGANG = 5;
/** Jumlah butir tanpa butir pembiasaan opsional. */
export const CRM_TOTAL = 6 + ODS_TOTAL;
export const PEMBIASAAN_ITEM_KEY = "pembiasaan";

/**
 * Syarat ACC yang berlaku sebelum ODS 10 (tanpa pembiasaan). Dipakai untuk ACC
 * lama yang belum menyimpan `accChecklistKeys`, agar tidak tercabut massal.
 */
export const LEGACY_ACC_KEYS: readonly string[] = [
	"monitoringParent",
	"monitoringIndustry",
	"vocab",
	"ods1",
	"ods2",
	"ods3",
	"ods4",
	"ods5",
	"pramagang",
	"monthlyVideo",
	"triDharma",
];

export interface CrmChecklistItem {
	key: string;
	name: string;
	done: boolean;
}

export interface CrmChecklist {
	items: CrmChecklistItem[];
	completedCount: number;
	totalChecks: number;
	isAllChecksDone: boolean;
	/** Alias lama (dipakai rute dan tes sebelum PR #4). */
	completed: number;
	total: number;
	isComplete: boolean;
	missing: string[];
	/** Status butir pembiasaan, juga saat tidak wajib (untuk informasi). */
	pembiasaan: { required: boolean; done: boolean };
}

type CrmRow = Record<string, any> | null | undefined;

function asList(raw: unknown): any[] {
	if (typeof raw === "string") {
		try {
			const parsed = JSON.parse(raw);
			return Array.isArray(parsed) ? parsed : [];
		} catch {
			return [];
		}
	}
	return Array.isArray(raw) ? raw : [];
}

export function computeCrmChecklist(
	crm: CrmRow,
	rules: CrmRules = getCrmRules(),
): CrmChecklist {
	const c = (crm ?? {}) as Record<string, any>;
	const ods = asList(c.odsDetails);
	const triDharma = asList(c.triDharmaDetails);
	const odsDone = (i: number) =>
		Boolean(ods[i]?.isDone || c[`isOds${i + 1}Report`]);
	const pembiasaanDone = Boolean(c.practiceAttendance);

	const items: CrmChecklistItem[] = [
		{
			key: "monitoringParent",
			name: "Monitoring Orang Tua",
			done: Boolean(c.isMonitoringParent),
		},
		{
			key: "monitoringIndustry",
			name: "Monitoring Industri",
			done: Boolean(c.isMonitoringIndustry),
		},
		{
			key: "vocab",
			name: "Kendali Vocab/Bahasa",
			done: Boolean(c.isVocabComplete),
		},
		...(rules.pembiasaanWajib
			? [
					{
						key: PEMBIASAAN_ITEM_KEY,
						name: "Kehadiran & Pembiasaan",
						done: pembiasaanDone,
					},
				]
			: []),
		...Array.from({ length: ODS_TOTAL }, (_, i) => ({
			key: `ods${i + 1}`,
			name: `Laporan ODS ${i + 1}`,
			done: odsDone(i),
		})),
		{
			key: "pramagang",
			name: "Laporan Pra-Magang",
			done: Boolean(
				c.isPrammagangReport || c.pramagangVideoStatus === "DISETUJUI",
			),
		},
		{
			key: "monthlyVideo",
			name: "Video Konten Bulanan",
			done: Boolean(c.isMonthlyVideo || c.monthlyVideoStatus === "DISETUJUI"),
		},
		{
			key: "triDharma",
			name: "Kegiatan Tri Dharma",
			done: Boolean(
				c.isTriDharma ||
					triDharma.some((t) => t?.isDone || t?.status === "DISETUJUI"),
			),
		},
	];

	const completed = items.filter((i) => i.done).length;
	const isComplete = completed === items.length;
	return {
		items,
		completedCount: completed,
		totalChecks: items.length,
		isAllChecksDone: isComplete,
		completed,
		total: items.length,
		isComplete,
		missing: items.filter((i) => !i.done).map((i) => i.name),
		pembiasaan: { required: rules.pembiasaanWajib, done: pembiasaanDone },
	};
}

export type CrmPanelStatus = "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN";

/** Status panel dari progres; ACC hanya bila isAcc benar-benar true. */
export function crmStatusFor(
	completed: number,
	total: number,
	isAcc: boolean,
): CrmPanelStatus {
	if (isAcc) return "ACC";
	if (completed === total) return "AMAN";
	if ((completed / total) * 100 > 30) return "PROSES";
	return "BUTUH_PERHATIAN";
}

/** Jumlah sesi ODS yang selesai (sumber sama dengan checklist). */
export function countOdsDone(crm: CrmRow): number {
	return computeCrmChecklist(crm).items.filter(
		(i) => i.key.startsWith("ods") && i.done,
	).length;
}

export function canTakePraMagang(odsDone: number): boolean {
	return odsDone >= ODS_MIN_PRAMAGANG;
}

/** Batas akhir pra magang: 1 bulan sejak tanggal mulai (YYYY-MM-DD). */
export function praMagangMaxEnd(start: string): string {
	// DB menyimpan "YYYY-MM-DD HH:mm:ss" (spasi), klien kirim "YYYY-MM-DD" atau ISO ("T")
	const d = new Date(`${start.split(/[T ]/)[0]}T00:00:00Z`);
	if (Number.isNaN(d.getTime())) return ""; // tanggal tidak valid = tanpa batas, jangan crash
	d.setUTCMonth(d.getUTCMonth() + 1);
	return d.toISOString().split("T")[0];
}

/** Semua sesi ODS (1..ODS_TOTAL) sudah punya berkas laporan. */
export function allOdsReportsUploaded(
	docs: { documentKey: string }[],
): boolean {
	const has = (n: number) =>
		docs.some(
			(d) =>
				d.documentKey === `ods_${n}_report` ||
				d.documentKey === `ods_${n}` ||
				(n === 1 && d.documentKey === "ods_report"),
		);
	return Array.from({ length: ODS_TOTAL }, (_, i) => has(i + 1)).every(Boolean);
}

/** Kunci butir yang menjadi syarat ACC yang sedang dipegang. */
export function accRequiredKeys(crm: CrmRow): string[] {
	const saved = asList(crm?.accChecklistKeys).filter(
		(k): k is string => typeof k === "string",
	);
	return saved.length > 0 ? saved : [...LEGACY_ACC_KEYS];
}

/**
 * ACC tetap sah selama semua butir syaratnya masih terpenuhi. Butir yang kini
 * tidak berlaku (mis. pembiasaan saat tidak wajib) diabaikan; butir baru yang
 * belum menjadi syarat saat ACC diberikan (mis. ODS 6–10) tidak mencabut ACC.
 */
export function accStillValid(
	crm: CrmRow,
	checklist: CrmChecklist = computeCrmChecklist(crm),
): { valid: boolean; missing: string[] } {
	const required = new Set(accRequiredKeys(crm));
	const lost = checklist.items.filter((i) => required.has(i.key) && !i.done);
	return { valid: lost.length === 0, missing: lost.map((i) => i.name) };
}

/** Kunci yang disimpan ke `accChecklistKeys` saat ACC diberikan. */
export function accKeysToSave(checklist: CrmChecklist): string[] {
	return checklist.items.map((i) => i.key);
}

/**
 * Hitung ulang status sesudah data CRM berubah. Bila butir syarat ACC tidak
 * lagi terpenuhi, ACC dicabut dan pencabutannya dicatat di audit trail.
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
	const acc = accStillValid(c, checklist);
	const keepAcc = Boolean(c.isAcc) && acc.valid;
	const status = crmStatusFor(checklist.completed, checklist.total, keepAcc);
	const updates: Record<string, unknown> = {};
	if (c.status !== status) updates.status = status;
	if (c.isAcc && !keepAcc) {
		updates.isAcc = false;
		updates.accAt = null;
		updates.accBy = null;
		updates.accChecklistKeys = null;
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
			afterData: { isAcc: false, status, missing: acc.missing },
			summary: `ACC CRM dicabut otomatis: syarat tidak lagi terpenuhi setelah ${options.reason} (${acc.missing.join(", ")})`,
			request: options.request,
		});
	}
	return { updates, checklist, status };
}
