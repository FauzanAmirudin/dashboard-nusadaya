"use client";

import {
	AlertCircle,
	Banknote,
	Calendar,
	CheckCircle,
	Clock,
	CreditCard,
	Edit,
	Eye,
	FileText,
	GraduationCap,
	Info,
	Loader2,
	Paperclip,
	Plus,
	Save,
	Sparkles,
	Trash2,
	Wallet,
	X,
} from "lucide-react";
import type React from "react";
import { useState } from "react";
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
import { FilePreviewDialog } from "./FilePreviewDialog";
import { PembayaranMandiriTermin } from "./PembayaranMandiriTermin";

export interface PembayaranUtamaSectionProps {
	studentId: number;
	canEdit: boolean;
	isEditingUtama: boolean;
	setIsEditingUtama: (val: boolean) => void;
	loadingUtama: boolean;
	handleCancelEdit: (section: "utama") => void;
	triggerSave: (section: "utama") => void;
	formData: any;
	handleFieldChange: (field: string, val: any) => void;
	isRegistrasiLunas: boolean;
	regPct: number;
	financeDocs: Record<string, any[]>;
	isSemesterAllLunas: boolean;
	semPct: number;
	curSemestersTotal: number;
	curSemesterPerSem: number;
	semesters: any[];
	semestersLunasCount: number;
	loadingSemesters: boolean;
	expandedSemesters: number[];
	toggleSemesterExpand: (num: number) => void;
	handleToggleTalangan: (semester: any) => void;
	openInstallmentModal: (semester: any, installment?: any) => void;
	openScheduleModal?: (semester: any, installment?: any) => void;
	openPaymentModal?: (semester: any, installment: any) => void;
	handleDeleteInstallment: (semesterId: number, installmentId: number) => void;
	handleToggleStatus?: (fieldKey: string, nextStatus: boolean) => void;
	isInterviewLunas: boolean;
	isKeberangkatanLunas: boolean;
	intPct: number;
	kebPct: number;
	destinationCountry?: string | null;
	onUpdate: () => void;
	/** Rincian Dana Talangan, tampil di kartu yang sama saat metode talangan. */
	children?: React.ReactNode;
}

