"use client";

import { Loader2 } from "lucide-react";
import type React from "react";
import { useId } from "react";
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
import {
	filterFinanceInteger,
	preventFinanceIntegerKey,
} from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";

interface PartitionModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	saving: boolean;
	totalBiaya: number;
	pmbDp?: number;
	registrasi: number;
	setRegistrasi: (val: number) => void;
	semesterPerSem: number;
	setSemesterPerSem: (val: number) => void;
	semesterTotal: number;
	setSemesterTotal: (val: number) => void;
	interview: number;
	setInterview: (val: number) => void;
	keberangkatan: number;
	setKeberangkatan: (val: number) => void;
	onSave: () => void;
	preventMinus: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

const linkClass =
	"min-h-11 rounded px-0.5 text-left text-sm font-medium text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 disabled:opacity-50 sm:min-h-0 sm:text-xs";

export function PartitionModal({
	open,
	onOpenChange,
	saving,
	totalBiaya,
	pmbDp = 0,
	registrasi,
	setRegistrasi,
	setSemesterPerSem,
	semesterTotal,
	setSemesterTotal,
	interview,
	setInterview,
	keberangkatan,
	setKeberangkatan,
	onSave,
}: PartitionModalProps) {
	const id = useId();
	const setSemester = (nominal: number) => {
		setSemesterTotal(nominal);
		setSemesterPerSem(nominal);
	};
	const terbagi =
		Number(registrasi || 0) +
		Number(semesterTotal || 0) +
		Number(interview || 0) +
		Number(keberangkatan || 0);
	const sisa = Number(totalBiaya || 0) - terbagi;
	const adaTotal = totalBiaya > 0;
	const pas = adaTotal && sisa === 0;

	const bagiOtomatis = () => {
		const reg = Math.round((totalBiaya * 0.1) / 100000) * 100000;
		const sem = Math.round((totalBiaya * 0.5) / 600000) * 600000;
		const intv = Math.round((totalBiaya * 0.15) / 100000) * 100000;
		setRegistrasi(reg);
		setSemester(sem);
		setInterview(intv);
		setKeberangkatan(Math.max(0, totalBiaya - (reg + sem + intv)));
	};

	const termin: {
		key: string;
		label: string;
		ket?: string;
		nilai: number;
		ubah: (nominal: number) => void;
		placeholder: string;
		/** Termin yang boleh menampung sisa pembagian. */
		bisaIsiSisa?: boolean;
	}[] = [
		{
			key: "registrasi",
			label: "Registrasi Awal",
			nilai: registrasi,
			ubah: setRegistrasi,
			placeholder: "Nominal registrasi",
		},
		{
			key: "semester",
			label: "Cicilan Biaya Pendidikan Semester 1",
			nilai: semesterTotal,
			ubah: setSemester,
			placeholder: "Pagu semester 1",
			bisaIsiSisa: true,
		},
		{
			key: "kontrak",
			label: "Kontrak Magang / Suhan",
			nilai: interview,
			ubah: setInterview,
			placeholder: "Nominal kontrak / suhan",
		},
		{
			key: "penempatan",
			label: "Penempatan Magang / Keberangkatan",
			ket: "termasuk visa dan tiket",
			nilai: keberangkatan,
			ubah: setKeberangkatan,
			placeholder: "Nominal penempatan / keberangkatan",
			bisaIsiSisa: true,
		},
	];

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
				<DialogHeader className="shrink-0 gap-1 px-4 pb-4 pt-5 pr-12 sm:px-6 sm:pr-12">
					<DialogTitle className="text-lg font-bold tracking-tight text-slate-900">
						Atur Pembagian Biaya
					</DialogTitle>
					<DialogDescription className="text-sm text-slate-500">
						{adaTotal ? (
							<>
								Total{" "}
								<span className="font-semibold text-slate-900">
									{formatRupiah(totalBiaya)}
								</span>{" "}
								· ditetapkan PMB
							</>
						) : (
							"Total biaya belum ditentukan. PMB mengisinya di Panel PMB > Skema Keuangan."
						)}
					</DialogDescription>
				</DialogHeader>

				<div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
					<div className="divide-y divide-slate-100">
						{termin.map((x) => (
							<div
								key={x.key}
								className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[1fr_13rem]"
							>
								<div className="min-w-0">
									<label
										htmlFor={`${id}-${x.key}`}
										className="block text-sm font-semibold text-slate-900"
									>
										{x.label}
									</label>
									<p className="mt-0.5 text-xs text-slate-500">
										{adaTotal ? Math.round((x.nilai / totalBiaya) * 100) : 0}%
										{x.ket && ` · ${x.ket}`}
									</p>
								</div>
								<div className="min-w-0">
									<div className="relative">
										<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
											Rp
										</span>
										<Input
											id={`${id}-${x.key}`}
											type="number"
											inputMode="numeric"
											min={0}
											max={999999999}
											maxLength={9}
											disabled={!adaTotal}
											onKeyDown={preventFinanceIntegerKey}
											value={x.nilai || ""}
											onChange={(e) =>
												x.ubah(filterFinanceInteger(e.target.value))
											}
											placeholder={adaTotal ? x.placeholder : "Menunggu PMB"}
											className="h-11 rounded-lg border-slate-300 bg-white pl-10 text-base font-semibold disabled:bg-slate-100 disabled:text-slate-400 sm:h-10 sm:text-sm"
										/>
									</div>
									<div className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-500">
										<span>{formatRupiah(x.nilai)}</span>
										{x.bisaIsiSisa && adaTotal && sisa !== 0 && (
											<button
												type="button"
												aria-label={`${sisa > 0 ? "Isi sisanya ke" : "Sesuaikan"} ${x.label}`}
												className={linkClass}
												onClick={() => x.ubah(Math.max(0, x.nilai + sisa))}
											>
												{sisa > 0 ? "Isi sisanya" : "Sesuaikan"}
											</button>
										)}
									</div>
									{x.key === "registrasi" &&
										adaTotal &&
										pmbDp > 0 &&
										registrasi !== pmbDp && (
											<button
												type="button"
												className={linkClass}
												onClick={() => setRegistrasi(pmbDp)}
											>
												Samakan dengan DP PMB ({formatRupiah(pmbDp)})
											</button>
										)}
								</div>
							</div>
						))}
					</div>

					{/* Di bawah daftar: fokus awal harus ke isian, bukan tombol yang menimpa semua */}
					<div className="border-t border-slate-100 pt-3">
						<button
							type="button"
							className={linkClass}
							disabled={!adaTotal}
							onClick={bagiOtomatis}
						>
							Bagi otomatis 10:50:15:25
						</button>
					</div>
				</div>

				<DialogFooter className="m-0 shrink-0 flex-col gap-3 rounded-none border-t border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<p
						role="status"
						className={`text-sm font-medium ${
							pas
								? "text-emerald-700"
								: sisa < 0
									? "text-rose-700"
									: "text-amber-700"
						}`}
					>
						{!adaTotal
							? "Menunggu total biaya dari PMB"
							: pas
								? "Sudah pas"
								: sisa > 0
									? `Sisa ${formatRupiah(sisa)} belum dibagi`
									: `Kelebihan ${formatRupiah(-sisa)}, kurangi salah satu termin`}
					</p>
					<div className="flex shrink-0 gap-2">
						<Button
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={saving}
							className="h-11 px-4 text-sm sm:h-10"
						>
							Batal
						</Button>
						<Button
							onClick={onSave}
							disabled={saving || !pas}
							className="h-11 flex-1 bg-[#0517B0] px-5 text-sm font-semibold text-white hover:bg-blue-800 sm:h-10 sm:flex-none"
						>
							{saving && <Loader2 className="h-4 w-4 animate-spin" />}
							Simpan Pembagian
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
