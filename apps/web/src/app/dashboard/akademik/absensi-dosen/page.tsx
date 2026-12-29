"use client";

import { ChevronDown, Loader2, Search, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { hasRole, useAuthStore } from "@/store";

type MeetingDetail = {
	meetingId: number;
	meetingNumber: number;
	meetingLabel: string;
	meetingDate: string;
	sessionType: string;
	teachingStatus: string;
	isTeamTeaching: boolean;
	partnerDosenName: string | null;
	teachingNotes: string | null;
};

type CourseSummary = {
	courseId: number;
	courseCode: string;
	courseName: string;
	sks: number;
	rombel: string;
	cohort: number;
	roleDiMatkul: "Utama" | "Pendamping";
	totalSesi: number;
	sesiTeori: number;
	sesiPraktik: number;
	sesiSolo: number;
	sesiTeamTeaching: number;
	sesiDetail: MeetingDetail[];
};

type DosenItem = {
	dosenId: number;
	fullName: string;
	username: string;
	email: string | null;
	totalSesiMengajar: number;
	sesiTeori: number;
	sesiPraktik: number;
	sesiSolo: number;
	sesiTeamTeaching: number;
	totalJamEstimasi: number;
	mataKuliah: CourseSummary[];
};

type RekapResponse = {
	success: boolean;
	period: {
		type: "bulanan" | "semester";
		label: string;
		startDate: string;
		endDate: string;
		month?: number;
		year?: number;
		semester?: number;
	};
	summary: {
		totalDosenDitugaskan?: number;
		totalDosenAktif: number;
		totalSesiTerlaksana: number;
		totalSesiTeamTeaching: number;
		rataRataSesiPerDosen: number;
	};
	dosenList: DosenItem[];
};

const MONTHS = [
	{ value: 1, label: "Januari" },
	{ value: 2, label: "Februari" },
	{ value: 3, label: "Maret" },
	{ value: 4, label: "April" },
	{ value: 5, label: "Mei" },
	{ value: 6, label: "Juni" },
	{ value: 7, label: "Juli" },
	{ value: 8, label: "Agustus" },
	{ value: 9, label: "September" },
	{ value: 10, label: "Oktober" },
	{ value: 11, label: "November" },
	{ value: 12, label: "Desember" },
];

export default function MonitoringAbsensiDosenPage() {
	const { user, hasHydrated } = useAuthStore();
	const canView = hasRole(user, "superadmin", "akademik");
	const now = new Date();

	const [periodMode, setPeriodMode] = useState<"bulanan" | "semester">(
		"bulanan",
	);
	const [selectedMonth, setSelectedMonth] = useState<number>(
		now.getMonth() + 1,
	);
	const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
	const [selectedSemester, setSelectedSemester] = useState<number>(
		now.getMonth() >= 7 ? 1 : 2,
	);
	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedDosenFilter, setSelectedDosenFilter] = useState<string>("all");
	const [searchQuery, setSearchQuery] = useState("");

	const [isLoading, setIsLoading] = useState(false);
	const [rekapData, setRekapData] = useState<RekapResponse | null>(null);

	// Modal detail per dosen
	const [selectedDosenDetail, setSelectedDosenDetail] =
		useState<DosenItem | null>(null);
	const [isDetailOpen, setIsDetailOpen] = useState(false);
	const [expandedCourseIds, setExpandedCourseIds] = useState<
		Record<number, boolean>
	>({});

	const toggleCourseExpand = (courseId: number) => {
		setExpandedCourseIds((prev) => ({
			...prev,
			[courseId]: !prev[courseId],
		}));
	};

	const fetchApi = async (url: string) => {
		const token = getToken();
		const headers: HeadersInit = { "Content-Type": "application/json" };
		if (token) headers["Authorization"] = `Bearer ${token}`;
		const res = await fetch(`${API_URL}${url}`, { headers });
		return res;
	};

	const fetchRekap = async () => {
		setIsLoading(true);
		try {
			let endpoint = "";
			const params = new URLSearchParams();

			if (periodMode === "bulanan") {
				endpoint = "/courses/rekap-dosen/bulanan";
				params.append("month", selectedMonth.toString());
				params.append("year", selectedYear.toString());
			} else {
				endpoint = "/courses/rekap-dosen/semester";
				params.append("semester", selectedSemester.toString());
				params.append("year", selectedYear.toString());
			}

			if (selectedCohort !== "all") {
				params.append("cohort", selectedCohort);
			}

			if (selectedDosenFilter !== "all") {
				params.append("dosenId", selectedDosenFilter);
			}

			const res = await fetchApi(`${endpoint}?${params.toString()}`);
			const json = await res.json();
			if (res.ok && json.success) {
				setRekapData(json);
			} else {
				toast.error(json.message || "Gagal memuat rekap absensi dosen");
			}
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan koneksi sistem");
		} finally {
			setIsLoading(false);
		}
	};

	// Initial data loading
	useEffect(() => {
		if (hasHydrated && user && canView) {
			fetchRekap();
		}
	}, [
		hasHydrated,
		user,
		canView,
		periodMode,
		selectedMonth,
		selectedYear,
		selectedSemester,
		selectedCohort,
		selectedDosenFilter,
	]);

	// Listen for attendance updates from other tabs
	useEffect(() => {
		const handleSync = () => {
			fetchRekap();
		};
		window.addEventListener("attendance-updated", handleSync);
		return () => {
			window.removeEventListener("attendance-updated", handleSync);
		};
	}, []);

	// Filter search by lecturer name or course name
	const filteredDosenList = useMemo(() => {
		if (!rekapData?.dosenList) return [];
		if (!searchQuery.trim()) return rekapData.dosenList;

		const q = searchQuery.toLowerCase().trim();
		return rekapData.dosenList.filter((d) => {
			const nameMatch = d.fullName?.toLowerCase().includes(q);
			const courseMatch = d.mataKuliah.some(
				(mk) =>
					mk.courseName.toLowerCase().includes(q) ||
					mk.courseCode.toLowerCase().includes(q),
			);
			return nameMatch || courseMatch;
		});
	}, [rekapData, searchQuery]);

	// Ekspor CSV honorarium & presensi

	const openDetail = (dosen: DosenItem) => {
		setSelectedDosenDetail(dosen);
		if (dosen.mataKuliah.length === 1) {
			setExpandedCourseIds({ [dosen.mataKuliah[0].courseId]: true });
		} else {
			setExpandedCourseIds({});
		}
		setIsDetailOpen(true);
	};

	const formatDate = (value: string) =>
		value
			? new Date(value).toLocaleDateString("id-ID", {
					day: "numeric",
					month: "short",
					year: "numeric",
				})
			: "-";

	const fieldLabel = "text-xs font-medium text-slate-600";
	const fieldTrigger = "h-11 w-full bg-white text-sm sm:h-9";

	if (!hasHydrated) return null;

	if (!canView) {
		return (
			<div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
				<div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-4">
					<ShieldAlert className="w-8 h-8" />
				</div>
				<h2 className="text-xl font-bold text-slate-800 mb-2">Akses Ditolak</h2>
				<p className="text-sm text-slate-500 max-w-md mb-6">
					Halaman Rekap Presensi Dosen hanya dapat diakses oleh Akademik dan
					Superadmin.
				</p>
				<Link href="/dashboard">
					<Button variant="outline">Kembali ke Dashboard</Button>
				</Link>
			</div>
		);
	}

	return (
		<div className="space-y-6 pb-12">
			<header className="min-w-0">
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
					Rekap Presensi Dosen
				</h1>
				<p className="mt-1 text-sm text-slate-500">
					Beban mengajar dan sesi yang terlaksana per dosen.
				</p>
			</header>

			<section className="rounded-xl border border-slate-200 bg-white">
				{/* Filter */}
				<div className="space-y-4 p-4 sm:p-6">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<Tabs
							value={periodMode}
							onValueChange={(val: any) => setPeriodMode(val)}
						>
							<TabsList className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-fit">
								<TabsTrigger
									value="bulanan"
									className="min-h-11 px-4 text-sm sm:min-h-0"
								>
									Bulanan
								</TabsTrigger>
								<TabsTrigger
									value="semester"
									className="min-h-11 px-4 text-sm sm:min-h-0"
								>
									Semester
								</TabsTrigger>
							</TabsList>
						</Tabs>

						<div className="relative w-full lg:w-72">
							<Search
								className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
								aria-hidden="true"
							/>
							<Input
								id="searchDosen"
								type="search"
								aria-label="Cari nama dosen atau mata kuliah"
								placeholder="Cari dosen atau mata kuliah"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className="h-11 pl-9 text-sm sm:h-9"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
						{periodMode === "bulanan" && (
							<div className="space-y-1.5">
								<Label htmlFor="filterBulan" className={fieldLabel}>
									Bulan
								</Label>
								<Select
									value={selectedMonth.toString()}
									onValueChange={(val) => setSelectedMonth(Number(val))}
								>
									<SelectTrigger id="filterBulan" className={fieldTrigger}>
										<SelectValue placeholder="Pilih Bulan">
											{MONTHS.find((m) => m.value === selectedMonth)?.label ||
												"Pilih Bulan"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{MONTHS.map((m) => (
											<SelectItem key={m.value} value={m.value.toString()}>
												{m.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						)}

						{periodMode === "semester" && (
							<div className="space-y-1.5">
								<Label htmlFor="filterSemester" className={fieldLabel}>
									Semester
								</Label>
								<Select
									value={selectedSemester.toString()}
									onValueChange={(val) => setSelectedSemester(Number(val))}
								>
									<SelectTrigger id="filterSemester" className={fieldTrigger}>
										<SelectValue placeholder="Pilih Semester">
											{selectedSemester === 1
												? "Semester Ganjil (Agu - Jan)"
												: "Semester Genap (Feb - Jul)"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="1">
											Semester Ganjil (Agu - Jan)
										</SelectItem>
										<SelectItem value="2">
											Semester Genap (Feb - Jul)
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
						)}

						<div className="space-y-1.5">
							<Label htmlFor="filterTahun" className={fieldLabel}>
								Tahun
							</Label>
							<Select
								value={selectedYear.toString()}
								onValueChange={(val) => setSelectedYear(Number(val))}
							>
								<SelectTrigger id="filterTahun" className={fieldTrigger}>
									<SelectValue placeholder="Pilih Tahun">
										{selectedYear}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{[2024, 2025, 2026, 2027].map((yr) => (
										<SelectItem key={yr} value={yr.toString()}>
											{yr}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<Label htmlFor="filterAngkatan" className={fieldLabel}>
								Angkatan
							</Label>
							<Select
								value={selectedCohort}
								onValueChange={(val: any) => setSelectedCohort(val || "all")}
							>
								<SelectTrigger id="filterAngkatan" className={fieldTrigger}>
									<SelectValue placeholder="Semua Angkatan">
										{selectedCohort === "all"
											? "Semua Angkatan"
											: `Angkatan ${selectedCohort}`}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Angkatan</SelectItem>
									<SelectItem value="2024">Angkatan 2024</SelectItem>
									<SelectItem value="2025">Angkatan 2025</SelectItem>
									<SelectItem value="2026">Angkatan 2026</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<Label htmlFor="filterDosen" className={fieldLabel}>
								Dosen
							</Label>
							<Select
								value={selectedDosenFilter}
								onValueChange={(val: any) =>
									setSelectedDosenFilter(val || "all")
								}
							>
								<SelectTrigger id="filterDosen" className={fieldTrigger}>
									<SelectValue placeholder="Semua Dosen">
										<span className="truncate">
											{selectedDosenFilter === "all"
												? "Semua Dosen"
												: rekapData?.dosenList?.find(
														(d) => d.dosenId.toString() === selectedDosenFilter,
													)?.fullName || "Pilih Dosen"}
										</span>
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">
										Semua Dosen ({rekapData?.dosenList?.length || 0})
									</SelectItem>
									{rekapData?.dosenList?.map((d) => (
										<SelectItem key={d.dosenId} value={d.dosenId.toString()}>
											{d.fullName} ({d.totalSesiMengajar} Sesi)
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
				</div>

				{/* Rekap per dosen */}
				<div className="flex items-baseline justify-between gap-3 border-t border-slate-100 px-4 pt-5 pb-3 sm:px-6">
					<h2 className="text-base font-semibold text-slate-900">
						Rekap per dosen
					</h2>
					<p className="text-xs text-slate-500 sm:text-sm">
						{rekapData?.period.label || "-"}
					</p>
				</div>

				{isLoading ? (
					<div
						className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500"
						role="status"
					>
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Memuat rekap…
					</div>
				) : filteredDosenList.length === 0 ? (
					<p className="px-4 py-12 text-center text-sm text-slate-500">
						Belum ada sesi mengajar pada periode ini.
					</p>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow className="hover:bg-transparent">
								<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
									Dosen
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 lg:table-cell">
									Teori
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 lg:table-cell">
									Praktik
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 lg:table-cell">
									Tunggal
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 lg:table-cell">
									Team Teaching
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 md:table-cell">
									Total sesi
								</TableHead>
								<TableHead className="hidden text-right text-xs font-semibold text-slate-600 md:table-cell">
									Estimasi jam
								</TableHead>
								<TableHead className="px-4 text-right text-xs font-semibold text-slate-600 sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filteredDosenList.map((dosen) => (
								<TableRow key={dosen.dosenId}>
									<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
										<p className="truncate text-sm font-semibold text-slate-900">
											{dosen.fullName}
										</p>
										<p className="mt-0.5 truncate text-xs text-slate-500">
											@{dosen.username} · {dosen.mataKuliah.length} MK
											<span className="md:hidden">
												{" "}
												· {dosen.totalSesiMengajar} sesi ·{" "}
												{dosen.totalJamEstimasi} jam
											</span>
										</p>
									</TableCell>
									<TableCell className="hidden text-right text-sm text-slate-600 tabular-nums lg:table-cell">
										{dosen.sesiTeori}
									</TableCell>
									<TableCell className="hidden text-right text-sm text-slate-600 tabular-nums lg:table-cell">
										{dosen.sesiPraktik}
									</TableCell>
									<TableCell className="hidden text-right text-sm text-slate-600 tabular-nums lg:table-cell">
										{dosen.sesiSolo}
									</TableCell>
									<TableCell className="hidden text-right text-sm text-slate-600 tabular-nums lg:table-cell">
										{dosen.sesiTeamTeaching}
									</TableCell>
									<TableCell className="hidden text-right text-sm font-semibold text-slate-900 tabular-nums md:table-cell">
										{dosen.totalSesiMengajar}
									</TableCell>
									<TableCell className="hidden text-right text-sm text-slate-700 tabular-nums md:table-cell">
										{dosen.totalJamEstimasi} jam
									</TableCell>
									<TableCell className="w-px px-4 text-right sm:px-6">
										<Button
											variant="outline"
											size="sm"
											className="h-11 px-4 sm:h-8"
											aria-label={`Lihat detail ${dosen.fullName}`}
											onClick={() => openDetail(dosen)}
										>
											Detail
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</section>

			{/* Dialog rincian sesi dosen */}
			<Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
				<DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
					<div className="shrink-0 border-b border-slate-100 px-4 py-4 pr-12 sm:px-6">
						<DialogTitle className="text-base font-semibold text-slate-900 sm:text-lg">
							{selectedDosenDetail?.fullName}
						</DialogTitle>
						<DialogDescription className="mt-0.5 text-xs text-slate-500 sm:text-sm">
							{rekapData?.period.label} ·{" "}
							{selectedDosenDetail?.totalSesiMengajar} sesi ·{" "}
							{selectedDosenDetail?.totalJamEstimasi} jam
						</DialogDescription>
					</div>

					<div className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
						<dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
							{[
								{ label: "Teori", value: selectedDosenDetail?.sesiTeori },
								{ label: "Praktik", value: selectedDosenDetail?.sesiPraktik },
								{ label: "Tunggal", value: selectedDosenDetail?.sesiSolo },
								{
									label: "Team Teaching",
									value: selectedDosenDetail?.sesiTeamTeaching,
								},
							].map((item) => (
								<div key={item.label}>
									<dt className="text-xs text-slate-500">{item.label}</dt>
									<dd className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
										{item.value ?? 0}
									</dd>
								</div>
							))}
						</dl>

						<div>
							<div className="mb-2 flex items-center justify-between gap-3">
								<h3 className="text-sm font-semibold text-slate-900">
									Mata kuliah ({selectedDosenDetail?.mataKuliah.length || 0})
								</h3>
								{selectedDosenDetail &&
									selectedDosenDetail.mataKuliah.length > 1 && (
										<Button
											variant="ghost"
											size="sm"
											className="h-11 sm:h-8"
											onClick={() => {
												const allExpanded =
													selectedDosenDetail.mataKuliah.every(
														(mk) => expandedCourseIds[mk.courseId],
													);
												const nextState: Record<number, boolean> = {};
												selectedDosenDetail.mataKuliah.forEach((mk) => {
													nextState[mk.courseId] = !allExpanded;
												});
												setExpandedCourseIds(nextState);
											}}
										>
											{selectedDosenDetail.mataKuliah.every(
												(mk) => expandedCourseIds[mk.courseId],
											)
												? "Tutup semua"
												: "Buka semua"}
										</Button>
									)}
							</div>

							{selectedDosenDetail?.mataKuliah.length === 0 ? (
								<p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
									Dosen ini belum memiliki penugasan mata kuliah aktif.
								</p>
							) : (
								<ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
									{selectedDosenDetail?.mataKuliah.map((mk) => {
										const isExpanded = Boolean(expandedCourseIds[mk.courseId]);
										return (
											<li key={mk.courseId}>
												<button
													type="button"
													aria-expanded={isExpanded}
													onClick={() => toggleCourseExpand(mk.courseId)}
													className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-inset"
												>
													<span className="min-w-0 flex-1">
														<span className="block text-sm font-medium break-words text-slate-900">
															{mk.courseCode} · {mk.courseName}
														</span>
														<span className="mt-0.5 block text-xs text-slate-500">
															{mk.rombel} · Angkatan {mk.cohort} · {mk.sks} SKS
															· {mk.roleDiMatkul}
														</span>
													</span>
													<span className="shrink-0 text-xs text-slate-600 tabular-nums">
														{mk.totalSesi} sesi
													</span>
													<ChevronDown
														aria-hidden="true"
														className={cn(
															"h-4 w-4 shrink-0 text-slate-400 transition-transform",
															isExpanded && "rotate-180",
														)}
													/>
												</button>

												{isExpanded &&
													(mk.sesiDetail.length === 0 ? (
														<p className="px-4 pb-4 text-sm text-slate-500">
															Belum ada pertemuan yang terlaksana pada periode
															ini.
														</p>
													) : (
														<div className="overflow-x-auto border-t border-slate-100">
															<Table className="text-xs">
																<TableHeader className="bg-slate-50">
																	<TableRow className="hover:bg-transparent">
																		<TableHead className="w-14 pl-4 font-semibold text-slate-600">
																			Sesi
																		</TableHead>
																		<TableHead className="min-w-36 font-semibold text-slate-600">
																			Pertemuan
																		</TableHead>
																		<TableHead className="min-w-24 font-semibold text-slate-600">
																			Tanggal
																		</TableHead>
																		<TableHead className="min-w-20 font-semibold text-slate-600">
																			Jenis
																		</TableHead>
																		<TableHead className="min-w-32 font-semibold text-slate-600">
																			Format
																		</TableHead>
																		<TableHead className="min-w-48 pr-4 font-semibold text-slate-600">
																			Jurnal
																		</TableHead>
																	</TableRow>
																</TableHeader>
																<TableBody>
																	{mk.sesiDetail.map((sesi) => (
																		<TableRow key={sesi.meetingId}>
																			<TableCell className="pl-4 font-medium text-slate-700">
																				P{sesi.meetingNumber}
																			</TableCell>
																			<TableCell className="max-w-[200px] whitespace-normal break-words text-slate-800">
																				{sesi.meetingLabel}
																			</TableCell>
																			<TableCell className="whitespace-nowrap text-slate-600">
																				{formatDate(sesi.meetingDate)}
																			</TableCell>
																			<TableCell className="capitalize text-slate-600">
																				{sesi.sessionType || "teori"}
																			</TableCell>
																			<TableCell className="whitespace-normal text-slate-600">
																				{sesi.isTeamTeaching ? (
																					<>
																						Team Teaching
																						{sesi.partnerDosenName && (
																							<span className="block text-[11px] text-slate-500">
																								Bersama {sesi.partnerDosenName}
																							</span>
																						)}
																					</>
																				) : (
																					"Tunggal"
																				)}
																			</TableCell>
																			<TableCell className="max-w-xs pr-4 whitespace-normal break-words text-slate-600">
																				{sesi.teachingNotes || "-"}
																			</TableCell>
																		</TableRow>
																	))}
																</TableBody>
															</Table>
														</div>
													))}
											</li>
										);
									})}
								</ul>
							)}
						</div>
					</div>

					<div className="flex shrink-0 justify-end border-t border-slate-100 px-4 py-3 sm:px-6">
						<Button
							variant="outline"
							className="h-11 w-full sm:h-9 sm:w-auto"
							onClick={() => setIsDetailOpen(false)}
						>
							Tutup
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
