"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type AgencyLedger,
	agencyLedgerFetch,
	agencyLedgerKey,
	useAgencyLedger,
} from "@/hooks/useAgencyLedger";
import { openDocumentReview } from "@/utils/document-review";
import { filterFinanceIntegerString } from "@/utils/form-validators";
import { formatDate, formatRupiah } from "@/utils/format";
import {
	type AgencyPaymentInternshipLike,
	getAgencyPaymentTermsSummary,
} from "@/utils/panel-logic";

interface AgencyPaymentSectionProps {
	studentId: number;
	internshipState?: AgencyPaymentInternshipLike | null;
	destinationCountry?: string | null;
	canEdit: boolean;
	onUpdate: () => void;
}

const today = () => new Date().toISOString().split("T")[0];

/** Kolom rupiah dengan titik ribuan; `value` dan `onChange` memakai angka murni (string). */
function MoneyInput({
	id,
	value,
	onChange,
	placeholder = "0",
}: {
	id: string;
	value: string;
	onChange: (digits: string) => void;
	placeholder?: string;
}) {
	return (
		<div className="relative">
			<span className="absolute left-3 top-3 text-xs font-bold text-slate-400 sm:top-2.5">
				Rp
			</span>
			<Input
				id={id}
				type="text"
				inputMode="numeric"
				autoComplete="off"
				value={value ? Number(value).toLocaleString("id-ID") : ""}
				onChange={(e) =>
					onChange(
						filterFinanceIntegerString(e.target.value.replace(/\D/g, "")),
					)
				}
				placeholder={placeholder}
				className="h-11 pl-9 text-sm font-semibold sm:h-9"
			/>
		</div>
	);
}

