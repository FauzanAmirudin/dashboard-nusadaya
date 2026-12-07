/**
 * Batas pembagian biaya terhadap Total Biaya Pendidikan.
 * Dipakai route Finance dan route skema bayar PMB supaya aturannya sama.
 */
const rupiah = (value: number) => `Rp ${value.toLocaleString("id-ID")}`;

export function partitionError(options: {
	total: number;
	registrasi: number;
	semester: number;
	interview: number;
	keberangkatan: number;
}): string | null {
	const { total, registrasi, semester, interview, keberangkatan } = options;
	if (total <= 0) return null;
	const sum = registrasi + semester + interview + keberangkatan;
	if (sum <= total) return null;
	return `Total pembagian termin (${rupiah(sum)}) melebihi Total Biaya Pendidikan yang ditetapkan PMB (${rupiah(total)}). Kelebihan: ${rupiah(sum - total)}.`;
}

export function talanganError(total: number, talangan: number): string | null {
	if (total <= 0 || talangan <= total) return null;
	return `Total pengajuan dana talangan (${rupiah(talangan)}) tidak boleh melebihi Total Biaya Pendidikan (${rupiah(total)}).`;
}
