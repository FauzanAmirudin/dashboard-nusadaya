"use client";

import { Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PAUser {
	id: number;
	fullName: string;
	username: string;
	studentCount: number;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PAListView() {
	const router = useRouter();
	const [pas, setPas] = useState<PAUser[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [searchQuery, setSearchQuery] = useState("");
	const [isExporting, setIsExporting] = useState(false);

	const fetchPAs = useCallback(async () => {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_URL}/akademik/pa/users`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			setPas(json.data ?? []);
		} catch {
			toast.error("Gagal memuat daftar PA");
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchPAs();
	}, [fetchPAs]);

	const filtered = useMemo(() => {
		if (!searchQuery.trim()) return pas;
		const q = searchQuery.toLowerCase().trim();
		return pas.filter(
			(p) =>
				p.fullName.toLowerCase().includes(q) ||
				p.username.toLowerCase().includes(q),
		);
	}, [pas, searchQuery]);

	const handleExport = async () => {
		if (filtered.length === 0) return;
		setIsExporting(true);
		try {
			const XLSX = await import("xlsx");
			const data = filtered.map((p, idx) => ({
				No: idx + 1,
				"Nama PA": p.fullName,
				Username: p.username,
				"Jumlah Mahasiswa Bimbingan": p.studentCount,
			}));
			const ws = XLSX.utils.json_to_sheet(data);
			const wb = XLSX.utils.book_new();
			XLSX.utils.book_append_sheet(wb, ws, "Daftar PA");
			XLSX.writeFile(
				wb,
				`Daftar_PA_${new Date().toISOString().split("T")[0]}.xlsx`,
			);
			toast.success("Data berhasil diexport ke Excel");
		} catch {
			toast.error("Gagal mengexport data Excel");
		} finally {
			setIsExporting(false);
		}
	};

	const totalMahasiswa = pas.reduce((acc, p) => acc + p.studentCount, 0);

	return (
		<div className="space-y-6 pb-12">
			<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Manajemen Pembimbing Akademik
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Dosen pembimbing akademik dan jumlah mahasiswa bimbingannya.
					</p>
				</div>
				<Button
					variant="outline"
					onClick={handleExport}
					disabled={filtered.length === 0 || isExporting}
					className="h-11 w-full shrink-0 gap-2 px-4 sm:h-9 sm:w-auto"
				>
					{isExporting && (
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					)}
					Export Excel
				</Button>
			</header>

			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
					<div className="min-w-0">
						<h2 className="text-base font-semibold text-slate-900">
							Daftar dosen PA
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							{filtered.length} dosen · {totalMahasiswa} mahasiswa terdistribusi
						</p>
					</div>
					<div className="relative w-full sm:w-64">
						<Search
							className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
							aria-hidden="true"
						/>
						<Input
							type="search"
							aria-label="Cari nama atau username"
							placeholder="Cari nama atau username"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							className="h-11 pr-10 pl-9 text-sm sm:h-9"
						/>
						{searchQuery && (
							<button
								type="button"
								aria-label="Hapus pencarian"
								onClick={() => setSearchQuery("")}
								className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
							>
								<X className="h-4 w-4" aria-hidden="true" />
							</button>
						)}
					</div>
				</div>

				{isLoading ? (
					<div
						className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-12 text-sm text-slate-500"
						role="status"
					>
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Memuat dosen PA…
					</div>
				) : filtered.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
						{searchQuery
							? "Tidak ada dosen PA yang cocok. Coba ubah kata kunci."
							: "Belum ada akun dosen PA yang terdaftar."}
					</p>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow className="hover:bg-transparent">
								<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
									Dosen
								</TableHead>
								<TableHead className="text-right text-xs font-semibold text-slate-600">
									Mahasiswa bimbingan
								</TableHead>
								<TableHead className="px-4 sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filtered.map((pa) => {
								const href = `/dashboard/akademik/pa/${pa.id}`;
								return (
									<TableRow
										key={pa.id}
										onClick={() => router.push(href)}
										className="cursor-pointer"
									>
										<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
											<p className="truncate text-sm font-semibold text-slate-900">
												{pa.fullName}
											</p>
											<p className="mt-0.5 truncate text-xs text-slate-500">
												@{pa.username}
											</p>
										</TableCell>
										<TableCell
											className={cn(
												"py-3 text-right text-sm tabular-nums",
												pa.studentCount === 0
													? "text-slate-400"
													: "font-medium text-slate-900",
											)}
										>
											{pa.studentCount}
											<span className="ml-1 font-normal text-slate-500 md:hidden">
												mhs
											</span>
										</TableCell>
										<TableCell className="w-px px-4 text-right sm:px-6">
											<Link
												href={href}
												onClick={(e) => e.stopPropagation()}
												aria-label={`Lihat bimbingan ${pa.fullName}`}
												className={cn(
													buttonVariants({ variant: "outline" }),
													"h-11 px-4 sm:h-8",
												)}
											>
												Lihat
											</Link>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				)}
			</section>
		</div>
	);
}
