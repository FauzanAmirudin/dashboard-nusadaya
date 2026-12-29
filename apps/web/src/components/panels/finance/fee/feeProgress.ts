export interface FeeLog {
	id: number;
	terminNumber?: number | null;
	amount?: number | null;
	disbursedAt?: string | null;
	notes?: string | null;
	transferProofUrl?: string | null;
	transferProofFileName?: string | null;
	disbursedByUser?: { fullName?: string | null } | null;
}

export interface FeeRecipient {
	id: number;
	kategori: string;
	namaReferral: string;
	namaInstitusi?: string | null;
	namaBank?: string | null;
	noRekening?: string | null;
	noHp?: string | null;
	nominalFee?: number | null;
	statusPencairan?: string | null;
	invoiceFileUrl?: string | null;
	disbursementLogs?: FeeLog[];
}

export const sumLogs = (logs: FeeLog[]) =>
	logs.reduce((sum, l) => sum + (l.amount || 0), 0);

/** Kemajuan pencairan satu penerima; tanpa riwayat termin, status manual yang dipakai. */
export function recipientProgress(r: FeeRecipient) {
	const logs = r.disbursementLogs || [];
	const target = r.nominalFee || 0;
	const manualPaid = r.statusPencairan === "sudah_dibayarkan";
	const totalCair = logs.length > 0 ? sumLogs(logs) : manualPaid ? target : 0;
	const isFullyPaid =
		(target > 0 && totalCair >= target) || (logs.length === 0 && manualPaid);
	return {
		logs,
		target,
		totalCair,
		sisa: Math.max(0, target - totalCair),
		isFullyPaid,
		isPartial: totalCair > 0 && !isFullyPaid,
	};
}
