"use client";

import { Check, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { formatDeviceDateTime } from "@/utils/format";
import { ODS_TOTAL } from "@/utils/panel-logic";

interface CrmTab {
	value: string;
	label: string;
}

// Nama pendek untuk daftar per tab (judul kelompok sudah memberi konteks)
const shortIndicatorName = (name: string) =>
	name
		.replace(/^(Monitoring|Laporan|Kegiatan) /, "")
		.replace("Kendali ", "")
		.replace("Kehadiran & ", "")
		.replace("Video Konten", "Video");

// Tab tempat tiap indikator dikerjakan (kunci = nama di calculateCrmChecklist)
export const INDICATOR_TAB: Record<string, string> = {
	"Monitoring Orang Tua": "monitoring",
	"Monitoring Industri": "monitoring",
	"Kendali Vocab/Bahasa": "hafalan",
	// Hanya muncul bila diwajibkan di Pengaturan (aturan ACC CRM)
	"Kehadiran & Pembiasaan": "kehadiran",
	...Object.fromEntries(
		Array.from({ length: ODS_TOTAL }, (_, i) => [
			`Laporan ODS ${i + 1}`,
			"ods",
		]),
	),
	"Laporan Pra-Magang": "pramagang",
	"Video Konten Bulanan": "pramagang",
	"Kegiatan Tri Dharma": "ods",
};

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
				aria-label={`${done} dari ${total} indikator lengkap`}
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

interface CrmAccSummaryProps {
	tabs: readonly CrmTab[];
	items: Array<{ name: string; done: boolean }>;
	completedCount: number;
	totalChecks: number;
	isAcc: boolean;
	isAllChecksDone: boolean;
	accByName?: string | null;
	accAt?: string | null;
	showChecklist: boolean;
	onToggleChecklist: () => void;
	onOpenTab: (tab: string) => void;
	/** Tombol aksi (ekspor, ACC/batalkan ACC) */
	children: ReactNode;
}

/** Kartu ringkasan ACC CRM: satu status, satu progres, satu aksi utama. */
export function CrmAccSummary({
	tabs,
	items,
	completedCount,
	totalChecks,
	isAcc,
	isAllChecksDone,
	accByName,
	accAt,
	showChecklist,
	onToggleChecklist,
	onOpenTab,
	children,
}: CrmAccSummaryProps) {
	const tone: Tone = isAcc ? "acc" : isAllChecksDone ? "siap" : "proses";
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
								ACC Divisi CRM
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
								? `oleh ${accByName || "Admin CRM"}${accAt ? ` · ${formatDeviceDateTime(accAt)}` : ""} · ${completedCount}/${totalChecks} indikator`
								: isAllChecksDone
									? "Semua indikator lengkap. Siap diberi ACC."
									: `${completedCount} dari ${totalChecks} indikator lengkap. Lengkapi sisanya di tab terkait.`}
						</p>
						<button
							type="button"
							onClick={onToggleChecklist}
							aria-expanded={showChecklist}
							aria-controls="crm-checklist"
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

			{/* Indikator dikelompokkan per tab; judul kelompok membuka tab terkait */}
			{showChecklist && (
				<div
					id="crm-checklist"
					className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5"
				>
					{tabs.map((tab) => {
						const group = items.filter(
							(it) => INDICATOR_TAB[it.name] === tab.value,
						);
						if (group.length === 0) return null;
						const done = group.filter((it) => it.done).length;
						const complete = done === group.length;
						return (
							<div key={tab.value} className="min-w-0">
								<button
									type="button"
									onClick={() => onOpenTab(tab.value)}
									aria-label={`Buka tab ${tab.label}, ${done} dari ${group.length} lengkap`}
									className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left text-sm font-semibold text-slate-900 hover:text-[#0517B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
								>
									<span>{tab.label}</span>
									<span
										className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${complete ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
									>
										{done}/{group.length}
									</span>
								</button>
								<ul>
									{group.map((it) => (
										<li
											key={it.name}
											className={`flex min-h-8 items-center gap-2 text-sm ${it.done ? "text-slate-700" : "font-semibold text-amber-800"}`}
										>
											{it.done ? (
												<Check
													aria-hidden="true"
													className="size-4 shrink-0 text-emerald-600"
												/>
											) : (
												<CircleDashed
													aria-hidden="true"
													className="size-4 shrink-0 text-amber-600"
												/>
											)}
											<span aria-hidden="true">
												{shortIndicatorName(it.name)}
											</span>
											<span className="sr-only">
												{it.name}
												{it.done ? " (lengkap)" : " (belum lengkap)"}
											</span>
										</li>
									))}
								</ul>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}
