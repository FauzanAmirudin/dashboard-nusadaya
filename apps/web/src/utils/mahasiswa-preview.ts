/** Buka pratinjau dokumen di halaman khusus portal mahasiswa (bukan halaman dashboard staf). */
export function openMahasiswaPreview(
	fileUrl: string | null | undefined,
	fileName?: string | null,
) {
	if (!fileUrl) return;
	const clean = fileUrl.startsWith("./") ? fileUrl.slice(1) : fileUrl;
	const name =
		fileName || clean.split("/").pop()?.split("?")[0] || "Dokumen.pdf";
	window.open(
		`/mahasiswa/pratinjau?url=${encodeURIComponent(clean)}&name=${encodeURIComponent(name)}`,
		"_blank",
	);
}
