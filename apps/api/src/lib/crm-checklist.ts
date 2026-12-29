/**
 * Satu-satunya definisi 16 indikator CRM di sisi API (ACC, status, portal
 * mahasiswa, Evaluator). Cermin di web: calculateCrmChecklist (panel-logic.ts).
 *
 * Sumber tiap indikator:
 * - ODS 1–10: odsDetails[i].isDone (flag isOdsNReport 1–5 hanya cadangan)
 * - Pra-Magang / Video Bulanan: flag, atau status video DISETUJUI
 * - Tri Dharma: flag, atau ada kegiatan disetujui
 * - Monitoring Ortu/Industri: flag yang diisi otomatis dari catatan di crm_logs
 * - Vocab: flag hasil sinkron sesi hafalan PA (syncVocabWithCrm)
 */
/** Total sesi ODS; ODS >= ODS_MIN_PRAMAGANG membuka hak ambil pra magang. */
export const ODS_TOTAL = 10;
export const ODS_MIN_PRAMAGANG = 5;
export const CRM_TOTAL = 6 + ODS_TOTAL;

export interface CrmChecklistItem {
	key: string;
	name: string;
	done: boolean;
}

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

export function computeCrmChecklist(crm: any): {
	items: CrmChecklistItem[];
	completedCount: number;
	totalChecks: number;
	isAllChecksDone: boolean;
} {
	const ods = asList(crm?.odsDetails);
	const triDharma = asList(crm?.triDharmaDetails);
	const odsDone = (i: number) =>
		Boolean(ods[i]?.isDone || crm?.[`isOds${i + 1}Report`]);

	const items: CrmChecklistItem[] = [
		{
			key: "monitoringParent",
			name: "Monitoring Orang Tua",
			done: Boolean(crm?.isMonitoringParent),
		},
		{
			key: "monitoringIndustry",
			name: "Monitoring Industri",
			done: Boolean(crm?.isMonitoringIndustry),
		},
		{
			key: "vocab",
			name: "Kendali Vocab/Bahasa",
			done: Boolean(crm?.isVocabComplete),
		},
		...Array.from({ length: ODS_TOTAL }, (_, i) => ({
			key: `ods${i + 1}`,
			name: `Laporan ODS ${i + 1}`,
			done: odsDone(i),
		})),
		{
			key: "pramagang",
			name: "Laporan Pra-Magang",
			done: Boolean(
				crm?.isPrammagangReport || crm?.pramagangVideoStatus === "DISETUJUI",
			),
		},
		{
			key: "monthlyVideo",
			name: "Video Konten Bulanan",
			done: Boolean(
				crm?.isMonthlyVideo || crm?.monthlyVideoStatus === "DISETUJUI",
			),
		},
		{
			key: "triDharma",
			name: "Kegiatan Tri Dharma",
			done: Boolean(
				crm?.isTriDharma ||
					triDharma.some((t) => t?.isDone || t?.status === "DISETUJUI"),
			),
		},
	];

	const completedCount = items.filter((i) => i.done).length;
	return {
		items,
		completedCount,
		totalChecks: items.length,
		isAllChecksDone: completedCount === items.length,
	};
}

/** Status panel bila belum/tidak lagi ACC (sama dengan aturan PATCH lama). */
export function crmStatusFor(
	completed: number,
	total: number,
	isAcc: boolean,
): "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" {
	if (isAcc) return "ACC";
	if (completed === total) return "AMAN";
	if ((completed / total) * 100 > 30) return "PROSES";
	return "BUTUH_PERHATIAN";
}

/** Jumlah sesi ODS yang selesai (sumber sama dengan checklist). */
export function countOdsDone(crm: any): number {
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
