/** Logika keputusan akhir direksi. Diekspor ulang dari panel-logic.ts. */
export const KEPUTUSAN_CONFIG_DATA = {
	menunggu: {
		label: "Menunggu Evaluasi",
		color: "slate",
		description: "Belum ada keputusan yang ditetapkan",
		bg: "bg-slate-50",
		border: "border-slate-200",
		text: "text-slate-700",
	},
	lanjut_interview: {
		label: "Lanjut Interview",
		color: "amber",
		description: "Mahasiswa diizinkan mengikuti sesi interview",
		bg: "bg-amber-50",
		border: "border-amber-200",
		text: "text-amber-700",
	},
	ttd_kontrak: {
		label: "Boleh TTD Kontrak",
		color: "blue",
		description: "Mahasiswa diizinkan menandatangani kontrak magang",
		bg: "bg-blue-50",
		border: "border-blue-200",
		text: "text-blue-700",
	},
	layak_berangkat: {
		label: "Layak Berangkat",
		color: "emerald",
		description: "Mahasiswa dinyatakan layak untuk berangkat",
		bg: "bg-emerald-50",
		border: "border-emerald-200",
		text: "text-emerald-700",
	},
	remedial: {
		label: "Remedial",
		color: "rose",
		description: "Mahasiswa perlu perbaikan sebelum lanjut",
		bg: "bg-rose-50",
		border: "border-rose-200",
		text: "text-rose-700",
	},
} as const;

export type EvaluatorDecisionType = keyof typeof KEPUTUSAN_CONFIG_DATA;

export function getKeputusanConfig(
	decision: string | null | undefined,
): (typeof KEPUTUSAN_CONFIG_DATA)[EvaluatorDecisionType] {
	if (!decision || !(decision in KEPUTUSAN_CONFIG_DATA)) {
		return KEPUTUSAN_CONFIG_DATA.menunggu;
	}
	return KEPUTUSAN_CONFIG_DATA[decision as EvaluatorDecisionType];
}

export function canMakeFinalDecision(
	panelsData:
		| {
				pmbAcc?: { isAcc?: boolean | null };
				crmAcc?: { isAcc?: boolean | null };
				financeAcc?: { isAcc?: boolean | null };
				academicAcc?: { isAcc?: boolean | null };
				internshipAcc?: { isAcc?: boolean | null };
		  }
		| null
		| undefined,
): boolean {
	if (!panelsData) return false;

	// Dosen & PA berada di bawah Akademik: ACC Akademik sudah mewakili keduanya.
	const coreAccs = [
		Boolean(panelsData.pmbAcc?.isAcc),
		Boolean(panelsData.crmAcc?.isAcc),
		Boolean(panelsData.financeAcc?.isAcc),
		Boolean(panelsData.academicAcc?.isAcc),
		Boolean(panelsData.internshipAcc?.isAcc),
	];

	return coreAccs.every(Boolean);
}
