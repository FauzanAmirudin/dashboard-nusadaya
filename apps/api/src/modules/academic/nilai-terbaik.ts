type NilaiMk = {
	code?: string | null;
	grade?: string | null;
	gradePoint?: number | null;
};

/** "MKK-09-KelasA-16" → "MKK-09": kelas berbeda, mata kuliah sama. */
const kodeInti = (code?: string | null) =>
	(code ?? "").replace(/-Kelas[A-Za-z0-9]*-\d+$/, "");

/** Belum dinilai selalu kalah dari yang sudah dinilai, termasuk nilai E. */
const bobot = (n: NilaiMk) =>
	n.grade && n.grade !== "-" ? (n.gradePoint ?? 0) : -1;

/**
 * Mata kuliah yang diulang dihitung sekali: nilai terbaik, bila sama yang
 * terbaru. `items` harus urut dari yang lama ke yang baru.
 */
export function pilihNilaiTerbaik<T extends NilaiMk>(items: T[]): T[] {
	const terbaik = new Map<string, T>();
	for (const item of items) {
		const kode = kodeInti(item.code);
		const lama = terbaik.get(kode);
		if (!lama || bobot(item) >= bobot(lama)) terbaik.set(kode, item);
	}
	return [...terbaik.values()];
}

/** Versi untuk baris `course_grades` (urutan bebas): satu baris per mata kuliah. */
export function pilihPercobaanTerbaik<
	T extends {
		id: number;
		courseCode: string;
		grade: string | null;
		gradePoint: number | null;
	},
>(rows: T[]) {
	return pilihNilaiTerbaik(
		[...rows]
			.sort((a, b) => a.id - b.id)
			.map((r) => ({ ...r, code: r.courseCode })),
	);
}

/** IPK dari nilai terbaik tiap mata kuliah; yang belum dinilai tidak dihitung. */
export function hitungIpk(
	items: (NilaiMk & { sks: number; isPassed: boolean })[],
) {
	const dinilai = pilihNilaiTerbaik(items).filter((n) => bobot(n) >= 0);
	const sksDinilai = dinilai.reduce((a, n) => a + n.sks, 0);
	const mutu = dinilai.reduce((a, n) => a + (n.sks * bobot(n)) / 100, 0);
	return {
		sksDinilai,
		sksLulus: dinilai.filter((n) => n.isPassed).reduce((a, n) => a + n.sks, 0),
		mutu,
		/** Skala 100: 350 = 3.50 */
		ipk: sksDinilai > 0 ? Math.round((mutu / sksDinilai) * 100) : 0,
	};
}
