"use client";

import type React from "react";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDocumentReview } from "@/utils/document-review";
import { formatRupiah } from "@/utils/format";
import {
	Baris,
	DialogIsian,
	IsianBukti,
	IsianNominal,
	inputClass,
	linkClass,
} from "./DialogIsian";
import { formatTanggal } from "./TerminCard";

interface PaymentForm {
	paymentDate: string;
	nominalPaid: string;
	notes: string;
	file: File | null;
	buktiBayarUrl: string;
	status: string;
}

interface PaymentConfirmationModalProps {
	studentId: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	activeInstallment: any;
	paymentForm: PaymentForm;
	setPaymentForm: React.Dispatch<React.SetStateAction<PaymentForm>>;
	saving: boolean;
	onSave: () => void;
	onCancelPayment: () => void;
}

export function PaymentConfirmationModal({
	studentId,
	open,
	onOpenChange,
	activeInstallment,
	paymentForm,
	setPaymentForm,
	saving,
	onSave,
	onCancelPayment,
}: PaymentConfirmationModalProps) {
	const id = useId();
	const ubah = (isi: Partial<PaymentForm>) =>
		setPaymentForm((prev) => ({ ...prev, ...isi }));

	const nama = activeInstallment?.installmentMonth || "Cicilan";
	const jadwal =
		activeInstallment?.nominalScheduled || activeInstallment?.nominalPaid || 0;
	const sudahLunas =
		activeInstallment?.status === "LUNAS" ||
		(activeInstallment?.nominalPaid > 0 &&
			activeInstallment?.status !== "BELUM_BAYAR");

	return (
		<DialogIsian
			open={open}
			onClose={() => onOpenChange(false)}
			judul={sudahLunas ? "Detail Pembayaran" : "Konfirmasi Pembayaran"}
			ket={[
				nama,
				formatRupiah(jadwal),
				activeInstallment?.dueDate
					? `jatuh tempo ${formatTanggal(activeInstallment.dueDate)}`
					: null,
			]
				.filter(Boolean)
				.join(" · ")}
			saving={saving}
			aksiLain={
				sudahLunas && (
					<button
						type="button"
						onClick={onCancelPayment}
						disabled={saving}
						className="min-h-11 rounded text-sm font-medium text-rose-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/40 disabled:opacity-50"
					>
						Batalkan lunas
					</button>
				)
			}
			labelSimpan="Simpan Pembayaran"
			onSave={onSave}
		>
			<div className="divide-y divide-slate-100">
				<Baris id={`${id}-nominal`} label="Nominal dibayar">
					<IsianNominal
						id={`${id}-nominal`}
						value={paymentForm.nominalPaid}
						onChange={(nominalPaid) => ubah({ nominalPaid })}
					>
						{jadwal > 0 && Number(paymentForm.nominalPaid) !== jadwal && (
							<button
								type="button"
								className={linkClass}
								onClick={() => ubah({ nominalPaid: String(jadwal) })}
							>
								Sesuai jadwal
							</button>
						)}
					</IsianNominal>
				</Baris>

				<Baris id={`${id}-tanggal`} label="Tanggal bayar">
					<Input
						id={`${id}-tanggal`}
						type="date"
						value={paymentForm.paymentDate}
						onChange={(e) => ubah({ paymentDate: e.target.value })}
						className={inputClass}
					/>
				</Baris>

				<IsianBukti
					id={`${id}-bukti`}
					file={paymentForm.file}
					adaBukti={Boolean(paymentForm.buktiBayarUrl)}
					onFile={(file) => ubah({ file })}
					onLihatBukti={() =>
						openDocumentReview(
							studentId,
							paymentForm.buktiBayarUrl,
							`Bukti Bayar — ${nama}.pdf`,
							activeInstallment?.id || "installment",
						)
					}
				/>

				<Baris id={`${id}-catatan`} label="Catatan (opsional)" penuh>
					<Textarea
						id={`${id}-catatan`}
						value={paymentForm.notes}
						onChange={(e) => ubah({ notes: e.target.value })}
						placeholder="Contoh: Transfer Bank Mandiri, referensi 123456"
						rows={2}
						className="border-slate-300 bg-white text-base sm:text-sm"
					/>
				</Baris>
			</div>
		</DialogIsian>
	);
}
