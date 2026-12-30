"use client";

import type React from "react";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/utils/format";
import {
	Baris,
	DialogIsian,
	IsianNominal,
	inputClass,
	linkClass,
} from "./DialogIsian";

const BULAN = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember",
];

interface ScheduleForm {
	nominalScheduled: string;
	dueDate: string;
	notes: string;
	installmentMonth: string;
	periodNotes?: string;
}

interface InstallmentModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	activeSemester: any;
	activeInstallment: any;
	scheduleForm: ScheduleForm;
	setScheduleForm: React.Dispatch<React.SetStateAction<ScheduleForm>>;
	saving: boolean;
	onSave: () => void;
	/** Biaya semester 1. 0 bila belum ditentukan. */
	totalBilled: number;
	/** Biaya yang belum dijadwalkan, di luar cicilan yang sedang diubah. */
	remainingUnscheduled: number;
}

/** Enam bulan mulai bulan berjalan; sisanya lewat "Bulan lain" atau diketik. */
function PilihanBulan({
	value,
	onChange,
}: {
	value: string;
	onChange: (value: string) => void;
}) {
	const mulai = new Date().getMonth();
	const urut = [...BULAN.slice(mulai), ...BULAN.slice(0, mulai)];
	const dipilih = (m: string) => value === m || value === `Cicilan Bulan ${m}`;
	const [semua, setSemua] = useState(urut.slice(6).some(dipilih));

	return (
		<>
			<div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
				{urut.slice(0, semua ? 12 : 6).map((m) => (
					<button
						key={m}
						type="button"
						aria-pressed={dipilih(m)}
						onClick={() => onChange(`Cicilan Bulan ${m}`)}
						className={`h-11 rounded-lg border px-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:h-9 ${
							dipilih(m)
								? "border-[#0517B0] font-semibold text-[#0517B0]"
								: "border-slate-200 text-slate-700 hover:border-slate-300"
						}`}
					>
						{m}
					</button>
				))}
			</div>
			<button
				type="button"
				aria-expanded={semua}
				onClick={() => setSemua(!semua)}
				className={`${linkClass} sm:my-2`}
			>
				{semua ? "Lebih sedikit" : "Bulan lain"}
			</button>
		</>
	);
}

export function InstallmentModal({
	open,
	onOpenChange,
	activeSemester,
	activeInstallment,
	scheduleForm,
	setScheduleForm,
	saving,
	onSave,
	totalBilled,
	remainingUnscheduled,
}: InstallmentModalProps) {
	const id = useId();
	const ubah = (isi: Partial<ScheduleForm>) =>
		setScheduleForm((prev) => ({ ...prev, ...isi }));
	const lebih = Number(scheduleForm.nominalScheduled) - remainingUnscheduled;
	const ketSisa =
		remainingUnscheduled === 0
			? "Semua biaya sudah dijadwalkan"
			: `${activeInstallment ? "Maksimal" : "Belum dijadwalkan"} ${formatRupiah(remainingUnscheduled)}`;

	return (
		<DialogIsian
			open={open}
			onClose={() => onOpenChange(false)}
			judul={`${activeInstallment ? "Ubah" : "Tambah"} Cicilan Semester ${activeSemester?.semesterNumber || 1}`}
			ket="Isi bulan, jatuh tempo, dan nominal cicilan"
			ketTersembunyi
			saving={saving}
			masalah={
				totalBilled > 0 && lebih > 0
					? `Lebih ${formatRupiah(lebih)} dari sisa`
					: null
			}
			labelSimpan="Simpan Jadwal"
			onSave={onSave}
		>
			<div className="divide-y divide-slate-100">
				<Baris id={`${id}-bulan`} label="Bulan cicilan" penuh>
					<PilihanBulan
						value={scheduleForm.installmentMonth}
						onChange={(installmentMonth) => ubah({ installmentMonth })}
					/>
					<Input
						id={`${id}-bulan`}
						type="text"
						list="schedule-months-list"
						value={scheduleForm.installmentMonth}
						onChange={(e) => ubah({ installmentMonth: e.target.value })}
						placeholder="Atau ketik sendiri, contoh: Cicilan Bulan Agustus"
						className={inputClass}
					/>
					<datalist id="schedule-months-list">
						{BULAN.map((m) => (
							<option key={m} value={`Cicilan Bulan ${m}`} />
						))}
					</datalist>
				</Baris>

				<Baris id={`${id}-tempo`} label="Jatuh tempo">
					<Input
						id={`${id}-tempo`}
						type="date"
						value={scheduleForm.dueDate}
						onChange={(e) => ubah({ dueDate: e.target.value })}
						className={inputClass}
					/>
				</Baris>

				<Baris
					id={`${id}-nominal`}
					label="Nominal"
					ket={totalBilled > 0 ? ketSisa : undefined}
				>
					<IsianNominal
						id={`${id}-nominal`}
						value={scheduleForm.nominalScheduled}
						onChange={(nominalScheduled) => ubah({ nominalScheduled })}
					>
						{remainingUnscheduled > 0 && lebih !== 0 && (
							<button
								type="button"
								className={linkClass}
								onClick={() =>
									ubah({ nominalScheduled: String(remainingUnscheduled) })
								}
							>
								{lebih > 0 ? "Sesuaikan" : "Isi sisanya"}
							</button>
						)}
					</IsianNominal>
				</Baris>

				<Baris id={`${id}-catatan`} label="Catatan (opsional)" penuh>
					<Textarea
						id={`${id}-catatan`}
						value={scheduleForm.notes}
						onChange={(e) => ubah({ notes: e.target.value })}
						placeholder="Contoh: Cicilan ke-1 sebelum perkuliahan dimulai"
						rows={2}
						className="border-slate-300 bg-white text-base sm:text-sm"
					/>
				</Baris>
			</div>
		</DialogIsian>
	);
}
