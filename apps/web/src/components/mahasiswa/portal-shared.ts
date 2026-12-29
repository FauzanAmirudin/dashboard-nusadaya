import { authFetch } from "@/lib/eden";

import { formatRupiah } from "@/utils/format";
import { type Kategori, statusKategori } from "@/utils/status-kategori";

// Deskripsi pengumuman disimpan sebagai HTML (editor). Tampilkan sebagai teks
// biasa agar aman tanpa menyuntikkan HTML ke halaman.
export function htmlToText(html: string): string {
	if (typeof window === "undefined") return html;
	const withBreaks = html
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|li|h[1-6])>/gi, "\n");
	const doc = new DOMParser().parseFromString(withBreaks, "text/html");
	return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}

export function formatTanggal(value: string | null | undefined) {
	if (!value) return "-";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return value;
	return d.toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
}

const STATUS_LABEL: Record<string, string> = {
	ACC: "Selesai",
	AMAN: "Aman",
	TIDAK_AMAN: "Perlu perbaikan",
	PERLU_PERHATIAN: "Dalam proses",
};

/** Label + kategori warna status kesiapan satu divisi (lihat utils/status-kategori). */
export function statusOf(
	isAcc: boolean | undefined,
	status: string | undefined,
) {
	const key = isAcc ? "ACC" : (status ?? "");
	const label = STATUS_LABEL[key];
	if (!label) return { label: "Belum diproses", kategori: "info" as const };
	return { label, kategori: statusKategori("kesiapan", key) };
}

/** Status kesiapan dari GET /mahasiswa/progress. `overallStatus` di DB tidak pernah diperbarui. */
export function kesiapanOf(
	progress: Record<string, any> | null,
): { label: string; kategori: Kategori } | null {
	if (!progress) return null;
	if (progress.finalDecision?.isApprovedByDirector)
		return { label: "Siap berangkat", kategori: "selesai" };
	// Dosen & PA berada di bawah Akademik: hanya 5 divisi yang memberi ACC.
	const selesai = ["pmb", "crm", "finance", "academic", "internship"].every(
		(k) => progress[k]?.isAcc,
	);
	return selesai
		? { label: "Semua divisi selesai", kategori: "menunggu" }
		: { label: "Dalam proses", kategori: "perlu" };
}

/**
 * Urutan divisi mengikuti alur yang sudah ada (AGENTS.md §2):
 * PMB → CRM → Akademik → PA → Keuangan → Magang → Evaluasi & Finalisasi.
 * `key` = kunci di GET /mahasiswa/progress, `href` = halaman rinciannya.
 */
export const DIVISI = [
	{ name: "PMB", key: "pmb", href: "/mahasiswa/panel/pmb" },
	{ name: "CRM", key: "crm", href: "/mahasiswa/panel/crm" },
	{ name: "Akademik", key: "academic", href: "/mahasiswa/panel/akademik" },
	{ name: "PA", key: "pa", href: "/mahasiswa/panel/pa" },
	{ name: "Keuangan", key: "finance", href: "/mahasiswa/tagihan" },
	{ name: "Magang", key: "internship", href: "/mahasiswa/panel/magang" },
] as const;

export function getPanelProgressInfo(key: string, data: any) {
	if (!data) return { percent: 0, label: "Belum ada data" };
	switch (key) {
		case "pmb":
			return {
				percent: data.progressPercent ?? 0,
				label: `${data.completedItems ?? 0}/${data.totalItems ?? 14} berkas & syarat lengkap`,
			};
		case "crm":
			return {
				percent: data.progressPercent ?? 0,
				label: `${data.completedItems ?? 0}/${data.totalItems ?? 0} kriteria · hadir ODS ${data.practiceAttendancePercent ?? 0}%`,
			};
		case "finance": {
			const isTalangan = data.metodePembayaran === "dana_talangan";
			const completed = data.completedItems ?? data.completedPartitions ?? 0;
			const total = data.totalItems ?? data.totalPartitions ?? 4;
			const unit = isTalangan ? "tahap" : "termin";
			return {
				percent: data.progressPercent ?? 0,
				label:
					data.totalBiayaPendidikan > 0
						? `${completed}/${total} ${unit} lunas · terbayar ${formatRupiah(data.totalTerbayar ?? 0)}`
						: `${completed}/${total} ${unit} lunas`,
			};
		}
		case "academic":
			return {
				percent: data.progressPercent ?? 0,
				label: `IPK ${(data.gpa ?? 0).toFixed(2)} · ${data.creditsCompleted ?? 0} SKS · hadir ${data.attendancePercent ?? 0}%`,
			};
		case "pa":
			return {
				percent: data.vocabPercent ?? 0,
				label: `Hafalan ${data.totalVocab ?? 0}/${data.vocabTarget ?? 500} kata`,
			};
		case "internship":
			return {
				percent: data.mainPercent ?? 0,
				label: `Pra-paspor ${data.praPasporCompleted ?? 0}/${data.praPasporTotal ?? 0} · tahapan ${data.mainCompleted ?? 0}/${data.mainTotal ?? 0}`,
			};
		default:
			return { percent: 0, label: "-" };
	}
}

/** GET ke API dengan token login; kembalikan `data` bila sukses, selain itu null. */
export async function getJson<T>(path: string): Promise<T | null> {
	const res = await authFetch(path);
	if (!res.ok) return null;
	const body = (await res.json()) as { success?: boolean; data?: T };
	return body.success ? (body.data ?? null) : null;
}
