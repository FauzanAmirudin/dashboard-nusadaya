/** Angka ringkas untuk grafik: 1,5 M / 250 Jt / 500 Rb. */
export function formatCompactRupiah(num: number): string {
	if (num >= 1_000_000_000) {
		return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, "")} M`;
	}
	if (num >= 1_000_000) {
		return `${(num / 1_000_000).toFixed(0)} Jt`;
	}
	if (num >= 1_000) {
		return `${(num / 1_000).toFixed(0)} Rb`;
	}
	return num.toString();
}

/** Keterangan capaian satu sumber; target Rp0 berarti belum diisi Finance. */
export const capaianText = (r: { target: number; percentage: number }) =>
	r.target <= 0
		? "Target belum diisi"
		: r.percentage >= 100
			? "Tercapai"
			: r.percentage >= 50
				? "Berjalan Baik"
				: "Perlu Dikejar";

/** Warna tetap per sumber di semua grafik. */
export const WARNA_SUMBER: Record<string, string> = {
	pmb: "#0284c7",
	spp_taiwan: "#4f46e5",
	spp_malaysia: "#10b981",
	spp_indonesia: "#f43f5e",
	spp_timur_tengah: "#f59e0b",
	kontrak_suhan: "#c026d3",
	visa_penempatan: "#475569",
};
