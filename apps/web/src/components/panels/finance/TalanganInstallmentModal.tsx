"use client";

import type React from "react";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDocumentReview } from "@/utils/document-review";
import {
	Baris,
	DialogIsian,
	IsianBukti,
	IsianNominal,
	inputClass,
} from "./DialogIsian";

interface TalanganForm {
	nominalPaid: string;
	paymentDate: string;
	notes: string;
	file: File | null;
	buktiBayarUrl: string;
}

interface TalanganInstallmentModalProps {
	studentId: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	activeStage: "tahap_1" | "tahap_2";
	activeInstallment: any;
	form: TalanganForm;
	setForm: React.Dispatch<React.SetStateAction<TalanganForm>>;
	saving: boolean;
	onSave: () => void;
}

export function TalanganInstallmentModal({
	studentId,
	open,
	onOpenChange,
	activeStage,
	activeInstallment,
	form,
	setForm,
	saving,
	onSave,
}: TalanganInstallmentModalProps) {
	const id = useId();
	const ubah = (isi: Partial<TalanganForm>) =>
		setForm((prev) => ({ ...prev, ...isi }));
	// Sama dengan judul card terminnya
	const termin =
		activeStage === "tahap_1"
			? "Termin 3 · Kontrak Magang / Suhan"
			: "Termin 4 · Penempatan Magang / Keberangkatan";

	return (
		<DialogIsian
			open={open}
			onClose={() => onOpenChange(false)}
			judul={`${activeInstallment ? "Ubah" : "Tambah"} Pembayaran Talangan`}
			ket={termin}
			saving={saving}
			labelSimpan="Simpan Pembayaran"
			onSave={onSave}
		>
			<div className="divide-y divide-slate-100">
				<Baris id={`${id}-nominal`} label="Nominal dibayar">
					<IsianNominal
						id={`${id}-nominal`}
						value={form.nominalPaid}
						onChange={(nominalPaid) => ubah({ nominalPaid })}
					/>
				</Baris>

				<Baris id={`${id}-tanggal`} label="Tanggal bayar">
					<Input
						id={`${id}-tanggal`}
						type="date"
						value={form.paymentDate}
						onChange={(e) => ubah({ paymentDate: e.target.value })}
						className={inputClass}
					/>
				</Baris>

				<IsianBukti
					id={`${id}-bukti`}
					file={form.file}
					adaBukti={Boolean(form.buktiBayarUrl)}
					onFile={(file) => ubah({ file })}
					onLihatBukti={() =>
						openDocumentReview(
							studentId,
							form.buktiBayarUrl,
							`Bukti Bayar Talangan — ${termin}.pdf`,
							activeInstallment?.id || "talangan",
						)
					}
				/>

				<Baris id={`${id}-catatan`} label="Catatan (opsional)" penuh>
					<Textarea
						id={`${id}-catatan`}
						value={form.notes}
						onChange={(e) => ubah({ notes: e.target.value })}
						placeholder="Contoh: Potong gaji bulan pertama"
						rows={2}
						className="border-slate-300 bg-white text-base sm:text-sm"
					/>
				</Baris>
			</div>
		</DialogIsian>
	);
}
