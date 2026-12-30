"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DEFAULT_DP_PENDAFTARAN } from "@/components/panels/pmb/BiayaPendaftaranDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useRealtime } from "@/hooks/useRealtime";
import { authFetch } from "@/lib/eden";
import {
	BILLING_LABEL,
	type BillingType,
	CatatPembayaranDpDialog,
	type DpPayment,
} from "./CatatPembayaranDpDialog";

interface WaitingRow {
	id: number;
	name: string;
	program: string | null;
	subProgram: string | null;
	cohort: number | null;
	pendaftaranDp: number | null;
	billingType: string | null;
	billingNumber: string | null;
	billingBankName: string | null;
	billingAccountHolder: string | null;
	isOverdue: boolean;
	daysLeft: number | null;
	payments: DpPayment[];
	totalPaid: number;
}

interface BankAccount {
	id: number;
	bankName: string;
	accountNumber: string;
	accountHolder: string;
	isDefault: boolean;
}

/** Tagihan tunai tidak punya nomor, jadi penandanya jenis tagihannya. */
const sudahDitagih = (r: WaitingRow) =>
	Boolean(r.billingNumber) || r.billingType === "tunai";

const rupiah = (n: number | null | undefined) =>
	`Rp ${(n ?? 0).toLocaleString("id-ID")}`;

