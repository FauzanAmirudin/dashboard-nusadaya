"use client";

import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatRupiah } from "@/utils/format";
import { CollapseToggle, useCollapse } from "./CollapseToggle";

interface PartisiBiayaCardProps {
	totalBiaya: number;
	formData: any;
	sisaAlokasi: number;
	isMatched: boolean;
	canEdit: boolean;
	openPartitionModal: () => void;
	regPct: number;
	semPct: number;
	intPct: number;
	kebPct: number;
	curRegistrasi: number;
	curSemestersTotal: number;
	curInterview: number;
	curKeberangkatan: number;
	isRegistrasiLunas: boolean;
	semestersLunasCount: number;
	isInterviewLunas: boolean;
	isKeberangkatanLunas: boolean;
	destinationCountry?: string | null;
	pmbDp?: number;
	// Dana Talangan specific props
	hasAdminTalanganDoc?: boolean;
	adminTalaganNominal?: number;
	totalTahap1Nominal?: number;
	totalTahap2Nominal?: number;
	t1Paid?: number;
	t2Paid?: number;
	isTahap1Lunas?: boolean;
	isTahap2Lunas?: boolean;
}
export function PartisiBiayaCard({
	totalBiaya,
	formData,
	sisaAlokasi,
	isMatched,
	canEdit,
	openPartitionModal,
	regPct,
	semPct,
	intPct,
	kebPct,
	curRegistrasi,
	curSemestersTotal,
	curInterview,
	curKeberangkatan,
	isRegistrasiLunas,
	semestersLunasCount,
	isInterviewLunas,
	isKeberangkatanLunas,
	destinationCountry,
	pmbDp = 0,
	hasAdminTalanganDoc = false,
	adminTalaganNominal = 0,
	totalTahap1Nominal = 0,
	totalTahap2Nominal = 0,
	t1Paid = 0,
	t2Paid = 0,
	isTahap1Lunas = false,
	isTahap2Lunas = false,
}: PartisiBiayaCardProps) {
	const destination = formData?.destinationCountry || destinationCountry;
	const isMalaysia = (destination || "").toLowerCase().includes("malaysia");
	const penempatanLabel = isMalaysia
		? "Penempatan Magang D3 Malaysia / Keberangkatan"
		: "Penempatan Magang Taiwan / Keberangkatan";
	const penempatanShortLabel = isMalaysia
		? `4. Penempatan Malaysia (${kebPct}%)`
		: `4. Penempatan Taiwan (${kebPct}%)`;
	const isTalangan = formData?.metodePembayaran === "dana_talangan";
	const isTalanganSatuTahap =
		isTalangan && formData?.talanganTipe === "1_tahap";

	const t1Pct =
		totalBiaya > 0
			? Math.min(100, Math.round((totalTahap1Nominal / totalBiaya) * 100))
			: 0;
	const t2Pct =
		totalBiaya > 0
			? Math.min(100, Math.round((totalTahap2Nominal / totalBiaya) * 100))
			: 0;
	const adminPct =
		totalBiaya > 0
			? Math.min(100, Math.round((adminTalaganNominal / totalBiaya) * 100))
			: 0;

	const isAdminLunas = Boolean(
		formData?.adminTalaganStatus || hasAdminTalanganDoc,
	);

	const posLunas = isTalangan
		? [
				isRegistrasiLunas,
				isAdminLunas,
				...(isTalanganSatuTahap ? [] : [isTahap1Lunas]),
				isTahap2Lunas,
			]
		: [
				isRegistrasiLunas,
				semestersLunasCount >= 1,
				isInterviewLunas,
				isKeberangkatanLunas,
			];
	const posLunasCount = posLunas.filter(Boolean).length;
	const pos = useCollapse(posLunasCount < posLunas.length);

	return (
		<div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
			<div className="flex flex-col gap-4">
				<div className="min-w-0">
					<h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
						{isTalangan
							? "Tahapan & Plafon Dana Talangan"
							: "Partisi Biaya Pendidikan"}
					</h3>
					<p className="mt-0.5 text-sm text-slate-500">
						{isTalangan
							? isTalanganSatuTahap
								? "Skema Talangan (1 Tahap — Keberangkatan)"
								: "Skema Talangan (2 Tahap — Bertahap)"
							: "Skema Mandiri (4 Partisi)"}
					</p>
				</div>

				<div className="flex flex-col items-stretch gap-3 sm:items-start">
					<div>
						<p className="text-xs text-slate-500">Total Biaya (PMB)</p>
						<p className="text-lg font-bold leading-tight text-slate-900">
							{formatRupiah(totalBiaya)}
						</p>
					</div>

					{totalBiaya > 0 ? (
						<span
							className={`text-sm font-semibold ${
								isMatched
									? "text-emerald-700"
									: sisaAlokasi > 0
										? "text-amber-700"
										: "text-rose-700"
							}`}
						>
							{isMatched
								? "Alokasi Pas 100%"
								: sisaAlokasi > 0
									? `Sisa: ${formatRupiah(sisaAlokasi)}`
									: `Lebih: ${formatRupiah(Math.abs(sisaAlokasi))}`}
						</span>
					) : (
						<span className="text-sm text-slate-500">Belum Ditentukan</span>
					)}

					{canEdit && (
						<Button
							onClick={openPartitionModal}
							className="h-11 w-full rounded-lg bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-10 sm:w-auto"
						>
							Atur Pembagian
						</Button>
					)}
				</div>
			</div>

			{/* Skema belum ditentukan PMB */}
			{totalBiaya === 0 && (
				<p className="rounded-lg bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
					Total biaya dan DP belum ditentukan PMB, jadi semua pos bernilai Rp 0.
					Nominal muncul setelah PMB mengisinya di Panel PMB &gt; Tab Skema
					Keuangan.
				</p>
			)}

			{/* Allocation Progress Bar & Method-specific Metric Boxes */}
			<div className="space-y-2.5 pt-2 border-t border-slate-100">
				{/* Multi-segment bar */}
				<div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex gap-0.5 p-0.5">
					{totalBiaya > 0 ? (
						<>
							{regPct > 0 && (
								<div
									style={{ width: `${regPct}%` }}
									className="h-full bg-sky-500 rounded-xs transition-all duration-500"
									title={`Registrasi Awal: ${regPct}% (${formatRupiah(curRegistrasi)})`}
								/>
							)}
							{isTalangan ? (
								<>
									{adminPct > 0 && (
										<div
											style={{ width: `${adminPct}%` }}
											className="h-full bg-violet-500 rounded-xs transition-all duration-500"
											title={`Administrasi Talangan: ${adminPct}% (${formatRupiah(adminTalaganNominal)})`}
										/>
									)}
									{!isTalanganSatuTahap && t1Pct > 0 && (
										<div
											style={{ width: `${t1Pct}%` }}
											className="h-full bg-amber-500 rounded-xs transition-all duration-500"
											title={`Talangan Tahap 1: ${t1Pct}% (${formatRupiah(totalTahap1Nominal)})`}
										/>
									)}
									{t2Pct > 0 && (
										<div
											style={{ width: `${t2Pct}%` }}
											className="h-full bg-emerald-500 rounded-xs transition-all duration-500"
											title={`${isTalanganSatuTahap ? "Talangan Keberangkatan" : "Talangan Tahap 2"}: ${t2Pct}% (${formatRupiah(totalTahap2Nominal)})`}
										/>
									)}
								</>
							) : (
								<>
									{semPct > 0 && (
										<div
											style={{ width: `${semPct}%` }}
											className="h-full bg-indigo-500 rounded-xs transition-all duration-500"
											title={`SPP Semester 1: ${semPct}% (${formatRupiah(curSemestersTotal)})`}
										/>
									)}
									{intPct > 0 && (
										<div
											style={{ width: `${intPct}%` }}
											className="h-full bg-amber-500 rounded-xs transition-all duration-500"
											title={`Kontrak Magang / Suhan: ${intPct}% (${formatRupiah(curInterview)})`}
										/>
									)}
									{kebPct > 0 && (
										<div
											style={{ width: `${kebPct}%` }}
											className="h-full bg-emerald-500 rounded-xs transition-all duration-500"
											title={`${penempatanLabel}: ${kebPct}% (${formatRupiah(curKeberangkatan)})`}
										/>
									)}
								</>
							)}
						</>
					) : (
						<div
							className="h-full w-full bg-slate-200/50 rounded-xs"
							title="Total Biaya Belum Ditentukan (Rp 0)"
						/>
					)}
				</div>

				<CollapseToggle
					open={pos.open}
					onToggle={pos.toggle}
					summary={`Rincian pos: ${posLunasCount} dari ${posLunas.length} lunas`}
					controls="partisi-pos"
				/>
				<div id="partisi-pos" hidden={!pos.open}>
					{isTalangan ? (
						<div className="grid grid-cols-1">
							{/* 1. Registrasi */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											1. Registrasi ({regPct}%)
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(curRegistrasi)}
										</p>
										{curRegistrasi === 0 && pmbDp > 0 && (
											<span className="text-[9px] text-sky-700 bg-sky-100/70 px-1 rounded font-semibold block mt-0.5">
												PMB DP: {formatRupiah(pmbDp)}
											</span>
										)}
									</div>
								</div>
								{isRegistrasiLunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>

							{/* 2. Administrasi Talangan */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-violet-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											2. Admin Talangan
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(adminTalaganNominal)}
										</p>
									</div>
								</div>
								{isAdminLunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>

							{/* 3. Talangan Tahap 1 / Status 1 Tahap */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span
										className={`w-2.5 h-2.5 rounded-full ${
											isTalanganSatuTahap ? "bg-slate-300" : "bg-amber-500"
										} shrink-0`}
									/>
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											{isTalanganSatuTahap
												? "3. Tahap 1 (Di-skip)"
												: "3. Talangan Tahap 1"}
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{isTalanganSatuTahap
												? "Rp 0"
												: formatRupiah(totalTahap1Nominal)}
										</p>
									</div>
								</div>
								{isTalanganSatuTahap ? (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										1 Tahap
									</Badge>
								) : isTahap1Lunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : t1Paid > 0 ? (
									<Badge className="bg-amber-100 text-amber-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										{totalTahap1Nominal > 0
											? `${Math.round((t1Paid / totalTahap1Nominal) * 100)}%`
											: "Cicil"}
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>

							{/* 4. Talangan Tahap 2 / Keberangkatan */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											{isTalanganSatuTahap
												? "4. Talangan Keberangkatan"
												: "4. Talangan Tahap 2"}
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(totalTahap2Nominal)}
										</p>
									</div>
								</div>
								{isTahap2Lunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : t2Paid > 0 ? (
									<Badge className="bg-amber-100 text-amber-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										{totalTahap2Nominal > 0
											? `${Math.round((t2Paid / totalTahap2Nominal) * 100)}%`
											: "Cicil"}
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>
						</div>
					) : (
						<div className="grid grid-cols-1">
							{/* 1. Registrasi */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											1. Registrasi ({regPct}%)
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(curRegistrasi)}
										</p>
										{curRegistrasi === 0 && pmbDp > 0 && (
											<span className="text-[9px] text-sky-700 bg-sky-100/70 px-1 rounded font-semibold block mt-0.5">
												PMB DP: {formatRupiah(pmbDp)}
											</span>
										)}
									</div>
								</div>
								{isRegistrasiLunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>

							{/* 2. SPP Semester 1 */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											2. SPP Semester 1 ({semPct}%)
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(curSemestersTotal)}
										</p>
									</div>
								</div>
								<Badge
									className={
										semestersLunasCount >= 1
											? "bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold"
											: "bg-indigo-50 text-indigo-700 border-0 text-[9px] px-1.5 py-0 font-bold"
									}
								>
									{semestersLunasCount >= 1 ? "Lunas" : "Belum"}
								</Badge>
							</div>

							{/* 3. Kontrak Magang / Suhan */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											3. Kontrak / Suhan ({intPct}%)
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(curInterview)}
										</p>
									</div>
								</div>
								{isInterviewLunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>

							{/* 4. Penempatan Magang / Keberangkatan */}
							<div className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0">
								<div className="flex items-center gap-2">
									<span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
									<div>
										<p className="text-[10px] font-bold text-slate-500 uppercase">
											{penempatanShortLabel}
										</p>
										<p className="text-xs font-bold text-slate-800 font-mono">
											{formatRupiah(curKeberangkatan)}
										</p>
									</div>
								</div>
								{isKeberangkatanLunas ? (
									<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="text-slate-400 border-slate-200 text-[9px] px-1.5 py-0"
									>
										Belum
									</Badge>
								)}
							</div>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
