"use client";

import { ArrowLeft, Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PAUser {
	id: number;
	fullName: string;
}

interface Student {
	id: number;
	name: string;
	nim: string | null;
	program: string;
	subProgram: string | null;
	cohort: number;
	phone: string | null;
}

interface Props {
	paId: number;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PADetailView({ paId }: Props) {
	const router = useRouter();
	const [pa, setPa] = useState<PAUser | null>(null);
	const [students, setStudents] = useState<Student[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [searchQuery, setSearchQuery] = useState("");
	const [cohortFilter, setCohortFilter] = useState("all");
	const [isExporting, setIsExporting] = useState(false);

	const fetchData = useCallback(async () => {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_URL}/akademik/pa/users/${paId}/students`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			setPa(json.data?.pa ?? null);
			setStudents(json.data?.students ?? []);
		} catch {
			toast.error("Gagal memuat data mahasiswa bimbingan");
		} finally {
			setIsLoading(false);
		}
	}, [paId]);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	// Unique cohorts present in the student list
	const availableCohorts = useMemo(() => {
		const unique = Array.from(new Set(students.map((s) => s.cohort))).filter(
			Boolean,
		);
		return unique.sort((a, b) => b - a);
	}, [students]);

	// Filtered students
	const filtered = useMemo(() => {
		return students.filter((s) => {
			if (cohortFilter !== "all" && s.cohort !== Number(cohortFilter)) {
				return false;
			}
			if (searchQuery.trim()) {
				const q = searchQuery.toLowerCase().trim();
				const matchName = s.name.toLowerCase().includes(q);
				const matchNim = s.nim?.toLowerCase().includes(q) ?? false;
				const matchProgram = (s.subProgram || s.program)
					.toLowerCase()
					.includes(q);
				return matchName || matchNim || matchProgram;
			}
			return true;
		});
	}, [students, cohortFilter, searchQuery]);

	// Excel Export
	const handleExport = async () => {
		if (filtered.length === 0) return;
		setIsExporting(true);
		try {
			const XLSX = await import("xlsx");
			const data = filtered.map((s, idx) => ({
				No: idx + 1,
				Nama: s.name,
				NIM: s.nim ?? "-",
				Peminatan: s.subProgram ?? s.program,
				Angkatan: s.cohort,
				"No WhatsApp": s.phone ?? "-",
			}));
			const ws = XLSX.utils.json_to_sheet(data);
			const wb = XLSX.utils.book_new();
			XLSX.utils.book_append_sheet(wb, ws, "Mahasiswa Bimbingan");
			XLSX.writeFile(
				wb,
				`Bimbingan_${(pa?.fullName ?? "PA").replace(/[^a-zA-Z0-9]/g, "_")}_${new Date().toISOString().split("T")[0]}.xlsx`,
			);
			toast.success("Data berhasil diexport ke Excel");
		} catch {
			toast.error("Gagal mengexport data Excel");
		} finally {
			setIsExporting(false);
		}
	};

	const hasFilter = cohortFilter !== "all" || searchQuery !== "";
	const resetFilter = () => {
		setCohortFilter("all");
		setSearchQuery("");
	};

	return (
		<div className="space-y-6 pb-12">
			<header className="space-y-3">
				<Link
					href="/dashboard/akademik/pa"
					className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-8"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Manajemen PA
				</Link>
				<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<h1 className="text-xl font-bold break-words text-slate-900 sm:text-2xl">
							{pa?.fullName ?? (isLoading ? "Memuat…" : "Detail PA")}
						</h1>
						<p className="mt-1 text-sm text-slate-500">
							{students.length} mahasiswa bimbingan
							{availableCohorts.length > 0 &&
								` · Angkatan ${availableCohorts.join(", ")}`}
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
				</div>
			</header>

			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
					<div className="min-w-0">
						<h2 className="text-base font-semibold text-slate-900">
							Mahasiswa bimbingan
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							{filtered.length} dari {students.length} mahasiswa
						</p>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:flex sm:items-center">
						<Select
							value={cohortFilter}
							onValueChange={(v) => setCohortFilter(v ?? "all")}
						>
							<SelectTrigger
								aria-label="Filter angkatan"
								className="h-11 w-full bg-white text-sm sm:h-9 sm:w-auto sm:min-w-40"
							>
								<SelectValue placeholder="Pilih Angkatan">
									{cohortFilter === "all"
										? "Semua Angkatan"
										: `Angkatan ${cohortFilter}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent className="w-auto min-w-(--anchor-width)">
								<SelectItem value="all">Semua Angkatan</SelectItem>
								{availableCohorts.map((c) => (
									<SelectItem key={c} value={String(c)}>
										Angkatan {c}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<div className="relative w-full sm:w-60">
							<Search
								className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
								aria-hidden="true"
							/>
							<Input
								type="search"
								aria-label="Cari nama, NIM, atau peminatan"
								placeholder="Cari nama, NIM, peminatan"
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

						{hasFilter && (
							<Button
								variant="ghost"
								onClick={resetFilter}
								className="h-11 shrink-0 px-3 text-slate-600 sm:h-9"
							>
								Reset
							</Button>
						)}
					</div>
				</div>

				{isLoading ? (
					<div
						className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-12 text-sm text-slate-500"
						role="status"
					>
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Memuat mahasiswa bimbingan…
					</div>
				) : filtered.length === 0 ? (
					<div className="space-y-4 border-t border-slate-100 px-4 py-12 text-center">
						<p className="text-sm text-slate-500">
							{hasFilter
								? "Tidak ada mahasiswa yang cocok. Coba ubah kata kunci atau angkatan."
								: "Belum ada mahasiswa yang ditugaskan ke dosen PA ini."}
						</p>
						{hasFilter && (
							<Button
								variant="outline"
								onClick={resetFilter}
								className="h-11 px-4 sm:h-9"
							>
								Reset filter
							</Button>
						)}
					</div>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow className="hover:bg-transparent">
								<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
									Mahasiswa
								</TableHead>
								<TableHead className="hidden text-xs font-semibold text-slate-600 lg:table-cell">
									Peminatan
								</TableHead>
								<TableHead className="hidden text-xs font-semibold text-slate-600 lg:table-cell">
									WhatsApp
								</TableHead>
								<TableHead className="px-4 sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filtered.map((s) => {
								const cleanPhone = s.phone ? s.phone.replace(/\D/g, "") : null;
								const waUrl = cleanPhone
									? `https://wa.me/${cleanPhone.startsWith("0") ? `62${cleanPhone.slice(1)}` : cleanPhone}`
									: null;
								const peminatan = s.subProgram || s.program;

								const targetUrl = `/dashboard/akademik/pa/${paId}/mahasiswa/${s.id}?name=${encodeURIComponent(s.name)}&nim=${s.nim ?? ""}&program=${encodeURIComponent(s.subProgram ?? s.program)}&cohort=${s.cohort}`;

								return (
									<TableRow
										key={s.id}
										onClick={() => router.push(targetUrl)}
										className="cursor-pointer"
									>
										<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
											<p className="truncate text-sm font-semibold text-slate-900">
												{s.name}
											</p>
											<p className="mt-0.5 truncate text-xs text-slate-500">
												{s.nim || "NIM belum ada"} · Angkatan {s.cohort}
												<span className="lg:hidden">
													{peminatan && ` · ${peminatan}`}
												</span>
											</p>
										</TableCell>
										<TableCell className="hidden text-sm whitespace-normal text-slate-700 lg:table-cell">
											{peminatan || "-"}
										</TableCell>
										<TableCell className="hidden text-sm lg:table-cell">
											{waUrl ? (
												<a
													href={waUrl}
													target="_blank"
													rel="noreferrer"
													onClick={(e) => e.stopPropagation()}
													aria-label={`Kirim WhatsApp ke ${s.name}`}
													className="rounded-sm text-slate-700 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
												>
													{s.phone}
												</a>
											) : (
												<span className="text-slate-400">Belum ada</span>
											)}
										</TableCell>
										<TableCell className="w-px px-4 sm:px-6">
											<div className="flex items-center justify-end gap-2">
												{waUrl && (
													<a
														href={waUrl}
														target="_blank"
														rel="noreferrer"
														onClick={(e) => e.stopPropagation()}
														aria-label={`Kirim WhatsApp ke ${s.name}`}
														className={cn(
															buttonVariants({ variant: "outline" }),
															"h-11 px-4 sm:h-8 lg:hidden",
														)}
													>
														WA
													</a>
												)}
												<Link
													href={targetUrl}
													onClick={(e) => e.stopPropagation()}
													aria-label={`Lihat detail ${s.name}`}
													className={cn(
														buttonVariants({ variant: "outline" }),
														"h-11 px-4 sm:h-8",
													)}
												>
													Detail
												</Link>
											</div>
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
