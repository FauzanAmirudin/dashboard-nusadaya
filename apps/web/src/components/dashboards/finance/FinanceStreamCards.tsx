"use client";

import { Button } from "@/components/ui/button";
import type { StreamItem } from "@/hooks/useFinanceProjections";

export function formatRupiah(num: number): string {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		minimumFractionDigits: 0,
		maximumFractionDigits: 0,
	}).format(num || 0);
}

interface FinanceStreamCardsProps {
	streams: StreamItem[];
	total: {
		target: number;
		targetSemester?: number;
		targetBulanan?: number;
		realisasi: number;
		percentage: number;
		sisa: number;
		surplus: number;
	};
	selectedCohort: string;
	canEdit: boolean;
	onOpenEditModal: () => void;
	isLoading?: boolean;
}

interface CardProps {
	title: string;
	percentage: number;
	realisasi: number;
	target: number;
	sisa: number;
	surplus: number;
	emphasis?: boolean;
	doneText: string;
	remainText: string;
}

function ProgressCard({
	title,
	percentage,
	realisasi,
	target,
	sisa,
	surplus,
	emphasis,
	doneText,
	remainText,
}: CardProps) {
	const done = target > 0 && realisasi >= target;
	return (
		<div
			className={`rounded-xl border bg-white p-4 sm:p-5 ${
				emphasis ? "border-[#0517B0]/40" : "border-slate-200/90"
			}`}
		>
			<div className="flex items-baseline justify-between gap-3">
				<h4 className="min-w-0 break-words text-sm font-semibold text-slate-900">
					{title}
				</h4>
				<span className="shrink-0 font-mono text-xs font-semibold text-slate-500">
					{percentage}%
				</span>
			</div>
			<div
				className={`mt-3 break-words font-mono text-xl font-bold tracking-tight sm:text-2xl ${
					emphasis ? "text-[#0517B0]" : "text-slate-900"
				}`}
			>
				{formatRupiah(realisasi)}
			</div>
			<div className="text-xs text-slate-500">dari {formatRupiah(target)}</div>
			<div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
				<div
					className="h-full rounded-full bg-[#0517B0]"
					style={{ width: `${Math.min(100, percentage)}%` }}
				/>
			</div>
			<div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
				{target <= 0 ? (
					<span>Target belum diisi</span>
				) : done ? (
					<span className="font-semibold text-emerald-700">{doneText}</span>
				) : (
					<span>
						{remainText}: {formatRupiah(sisa)}
					</span>
				)}
				{target > 0 && surplus > 0 && (
					<span className="font-semibold text-[#0517B0]">
						+{formatRupiah(surplus)}
					</span>
				)}
			</div>
		</div>
	);
}

export function FinanceStreamCards({
	streams,
	total,
	canEdit,
	onOpenEditModal,
}: FinanceStreamCardsProps) {
	return (
		<section className="space-y-4">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h2 className="text-base font-semibold text-slate-900">
					Target vs Uang Masuk per Sumber
				</h2>
				{canEdit && (
					<Button
						variant="outline"
						onClick={onOpenEditModal}
						className="h-11 w-full border-slate-200 text-sm font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-9 sm:w-auto sm:text-xs"
					>
						Ubah Target
					</Button>
				)}
			</div>

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{streams.map((s) => (
					<ProgressCard
						key={s.category}
						title={s.label}
						percentage={s.percentage}
						realisasi={s.realisasi}
						target={s.target}
						sisa={s.sisa}
						surplus={s.surplus}
						doneText="✓ Target Terpenuhi"
						remainText="Sisa"
					/>
				))}
				<ProgressCard
					emphasis
					title="Total Agregat Eksekutif"
					percentage={total.percentage}
					realisasi={total.realisasi}
					target={total.target}
					sisa={total.sisa}
					surplus={total.surplus}
					doneText="✓ Melebihi Target"
					remainText="Defisit"
				/>
			</div>
		</section>
	);
}
