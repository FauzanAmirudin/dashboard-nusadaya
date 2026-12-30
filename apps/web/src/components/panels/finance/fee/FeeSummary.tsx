"use client";

import { Button } from "@/components/ui/button";
import { formatRupiah } from "@/utils/format";

interface FeeSummaryProps {
	total: number;
	allocated: number;
	recipientCount: number;
	paid: number;
	canEdit: boolean;
	onEdit: () => void;
}

/** Ringkasan plafon biaya promosi: satu blok angka, satu teks status. */
export function FeeSummary({
	total,
	allocated,
	recipientCount,
	paid,
	canEdit,
	onEdit,
}: FeeSummaryProps) {
	const sisa = total - allocated;
	const status =
		total <= 0
			? { text: "Plafon belum ditentukan", cls: "text-slate-500" }
			: sisa === 0
				? { text: "Alokasi pas 100%", cls: "text-emerald-700" }
				: sisa > 0
					? {
							text: `Sisa alokasi ${formatRupiah(sisa)}`,
							cls: "text-amber-700",
						}
					: {
							text: `Alokasi lebih ${formatRupiah(Math.abs(sisa))}`,
							cls: "text-rose-600",
						};
	const items = [
		{ label: "Plafon", value: formatRupiah(total) },
		{
			label: `Dialokasikan (${recipientCount} orang)`,
			value: formatRupiah(allocated),
		},
		{ label: "Sudah dicairkan", value: formatRupiah(paid) },
		{
			label: "Belum dicairkan",
			value: formatRupiah(Math.max(0, allocated - paid)),
		},
	];

	return (
		<section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h3 className="text-base font-bold text-slate-900 sm:text-lg">
						Biaya Promosi & Iklan
					</h3>
					<p className={`mt-0.5 text-sm font-semibold ${status.cls}`}>
						{status.text}
					</p>
				</div>
				{canEdit && (
					<Button
						type="button"
						onClick={onEdit}
						className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
					>
						Atur Biaya Promosi
					</Button>
				)}
			</div>
			<dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
				{items.map((i) => (
					<div key={i.label} className="min-w-0">
						<dt className="text-xs text-slate-500">{i.label}</dt>
						<dd className="mt-0.5 truncate font-mono text-sm font-bold text-slate-900">
							{i.value}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
