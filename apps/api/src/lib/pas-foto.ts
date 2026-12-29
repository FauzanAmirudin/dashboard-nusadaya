/** Standar pas foto: 4 jenis wajib. Kunci dokumen -> kolom flag di pmb_data. */
export const PAS_FOTO_TYPES = [
	{
		key: "pas_foto_merah",
		field: "pasFotoMerah",
		label: "Setengah badan, latar merah",
	},
	{
		key: "pas_foto_putih",
		field: "pasFotoPutih",
		label: "Setengah badan, latar putih",
	},
	{ key: "pas_foto_badan", field: "pasFotoBadan", label: "Seluruh badan" },
	{
		key: "pas_foto_senyum",
		field: "pasFotoSenyum",
		label: "Tersenyum, gigi terlihat",
	},
] as const;

export type PasFotoField = (typeof PAS_FOTO_TYPES)[number]["field"];

/** Lengkap bila keempat jenis sudah ada. */
export function isPasFotoLengkap(
	row: Partial<Record<PasFotoField, boolean | null>>,
) {
	return PAS_FOTO_TYPES.every((t) => Boolean(row[t.field]));
}

/** Berkas pas foto (lama maupun 4 jenis baru) diunggah sebagai gambar JPG/JPEG/PNG, bukan PDF. */
export const isPasFotoKey = (key: string | undefined | null) =>
	key === "pas_foto" || Boolean(key?.startsWith("pas_foto_"));

export const PAS_FOTO_EXT = /\.(jpe?g|png)$/i;
export const PAS_FOTO_MIME = ["image/jpeg", "image/png"];
