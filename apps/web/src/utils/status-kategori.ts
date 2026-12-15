/**
 * Satu warna = satu arti. Semua status yang tampil dipetakan ke 6 kategori ini;
 * kelas warnanya berasal dari token `--color-st-*` di globals.css.
 */
export type Kategori =
	| "selesai"
	| "menunggu"
	| "perlu"
	| "bermasalah"
	| "info"
	| "terkunci";

export const KATEGORI: Record<
	Kategori,
	{ label: string; text: string; bg: string; border: string; dot: string }
> = {
	selesai: {
		label: "Selesai",
		text: "text-st-selesai-fg",
		bg: "bg-st-selesai",
		border: "border-st-selesai-line",
		dot: "bg-st-selesai-solid",
	},
	menunggu: {
		label: "Menunggu",
		text: "text-st-menunggu-fg",
		bg: "bg-st-menunggu",
		border: "border-st-menunggu-line",
		dot: "bg-st-menunggu-solid",
	},
	perlu: {
		label: "Perlu tindakan",
		text: "text-st-perlu-fg",
		bg: "bg-st-perlu",
		border: "border-st-perlu-line",
		dot: "bg-st-perlu-solid",
	},
	bermasalah: {
		label: "Bermasalah",
		text: "text-st-bermasalah-fg",
		bg: "bg-st-bermasalah",
		border: "border-st-bermasalah-line",
		dot: "bg-st-bermasalah-solid",
	},
	info: {
		label: "Info",
		text: "text-st-info-fg",
		bg: "bg-st-info",
		border: "border-st-info-line",
		dot: "bg-st-info-solid",
	},
	terkunci: {
		label: "Terkunci",
		text: "text-st-terkunci-fg",
		bg: "bg-st-terkunci",
		border: "border-st-terkunci-line",
		dot: "bg-st-terkunci-solid",
	},
};

export type StatusArea =
	| "tagihan"
	| "krs"
	| "nilai"
	| "absensi"
	| "crm"
	| "pengajuan"
	| "profil"
	| "kesiapan";

const PETA: Record<StatusArea, Record<string, Kategori>> = {
	tagihan: {
		LUNAS: "selesai",
		BELUM_BAYAR: "perlu",
		SEBAGIAN: "perlu",
		DANA_TALANGAN: "info",
	},
	krs: {
		draf: "perlu",
		diajukan: "menunggu",
		menunggu_dibuka: "menunggu",
		disetujui_pa: "selesai",
		final: "selesai",
		dipilih: "selesai",
		ditolak: "bermasalah",
	},
	nilai: {
		AMAN: "selesai",
		PERLU_PERHATIAN: "perlu",
		TIDAK_AMAN: "bermasalah",
	},
	absensi: {
		hadir: "selesai",
		auto_approved: "selesai",
		izin: "info",
		sakit: "info",
		belum: "perlu",
		terlambat: "perlu",
		pending_review: "menunggu",
		alpha: "bermasalah",
		rejected: "bermasalah",
	},
	crm: {
		DISETUJUI: "selesai",
		MENUNGGU_REVIEW: "menunggu",
		BELUM_DIUNGGAH: "perlu",
		PERLU_REVISI: "perlu",
	},
	pengajuan: {
		menunggu_pa: "menunggu",
		menunggu_akademik: "menunggu",
		menunggu_direksi: "menunggu",
		disetujui: "selesai",
		ditolak: "bermasalah",
	},
	profil: {
		menunggu: "menunggu",
		disetujui: "selesai",
		ditolak: "bermasalah",
	},
	kesiapan: {
		ACC: "selesai",
		AMAN: "menunggu",
		PROSES: "perlu",
		PERLU_PERHATIAN: "perlu",
		BUTUH_PERHATIAN: "bermasalah",
		TIDAK_AMAN: "bermasalah",
	},
};

/** Kategori warna untuk satu status. Status tak dikenal jatuh ke "info". */
export function statusKategori(
	area: StatusArea,
	nilai: string | null | undefined,
): Kategori {
	return PETA[area][nilai ?? ""] ?? "info";
}
