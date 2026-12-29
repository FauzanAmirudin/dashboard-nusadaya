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

interface AnggaranConfirmDialogsProps {
	proofToDelete: number | null;
	setProofToDelete: (id: number | null) => void;
	resetRequestId: number | null;
	setResetRequestId: (id: number | null) => void;
	actionLoading: boolean;
	uploadingProof: boolean;
	onDeleteProof: (id: number) => Promise<void>;
	onReset: (id: number) => Promise<void>;
}

export function AnggaranConfirmDialogs({
	proofToDelete,
	setProofToDelete,
	resetRequestId,
	setResetRequestId,
	actionLoading,
	uploadingProof,
	onDeleteProof,
	onReset,
}: AnggaranConfirmDialogsProps) {
	return (
		<>
			{/* Alert Dialog Konfirmasi Hapus Bukti Pencairan */}
			<AlertDialog
				open={proofToDelete !== null}
				onOpenChange={(open) => !open && setProofToDelete(null)}
			>
				<AlertDialogContent className="max-w-[calc(100%-1rem)] rounded-2xl border-slate-200 bg-white sm:max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-lg font-bold text-slate-900">
							Hapus Bukti Pencairan?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-sm text-slate-500">
							Berkas bukti transfer akan dihapus dan tidak dapat dipulihkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="mt-3 sm:justify-end">
						<AlertDialogCancel
							disabled={uploadingProof}
							className="h-11 rounded-lg text-sm sm:h-10"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={async () => {
								if (proofToDelete) {
									await onDeleteProof(proofToDelete);
									setProofToDelete(null);
								}
							}}
							disabled={uploadingProof}
							className="h-11 rounded-lg bg-rose-600 text-sm font-bold text-white hover:bg-rose-700 sm:h-10"
						>
							{uploadingProof ? "Menghapus..." : "Ya, Hapus Bukti"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Alert Dialog Konfirmasi Kembalikan ke Menunggu */}
			<AlertDialog
				open={resetRequestId !== null}
				onOpenChange={(open) => !open && setResetRequestId(null)}
			>
				<AlertDialogContent className="max-w-[calc(100%-1rem)] rounded-2xl border-slate-200 bg-white sm:max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-lg font-bold text-slate-900">
							Kembalikan Status ke Menunggu?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-sm text-slate-500">
							Pengajuan akan kembali berstatus Menunggu, lalu Finance dapat
							meninjau, menyetujui, atau menolaknya lagi.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="mt-3 sm:justify-end">
						<AlertDialogCancel
							disabled={actionLoading}
							className="h-11 rounded-lg text-sm sm:h-10"
						>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={async () => {
								if (resetRequestId) {
									const idToReset = resetRequestId;
									setResetRequestId(null);
									await onReset(idToReset);
								}
							}}
							disabled={actionLoading}
							className="h-11 rounded-lg bg-[#0517B0] text-sm font-bold text-white hover:bg-[#04128f] sm:h-10"
						>
							{actionLoading ? "Memproses..." : "Ya, Kembalikan ke Menunggu"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
