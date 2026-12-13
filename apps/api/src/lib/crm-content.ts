/**
 * Aturan konten Panel CRM yang dipakai portal mahasiswa dan layar staf:
 * daftar bulan baku untuk video konten bulanan, rekap per bulan, dan
 * validasi tautan yang disetor mahasiswa.
 */

/** Ditampilkan saat data CRM diubah sebelum DP diverifikasi Finance */
export const CRM_WAITING_MESSAGE =
	"Data CRM baru bisa diubah setelah pembayaran awal (DP) diverifikasi Finance.";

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

/** Berkas yang diunggah ke server ini (`/files/<id>/download`) */
export function isInternalFileUrl(value: unknown): boolean {
	return (
		typeof value === "string" &&
		/^\/files\/[A-Za-z0-9_-]+\/download$/.test(value)
	);
}

/** Tanggal kalender yang benar-benar ada, format YYYY-MM-DD */
export function isCalendarDate(value: unknown): boolean {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return false;
	}
	const date = new Date(`${value}T00:00:00Z`);
	return (
		!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
	);
}

/** Bulan konten yang belum dimulai menurut WIB */
export function isFutureContentMonth(
	month: string,
	year: number,
	now = new Date(),
): boolean {
	const current = wibMonth(now);
	const index = MONTH_NAMES.indexOf(month as (typeof MONTH_NAMES)[number]);
	return year * 12 + index > current.year * 12 + current.month;
}

/** Format yang dihasilkan editor catatan; selain ini dibuang */
const NOTE_TAGS = new Set(
	"p br strong b em i u s strike ul ol li blockquote h1 h2 h3 h4 h5 h6 code pre hr a span div".split(
		" ",
	),
);
/** Elemen yang dibuang beserta isinya (skrip, sematan, dan elemen teks mentah) */
const NOTE_DROP_TAGS = new Set(
	"script style iframe object embed noscript noembed noframes textarea title xmp plaintext template svg math select form".split(
		" ",
	),
);

function cleanNoteOnce(html: string): string {
	return new HTMLRewriter()
		.on("*", {
			element(el) {
				const tag = el.tagName.toLowerCase();
				if (NOTE_DROP_TAGS.has(tag)) {
					el.remove();
					return;
				}
				if (!NOTE_TAGS.has(tag)) {
					el.removeAndKeepContent();
					return;
				}
				for (const [name, value] of [...el.attributes]) {
					if (tag === "a" && name === "href" && isHttpUrl(value)) continue;
					el.removeAttribute(name);
				}
				if (tag === "a") {
					el.setAttribute("target", "_blank");
					el.setAttribute("rel", "noopener noreferrer");
				}
			},
			comments(comment) {
				comment.remove();
			},
		})
		.transform(html) as unknown as string;
}

/**
 * Bersihkan HTML catatan monitoring sebelum disimpan: hanya format teks dari
 * editor yang dipertahankan. Layar web menyaring lagi saat menampilkan, karena
 * catatan lama tersimpan sebelum aturan ini ada.
 */
export function sanitizeNoteHtml(html: string): string {
	let current = html;
	// Diulang sampai stabil: membuang satu elemen bisa membentuk elemen baru
	for (let i = 0; i < 5; i++) {
		const next = cleanNoteOnce(current);
		if (next === current) return next;
		current = next;
	}
	return Bun.escapeHTML(html);
}
