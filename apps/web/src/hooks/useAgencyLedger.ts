import { useQuery } from "@tanstack/react-query";
import { API_URL, getToken } from "@/lib/eden";

export interface AgencyLedger {
	total: number;
	terbayar: number;
	sisa: number;
	lunas: boolean;
	payments: {
		id: number;
		nominal: number;
		paidDate: string;
		proof: { fileName: string; fileUrl: string } | null;
	}[];
}

export const agencyLedgerKey = (studentId: number) =>
	["agency-ledger", studentId] as const;

// shortcut: fetch langsung (pola yang sama dengan DocumentUpload) karena rute multipart bersarang belum dipakai lewat Eden di repo ini; pindah ke Eden bila sudah ada contohnya.
/** Panggil rute buku pembayaran agensi; melempar Error berisi pesan server bila gagal. */
export async function agencyLedgerFetch(
	studentId: number,
	path: string,
	init?: { method?: string; body?: BodyInit; json?: object },
): Promise<AgencyLedger> {
	const res = await fetch(
		`${API_URL}/students/${studentId}/finance/agency-ledger${path}`,
		{
			method: init?.method ?? "GET",
			headers: {
				Authorization: `Bearer ${getToken()}`,
				...(init?.json ? { "Content-Type": "application/json" } : {}),
			},
			body: init?.json ? JSON.stringify(init.json) : init?.body,
		},
	);
	const json = (await res.json()) as {
		success?: boolean;
		message?: string;
		data?: AgencyLedger;
	};
	if (!res.ok || !json.success || !json.data) {
		throw new Error(json.message || "Gagal memproses pembayaran agensi");
	}
	return json.data;
}

export function useAgencyLedger(studentId: number) {
	return useQuery({
		queryKey: agencyLedgerKey(studentId),
		queryFn: () => agencyLedgerFetch(studentId, ""),
	});
}
