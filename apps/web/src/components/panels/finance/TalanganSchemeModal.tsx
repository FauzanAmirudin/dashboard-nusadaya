"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { API_URL, getToken } from "@/lib/eden";
import { formatRupiah } from "@/utils/format";
import {
	Baris,
	DialogIsian,
	IsianNominal,
	inputClass,
	linkClass,
} from "./DialogIsian";

type Tipe = "1_tahap" | "2_tahap";

interface TalanganSchemeModalProps {
	studentId: number;
	currentScheme: {
		talanganTipe?: string;
		talanganTotalPengajuan?: number;
		talanganLembaga?: string;
		t1Nominal: number;
		t2Nominal: number;
		totalBiayaPendidikan?: number;
		/** Biaya semester 1 yang dialihkan ke talangan (0 bila dibayar sendiri). */
		semester: number;
		/** Biaya termin 3 dan 4 menurut "Atur Pembagian Biaya". */
		kontrak: number;
		keberangkatan: number;
	};
	onClose: () => void;
	onSuccess: () => void;
}

const TIPE: { value: Tipe; label: string; ket: string }[] = [
	{ value: "1_tahap", label: "1 Tahap", ket: "Keberangkatan" },
	{ value: "2_tahap", label: "2 Tahap", ket: "Kontrak dan keberangkatan" },
];

const teks = (nominal: number) => (nominal > 0 ? String(nominal) : "");

