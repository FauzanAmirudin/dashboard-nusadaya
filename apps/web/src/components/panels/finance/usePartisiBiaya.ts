"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { formatRupiah } from "@/utils/format";
import { getFinancePaymentStatus } from "@/utils/panel-logic";

interface PartisiBiayaOptions {
	studentId: number;
	finState: any;
	formData: any;
	semesters: any[];
	pmbDp: number;
	fetchApi: (endpoint: string, options?: RequestInit) => Promise<Response>;
	fetchSemesters: () => Promise<void>;
	onUpdate: () => void;
}

/** Dialog "Atur Pembagian" biaya pendidikan ke 4 termin. */
export function usePartisiBiaya({
	studentId,
	finState,
	formData,
	semesters,
	pmbDp,
	fetchApi,
	fetchSemesters,
	onUpdate,
}: PartisiBiayaOptions) {
	const queryClient = useQueryClient();
	const [partitionModalOpen, setPartitionModalOpen] = useState(false);
	const [partitionSaving, setPartitionSaving] = useState(false);
	const [partitionTotalBiaya, setPartitionTotalBiaya] = useState<number>(0);
	const [partitionRegistrasi, setPartitionRegistrasi] = useState<number>(0);
	const [partitionSemesterPerSem, setPartitionSemesterPerSem] =
		useState<number>(0);
	const [partitionSemesterTotal, setPartitionSemesterTotal] =
		useState<number>(0);
	const [partitionInterview, setPartitionInterview] = useState<number>(0);
	const [partitionKeberangkatan, setPartitionKeberangkatan] =
		useState<number>(0);

	const openPartitionModal = () => {
		const tb = finState?.totalBiayaPendidikan || 0;
		setPartitionTotalBiaya(tb);

		if (tb === 0) {
			setPartitionRegistrasi(0);
			setPartitionSemesterTotal(0);
			setPartitionSemesterPerSem(0);
			setPartitionInterview(0);
			setPartitionKeberangkatan(0);
			setPartitionModalOpen(true);
			return;
		}

		let reg = Number(formData?.registrasiNominal) || 0;
		if (reg === 0 && pmbDp > 0) {
			reg = pmbDp;
		}
		setPartitionRegistrasi(reg);

		const semTotal =
			semesters.length > 0
				? semesters.find((s: any) => s.semesterNumber === 1)?.totalBilled ||
					semesters.reduce((sum, s) => sum + (s.totalBilled || 0), 0)
				: Number(formData?.mandiriSemesterNominal) ||
					Number(formData?.t1SemesterNominalTotal) ||
					0;
		setPartitionSemesterTotal(semTotal);
		setPartitionSemesterPerSem(semTotal);

		const intv = getFinancePaymentStatus(formData).kontrakDitalangi
			? Number(formData?.t1InterviewNominal) || 0
			: Number(formData?.mandiriInterviewNominal) || 0;
		setPartitionInterview(intv);

		const keb =
			formData?.metodePembayaran === "dana_talangan"
				? Number(formData?.t2KeberangkatanNominal) || 0
				: Number(formData?.mandiriKeberangkatanNominal) || 0;
		setPartitionKeberangkatan(keb);

		setPartitionModalOpen(true);
	};

	const handleSavePartition = async () => {
		if (!partitionTotalBiaya || partitionTotalBiaya <= 0) {
			toast.error(
				"Total Biaya Pendidikan belum ditentukan oleh PMB (Rp 0). Pembagian partisi belum dapat disimpan.",
			);
			return;
		}

		const totalAllocated =
			Number(partitionRegistrasi || 0) +
			Number(partitionSemesterTotal || 0) +
			Number(partitionInterview || 0) +
			Number(partitionKeberangkatan || 0);

		if (totalAllocated > partitionTotalBiaya) {
			toast.error(
				`Total pembagian termin (${formatRupiah(totalAllocated)}) melebihi Total Biaya Pendidikan (${formatRupiah(partitionTotalBiaya)}). Kelebihan: ${formatRupiah(totalAllocated - partitionTotalBiaya)}.`,
				{ duration: 5000 },
			);
			return;
		}

		if (totalAllocated !== partitionTotalBiaya) {
			toast.error(
				`Total pembagian termin belum pas 100% (${formatRupiah(totalAllocated)} dari ${formatRupiah(partitionTotalBiaya)}). Selisih: ${formatRupiah(Math.abs(partitionTotalBiaya - totalAllocated))}.`,
				{ duration: 5000 },
			);
			return;
		}

		setPartitionSaving(true);
		try {
			const resFin = await fetchApi(`/students/${studentId}/finance`, {
				method: "PATCH",
				body: JSON.stringify({
					registrasiNominal: partitionRegistrasi,
					mandiriSemesterNominal: partitionSemesterTotal,
					mandiriInterviewNominal: partitionInterview,
					t1InterviewNominal: partitionInterview,
					mandiriKeberangkatanNominal: partitionKeberangkatan,
					t2KeberangkatanNominal: partitionKeberangkatan,
				}),
			});

			if (!resFin.ok) {
				const err = await resFin.json();
				throw new Error(err.message || "Gagal memperbarui partisi keuangan");
			}

			if (semesters.length > 0) {
				await Promise.all(
					semesters.map((s) =>
						fetchApi(
							`/students/${studentId}/finance/semesters/${s.id.toString()}`,
							{
								method: "PATCH",
								body: JSON.stringify({
									totalBilled:
										s.semesterNumber === 1 ? partitionSemesterTotal : 0,
								}),
							},
						),
					),
				);
			}

			toast.success(
				"Partisi & Pembagian Biaya Pendidikan berhasil disimpan dan disinkronkan!",
			);
			setPartitionModalOpen(false);
			fetchSemesters();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan saat menyimpan partisi");
		} finally {
			setPartitionSaving(false);
		}
	};

	return {
		openPartitionModal,
		modalProps: {
			open: partitionModalOpen,
			onOpenChange: setPartitionModalOpen,
			saving: partitionSaving,
			totalBiaya: partitionTotalBiaya,
			registrasi: partitionRegistrasi,
			setRegistrasi: setPartitionRegistrasi,
			semesterPerSem: partitionSemesterPerSem,
			setSemesterPerSem: setPartitionSemesterPerSem,
			semesterTotal: partitionSemesterTotal,
			setSemesterTotal: setPartitionSemesterTotal,
			interview: partitionInterview,
			setInterview: setPartitionInterview,
			keberangkatan: partitionKeberangkatan,
			setKeberangkatan: setPartitionKeberangkatan,
			onSave: handleSavePartition,
		},
	};
}
