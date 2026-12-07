/**
 * Aturan konten Panel CRM yang dipakai portal mahasiswa dan layar staf:
 * daftar bulan baku untuk video konten bulanan, rekap per bulan, dan
 * validasi tautan yang disetor mahasiswa.
 */

export const MONTH_NAMES = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember",
] as const;

/** "januari " → "Januari"; nama di luar daftar baku → null */
export function normalizeMonth(value: unknown): string | null {
	const text = String(value ?? "")
		.trim()
		.toLowerCase();
	return MONTH_NAMES.find((m) => m.toLowerCase() === text) ?? null;
}

export function isValidContentYear(year: number, now = new Date()) {
	return (
		Number.isInteger(year) && year >= 2020 && year <= now.getFullYear() + 1
	);
}

export type MonthlyRecapStatus =
	| "DISETUJUI"
	| "MENUNGGU_REVIEW"
	| "PERLU_REVISI"
	| "BELUM";

export interface MonthlyRecapItem {
	month: string;
	year: number;
	status: MonthlyRecapStatus;
	videoId: string | null;
	notes: string | null;
}

const STATUS_RANK: Record<string, number> = {
	DISETUJUI: 3,
	MENUNGGU_REVIEW: 2,
	PERLU_REVISI: 1,
};

/** Bulan berjalan menurut WIB (UTC+7) */
function wibMonth(date: Date) {
	const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
	return { year: wib.getUTCFullYear(), month: wib.getUTCMonth() };
}

/**
 * Rekap video konten bulanan per bulan, dari bulan `from` sampai bulan
 * berjalan (maksimal 36 bulan terakhir). Bila satu bulan punya beberapa
 * setoran, yang dipakai status terbaik (disetujui > menunggu > perlu revisi).
 * Bulan yang belum disetor berstatus BELUM.
 */
export function buildMonthlyRecap(
	videos: unknown,
	from: Date | null | undefined,
	now = new Date(),
) {
	const list = Array.isArray(videos) ? (videos as any[]) : [];
	const end = wibMonth(now);
	let start = from ? wibMonth(from) : end;
	// Setoran yang lebih awal dari tanggal mulai tetap masuk rekap
	for (const video of list) {
		const monthIndex = MONTH_NAMES.indexOf(normalizeMonth(video?.month) as any);
		const year = Number(video?.year);
		if (monthIndex < 0 || !Number.isInteger(year)) continue;
		if (year * 12 + monthIndex < start.year * 12 + start.month) {
			start = { year, month: monthIndex };
		}
	}
	const endIndex = end.year * 12 + end.month;
	const startIndex = Math.max(start.year * 12 + start.month, endIndex - 35);

	const items: MonthlyRecapItem[] = [];
	for (let index = startIndex; index <= endIndex; index++) {
		const year = Math.floor(index / 12);
		const month = MONTH_NAMES[index % 12];
		let best: any = null;
		for (const video of list) {
			if (normalizeMonth(video?.month) !== month) continue;
			if (Number(video?.year) !== year) continue;
			if (
				!best ||
				(STATUS_RANK[video.status] ?? 0) > (STATUS_RANK[best.status] ?? 0)
			) {
				best = video;
			}
		}
		const status: MonthlyRecapStatus =
			best && STATUS_RANK[best.status] ? best.status : "BELUM";
		items.push({
			month,
			year,
			status,
			videoId: best?.id ?? null,
			notes: best?.notes ?? null,
		});
	}

	const count = (status: MonthlyRecapStatus) =>
		items.filter((item) => item.status === status).length;
	return {
		items,
		summary: {
			total: items.length,
			disetujui: count("DISETUJUI"),
			menungguReview: count("MENUNGGU_REVIEW"),
			perluRevisi: count("PERLU_REVISI"),
			belum: count("BELUM"),
		},
	};
}

/** Tautan luar dari mahasiswa harus http(s) */
export function isHttpUrl(value: unknown): boolean {
	if (typeof value !== "string" || !value.trim()) return false;
	try {
		const url = new URL(value.trim());
		return url.protocol === "http:" || url.protocol === "https:";
	} catch {
		return false;
	}
}

/** Tautan lampiran: http(s) atau berkas internal `/files/...` */
export function isSafeAttachmentLink(value: unknown): boolean {
	if (value === null || value === undefined || value === "") return true;
	if (typeof value !== "string") return false;
	return value.startsWith("/files/") || isHttpUrl(value);
}
