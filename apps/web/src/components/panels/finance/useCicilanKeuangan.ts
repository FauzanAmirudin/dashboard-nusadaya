"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { formatRupiah } from "@/utils/format";

interface CicilanKeuanganOptions {
	studentId: number;
	canEdit: boolean;
	fetchApi: (endpoint: string, options?: RequestInit) => Promise<Response>;
	fetchSemesters: () => Promise<void>;
	fetchTalanganInstallments: () => Promise<void>;
	onUpdate: () => void;
}

/** Jadwal cicilan semester, konfirmasi bayar, dan cicilan dana talangan. */
export function useCicilanKeuangan({
	studentId,
	canEdit,
	fetchApi,
	fetchSemesters,
	fetchTalanganInstallments,
	onUpdate,
}: CicilanKeuanganOptions) {
	const queryClient = useQueryClient();
	// Add / Edit Schedule Modal
	const [installmentModalOpen, setInstallmentModalOpen] = useState(false);
	const [activeSemester, setActiveSemester] = useState<any>(null);
	const [activeInstallment, setActiveInstallment] = useState<any>(null);
	const [installmentLoading, setInstallmentLoading] = useState(false);
	const [scheduleForm, setScheduleForm] = useState<{
		nominalScheduled: string;
		dueDate: string;
		notes: string;
		installmentMonth: string;
		periodNotes?: string;
	}>({
		nominalScheduled: "",
		dueDate: new Date().toISOString().split("T")[0],
		notes: "",
		installmentMonth: "",
		periodNotes: "",
	});

	// Payment Confirmation Modal
	const [paymentConfirmModalOpen, setPaymentConfirmModalOpen] = useState(false);
	const [paymentActiveInstallment, setPaymentActiveInstallment] =
		useState<any>(null);
	const [paymentActiveSemester, setPaymentActiveSemester] = useState<any>(null);
	const [paymentForm, setPaymentForm] = useState<{
		paymentDate: string;
		nominalPaid: string;
		notes: string;
		file: File | null;
		buktiBayarUrl: string;
		status: string;
	}>({
		paymentDate: new Date().toISOString().split("T")[0],
		nominalPaid: "",
		notes: "",
		file: null,
		buktiBayarUrl: "",
		status: "LUNAS",
	});

	const [talanganModalOpen, setTalanganModalOpen] = useState(false);
	const [activeTalanganStage, setActiveTalanganStage] = useState<
		"tahap_1" | "tahap_2"
	>("tahap_1");
	const [activeTalanganInstallment, setActiveTalanganInstallment] =
		useState<any>(null);
	const [talanganInstallmentForm, setTalanganInstallmentForm] = useState<{
		nominalPaid: string;
		paymentDate: string;
		notes: string;
		file: File | null;
		buktiBayarUrl: string;
	}>({
		nominalPaid: "",
		paymentDate: new Date().toISOString().split("T")[0],
		notes: "",
		file: null,
		buktiBayarUrl: "",
	});

	const [installmentToDelete, setInstallmentToDelete] = useState<{
		semesterId: number;
		installmentId: number;
	} | null>(null);
	const [talanganToDelete, setTalanganToDelete] = useState<number | null>(null);
	const [isDeletingInstallment, setIsDeletingInstallment] = useState(false);

	const openScheduleModal = (semester: any, installment?: any) => {
		if (!canEdit) {
			toast.error("Anda tidak memiliki akses untuk mengubah data keuangan.");
			return;
		}
		setActiveSemester(semester);
		setActiveInstallment(installment || null);
		if (installment) {
			setScheduleForm({
				nominalScheduled: (installment.nominalScheduled !== undefined &&
				installment.nominalScheduled !== null
					? installment.nominalScheduled
					: installment.nominalPaid || ""
				).toString(),
				dueDate: installment.dueDate
					? installment.dueDate.split("T")[0]
					: installment.paymentDate
						? installment.paymentDate.split("T")[0]
						: new Date().toISOString().split("T")[0],
				notes: installment.notes || "",
				installmentMonth: installment.installmentMonth || "",
				periodNotes: installment.periodNotes || "",
			});
		} else {
			setScheduleForm({
				nominalScheduled: "",
				dueDate: new Date().toISOString().split("T")[0],
				notes: "",
				installmentMonth: "",
				periodNotes: "",
			});
		}
		setInstallmentModalOpen(true);
	};

	const saveScheduleModal = async () => {
		const nominal = Number(scheduleForm.nominalScheduled);
		if (!nominal || nominal <= 0) {
			toast.error("Nominal tagihan cicilan harus lebih dari 0");
			return;
		}
		if (!scheduleForm.installmentMonth?.trim()) {
			toast.error("Pilih atau isi bulan / periode cicilan");
			return;
		}
		if (!scheduleForm.dueDate) {
			toast.error("Isi tanggal jatuh tempo");
			return;
		}
		if (!activeSemester?.id) {
			toast.error("Data semester tidak ditemukan");
			return;
		}

		// Validasi kapasitas sisa pagu semester jika pagu sudah ditentukan (> 0)
		const semTotalBilled = Number(activeSemester?.totalBilled) || 0;
		if (semTotalBilled > 0) {
			const existingOtherScheduled = (activeSemester?.installments || [])
				.filter(
					(inst: any) => !activeInstallment || inst.id !== activeInstallment.id,
				)
				.reduce(
					(sum: number, inst: any) =>
						sum + (Number(inst.nominalScheduled) || 0),
					0,
				);
			const maxCapacity = Math.max(0, semTotalBilled - existingOtherScheduled);
			if (nominal > maxCapacity) {
				toast.error(
					`Nominal tagihan cicilan (${formatRupiah(nominal)}) melebihi sisa pagu biaya pendidikan semester 1 yang tersedia (${formatRupiah(maxCapacity)} dari total pagu ${formatRupiah(semTotalBilled)}).`,
					{ duration: 5000 },
				);
				return;
			}
		}

		const semId = activeSemester.id;
		setInstallmentLoading(true);

		try {
			if (activeInstallment && activeInstallment.id > 0) {
				const res = await fetchApi(
					`/students/${studentId}/finance/semesters/${semId.toString()}/installments/${activeInstallment.id.toString()}`,
					{
						method: "PATCH",
						body: JSON.stringify({
							nominalScheduled: nominal,
							dueDate: scheduleForm.dueDate,
							notes: scheduleForm.notes || null,
							installmentMonth: scheduleForm.installmentMonth,
							periodNotes: scheduleForm.periodNotes || null,
						}),
					},
				);
				if (!res.ok) {
					const err = await res.json();
					throw new Error(err.message || "Gagal memperbarui jadwal cicilan");
				}
				toast.success("Jadwal cicilan berhasil diperbarui!");
			} else {
				const res = await fetchApi(
					`/students/${studentId}/finance/semesters/${semId.toString()}/installments`,
					{
						method: "POST",
						body: JSON.stringify({
							nominalScheduled: nominal,
							dueDate: scheduleForm.dueDate,
							status: "BELUM_BAYAR",
							nominalPaid: 0,
							paymentDate: null,
							notes: scheduleForm.notes || null,
							isTalangan: false,
							installmentMonth: scheduleForm.installmentMonth,
							periodNotes: scheduleForm.periodNotes || null,
							buktiBayarUrl: null,
						}),
					},
				);
				if (!res.ok) {
					const err = await res.json();
					throw new Error(err.message || "Gagal menyimpan jadwal cicilan baru");
				}
				toast.success("Jadwal cicilan baru berhasil disimpan!");
			}

			setInstallmentModalOpen(false);
			await fetchSemesters();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan saat menyimpan jadwal");
		} finally {
			setInstallmentLoading(false);
		}
	};

	const openPaymentModal = (semester: any, installment: any) => {
		if (!canEdit) {
			toast.error("Anda tidak memiliki akses untuk mengubah data keuangan.");
			return;
		}
		setPaymentActiveSemester(semester);
		setPaymentActiveInstallment(installment);
		const schedNominal =
			installment.nominalScheduled !== undefined &&
			installment.nominalScheduled !== null
				? installment.nominalScheduled
				: installment.nominalPaid || 0;
		const paidNominal =
			installment.nominalPaid > 0 ? installment.nominalPaid : schedNominal;

		setPaymentForm({
			paymentDate: installment.paymentDate
				? installment.paymentDate.split("T")[0]
				: new Date().toISOString().split("T")[0],
			nominalPaid: paidNominal ? paidNominal.toString() : "",
			notes: installment.notes || "",
			file: installment.file || null,
			buktiBayarUrl: installment.buktiBayarUrl || "",
			status:
				installment.status ||
				(installment.nominalPaid > 0 ? "LUNAS" : "BELUM_BAYAR"),
		});
		setPaymentConfirmModalOpen(true);
	};

	const savePaymentModal = async () => {
		const nominal = Number(paymentForm.nominalPaid);
		if (!nominal || nominal <= 0) {
			toast.error("Nominal pembayaran harus lebih dari 0");
			return;
		}
		if (!paymentActiveInstallment || !paymentActiveSemester) return;

		const semId = paymentActiveSemester.id;
		setInstallmentLoading(true);

		try {
			let buktiBayarUrl = paymentForm.buktiBayarUrl || "";

			// Upload berkas bukti bayar jika ada file baru yang dipilih
			if (paymentForm.file) {
				const fd = new FormData();
				fd.append("file", paymentForm.file);
				fd.append("studentId", studentId.toString());
				fd.append("category", "finance");
				fd.append("panel", "finance");
				fd.append("documentKey", "semester_1_installment");

				const upRes = await fetchApi("/files/upload", {
					method: "POST",
					body: fd,
				});

				if (!upRes.ok) {
					const upErr = await upRes.json().catch(() => ({}));
					throw new Error(
						upErr.message || "Gagal mengunggah berkas bukti bayar",
					);
				}
				const upData = await upRes.json();
				if (upData?.data?.id) {
					buktiBayarUrl = `/files/${upData.data.id}/download`;
				}
			}

			const res = await fetchApi(
				`/students/${studentId}/finance/semesters/${semId.toString()}/installments/${paymentActiveInstallment.id.toString()}`,
				{
					method: "PATCH",
					body: JSON.stringify({
						nominalPaid: nominal,
						paymentDate:
							paymentForm.paymentDate || new Date().toISOString().split("T")[0],
						notes: paymentForm.notes || null,
						buktiBayarUrl: buktiBayarUrl || null,
						status: "LUNAS",
					}),
				},
			);

			if (!res.ok) {
				const err = await res.json();
				throw new Error(err.message || "Gagal menyimpan realisasi pembayaran");
			}

			toast.success("Pembayaran cicilan berhasil dicatat & disimpan!");
			setPaymentConfirmModalOpen(false);
			await fetchSemesters();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan saat menyimpan pembayaran");
		} finally {
			setInstallmentLoading(false);
		}
	};

	const cancelPaymentModal = async () => {
		if (!paymentActiveInstallment || !paymentActiveSemester) return;
		const semId = paymentActiveSemester.id;
		setInstallmentLoading(true);

		try {
			const res = await fetchApi(
				`/students/${studentId}/finance/semesters/${semId.toString()}/installments/${paymentActiveInstallment.id.toString()}`,
				{
					method: "PATCH",
					body: JSON.stringify({
						nominalPaid: 0,
						paymentDate: null,
						status: "BELUM_BAYAR",
						buktiBayarUrl: null,
					}),
				},
			);

			if (!res.ok) {
				const err = await res.json();
				throw new Error(err.message || "Gagal membatalkan status lunas");
			}

			toast.success(
				"Status pembayaran cicilan dibatalkan (kembali ke Belum Bayar)",
			);
			setPaymentConfirmModalOpen(false);
			await fetchSemesters();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Terjadi kesalahan sistem");
		} finally {
			setInstallmentLoading(false);
		}
	};

	const handleDeleteInstallment = (
		semesterId: number,
		installmentId: number,
	) => {
		if (!canEdit) return;
		setInstallmentToDelete({ semesterId, installmentId });
	};

	const confirmDeleteInstallment = async () => {
		if (!installmentToDelete || !canEdit) return;
		setIsDeletingInstallment(true);
		const { semesterId, installmentId } = installmentToDelete;
		try {
			if (installmentId > 0) {
				const res = await fetchApi(
					`/students/${studentId}/finance/semesters/${semesterId.toString()}/installments/${installmentId.toString()}`,
					{ method: "DELETE" },
				);
				if (!res.ok) {
					const err = await res.json();
					throw new Error(err.message || "Gagal menghapus jadwal cicilan");
				}
				toast.success("Jadwal cicilan berhasil dihapus!");
			}
			await fetchSemesters();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Gagal menghapus jadwal cicilan");
		} finally {
			setIsDeletingInstallment(false);
			setInstallmentToDelete(null);
		}
	};

	// Talangan Installment Modal Handlers
	const openTalanganModal = (
		stage: "tahap_1" | "tahap_2",
		installment?: any,
	) => {
		if (!canEdit) {
			toast.error(
				"Anda tidak memiliki akses untuk mencatat pembayaran talangan.",
			);
			return;
		}
		setActiveTalanganStage(stage);
		setActiveTalanganInstallment(installment || null);
		if (installment) {
			setTalanganInstallmentForm({
				nominalPaid: installment.nominalPaid.toString(),
				paymentDate: installment.paymentDate
					? installment.paymentDate.split("T")[0]
					: new Date().toISOString().split("T")[0],
				notes: installment.notes || "",
				file: installment.file || null,
				buktiBayarUrl: installment.buktiBayarUrl || "",
			});
		} else {
			setTalanganInstallmentForm({
				nominalPaid: "",
				paymentDate: new Date().toISOString().split("T")[0],
				notes: "",
				file: null,
				buktiBayarUrl: "",
			});
		}
		setTalanganModalOpen(true);
	};

	const saveTalanganModal = async () => {
		const nominal = Number(talanganInstallmentForm.nominalPaid);
		if (!nominal || nominal <= 0) {
			toast.error("Nominal pembayaran harus lebih dari 0");
			return;
		}

		setInstallmentLoading(true);
		try {
			let buktiBayarUrl = talanganInstallmentForm.buktiBayarUrl || "";

			if (talanganInstallmentForm.file) {
				const fd = new FormData();
				fd.append("file", talanganInstallmentForm.file);
				fd.append("studentId", studentId.toString());
				fd.append("category", "finance");
				fd.append("panel", "finance");
				fd.append("documentKey", `talangan_${activeTalanganStage}_inst`);

				const upRes = await fetchApi("/files/upload", {
					method: "POST",
					body: fd,
				});

				if (!upRes.ok) {
					const upErr = await upRes.json().catch(() => ({}));
					throw new Error(
						upErr.message || "Gagal mengunggah berkas bukti bayar",
					);
				}
				const upData = await upRes.json();
				if (upData?.data?.id) {
					buktiBayarUrl = `/files/${upData.data.id}/download`;
				}
			}

			if (activeTalanganInstallment && activeTalanganInstallment.id > 0) {
				const res = await fetchApi(
					`/students/${studentId}/finance/talangan-installments/${activeTalanganInstallment.id}`,
					{
						method: "PATCH",
						body: JSON.stringify({
							nominalPaid: nominal,
							paymentDate:
								talanganInstallmentForm.paymentDate ||
								new Date().toISOString().split("T")[0],
							notes: talanganInstallmentForm.notes || null,
							buktiBayarUrl: buktiBayarUrl || null,
						}),
					},
				);
				if (!res.ok) {
					const err = await res.json().catch(() => ({}));
					throw new Error(
						err.message || "Gagal memperbarui pembayaran talangan",
					);
				}
				toast.success("Pembayaran talangan berhasil diperbarui!");
			} else {
				const res = await fetchApi(
					`/students/${studentId}/finance/talangan-installments`,
					{
						method: "POST",
						body: JSON.stringify({
							stage: activeTalanganStage,
							nominalPaid: nominal,
							paymentDate:
								talanganInstallmentForm.paymentDate ||
								new Date().toISOString().split("T")[0],
							notes: talanganInstallmentForm.notes || null,
							buktiBayarUrl: buktiBayarUrl || null,
						}),
					},
				);
				if (!res.ok) {
					const err = await res.json().catch(() => ({}));
					throw new Error(err.message || "Gagal mencatat pembayaran talangan");
				}
				toast.success("Pembayaran talangan berhasil dicatat!");
			}

			setTalanganModalOpen(false);
			await fetchTalanganInstallments();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(
				e.message || "Terjadi kesalahan saat menyimpan pembayaran talangan",
			);
		} finally {
			setInstallmentLoading(false);
		}
	};

	const handleDeleteTalanganInstallment = (id: number) => {
		if (!canEdit) return;
		setTalanganToDelete(id);
	};

	const confirmDeleteTalanganInstallment = async () => {
		if (!talanganToDelete || !canEdit) return;
		setIsDeletingInstallment(true);
		const id = talanganToDelete;
		try {
			const res = await fetchApi(
				`/students/${studentId}/finance/talangan-installments/${id}`,
				{ method: "DELETE" },
			);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.message || "Gagal menghapus pembayaran talangan");
			}
			toast.success("Pembayaran talangan berhasil dihapus!");
			await fetchTalanganInstallments();
			onUpdate();
			queryClient.invalidateQueries({ queryKey: ["finance-projections"] });
			queryClient.invalidateQueries({ queryKey: ["students-list"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
		} catch (e: any) {
			toast.error(e.message || "Gagal menghapus pembayaran talangan");
		} finally {
			setIsDeletingInstallment(false);
			setTalanganToDelete(null);
		}
	};

	return {
		installmentModalOpen,
		setInstallmentModalOpen,
		activeSemester,
		activeInstallment,
		installmentLoading,
		scheduleForm,
		setScheduleForm,
		paymentConfirmModalOpen,
		setPaymentConfirmModalOpen,
		paymentActiveInstallment,
		paymentActiveSemester,
		paymentForm,
		setPaymentForm,
		talanganModalOpen,
		setTalanganModalOpen,
		activeTalanganStage,
		activeTalanganInstallment,
		talanganInstallmentForm,
		setTalanganInstallmentForm,
		installmentToDelete,
		setInstallmentToDelete,
		talanganToDelete,
		setTalanganToDelete,
		isDeletingInstallment,
		openScheduleModal,
		saveScheduleModal,
		openPaymentModal,
		savePaymentModal,
		cancelPaymentModal,
		handleDeleteInstallment,
		confirmDeleteInstallment,
		openTalanganModal,
		saveTalanganModal,
		handleDeleteTalanganInstallment,
		confirmDeleteTalanganInstallment,
	};
}
