"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openDocumentReview } from "@/utils/document-review";
import { formatRupiah } from "@/utils/format";
import type { PembayaranUtamaSectionProps } from "./PembayaranUtamaSection";
import {
	BarisPembayaran,
	formatTanggal,
	RingkasanBayar,
	TombolTambah,
} from "./TerminCard";

type Props = PembayaranUtamaSectionProps & {
	setPreviewModal: (modal: {
		open: boolean;
		file?: File | null;
		fileUrl?: string | null;
		title?: string;
	}) => void;
};

const sudahBayar = (i: any) =>
	i.status === "LUNAS" || (i.nominalPaid > 0 && i.status !== "BELUM_BAYAR");
export const nominalJadwal = (i: any) =>
	Number(i.nominalScheduled ?? i.nominalPaid) || 0;

/** Isi card Termin 2: jadwal cicilan semester 1 dan pembayarannya. */
export function SemesterCicilanCard({
	studentId,
	canEdit,
	isEditingUtama,
	formData,
	semesterDitalangi,
	semesters,
	loadingSemesters,
	handleToggleTalangan,
	openInstallmentModal,
	openScheduleModal = openInstallmentModal,
	openPaymentModal = openInstallmentModal,
	handleDeleteInstallment,
	setPreviewModal,
}: Props) {
	if (loadingSemesters) {
		return (
			<p className="flex items-center gap-2 text-sm text-slate-500">
				<Loader2 aria-hidden className="size-4 animate-spin" />
				Memuat cicilan...
			</p>
		);
	}

	const sem1 = semesters.find((s) => s.semesterNumber === 1);
	const cicilan: any[] = sem1?.installments || [];
	const total = sem1?.totalBilled || 0;
	const dibayar = cicilan
		.filter(sudahBayar)
		.reduce((sum, i) => sum + (Number(i.nominalPaid) || 0), 0);
	const belumTerjadwal =
		total - cicilan.reduce((sum, i) => sum + nominalJadwal(i), 0);

	return (
		<>
			{formData?.metodePembayaran === "dana_talangan" && (
				<div className="flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
					<p>
						{semesterDitalangi
							? "Biaya semester 1 dialihkan ke dana talangan."
							: "Biaya semester 1 dibayar sendiri oleh mahasiswa."}
					</p>
					{canEdit && isEditingUtama && sem1 && (
						<Button
							type="button"
							variant="outline"
							onClick={handleToggleTalangan}
							className="h-11 border-slate-300 text-sm font-medium text-slate-800 sm:h-9"
						>
							{semesterDitalangi
								? "Kembalikan ke bayar sendiri"
								: "Alihkan ke talangan"}
						</Button>
					)}
				</div>
			)}

			{!semesterDitalangi && (
				<RingkasanBayar
					dibayar={dibayar}
					total={total}
					ket={
						belumTerjadwal > 0
							? `${formatRupiah(belumTerjadwal)} belum dijadwalkan`
							: undefined
					}
				/>
			)}

			{cicilan.length > 0 && (
				<ul className="divide-y divide-slate-100 border-y border-slate-100">
					{cicilan.map((inst, idx) => {
						const lunas = sudahBayar(inst);
						const judul = inst.installmentMonth || `Cicilan ${idx + 1}`;
						const jadwal = nominalJadwal(inst);
						const ket = [
							lunas
								? `Lunas${inst.paymentDate ? ` ${formatTanggal(inst.paymentDate)}` : ""}`
								: "Menunggu pembayaran",
							// Nominal yang dibayar bisa berbeda dari jadwalnya
							lunas && inst.nominalPaid !== jadwal
								? `jadwal ${formatRupiah(jadwal)}`
								: null,
							!lunas && inst.dueDate
								? `jatuh tempo ${formatTanggal(inst.dueDate)}`
								: null,
							inst.isTalangan ? "talangan" : null,
						]
							.filter(Boolean)
							.join(" · ");

						return (
							<BarisPembayaran
								key={inst.id}
								judul={judul}
								nominal={lunas ? inst.nominalPaid : jadwal}
								ket={ket}
								catatan={inst.notes}
								onLihatBukti={
									lunas && inst.file
										? () =>
												setPreviewModal({
													open: true,
													file: inst.file,
													fileUrl: null,
													title: `Bukti Bayar (${judul})`,
												})
										: lunas && inst.buktiBayarUrl
											? () =>
													openDocumentReview(
														studentId,
														inst.buktiBayarUrl,
														`Bukti Bayar - ${judul}.pdf`,
														inst.id,
													)
											: undefined
								}
								aksi={
									canEdit && !lunas ? (
										<Button
											type="button"
											variant="outline"
											onClick={() => openPaymentModal(sem1, inst)}
											className="h-11 border-[#0517B0]/40 px-4 text-sm font-medium text-[#0517B0] hover:bg-blue-50 sm:h-9"
										>
											Konfirmasi Bayar
										</Button>
									) : undefined
								}
								menu={
									canEdit
										? [
												...(lunas
													? [
															{
																label: "Detail bayar",
																onClick: () => openPaymentModal(sem1, inst),
															},
														]
													: []),
												{
													label: "Ubah jadwal",
													onClick: () => openScheduleModal(sem1, inst),
												},
												{
													label: "Hapus",
													bahaya: true,
													onClick: () =>
														handleDeleteInstallment(sem1.id, inst.id),
												},
											]
										: undefined
								}
							/>
						);
					})}
				</ul>
			)}

			{canEdit && sem1 && (
				<TombolTambah onClick={() => openScheduleModal(sem1)}>
					Tambah cicilan
				</TombolTambah>
			)}
		</>
	);
}
