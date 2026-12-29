"use client";

import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { StreamItem } from "@/hooks/useFinanceProjections";
import { formatRupiah } from "./FinanceStreamCards";

interface Totals {
	target: number;
	targetSemester?: number;
	targetBulanan?: number;
	realisasi: number;
	percentage: number;
	sisa: number;
	surplus: number;
}

interface FinanceProjectionTableProps {
	streams: StreamItem[];
	total: Totals;
}

interface Row {
	key: string;
	label: string;
	subLabel?: string;
	target: number;
	bulanan: number;
	semester: number;
	realisasi: number;
	sisa: number;
	surplus: number;
	percentage: number;
	strong?: boolean;
}

const statusText = (pct: number) =>
	pct >= 100 ? "✓ Tercapai" : pct >= 50 ? "Berjalan Baik" : "Perlu Dikejar";

function SisaText({ r }: { r: Row }) {
	return r.realisasi >= r.target ? (
		<span className="text-emerald-700">+{formatRupiah(r.surplus)}</span>
	) : (
		<span className="text-rose-600">-{formatRupiah(r.sisa)}</span>
	);
}

/** Rincian per sumber: dipakai di dalam accordion "Rincian per sumber". */
export function FinanceProjectionTable({
	streams,
	total,
}: FinanceProjectionTableProps) {
	const rows: Row[] = [
		...streams.map((s) => ({
			key: s.category,
			label: s.label,
			subLabel: s.subLabel,
			target: s.target,
			bulanan: s.targetBulanan || Math.round(s.target / 12),
			semester: s.targetSemester || Math.round(s.target / 2),
			realisasi: s.realisasi,
			sisa: s.sisa,
			surplus: s.surplus,
			percentage: s.percentage,
		})),
		{
			key: "total",
			label: "Total Agregat Institusi",
			target: total.target,
			bulanan: total.targetBulanan || Math.round(total.target / 12),
			semester: total.targetSemester || Math.round(total.target / 2),
			realisasi: total.realisasi,
			sisa: total.sisa,
			surplus: total.surplus,
			percentage: total.percentage,
			strong: true,
		},
	];

	return (
		<div>
			{/* Layar ≥640px: tabel */}
			<div className="hidden sm:block">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead className="text-xs font-medium text-slate-500">
								Sumber Pendapatan
							</TableHead>
							<TableHead className="text-right text-xs font-medium text-slate-500">
								Target
							</TableHead>
							<TableHead className="text-right text-xs font-medium text-slate-500">
								Realisasi Masuk
							</TableHead>
							<TableHead className="text-right text-xs font-medium text-slate-500">
								Sisa / Surplus
							</TableHead>
							<TableHead className="text-right text-xs font-medium text-slate-500">
								Capaian
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((r) => (
							<TableRow
								key={r.key}
								className={r.strong ? "border-t border-slate-300" : undefined}
							>
								<TableCell className="whitespace-normal">
									<div
										className={`text-sm text-slate-900 ${r.strong ? "font-bold" : "font-medium"}`}
									>
										{r.label}
									</div>
									{r.subLabel && (
										<div className="text-xs text-slate-500">{r.subLabel}</div>
									)}
								</TableCell>
								<TableCell className="text-right font-mono text-xs text-slate-700">
									<div>{formatRupiah(r.target)}</div>
									<div className="text-[11px] text-slate-400">
										{formatRupiah(r.bulanan)}/bln · {formatRupiah(r.semester)}
										/sem
									</div>
								</TableCell>
								<TableCell className="text-right font-mono text-xs font-semibold text-slate-900">
									{formatRupiah(r.realisasi)}
								</TableCell>
								<TableCell className="text-right font-mono text-xs font-medium">
									<SisaText r={r} />
								</TableCell>
								<TableCell className="text-right text-xs">
									<div className="font-mono font-semibold text-slate-900">
										{r.percentage}%
									</div>
									<div className="text-[11px] text-slate-500">
										{statusText(r.percentage)}
									</div>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			{/* Ponsel: daftar satu kolom, tanpa scroll samping */}
			<ul className="divide-y divide-slate-100 sm:hidden">
				{rows.map((r) => (
					<li key={r.key} className="space-y-2 py-4">
						<div className="flex items-baseline justify-between gap-3">
							<span
								className={`min-w-0 break-words text-sm text-slate-900 ${r.strong ? "font-bold" : "font-medium"}`}
							>
								{r.label}
							</span>
							<span className="shrink-0 font-mono text-xs font-semibold text-slate-500">
								{r.percentage}% · {statusText(r.percentage)}
							</span>
						</div>
						<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
							<dt className="text-slate-500">Target</dt>
							<dd className="text-right font-mono text-slate-700">
								{formatRupiah(r.target)}
							</dd>
							<dt className="text-slate-500">Per bulan / semester</dt>
							<dd className="break-words text-right font-mono text-slate-500">
								{formatRupiah(r.bulanan)} · {formatRupiah(r.semester)}
							</dd>
							<dt className="text-slate-500">Realisasi Masuk</dt>
							<dd className="text-right font-mono font-semibold text-slate-900">
								{formatRupiah(r.realisasi)}
							</dd>
							<dt className="text-slate-500">Sisa / Surplus</dt>
							<dd className="text-right font-mono font-medium">
								<SisaText r={r} />
							</dd>
						</dl>
					</li>
				))}
			</ul>
		</div>
	);
}
