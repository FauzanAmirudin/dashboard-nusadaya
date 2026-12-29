"use client";

import { MoreHorizontal, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";

interface BankAccount {
	id: number;
	bankName: string;
	accountNumber: string;
	accountHolder: string;
	isDefault: boolean;
}

const EMPTY = { bankName: "", accountNumber: "", accountHolder: "" };
const BASE = "/finance/master/bank-accounts";

export default function FinanceMasterDataPage() {
	const { user, hasHydrated } = useAuthStore();
	const canManage = hasRole(user, "finance", "superadmin");

	const [accounts, setAccounts] = useState<BankAccount[]>([]);
	const [loading, setLoading] = useState(true);
	const [editing, setEditing] = useState<BankAccount | "new" | null>(null);
	const [form, setForm] = useState(EMPTY);
	const [saving, setSaving] = useState(false);

	const load = useCallback(async () => {
		try {
			const res = await authFetch(BASE);
			const json = await res.json();
			setAccounts(json?.success ? json.data : []);
		} catch {
			setAccounts([]);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (hasHydrated && canManage) load();
	}, [hasHydrated, canManage, load]);

	if (!hasHydrated) return null;

	if (!canManage) {
		return (
			<div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
				<div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-600">
					<ShieldAlert className="h-8 w-8" />
				</div>
				<h2 className="mb-2 text-xl font-bold text-slate-800">Akses Ditolak</h2>
				<p className="mb-6 max-w-md text-sm text-slate-500">
					Halaman Rekening Pembayaran hanya dapat diakses oleh Finance dan
					Superadmin.
				</p>
				<Link href="/dashboard">
					<Button variant="outline">Kembali ke Dashboard</Button>
				</Link>
			</div>
		);
	}

	const send = async (
		path: string,
		method: string,
		body?: Record<string, unknown>,
	) => {
		const res = await authFetch(`${BASE}${path}`, {
			method,
			headers: { "Content-Type": "application/json" },
			body: body ? JSON.stringify(body) : undefined,
		});
		const json = await res.json().catch(() => null);
		if (!res.ok || !json?.success) {
			toast.error(json?.message || "Gagal menyimpan rekening");
			return false;
		}
		return true;
	};

	const openForm = (a: BankAccount | "new") => {
		setForm(
			a === "new"
				? EMPTY
				: {
						bankName: a.bankName,
						accountNumber: a.accountNumber,
						accountHolder: a.accountHolder,
					},
		);
		setEditing(a);
	};

	const save = async () => {
		if (
			!form.bankName.trim() ||
			!form.accountNumber.trim() ||
			!form.accountHolder.trim()
		) {
			toast.error("Nama bank, nomor rekening, dan atas nama wajib diisi");
			return;
		}
		setSaving(true);
		try {
			const ok =
				editing === "new"
					? await send("", "POST", form)
					: await send(`/${(editing as BankAccount).id}`, "PATCH", form);
			if (ok) {
				toast.success("Rekening disimpan");
				setEditing(null);
				load();
			}
		} finally {
			setSaving(false);
		}
	};

	const makeDefault = async (a: BankAccount) => {
		if (await send(`/${a.id}`, "PATCH", { isDefault: true })) {
			toast.success(`${a.bankName} dijadikan rekening utama`);
			load();
		}
	};

	const remove = async (a: BankAccount) => {
		if (!window.confirm(`Hapus rekening ${a.bankName} ${a.accountNumber}?`))
			return;
		if (await send(`/${a.id}`, "DELETE")) {
			toast.success("Rekening dihapus");
			load();
		}
	};

	return (
		<div className="mx-auto max-w-3xl space-y-6 pb-12">
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
						Rekening Pembayaran
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Rekening utama terisi otomatis di tagihan DP.
					</p>
				</div>
				<Button
					className="h-11 w-full sm:h-9 sm:w-auto"
					onClick={() => openForm("new")}
				>
					Tambah Rekening
				</Button>
			</div>

			{loading ? (
				<p className="text-sm text-slate-500">Memuat...</p>
			) : accounts.length === 0 ? (
				<p className="py-10 text-center text-sm text-slate-500">
					Belum ada rekening. Tambahkan satu agar terisi otomatis di tagihan.
				</p>
			) : (
				<ul className="divide-y divide-slate-200/80 border-y border-slate-200/80">
					{accounts.map((a) => (
						<li
							key={a.id}
							className="flex items-start justify-between gap-3 py-4"
						>
							<div className="min-w-0">
								<div className="break-all font-mono text-base font-semibold text-slate-900">
									{a.accountNumber}
								</div>
								<div className="mt-1 break-words text-sm text-slate-600">
									{a.bankName}
									{a.isDefault && (
										<span className="ml-2 text-xs font-semibold text-[#0517B0]">
											Utama
										</span>
									)}
								</div>
								<div className="break-words text-xs text-slate-500">
									{a.accountHolder}
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-1">
								<Button
									variant="outline"
									className="h-11 sm:h-8"
									onClick={() => openForm(a)}
								>
									Ubah
								</Button>
								{a.isDefault ? (
									// Rekening utama hanya punya satu aksi sekunder: tampil langsung
									<Button
										variant="ghost"
										className="h-11 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:h-8"
										onClick={() => remove(a)}
									>
										Hapus
									</Button>
								) : (
									<DropdownMenu>
										<DropdownMenuTrigger
											aria-label={`Lainnya untuk ${a.bankName}`}
											className="inline-flex size-11 items-center justify-center rounded-lg text-slate-500 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:size-8"
										>
											<MoreHorizontal className="h-4 w-4" />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end" className="min-w-44">
											<DropdownMenuItem onClick={() => makeDefault(a)}>
												Jadikan Utama
											</DropdownMenuItem>
											<DropdownMenuItem
												onClick={() => remove(a)}
												className="text-rose-700"
											>
												Hapus
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								)}
							</div>
						</li>
					))}
				</ul>
			)}

			<Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
				<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
					<DialogHeader>
						<DialogTitle>
							{editing === "new" ? "Tambah Rekening" : "Ubah Rekening"}
						</DialogTitle>
					</DialogHeader>
					<div className="space-y-3">
						<div>
							<Label htmlFor="md-bank" className="text-sm sm:text-xs">
								Nama Bank
							</Label>
							<Input
								id="md-bank"
								className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
								value={form.bankName}
								maxLength={100}
								onChange={(e) => setForm({ ...form, bankName: e.target.value })}
							/>
						</div>
						<div>
							<Label htmlFor="md-number" className="text-sm sm:text-xs">
								Nomor Rekening
							</Label>
							<Input
								id="md-number"
								className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
								value={form.accountNumber}
								maxLength={64}
								inputMode="numeric"
								onChange={(e) =>
									setForm({ ...form, accountNumber: e.target.value })
								}
							/>
						</div>
						<div>
							<Label htmlFor="md-holder" className="text-sm sm:text-xs">
								Atas Nama
							</Label>
							<Input
								id="md-holder"
								className="mt-1 h-11 text-base sm:h-9 sm:text-xs"
								value={form.accountHolder}
								maxLength={150}
								onChange={(e) =>
									setForm({ ...form, accountHolder: e.target.value })
								}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							className="h-11 sm:h-8"
							onClick={() => setEditing(null)}
						>
							Batal
						</Button>
						<Button className="h-11 sm:h-8" onClick={save} disabled={saving}>
							{saving ? "Menyimpan..." : "Simpan"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
