"use client";

import { useAgencyLedger } from "@/hooks/useAgencyLedger";
import { formatRupiah } from "@/utils/format";

/** Ringkasan baca-saja pembayaran kampus ke agensi; dicatat Finance di Tab Keuangan. */
export function AgencyPaymentSummary({ studentId }: { studentId: number }) {
	const { data } = useAgencyLedger(studentId);
	if (!data) return null;
	return (
		<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
			<div className="flex items-baseline justify-between gap-3">
				<h3 className="text-sm font-bold text-slate-900 sm:text-base">
					Pembayaran Kampus ke Agensi
				</h3>
				<span
					className={`shrink-0 text-sm font-semibold ${data.lunas ? "text-emerald-700" : "text-slate-500"}`}
				>
					{data.lunas ? "Lunas" : "Belum lunas"}
				</span>
			</div>
			<p className="mt-1 text-sm text-slate-700">
				{data.total > 0
					? `Terbayar ${formatRupiah(data.terbayar)} dari ${formatRupiah(data.total)}`
					: "Total biaya belum diisi Finance"}
			</p>
			<p className="mt-0.5 text-xs text-slate-500">
				Dicatat oleh Finance, hanya baca.
			</p>
		</section>
	);
}
