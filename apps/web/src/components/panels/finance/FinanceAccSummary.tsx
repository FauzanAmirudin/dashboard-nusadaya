"use client";

import { Check, CircleDashed, MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDeviceDateTime } from "@/utils/format";
import type { FinanceCheckKey } from "@/utils/panel-logic";

type Tone = "acc" | "siap" | "proses";

const TONE = {
	acc: {
		ring: "stroke-emerald-500",
		pill: "bg-emerald-50 text-emerald-800 ring-emerald-200",
		label: "Sudah ACC",
	},
	siap: {
		ring: "stroke-[#0517B0]",
		pill: "bg-blue-50 text-[#0517B0] ring-blue-200",
		label: "Siap di-ACC",
	},
	proses: {
		ring: "stroke-amber-500",
		pill: "bg-amber-50 text-amber-800 ring-amber-200",
		label: "Dalam proses",
	},
} as const;

function ProgressRing({
	done,
	total,
	className,
}: {
	done: number;
	total: number;
	className: string;
}) {
	const r = 24;
	const c = 2 * Math.PI * r;
	const pct = total > 0 ? done / total : 0;
	return (
		<div className="relative size-14 shrink-0">
			<svg
				viewBox="0 0 56 56"
				role="img"
				aria-label={`${done} dari ${total} tagihan lunas`}
				className="size-full -rotate-90"
			>
				<circle
					cx="28"
					cy="28"
					r={r}
					fill="none"
					strokeWidth="6"
					className="stroke-slate-100"
				/>
				<circle
					cx="28"
					cy="28"
					r={r}
					fill="none"
					strokeWidth="6"
					strokeLinecap="round"
					strokeDasharray={c}
					strokeDashoffset={c * (1 - pct)}
					className={`${className} transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none`}
				/>
			</svg>
			<span
				aria-hidden="true"
				className="absolute inset-0 flex items-center justify-center text-[13px] font-bold tabular-nums text-slate-900"
			>
				{Math.round(pct * 100)}%
			</span>
		</div>
	);
}

interface FinanceCheckItem {
	key?: string;
	name: string;
	done: boolean;
	notApplicable?: boolean;
	note?: string | null;
}

interface FinanceAccSummaryProps {
	items: FinanceCheckItem[];
	completedCount: number;
	totalChecks: number;
	isAcc: boolean;
	isReady: boolean;
	accByName?: string | null;
	accAt?: string | null;
	showChecklist: boolean;
	onToggleChecklist: () => void;
	canEdit: boolean;
	naSavingKey: string | null;
	onToggleNotApplicable: (key: FinanceCheckKey, next: boolean) => void;
	/** Tombol aksi (ACC / batalkan ACC) */
	children: ReactNode;
}

/** Kartu ringkasan ACC Keuangan: satu status, satu progres, satu aksi utama. */
export function FinanceAccSummary({
	items,
	completedCount,
	totalChecks,
	isAcc,
	isReady,
	accByName,
	accAt,
	showChecklist,
	onToggleChecklist,
	canEdit,
	naSavingKey,
	onToggleNotApplicable,
	children,
}: FinanceAccSummaryProps) {
	const tone: Tone = isAcc ? "acc" : isReady ? "siap" : "proses";
	const t = TONE[tone];

	return (
		<section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
			<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div className="flex min-w-0 flex-1 items-start gap-4">
					<ProgressRing
						done={completedCount}
						total={totalChecks}
						className={t.ring}
					/>
					<div className="min-w-0">
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
							<h2 className="text-base font-bold text-slate-900">
								ACC Divisi Keuangan
							</h2>
							<span
								className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${t.pill}`}
							>
								{isAcc && <Check className="size-3.5" aria-hidden="true" />}
								{t.label}
							</span>
						</div>
						<p className="mt-1 text-sm text-slate-600">
							{isAcc
								? `oleh ${accByName || "Tim Keuangan"}${accAt ? ` · ${formatDeviceDateTime(accAt)}` : ""} · ${completedCount}/${totalChecks} lunas`
								: isReady
									? "Semua tagihan yang berlaku sudah lunas. Siap diberi ACC."
									: `${completedCount} dari ${totalChecks} tagihan lunas. Lunasi sisanya sebelum ACC.`}
						</p>
						<button
							type="button"
							onClick={onToggleChecklist}
							aria-expanded={showChecklist}
							aria-controls="finance-checklist"
							className="mt-1 min-h-11 cursor-pointer rounded-sm text-sm font-semibold text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
						>
							{showChecklist ? "Sembunyikan rincian" : "Tampilkan rincian"}
						</button>
					</div>
				</div>

				<div className="flex w-full flex-wrap items-center gap-2 sm:w-auto shrink-0 [&>button]:flex-1 sm:[&>button]:flex-none">
					{children}
				</div>
			</div>

			{showChecklist && (
				<ul
					id="finance-checklist"
					className="mt-5 divide-y divide-slate-100 border-t border-slate-100"
				>
					{items.map((item) => (
						<li
							key={item.key ?? item.name}
							className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
						>
							<div className="flex min-w-0 items-start gap-2">
								{item.done || item.notApplicable ? (
									<Check
										aria-hidden="true"
										className="mt-0.5 size-4 shrink-0 text-emerald-600"
									/>
								) : (
									<CircleDashed
										aria-hidden="true"
										className="mt-0.5 size-4 shrink-0 text-amber-600"
									/>
								)}
								<div className="min-w-0">
									<p className="break-words text-sm font-semibold text-slate-900">
										{item.name}
									</p>
									<p
										className={`text-sm ${
											item.notApplicable
												? "text-slate-500"
												: item.done
													? "text-emerald-700"
													: "text-amber-700"
										}`}
									>
										{item.notApplicable
											? `Tidak berlaku${item.note ? ` — ${item.note}` : ""}`
											: item.done
												? "Lunas"
												: "Belum lunas"}
									</p>
								</div>
							</div>
							{canEdit && item.key && (
								<DropdownMenu>
									<DropdownMenuTrigger
										disabled={naSavingKey === item.key}
										aria-label={`Lainnya untuk ${item.name}`}
										className="flex size-11 shrink-0 cursor-pointer items-center justify-center self-start rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 disabled:opacity-50 sm:size-9 sm:self-auto"
									>
										<MoreHorizontal aria-hidden="true" className="size-4" />
									</DropdownMenuTrigger>
									<DropdownMenuContent
										align="end"
										sideOffset={4}
										className="w-56 min-w-56"
									>
										<DropdownMenuItem
											className="min-h-11 px-3 text-sm sm:min-h-9"
											onClick={() =>
												onToggleNotApplicable(
													item.key as FinanceCheckKey,
													!item.notApplicable,
												)
											}
										>
											{item.notApplicable
												? "Jadikan tagihan"
												: "Tandai tidak berlaku"}
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
