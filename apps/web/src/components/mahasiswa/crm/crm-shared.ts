// Dipindah dari app/mahasiswa/panel/crm/page.tsx (batas 1000 baris).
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
];

export const TRI_DHARMA_CATEGORIES = [
	{ value: "pkm", label: "Pengabdian Kepada Masyarakat (PKM)" },
	{ value: "penelitian", label: "Penelitian (Dosen & Mahasiswa)" },
];

export const TRI_DHARMA_LOCATIONS = [
	{ value: "sekolah_mitra", label: "Sekolah Mitra" },
	{ value: "desa_binaan", label: "Desa Binaan" },
];

export const formatDate = (dateString: string | null | undefined) => {
	if (!dateString) return "-";
	return new Date(dateString).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
};

/** Daftar video konten bulanan; data lama (satu tautan) dijadikan satu baris. */
export function parseMonthlyVideos(data: any): any[] {
	let monthlyVideosList: any[] = [];
	if (data?.monthlyVideos) {
		try {
			monthlyVideosList =
				typeof data.monthlyVideos === "string"
					? JSON.parse(data.monthlyVideos)
					: data.monthlyVideos;
			if (!Array.isArray(monthlyVideosList)) monthlyVideosList = [];
		} catch {
			monthlyVideosList = [];
		}
	}
	if (monthlyVideosList.length === 0 && data?.monthlyVideoLink) {
		monthlyVideosList = [
			{
				id: "legacy",
				month: "Januari",
				year: new Date().getFullYear(),
				title: data.monthlyVideoTitle || "Video Konten Promosi Bulanan",
				platform: data.monthlyVideoPlatform || "Instagram",
				videoLink: data.monthlyVideoLink,
				status: data.monthlyVideoStatus || "MENUNGGU_REVIEW",
				notes: data.monthlyVideoNotes,
				submittedAt: data.monthlyVideoSubmittedAt,
				reviewedAt: data.monthlyVideoReviewedAt,
			},
		];
	}
	return monthlyVideosList;
}
