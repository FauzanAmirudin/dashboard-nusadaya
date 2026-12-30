"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { authFetch } from "@/lib/eden";
import { openDocumentReview } from "@/utils/document-review";
import { formatDate, formatRupiah } from "@/utils/format";

export type BillingType = "va" | "rekening" | "tunai";

export const BILLING_LABEL: Record<BillingType, string> = {
	va: "Virtual Account (VA)",
	rekening: "Nomor Rekening",
	tunai: "Tunai",
};

export interface DpPayment {
	id: number;
	nominal: number;
	paidDate: string;
	method: BillingType;
	proofUrl: string | null;
}

interface CatatPembayaranDpDialogProps {
	mahasiswa: {
		id: number;
		name: string;
		pendaftaranDp: number | null;
		billingType: string | null;
		totalPaid: number;
		payments: DpPayment[];
	};
	onClose: () => void;
	/** Dipanggil setelah pembayaran tersimpan atau dihapus. */
	onSaved: () => void;
}

const inputClass = "mt-1 h-11 text-base sm:h-9 sm:text-xs";
const labelClass = "text-sm sm:text-xs";

/** Catat pembayaran DP: penuh (langsung lunas) atau dicicil. Pasang hanya saat dibuka. */
export function CatatPembayaranDpDialog({
	mahasiswa: m,
	onClose,
	onSaved,
}: CatatPembayaranDpDialogProps) {
	const hariIni = new Date().toLocaleDateString("sv-SE");
	const sisa = (m.pendaftaranDp ?? 0) - m.totalPaid;
	const [dicicil, setDicicil] = useState(false);
	const [nominal, setNominal] = useState("");
	const [paidDate, setPaidDate] = useState(hariIni);
	const [method, setMethod] = useState(
		(m.billingType as BillingType | null) ?? "va",
	);
	const [dueDate, setDueDate] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [saving, setSaving] = useState(false);
	const [hapusId, setHapusId] = useState<number | null>(null);

	const simpan = async () => {
		const jumlah = dicicil ? Number(nominal.replace(/\D/g, "")) : sisa;
		if (!jumlah || !paidDate) {
			toast.error("Nominal dan tanggal bayar wajib diisi");
			return;
		}
		if (jumlah > sisa) {
			toast.error(`Nominal melebihi sisa DP (${formatRupiah(sisa)})`);
			return;
		}
		setSaving(true);
		try {
			// Bukti opsional: bila ada, unggah dulu. Gagal unggah = tidak disimpan.
			let proofUrl: string | undefined;
			if (file) {
				const form = new FormData();
				form.append("file", file);
				const up = await authFetch(`/finance/waiting-list/${m.id}/bukti`, {
					method: "POST",
					body: form,
				});
				const upJson = await up.json().catch(() => null);
				if (!up.ok || !upJson?.success) {
					toast.error(upJson?.message || "Gagal mengunggah bukti pembayaran");
					return;
				}
				proofUrl = upJson.data.url;
			}
			const res = await authFetch(`/finance/waiting-list/${m.id}/payments`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					nominal: jumlah,
					paidDate,
					method,
					proofUrl,
					dueDate: (dicicil && dueDate) || undefined,
				}),
			});
			const json = await res.json().catch(() => null);
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal menyimpan pembayaran");
				return;
			}
			toast.success(
				!json.lunas
					? `Pembayaran tercatat. Sisa DP ${formatRupiah(json.sisa)}`
					: json.nimIssued
						? `DP lunas. ${m.name} aktif, NIM ${json.nimIssued} diterbitkan`
						: `DP lunas. ${m.name} kini Mahasiswa Aktif`,
			);
			onSaved();
		} catch {
			toast.error("Gagal menyimpan pembayaran");
		} finally {
			setSaving(false);
		}
	};

	const hapus = async (id: number) => {
		setSaving(true);
		try {
			const res = await authFetch(
				`/finance/waiting-list/${m.id}/payments/${id}`,
				{ method: "DELETE" },
			);
			const json = await res.json().catch(() => null);
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal menghapus pembayaran");
				return;
			}
			toast.success("Pembayaran dihapus");
			onSaved();
		} catch {
			toast.error("Gagal menghapus pembayaran");
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Catat Pembayaran DP — {m.name}</DialogTitle>
				</DialogHeader>
				<div className="space-y-3">
					<dl className="grid grid-cols-3 gap-2 text-sm">
						{[
							["Nominal DP", m.pendaftaranDp ?? 0],
							["Sudah dibayar", m.totalPaid],
							["Sisa", sisa],
						].map(([label, value]) => (
							<div key={label}>
								<dt className="text-xs text-slate-500">{label}</dt>
								<dd className="font-semibold text-slate-900">
									{formatRupiah(Number(value))}
								</dd>
							</div>
						))}
					</dl>

					{m.payments.length > 0 && (
						<ul
							aria-label="Riwayat pembayaran"
							className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-3 text-sm sm:text-xs"
						>
							{m.payments.map((p) => (
								<li
									key={p.id}
									className="flex flex-wrap items-center justify-between gap-x-3 py-1"
								>
									<span>
										<span className="font-semibold text-slate-900">
											{formatRupiah(p.nominal)}
										</span>{" "}
										<span className="text-slate-500">
											{formatDate(p.paidDate)} · {BILLING_LABEL[p.method]}
										</span>
									</span>
									<span className="flex gap-1">
										{p.proofUrl && (
											<Button
												variant="ghost"
												className="h-11 px-2 text-[#0517B0] sm:h-8 sm:text-xs"
												onClick={() =>
													openDocumentReview(
														m.id,
														p.proofUrl as string,
														"Bukti Pembayaran DP",
													)
												}
											>
												Lihat bukti
											</Button>
										)}
										<Button
											variant="ghost"
											className="h-11 px-2 text-rose-700 sm:h-8 sm:text-xs"
											disabled={saving}
											onClick={() =>
												hapusId === p.id ? hapus(p.id) : setHapusId(p.id)
											}
										>
											{hapusId === p.id ? "Yakin hapus?" : "Hapus"}
										</Button>
									</span>
								</li>
							))}
						</ul>
					)}

					<div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
						{[
							{
								label: m.totalPaid > 0 ? "Lunasi sisa" : "Bayar penuh",
								v: false,
							},
							{ label: "Dicicil", v: true },
						].map(({ label, v }) => (
							<button
								key={label}
								type="button"
								aria-pressed={dicicil === v}
								onClick={() => setDicicil(v)}
								className={`min-h-11 rounded-md px-3 text-sm font-medium sm:min-h-8 sm:text-xs ${
									dicicil === v
										? "bg-white font-semibold text-[#0517B0] shadow-2xs"
										: "text-slate-500 hover:text-slate-900"
								}`}
							>
								{label}
							</button>
						))}
					</div>
					<p className="text-sm text-slate-600 sm:text-xs">
						{dicicil
							? "Mahasiswa tampil di PMB dan tetap di antrean ini sampai DP lunas."
							: `Dibayar ${formatRupiah(sisa)}. Mahasiswa menjadi Aktif dan NIM diterbitkan.`}
					</p>

					{dicicil && (
						<div>
							<Label htmlFor="dp-nominal" className={labelClass}>
								Nominal yang dibayar (Rp)
							</Label>
							<Input
								id="dp-nominal"
								className={inputClass}
								value={nominal}
								onChange={(e) => setNominal(e.target.value)}
								inputMode="numeric"
							/>
						</div>
					)}
					<div>
						<Label htmlFor="dp-tanggal" className={labelClass}>
							Tanggal bayar
						</Label>
						<Input
							id="dp-tanggal"
							type="date"
							max={hariIni}
							className={inputClass}
							value={paidDate}
							onChange={(e) => setPaidDate(e.target.value)}
						/>
					</div>
					<div>
						<Label className={labelClass}>Cara bayar</Label>
						<Select
							value={method}
							onValueChange={(v) => setMethod(v as BillingType)}
						>
							<SelectTrigger className={inputClass}>
								<SelectValue>{BILLING_LABEL[method]}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{Object.entries(BILLING_LABEL).map(([value, label]) => (
									<SelectItem key={value} value={value}>
										{label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					{dicicil && (
						<div>
							<Label htmlFor="dp-batas" className={labelClass}>
								Batas bayar sisa (opsional)
							</Label>
							<Input
								id="dp-batas"
								type="date"
								min={hariIni}
								className={inputClass}
								value={dueDate}
								onChange={(e) => setDueDate(e.target.value)}
							/>
						</div>
					)}
					<div>
						<Label htmlFor="bukti-dp" className={labelClass}>
							Bukti pembayaran (opsional)
						</Label>
						<Input
							id="bukti-dp"
							type="file"
							accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
							className={inputClass}
							onChange={(e) => setFile(e.target.files?.[0] ?? null)}
						/>
						<p className="mt-1 text-xs text-slate-500">PDF, JPG, atau PNG.</p>
					</div>
				</div>
				<DialogFooter>
					<Button
						variant="outline"
						className="h-11 sm:h-8"
						onClick={onClose}
						disabled={saving}
					>
						Batal
					</Button>
					<Button className="h-11 sm:h-8" onClick={simpan} disabled={saving}>
						{saving ? "Menyimpan..." : "Simpan Pembayaran"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
