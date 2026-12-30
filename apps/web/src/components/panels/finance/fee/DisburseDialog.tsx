"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { API_URL, getToken } from "@/lib/eden";
import {
	filterFinanceIntegerString,
	preventFinanceIntegerKey,
} from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";
import { type FeeLog, type FeeRecipient, sumLogs } from "./feeProgress";

const todayStr = () => new Date().toISOString().split("T")[0];

interface DisburseDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	recipient: FeeRecipient | null;
	/** Bila diisi, dialog mengedit termin ini; bila kosong, mencatat termin baru. */
	log: FeeLog | null;
	onDone: () => Promise<void>;
}

export function DisburseDialog({
	open,
	onOpenChange,
	recipient,
	log,
	onDone,
}: DisburseDialogProps) {
	const [termin, setTermin] = useState(1);
	const [amount, setAmount] = useState("");
	const [date, setDate] = useState(todayStr());
	const [notes, setNotes] = useState("");
	const [proof, setProof] = useState<File | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open || !recipient) return;
		setProof(null);
		if (log) {
			setTermin(log.terminNumber || 1);
			setAmount(log.amount ? String(log.amount) : "");
			setDate(
				log.disbursedAt
					? new Date(log.disbursedAt).toISOString().split("T")[0]
					: todayStr(),
			);
			setNotes(log.notes || "");
			return;
		}
		const logs = recipient.disbursementLogs || [];
		const sisaFee = Math.max(0, (recipient.nominalFee || 0) - sumLogs(logs));
		const next = logs.length + 1;
		setTermin(next);
		setAmount(sisaFee > 0 ? String(sisaFee) : "");
		setDate(todayStr());
		setNotes(`Pencairan Fee Tahap ${next}`);
	}, [open, recipient, log]);

	const logs = recipient?.disbursementLogs || [];
	const target = recipient?.nominalFee || 0;
	const totalCair = sumLogs(logs);
	const sisaFee = Math.max(0, target - totalCair);

	const pickProof = (f: File | undefined) => {
		if (!f) return;
		if (f.type !== "application/pdf" && !f.name.endsWith(".pdf")) {
			toast.error("Bukti transfer wajib berformat PDF (.pdf)");
			return;
		}
		if (f.size > 5 * 1024 * 1024) {
			toast.error("Ukuran file maksimal 5MB");
			return;
		}
		setProof(f);
	};

	const submit = async () => {
		if (!recipient) return;
		const nominal = Math.max(0, Number(amount) || 0);
		if (nominal <= 0) {
			toast.error("Nominal pencairan fee harus lebih dari Rp 0");
			return;
		}

		setSubmitting(true);
		try {
			let transferProofUrl: string | undefined;
			let transferProofFileName: string | undefined;

			if (proof) {
				const formData = new FormData();
				formData.append("file", proof);
				const uploadRes = await fetch(
					`${API_URL}/finance/fee-sharing/recipients/${recipient.id}/upload-proof`,
					{
						method: "POST",
						headers: { Authorization: `Bearer ${getToken()}` },
						body: formData,
					},
				);
				const uploadJson = await uploadRes.json();
				if (!uploadRes.ok || !uploadJson.success) {
					toast.error(
						uploadJson.message || "Gagal mengunggah bukti transfer bank",
					);
					return;
				}
				transferProofUrl = uploadJson.data?.transferProofUrl;
				transferProofFileName = uploadJson.data?.transferProofFileName;
			}

			const disbursedAt = date
				? new Date(date).toISOString()
				: new Date().toISOString();
			const headers = {
				Authorization: `Bearer ${getToken()}`,
				"Content-Type": "application/json",
			};
			const res = log
				? await fetch(
						`${API_URL}/finance/fee-sharing/disbursements/${log.id}`,
						{
							method: "PUT",
							headers,
							body: JSON.stringify({
								amount: nominal,
								terminNumber: Number(termin) || 1,
								disbursedAt,
								notes,
								...(transferProofUrl
									? { transferProofUrl, transferProofFileName }
									: {}),
							}),
						},
					)
				: await fetch(
						`${API_URL}/finance/fee-sharing/recipients/${recipient.id}/disburse`,
						{
							method: "POST",
							headers,
							body: JSON.stringify({
								amount: nominal,
								terminNumber: Number(termin) || 1,
								disbursedAt,
								notes,
								transferProofUrl,
								transferProofFileName,
							}),
						},
					);

			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					json.message ||
						(log
							? "Pencairan fee berhasil diperbarui"
							: "Pencairan fee berhasil dicatat"),
				);
				onOpenChange(false);
				await onDone();
			} else {
				toast.error(json.message || "Gagal memproses pencairan fee");
			}
		} catch (error) {
			toast.error(
				(error as Error)?.message ||
					"Terjadi kesalahan saat memproses pencairan",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const summary = [
		{ label: "Total komitmen", value: formatRupiah(target) },
		{ label: "Sudah cair", value: formatRupiah(totalCair) },
		{ label: "Sisa fee", value: formatRupiah(sisaFee) },
	];

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="text-slate-900">
						{log ? "Edit Pencairan Fee" : "Cairkan Termin Fee"} (Termin {termin}
						)
					</DialogTitle>
					<DialogDescription className="sr-only">
						Catat pencairan bertahap untuk mitra atau referral beserta bukti
						transfer bank (PDF).
					</DialogDescription>
				</DialogHeader>

				{recipient && (
					<div className="space-y-4 py-2">
						<div>
							<p className="text-sm font-bold text-slate-900">
								{recipient.namaReferral}
								<span className="font-normal text-slate-500">
									{" "}
									· {recipient.kategori}
								</span>
							</p>
							{(recipient.namaBank || recipient.noRekening) && (
								<p className="text-xs text-slate-500">
									{recipient.namaBank || "Bank"} · {recipient.noRekening || "-"}
								</p>
							)}
							<dl className="mt-2 space-y-1 text-sm">
								{summary.map((s) => (
									<div key={s.label} className="flex justify-between gap-3">
										<dt className="text-slate-500">{s.label}</dt>
										<dd className="font-mono font-semibold text-slate-900">
											{s.value}
										</dd>
									</div>
								))}
							</dl>
						</div>

						<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
							<div>
								<label
									htmlFor="disburse-termin"
									className="mb-1 block text-xs text-slate-500"
								>
									Nomor Termin
								</label>
								<Input
									id="disburse-termin"
									type="number"
									min={1}
									value={termin}
									onChange={(e) =>
										setTermin(Math.max(1, Number(e.target.value) || 1))
									}
									className="h-11 text-sm font-semibold sm:h-9"
								/>
							</div>
							<div className="sm:col-span-2">
								<label
									htmlFor="disburse-amount"
									className="mb-1 block text-xs text-slate-500"
								>
									Nominal Pencairan (Rp) *
								</label>
								<Input
									id="disburse-amount"
									type="number"
									min={1}
									placeholder="0"
									value={amount}
									onKeyDown={preventFinanceIntegerKey}
									onChange={(e) =>
										setAmount(filterFinanceIntegerString(e.target.value))
									}
									className="h-11 text-sm font-semibold sm:h-9"
								/>
							</div>
						</div>

						{target > 0 && (
							<div className="flex flex-wrap gap-x-4">
								{totalCair === 0 && (
									<button
										type="button"
										onClick={() => setAmount(String(Math.round(target * 0.5)))}
										className="min-h-9 text-xs font-semibold text-[#0517B0] hover:underline"
									>
										Termin 1: 50% ({formatRupiah(Math.round(target * 0.5))})
									</button>
								)}
								{sisaFee > 0 && (
									<button
										type="button"
										onClick={() => setAmount(String(sisaFee))}
										className="min-h-9 text-xs font-semibold text-[#0517B0] hover:underline"
									>
										Lunasi sisa ({formatRupiah(sisaFee)})
									</button>
								)}
							</div>
						)}

						<div>
							<label
								htmlFor="disburse-date"
								className="mb-1 block text-xs text-slate-500"
							>
								Tanggal Transfer
							</label>
							<Input
								id="disburse-date"
								type="date"
								value={date}
								onChange={(e) => setDate(e.target.value)}
								className="h-11 text-sm sm:h-9"
							/>
						</div>

						<div>
							<span className="mb-1 block text-xs text-slate-500">
								Bukti Transfer Bank (PDF, maks. 5MB)
							</span>
							<div className="flex items-center gap-3">
								<input
									id="disburse-proof"
									type="file"
									accept=".pdf,application/pdf"
									onChange={(e) => pickProof(e.target.files?.[0])}
									className="peer sr-only"
								/>
								<label
									htmlFor="disburse-proof"
									className="inline-flex h-11 shrink-0 cursor-pointer items-center rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0517B0]/40 sm:h-9"
								>
									Pilih PDF
									<span className="sr-only">bukti transfer</span>
								</label>
								<span className="min-w-0 truncate text-sm text-slate-500">
									{proof
										? `${proof.name} (${(proof.size / 1024).toFixed(0)} KB)`
										: "Belum ada berkas"}
								</span>
							</div>
						</div>

						<div>
							<label
								htmlFor="disburse-notes"
								className="mb-1 block text-xs text-slate-500"
							>
								Catatan Transfer (opsional)
							</label>
							<Input
								id="disburse-notes"
								placeholder="Contoh: Transfer via Rekening BTN / BNI Nusadaya"
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
								className="h-11 text-sm sm:h-9"
							/>
						</div>
					</div>
				)}

				<DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={submitting}
						className="h-11 text-sm sm:h-9"
					>
						Batal
					</Button>
					<Button
						type="button"
						onClick={submit}
						disabled={submitting || !amount || Number(amount) <= 0}
						className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
					>
						{submitting && (
							<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
						)}
						{log ? "Simpan Perubahan" : "Simpan Pencairan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
