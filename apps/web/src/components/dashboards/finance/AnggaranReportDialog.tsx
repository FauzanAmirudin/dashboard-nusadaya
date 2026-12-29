"use client";

import { Eye, FileText, Info, PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { openDocumentReview } from "@/utils/document-review";
import { formatDate } from "@/utils/format";
import type { MaterialReport } from "./anggaranPraktikTypes";

interface AnggaranReportDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	report: MaterialReport | null;
}

export function AnggaranReportDialog({
	open,
	onOpenChange,
	report,
}: AnggaranReportDialogProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-2xl md:max-w-3xl w-[95vw] max-h-[88vh] flex flex-col p-0 overflow-hidden rounded-2xl bg-white shadow-2xl">
				<DialogHeader className="p-5 sm:p-6 pb-4 border-b border-slate-100 shrink-0 bg-white">
					<div className="flex items-center gap-2.5">
						<div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0517B0] border border-blue-100 flex items-center justify-center shrink-0">
							<PackageCheck className="w-4 h-4" />
						</div>
						<div>
							<DialogTitle className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
								Detail Laporan Sisa Bahan Praktik
							</DialogTitle>
							<DialogDescription className="text-xs text-slate-500 mt-0.5">
								Rekapitulasi material sisa pasca-praktik dari Dosen pengampu
							</DialogDescription>
						</div>
					</div>
				</DialogHeader>

				{report && (
					<div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
						{/* Info Card: 3 Columns */}
						<div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 sm:p-4 text-xs grid grid-cols-1 sm:grid-cols-3 gap-3">
							<div>
								<span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
									Dosen Pelapor
								</span>
								<div className="font-bold text-slate-900 mt-0.5">
									{report.dosen?.fullName ||
										report.dosen?.username ||
										`Dosen ID ${report.dosenId}`}
								</div>
							</div>

							<div>
								<span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
									Mata Kuliah Terkait
								</span>
								<div className="font-bold text-slate-900 mt-0.5">
									{report.budgetRequest?.course?.name ||
										`Pengajuan ID #${report.budgetRequestId}`}
								</div>
								{report.budgetRequest?.course?.peminatan && (
									<div className="mt-1">
										<PeminatanBadge
											peminatan={report.budgetRequest.course.peminatan}
											size="sm"
										/>
									</div>
								)}
							</div>

							<div>
								<span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
									Tanggal Pelaporan
								</span>
								<div className="font-semibold text-slate-800 mt-0.5">
									{formatDate(report.createdAt)}
								</div>
							</div>
						</div>

						{/* Tabel Sisa Bahan */}
						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
									Daftar Material Sisa
								</h4>
								<span className="text-xs font-semibold text-slate-500">
									{(report.daftarSisaBahan || []).length} Item Sisa
								</span>
							</div>

							<div className="border border-slate-200 rounded-xl overflow-hidden">
								<Table>
									<TableHeader className="bg-slate-50">
										<TableRow className="border-b border-slate-200">
											<TableHead className="text-[11px] font-bold text-slate-700 py-2.5 px-3 w-10 text-center">
												#
											</TableHead>
											<TableHead className="text-[11px] font-bold text-slate-700 py-2.5 px-3">
												Nama Bahan
											</TableHead>
											<TableHead className="text-[11px] font-bold text-slate-700 py-2.5 px-3 text-center w-28">
												Jumlah Sisa
											</TableHead>
											<TableHead className="text-[11px] font-bold text-slate-700 py-2.5 px-3 text-center w-24">
												Satuan
											</TableHead>
											<TableHead className="text-[11px] font-bold text-slate-700 py-2.5 px-3 text-center w-40">
												Kondisi Bahan
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{(report.daftarSisaBahan || []).map((k, i) => {
											const condition =
												k.kondisi || k.condition || "Layak Pakai";
											const isGood =
												condition.toLowerCase().includes("baik") ||
												condition.toLowerCase().includes("layak");
											return (
												<TableRow
													key={i}
													className="border-b border-slate-100 text-xs hover:bg-slate-50/50"
												>
													<TableCell className="py-2.5 px-3 text-center text-slate-400 font-mono">
														{i + 1}
													</TableCell>
													<TableCell className="py-2.5 px-3 font-semibold text-slate-900">
														{k.namaItem || k.name || "Material"}
													</TableCell>
													<TableCell className="py-2.5 px-3 text-center font-bold text-slate-800">
														{k.jumlahSisa ?? k.jumlah ?? k.qty ?? 0}
													</TableCell>
													<TableCell className="py-2.5 px-3 text-center text-slate-500">
														{k.satuan || k.unit || "pcs"}
													</TableCell>
													<TableCell className="py-2.5 px-3 text-center">
														<Badge
															variant="outline"
															className={`text-[10px] font-semibold px-2.5 py-0.5 ${
																isGood
																	? "bg-emerald-50 text-emerald-700 border-emerald-200"
																	: "bg-rose-50 text-rose-700 border-rose-200"
															}`}
														>
															{condition}
														</Badge>
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</div>
						</div>

						{/* Catatan Dosen */}
						{report.catatanDosen && (
							<div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
								<span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
									Catatan Dosen:
								</span>
								<p className="text-xs text-slate-700">{report.catatanDosen}</p>
							</div>
						)}

						{/* Lampiran Dokumen / Foto */}
						{report.fileUrl && (
							<div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl flex items-center justify-between gap-3">
								<div className="flex items-center gap-2 text-xs text-[#0517B0] font-semibold">
									<FileText className="w-4 h-4 shrink-0" />
									<span className="truncate">
										{report.fileName || "Lampiran Berkas Laporan"}
									</span>
								</div>
								<Button
									size="sm"
									variant="outline"
									onClick={() =>
										openDocumentReview(
											"laporan-sisa-bahan",
											report.fileUrl,
											report.fileName || `Lampiran_Laporan_${report.id}.pdf`,
											report.id,
										)
									}
									className="text-xs h-8 gap-1.5 border-blue-200 text-[#0517B0] hover:bg-blue-100 shrink-0 font-semibold"
									title="Review Dokumen Laporan"
								>
									<Eye className="w-3.5 h-3.5" />
									Review Berkas
								</Button>
							</div>
						)}
					</div>
				)}

				<DialogFooter className="p-4 sm:p-5 pt-3 border-t border-slate-100 shrink-0 bg-slate-50/90 rounded-b-2xl flex justify-end">
					<Button
						variant="outline"
						size="sm"
						onClick={() => onOpenChange(false)}
						className="text-xs h-9"
					>
						Tutup
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
