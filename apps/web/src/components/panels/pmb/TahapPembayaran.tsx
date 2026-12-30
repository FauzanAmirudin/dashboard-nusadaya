"use client";

import { CheckCircle2, ChevronDown, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { openDocumentReview } from "@/utils/document-review";

export const formatRupiah = (num: number) => {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		maximumFractionDigits: 0,
	}).format(num || 0);
};

export interface StageItemProps {
	title: string;
	nominal: number;
	desc: string;
	status: "LUNAS" | "SEBAGIAN" | "BELUM_BAYAR" | boolean;
	statusBadgeLabel?: string;
	paidDate?: string | null;
	buktiBayarUrl?: string | null;
	secondaryBuktiUrl?: string | null;
	secondaryBuktiLabel?: string;
	progress?: {
		paid: number;
		total: number;
		percentage: number;
	};
	subDetails?: Array<{
		label: string;
		nominal: number;
		paidDate?: string | null;
		buktiBayarUrl?: string | null;
	}>;
}

/** Kartu satu tahap pembayaran (nominal, status, bukti, riwayat cicilan). */
export function TahapPembayaran({
	studentId,
	title,
	nominal,
	desc,
	status,
	statusBadgeLabel,
	paidDate,
	buktiBayarUrl,
	secondaryBuktiUrl,
	secondaryBuktiLabel,
	progress,
	subDetails,
}: StageItemProps & { studentId: number }) {
	const isLunas = status === "LUNAS" || status === true;
	const isSebagian = status === "SEBAGIAN";

	const pill = isLunas
		? {
				cls: "bg-emerald-100 text-emerald-800",
				text: statusBadgeLabel || "Lunas",
			}
		: isSebagian
			? {
					cls: "bg-amber-100 text-amber-800",
					text: statusBadgeLabel || `Sebagian (${progress?.percentage ?? 0}%)`,
				}
			: {
					cls: "bg-slate-100 text-slate-700",
					text: statusBadgeLabel || "Belum lunas",
				};

	return (
		<div
			className={`rounded-lg border p-4 space-y-3 ${isLunas ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-white"}`}
		>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0 flex-1">
					<h4 className="text-sm font-semibold text-slate-900">{title}</h4>
					<p className="text-xs text-slate-500 mt-0.5">{desc}</p>
					<p className="mt-1.5 font-mono text-base font-bold text-slate-900">
						{formatRupiah(nominal)}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
					<span
						className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill.cls}`}
					>
						{pill.text}
					</span>
					<div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
						{buktiBayarUrl && (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() =>
									openDocumentReview(
										studentId,
										buktiBayarUrl,
										`Bukti Pembayaran — ${title}.pdf`,
									)
								}
								className="h-9 px-3 text-xs font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 gap-1.5 cursor-pointer"
							>
								<Eye className="w-3 h-3" />
								Lihat Bukti
							</Button>
						)}

						{secondaryBuktiUrl && (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() =>
									openDocumentReview(
										studentId,
										secondaryBuktiUrl,
										`Bukti ${secondaryBuktiLabel || "Dokumen"} — ${title}.pdf`,
									)
								}
								className="h-9 px-3 text-xs font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 gap-1.5 cursor-pointer"
							>
								<Eye className="w-3 h-3" />
								{secondaryBuktiLabel || "Bukti Dokumen"}
							</Button>
						)}
					</div>
				</div>
			</div>

			{/* Progress bar realisasi cicilan */}
			{progress && (isSebagian || (progress.paid > 0 && !isLunas)) && (
				<div>
					<div className="flex items-center justify-between text-xs text-slate-600 mb-1">
						<span>
							Realisasi:{" "}
							<strong className="text-amber-700 font-mono">
								{formatRupiah(progress.paid)}
							</strong>{" "}
							/ {formatRupiah(progress.total)}
						</span>
						<span className="font-bold text-amber-700">
							{progress.percentage}%
						</span>
					</div>
					<div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
						<div
							className="bg-amber-500 h-full rounded-full transition-all duration-300"
							style={{
								width: `${Math.min(100, Math.max(0, progress.percentage))}%`,
							}}
						/>
					</div>
				</div>
			)}

			{/* Riwayat cicilan: tertutup secara default */}
			{subDetails && subDetails.length > 0 && (
				<Collapsible>
					<CollapsibleTrigger className="group inline-flex min-h-9 items-center gap-1.5 rounded-md text-xs font-semibold text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
						Lihat riwayat cicilan ({subDetails.length})
						<ChevronDown className="w-3.5 h-3.5 transition-transform group-data-[panel-open]:rotate-180" />
					</CollapsibleTrigger>
					<CollapsibleContent>
						<div className="mt-2 grid gap-1.5">
							{subDetails.map((sub, idx) => (
								<div
									key={idx}
									className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-[11px]"
								>
									<div className="flex items-center gap-2 min-w-0">
										<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
										<div className="min-w-0 truncate">
											<span className="font-semibold text-slate-800">
												{sub.label}
											</span>
											<span className="text-slate-400 mx-1">•</span>
											<span className="font-mono font-bold text-emerald-700">
												{formatRupiah(sub.nominal)}
											</span>
											{sub.paidDate && (
												<span className="text-[10px] text-slate-400 block sm:inline sm:ml-1">
													(
													{new Date(sub.paidDate).toLocaleDateString("id-ID", {
														day: "numeric",
														month: "short",
														year: "numeric",
													})}
													)
												</span>
											)}
										</div>
									</div>

									{sub.buktiBayarUrl && (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() =>
												openDocumentReview(
													studentId,
													sub.buktiBayarUrl!,
													`Bukti Pembayaran — ${sub.label}.pdf`,
												)
											}
											className="h-5 px-1.5 text-[10px] font-semibold text-[#0517B0] hover:bg-blue-50 gap-1 shrink-0 cursor-pointer"
										>
											<Eye className="w-3 h-3" />
											Bukti
										</Button>
									)}
								</div>
							))}
						</div>
					</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
}
