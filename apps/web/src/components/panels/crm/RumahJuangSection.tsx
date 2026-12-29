"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/eden";

interface RumahJuangSectionProps {
	studentId: number;
	/** Status mahasiswa; waiting list (belum lunas DP) = terkunci */
	studentStatus?: string | null;
	canEdit: boolean;
}

const TAHAP = [
	{ value: "didata", label: "Didata" },
	{ value: "dicari", label: "Mencari tempat" },
	{ value: "dimasukkan", label: "Dimasukkan (loading)" },
	{ value: "dipantau", label: "Dipantau (monitoring)" },
] as const;

/**
 * Pilihan ikut Rumah Juang ditentukan mahasiswa di form PMB (hanya dibaca di
 * sini). CRM mengatur penempatan: tahap, tempat, dan catatan pantau.
 */
export function RumahJuangSection({
	studentId,
	studentStatus,
	canEdit,
}: RumahJuangSectionProps) {
	const [peserta, setPeserta] = useState(false);
	const [tahap, setTahap] = useState("didata");
	const [tempat, setTempat] = useState("");
	const [catatan, setCatatan] = useState("");
	const [isSaving, setIsSaving] = useState(false);

	const isLocked = studentStatus === "menunggu_pembayaran";
	const editable = canEdit && !isLocked && peserta;

	const load = useCallback(async () => {
		try {
			const res: any = await api.students[studentId.toString()].pmb.get();
			const d = res?.data?.data;
			setPeserta(Boolean(d?.rumahJuang));
			setTahap(d?.rumahJuangTahap || "didata");
			setTempat(d?.rumahJuangTempat || "");
			setCatatan(d?.rumahJuangCatatan || "");
		} catch {
			// biarkan nilai bawaan
		}
	}, [studentId]);

	useEffect(() => {
		load();
	}, [load]);

	const handleSave = async () => {
		if (!editable) return;
		setIsSaving(true);
		try {
			const res: any = await api.students[studentId.toString()][
				"rumah-juang"
			].penempatan.patch({
				tahap: tahap as (typeof TAHAP)[number]["value"],
				tempat: tempat.trim(),
				catatan: catatan.trim(),
			});
			if (res.error) {
				toast.error(
					res.error?.value?.message || "Gagal menyimpan penempatan Rumah Juang",
				);
				return;
			}
			toast.success("Penempatan Rumah Juang disimpan");
		} catch {
			toast.error("Terjadi kesalahan jaringan saat menyimpan penempatan");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
			<div className="flex items-start justify-between gap-3">
				<h3 className="text-base font-bold text-slate-900">Rumah Juang</h3>
				<span
					className={`shrink-0 text-sm ${peserta ? "font-semibold text-emerald-700" : "text-slate-500"}`}
				>
					{peserta ? "Ikut (pilihan di form PMB)" : "Tidak ikut"}
				</span>
			</div>
			{!peserta ? (
				<p className="text-sm text-slate-600">
					Mahasiswa tidak memilih Rumah Juang di form PMB.
				</p>
			) : isLocked ? (
				<p className="text-sm text-slate-600">
					Penempatan tersedia setelah pembayaran awal (DP) diverifikasi Finance.
				</p>
			) : (
				<div className="space-y-3">
					<div className="space-y-1">
						<Label className="text-xs text-slate-500">Tahap penempatan</Label>
						<Select
							value={tahap}
							onValueChange={(v) => setTahap(v || "didata")}
							disabled={!editable}
						>
							<SelectTrigger className="h-11 text-sm bg-white border-slate-200">
								<SelectValue>
									{TAHAP.find((x) => x.value === tahap)?.label}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{TAHAP.map((x) => (
									<SelectItem key={x.value} value={x.value}>
										{x.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-1">
						<Label className="text-xs text-slate-500">Tempat</Label>
						<Input
							value={tempat}
							onChange={(e) => setTempat(e.target.value)}
							maxLength={255}
							disabled={!editable}
							placeholder="Nama/lokasi Rumah Juang (internal CRM)"
							className="h-11 bg-white text-base sm:text-sm"
						/>
					</div>
					<div className="space-y-1">
						<Label className="text-xs text-slate-500">Catatan pantau</Label>
						<Textarea
							value={catatan}
							onChange={(e) => setCatatan(e.target.value)}
							maxLength={2000}
							disabled={!editable}
							rows={3}
							className="bg-white text-base sm:text-sm"
						/>
					</div>
					{editable && (
						<Button
							onClick={handleSave}
							disabled={isSaving}
							className="h-11 w-full bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold sm:w-auto"
						>
							{isSaving ? "Menyimpan..." : "Simpan"}
						</Button>
					)}
				</div>
			)}
		</section>
	);
}
