import { isPasFotoKey } from "./pas-foto";

/**
 * Berkas yang boleh diunggah mahasiswa sendiri (selain laporan CRM dan berkas
 * kepulangan magang yang sudah punya aturan sendiri di routes/student/documents.ts).
 * Satu berkas satu tempat: KTP/KK/ijazah/pas foto diunggah di PMB, Pra-Paspor
 * Magang membacanya lewat syncPmbIdentityToMagang.
 */
export const STUDENT_UPLOAD_KEYS = {
	pmb: [
		"pas_foto_merah",
		"pas_foto_putih",
		"pas_foto_badan",
		"pas_foto_senyum",
		"ktp",
		"kk",
		"ijazah",
		"transkrip",
		"cv",
		"passport_depan",
		"passport_visa",
		"bpjs",
		"sertifikasi_bahasa",
		"skbm",
		"pre_mcu",
	],
	magang: ["ktm", "akta_kelahiran", "surat_izin_ortu", "gap_year"],
	akademik: [
		"assignments_completed",
		"tugas_perbaikan",
		"cuti_pendukung",
		"mundur_persetujuan_ortu",
	],
} as const;

export type StudentUploadPanel = keyof typeof STUDENT_UPLOAD_KEYS;

export const REVIEWER_ROLE: Record<StudentUploadPanel, string> = {
	pmb: "pmb",
	magang: "magang",
	akademik: "akademik",
};

export function isStudentUploadPanel(p: string): p is StudentUploadPanel {
	return p in STUDENT_UPLOAD_KEYS;
}

export function isStudentUploadKey(panel: string, key: string) {
	return (
		isStudentUploadPanel(panel) &&
		(STUDENT_UPLOAD_KEYS[panel] as readonly string[]).includes(key)
	);
}

/** Foto = gambar (JPG/JPEG/PNG); selain itu dokumen PDF. */
export const uploadKindFor = (key: string): "image" | "pdf" =>
	isPasFotoKey(key) ? "image" : "pdf";

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
	sig.every((v, i) => b[at + i] === v);

/** Jenis isi berkas yang sebenarnya (bukan dari nama/MIME yang bisa diganti). */
export async function sniffFileKind(
	file: File,
): Promise<"pdf" | "png" | "jpeg" | null> {
	const head = new Uint8Array(await file.arrayBuffer()).subarray(0, 1024);
	if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
		return "png";
	if (startsWith(head, [0xff, 0xd8, 0xff])) return "jpeg";
	for (let i = 0; i + 4 < head.length; i++) {
		if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d], i)) return "pdf";
	}
	return null;
}

/** Pesan error bila isi berkas tidak sesuai jenis yang diminta, atau null bila lolos. */
export async function checkUploadContent(
	file: File,
	kind: "image" | "pdf",
): Promise<string | null> {
	const real = await sniffFileKind(file);
	const ok =
		kind === "pdf" ? real === "pdf" : real === "png" || real === "jpeg";
	if (ok) return null;
	return kind === "pdf"
		? "Isi berkas bukan PDF asli. Hanya PDF yang diperbolehkan; mengganti ekstensi tidak diterima."
		: "Isi berkas bukan gambar JPG/JPEG/PNG asli. Mengganti ekstensi tidak diterima.";
}
