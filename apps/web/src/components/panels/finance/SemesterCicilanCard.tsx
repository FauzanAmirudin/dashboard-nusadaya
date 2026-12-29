"use client";

import {
	Calendar,
	CheckCircle,
	Edit,
	Eye,
	FileText,
	Info,
	Loader2,
	Paperclip,
	Plus,
	Trash2,
} from "lucide-react";
import React, { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { API_URL } from "@/lib/eden";
import { openDocumentReview } from "@/utils/document-review";
import { formatRupiah } from "@/utils/format";

import type { PembayaranUtamaSectionProps } from "./PembayaranUtamaSection";

type Props = PembayaranUtamaSectionProps & {
	setPreviewModal: (modal: {
		open: boolean;
		file?: File | null;
		fileUrl?: string | null;
		title?: string;
	}) => void;
};

export function SemesterCicilanCard(props: Props) {
	const {
		studentId,
		canEdit,
		isEditingUtama,
		setIsEditingUtama,
		loadingUtama,
		handleCancelEdit,
		triggerSave,
		formData,
		handleFieldChange,
		isRegistrasiLunas,
		regPct,
		financeDocs,
		isSemesterAllLunas,
		semPct,
		curSemestersTotal,
		curSemesterPerSem,
		semesters,
		semestersLunasCount,
		loadingSemesters,
		expandedSemesters,
		toggleSemesterExpand,
		handleToggleTalangan,
		openInstallmentModal,
		openScheduleModal,
		openPaymentModal,
		handleDeleteInstallment,
		handleToggleStatus,
		isInterviewLunas,
		isKeberangkatanLunas,
		intPct,
		kebPct,
		destinationCountry,
		onUpdate,
		setPreviewModal,
	} = props;
	const isMetodeTalangan = formData?.metodePembayaran === "dana_talangan";
	const destCountry = formData?.destinationCountry || destinationCountry;
	const isMalaysia = (destCountry || "").toLowerCase().includes("malaysia");
	const penempatanLabel = isMalaysia
		? "Penempatan Magang D3 Malaysia / Keberangkatan"
		: "Penempatan Magang Taiwan / Keberangkatan";

	const sem1 = semesters.find((s) => s.semesterNumber === 1);
	const sem1TotalBilled = sem1?.totalBilled || 0;
	const sem1Installments = sem1?.installments || [];

	// Total nominal yang telah dijadwalkan
	const sem1TotalScheduled = sem1Installments.reduce(
		(s: number, i: any) =>
			s +
			(Number(
				i.nominalScheduled !== undefined && i.nominalScheduled !== null
					? i.nominalScheduled
					: i.nominalPaid,
			) || 0),
		0,
	);

	// Total nominal yang telah terealisasi / terbayar
	const sem1TotalPaid = sem1Installments.reduce(
		(s: number, i: any) =>
			s +
			(i.status === "LUNAS" || (i.nominalPaid > 0 && i.status !== "BELUM_BAYAR")
				? Number(i.nominalPaid) || 0
				: 0),
		0,
	);

	const sem1RemainingUnscheduled = Math.max(
		0,
		sem1TotalBilled - sem1TotalScheduled,
	);
	const sem1RemainingReal = Math.max(0, sem1TotalBilled - sem1TotalPaid);

	const sem1SchedPct =
		sem1TotalBilled > 0
			? Math.min(100, Math.round((sem1TotalScheduled / sem1TotalBilled) * 100))
			: 0;
	const sem1PaidPct =
		sem1TotalBilled > 0
			? Math.min(100, Math.round((sem1TotalPaid / sem1TotalBilled) * 100))
			: 0;

	return (
		<div className="space-y-4">
			{loadingSemesters ? (
				<div className="flex items-center justify-center py-6 text-slate-400">
					<Loader2 className="w-5 h-5 animate-spin mr-2 text-indigo-600" />
					Memuat data semester & jadwal cicilan...
				</div>
			) : (
				<div className="space-y-4">
					<div>
						<div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 last:border-b-0">
							<span className="text-sm text-slate-600">Total Terjadwal</span>
							<span className="text-right">
								<span className="block font-mono text-sm font-semibold text-slate-900">
									{formatRupiah(sem1TotalScheduled)}
								</span>
								<span className="block text-xs text-slate-500">
									{sem1SchedPct}% terjadwal · sisa{" "}
									{formatRupiah(sem1RemainingUnscheduled)}
								</span>
							</span>
						</div>
						<div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 last:border-b-0">
							<span className="text-sm text-slate-600">Total Terbayar</span>
							<span className="text-right">
								<span className="block font-mono text-sm font-semibold text-emerald-700">
									{formatRupiah(sem1TotalPaid)}
								</span>
								<span className="block text-xs text-slate-500">
									{sem1PaidPct}% terealisasi
								</span>
							</span>
						</div>
						<div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 last:border-b-0">
							<span className="text-sm text-slate-600">Sisa Tagihan Riil</span>
							<span className="text-right">
								<span className="block font-mono text-sm font-semibold text-slate-900">
									{formatRupiah(sem1RemainingReal)}
								</span>
								<span className="block text-xs text-slate-500">
									{sem1RemainingReal > 0 ? "Perlu pelunasan" : "Tagihan lunas"}
								</span>
							</span>
						</div>
					</div>

					{/* Notice Dana Talangan jika metode talangan */}
					{isMetodeTalangan && (
						<div className="flex items-center justify-between gap-3 text-sm text-slate-600">
							<div className="flex items-center gap-2">
								<span>
									Mahasiswa ini berstatus <strong>Dana Talangan</strong>.
									Pembayaran SPP perkuliahan semester ditalangi mitra lembaga
									keuangan.
								</span>
							</div>
							{canEdit && isEditingUtama && sem1 && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => handleToggleTalangan(sem1)}
									className="h-7 text-xs bg-white text-violet-700 border-violet-200 hover:bg-violet-50"
								>
									{sem1.isTalangan ? "Alihkan ke Mandiri" : "Ubah ke Talangan"}
								</Button>
							)}
						</div>
					)}

					{/* Riwayat & Jadwal Cicilan Bulanan */}
					<div className="space-y-2.5">
						<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
							<h6 className="text-sm font-semibold text-slate-900">
								Jadwal Rencana & Konfirmasi Pembayaran Cicilan
							</h6>
							<span className="text-xs text-slate-400">
								{sem1Installments.length} Jadwal Cicilan (
								{
									sem1Installments.filter(
										(i: any) =>
											i.status === "LUNAS" ||
											(i.nominalPaid > 0 && i.status !== "BELUM_BAYAR"),
									).length
								}{" "}
								Lunas)
							</span>
						</div>

						{sem1Installments.length === 0 ? (
							<div className="text-xs text-slate-500 italic bg-slate-50 border border-dashed border-slate-200 rounded-xl py-6 px-4 text-center space-y-1">
								<p>
									Belum ada jadwal cicilan bulanan yang dibuat untuk Semester 1.
								</p>
								{canEdit && (
									<p className="text-slate-400 not-italic text-[11px]">
										Klik tombol "+ Tambah Jadwal Cicilan" di bawah untuk
										menentukan jadwal pembayaran berikutnya (bulan apa, tanggal
										jatuh tempo, dan nominalnya).
									</p>
								)}
							</div>
						) : (
							<div className="space-y-2.5">
								{sem1Installments.map((inst: any, idx: number) => {
									const isPaid =
										inst.status === "LUNAS" ||
										(inst.nominalPaid > 0 && inst.status !== "BELUM_BAYAR");
									const schedNominal =
										inst.nominalScheduled !== undefined &&
										inst.nominalScheduled !== null
											? inst.nominalScheduled
											: inst.nominalPaid || 0;

									return (
										<div
											key={inst.id}
											className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 py-3 last:border-b-0 gap-3"
										>
											<div className="flex items-start gap-3 min-w-0">
												<div className="w-7 h-7 flex items-center justify-center text-sm font-semibold text-slate-500 shrink-0">
													{inst.installmentNumber || idx + 1}
												</div>

												<div className="space-y-1.5 min-w-0">
													{/* Header: Periode, Jatuh Tempo, Status */}
													<div className="flex items-center gap-2 flex-wrap">
														{inst.installmentMonth ? (
															<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-slate-900 hover:bg-transparent">
																{inst.installmentMonth}
															</Badge>
														) : (
															<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-slate-900 hover:bg-transparent">
																Cicilan {idx + 1}
															</Badge>
														)}

														{isPaid ? (
															<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-emerald-700 hover:bg-transparent">
																Lunas / Terbayar
															</Badge>
														) : (
															<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-amber-700 hover:bg-transparent">
																Menunggu Pembayaran
															</Badge>
														)}

														{inst.isTalangan && (
															<Badge className="bg-violet-100 text-violet-700 border-0 text-[10px] py-0.5">
																Talangan
															</Badge>
														)}
													</div>

													{/* Info Tagihan Terjadwal & Realisasi */}
													<div className="flex items-center gap-3 text-xs flex-wrap">
														<span className="text-slate-600">
															Tagihan Jadwal:{" "}
															<strong className="font-mono text-slate-900 font-bold">
																{formatRupiah(schedNominal)}
															</strong>
														</span>

														{inst.dueDate && (
															<span className="flex items-center gap-1 text-slate-500">
																<Calendar className="w-3 h-3 text-indigo-500" />
																Jatuh Tempo:{" "}
																<span className="font-medium">
																	{new Date(inst.dueDate).toLocaleDateString(
																		"id-ID",
																		{
																			day: "numeric",
																			month: "short",
																			year: "numeric",
																		},
																	)}
																</span>
															</span>
														)}
													</div>

													{/* Status Realisasi Pembayaran jika sudah bayar */}
													{isPaid && (
														<div className="text-sm text-slate-600 space-y-1">
															<div className="flex items-center gap-2 flex-wrap text-emerald-900">
																<span>
																	Realisasi Bayar:{" "}
																	<strong className="font-mono font-bold text-emerald-800">
																		{formatRupiah(inst.nominalPaid)}
																	</strong>
																</span>
																{inst.paymentDate && (
																	<span>
																		pada{" "}
																		{new Date(
																			inst.paymentDate,
																		).toLocaleDateString("id-ID", {
																			day: "numeric",
																			month: "long",
																			year: "numeric",
																		})}
																	</span>
																)}
															</div>

															{inst.file ? (
																<div className="flex items-center gap-2 flex-wrap pt-0.5">
																	<span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 truncate max-w-[240px]">
																		<Paperclip className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
																		<span className="truncate">
																			Berkas baru: {inst.file.name}
																		</span>
																	</span>
																	<Button
																		type="button"
																		variant="outline"
																		size="sm"
																		onClick={(e) => {
																			e.stopPropagation();
																			setPreviewModal({
																				open: true,
																				file: inst.file,
																				fileUrl: null,
																				title: `Bukti Bayar (${inst.installmentMonth || "Cicilan"})`,
																			});
																		}}
																		className="h-6 px-2 text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-white hover:bg-indigo-50 border-indigo-200 rounded-md gap-1 cursor-pointer shadow-2xs"
																	>
																		<Eye className="w-3 h-3" /> Preview Berkas
																	</Button>
																</div>
															) : inst.buktiBayarUrl ? (
																<div className="flex items-center gap-2 flex-wrap pt-0.5">
																	<Button
																		type="button"
																		variant="outline"
																		size="sm"
																		onClick={(e) => {
																			e.stopPropagation();
																			openDocumentReview(
																				studentId,
																				inst.buktiBayarUrl,
																				`Bukti Bayar - ${inst.installmentMonth || `Cicilan ke-${idx + 1}`}.pdf`,
																				inst.id,
																			);
																		}}
																		className="h-6 px-2.5 text-[10px] font-semibold text-[#0517B0] border-[#0517B0]/20 hover:bg-[#0517B0]/10 bg-white rounded-md gap-1.5 cursor-pointer shadow-2xs"
																		title="Review Dokumen Bukti Bayar"
																	>
																		<Eye className="w-3.5 h-3.5 text-[#0517B0]" />
																		<span>Review Bukti</span>
																	</Button>
																</div>
															) : null}
														</div>
													)}

													{inst.notes && (
														<p className="text-[11px] text-slate-500 italic">
															Catatan: {inst.notes}
														</p>
													)}
												</div>
											</div>

											{/* Action Buttons */}
											{canEdit && (
												<div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
													{!isPaid ? (
														<Button
															type="button"
															size="sm"
															onClick={() =>
																openPaymentModal
																	? openPaymentModal(sem1, inst)
																	: openInstallmentModal(sem1, inst)
															}
															className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8 px-3 rounded-lg shadow-2xs gap-1.5 cursor-pointer"
															title="Catat dan konfirmasi pembayaran cicilan ini"
														>
															<CheckCircle className="w-3.5 h-3.5" /> Konfirmasi
															Bayar
														</Button>
													) : (
														<Button
															type="button"
															variant="outline"
															size="sm"
															onClick={() =>
																openPaymentModal
																	? openPaymentModal(sem1, inst)
																	: openInstallmentModal(sem1, inst)
															}
															className="text-xs h-8 px-2.5 rounded-lg border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5 cursor-pointer"
															title="Lihat atau edit detail bukti bayar"
														>
															<FileText className="w-3.5 h-3.5 text-indigo-600" />{" "}
															Detail Bayar
														</Button>
													)}

													<Button
														type="button"
														variant="ghost"
														size="icon"
														className="h-8 w-8 text-slate-400 hover:bg-slate-100 hover:text-slate-700 rounded-lg cursor-pointer"
														onClick={() =>
															openScheduleModal
																? openScheduleModal(sem1, inst)
																: openInstallmentModal(sem1, inst)
														}
														title="Edit rencana jadwal cicilan"
													>
														<Edit className="w-3.5 h-3.5" />
													</Button>

													<Button
														type="button"
														variant="ghost"
														size="icon"
														className="h-8 w-8 text-rose-400 hover:bg-rose-50 hover:text-rose-600 rounded-lg cursor-pointer"
														onClick={() =>
															handleDeleteInstallment(sem1.id, inst.id)
														}
														title="Hapus jadwal cicilan"
													>
														<Trash2 className="w-3.5 h-3.5" />
													</Button>
												</div>
											)}
										</div>
									);
								})}
							</div>
						)}

						{/* Add Schedule Button */}
						{canEdit && sem1 && (
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="mt-2 w-full border-dashed border-indigo-200 bg-indigo-50/40 text-indigo-700 hover:bg-indigo-50 hover:border-indigo-300 font-bold text-xs h-9 rounded-xl cursor-pointer shadow-2xs gap-1.5"
								onClick={() =>
									openScheduleModal
										? openScheduleModal(sem1)
										: openInstallmentModal(sem1)
								}
							>
								<Plus className="w-4 h-4" />+ Tambah Jadwal Cicilan Bulanan (SPP
								Smt 1)
							</Button>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