export function WaitingListSection() {
	const [rows, setRows] = useState<WaitingRow[]>([]);
	const [archived, setArchived] = useState(false);
	const [loading, setLoading] = useState(true);
	const [target, setTarget] = useState<WaitingRow | null>(null);
	const [billingType, setBillingType] = useState<BillingType>("va");
	const [billingNumber, setBillingNumber] = useState("");
	const [bankName, setBankName] = useState("");
	const [holder, setHolder] = useState("");
	const [nominal, setNominal] = useState("");
	const [saving, setSaving] = useState(false);
	const [accounts, setAccounts] = useState<BankAccount[]>([]);
	const [pickedAccount, setPickedAccount] = useState("");
	const [payTarget, setPayTarget] = useState<WaitingRow | null>(null);

	const load = useCallback(
		async (silent = false) => {
			if (!silent) setLoading(true);
			try {
				const res = await authFetch(
					`/finance/waiting-list?archived=${archived}`,
				);
				const json = await res.json();
				setRows(json?.success ? json.data : []);
			} catch {
				// Gagal muat ulang di latar belakang tidak mengosongkan daftar
				if (!silent) setRows([]);
			} finally {
				setLoading(false);
			}
		},
		[archived],
	);

	useEffect(() => {
		load();
	}, [load]);

	useRealtime(() => load(true));

	// Rekening tersimpan (Rekening Pembayaran) untuk isian awal tagihan; gagal = isian tetap kosong.
	useEffect(() => {
		authFetch("/finance/master/bank-accounts")
			.then((res) => res.json())
			.then((json) => setAccounts(json?.success ? json.data : []))
			.catch(() => setAccounts([]));
	}, []);

	const applyAccount = (a: BankAccount) => {
		setBillingNumber(a.accountNumber);
		setBankName(a.bankName);
		setHolder(a.accountHolder);
		setPickedAccount(String(a.id));
	};

	const chooseBillingType = (v: BillingType) => {
		setBillingType(v);
		// Nomor VA dan rekening tidak boleh terbawa ke jenis tagihan lain
		setPickedAccount("");
		setBillingNumber(
			v === target?.billingType ? (target.billingNumber ?? "") : "",
		);
		// Beralih ke rekening dari tagihan yang belum berupa rekening: isi dari rekening utama
		const main = accounts.find((a) => a.isDefault);
		if (v === "rekening" && target?.billingType !== "rekening" && main) {
			applyAccount(main);
		}
	};

	const openBilling = (r: WaitingRow) => {
		setTarget(r);
		setPickedAccount("");
		setBillingType((r.billingType as BillingType | null) ?? "va");
		setBillingNumber(r.billingNumber ?? "");
		setBankName(r.billingBankName ?? "");
		setHolder(r.billingAccountHolder ?? "");
		setNominal(String(r.pendaftaranDp || DEFAULT_DP_PENDAFTARAN));
	};

	const submitBilling = async () => {
		if (!target) return;
		const nominalNum = Number(nominal.replace(/\D/g, ""));
		const isVa = billingType === "va";
		if (billingType !== "tunai" && !billingNumber.trim()) {
			toast.error(isVa ? "Nomor VA wajib diisi" : "Nomor rekening wajib diisi");
			return;
		}
		if (billingType === "rekening" && (!bankName.trim() || !holder.trim())) {
			toast.error("Nama bank dan atas nama wajib diisi");
			return;
		}
		if (!nominalNum) {
			toast.error("Nominal DP wajib diisi");
			return;
		}
		setSaving(true);
		try {
			const res = await authFetch(
				`/finance/waiting-list/${target.id}/billing`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						billingType,
						// Server mengabaikan isian yang tidak dipakai jenis tagihan ini
						billingNumber: billingNumber.trim(),
						billingBankName: bankName.trim(),
						billingAccountHolder: holder.trim(),
						nominal: nominalNum,
					}),
				},
			);
			const json = await res.json();
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal menerbitkan tagihan");
				return;
			}
			toast.success("Tagihan DP diterbitkan");
			setTarget(null);
			load();
		} finally {
			setSaving(false);
		}
	};

	// Uang yang masuk sudah menutup DP (mis. nominal DP diturunkan): tinggal disetujui.
	const setujuiLunas = async (r: WaitingRow) => {
		setSaving(true);
		try {
			const res = await authFetch(`/finance/student/${r.id}/registrasi`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ registrasiStatus: true }),
			});
			const json = await res.json();
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal memverifikasi pembayaran");
				return;
			}
			toast.success(`DP lunas. ${r.name} kini Mahasiswa Aktif`);
			load();
		} finally {
			setSaving(false);
		}
	};

	const billingInfo = (r: WaitingRow) =>
		sudahDitagih(r) ? (
			<span className="break-words">
				<span className="font-semibold">
					{r.billingType === "tunai"
						? "Tunai"
						: r.billingType === "rekening"
							? "REK"
							: "VA"}
				</span>{" "}
				{r.billingBankName ? `${r.billingBankName} · ` : ""}
				{r.billingNumber}
			</span>
		) : (
			<span className="text-slate-400">Belum ditagih</span>
		);

	const dpInfo = (r: WaitingRow) => (
		<>
			{rupiah(r.pendaftaranDp)}
			{r.totalPaid > 0 && (
				<span className="block text-amber-700">
					Masuk {rupiah(r.totalPaid)} ({r.payments.length}x)
				</span>
			)}
		</>
	);

	const deadline = (r: WaitingRow) =>
		r.daysLeft === null ? (
			<span className="text-slate-400">-</span>
		) : r.isOverdue ? (
			<Badge className="border-rose-200 bg-rose-50 text-rose-700">
				Terlambat
			</Badge>
		) : (
			<span>{Math.max(r.daysLeft ?? 0, 0)} hari lagi</span>
		);

	// Satu CTA utama per tahap: belum ditagih -> Terbitkan; sudah ditagih -> Catat Pembayaran.
	const actions = (r: WaitingRow) =>
		sudahDitagih(r) ? (
			<>
				{(r.pendaftaranDp ?? 0) > r.totalPaid ? (
					<Button className="h-11 sm:h-8" onClick={() => setPayTarget(r)}>
						Catat Pembayaran
					</Button>
				) : (
					<Button
						className="h-11 sm:h-8"
						disabled={saving}
						onClick={() => setujuiLunas(r)}
					>
						Setujui Lunas
					</Button>
				)}
				<Button
					variant="ghost"
					className="h-11 text-slate-600 sm:h-8"
					onClick={() => openBilling(r)}
				>
					Ubah Tagihan
				</Button>
			</>
		) : (
			<Button className="h-11 sm:h-8" onClick={() => openBilling(r)}>
				Terbitkan Tagihan
			</Button>
		);

	const empty = !loading && rows.length === 0;

	return (
		<>
			<Card className="overflow-hidden rounded-xl border-slate-200/90 bg-white shadow-2xs">
				<CardHeader className="flex flex-col justify-between gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:p-6">
					<CardTitle className="text-base font-semibold leading-snug text-slate-900">
						Antrean Tagihan DP (Waiting List)
						<span className="ml-2 font-mono text-xs font-normal text-slate-500">
							{rows.length}
						</span>
					</CardTitle>
					<div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-grid">
						<button
							type="button"
							aria-pressed={!archived}
							onClick={() => setArchived(false)}
							className={`min-h-11 rounded-md px-3 text-sm font-medium sm:min-h-8 sm:text-xs ${
								archived
									? "text-slate-500 hover:text-slate-900"
									: "bg-white font-semibold text-[#0517B0] shadow-2xs"
							}`}
						>
							Aktif
						</button>
						<button
							type="button"
							aria-pressed={archived}
							onClick={() => setArchived(true)}
							className={`min-h-11 rounded-md px-3 text-sm font-medium sm:min-h-8 sm:text-xs ${
								archived
									? "bg-white font-semibold text-[#0517B0] shadow-2xs"
									: "text-slate-500 hover:text-slate-900"
							}`}
						>
							Arsip (Terlambat)
						</button>
					</div>
				</CardHeader>
				<CardContent className="p-0">
					{loading ? (
						<p className="px-4 py-6 text-sm text-slate-500 sm:px-6">
							Memuat...
						</p>
					) : empty ? (
						<p className="px-4 py-6 text-sm text-slate-500 sm:px-6">
							{archived
								? "Tidak ada tagihan yang diarsipkan."
								: "Tidak ada calon mahasiswa yang menunggu pembayaran."}
						</p>
					) : (
						<>
							{/* Layar lebar: tabel */}
							<div className="hidden lg:block">
								<Table className="table-fixed">
									<TableHeader>
										<TableRow>
											<TableHead className="w-[24%] text-xs font-medium text-slate-500">
												Calon Mahasiswa
											</TableHead>
											<TableHead className="w-[26%] text-xs font-medium text-slate-500">
												Tagihan
											</TableHead>
											<TableHead className="w-[14%] text-xs font-medium text-slate-500">
												Nominal DP
											</TableHead>
											<TableHead className="w-[12%] text-xs font-medium text-slate-500">
												Batas Bayar
											</TableHead>
											<TableHead className="w-[24%] text-right text-xs font-medium text-slate-500">
												Aksi
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{rows.map((r) => (
											<TableRow key={r.id}>
												<TableCell className="whitespace-normal">
													<div className="text-sm font-medium text-slate-900">
														{r.name}
													</div>
													<div className="text-xs text-slate-500">
														{r.subProgram || r.program || "-"}
													</div>
												</TableCell>
												<TableCell className="whitespace-normal text-xs">
													{billingInfo(r)}
												</TableCell>
												<TableCell className="whitespace-normal text-xs">
													{dpInfo(r)}
												</TableCell>
												<TableCell className="whitespace-normal text-xs">
													{deadline(r)}
												</TableCell>
												<TableCell className="text-right">
													<div className="flex flex-wrap items-center justify-end gap-2">
														{actions(r)}
													</div>
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</div>

							{/* Di bawah 1024px: daftar kartu, tanpa scroll samping */}
							<ul className="divide-y divide-slate-100 lg:hidden">
								{rows.map((r) => (
									<li key={r.id} className="space-y-3 p-4 sm:p-6">
										<div>
											<div className="break-words text-sm font-semibold text-slate-900">
												{r.name}
											</div>
											<div className="text-xs text-slate-500">
												{r.subProgram || r.program || "-"}
											</div>
										</div>
										<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
											<dt className="text-slate-500">Tagihan</dt>
											<dd className="min-w-0">{billingInfo(r)}</dd>
											<dt className="text-slate-500">Nominal DP</dt>
											<dd>{dpInfo(r)}</dd>
											<dt className="text-slate-500">Batas Bayar</dt>
											<dd>{deadline(r)}</dd>
										</dl>
										<div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
											{actions(r)}
										</div>
									</li>
								))}
							</ul>
						</>
					)}
				</CardContent>
			</Card>

			{payTarget && (
				<CatatPembayaranDpDialog
					mahasiswa={payTarget}
					onClose={() => setPayTarget(null)}
					onSaved={() => {
						setPayTarget(null);
						load();
					}}
				/>
			)}

			<Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
				<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Terbitkan Tagihan DP — {target?.name}</DialogTitle>
					</DialogHeader>
					<div className="space-y-3">
						<div>
							<Label className="text-sm sm:text-xs">Bentuk Tagihan</Label>
							<Select
								value={billingType}
								onValueChange={(v) => chooseBillingType(v as BillingType)}
							>
								<SelectTrigger className="mt-1 h-11 text-base sm:h-9 sm:text-xs">
									<SelectValue>{BILLING_LABEL[billingType]}</SelectValue>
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
						{billingType !== "tunai" && (
							<div>
								<Label className="text-sm sm:text-xs">
									{billingType === "va" ? "Nomor VA" : "Nomor Rekening"}
								</Label>
								<Input
									className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
									value={billingNumber}
									onChange={(e) => setBillingNumber(e.target.value)}
									inputMode="numeric"
								/>
							</div>
						)}
						{billingType === "rekening" && (
							<>
								{accounts.length > 1 && (
									<div>
										<Label className="text-sm sm:text-xs">Pakai rekening</Label>
										<Select
											value={pickedAccount}
											onValueChange={(id) => {
												const a = accounts.find((x) => String(x.id) === id);
												if (a) applyAccount(a);
											}}
										>
											<SelectTrigger className="mt-1 h-11 w-full text-base sm:h-9 sm:text-xs">
												<SelectValue placeholder="Pilih rekening tersimpan">
													{(() => {
														const a = accounts.find(
															(x) => String(x.id) === pickedAccount,
														);
														return a
															? `${a.bankName} · ${a.accountNumber}`
															: undefined;
													})()}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{accounts.map((a) => (
													<SelectItem key={a.id} value={String(a.id)}>
														{a.bankName} · {a.accountNumber}
														{a.isDefault ? " (Utama)" : ""}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
								)}
								<div>
									<Label className="text-sm sm:text-xs">Nama Bank</Label>
									<Input
										className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
										value={bankName}
										onChange={(e) => setBankName(e.target.value)}
									/>
								</div>
								<div>
									<Label className="text-sm sm:text-xs">Atas Nama</Label>
									<Input
										className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
										value={holder}
										onChange={(e) => setHolder(e.target.value)}
									/>
								</div>
							</>
						)}
						<div>
							<Label htmlFor="nominal-dp" className="text-sm sm:text-xs">
								Nominal DP (Rp)
							</Label>
							<Input
								id="nominal-dp"
								className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
								value={nominal}
								onChange={(e) => setNominal(e.target.value)}
								inputMode="numeric"
							/>
						</div>
						<p className="text-[10px] text-slate-500">
							{target?.totalPaid
								? "Batas bayar sisa DP tidak berubah."
								: "Batas bayar otomatis 2 hari sejak tagihan diterbitkan."}
						</p>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							className="h-11 sm:h-8"
							onClick={() => setTarget(null)}
						>
							Batal
						</Button>
						<Button
							className="h-11 sm:h-8"
							onClick={submitBilling}
							disabled={saving}
						>
							{saving ? "Menyimpan..." : "Terbitkan"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
