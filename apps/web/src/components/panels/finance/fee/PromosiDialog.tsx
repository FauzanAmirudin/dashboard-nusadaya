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

const PRESETS = [500000, 1000000, 1500000, 2000000, 2500000, 3000000];

interface PromosiDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	studentId: number;
	total: number;
	allocated: number;
	onSaved: (nominal: number) => void;
}

export function PromosiDialog({
	open,
	onOpenChange,
	studentId,
	total,
	allocated,
	onSaved,
}: PromosiDialogProps) {
	const [input, setInput] = useState("");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (open) setInput(total === 0 ? "" : String(total));
	}, [open, total]);

	const sisa = (Number(input) || 0) - allocated;

	const save = async () => {
		const nominal = Math.max(0, Number(input) || 0);
		setSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/finance/fee-sharing/${studentId}/total-promosi`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ totalBiayaPromosi: nominal }),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Total Biaya Promosi & Iklan berhasil disimpan");
				onSaved(nominal);
				onOpenChange(false);
			} else {
				toast.error(json.message || "Gagal menyimpan total biaya promosi");
			}
		} catch {
			toast.error(
				"Terjadi kesalahan sistem saat menyimpan total biaya promosi",
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle className="text-slate-900">
						Atur Biaya Promosi & Iklan
					</DialogTitle>
					<DialogDescription className="sr-only">
						Tentukan pagu anggaran promosi dan fee sharing untuk mahasiswa ini.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4 py-2">
					<div>
						<label
							htmlFor="promosi-total"
							className="mb-1.5 block text-sm font-semibold text-slate-700"
						>
							Nominal Total Biaya Promosi (Rp)
						</label>
						<div className="relative">
							<span className="absolute left-3 top-3 text-xs font-bold text-slate-400 sm:top-2.5">
								Rp
							</span>
							<Input
								id="promosi-total"
								type="number"
								min={0}
								max={999999999}
								maxLength={9}
								placeholder="0"
								value={input}
								onKeyDown={preventFinanceIntegerKey}
								onChange={(e) =>
									setInput(filterFinanceIntegerString(e.target.value))
								}
								className="h-11 pl-9 text-sm font-semibold sm:h-9"
							/>
						</div>
					</div>

					<div>
						<span className="mb-1.5 block text-xs text-slate-500">
							Pilihan cepat
						</span>
						<div className="flex flex-wrap gap-2">
							{PRESETS.map((n) => (
								<button
									key={n}
									type="button"
									onClick={() => setInput(String(n))}
									className="min-h-9 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
								>
									{formatRupiah(n)}
								</button>
							))}
						</div>
					</div>

					<dl className="space-y-1 text-sm">
						<div className="flex justify-between gap-3">
							<dt className="text-slate-500">Total terbagi saat ini</dt>
							<dd className="font-mono font-semibold text-slate-900">
								{formatRupiah(allocated)}
							</dd>
						</div>
						<div className="flex justify-between gap-3">
							<dt className="text-slate-500">Estimasi sisa alokasi</dt>
							<dd
								className={`font-mono font-semibold ${sisa >= 0 ? "text-emerald-700" : "text-rose-600"}`}
							>
								{formatRupiah(sisa)}
							</dd>
						</div>
					</dl>
				</div>

				<DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={saving}
						className="h-11 text-sm sm:h-9"
					>
						Batal
					</Button>
					<Button
						type="button"
						onClick={save}
						disabled={saving}
						className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
					>
						{saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
						Simpan Anggaran
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
