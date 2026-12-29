"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { StatusRequestList } from "@/components/panels/akademik/StatusRequestList";
import { KrsApprovalList } from "@/components/panels/pa/KrsApprovalList";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { TablePagination } from "@/components/ui/TablePagination";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { calculateCohortFromYear } from "@/lib/cohort-generator";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { hasRole, useAuthStore } from "@/store";
import { hasLowGpa } from "@/utils/panel-logic";
import { normalizeStatus } from "@/utils/status";

function formatWhatsAppUrl(phone: string | null | undefined) {
	if (!phone) return null;
	const clean = phone.replace(/[^0-9]/g, "");
	if (!clean) return null;
	const formatted = clean.startsWith("0") ? `62${clean.slice(1)}` : clean;
	return `https://wa.me/${formatted}`;
}

export function PaDashboard({ user: propUser, data = [], onUpdate }: any) {
	const router = useRouter();
	const { user: authUser } = useAuthStore();
	const user = propUser || authUser;

	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedStatus, setSelectedStatus] = useState<string>("all");
	const [selectedPaId, setSelectedPaId] = useState<string>("all");
	const [paList, setPaList] = useState<{ id: number; fullName: string }[]>([]);
	const [searchQuery, setSearchQuery] = useState("");
	const [currentPage, setCurrentPage] = useState(1);
	const pageSize = 20;

	// Available cohorts dynamically derived strictly from student data
	const availableCohorts = useMemo(() => {
		const cohorts = new Set<string>();
		if (data && data.length > 0) {
			data.forEach((s: any) => {
				if (s.student?.cohort) cohorts.add(s.student.cohort.toString());
			});
		}
		return Array.from(cohorts).sort((a, b) => {
			const numA = Number(a);
			const numB = Number(b);
			if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numB - numA;
			return b.localeCompare(a);
		});
	}, [data]);

	// Fetch PA List
	useEffect(() => {
		const fetchPaList = async () => {
			try {
				const res = await api.students["pa-list"].get();
				if (res.data?.success && res.data.data) {
					setPaList(res.data.data as { id: number; fullName: string }[]);
				}
			} catch (err) {
				console.error("Failed fetching PA list", err);
			}
		};
		fetchPaList();
	}, []);

	// Filter data by PA assignment:
	const isSuperadmin = hasRole(user, "superadmin");
	const isAcademicOnly = hasRole(user, "akademik") && !hasRole(user, "pa");
	const hasPaRole = hasRole(user, "pa");

	const paFilteredData = useMemo(() => {
		if (!data) return [];
		if (isSuperadmin || isAcademicOnly) {
			if (selectedPaId === "all") return data;
			if (selectedPaId === "unassigned") {
				return data.filter((s: any) => !s.student?.paId);
			}
			return data.filter(
				(s: any) => s.student?.paId?.toString() === selectedPaId,
			);
		}
		if (hasPaRole) {
			return data.filter((s: any) => s.student?.paId === user.id);
		}
		return data;
	}, [
		data,
		user?.role,
		user?.roles,
		user?.id,
		selectedPaId,
		isSuperadmin,
		isAcademicOnly,
		hasPaRole,
	]);

	// Filter by cohort first for reactive KPI
	const cohortData = useMemo(() => {
		if (selectedCohort === "all") return paFilteredData;
		return paFilteredData.filter(
			(s: any) =>
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort))),
		);
	}, [paFilteredData, selectedCohort]);

	// KPI Metrics based on cohortData
	const totalStudents = cohortData.length;
	const countAcc = cohortData.filter((s: any) => s.pa?.isAcc).length;
	const countAman = cohortData.filter(
		(s: any) => normalizeStatus(s.pa?.status, s.pa?.isAcc) === "AMAN",
	).length;
	const countProses = cohortData.filter(
		(s: any) => normalizeStatus(s.pa?.status, s.pa?.isAcc) === "PROSES",
	).length;
	const countPerhatian = cohortData.filter(
		(s: any) =>
			normalizeStatus(s.pa?.status, s.pa?.isAcc) === "BUTUH_PERHATIAN",
	).length;
	const countKonselingSelesai = cohortData.filter(
		(s: any) => s.pa?.counselingDone,
	).length;

	// Filtered students for Table
	const filteredData = useMemo(() => {
		const q = searchQuery.toLowerCase();
		return cohortData.filter((s: any) => {
			const matchSearch =
				!q ||
				(s.student?.name || "").toLowerCase().includes(q) ||
				(s.student?.nim || "").toLowerCase().includes(q) ||
				(s.student?.program || "").toLowerCase().includes(q) ||
				(s.student?.subProgram || "").toLowerCase().includes(q) ||
				(s.student?.destinationCountry || "").toLowerCase().includes(q) ||
				(s.student?.phone || "").toLowerCase().includes(q);

			const paStatus = normalizeStatus(s.pa?.status, s.pa?.isAcc);
			let matchStatus = true;
			if (selectedStatus === "acc") matchStatus = paStatus === "ACC";
			if (selectedStatus === "aman") matchStatus = paStatus === "AMAN";
			if (selectedStatus === "proses") matchStatus = paStatus === "PROSES";
			if (selectedStatus === "butuh_perhatian")
				matchStatus = paStatus === "BUTUH_PERHATIAN";

			return matchSearch && matchStatus;
		});
	}, [cohortData, searchQuery, selectedStatus]);

	// Reset page on filter changes
	useEffect(() => {
		setCurrentPage(1);
	}, [selectedCohort, selectedStatus, selectedPaId, searchQuery]);

	const paginatedData = useMemo(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredData.slice(start, start + pageSize);
	}, [filteredData, currentPage]);

	const getPaChecklist = (pa: any) => {
		const items = [
			{ name: "Konseling Selesai", done: Boolean(pa?.counselingDone) },
			{ name: "Mental Stabil", done: Boolean(pa?.mentalStable) },
			{ name: "Disiplin Baik", done: Boolean(pa?.disciplineGood) },
		];
		const completed = items.filter((i) => i.done).length;
		return {
			items,
			completed,
			total: items.length,
			isDone: completed === items.length,
		};
	};

	const hasFilter =
		searchQuery.trim() !== "" ||
		selectedCohort !== "all" ||
		selectedStatus !== "all";

	const cohortText = (s: any) =>
		s.student.cohort ? `Angkatan ${s.student.cohort}` : null;

	// Tanda bahaya akademik: tetap tampil karena krusial bagi PA.
	const renderWarnings = (s: any) => {
		const total = s.academic?.attendanceTotal ?? 0;
		const ratio = total > 0 ? (s.academic.attendancePresent ?? 0) / total : 1;
		const lowGpa = hasLowGpa(s.academic?.gpa);
		if (ratio >= 0.8 && !lowGpa) return null;
		return (
			<p className="mt-1 text-xs font-medium text-rose-700">
				{[
					// AKD-105: kehadiran kuliah < 80%
					ratio < 0.8 && `Kehadiran ${Math.round(ratio * 100)}%`,
					// AKD-173: peringatan akademik IPK < 2,00
					lowGpa && `IPK ${(s.academic.gpa / 100).toFixed(2)}`,
				]
					.filter(Boolean)
					.join(" · ")}
			</p>
		);
	};

	const renderProgress = (pa: any) => {
		const { items, completed, total } = getPaChecklist(pa);
		return (
			<TooltipProvider>
				<Tooltip>
					<TooltipTrigger className="min-h-11 text-sm text-slate-600 tabular-nums underline decoration-dotted decoration-slate-300 underline-offset-4">
						{completed}/{total} indikator
					</TooltipTrigger>
					<TooltipContent className="w-56 space-y-1.5 p-3 text-xs">
						{items.map((it) => (
							<div key={it.name} className="flex justify-between gap-3">
								<span>{it.name}</span>
								<span>{it.done ? "Selesai" : "Belum"}</span>
							</div>
						))}
					</TooltipContent>
				</Tooltip>
			</TooltipProvider>
		);
	};

	const renderStatus = (pa: any) => {
		const { completed, total } = getPaChecklist(pa);
		return (
			<PanelStatusBadge
				status={pa?.status}
				isAcc={pa?.isAcc}
				completed={completed}
				total={total}
				size="sm"
			/>
		);
	};

	// Pola PMB: nama = tautan profil, aksi hanya "Periksa".
	const renderName = (s: any) => (
		<Link
			href={`/dashboard/students/${s.student.id}/profile`}
			className="rounded-sm font-semibold text-slate-900 [overflow-wrap:anywhere] underline-offset-2 hover:text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
			title="Lihat profil mahasiswa"
		>
			{s.student.name}
		</Link>
	);

	const renderPeriksa = (s: any, className = "") => (
		<Link
			href={`/dashboard/students/${s.student.id}?tab=pa`}
			className={cn(
				buttonVariants({ variant: "outline" }),
				"h-11 gap-1 border-blue-200 px-3 text-sm font-semibold text-[#0517B0] hover:bg-blue-50 hover:text-[#0517B0]",
				className,
			)}
			title="Periksa modul PA"
		>
			Periksa
			<ChevronRight aria-hidden className="size-4" />
		</Link>
	);

	const renderWhatsApp = (s: any) => {
		const waUrl = formatWhatsAppUrl(s.student?.phone);
		if (!waUrl) return null;
		return (
			<a
				href={waUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="inline-flex min-h-11 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-0"
			>
				WhatsApp
			</a>
		);
	};

	const emptyText =
		paFilteredData.length === 0
			? "Belum ada mahasiswa bimbingan."
			: "Tidak ada mahasiswa yang cocok dengan filter.";

	return (
		<div className="space-y-8 pb-12">
			{/* Judul + pilihan PA */}
			<header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
						Mahasiswa bimbingan
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						{hasPaRole && !isSuperadmin
							? `Pembimbing: ${user?.fullName || "Anda"}`
							: "Konseling, wawancara, tripartit, dan kelayakan mental/karakter."}
					</p>
				</div>

				{(isSuperadmin || isAcademicOnly) && (
					<Select
						value={selectedPaId}
						onValueChange={(val) => setSelectedPaId(val || "all")}
					>
						<SelectTrigger
							aria-label="Pembimbing PA"
							className="h-11 w-full border-slate-200 bg-white text-base sm:text-sm lg:w-64"
						>
							<SelectValue placeholder="Semua Pembimbing PA">
								{selectedPaId === "all"
									? "Semua Pembimbing PA"
									: selectedPaId === "unassigned"
										? "Belum Ada PA"
										: `PA: ${paList.find((p) => p.id.toString() === selectedPaId)?.fullName || "-"}`}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">Semua Pembimbing PA</SelectItem>
							{paList.map((pa) => (
								<SelectItem key={pa.id} value={pa.id.toString()}>
									PA: {pa.fullName}
								</SelectItem>
							))}
							<SelectItem value="unassigned">Belum Ada PA</SelectItem>
						</SelectContent>
					</Select>
				)}
			</header>

			{/* AKD-080: Persetujuan KRS mahasiswa bimbingan */}
			<KrsApprovalList variant="pa" />

			{/* AKD-182: pertimbangan cuti mahasiswa bimbingan */}
			<StatusRequestList variant="pa" />

			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-4 p-4 sm:p-6">
					{/* Ringkasan: hanya angka yang krusial */}
					<div>
						<h2 className="text-base font-semibold text-slate-900">
							Monitoring bimbingan
						</h2>
						<p className="mt-1 text-sm text-slate-500">
							<span className="font-semibold text-slate-900 tabular-nums">
								{totalStudents}
							</span>{" "}
							mahasiswa ·{" "}
							<span className="font-semibold text-slate-900 tabular-nums">
								{countPerhatian}
							</span>{" "}
							butuh perhatian ·{" "}
							<span className="font-semibold text-slate-900 tabular-nums">
								{countAcc}
							</span>{" "}
							sudah ACC
						</p>
						<p className="sr-only">
							Aman {countAman}, berproses {countProses}, konseling selesai{" "}
							{countKonselingSelesai}.
						</p>
					</div>

					{/* Search & Filter */}
					<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
						<div className="relative sm:col-span-2 lg:w-72">
							<Search
								aria-hidden
								className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
							/>
							<Input
								aria-label="Cari mahasiswa"
								placeholder="Cari nama, NIM, peminatan, WA"
								className="h-11 border-slate-200 bg-white pl-9 text-base sm:h-10 sm:text-sm"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
							/>
						</div>

						<Select
							value={selectedCohort}
							onValueChange={(val) => setSelectedCohort(val || "all")}
						>
							<SelectTrigger
								aria-label="Angkatan"
								className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:text-sm lg:w-44"
							>
								<SelectValue placeholder="Semua Angkatan">
									{selectedCohort === "all"
										? "Semua Angkatan"
										: `Angkatan ${selectedCohort}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Angkatan</SelectItem>
								{availableCohorts.map((cohort) => (
									<SelectItem key={cohort} value={cohort}>
										Angkatan {cohort}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<Select
							value={selectedStatus}
							onValueChange={(val) => setSelectedStatus(val || "all")}
						>
							<SelectTrigger
								aria-label="Status PA"
								className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:text-sm lg:w-44"
							>
								<SelectValue placeholder="Status Filter">
									{selectedStatus === "all"
										? "Semua Status"
										: selectedStatus === "acc"
											? "Sudah ACC"
											: selectedStatus === "aman"
												? "Aman"
												: selectedStatus === "proses"
													? "Berproses"
													: "Butuh Perhatian"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Status</SelectItem>
								<SelectItem value="acc">Sudah ACC ({countAcc})</SelectItem>
								<SelectItem value="aman">Aman ({countAman})</SelectItem>
								<SelectItem value="proses">
									Berproses ({countProses})
								</SelectItem>
								<SelectItem value="butuh_perhatian">
									Butuh Perhatian ({countPerhatian})
								</SelectItem>
							</SelectContent>
						</Select>

						{hasFilter && (
							<Button
								variant="ghost"
								onClick={() => {
									setSearchQuery("");
									setSelectedCohort("all");
									setSelectedStatus("all");
								}}
								className="h-11 justify-self-start px-3 text-sm text-slate-600 hover:text-slate-900 sm:h-10"
							>
								Reset filter
							</Button>
						)}
					</div>

					<p className="text-xs text-slate-500">
						Menampilkan {filteredData.length} dari {totalStudents} mahasiswa.
					</p>
				</div>

				{filteredData.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500 sm:px-6">
						{emptyText}
					</p>
				) : (
					<>
						{/* Mobile: daftar satu kolom */}
						<ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden [&>li:nth-child(even)]:bg-(--row-stripe)">
							{paginatedData.map((s: any) => (
								<li key={s.student.id} className="space-y-2 px-4 py-4">
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0">
											{renderName(s)}
											<p className="mt-0.5 text-sm text-slate-500">
												{[s.student.nim || "Belum ada NIM", cohortText(s)]
													.filter(Boolean)
													.join(" · ")}
											</p>
										</div>
										<div className="shrink-0">{renderStatus(s.pa)}</div>
									</div>
									{renderWarnings(s)}
									<div className="flex items-center gap-4">
										{renderProgress(s.pa)}
										{renderWhatsApp(s)}
									</div>
									{renderPeriksa(s, "w-full")}
								</li>
							))}
						</ul>

						{/* Desktop: tabel */}
						<div className="hidden overflow-x-auto md:block">
							<Table>
								<TableHeader>
									<TableRow className="border-slate-200">
										<TableHead className="min-w-56 pl-6 text-xs font-semibold text-slate-600">
											Mahasiswa
										</TableHead>
										<TableHead className="min-w-40 text-xs font-semibold text-slate-600">
											Peminatan
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Indikator
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Status
										</TableHead>
										<TableHead className="pr-6 text-right text-xs font-semibold text-slate-600">
											<span className="sr-only">Aksi</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{paginatedData.map((s: any) => (
										<TableRow key={s.student.id} className="border-slate-100">
											<TableCell className="pl-6 align-top">
												{renderName(s)}
												<p className="mt-0.5 text-sm text-slate-500">
													{[s.student.nim || "Belum ada NIM", cohortText(s)]
														.filter(Boolean)
														.join(" · ")}
												</p>
												{renderWarnings(s)}
											</TableCell>
											<TableCell className="align-top">
												<PeminatanBadge
													subProgram={s.student.subProgram}
													destinationCountry={s.student.destinationCountry}
													program={s.student.program}
												/>
												{user?.role === "superadmin" && (
													<p className="mt-1 text-xs text-slate-500">
														PA:{" "}
														{paList.find((p) => p.id === s.student?.paId)
															?.fullName || "Belum Ditentukan"}
													</p>
												)}
												<div className="mt-0.5">{renderWhatsApp(s)}</div>
											</TableCell>
											<TableCell className="align-top">
												{renderProgress(s.pa)}
											</TableCell>
											<TableCell className="align-top pt-4">
												{renderStatus(s.pa)}
											</TableCell>
											<TableCell className="pr-6 align-top">
												{renderPeriksa(s, "sm:h-9")}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</>
				)}

				<TablePagination
					currentPage={currentPage}
					totalItems={filteredData.length}
					pageSize={pageSize}
					onPageChange={setCurrentPage}
					itemName="Mahasiswa PA"
				/>
			</section>
		</div>
	);
}
