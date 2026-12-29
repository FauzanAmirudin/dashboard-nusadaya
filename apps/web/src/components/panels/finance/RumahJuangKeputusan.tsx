"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/eden";

interface RumahJuangKeputusanProps {
	studentId: number;
	periode: number;
	/** Periode berjalan sudah lunas */
	lunas: boolean;
	canEdit: boolean;
	onUpdate: () => void;
}

/** Tagihan Rumah Juang per periode 3 bulan; di akhir periode lanjut atau berhenti. */
export function RumahJuangKeputusan({
	studentId,
	periode,
	lunas,
	canEdit,
	onUpdate,
}: RumahJuangKeputusanProps) {
	const [busy, setBusy] = useState<"lanjut" | "berhenti" | null>(null);

	const putuskan = async (keputusan: "lanjut" | "berhenti") => {
		setBusy(keputusan);
		try {
			const res: any = await api.students[studentId.toString()][
				"rumah-juang"
			].keputusan.post({ keputusan });
			if (res.error) {
				toast.error(res.error?.value?.message || "Gagal menyimpan keputusan");
				return;
			}
			toast.success(res.data?.message || "Keputusan disimpan");
			onUpdate();
		} catch {
			toast.error("Terjadi kesalahan jaringan saat menyimpan keputusan");
		} finally {
			setBusy(null);
		}
	};

	return (
		<div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
			<p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
				Periode ke-{periode} (per 3 bulan)
			</p>
			{canEdit && lunas ? (
				<div className="flex flex-col gap-2 sm:flex-row">
					<Button
						type="button"
						onClick={() => putuskan("lanjut")}
						disabled={busy !== null}
						className="h-11 flex-1 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800"
					>
						{busy === "lanjut" ? "Menyimpan..." : "Lanjut periode berikutnya"}
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => putuskan("berhenti")}
						disabled={busy !== null}
						className="h-11 flex-1 border-rose-200 text-sm font-semibold text-rose-700"
					>
						{busy === "berhenti" ? "Menyimpan..." : "Berhenti"}
					</Button>
				</div>
			) : (
				<p className="text-xs text-slate-500">
					Keputusan lanjut atau berhenti bisa diambil setelah periode ini lunas.
				</p>
			)}
		</div>
	);
}
