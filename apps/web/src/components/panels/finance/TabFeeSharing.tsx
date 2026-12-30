"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/hooks/useRealtime";
import { API_URL, api, getToken } from "@/lib/eden";
import { DisburseDialog } from "./fee/DisburseDialog";
import { DisburseLogsDialog } from "./fee/DisburseLogsDialog";
import { FeeRecipientRow } from "./fee/FeeRecipientRow";
import { FeeSummary } from "./fee/FeeSummary";
import {
	type FeeLog,
	type FeeRecipient,
	recipientProgress,
} from "./fee/feeProgress";
import { PromosiDialog } from "./fee/PromosiDialog";

interface TabFeeSharingProps {
	studentId: number;
	canEdit: boolean;
}

export function TabFeeSharing({ studentId, canEdit }: TabFeeSharingProps) {
	const [recipients, setRecipients] = useState<FeeRecipient[]>([]);
	const [totalBiayaPromosi, setTotalBiayaPromosi] = useState<number>(0);
	const [loading, setLoading] = useState(true);
	const [isEditing, setIsEditing] = useState(false);
	const [uploadingId, setUploadingId] = useState<number | null>(null);

	const [promosiOpen, setPromosiOpen] = useState(false);
	// Dialog pencairan: penerima yang dipilih + termin yang diedit (null = termin baru).
	const [disburseTarget, setDisburseTarget] = useState<{
		recipientId: number;
		log: FeeLog | null;
	} | null>(null);
	const [logsRecipientId, setLogsRecipientId] = useState<number | null>(null);
	const [deletingLogId, setDeletingLogId] = useState<number | null>(null);
	const [logToDelete, setLogToDelete] = useState<number | null>(null);

	// Nominal fee yang sedang diketik tapi belum tersimpan (belum blur).
	// Tanpa ini, refetch setelah unggah bukti menimpa isian jadi 0.
	const dirtyNominals = useRef<Record<number, number>>({});

	const fetchRecipients = async () => {
		try {
			const { data, error } =
				await api.finance["fee-sharing"][studentId.toString()].get();
			if (!error && data?.success) {
				const fresh = (data.data?.recipients ||
					[]) as unknown as FeeRecipient[];
				const pending = dirtyNominals.current;
				setRecipients(
					Object.keys(pending).length > 0
						? fresh.map((r) =>
								r.id in pending ? { ...r, nominalFee: pending[r.id] } : r,
							)
						: fresh,
				);
				setTotalBiayaPromosi(data.data?.totalBiayaPromosi ?? 0);
			}
		} catch (e) {
			console.error("Failed to fetch fee sharing data", e);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		fetchRecipients();
	}, [studentId]);

	// Penerima baru dari PMB langsung tampil; nominal yang sedang diketik dipertahankan
	useRealtime(fetchRecipients, { studentId });

	// Setelah pencairan dicatat/diubah/dihapus: muat ulang dan kabari tab PMB.
	const afterDisbursementChange = async () => {
		await fetchRecipients();
		window.dispatchEvent(
			new CustomEvent("fee-sharing-updated", { detail: { studentId } }),
		);
	};

	const handleConfirmDeleteLog = async () => {
		if (!logToDelete) return;
		const logId = logToDelete;
		setDeletingLogId(logId);
		try {
			const res = await fetch(
				`${API_URL}/finance/fee-sharing/disbursements/${logId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Riwayat pencairan termin berhasil dihapus");
				await afterDisbursementChange();
			} else {
				toast.error(json.message || "Gagal menghapus riwayat termin");
			}
		} catch {
			toast.error("Terjadi kesalahan sistem saat menghapus termin");
		} finally {
			setDeletingLogId(null);
			setLogToDelete(null);
		}
	};

	const handleLocalNominalChange = (id: number, rawVal: string) => {
		const val = rawVal === "" ? 0 : Math.max(0, Number(rawVal) || 0);
		dirtyNominals.current[id] = val;
		setRecipients((prev) =>
			prev.map((r) => (r.id === id ? { ...r, nominalFee: val } : r)),
		);
	};

	const handleUpdateFee = async (id: number, nominal: number) => {
		if (!canEdit) return;
		try {
			const res = await fetch(
				`${API_URL}/finance/fee-sharing/recipients/${id}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						nominalFee: Math.max(0, Number(nominal) || 0),
					}),
				},
			);
			const json = await res.json();
			if (res.ok && !json.error && json.success !== false) {
				delete dirtyNominals.current[id];
				toast.success("Nominal fee berhasil diperbarui");
				fetchRecipients();
			} else {
				toast.error(json.message || "Gagal memperbarui nominal fee");
				// Ditolak: kembalikan ke nilai tersimpan
				delete dirtyNominals.current[id];
				fetchRecipients();
			}
		} catch (e) {
			toast.error("Gagal memperbarui fee");
		}
	};

	const handleUpdateStatus = async (id: number, isPaid: boolean) => {
		if (!canEdit) return;
		try {
			const res = await fetch(
				`${API_URL}/finance/fee-sharing/recipients/${id}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						statusPencairan: isPaid ? "sudah_dibayarkan" : "belum_dibayarkan",
						tanggalCair: isPaid ? new Date().toISOString() : null,
					}),
				},
			);
			const json = await res.json();
			if (res.ok && (json.success || !json.error)) {
				toast.success(
					isPaid
						? "Status pencairan berhasil ditandai Cair"
						: "Status pencairan berhasil dibatalkan",
				);
				fetchRecipients();
			} else {
				toast.error(json.message || "Gagal memperbarui status");
			}
		} catch (e) {
			console.error("Error updating status:", e);
			toast.error("Gagal memperbarui status");
		}
	};

	const handleInvoiceUpload = async (recipientId: number, file: File) => {
		if (!canEdit) return;
		if (file.type !== "application/pdf") {
			toast.error("File invoice harus berformat PDF");
			return;
		}
		if (file.size > 5 * 1024 * 1024) {
			toast.error("Ukuran file maksimal 5MB");
			return;
		}

		setUploadingId(recipientId);
		try {
			const formData = new FormData();
			formData.append("file", file);

			const res = await fetch(
				`${API_URL}/students/${studentId}/pmb/fee-share-recipients/${recipientId}/upload-invoice`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${getToken()}` },
					body: formData,
				},
			);
			if (res.ok) {
				toast.success("File invoice berhasil diunggah");
				fetchRecipients();
			} else {
				toast.error("Gagal mengunggah file invoice");
			}
		} catch (error) {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setUploadingId(null);
		}
	};

	const totalFeeTerbagi = recipients.reduce(
		(acc, curr) => acc + (curr.nominalFee || 0),
		0,
	);
	const totalSudahDibayar = recipients.reduce(
		(sum, r) => sum + recipientProgress(r).totalCair,
		0,
	);
	const disburseRecipient =
		recipients.find((r) => r.id === disburseTarget?.recipientId) ?? null;
	const logsRecipient =
		recipients.find((r) => r.id === logsRecipientId) ?? null;

	return (
		<div className="space-y-6">
			<FeeSummary
				total={totalBiayaPromosi}
				allocated={totalFeeTerbagi}
				recipientCount={recipients.length}
				paid={totalSudahDibayar}
				canEdit={canEdit}
				onEdit={() => setPromosiOpen(true)}
			/>

			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<h3 className="text-base font-bold text-slate-900 sm:text-lg">
						Daftar Penerima Fee
					</h3>
					{canEdit && recipients.length > 0 && (
						<Button
							type="button"
							variant="outline"
							onClick={() => setIsEditing(!isEditing)}
							className="h-11 border-slate-300 text-sm font-semibold sm:h-9"
						>
							{isEditing ? "Selesai Edit" : "Edit Nominal & Dokumen"}
						</Button>
					)}
				</div>

				{loading ? (
					<p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
						<Loader2 className="h-4 w-4 animate-spin" />
						Memuat daftar penerima fee...
					</p>
				) : recipients.length === 0 ? (
					<p className="py-8 text-center text-sm text-slate-500">
						Belum ada penerima fee. Penerima ditambahkan oleh Divisi PMB saat
						proses akuisisi mahasiswa.
					</p>
				) : (
					<ul>
						{recipients.map((r) => (
							<FeeRecipientRow
								key={r.id}
								r={r}
								studentId={studentId}
								totalPlafon={totalBiayaPromosi}
								canEdit={canEdit}
								isEditing={isEditing}
								uploading={uploadingId === r.id}
								onNominalChange={handleLocalNominalChange}
								onNominalBlur={handleUpdateFee}
								onStatus={handleUpdateStatus}
								onInvoice={handleInvoiceUpload}
								onDisburse={(rec) =>
									setDisburseTarget({ recipientId: rec.id, log: null })
								}
								onLogs={(rec) => setLogsRecipientId(rec.id)}
							/>
						))}
					</ul>
				)}
			</section>

			<PromosiDialog
				open={promosiOpen}
				onOpenChange={setPromosiOpen}
				studentId={studentId}
				total={totalBiayaPromosi}
				allocated={totalFeeTerbagi}
				onSaved={setTotalBiayaPromosi}
			/>

			<DisburseDialog
				open={disburseTarget !== null}
				onOpenChange={(open) => !open && setDisburseTarget(null)}
				recipient={disburseRecipient}
				log={disburseTarget?.log ?? null}
				onDone={afterDisbursementChange}
			/>

			<DisburseLogsDialog
				open={logsRecipientId !== null}
				onOpenChange={(open) => !open && setLogsRecipientId(null)}
				studentId={studentId}
				recipient={logsRecipient}
				canEdit={canEdit}
				deletingLogId={deletingLogId}
				onEdit={(log) => {
					if (!logsRecipient) return;
					setLogsRecipientId(null);
					setDisburseTarget({ recipientId: logsRecipient.id, log });
				}}
				onDelete={setLogToDelete}
				onAdd={() => {
					if (!logsRecipient) return;
					setLogsRecipientId(null);
					setDisburseTarget({ recipientId: logsRecipient.id, log: null });
				}}
			/>

			<AlertDialog
				open={logToDelete !== null}
				onOpenChange={(open) => !open && setLogToDelete(null)}
			>
				<AlertDialogContent className="max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-slate-900">
							Hapus Pencairan Termin?
						</AlertDialogTitle>
						<AlertDialogDescription>
							Nominal yang dibatalkan otomatis kembali ke sisa fee penerima ini.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
						<AlertDialogCancel
							disabled={deletingLogId !== null}
							className="h-11 text-sm sm:h-9"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleConfirmDeleteLog}
							disabled={deletingLogId !== null}
							className="h-11 bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700 sm:h-9"
						>
							{deletingLogId !== null && (
								<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
							)}
							Ya, Hapus Termin
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