export function PembayaranUtamaSection(props: PembayaranUtamaSectionProps) {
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
	} = props;
	const isMetodeTalangan = formData?.metodePembayaran === "dana_talangan";
	const destCountry = formData?.destinationCountry || destinationCountry;
	const isMalaysia = (destCountry || "").toLowerCase().includes("malaysia");
	const penempatanLabel = isMalaysia
		? "Penempatan Magang D3 Malaysia / Keberangkatan"
		: "Penempatan Magang Taiwan / Keberangkatan";

	const [previewModal, setPreviewModal] = useState<{
		open: boolean;
		file?: File | null;
		fileUrl?: string | null;
		title?: string;
	}>({
		open: false,
		file: null,
		fileUrl: null,
		title: "",
	});

	return (
		<Card className="border border-slate-200 overflow-hidden rounded-xl bg-white">
			<CardHeader className="flex flex-row items-center justify-between px-4 py-4 sm:px-6">
				<CardTitle className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
					Pembayaran Utama
				</CardTitle>
				<div className="flex items-center gap-2">
					{canEdit && !isEditingUtama && (
						<Button
							size="sm"
							onClick={() => setIsEditingUtama(true)}
							className="h-11 gap-1.5 rounded-lg bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
						>
							Edit Data
						</Button>
					)}
					{isEditingUtama && (
						<>
							<Button
								size="sm"
								variant="outline"
								onClick={() => handleCancelEdit("utama")}
								disabled={loadingUtama}
								className="h-11 text-sm font-semibold border-slate-200 text-slate-700 hover:bg-slate-50 sm:h-9"
							>
								Batal
							</Button>
							<Button
								size="sm"
								onClick={() => triggerSave("utama")}
								disabled={loadingUtama}
								className="h-11 rounded-lg bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
							>
								{loadingUtama && (
									<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
								)}
								Simpan
							</Button>
						</>
					)}
				</div>
			</CardHeader>
			<CardContent className="space-y-6 px-4 pb-6 pt-0 sm:px-6">
				{/* Banner Notice when Total Biaya is 0 / not determined yet by PMB */}
				{(formData?.totalBiayaPendidikan || 0) === 0 && (
					<p className="rounded-lg bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
						Total biaya dan DP belum ditentukan PMB, jadi semua pos bernilai Rp
						0. Nominal muncul setelah PMB mengisinya di Panel PMB &gt; Tab Skema
						Keuangan.
					</p>
				)}

				{/* Metode Pembayaran Lanjutan */}
				<div className="space-y-4">
					<h4 className="text-sm font-semibold text-slate-900">
						Metode Pembayaran Lanjutan
					</h4>

					{isEditingUtama ? (
						<div className="space-y-3">
							<Select
								value={formData?.metodePembayaran || ""}
								onValueChange={(val) =>
									handleFieldChange("metodePembayaran", val)
								}
							>
								<SelectTrigger className="w-full sm:w-[540px] h-auto min-h-11 py-2.5 px-3.5 bg-white border-slate-300 hover:border-slate-400 focus:border-indigo-500 rounded-xl shadow-2xs transition-all">
									<SelectValue placeholder="Pilih skema metode pembayaran lanjutan...">
										{formData?.metodePembayaran === "mandiri" ? (
											<div className="flex items-center gap-2 text-left">
												<span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
												<span className="font-semibold text-slate-900 text-sm">
													Dana Mandiri
												</span>
												<span className="text-xs text-slate-500 font-normal">
													(Tunai / Bertahap Mahasiswa)
												</span>
											</div>
										) : formData?.metodePembayaran === "dana_talangan" ? (
											<div className="flex items-center gap-2 text-left">
												<span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
												<span className="font-semibold text-slate-900 text-sm">
													Dana Talangan 2 Tahap
												</span>
												<span className="text-xs text-slate-500 font-normal">
													(Fasilitas Lembaga Mitra)
												</span>
											</div>
										) : undefined}
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="max-h-none w-full rounded-xl border-slate-200 bg-white p-1.5 sm:w-[540px]">
									<SelectItem
										value="mandiri"
										className="min-h-11 cursor-pointer items-start rounded-lg px-3 py-2.5"
									>
										<div className="flex w-full min-w-0 flex-col gap-0.5 pr-4 text-left">
											<span className="text-sm font-semibold text-slate-900">
												Dana Mandiri
											</span>
											<span className="whitespace-normal text-xs font-normal text-slate-600">
												Dibayar langsung oleh mahasiswa atau wali per termin.
											</span>
										</div>
									</SelectItem>
									<SelectItem
										value="dana_talangan"
										className="min-h-11 cursor-pointer items-start rounded-lg px-3 py-2.5"
									>
										<div className="flex w-full min-w-0 flex-col gap-0.5 pr-4 text-left">
											<span className="text-sm font-semibold text-slate-900">
												Dana Talangan 2 Tahap
											</span>
											<span className="whitespace-normal text-xs font-normal text-slate-600">
												Ditalangi lembaga mitra dalam 2 tahap, dilunasi saat
												magang.
											</span>
										</div>
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
					) : (
						<div className="space-y-3">
							<p className="text-base font-semibold text-slate-900">
								{formData?.metodePembayaran === "mandiri"
									? "Dana Mandiri (Tunai / Bertahap)"
									: formData?.metodePembayaran === "dana_talangan"
										? "Dana Talangan 2 Tahap (Lembaga Mitra)"
										: "Metode Belum Dipilih"}
							</p>

							{!formData?.metodePembayaran && (
								<div className="max-w-xl rounded-lg bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
									<p>
										Metode pembayaran lanjutan belum ditentukan. Klik tombol{" "}
										<strong>Edit Data</strong> di kanan atas untuk memilih
										antara skema <strong>Dana Mandiri</strong> atau{" "}
										<strong>Dana Talangan 2 Tahap</strong> agar rincian 4 termin
										tagihan ditampilkan.
									</p>
								</div>
							)}
						</div>
					)}
				</div>

				{formData?.metodePembayaran === "mandiri" && (
					<PembayaranMandiriTermin
						{...props}
						setPreviewModal={setPreviewModal}
					/>
				)}

				{isMetodeTalangan && props.children}
			</CardContent>

			{/* Modal Pratinjau Dokumen Bukti Bayar */}
			<FilePreviewDialog
				open={previewModal.open}
				onOpenChange={(open) => setPreviewModal((prev) => ({ ...prev, open }))}
				file={previewModal.file}
				fileUrl={previewModal.fileUrl}
				title={previewModal.title}
			/>
		</Card>
	);
}
