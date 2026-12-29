"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openDocumentReview } from "@/utils/document-review";
import {
	filterFinanceIntegerString,
	preventFinanceIntegerKey,
} from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";
import { CollapseToggle, useCollapse } from "../CollapseToggle";
import { type FeeRecipient, recipientProgress } from "./feeProgress";

interface FeeRecipientRowProps {
	r: FeeRecipient;
	studentId: number;
	totalPlafon: number;
	canEdit: boolean;
	isEditing: boolean;
	uploading: boolean;
	onNominalChange: (id: number, raw: string) => void;
	onNominalBlur: (id: number, nominal: number) => void;
	onStatus: (id: number, isPaid: boolean) => void;
	onInvoice: (id: number, file: File) => void;
	onDisburse: (r: FeeRecipient) => void;
	onLogs: (r: FeeRecipient) => void;
}

/** Satu penerima fee: nama, komitmen, satu status; sisanya di balik "Rincian". */
export function FeeRecipientRow({
	r,
	studentId,
	totalPlafon,
	canEdit,
	isEditing,
	uploading,
	onNominalChange,
	onNominalBlur,
	onStatus,
	onInvoice,
	onDisburse,
	onLogs,
}: FeeRecipientRowProps) {
	const { logs, target, totalCair, sisa, isFullyPaid, isPartial } =
		recipientProgress(r);
	const c = useCollapse(!isFullyPaid, isEditing);
	const porsi = totalPlafon > 0 ? Math.round((target / totalPlafon) * 100) : 0;
	const status = isFullyPaid
		? { text: "Lunas", cls: "text-emerald-700" }
		: isPartial
			? {
					text: `Cair sebagian · ${formatRupiah(totalCair)} dari ${formatRupiah(target)}`,
					cls: "text-[#0517B0]",
				}
			: { text: "Belum cair", cls: "text-slate-500" };
	const invoiceInput = (label: string) => (
		<label className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:h-9">
			{uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
			{label}
			<input
				type="file"
				accept="application/pdf"
				className="sr-only"
				onChange={(e) => {
					const file = e.target.files?.[0];
					if (file) onInvoice(r.id, file);
				}}
			/>
		</label>
	);

	return (
		<li className="border-t border-slate-100 py-4 first:border-t-0 first:pt-0">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<p className="truncate text-sm font-bold text-slate-900">
						{r.namaReferral}
					</p>
					<p className="truncate text-xs text-slate-500">
						{r.kategori}
						{r.namaInstitusi ? ` · ${r.namaInstitusi}` : ""}
					</p>
				</div>
				<div className="shrink-0 text-right">
					<p className="font-mono text-sm font-bold text-slate-900">
						{formatRupiah(target)}
					</p>
					{target === 0 && (
						<p className="text-xs font-medium text-amber-700">
							Nominal belum diisi
						</p>
					)}
				</div>
			</div>

			<CollapseToggle
				open={c.open}
				onToggle={c.toggle}
				summary={status.text}
				summaryClass={status.cls}
				closedLabel="Rincian"
				controls={`fee-rincian-${r.id}`}
			/>

			{canEdit && !isFullyPaid && (
				<Button
					type="button"
					onClick={() => onDisburse(r)}
					className="mt-1 h-11 w-full bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9 sm:w-auto"
				>
					Cairkan Termin
				</Button>
			)}

			<div
				id={`fee-rincian-${r.id}`}
				hidden={!c.open}
				className="space-y-4 pt-3"
			>
				{isEditing && (
					<div>
						<label
							htmlFor={`fee-nominal-${r.id}`}
							className="mb-1 block text-xs text-slate-500"
						>
							Komitmen Fee
						</label>
						<div className="relative max-w-xs">
							<span className="absolute left-3 top-3 text-xs font-bold text-slate-400 sm:top-2.5">
								Rp
							</span>
							<Input
								id={`fee-nominal-${r.id}`}
								type="number"
								min={0}
								max={999999999}
								maxLength={9}
								placeholder="0"
								value={r.nominalFee ? r.nominalFee : ""}
								onKeyDown={preventFinanceIntegerKey}
								onChange={(e) =>
									onNominalChange(
										r.id,
										filterFinanceIntegerString(e.target.value),
									)
								}
								onBlur={() =>
									onNominalBlur(r.id, Math.max(0, Number(r.nominalFee) || 0))
								}
								disabled={!canEdit || isFullyPaid}
								className="h-11 pl-9 text-sm font-semibold sm:h-9"
							/>
						</div>
					</div>
				)}

				<dl className="space-y-2 text-sm">
					<div className="flex justify-between gap-3">
						<dt className="text-slate-500">Cair</dt>
						<dd className="font-mono font-semibold text-slate-900">
							{formatRupiah(totalCair)}
						</dd>
					</div>
					<div className="flex justify-between gap-3">
						<dt className="text-slate-500">Sisa</dt>
						<dd className="font-mono font-semibold text-slate-900">
							{formatRupiah(sisa)}
						</dd>
					</div>
					<div className="flex justify-between gap-3">
						<dt className="text-slate-500">Porsi dari plafon</dt>
						<dd className="font-semibold text-slate-900">{porsi}%</dd>
					</div>
					{(r.namaBank || r.noRekening) && (
						<div className="flex justify-between gap-3">
							<dt className="text-slate-500">Rekening</dt>
							<dd className="text-right font-semibold text-slate-900">
								{r.namaBank || "Bank"} · {r.noRekening || "-"}
							</dd>
						</div>
					)}
					<div className="flex justify-between gap-3">
						<dt className="text-slate-500">WhatsApp</dt>
						<dd className="font-semibold text-slate-900">
							{r.noHp ? (
								<a
									href={`https://wa.me/${r.noHp.replace(/\D/g, "")}`}
									target="_blank"
									rel="noreferrer"
									className="hover:text-emerald-700 hover:underline"
								>
									{r.noHp}
								</a>
							) : (
								"-"
							)}
						</dd>
					</div>
				</dl>

				<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
					{r.invoiceFileUrl && (
						<Button
							type="button"
							variant="outline"
							onClick={() =>
								openDocumentReview(
									studentId,
									`/students/${studentId}/pmb/fee-share-recipients/${r.id}/invoice`,
									`Invoice - ${r.namaReferral} (${r.kategori}).pdf`,
									r.id,
								)
							}
							className="h-11 border-slate-300 text-sm font-semibold text-[#0517B0] sm:h-9"
						>
							Lihat Invoice PMB
						</Button>
					)}
					{canEdit &&
						isEditing &&
						(!r.invoiceFileUrl || !isFullyPaid) &&
						invoiceInput(
							r.invoiceFileUrl ? "Ganti Invoice (PDF)" : "Unggah Invoice (PDF)",
						)}
					{logs.length > 0 && (
						<Button
							type="button"
							variant="outline"
							onClick={() => onLogs(r)}
							className="h-11 border-slate-300 text-sm font-semibold sm:h-9"
						>
							Riwayat Pencairan ({logs.length})
						</Button>
					)}
					{logs.length === 0 && canEdit && (
						<Button
							type="button"
							variant="outline"
							disabled={!isEditing}
							title={isEditing ? undefined : "Aktif saat mode edit"}
							onClick={() =>
								onStatus(r.id, r.statusPencairan !== "sudah_dibayarkan")
							}
							className="h-11 border-slate-300 text-sm font-semibold sm:h-9"
						>
							{r.statusPencairan === "sudah_dibayarkan"
								? "Batalkan Tandai Cair"
								: "Tandai Cair"}
						</Button>
					)}
				</div>
			</div>
		</li>
	);
}