export function AgencyPaymentSection({
	studentId,
	internshipState,
	destinationCountry,
	canEdit,
	onUpdate,
}: AgencyPaymentSectionProps) {
	const queryClient = useQueryClient();
	const { data: ledger, isError } = useAgencyLedger(studentId);
	const [totalDraft, setTotalDraft] = useState<string | null>(null);
	const [formOpen, setFormOpen] = useState(false);
	const [nominal, setNominal] = useState("");
	const [paidDate, setPaidDate] = useState(today());
	const [file, setFile] = useState<File | null>(null);
	const [fileKey, setFileKey] = useState(0);
	const [busy, setBusy] = useState(false);

	const reminders = getAgencyPaymentTermsSummary(
		internshipState,
		destinationCountry,
	).filter((t) => t.reminderText);

	const total = ledger?.total ?? 0;
	const sisa = ledger?.sisa ?? 0;
	const payments = ledger?.payments ?? [];
	// Total diisi dulu: kolomnya terbuka otomatis selama masih kosong.
	const editingTotal = canEdit && (totalDraft !== null || total <= 0);
	const totalInput = totalDraft ?? (total > 0 ? String(total) : "");
	const nominalNum = Number(nominal);
	const canSubmit =
		total > 0 &&
		nominalNum > 0 &&
		nominalNum <= sisa &&
		Boolean(paidDate) &&
		Boolean(file);
	const showForm =
		canEdit &&
		!ledger?.lunas &&
		total > 0 &&
		(payments.length === 0 || formOpen);

	const run = async (action: () => Promise<AgencyLedger>, success: string) => {
		setBusy(true);
		try {
			const data = await action();
			queryClient.setQueryData(agencyLedgerKey(studentId), data);
			await Promise.all([
				queryClient.invalidateQueries({
					queryKey: ["student", String(studentId)],
				}),
				queryClient.invalidateQueries({ queryKey: ["students-list"] }),
			]);
			onUpdate();
			toast.success(success);
			return true;
		} catch (error) {
			toast.error((error as Error).message);
			return false;
		} finally {
			setBusy(false);
		}
	};

	const saveTotal = async () => {
		const ok = await run(
			() =>
				agencyLedgerFetch(studentId, "/total", {
					method: "PUT",
					json: { total: Number(totalInput) || 0 },
				}),
			"Total biaya agensi disimpan",
		);
		if (ok) setTotalDraft(null);
	};

	const addPayment = async () => {
		if (!file) return;
		const fd = new FormData();
		fd.append("nominal", nominal);
		fd.append("paidDate", paidDate);
		fd.append("file", file);
		const ok = await run(
			() =>
				agencyLedgerFetch(studentId, "/payments", { method: "POST", body: fd }),
			"Pembayaran dicatat",
		);
		if (ok) {
			setNominal("");
			setPaidDate(today());
			setFile(null);
			setFileKey((k) => k + 1);
			setFormOpen(false);
		}
	};

	const removePayment = (id: number) => {
		// shortcut: konfirmasi bawaan browser, ganti AlertDialog bila ingin seragam.
		if (!window.confirm("Hapus pembayaran ini beserta buktinya?")) return;
		void run(
			() =>
				agencyLedgerFetch(studentId, `/payments/${id}`, { method: "DELETE" }),
			"Pembayaran dihapus",
		);
	};

	if (!ledger) {
		return isError ? (
			<section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-rose-600 sm:p-6">
				Gagal memuat pembayaran agensi. Muat ulang halaman.
			</section>
		) : null;
	}

	const summary = [
		{ label: "Total", value: total },
		{ label: "Terbayar", value: ledger?.terbayar ?? 0 },
		{ label: "Sisa", value: sisa },
	];

	return (
		<section className="space-y-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
			<div className="flex items-baseline justify-between gap-3">
				<h3 className="text-base font-bold text-slate-900 sm:text-lg">
					Pembayaran ke Agensi Mitra
				</h3>
				<span
					className={`shrink-0 text-sm font-semibold ${ledger?.lunas ? "text-emerald-700" : "text-slate-500"}`}
				>
					{ledger?.lunas ? "Lunas" : "Belum lunas"}
				</span>
			</div>

			<div className="space-y-3">
				{editingTotal ? (
					<div className="space-y-2">
						<label
							htmlFor="agency-total"
							className="block text-xs text-slate-500"
						>
							Total biaya agensi
						</label>
						<div className="flex flex-col gap-2 sm:flex-row">
							<div className="flex-1">
								<MoneyInput
									id="agency-total"
									value={totalInput}
									onChange={setTotalDraft}
								/>
							</div>
							<Button
								type="button"
								onClick={saveTotal}
								disabled={busy || Number(totalInput) === total}
								className="h-11 bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9"
							>
								Simpan Total
							</Button>
							{totalDraft !== null && total > 0 && (
								<Button
									type="button"
									variant="outline"
									onClick={() => setTotalDraft(null)}
									className="h-11 border-slate-300 text-sm font-semibold sm:h-9"
								>
									Batal
								</Button>
							)}
						</div>
					</div>
				) : (
					<dl className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4">
						{summary.map((m) => (
							<div
								key={m.label}
								className="flex items-baseline justify-between sm:block"
							>
								<dt className="text-xs text-slate-500">{m.label}</dt>
								<dd className="font-mono text-sm font-bold text-slate-900 sm:mt-0.5 sm:text-base">
									{formatRupiah(m.value)}
								</dd>
							</div>
						))}
					</dl>
				)}
				{canEdit && !editingTotal && (
					<Button
						type="button"
						variant="ghost"
						onClick={() => setTotalDraft(String(total))}
						className="-ml-3 h-11 text-sm font-semibold text-[#0517B0] sm:h-9"
					>
						Ubah total
					</Button>
				)}
				{reminders.map((t) => (
					<p
						key={t.key}
						role="status"
						className="text-xs font-medium text-amber-800"
					>
						{t.reminderText}
					</p>
				))}
			</div>

			{payments.length > 0 && (
				<div>
					<h4 className="mb-1 text-sm font-bold text-slate-800">Riwayat</h4>
					<ul className="divide-y divide-slate-100">
						{payments.map((p) => (
							<li
								key={p.id}
								className="flex min-h-11 items-center justify-between gap-3 py-2"
							>
								<div className="min-w-0">
									<p className="font-mono text-sm font-bold text-slate-800">
										{formatRupiah(p.nominal)}
									</p>
									<p className="text-xs text-slate-500">
										{formatDate(p.paidDate)}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-1">
									{p.proof && (
										<Button
											type="button"
											variant="ghost"
											onClick={() =>
												openDocumentReview(
													studentId,
													p.proof?.fileUrl,
													p.proof?.fileName,
													p.id,
												)
											}
											className="h-11 text-sm font-semibold text-[#0517B0] sm:h-9"
										>
											Lihat bukti
										</Button>
									)}
									{canEdit && (
										<Button
											type="button"
											variant="ghost"
											aria-label="Hapus pembayaran"
											disabled={busy}
											onClick={() => removePayment(p.id)}
											className="size-11 p-0 text-rose-500 hover:bg-rose-50 hover:text-rose-700 sm:size-9"
										>
											<Trash2 className="size-4" />
										</Button>
									)}
								</div>
							</li>
						))}
					</ul>
				</div>
			)}

			{canEdit &&
				!ledger?.lunas &&
				total > 0 &&
				payments.length > 0 &&
				!formOpen && (
					<Button
						type="button"
						variant="outline"
						onClick={() => setFormOpen(true)}
						className="h-11 w-full gap-1.5 border-slate-300 text-sm font-semibold sm:h-9 sm:w-auto"
					>
						<Plus className="h-3.5 w-3.5" />
						Catat pembayaran
					</Button>
				)}

			{showForm && (
				<div className="space-y-4">
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div>
							<div className="mb-1 flex items-center justify-between gap-2">
								<label
									htmlFor="agency-nominal"
									className="text-xs text-slate-500"
								>
									Nominal
								</label>
								<button
									type="button"
									onClick={() => setNominal(String(sisa))}
									className="min-h-6 text-xs font-semibold text-[#0517B0] hover:underline"
								>
									Bayar sisa
								</button>
							</div>
							<MoneyInput
								id="agency-nominal"
								value={nominal}
								onChange={setNominal}
							/>
							{nominalNum > sisa && (
								<p className="mt-1 text-xs text-rose-600">
									Melebihi sisa {formatRupiah(sisa)}.
								</p>
							)}
						</div>
						<div>
							<label
								htmlFor="agency-date"
								className="mb-1 block text-xs text-slate-500"
							>
								Tanggal bayar
							</label>
							<Input
								id="agency-date"
								type="date"
								value={paidDate}
								onChange={(e) => setPaidDate(e.target.value)}
								className="h-11 text-sm sm:h-9"
							/>
						</div>
					</div>
					<div>
						<span className="mb-1 block text-xs text-slate-500">
							Bukti Pembayaran (PDF)
						</span>
						<div className="flex items-center gap-3">
							<input
								key={fileKey}
								id="agency-proof"
								type="file"
								accept="application/pdf,.pdf"
								onChange={(e) => setFile(e.target.files?.[0] ?? null)}
								className="peer sr-only"
							/>
							<label
								htmlFor="agency-proof"
								className="inline-flex h-11 shrink-0 cursor-pointer items-center rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0517B0]/40 sm:h-9"
							>
								Pilih PDF
								<span className="sr-only">bukti pembayaran</span>
							</label>
							<span className="min-w-0 truncate text-sm text-slate-500">
								{file ? file.name : "Belum ada berkas"}
							</span>
						</div>
					</div>
					<div className="flex flex-col gap-2 sm:flex-row">
						<Button
							type="button"
							onClick={addPayment}
							disabled={!canSubmit || busy}
							className="h-11 w-full bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800 sm:h-9 sm:w-auto"
						>
							{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
							Catat Pembayaran
						</Button>
						{payments.length > 0 && (
							<Button
								type="button"
								variant="outline"
								onClick={() => setFormOpen(false)}
								className="h-11 w-full border-slate-300 text-sm font-semibold sm:h-9 sm:w-auto"
							>
								Batal
							</Button>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
