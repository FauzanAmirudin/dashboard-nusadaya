"use client";

import { Loader2 } from "lucide-react";
import type { ChangeEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { Textarea } from "@/components/ui/textarea";
import { openDocumentReview } from "@/utils/document-review";
import { formatDate, formatRupiah } from "@/utils/format";
import type { BudgetRequest } from "./anggaranPraktikTypes";

interface PdfPickerProps {
	id: string;
	fileName?: string;
	onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

// Input file tetap ada (tersembunyi tapi bisa difokus keyboard); tampilannya berupa tombol + nama berkas
function PdfPicker({ id, fileName, onChange }: PdfPickerProps) {
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
			<input
				key={fileName ?? "kosong"}
				id={id}
				type="file"
				accept=".pdf,application/pdf"
				onChange={onChange}
				className="peer sr-only"
			/>
			<label
				htmlFor={id}
				className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0517B0]/40 sm:min-h-9"
			>
				Pilih berkas PDF
			</label>
			<span className="min-w-0 flex-1 truncate text-sm text-slate-500">
				{fileName ?? "Belum ada berkas dipilih"}
			</span>
		</div>
	);
}

interface AnggaranReviewDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	request: BudgetRequest | null;
	canManage: boolean;
	actionLoading: boolean;
	uploadingProof: boolean;
	isRejecting: boolean;
	setIsRejecting: (v: boolean) => void;
	rejectReason: string;
	setRejectReason: (v: string) => void;
	proofFile: File | null;
	setProofFile: (f: File | null) => void;
	isChangeProofMode: boolean;
	setIsChangeProofMode: (v: boolean) => void;
	setProofToDelete: (id: number | null) => void;
	setResetRequestId: (id: number | null) => void;
	onApprove: (id: number) => Promise<void>;
	onReject: (id: number) => Promise<void>;
	onUploadProof: (requestId: number, file?: File) => Promise<void>;
}

