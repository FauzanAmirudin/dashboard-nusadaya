"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatRupiah } from "@/utils/format";
import { TalanganSchemeModal } from "./TalanganSchemeModal";

interface SkemaTalanganProps {
	studentId: number;
	formData: any;
	canEdit: boolean;
	t1SemesterNominal: number;
	totalTahap1Nominal: number;
	totalTahap2Nominal: number;
	onUpdate: () => void;
}

/** Ringkasan akad dana talangan dan tombol untuk mengaturnya. */
export function SkemaTalangan({
	studentId,
	formData,
	canEdit,
	t1SemesterNominal,
	totalTahap1Nominal,
	totalTahap2Nominal,
	onUpdate,
}: SkemaTalanganProps) {
	const [open, setOpen] = useState(false);
	const pengajuan =
		Number(formData?.talanganTotalPengajuan) ||
		totalTahap1Nominal + totalTahap2Nominal;
	return (
		<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<p className="min-w-0 break-words text-sm text-slate-600">
				{[formData?.talanganLembaga, `Pengajuan ${formatRupiah(pengajuan)}`]
					.filter(Boolean)
					.join(" · ")}
			</p>
			{canEdit && (
				<Button
					type="button"
					variant="outline"
					onClick={() => setOpen(true)}
					className="h-11 shrink-0 border-slate-300 text-sm font-medium text-slate-800 sm:h-9"
				>
					Atur Skema & Plafon
				</Button>
			)}
			{open && (
				<TalanganSchemeModal
					studentId={studentId}
					currentScheme={{
						talanganTipe: formData?.talanganTipe,
						talanganTotalPengajuan: formData?.talanganTotalPengajuan,
						talanganLembaga: formData?.talanganLembaga,
						t1Nominal: totalTahap1Nominal,
						t2Nominal: totalTahap2Nominal,
						totalBiayaPendidikan: formData?.totalBiayaPendidikan,
						semester: t1SemesterNominal,
						kontrak:
							Number(formData?.mandiriInterviewNominal) ||
							Number(formData?.t1InterviewNominal) ||
							0,
						keberangkatan:
							Number(formData?.mandiriKeberangkatanNominal) ||
							Number(formData?.t2KeberangkatanNominal) ||
							0,
					}}
					onClose={() => setOpen(false)}
					onSuccess={onUpdate}
				/>
			)}
		</div>
	);
}
