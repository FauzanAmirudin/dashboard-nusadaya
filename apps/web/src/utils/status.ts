import { KATEGORI, statusKategori } from "./status-kategori";

export type PanelStatusType = "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN";

/**
 * Menghitung status standar 4 kategori berdasarkan progres checklist dan status ACC:
 * - ACC: Jika sudah di-ACC oleh admin panel
 * - AMAN: Jika semua progres 100% selesai (tapi belum ACC)
 * - PROSES: Jika progres mahasiswa > 30%
 * - BUTUH_PERHATIAN: Jika progres mahasiswa <= 30%
 */
export function calculateProgressStatus(
	completed: number,
	total: number,
	isAcc?: boolean | null,
): PanelStatusType {
	if (isAcc) return "ACC";
	if (total <= 0) return "AMAN";
	if (completed >= total) return "AMAN";
	const percentage = (completed / total) * 100;
	if (percentage > 30) return "PROSES";
	return "BUTUH_PERHATIAN";
}

/**
 * Menormalisasi string status legacy/database ke dalam 4 kategori standar
 */
export function normalizeStatus(
	rawStatus?: string | null,
	isAcc?: boolean | null,
): PanelStatusType {
	if (isAcc) return "ACC";
	if (!rawStatus) return "BUTUH_PERHATIAN";
	const upper = rawStatus.toUpperCase().trim();
	if (upper === "ACC") return "ACC";
	if (upper === "AMAN") return "AMAN";
	if (upper === "PROSES" || upper === "PERLU_PERHATIAN") return "PROSES";
	if (
		upper === "BUTUH_PERHATIAN" ||
		upper === "TIDAK_AMAN" ||
		upper === "BLOCKING" ||
		upper === "KENDALA"
	)
		return "BUTUH_PERHATIAN";
	return "PROSES";
}

/**
 * Menghitung overall status dari array modul/panel berdasarkan prioritas:
 * 1. Jika ada BUTUH_PERHATIAN -> BUTUH_PERHATIAN (merah)
 * 2. Jika ada PROSES -> PROSES (kuning)
 * 3. Jika semua ACC -> ACC (hijau)
 * 4. Jika semua AMAN atau kombinasi AMAN & ACC -> AMAN (biru langit, menunggu ACC)
 */
export function calculateOverallStatus(
	modules: Array<
		| { status?: PanelStatusType | string; isAcc?: boolean }
		| PanelStatusType
		| string
	>,
): PanelStatusType {
	if (!modules || modules.length === 0) return "AMAN";

	const normalized: PanelStatusType[] = modules.map((m) => {
		if (typeof m === "string") return normalizeStatus(m);
		if (m && typeof m === "object") {
			if (m.isAcc) return "ACC";
			return normalizeStatus(m.status);
		}
		return "BUTUH_PERHATIAN";
	});

	if (normalized.some((s) => s === "BUTUH_PERHATIAN")) return "BUTUH_PERHATIAN";
	if (normalized.some((s) => s === "PROSES")) return "PROSES";
	if (normalized.every((s) => s === "ACC")) return "ACC";
	return "AMAN";
}

const NAMA_DIVISI: Record<string, string> = {
	finance: "Keuangan",
	magang: "Magang",
};

/** Ringkasan 5 divisi: butir "Dosen per MK" dihitung di Akademik, ACC mengikuti Akademik. */
export function ringkasDivisi<
	T extends {
		id: string;
		name: string;
		completed: number;
		total: number;
		isAcc?: boolean;
	},
>(panels: T[]) {
	const dosen = panels.find((p) => p.id === "dosen");
	return panels
		.filter((p) => p.id !== "dosen")
		.map((p) => {
			const tambah = p.id === "akademik" ? dosen : undefined;
			const completed = p.completed + (tambah?.completed ?? 0);
			const total = p.total + (tambah?.total ?? 0);
			return {
				...p,
				name: NAMA_DIVISI[p.id] ?? p.name,
				completed,
				total,
				status: calculateProgressStatus(completed, total, p.isAcc),
			};
		});
}

const fromKategori = (status: PanelStatusType) => {
	const k = KATEGORI[statusKategori("kesiapan", status)];
	return {
		bg: k.bg,
		text: k.text,
		border: k.border,
		dot: k.dot,
		badgeClass: `${k.bg} ${k.text} ${k.border}`,
	};
};

/** Warna mengikuti utils/status-kategori.ts: ACC selesai, Aman menunggu ACC. */
export const PANEL_STATUS_CONFIG: Record<
	PanelStatusType,
	{
		label: string;
		shortLabel: string;
		bg: string;
		text: string;
		border: string;
		dot: string;
		badgeClass: string;
		description: string;
	}
> = {
	ACC: {
		label: "Sudah ACC",
		shortLabel: "ACC",
		...fromKategori("ACC"),
		description: "Telah divalidasi dan disetujui penuh oleh admin panel.",
	},
	AMAN: {
		label: "Aman",
		shortLabel: "Aman",
		...fromKategori("AMAN"),
		description: "Semua persyaratan selesai, menunggu persetujuan ACC.",
	},
	PROSES: {
		label: "Berproses",
		shortLabel: "Proses",
		...fromKategori("PROSES"),
		description: "Sedang dalam proses pengerjaan.",
	},
	BUTUH_PERHATIAN: {
		label: "Butuh Perhatian",
		shortLabel: "Perhatian",
		...fromKategori("BUTUH_PERHATIAN"),
		description: "Progres minim atau belum ada tindakan.",
	},
};