/** Atur skema dana talangan. Pasang hanya saat dibuka: isian awal dibaca sekali. */
export function TalanganSchemeModal({
	studentId,
	currentScheme: s,
	onClose,
	onSuccess,
}: TalanganSchemeModalProps) {
	const totalAwal =
		Number(s.talanganTotalPengajuan) || s.t1Nominal + s.t2Nominal;
	const tipeAwal: Tipe = s.talanganTipe === "1_tahap" ? "1_tahap" : "2_tahap";
	const [tipe, setTipe] = useState<Tipe>(tipeAwal);
	const [totalPengajuan, setTotalPengajuan] = useState(teks(totalAwal));
	const [tahap1Nominal, setTahap1Nominal] = useState(
		tipeAwal === "1_tahap" ? "" : teks(s.t1Nominal),
	);
	const [tahap2Nominal, setTahap2Nominal] = useState(
		teks(tipeAwal === "1_tahap" ? totalAwal : s.t2Nominal),
	);
	const [lembaga, setLembaga] = useState(s.talanganLembaga || "");
	const [isSaving, setIsSaving] = useState(false);

	const duaTahap = tipe === "2_tahap";
	const total = Number(totalPengajuan) || 0;
	const t1 = Number(tahap1Nominal) || 0;
	const t2 = Number(tahap2Nominal) || 0;
	const selisih = total - (t1 + t2);
	const batas = Number(s.totalBiayaPendidikan) || 0;
	const persen = (n: number) =>
		`${total > 0 ? Math.round((n / total) * 100) : 0}%`;

	// Registrasi awal selalu dibayar sendiri, jadi tidak ikut diajukan
	const ditalangi = s.semester + (duaTahap ? s.kontrak : 0) + s.keberangkatan;

	const masalah =
		batas > 0 && total > batas
			? `Melebihi total biaya ${formatRupiah(total - batas)}`
			: duaTahap && total > 0 && selisih > 0
				? `Kurang ${formatRupiah(selisih)}`
				: duaTahap && selisih < 0
					? `Lebih ${formatRupiah(-selisih)}`
					: duaTahap && total > 0 && t1 < s.semester
						? `Tahap 1 minimal ${formatRupiah(s.semester)}, karena memuat biaya semester 1`
						: null;

	const ubahTotal = (value: string) => {
		setTotalPengajuan(value);
		if (!duaTahap) setTahap2Nominal(teks(Number(value) || 0));
	};
	const pilihTipe = (baru: Tipe) => {
		setTipe(baru);
		if (baru === "1_tahap") {
			setTahap1Nominal("");
			setTahap2Nominal(teks(total));
		} else if (t1 === 0 && total > 0) {
			bagiRata();
		}
	};
	const bagiRata = () => {
		const half = Math.floor(total / 2);
		setTahap1Nominal(String(half));
		setTahap2Nominal(String(total - half));
	};
	const isiDariTermin = () => {
		setTotalPengajuan(teks(ditalangi));
		setTahap1Nominal(duaTahap ? teks(s.semester + s.kontrak) : "");
		setTahap2Nominal(teks(duaTahap ? s.keberangkatan : ditalangi));
	};

	const handleSave = async () => {
		if (masalah) {
			toast.error(masalah);
			return;
		}
		setIsSaving(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/finance`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					talanganTipe: tipe,
					talanganTotalPengajuan: total,
					talanganLembaga: lembaga.trim() || null,
					// Tahap 1 bisa memuat biaya semester 1 yang dialihkan
					t1InterviewNominal: duaTahap ? Math.max(0, t1 - s.semester) : 0,
					t2KeberangkatanNominal: duaTahap ? t2 : total,
				}),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || "Gagal menyimpan skema dana talangan");
			}
			toast.success("Skema dana talangan tersimpan");
			onClose();
			onSuccess();
		} catch (e) {
			toast.error(
				(e as Error).message || "Terjadi kesalahan saat menyimpan skema",
			);
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<DialogIsian
			open
			onClose={onClose}
			judul="Atur Dana Talangan"
			ket="Pilih jumlah tahap, lembaga, dan nominal dana talangan"
			ketTersembunyi
			saving={isSaving}
			masalah={masalah}
			status={total > 0 ? "Sudah pas" : undefined}
			labelSimpan="Simpan Skema"
			onSave={handleSave}
		>
			<fieldset>
				<legend className="sr-only">Jumlah tahap</legend>
				<div className="grid gap-2 pt-1 sm:grid-cols-2">
					{TIPE.map((opt) => (
						<label
							key={opt.value}
							className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 hover:border-slate-300 has-checked:border-[#0517B0] has-focus-visible:ring-2 has-focus-visible:ring-[#0517B0]/40"
						>
							<span>
								<span className="block text-sm font-semibold text-slate-900">
									{opt.label}
								</span>
								<span className="block text-xs text-slate-500">{opt.ket}</span>
							</span>
							<input
								type="radio"
								name="talangan-tipe"
								value={opt.value}
								checked={tipe === opt.value}
								onChange={() => pilihTipe(opt.value)}
								className="size-4 shrink-0 cursor-pointer accent-[#0517B0]"
							/>
						</label>
					))}
				</div>
			</fieldset>

			<div className="mt-2 divide-y divide-slate-100">
				<Baris id="talangan-lembaga" label="Lembaga / mitra">
					<Input
						id="talangan-lembaga"
						type="text"
						value={lembaga}
						onChange={(e) => setLembaga(e.target.value)}
						placeholder="Contoh: Bank BTN"
						className={inputClass}
					/>
				</Baris>

				<Baris
					id="talangan-total"
					label="Total pengajuan"
					ket={
						duaTahap
							? undefined
							: "Kontrak / Suhan dibayar sendiri oleh mahasiswa."
					}
				>
					<IsianNominal
						digit={10}
						id="talangan-total"
						value={totalPengajuan}
						onChange={ubahTotal}
					/>
					{ditalangi > 0 && ditalangi !== total && (
						<button type="button" className={linkClass} onClick={isiDariTermin}>
							Isi dari termin: {formatRupiah(ditalangi)}
						</button>
					)}
				</Baris>

				{duaTahap && (
					<>
						<Baris
							id="talangan-t1"
							label="Tahap 1 · Kontrak / Suhan"
							ket={`${persen(t1)}${s.semester > 0 ? " · termasuk semester 1" : ""}`}
						>
							<IsianNominal
								digit={10}
								id="talangan-t1"
								value={tahap1Nominal}
								onChange={setTahap1Nominal}
							/>
						</Baris>
						<Baris
							id="talangan-t2"
							label="Tahap 2 · Visa & Keberangkatan"
							ket={persen(t2)}
						>
							<IsianNominal
								digit={10}
								id="talangan-t2"
								value={tahap2Nominal}
								onChange={setTahap2Nominal}
							>
								{total > 0 && selisih !== 0 && (
									<button
										type="button"
										className={linkClass}
										onClick={() =>
											setTahap2Nominal(teks(Math.max(0, total - t1)))
										}
									>
										{selisih > 0 ? "Isi sisanya" : "Sesuaikan"}
									</button>
								)}
							</IsianNominal>
						</Baris>
						<div className="pt-3">
							<button
								type="button"
								className={linkClass}
								disabled={total <= 0}
								onClick={bagiRata}
							>
								Bagi 50 : 50
							</button>
						</div>
					</>
				)}
			</div>
		</DialogIsian>
	);
}