export function AnggaranReviewDialog({
	open,
	onOpenChange,
	request,
	canManage,
	actionLoading,
	uploadingProof,
	isRejecting,
	setIsRejecting,
	rejectReason,
	setRejectReason,
	proofFile,
	setProofFile,
	isChangeProofMode,
	setIsChangeProofMode,
	setProofToDelete,
	setResetRequestId,
	onApprove,
	onReject,
	onUploadProof,
}: AnggaranReviewDialogProps) {
	// Hanya PDF yang diterima; pesan galat berbeda untuk tiap konteks
	const pickPdf =
		(invalidMessage: string) => (e: ChangeEvent<HTMLInputElement>) => {
			const f = e.target.files?.[0];
			if (!f) return;
			if (
				f.type !== "application/pdf" &&
				!f.name.toLowerCase().endsWith(".pdf")
			) {
				toast.error(invalidMessage);
				e.target.value = "";
				return;
			}
			setProofFile(f);
		};

	const isPending =
		!!request && (request.status === "menunggu" || !request.status);
	const isApproved = request?.status === "disetujui";
	const statusTone =
		request?.status === "disetujui"
			? "text-emerald-700"
			: request?.status === "ditolak"
				? "text-rose-700"
				: "text-amber-700";
	const statusLabel =
		request?.status === "disetujui"
			? "Disetujui"
			: request?.status === "ditolak"
				? "Ditolak"
				: "Menunggu";
	const items = request?.daftarKebutuhan || [];
	const rows = items.map((item) => {
		const qty = Number(item.jumlah ?? item.qty ?? 1);
		const price = Number(item.satuanHarga ?? item.price ?? 0);
		return {
			name: item.namaItem || item.name || "Bahan Praktik",
			qty,
			unit: item.satuan || item.unit || "pcs",
			price,
			subtotal: item.subtotal ?? qty * price,
		};
	});
	const metaLine = request
		? [
				request.dosen?.fullName ||
					request.dosen?.username ||
					`Dosen ID ${request.dosenId}`,
				request.course?.cohort ? `Angkatan ${request.course.cohort}` : null,
				formatDate(request.createdAt),
				request.course?.code || null,
			]
				.filter(Boolean)
				.join(" · ")
		: "";

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[90dvh] w-full max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 sm:max-w-2xl lg:max-w-3xl">
				<DialogHeader className="shrink-0 border-b border-slate-100 p-4 pr-12 sm:p-6 sm:pr-14">
					<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<DialogTitle className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
							Tinjau Pengajuan
						</DialogTitle>
						{request && (
							<span className={`text-sm font-semibold ${statusTone}`}>
								{statusLabel}
							</span>
						)}
					</div>
					{isApproved && request?.approvedAt && (
						<p className="text-sm text-slate-500">
							Disetujui {formatDate(request.approvedAt)}
							{request.approvedBy?.fullName
								? ` oleh ${request.approvedBy.fullName}`
								: ""}
						</p>
					)}
				</DialogHeader>

				{request && (
					<div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
						<div>
							<div className="break-words text-lg font-bold text-slate-900">
								{request.course?.name || `Mata Kuliah ID ${request.courseId}`}
							</div>
							<div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
								<span className="break-words">{metaLine}</span>
								{request.course?.peminatan && (
									<PeminatanBadge
										peminatan={request.course.peminatan}
										size="sm"
									/>
								)}
							</div>
							{request.dosen?.email && (
								<div className="mt-0.5 break-all text-xs text-slate-400">
									{request.dosen.email}
								</div>
							)}
						</div>

						<section className="space-y-2">
							<h4 className="text-sm font-semibold text-slate-900">
								Rincian Kebutuhan Bahan
							</h4>

							<div className="hidden sm:block">
								<div className="grid grid-cols-[1fr_6rem_8rem_8rem] gap-3 border-b border-slate-200 pb-2 text-xs font-semibold text-slate-500">
									<span>Nama Bahan</span>
									<span className="text-right">Jumlah</span>
									<span className="text-right">Harga Satuan</span>
									<span className="text-right">Subtotal</span>
								</div>
								{rows.map((r, i) => (
									<div
										key={i}
										className="grid grid-cols-[1fr_6rem_8rem_8rem] gap-3 border-b border-slate-100 py-3 text-sm"
									>
										<span className="break-words font-semibold text-slate-900">
											{r.name}
										</span>
										<span className="text-right text-slate-700">
											{r.qty} {r.unit}
										</span>
										<span className="text-right font-mono text-slate-600">
											{formatRupiah(r.price)}
										</span>
										<span className="text-right font-mono font-bold text-slate-900">
											{formatRupiah(r.subtotal)}
										</span>
									</div>
								))}
							</div>

							<ul className="divide-y divide-slate-100 sm:hidden">
								{rows.map((r, i) => (
									<li key={i} className="py-3">
										<div className="break-words text-sm font-semibold text-slate-900">
											{r.name}
										</div>
										<div className="mt-0.5 flex items-baseline justify-between gap-3 text-sm text-slate-500">
											<span>
												{r.qty} {r.unit} × {formatRupiah(r.price)}
											</span>
											<span className="font-mono font-bold text-slate-900">
												{formatRupiah(r.subtotal)}
											</span>
										</div>
									</li>
								))}
							</ul>

							<div className="flex items-baseline justify-between gap-3 pt-2">
								<span className="text-sm font-semibold text-slate-700">
									Total Anggaran
								</span>
								<span className="font-mono text-xl font-bold text-[#0517B0]">
									{formatRupiah(request.totalNominal || 0)}
								</span>
							</div>
						</section>

						{request.catatanFinance && !isRejecting && (
							<div className="space-y-1 rounded-xl border border-rose-200 p-4">
								<div className="text-sm font-semibold text-rose-800">
									Catatan Penolakan dari Finance:
								</div>
								<p className="text-sm text-rose-700">
									{request.catatanFinance}
								</p>
							</div>
						)}

						{isApproved && (
							<section className="space-y-3">
								<h4 className="text-sm font-semibold text-slate-900">
									Bukti Pencairan / Penyerahan Dana ke Dosen
								</h4>

								{request.buktiPencairanUrl && !isChangeProofMode ? (
									<div className="space-y-3 rounded-xl border border-slate-200 p-4">
										<div className="min-w-0">
											<p className="truncate text-sm font-semibold text-slate-900">
												{request.buktiPencairanFileName ||
													"Bukti_Pencairan_Anggaran.pdf"}
											</p>
											<p className="mt-0.5 text-xs text-slate-500">
												Dicairkan pada{" "}
												{formatDate(
													request.tanggalPencairan || request.approvedAt,
												)}
											</p>
										</div>
										<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
											<Button
												type="button"
												variant="outline"
												onClick={() =>
													openDocumentReview(
														"anggaran-praktik",
														request.buktiPencairanUrl,
														request.buktiPencairanFileName ||
															`Bukti_Pencairan_Anggaran_${request.id}.pdf`,
														request.id,
													)
												}
												className="h-11 sm:h-9"
											>
												Review Bukti
											</Button>
											{canManage && (
												<>
													<Button
														type="button"
														variant="ghost"
														onClick={() => setIsChangeProofMode(true)}
														className="h-11 sm:h-9"
													>
														Ganti
													</Button>
													<Button
														type="button"
														variant="ghost"
														disabled={uploadingProof}
														onClick={() => setProofToDelete(request.id)}
														className="h-11 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:h-9"
													>
														Hapus
													</Button>
												</>
											)}
										</div>
									</div>
								) : (
									<div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-4">
										<div className="flex items-start justify-between gap-3">
											<div>
												<p className="text-sm font-semibold text-slate-800">
													Upload Slip Transfer / Tanda Terima
												</p>
												<p className="text-xs text-slate-500">
													Format PDF, JPG, atau PNG (Maks. 10MB)
												</p>
											</div>
											{isChangeProofMode && (
												<Button
													type="button"
													variant="ghost"
													onClick={() => {
														setIsChangeProofMode(false);
														setProofFile(null);
													}}
													className="h-11 shrink-0 sm:h-9"
												>
													Batal Ganti
												</Button>
											)}
										</div>
										<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
											<PdfPicker
												id="bukti-pencairan"
												fileName={proofFile?.name}
												onChange={pickPdf(
													"Format berkas tidak valid. Dokumen bukti pencairan wajib berformat PDF.",
												)}
											/>
											<Button
												type="button"
												disabled={!proofFile || uploadingProof}
												onClick={() => onUploadProof(request.id)}
												className="h-11 shrink-0 gap-2 bg-[#0517B0] px-4 font-bold text-white hover:bg-blue-800 sm:h-9"
											>
												{uploadingProof && (
													<Loader2 className="h-3.5 w-3.5 animate-spin" />
												)}
												Simpan Bukti
											</Button>
										</div>
									</div>
								)}
							</section>
						)}

						{isPending && canManage && (
							<section className="space-y-2">
								<div className="flex items-center justify-between gap-3">
									<label
										htmlFor="bukti-transfer"
										className="text-sm font-semibold text-slate-800"
									>
										Lampirkan Bukti Transfer (opsional, format PDF):
									</label>
									{proofFile && (
										<Button
											type="button"
											variant="ghost"
											onClick={() => setProofFile(null)}
											className="h-11 px-2 text-rose-600 hover:bg-rose-50 sm:h-8"
										>
											Hapus Pilihan
										</Button>
									)}
								</div>
								<PdfPicker
									id="bukti-transfer"
									fileName={proofFile?.name}
									onChange={pickPdf(
										"Format berkas tidak valid. Dokumen bukti transfer wajib berformat PDF.",
									)}
								/>
							</section>
						)}

						{isRejecting && (
							<section className="space-y-2 rounded-xl border border-rose-200 p-4">
								<label
									htmlFor="alasan-tolak"
									className="block text-sm font-semibold text-rose-900"
								>
									Catatan Alasan Penolakan (Wajib Diisi):
								</label>
								<Textarea
									id="alasan-tolak"
									value={rejectReason}
									onChange={(e) => setRejectReason(e.target.value)}
									placeholder="Tuliskan catatan perbaikan untuk dosen (misal: kurangi kuantitas item X atau lampirkan estimasi alternatif)..."
									className="min-h-[96px] rounded-lg border-rose-300 bg-white text-base focus:border-rose-500 sm:text-xs"
								/>
								<p className="text-xs text-rose-600">
									Catatan ini akan langsung ditampilkan ke Dosen pengampu mata
									kuliah untuk proses revisi.
								</p>
							</section>
						)}
					</div>
				)}

				<DialogFooter className="m-0 flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<Button
						variant="outline"
						onClick={() => {
							onOpenChange(false);
							setIsRejecting(false);
						}}
						disabled={actionLoading}
						className="h-11 sm:h-9"
					>
						Tutup
					</Button>

					{canManage && request && (
						<div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
							{isPending &&
								(!isRejecting ? (
									<>
										<Button
											variant="outline"
											onClick={() => setIsRejecting(true)}
											disabled={actionLoading}
											className="h-11 border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 sm:h-9"
										>
											Tolak Pengajuan
										</Button>
										<Button
											onClick={() => onApprove(request.id)}
											disabled={actionLoading}
											className="h-11 gap-2 bg-emerald-600 font-bold text-white hover:bg-emerald-700 sm:h-9"
										>
											{actionLoading && (
												<Loader2 className="h-3.5 w-3.5 animate-spin" />
											)}
											Setujui Anggaran
										</Button>
									</>
								) : (
									<>
										<Button
											variant="outline"
											onClick={() => setIsRejecting(false)}
											disabled={actionLoading}
											className="h-11 sm:h-9"
										>
											Batal
										</Button>
										<Button
											variant="destructive"
											onClick={() => onReject(request.id)}
											disabled={actionLoading || !rejectReason.trim()}
											className="h-11 font-bold sm:h-9"
										>
											{actionLoading ? (
												<Loader2 className="h-3.5 w-3.5 animate-spin" />
											) : (
												"Konfirmasi Tolak"
											)}
										</Button>
									</>
								))}

							{!isPending && (
								<Button
									variant="outline"
									onClick={() => setResetRequestId(request.id)}
									disabled={actionLoading}
									className="h-11 sm:h-9"
								>
									Kembalikan ke Menunggu
								</Button>
							)}
						</div>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
