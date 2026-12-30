"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { InstallmentModal } from "./InstallmentModal";
import { PaymentConfirmationModal } from "./PaymentConfirmationModal";
import { nominalJadwal } from "./SemesterCicilanCard";
import { TalanganInstallmentModal } from "./TalanganInstallmentModal";
import type { useCicilanKeuangan } from "./useCicilanKeuangan";

interface CicilanModalsProps {
	studentId: number;
	cicilan: ReturnType<typeof useCicilanKeuangan>;
}

/** Semua dialog milik useCicilanKeuangan. */
export function CicilanModals({ studentId, cicilan }: CicilanModalsProps) {
	const {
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
		saveScheduleModal,
		savePaymentModal,
		cancelPaymentModal,
		confirmDeleteInstallment,
		saveTalanganModal,
		confirmDeleteTalanganInstallment,
	} = cicilan;

	return (
		<>
			{/* Modal Jadwalkan Cicilan Semester 1 */}
			<InstallmentModal
				open={installmentModalOpen}
				onOpenChange={setInstallmentModalOpen}
				activeSemester={activeSemester}
				activeInstallment={activeInstallment}
				scheduleForm={scheduleForm}
				setScheduleForm={setScheduleForm}
				saving={installmentLoading}
				onSave={saveScheduleModal}
				totalBilled={activeSemester?.totalBilled || 0}
				remainingUnscheduled={Math.max(
					0,
					(activeSemester?.totalBilled || 0) -
						(activeSemester?.installments || [])
							.filter((i: any) => i.id !== activeInstallment?.id)
							.reduce((sum: number, i: any) => sum + nominalJadwal(i), 0),
				)}
			/>

			{/* Modal Konfirmasi Pembayaran Cicilan */}
			<PaymentConfirmationModal
				studentId={studentId}
				open={paymentConfirmModalOpen}
				onOpenChange={setPaymentConfirmModalOpen}
				activeInstallment={paymentActiveInstallment}
				paymentForm={paymentForm}
				setPaymentForm={setPaymentForm}
				saving={installmentLoading}
				onSave={savePaymentModal}
				onCancelPayment={cancelPaymentModal}
			/>

			{/* Modal Tambah/Edit Cicilan Talangan */}
			<TalanganInstallmentModal
				studentId={studentId}
				open={talanganModalOpen}
				onOpenChange={setTalanganModalOpen}
				activeStage={activeTalanganStage}
				activeInstallment={activeTalanganInstallment}
				form={talanganInstallmentForm}
				setForm={setTalanganInstallmentForm}
				saving={installmentLoading}
				onSave={saveTalanganModal}
			/>

			{/* Alert Dialog Konfirmasi Hapus Jadwal Cicilan Utama */}
			<AlertDialog
				open={installmentToDelete !== null}
				onOpenChange={(open) => !open && setInstallmentToDelete(null)}
			>
				<AlertDialogContent className="bg-white rounded-2xl max-w-md border-slate-200 shadow-xl">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-bold text-slate-900">
							Hapus Jadwal Cicilan?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-xs text-slate-500 leading-relaxed">
							Apakah Anda yakin ingin menghapus data jadwal pembayaran cicilan
							ini? Total tagihan dan kalkulasi sisa pembayaran akan diperbarui
							otomatis.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="flex gap-2 sm:justify-end mt-3">
						<AlertDialogCancel
							disabled={isDeletingInstallment}
							className="text-xs h-9 rounded-lg"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={confirmDeleteInstallment}
							disabled={isDeletingInstallment}
							className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 rounded-lg font-bold shadow-xs"
						>
							{isDeletingInstallment ? "Menghapus..." : "Ya, Hapus Cicilan"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Alert Dialog Konfirmasi Hapus Pembayaran Dana Talangan */}
			<AlertDialog
				open={talanganToDelete !== null}
				onOpenChange={(open) => !open && setTalanganToDelete(null)}
			>
				<AlertDialogContent className="bg-white rounded-2xl max-w-md border-slate-200 shadow-xl">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-bold text-slate-900">
							Hapus Pembayaran Talangan?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-xs text-slate-500 leading-relaxed">
							Apakah Anda yakin ingin menghapus data pembayaran talangan ini?
							Data yang dihapus akan mengembalikan sisa kewajiban pinjaman
							talangan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="flex gap-2 sm:justify-end mt-3">
						<AlertDialogCancel
							disabled={isDeletingInstallment}
							className="text-xs h-9 rounded-lg"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={confirmDeleteTalanganInstallment}
							disabled={isDeletingInstallment}
							className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 rounded-lg font-bold shadow-xs"
						>
							{isDeletingInstallment ? "Menghapus..." : "Ya, Hapus Pembayaran"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
