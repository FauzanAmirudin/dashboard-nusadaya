"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { openDocumentReview } from "@/utils/document-review";
import { formatDate, formatRupiah } from "@/utils/format";
import { type FeeLog, type FeeRecipient, sumLogs } from "./feeProgress";

interface DisburseLogsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	studentId: number;
	recipient: FeeRecipient | null;
	canEdit: boolean;
	deletingLogId: number | null;
	onEdit: (log: FeeLog) => void;
	onDelete: (logId: number) => void;
	onAdd: () => void;
}

export function DisburseLogsDialog({
	open,
	onOpenChange,
	studentId,
	recipient,
	canEdit,
	deletingLogId,
	onEdit,
	onDelete,
	onAdd,
}: DisburseLogsDialogProps) {
	const logs = recipient?.disbursementLogs || [];
	const totalCair = sumLogs(logs);
	const sisaFee = Math.max(0, (recipient?.nominalFee || 0) - totalCair);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="text-slate-900">
						Riwayat Pencairan Fee
					</DialogTitle>
					<DialogDescription className="sr-only">
						Daftar termin pencairan fee beserta bukti transfer bank.
					</DialogDescription>
				</DialogHeader>

				{recipient && (
					<div className="space-y-4 py-2">
						<div>
							<p className="text-sm font-bold text-slate-900">
								{recipient.namaReferral}
								<span className="font-normal text-slate-500">
									{" "}
									· {recipient.kategori}
								</span>
							</p>
							<p className="text-sm text-slate-700">
								Cair{" "}
								<span className="font-mono font-semibold">
									{formatRupiah(totalCair)}
								</span>{" "}
								· Sisa{" "}
								<span className="font-mono font-semibold">
									{formatRupiah(sisaFee)}
								</span>
							</p>
						</div>

						{logs.length === 0 ? (
							<p className="py-6 text-center text-sm text-slate-500">
								Belum ada riwayat pencairan termin untuk penerima ini.
							</p>
						) : (
							<ul className="divide-y divide-slate-100">
								{logs.map((log) => (
									<li
										key={log.id}
										className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
									>
										<div className="min-w-0">
											<p className="text-sm font-bold text-slate-900">
												Termin {log.terminNumber} ·{" "}
												<span className="font-mono">
													{formatRupiah(log.amount || 0)}
												</span>
											</p>
											<p className="text-xs text-slate-500">
												{log.disbursedAt ? formatDate(log.disbursedAt) : "-"}
												{log.disbursedByUser?.fullName
													? ` · oleh ${log.disbursedByUser.fullName}`
													: ""}
											</p>
											{log.notes && (
												<p className="text-xs text-slate-600">{log.notes}</p>
											)}
										</div>
										<div className="flex shrink-0 items-center gap-1">
											{log.transferProofUrl ? (
												<Button
													type="button"
													variant="ghost"
													onClick={() =>
														openDocumentReview(
															studentId,
															log.transferProofUrl,
															log.transferProofFileName ||
																`Bukti_Transfer_Termin_${log.terminNumber}_${recipient.namaReferral}.pdf`,
															`fee-termin-${log.id}`,
														)
													}
													className="h-11 text-sm font-semibold text-[#0517B0] sm:h-9"
												>
													Lihat bukti
												</Button>
											) : (
												<span className="px-2 text-xs text-slate-400">
													Tanpa berkas
												</span>
											)}
											{canEdit && (
												<>
													<Button
														type="button"
														variant="ghost"
														aria-label="Edit pencairan termin ini"
														onClick={() => onEdit(log)}
														className="size-11 p-0 text-slate-500 hover:text-[#0517B0] sm:size-9"
													>
														<Pencil className="size-4" />
													</Button>
													<Button
														type="button"
														variant="ghost"
														aria-label="Hapus pencairan termin ini"
														disabled={deletingLogId === log.id}
														onClick={() => onDelete(log.id)}
														className="size-11 p-0 text-rose-500 hover:bg-rose-50 hover:text-rose-700 sm:size-9"
													>
														{deletingLogId === log.id ? (
															<Loader2 className="size-4 animate-spin" />
														) : (
															<Trash2 className="size-4" />
														)}
													</Button>
												</>
											)}
										</div>
									</li>
								))}
							</ul>
						)}
					</div>
				)}

				<DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:gap-0">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						className="h-11 text-sm sm:h-9"
					>
						Tutup
					</Button>
					{sisaFee > 0 && canEdit && (
						<Button
							type="button"
							onClick={onAdd}
							className="h-11 gap-1.5 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
						>
							<Plus className="h-3.5 w-3.5" />
							Tambah Termin
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
