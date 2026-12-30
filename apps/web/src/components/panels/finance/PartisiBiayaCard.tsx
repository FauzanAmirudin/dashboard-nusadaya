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
	curRegistrasi: number;
	curSemestersTotal: number;
	curInterview: number;
	curKeberangkatan: number;
	isRegistrasiLunas: boolean;
	isSemesterLunas: boolean;
	semesterDitalangi: boolean;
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
	curRegistrasi,
	curSemestersTotal,
	curInterview,
	curKeberangkatan,
	isRegistrasiLunas,
	isSemesterLunas,
	semesterDitalangi,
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
	const isTalangan = formData?.metodePembayaran === "dana_talangan";
	const isTalanganSatuTahap =
		isTalangan && formData?.talanganTipe === "1_tahap";

	const isAdminLunas = Boolean(
		formData?.adminTalaganStatus || hasAdminTalanganDoc,
	);
	const kontrakDitalangi = isTalangan && !isTalanganSatuTahap;

	// Satu daftar pos untuk grafik dan rincian. `cicil` = nominal yang sudah masuk.
	const daftarPos: {
		label: string;
		nominal: number;
		warna: string;
		lunas: boolean;
		status?: string;
		cicil?: number;
		/** Sudah termasuk di pos lain, jadi tidak digambar di grafik. */
		tanpaGrafik?: boolean;
	}[] = [
		{
			label: "Registrasi",
			nominal: curRegistrasi,
			warna: "bg-sky-500",
			lunas: isRegistrasiLunas,
		},
		{
			label: "Cicilan Biaya Pendidikan Semester 1",
			nominal: curSemestersTotal,
			warna: "bg-indigo-500",
			lunas: isSemesterLunas,
			status: semesterDitalangi ? "Ditalangi" : undefined,
			tanpaGrafik: semesterDitalangi,
		},
		kontrakDitalangi
			? {
					label: semesterDitalangi
						? "Talangan Tahap 1 (Kontrak & Semester 1)"
						: "Talangan Tahap 1 (Kontrak)",
					nominal: totalTahap1Nominal,
					warna: "bg-amber-500",
					lunas: isTahap1Lunas,
					cicil: t1Paid,
				}
			: {
					label: "Kontrak / Suhan",
					nominal: curInterview,
					warna: "bg-amber-500",
					lunas: isInterviewLunas,
				},
		isTalangan
			? {
					label: isTalanganSatuTahap
						? "Talangan Keberangkatan"
						: "Talangan Tahap 2 (Keberangkatan)",
					nominal: totalTahap2Nominal,
					warna: "bg-emerald-500",
					lunas: isTahap2Lunas,
					cicil: t2Paid,
				}
			: {
					label: isMalaysia ? "Penempatan Malaysia" : "Penempatan Taiwan",
					nominal: curKeberangkatan,
					warna: "bg-emerald-500",
					lunas: isKeberangkatanLunas,
				},
		...(isTalangan
			? [
					{
						label: "Admin Talangan",
						nominal: adminTalaganNominal,
						warna: "bg-violet-500",
						lunas: isAdminLunas,
					},
				]
			: []),
	];
	const persen = (nominal: number) =>
		totalBiaya > 0
			? Math.min(100, Math.round((nominal / totalBiaya) * 100))
			: 0;
	const posLunasCount = daftarPos.filter((x) => x.lunas).length;
	const pos = useCollapse(false);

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
						daftarPos
							.filter((x) => !x.tanpaGrafik && persen(x.nominal) > 0)
							.map((x) => (
								<div
									key={x.label}
									style={{ width: `${persen(x.nominal)}%` }}
									className={`h-full rounded-xs transition-all duration-500 ${x.warna}`}
									title={`${x.label}: ${persen(x.nominal)}% (${formatRupiah(x.nominal)})`}
								/>
							))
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
					summary={`Rincian pos: ${posLunasCount} dari ${daftarPos.length} lunas`}
					controls="partisi-pos"
				/>
				<div id="partisi-pos" hidden={!pos.open}>
					{daftarPos.map((x, idx) => (
						<div
							key={x.label}
							className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-b-0"
						>
							<div className="flex items-center gap-2">
								<span
									className={`w-2.5 h-2.5 rounded-full shrink-0 ${x.warna}`}
								/>
								<div>
									<p className="text-[10px] font-bold text-slate-500 uppercase">
										{idx + 1}. {x.label} ({persen(x.nominal)}%)
									</p>
									<p className="text-xs font-bold text-slate-800 font-mono">
										{formatRupiah(x.nominal)}
									</p>
									{idx === 0 && curRegistrasi === 0 && pmbDp > 0 && (
										<span className="text-[9px] text-sky-700 bg-sky-100/70 px-1 rounded font-semibold block mt-0.5">
											PMB DP: {formatRupiah(pmbDp)}
										</span>
									)}
								</div>
							</div>
							{x.lunas ? (
								<Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px] px-1.5 py-0 font-bold">
									{x.status ?? "Lunas"}
								</Badge>
							) : x.cicil ? (
								<Badge className="bg-amber-100 text-amber-700 border-0 text-[9px] px-1.5 py-0 font-bold">
									{x.nominal > 0
										? `${Math.round((x.cicil / x.nominal) * 100)}%`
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
					))}
				</div>
			</div>
		</div>
	);
}
