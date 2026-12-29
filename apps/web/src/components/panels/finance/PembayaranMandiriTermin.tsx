"use client";

import {} from "lucide-react";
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
import { CollapseToggle, useCollapse } from "./CollapseToggle";
import type { PembayaranUtamaSectionProps } from "./PembayaranUtamaSection";
import { SemesterCicilanCard } from "./SemesterCicilanCard";

type Props = PembayaranUtamaSectionProps & {
	setPreviewModal: (modal: {
		open: boolean;
		file?: File | null;
		fileUrl?: string | null;
		title?: string;
	}) => void;
};

export function PembayaranMandiriTermin(props: Props) {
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

	const t1Done = Boolean(formData?.registrasiStatus || isRegistrasiLunas);
	const t3Done = Boolean(
		isInterviewLunas ||
			(formData?.kontrakMagangStatus && formData?.suhanStatus) ||
			formData?.mandiriInterviewStatus,
	);
	const t4Done = Boolean(
		isKeberangkatanLunas || formData?.mandiriKeberangkatanStatus,
	);
	const c1 = useCollapse(!t1Done, isEditingUtama);
	const c2 = useCollapse(!isSemesterAllLunas, isEditingUtama);
	const c3 = useCollapse(!t3Done, isEditingUtama);
	const c4 = useCollapse(!t4Done, isEditingUtama);

	return (
		<div className="space-y-6 pt-2">
			<p className="text-sm text-slate-500">
				Sesuai standar FIN-02: pembayaran mandiri dibagi dalam 4 termin baku.
			</p>

			{/* 1. Termin 1: Registrasi Awal */}
			<div className="space-y-4 border-t border-slate-100 pt-6">
				<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
					<div className="flex items-start gap-3">
						<Checkbox
							id="chk-registrasiStatus"
							checked={Boolean(formData?.registrasiStatus || isRegistrasiLunas)}
							disabled={!canEdit}
							onCheckedChange={(checked) => {
								if (isEditingUtama) {
									handleFieldChange("registrasiStatus", Boolean(checked));
									if (checked && !formData?.registrasiPaidDate) {
										handleFieldChange(
											"registrasiPaidDate",
											new Date().toISOString().split("T")[0],
										);
									}
								} else if (handleToggleStatus) {
									handleToggleStatus("registrasiStatus", Boolean(checked));
								}
							}}
							className="mt-1 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600 cursor-pointer"
						/>
						<div>
							<label
								htmlFor="chk-registrasiStatus"
								className="text-sm sm:text-base font-bold text-slate-900 cursor-pointer flex items-center gap-2 hover:text-[#0517B0] transition-colors"
							>
								<span>Termin 1: Registrasi Awal</span>
								<span className="text-xs font-normal text-slate-500">
									· Partisi 1 ({regPct}% Total)
								</span>
							</label>
							<p className="text-xs text-slate-500 mt-0.5">
								Biaya masuk & uang muka (DP) pendaftaran awal mahasiswa
							</p>
						</div>
					</div>

					<div className="flex items-center gap-3 shrink-0">
						<div className="text-right">
							<span className="text-[11px] text-slate-400 block font-semibold uppercase tracking-wider">
								Tagihan Termin 1:
							</span>
							<span className="text-base font-bold text-slate-900 font-mono">
								{formatRupiah(formData?.registrasiNominal || 0)}
							</span>
						</div>
						<div>
							{formData?.registrasiStatus || isRegistrasiLunas ? (
								<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-emerald-700 hover:bg-transparent">
									Lunas
								</Badge>
							) : (
								<Badge
									variant="outline"
									className="border-0 p-0 text-sm font-medium text-slate-500"
								>
									Belum Lunas
								</Badge>
							)}
						</div>
					</div>
				</div>
				<CollapseToggle
					open={c1.open}
					onToggle={c1.toggle}
					summary="Tanggal bayar dan bukti pembayaran"
					controls="termin-1-isi"
				/>
				<div id="termin-1-isi" hidden={!c1.open} className="space-y-4">
					<div className="flex flex-col gap-6">
						<div className="flex-1 space-y-3.5">
							{/* Status & Tanggal Pembayaran */}
							{isEditingUtama ? (
								<div className="space-y-3 pt-2.5 border-t border-slate-200/80">
									<div className="flex items-center space-x-2">
										<Checkbox
											id="registrasiStatusCheckbox"
											checked={Boolean(
												formData?.registrasiStatus || isRegistrasiLunas,
											)}
											onCheckedChange={(checked) => {
												handleFieldChange("registrasiStatus", Boolean(checked));
												if (checked && !formData?.registrasiPaidDate) {
													handleFieldChange(
														"registrasiPaidDate",
														new Date().toISOString().split("T")[0],
													);
												}
											}}
										/>
										<label
											htmlFor="registrasiStatusCheckbox"
											className="text-xs font-semibold text-slate-700 cursor-pointer select-none"
										>
											Tandai Lunas Pembayaran Registrasi
										</label>
									</div>

									{(formData?.registrasiStatus || isRegistrasiLunas) && (
										<div>
											<label className="text-[11px] font-medium text-slate-500 mb-1 block">
												Tanggal Pembayaran Registrasi
											</label>
											<input
												type="date"
												value={
													formData?.registrasiPaidDate
														? String(formData.registrasiPaidDate).split("T")[0]
														: new Date().toISOString().split("T")[0]
												}
												onChange={(e) =>
													handleFieldChange(
														"registrasiPaidDate",
														e.target.value,
													)
												}
												className="w-full text-xs h-8 px-2.5 rounded-lg border border-slate-200 bg-white"
											/>
										</div>
									)}
								</div>
							) : (
								formData?.registrasiPaidDate && (
									<div className="pt-2 border-t border-slate-200/60 text-xs text-slate-500">
										<span className="font-medium text-slate-700">
											Tanggal Bayar:{" "}
										</span>
										{new Date(formData.registrasiPaidDate).toLocaleDateString(
											"id-ID",
											{
												day: "numeric",
												month: "long",
												year: "numeric",
											},
										)}
									</div>
								)
							)}
						</div>
						<div className="flex-1 ">
							<label className="text-xs font-semibold text-slate-500 mb-2 block uppercase tracking-wider">
								Bukti Pembayaran Registrasi (PDF)
							</label>
							<DocumentUpload
								flat
								studentId={studentId}
								panel="finance"
								documentKey="registrasi"
								canEdit={canEdit}
								onUploadSuccess={onUpdate}
								onDeleteSuccess={onUpdate}
								onUpdate={onUpdate}
							/>
						</div>
					</div>
				</div>
			</div>

			{/* 2. Termin 2: Pembayaran SPP Semester 1 (Cicilan Bulanan Mandiri) */}
			<div className="space-y-4 border-t border-slate-100 pt-6">
				<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
					<div>
						<h4 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
							<span>Termin 2: Pembayaran SPP Semester 1 (Cicilan Bulanan)</span>
							<span className="text-xs font-normal text-slate-500">
								· Partisi 2 ({semPct}% Total)
							</span>
						</h4>
						<p className="text-xs text-slate-500 mt-0.5">
							Biaya perkuliahan Semester 1 (dicicil secara bulanan dan fleksibel
							oleh mahasiswa)
						</p>
					</div>
					<div className="flex items-center gap-3 shrink-0">
						<div className="text-right">
							<span className="text-[11px] text-slate-400 block font-semibold uppercase tracking-wider">
								Pagu SPP Smt 1:
							</span>
							<span className="text-base font-bold text-slate-900 font-mono">
								{formatRupiah(curSemestersTotal)}
							</span>
						</div>
						<div>
							{isSemesterAllLunas ? (
								<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-emerald-700 hover:bg-transparent">
									Lunas
								</Badge>
							) : (
								<Badge
									variant="outline"
									className="border-0 p-0 text-sm font-medium text-slate-500"
								>
									Belum Lunas
								</Badge>
							)}
						</div>
					</div>
				</div>
				<CollapseToggle
					open={c2.open}
					onToggle={c2.toggle}
					summary="Tanggal bayar dan bukti pembayaran"
					controls="termin-2-isi"
				/>
				<div id="termin-2-isi" hidden={!c2.open} className="space-y-4">
					<div className="grid grid-cols-1 gap-6">
						<div className="">
							<label className="text-xs font-semibold text-slate-500 mb-1 block uppercase tracking-wider">
								Total Terbayar Perkuliahan
							</label>
							<div className="text-lg font-bold text-emerald-700 font-mono">
								{formatRupiah(
									semesters.reduce(
										(sum: number, s: any) =>
											sum +
											(s.installments || []).reduce(
												(iSum: number, inst: any) =>
													iSum + (inst.nominalPaid || 0),
												0,
											),
										0,
									),
								)}
							</div>
							<div className="text-xs text-slate-400 mt-1">
								{isSemesterAllLunas ? "Lunas" : "Dalam Proses Cicilan"}
							</div>
						</div>
					</div>

					{/* Riwayat & Input Cicilan Bulanan */}
					<div className="space-y-4 pt-1">
						<SemesterCicilanCard {...props} />
					</div>
				</div>
			</div>

			<div className="grid gap-5">
				{/* 3. Termin 3: Kontrak Magang / Suhan */}
				<div className="space-y-4 border-t border-slate-100 pt-6">
					<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
						<div className="flex items-start gap-3">
							<Checkbox
								id="chk-mandiriInterview"
								checked={Boolean(
									isInterviewLunas ||
										(formData?.kontrakMagangStatus && formData?.suhanStatus) ||
										formData?.mandiriInterviewStatus,
								)}
								disabled={!canEdit}
								onCheckedChange={(checked) => {
									if (isEditingUtama) {
										handleFieldChange("kontrakMagangStatus", Boolean(checked));
										handleFieldChange("suhanStatus", Boolean(checked));
										handleFieldChange(
											"mandiriInterviewStatus",
											Boolean(checked),
										);
										if (checked && !formData?.mandiriInterviewPaidDate) {
											handleFieldChange(
												"mandiriInterviewPaidDate",
												new Date().toISOString().split("T")[0],
											);
										}
									} else if (handleToggleStatus) {
										handleToggleStatus("kontrakMagangStatus", Boolean(checked));
										handleToggleStatus("suhanStatus", Boolean(checked));
										handleToggleStatus(
											"mandiriInterviewStatus",
											Boolean(checked),
										);
									}
								}}
								className="mt-1 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600 cursor-pointer"
							/>
							<div>
								<label
									htmlFor="chk-mandiriInterview"
									className="text-sm sm:text-base font-bold text-slate-900 cursor-pointer flex items-center gap-2 hover:text-[#0517B0] transition-colors"
								>
									<span>Termin 3: Kontrak Magang / Suhan</span>
									<span className="text-xs font-normal text-slate-500">
										· Partisi 3 ({intPct}% Total)
									</span>
								</label>
								<p className="text-xs text-slate-500 mt-0.5">
									Biaya proses turun kontrak kerja & surat izin Suhan Taiwan
								</p>
							</div>
						</div>
						<div className="flex items-center gap-3 shrink-0">
							<div className="text-right">
								<span className="text-[11px] text-slate-400 block font-semibold uppercase tracking-wider">
									Tagihan Termin 3:
								</span>
								<span className="text-base font-bold text-slate-900 font-mono">
									{formatRupiah(formData?.mandiriInterviewNominal || 0)}
								</span>
							</div>
							<div>
								{isInterviewLunas ||
								(formData?.kontrakMagangStatus && formData?.suhanStatus) ||
								formData?.mandiriInterviewStatus ? (
									<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-emerald-700 hover:bg-transparent">
										Lunas
									</Badge>
								) : formData?.kontrakMagangStatus ? (
									<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-amber-700 hover:bg-transparent">
										Kontrak Siap
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="border-0 p-0 text-sm font-medium text-slate-500"
									>
										Belum Lunas
									</Badge>
								)}
							</div>
						</div>
					</div>
					<CollapseToggle
						open={c3.open}
						onToggle={c3.toggle}
						summary="Tanggal bayar dan bukti pembayaran"
						controls="termin-3-isi"
					/>
					<div id="termin-3-isi" hidden={!c3.open} className="space-y-4">
						{/* Banner Alur Dokumen Segmen 11 & 20 */}
						<div className="flex items-start gap-2 text-sm text-slate-600">
							<span className="font-bold shrink-0">Alur Resmi:</span>
							<span>
								Dokumen Kontrak Magang kerja industri diterbitkan lebih dahulu,
								disusul oleh Surat Suhan (persetujuan izin magang resmi Taiwan).
							</span>
						</div>

						{/* Slot Pemisahan Dokumen Kontrak Magang vs Suhan */}
						<div className="grid grid-cols-1 gap-4 pt-1">
							{/* Slot A: Dokumen Kontrak Magang */}
							<div className="space-y-2.5 border-t border-slate-100 pt-4">
								<div className="flex items-center justify-between">
									<span className="text-xs font-bold text-slate-800">
										Slot A: Dokumen Kontrak Magang
									</span>
									{formData?.kontrakMagangStatus ||
									formData?.mandiriInterviewStatus ? (
										<Badge className="bg-transparent border-0 p-0 text-xs font-semibold text-emerald-700 hover:bg-transparent">
											Terverifikasi
										</Badge>
									) : (
										<Badge
											variant="outline"
											className="border-0 p-0 text-xs font-medium text-slate-500"
										>
											Belum Terbit
										</Badge>
									)}
								</div>
								<p className="text-[11px] text-slate-500">
									Kontrak kerja resmi dari pihak industri Taiwan untuk
									mahasiswa.
								</p>
								{isEditingUtama && (
									<div className="flex items-center space-x-2 pt-1 border-t border-slate-200/60">
										<Checkbox
											id="kontrakMagangCheckbox"
											checked={Boolean(formData?.kontrakMagangStatus)}
											onCheckedChange={(checked) =>
												handleFieldChange(
													"kontrakMagangStatus",
													Boolean(checked),
												)
											}
										/>
										<label
											htmlFor="kontrakMagangCheckbox"
											className="text-xs text-slate-700 font-medium cursor-pointer"
										>
											Tandai Kontrak Magang Terbit
										</label>
									</div>
								)}
								<div className="pt-1">
									<DocumentUpload
										flat
										studentId={studentId}
										panel="finance"
										documentKey="mandiri_kontrak_magang"
										canEdit={canEdit}
										onUploadSuccess={onUpdate}
										onDeleteSuccess={onUpdate}
										onUpdate={onUpdate}
									/>
								</div>
							</div>

							{/* Slot B: Dokumen Surat Suhan */}
							<div className="space-y-2.5 border-t border-slate-100 pt-4">
								<div className="flex items-center justify-between">
									<span className="text-xs font-bold text-slate-800">
										Slot B: Dokumen Surat Suhan
									</span>
									{formData?.suhanStatus || formData?.mandiriInterviewStatus ? (
										<Badge className="bg-transparent border-0 p-0 text-xs font-semibold text-emerald-700 hover:bg-transparent">
											Terverifikasi
										</Badge>
									) : (
										<Badge
											variant="outline"
											className="border-0 p-0 text-xs font-medium text-slate-500"
										>
											Belum Terbit
										</Badge>
									)}
								</div>
								<p className="text-[11px] text-slate-500">
									Surat izin kerja dan magang resmi pemerintah Taiwan (Suhan).
								</p>
								{isEditingUtama && (
									<div className="flex items-center space-x-2 pt-1 border-t border-slate-200/60">
										<Checkbox
											id="suhanCheckbox"
											checked={Boolean(formData?.suhanStatus)}
											onCheckedChange={(checked) =>
												handleFieldChange("suhanStatus", Boolean(checked))
											}
										/>
										<label
											htmlFor="suhanCheckbox"
											className="text-xs text-slate-700 font-medium cursor-pointer"
										>
											Tandai Surat Suhan Terbit
										</label>
									</div>
								)}
								<div className="pt-1">
									<DocumentUpload
										flat
										studentId={studentId}
										panel="finance"
										documentKey="mandiri_suhan"
										canEdit={canEdit}
										onUploadSuccess={onUpdate}
										onDeleteSuccess={onUpdate}
										onUpdate={onUpdate}
									/>
								</div>
							</div>
						</div>

						{/* Tanggal Pelunasan Termin 3 */}
						{isEditingUtama ? (
							<div className="pt-2 border-t border-slate-100">
								<label className="text-[11px] font-medium text-slate-500 mb-1 block">
									Tanggal Pelunasan Termin 3 (Kontrak & Suhan)
								</label>
								<input
									type="date"
									value={
										formData?.mandiriInterviewPaidDate
											? String(formData.mandiriInterviewPaidDate).split("T")[0]
											: ""
									}
									onChange={(e) =>
										handleFieldChange(
											"mandiriInterviewPaidDate",
											e.target.value,
										)
									}
									className="w-full sm:w-64 text-xs h-8 px-2.5 rounded-lg border border-slate-200 bg-white"
								/>
							</div>
						) : (
							formData?.mandiriInterviewPaidDate && (
								<div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
									<span className="font-medium text-slate-700">
										Tanggal Pelunasan:{" "}
									</span>
									{new Date(
										formData.mandiriInterviewPaidDate,
									).toLocaleDateString("id-ID", {
										day: "numeric",
										month: "long",
										year: "numeric",
									})}
								</div>
							)
						)}

						{/* Form Upload Bukti Pembayaran Termin 3 */}
						<div className="pt-3 border-t border-slate-100">
							<label className="text-[11px] font-semibold text-slate-500 block mb-1 uppercase tracking-wider">
								Bukti Pembayaran Termin 3: Kontrak Magang / Suhan (PDF)
							</label>
							<DocumentUpload
								flat
								studentId={studentId}
								panel="finance"
								documentKey="mandiri_interview"
								canEdit={canEdit}
								onUploadSuccess={onUpdate}
								onDeleteSuccess={onUpdate}
								onUpdate={onUpdate}
							/>
						</div>
					</div>
				</div>

				{/* 4. Termin 4: Penempatan Magang / Keberangkatan */}
				<div className="space-y-4 border-t border-slate-100 pt-6">
					<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
						<div className="flex items-start gap-3">
							<Checkbox
								id="chk-mandiriKeberangkatan"
								checked={Boolean(
									isKeberangkatanLunas || formData?.mandiriKeberangkatanStatus,
								)}
								disabled={!canEdit}
								onCheckedChange={(checked) => {
									if (isEditingUtama) {
										handleFieldChange(
											"mandiriKeberangkatanStatus",
											Boolean(checked),
										);
										if (checked && !formData?.mandiriKeberangkatanPaidDate) {
											handleFieldChange(
												"mandiriKeberangkatanPaidDate",
												new Date().toISOString().split("T")[0],
											);
										}
									} else if (handleToggleStatus) {
										handleToggleStatus(
											"mandiriKeberangkatanStatus",
											Boolean(checked),
										);
									}
								}}
								className="mt-1 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600 cursor-pointer"
							/>
							<div>
								<label
									htmlFor="chk-mandiriKeberangkatan"
									className="text-sm sm:text-base font-bold text-slate-900 cursor-pointer flex items-center gap-2 hover:text-[#0517B0] transition-colors"
								>
									<span>Termin 4: {penempatanLabel}</span>
									<span className="text-xs font-normal text-slate-500">
										· Partisi 4 ({kebPct}% Total)
									</span>
								</label>
								<p className="text-xs text-slate-500 mt-0.5">
									Biaya penempatan magang, visa kerja resmi, dan tiket
									penerbangan
								</p>
							</div>
						</div>
						<div className="flex items-center gap-3 shrink-0">
							<div className="text-right">
								<span className="text-[11px] text-slate-400 block font-semibold uppercase tracking-wider">
									Tagihan Termin 4:
								</span>
								<span className="text-base font-bold text-slate-900 font-mono">
									{formatRupiah(formData?.mandiriKeberangkatanNominal || 0)}
								</span>
							</div>
							<div>
								{isKeberangkatanLunas ||
								formData?.mandiriKeberangkatanStatus ? (
									<Badge className="bg-transparent border-0 p-0 text-sm font-semibold text-emerald-700 hover:bg-transparent">
										Lunas
									</Badge>
								) : (
									<Badge
										variant="outline"
										className="border-0 p-0 text-sm font-medium text-slate-500"
									>
										Belum Lunas
									</Badge>
								)}
							</div>
						</div>
					</div>
					<CollapseToggle
						open={c4.open}
						onToggle={c4.toggle}
						summary="Tanggal bayar dan bukti pembayaran"
						controls="termin-4-isi"
					/>
					<div id="termin-4-isi" hidden={!c4.open} className="space-y-4">
						{/* Tanggal Bayar Termin 4 */}
						{isEditingUtama ? (
							<div className="pt-1">
								<label className="text-[11px] font-medium text-slate-500 mb-1 block">
									Tanggal Pembayaran Termin 4
								</label>
								<input
									type="date"
									value={
										formData?.mandiriKeberangkatanPaidDate
											? String(formData.mandiriKeberangkatanPaidDate).split(
													"T",
												)[0]
											: ""
									}
									onChange={(e) =>
										handleFieldChange(
											"mandiriKeberangkatanPaidDate",
											e.target.value,
										)
									}
									className="w-full sm:w-64 text-xs h-8 px-2.5 rounded-lg border border-slate-200 bg-white"
								/>
							</div>
						) : (
							formData?.mandiriKeberangkatanPaidDate && (
								<div className="pt-1 text-xs text-slate-500">
									<span className="font-medium text-slate-700">
										Tanggal Bayar:{" "}
									</span>
									{new Date(
										formData.mandiriKeberangkatanPaidDate,
									).toLocaleDateString("id-ID", {
										day: "numeric",
										month: "long",
										year: "numeric",
									})}
								</div>
							)
						)}

						<div>
							<label className="text-[11px] font-semibold text-slate-500 block mb-1 uppercase tracking-wider">
								Bukti Bayar Penempatan / Keberangkatan & Visa (PDF)
							</label>
							<DocumentUpload
								flat
								studentId={studentId}
								panel="finance"
								documentKey="penempatan_keberangkatan"
								canEdit={canEdit}
								onUploadSuccess={onUpdate}
								onDeleteSuccess={onUpdate}
								onUpdate={onUpdate}
							/>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
