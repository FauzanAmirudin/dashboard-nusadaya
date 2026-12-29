"use client";

import { Banknote, Loader2 } from "lucide-react";
import React, { useEffect, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { filterNumeric, preventNonNumericKey } from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";

interface TalanganSchemeModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	studentId: number;
	currentScheme: {
		talanganTipe?: string;
		talanganTotalPengajuan?: number;
		talanganLembaga?: string;
		talanganNotes?: string;
		t1Nominal?: number;
		t2Nominal?: number;
		totalBiayaPendidikan?: number;
	};
	onSuccess: () => void;
}

export function TalanganSchemeModal({
	open,
	onOpenChange,
	studentId,
	currentScheme,
	onSuccess,
}: TalanganSchemeModalProps) {
	const [tipe, setTipe] = useState<"1_tahap" | "2_tahap">("2_tahap");
	const [totalPengajuan, setTotalPengajuan] = useState<string>("");
	const [tahap1Nominal, setTahap1Nominal] = useState<string>("");
	const [tahap2Nominal, setTahap2Nominal] = useState<string>("");
	const [lembaga, setLembaga] = useState<string>("");
	const [notes, setNotes] = useState<string>("");
	const [isSaving, setIsSaving] = useState(false);

	// Sinkronisasi data saat modal dibuka
	useEffect(() => {
		if (open) {
			const initialTipe =
				currentScheme?.talanganTipe === "1_tahap" ? "1_tahap" : "2_tahap";
			setTipe(initialTipe);

			const currentTotal =
				Number(currentScheme?.talanganTotalPengajuan) ||
				Number(currentScheme?.t1Nominal || 0) +
					Number(currentScheme?.t2Nominal || 0);

			setTotalPengajuan(currentTotal > 0 ? currentTotal.toString() : "");
			setLembaga(currentScheme?.talanganLembaga || "");
			setNotes(currentScheme?.talanganNotes || "");

			if (initialTipe === "1_tahap") {
				setTahap1Nominal("");
				setTahap2Nominal(currentTotal > 0 ? currentTotal.toString() : "");
			} else {
				const t1 = Number(currentScheme?.t1Nominal) || 0;
				const t2 = Number(currentScheme?.t2Nominal) || 0;
				setTahap1Nominal(t1 > 0 ? t1.toString() : "");
				setTahap2Nominal(t2 > 0 ? t2.toString() : "");
			}
		}
	}, [open, currentScheme]);

	// Alokasi otomatis saat beralih skema
	const handleSelectTipe = (nextTipe: "1_tahap" | "2_tahap") => {
		setTipe(nextTipe);
		const total = Number(totalPengajuan) || 0;
		if (nextTipe === "1_tahap") {
			setTahap1Nominal("");
			setTahap2Nominal(total > 0 ? total.toString() : "");
		} else {
			if ((!tahap1Nominal || Number(tahap1Nominal) === 0) && total > 0) {
				const half = Math.floor(total / 2);
				setTahap1Nominal(half.toString());
				setTahap2Nominal((total - half).toString());
			}
		}
	};

	const numTotal = Number(totalPengajuan) || 0;
	const numT1 = Number(tahap1Nominal) || 0;
	const numT2 = Number(tahap2Nominal) || 0;
	const sumTahap = numT1 + numT2;
	const selisih = numTotal - sumTahap;
	const isExceedingTotal = Boolean(
		currentScheme?.totalBiayaPendidikan &&
			currentScheme.totalBiayaPendidikan > 0 &&
			numTotal > currentScheme.totalBiayaPendidikan,
	);

	const handleTotalChange = (val: string) => {
		const filtered = filterNumeric(val, 10);
		setTotalPengajuan(filtered);
		const newTotal = Number(filtered) || 0;
		if (tipe === "1_tahap") {
			setTahap1Nominal("");
			setTahap2Nominal(newTotal > 0 ? newTotal.toString() : "");
		}
	};

	const handleBagiRata = () => {
		if (numTotal <= 0) return;
		const half = Math.floor(numTotal / 2);
		setTahap1Nominal(half.toString());
		setTahap2Nominal((numTotal - half).toString());
	};

	const handleIsiSisaKeT2 = () => {
		const sisa = Math.max(0, numTotal - numT1);
		setTahap2Nominal(sisa > 0 ? sisa.toString() : "");
	};

	const handleSave = async () => {
		if (isExceedingTotal && currentScheme?.totalBiayaPendidikan) {
			toast.error(
				`Total pengajuan dana talangan (${formatRupiah(numTotal)}) tidak boleh melebihi Total Biaya Pendidikan (${formatRupiah(currentScheme.totalBiayaPendidikan)}). Kelebihan: ${formatRupiah(numTotal - currentScheme.totalBiayaPendidikan)}.`,
				{ duration: 5000 },
			);
			return;
		}

		if (tipe === "2_tahap" && numTotal > 0 && selisih !== 0) {
			toast.error(
				`Pembagian per tahap belum sesuai total pengajuan. Selisih: ${formatRupiah(Math.abs(selisih))}. Pastikan Tahap 1 + Tahap 2 = Total Pengajuan.`,
			);
			return;
		}

		setIsSaving(true);
		try {
			const token = getToken();
			const payload: Record<string, any> = {
				talanganTipe: tipe,
				talanganTotalPengajuan: numTotal,
				talanganLembaga: lembaga.trim() || null,
				talanganNotes: notes.trim() || null,
			};

			if (tipe === "1_tahap") {
				payload.t1SemesterNominalTotal = 0;
				payload.t1InterviewNominal = 0;
				payload.t2KeberangkatanNominal = numTotal;
			} else {
				payload.t1InterviewNominal = numT1;
				payload.t2KeberangkatanNominal = numT2;
			}

			const res = await fetch(`${API_URL}/students/${studentId}/finance`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(payload),
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || "Gagal menyimpan skema dana talangan");
			}

			toast.success("Skema dan pembagian dana talangan berhasil disimpan!");
			onOpenChange(false);
			onSuccess();
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan saat menyimpan skema");
		} finally {
			setIsSaving(false);
		}
	};

	const tipeOptions = [
		{ value: "1_tahap", label: "1 Tahap (Keberangkatan)" },
		{ value: "2_tahap", label: "2 Tahap (Bertahap)" },
	] as const;
	const moneyInput =
		"h-11 pl-10 font-mono text-sm font-semibold tabular-nums sm:h-10";
	const pctOf = (n: number) =>
		numTotal > 0 ? `${Math.round((n / numTotal) * 100)}%` : "0%";

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="w-[95vw] max-h-[92vh] overflow-y-auto p-4 sm:max-w-2xl sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-bold text-slate-900 sm:text-xl">
						Atur Skema & Pembagian Dana Talangan
					</DialogTitle>
					<DialogDescription className="sr-only">
						Atur skema termin dan pembagian dana talangan
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-6 py-2">
					{/* 1. Pilihan Skema Termin (1 Tahap vs 2 Tahap) */}
					<fieldset className="space-y-2">
						<legend className="mb-2 text-sm font-semibold text-slate-900">
							Pilihan Termin Akad Dana Talangan{" "}
							<span className="text-rose-500">*</span>
						</legend>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							{tipeOptions.map((opt) => (
								<label
									key={opt.value}
									className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-300 has-checked:border-[#0517B0] has-checked:bg-[#0517B0]/5 has-focus-visible:ring-2 has-focus-visible:ring-[#0517B0]/40"
								>
									{opt.label}
									<input
										type="radio"
										name="talangan-tipe"
										value={opt.value}
										checked={tipe === opt.value}
										onChange={() => handleSelectTipe(opt.value)}
										className="size-4 shrink-0 cursor-pointer accent-[#0517B0]"
									/>
								</label>
							))}
						</div>
					</fieldset>

					{/* 2. Total Pengajuan Dana Talangan */}
					<div className="space-y-1.5">
						<Label
							htmlFor="talangan-total"
							className="text-sm font-semibold text-slate-900"
						>
							Total Pengajuan Dana Talangan (Rp){" "}
							<span className="text-rose-500">*</span>
						</Label>
						<div className="relative">
							<span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
								Rp
							</span>
							<Input
								id="talangan-total"
								type="text"
								inputMode="numeric"
								maxLength={10}
								onKeyDown={preventNonNumericKey}
								value={totalPengajuan}
								onChange={(e) => handleTotalChange(e.target.value)}
								placeholder="0"
								className={moneyInput}
							/>
						</div>
						<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
							{numTotal > 0 ? (
								<span className="text-slate-500">
									Terbilang:{" "}
									<strong className="font-mono text-slate-900">
										{formatRupiah(numTotal)}
									</strong>
								</span>
							) : (
								<span className="text-slate-500">
									Masukkan total nominal pengajuan
								</span>
							)}
							{currentScheme?.totalBiayaPendidikan &&
							currentScheme.totalBiayaPendidikan > 0 ? (
								<button
									type="button"
									onClick={() =>
										handleTotalChange(
											currentScheme.totalBiayaPendidikan!.toString(),
										)
									}
									className="min-h-11 cursor-pointer rounded-md font-semibold text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:min-h-0"
								>
									Set dari Total Biaya (
									{formatRupiah(currentScheme.totalBiayaPendidikan)})
								</button>
							) : null}
						</div>
						{isExceedingTotal && (
							<p
								role="alert"
								className="rounded-lg bg-rose-50 px-3.5 py-3 text-sm text-rose-900"
							>
								<strong className="block font-semibold">
									Peringatan: Pengajuan Melebihi Total Biaya!
								</strong>
								Total pengajuan ({formatRupiah(numTotal)}) melebihi Total Biaya
								Pendidikan dari PMB (
								{formatRupiah(currentScheme?.totalBiayaPendidikan || 0)})
								sebesar{" "}
								<strong>
									{formatRupiah(
										numTotal - (currentScheme?.totalBiayaPendidikan || 0),
									)}
								</strong>
								.
							</p>
						)}
					</div>

					{/* Lembaga & Catatan */}
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label
								htmlFor="talangan-lembaga"
								className="text-sm font-medium text-slate-700"
							>
								Lembaga Pembiayaan / Mitra
							</Label>
							<Input
								id="talangan-lembaga"
								type="text"
								value={lembaga}
								onChange={(e) => setLembaga(e.target.value)}
								placeholder="Contoh: Bank BTN / Hong Ta"
								className="h-11 text-sm sm:h-10"
							/>
						</div>
						<div className="space-y-1.5">
							<Label
								htmlFor="talangan-notes"
								className="text-sm font-medium text-slate-700"
							>
								Nomor / Catatan Akad
							</Label>
							<Input
								id="talangan-notes"
								type="text"
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
								placeholder="Contoh: No. Akad TLG-2026-081"
								className="h-11 text-sm sm:h-10"
							/>
						</div>
					</div>

					{/* 3. Pembagian Nominal Per Termin */}
					{tipe === "2_tahap" ? (
						<section className="space-y-4 border-t border-slate-100 pt-6">
							<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
								<h3 className="text-sm font-semibold text-slate-900">
									Pembagian 2 Tahap
								</h3>
								<div className="flex gap-2">
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={handleBagiRata}
										disabled={numTotal <= 0}
										className="h-11 flex-1 text-xs font-semibold sm:h-8 sm:flex-none"
									>
										Bagi 50 : 50
									</Button>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={handleIsiSisaKeT2}
										disabled={numTotal <= 0}
										className="h-11 flex-1 text-xs font-semibold sm:h-8 sm:flex-none"
									>
										Sisa ke Tahap 2
									</Button>
								</div>
							</div>

							<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
								{/* Tahap 1 Input */}
								<div className="space-y-1.5">
									<div className="flex items-center justify-between gap-2">
										<Label
											htmlFor="talangan-t1"
											className="text-sm font-medium text-slate-700"
										>
											Tahap 1 (SPP & Kontrak/Suhan)
										</Label>
										<span className="font-mono text-xs text-slate-500">
											{pctOf(numT1)}
										</span>
									</div>
									<div className="relative">
										<span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
											Rp
										</span>
										<Input
											id="talangan-t1"
											type="text"
											inputMode="numeric"
											maxLength={10}
											onKeyDown={preventNonNumericKey}
											value={tahap1Nominal}
											onChange={(e) =>
												setTahap1Nominal(filterNumeric(e.target.value, 10))
											}
											placeholder="0"
											className={moneyInput}
										/>
									</div>
								</div>

								{/* Tahap 2 Input */}
								<div className="space-y-1.5">
									<div className="flex items-center justify-between gap-2">
										<Label
											htmlFor="talangan-t2"
											className="text-sm font-medium text-slate-700"
										>
											Tahap 2 (Visa & Keberangkatan)
										</Label>
										<span className="font-mono text-xs text-slate-500">
											{pctOf(numT2)}
										</span>
									</div>
									<div className="relative">
										<span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
											Rp
										</span>
										<Input
											id="talangan-t2"
											type="text"
											inputMode="numeric"
											maxLength={10}
											onKeyDown={preventNonNumericKey}
											value={tahap2Nominal}
											onChange={(e) =>
												setTahap2Nominal(filterNumeric(e.target.value, 10))
											}
											placeholder="0"
											className={moneyInput}
										/>
									</div>
								</div>
							</div>

							{/* Calculation validation */}
							<p
								aria-live="polite"
								className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-slate-700"
							>
								<span>
									Total Alokasi Tahap 1 + Tahap 2:{" "}
									<strong className="font-mono text-slate-900">
										{formatRupiah(sumTahap)}
									</strong>
								</span>
								{selisih === 0 ? (
									<span className="font-semibold text-emerald-700">
										Alokasi Pas (100%)
									</span>
								) : selisih > 0 ? (
									<span className="font-semibold text-amber-700">
										Kurang: {formatRupiah(selisih)}
									</span>
								) : (
									<span className="font-semibold text-rose-700">
										Lebih: {formatRupiah(Math.abs(selisih))}
									</span>
								)}
							</p>
						</section>
					) : (
						<section className="space-y-2 border-t border-slate-100 pt-6 text-sm">
							<h3 className="font-semibold text-slate-900">
								Skema 1 Tahap (Pencairan di Keberangkatan)
							</h3>
							<dl className="space-y-1">
								<div className="flex justify-between gap-3">
									<dt className="text-slate-500">Tahap 1 (Interview & SPP)</dt>
									<dd className="font-mono text-slate-400">Rp 0</dd>
								</div>
								<div className="flex justify-between gap-3">
									<dt className="text-slate-700">Tahap 2 (Keberangkatan)</dt>
									<dd className="font-mono font-semibold text-slate-900">
										{formatRupiah(numTotal)}
									</dd>
								</div>
							</dl>
						</section>
					)}
				</div>

				<DialogFooter className="sticky bottom-0 -mx-4 -mb-4 bg-white px-4 py-3 sm:-mx-6 sm:-mb-6 sm:px-6">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSaving}
						className="h-11 cursor-pointer px-4 text-sm font-semibold sm:h-9"
					>
						Batal
					</Button>
					<Button
						type="button"
						onClick={handleSave}
						disabled={
							isSaving ||
							isExceedingTotal ||
							(tipe === "2_tahap" && numTotal > 0 && selisih !== 0)
						}
						className="h-11 cursor-pointer rounded-lg bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"
					>
						{isSaving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
						{isExceedingTotal
							? "Pengajuan Melebihi Total Biaya"
							: tipe === "2_tahap" && numTotal > 0 && selisih !== 0
								? "Pembagian Belum Sesuai"
								: "Simpan Skema Talangan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
