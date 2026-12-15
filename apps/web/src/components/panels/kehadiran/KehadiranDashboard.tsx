"use client";

import { Loader2, Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API_URL, api, getToken } from "@/lib/eden";
import { TabAllServiceMatrix } from "./tabs/TabAllServiceMatrix";
import { TabKehadiranPiket } from "./tabs/TabKehadiranPiket";
import { TabPresensiKuliah } from "./tabs/TabPresensiKuliah";
import type { AllServiceStudentItem, KehadiranTabKey } from "./types";

interface KehadiranDashboardProps {
	defaultTab?: KehadiranTabKey;
}

export function KehadiranDashboard({
	defaultTab = "all-service",
}: KehadiranDashboardProps) {
	const router = useRouter();
	const searchParams = useSearchParams();

	const tabQuery = searchParams.get("tab") as KehadiranTabKey | null;
	const allowedTabs: KehadiranTabKey[] = ["all-service", "kuliah", "piket"];
	const initialTab: KehadiranTabKey =
		tabQuery && allowedTabs.includes(tabQuery) ? tabQuery : defaultTab;

	const [activeTab, setActiveTab] = useState<KehadiranTabKey>(initialTab);

	// Sync activeTab when URL query changes (e.g. browser back/forward or sidebar click)
	useEffect(() => {
		if (tabQuery && (allowedTabs as any).includes(tabQuery)) {
			setActiveTab(tabQuery);
		}
	}, [tabQuery]);

	const handleTabChange = (val: string) => {
		const newTab = val as KehadiranTabKey;
		setActiveTab(newTab);
		const current = new URLSearchParams(
			searchParams ? Array.from(searchParams.entries()) : [],
		);
		current.set("tab", newTab);
		const search = current.toString();
		const query = search ? `?${search}` : "";
		router.replace(`/dashboard/kehadiran${query}`, { scroll: false });
	};

	const [students, setStudents] = useState<any[]>([]);
	const [allServiceList, setAllServiceList] = useState<AllServiceStudentItem[]>(
		[],
	);
	const [isLoading, setIsLoading] = useState(true);
	const [isLoadingAllService, setIsLoadingAllService] = useState(true);
	const [cohortFilter, setCohortFilter] = useState<string>("all");
	const [rombelFilter, setRombelFilter] = useState<string>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [isExporting, setIsExporting] = useState(false);

	const fetchStudents = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			const { data, error } = await api.students.get({
				$query: { all: "true" },
			});
			if (!error && data?.data) {
				setStudents(data.data);
			} else if (!isSilent) {
				toast.error("Gagal memuat daftar mahasiswa");
			}
		} catch {
			if (!isSilent)
				toast.error("Terjadi kesalahan sistem saat memuat data mahasiswa");
		} finally {
			if (!isSilent) setIsLoading(false);
		}
	};

	const fetchAllServiceData = async (isSilent = false) => {
		if (!isSilent) setIsLoadingAllService(true);
		try {
			const token = getToken();
			const params = new URLSearchParams();
			if (cohortFilter !== "all") params.append("cohort", cohortFilter);
			if (rombelFilter !== "all") params.append("rombel", rombelFilter);
			if (searchQuery) params.append("search", searchQuery);

			const res = await fetch(
				`${API_URL}/attendance/all-service/summary?${params.toString()}`,
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			const json = await res.json();
			if (json.success) {
				setAllServiceList(json.data || []);
			}
		} catch {
			if (!isSilent) toast.error("Gagal memuat matriks All-Service");
		} finally {
			if (!isSilent) setIsLoadingAllService(false);
		}
	};

	useEffect(() => {
		fetchStudents();
	}, [activeTab]);

	useEffect(() => {
		fetchAllServiceData();
	}, [cohortFilter, rombelFilter, searchQuery]);

	// Auto-sync real-time listeners across dashboard tabs & window events
	useEffect(() => {
		const handleRealtimeSync = () => {
			fetchStudents(true);
			fetchAllServiceData(true);
		};

		window.addEventListener("academic-data-updated", handleRealtimeSync);
		window.addEventListener("attendance-updated", handleRealtimeSync);
		window.addEventListener("student-updated", handleRealtimeSync);
		window.addEventListener("course-updated", handleRealtimeSync);

		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				const type = msg.data?.type;
				if (
					type === "academic-data-updated" ||
					type === "attendance-updated" ||
					type === "student-updated" ||
					type === "course-updated"
				) {
					handleRealtimeSync();
				}
			};
		} catch {}

		const handleVisibilityOrFocus = () => {
			if (document.visibilityState === "visible") {
				handleRealtimeSync();
			}
		};
		document.addEventListener("visibilitychange", handleVisibilityOrFocus);
		window.addEventListener("focus", handleVisibilityOrFocus);

		return () => {
			window.removeEventListener("academic-data-updated", handleRealtimeSync);
			window.removeEventListener("attendance-updated", handleRealtimeSync);
			window.removeEventListener("student-updated", handleRealtimeSync);
			window.removeEventListener("course-updated", handleRealtimeSync);
			document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
			window.removeEventListener("focus", handleVisibilityOrFocus);
			if (bc) bc.close();
		};
	}, [cohortFilter, rombelFilter, searchQuery]);

	// Dynamic Cohort List from student data
	const availableCohorts = Array.from(
		new Set(
			students
				.map((item: any) => item.student?.cohort)
				.filter((c: any) => typeof c === "number" && !isNaN(c)),
		),
	).sort((a: any, b: any) => b - a);

	const filteredStudents = useMemo(() => {
		return students.filter((item: any) => {
			const s = item.student;
			if (!s) return false;
			if (cohortFilter !== "all" && s.cohort !== parseInt(cohortFilter, 10))
				return false;
			if (rombelFilter !== "all" && s.rombel !== rombelFilter) return false;
			if (searchQuery) {
				const query = searchQuery.toLowerCase();
				if (
					!s.name.toLowerCase().includes(query) &&
					!(s.nim && s.nim.toLowerCase().includes(query)) &&
					!(s.program && s.program.toLowerCase().includes(query)) &&
					!(s.subProgram && s.subProgram.toLowerCase().includes(query))
				) {
					return false;
				}
			}
			return true;
		});
	}, [students, cohortFilter, rombelFilter, searchQuery]);

	// Export Comprehensive All-Service Multi-Sheet Excel
	const handleExport = async () => {
		setIsExporting(true);
		try {
			// Sheet 1: Matriks All-Service Terpadu
			const dataAllService = allServiceList.map((item, idx) => ({
				No: idx + 1,
				NIM: item.nim,
				Nama: item.name,
				Angkatan: `Angkatan ${item.cohort}`,
				Rombel: item.rombel,
				Peminatan: item.subProgram || item.program,
				"Kuliah Hadir / Total": `${item.kuliah.presentCount} / ${item.kuliah.totalMeetings}`,
				"Kuliah Rate (%)": `${item.kuliah.rate}%`,
				"Piket Hadir / Total": `${item.piket.presentCount} / ${item.piket.totalSessions}`,
				"Piket Rate (%)": `${item.piket.rate}%`,
				"Indeks All-Service": `${item.allServiceScore}%`,
				"Status Kedisiplinan": item.allServiceStatus,
			}));

			// Sheet 2: Presensi Kuliah
			const dataPerkuliahan = filteredStudents.map((item: any) => {
				const s = item.student;
				const courses = item.courseGrades || [];
				let totalPertemuan = 0;
				let totalHadir = 0;
				courses.forEach((c: any) => {
					totalPertemuan += c.totalMeetings || 16;
					totalHadir += c.attendancePresent || 0;
				});
				const rate =
					totalPertemuan > 0
						? Math.round((totalHadir / totalPertemuan) * 100)
						: 100;
				return {
					NIM: s.nim || "-",
					Nama: s.name,
					Peminatan: s.subProgram || s.program || "-",
					"Dosen PA": s.paName || "-",
					Angkatan: `Angkatan ${s.cohort}`,
					"Total Pertemuan": totalPertemuan,
					"Total Hadir": totalHadir,
					"Persentase (%)": `${rate}%`,
				};
			});

			// Sheet 3: Piket Harian
			const dataPiket = filteredStudents.map((item: any) => {
				const s = item.student;
				const acad = item.academic || {};
				const rate =
					acad.attendancePiketTotal > 0
						? Math.round(
								(acad.attendancePiketPresent / acad.attendancePiketTotal) * 100,
							)
						: 100;
				return {
					NIM: s.nim || "-",
					Nama: s.name,
					Angkatan: `Angkatan ${s.cohort}`,
					"Total Sesi Piket": acad.attendancePiketTotal || 0,
					"Total Hadir Piket": acad.attendancePiketPresent || 0,
					"Persentase (%)": `${rate}%`,
				};
			});

			// Sheet 5: ODS & Pra-Magang
			const dataOds = filteredStudents.map((item: any) => {
				const s = item.student;
				const acad = item.academic || {};
				const rateOds =
					acad.attendanceOdsTotal > 0
						? Math.round(
								(acad.attendanceOdsPresent / acad.attendanceOdsTotal) * 100,
							)
						: 100;
				return {
					NIM: s.nim || "-",
					Nama: s.name,
					Angkatan: `Angkatan ${s.cohort}`,
					"Total Sesi ODS": acad.attendanceOdsTotal || 0,
					"Total Hadir ODS": acad.attendanceOdsPresent || 0,
					"Persentase ODS (%)": `${rateOds}%`,
				};
			});

			const XLSX = await import("xlsx");
			const wb = XLSX.utils.book_new();

			const wsAllService = XLSX.utils.json_to_sheet(dataAllService);
			const wsPerkuliahan = XLSX.utils.json_to_sheet(dataPerkuliahan);
			const wsPiket = XLSX.utils.json_to_sheet(dataPiket);
			const wsOds = XLSX.utils.json_to_sheet(dataOds);

			XLSX.utils.book_append_sheet(wb, wsAllService, "Matriks All-Service");
			XLSX.utils.book_append_sheet(wb, wsPerkuliahan, "Presensi Kuliah");
			XLSX.utils.book_append_sheet(wb, wsPiket, "Piket Harian");
			XLSX.utils.book_append_sheet(wb, wsOds, "ODS & Pra-Magang");

			const fileName = `Rekap_All_Service_Kehadiran_${cohortFilter === "all" ? "Semua_Angkatan" : `Angkatan_${cohortFilter}`}_${new Date().toISOString().split("T")[0]}.xlsx`;
			XLSX.writeFile(wb, fileName);
			toast.success(
				"Laporan All-Service Kehadiran multi-sheet berhasil diekspor!",
			);
		} catch {
			toast.error("Gagal mengekspor file Excel");
		} finally {
			setIsExporting(false);
		}
	};

	const hasActiveFilter =
		cohortFilter !== "all" || rombelFilter !== "all" || searchQuery !== "";

	const controlClass = "h-11 w-full bg-white text-sm sm:h-9";

	return (
		<div className="space-y-6 pb-12">
			<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Manajemen Kehadiran
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Rekap kehadiran kuliah dan piket per mahasiswa.
					</p>
				</div>
				<Button
					variant="outline"
					onClick={handleExport}
					disabled={isExporting}
					className="h-11 w-full shrink-0 gap-2 px-4 sm:h-9 sm:w-auto"
				>
					{isExporting && (
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					)}
					Export Excel
				</Button>
			</header>

			<Tabs
				value={activeTab}
				onValueChange={handleTabChange}
				className="w-full space-y-6"
			>
				<section className="rounded-xl border border-slate-200 bg-white">
					<div className="flex flex-col gap-3 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
						<TabsList className="grid h-auto w-full grid-cols-3 sm:inline-flex sm:w-fit">
							<TabsTrigger
								value="all-service"
								className="min-h-11 px-4 text-sm sm:min-h-0"
							>
								Semua
							</TabsTrigger>
							<TabsTrigger
								value="kuliah"
								className="min-h-11 px-4 text-sm sm:min-h-0"
							>
								Kuliah
							</TabsTrigger>
							<TabsTrigger
								value="piket"
								className="min-h-11 px-4 text-sm sm:min-h-0"
							>
								Piket
							</TabsTrigger>
						</TabsList>

						{(activeTab === "all-service" || activeTab === "kuliah") && (
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:max-w-2xl lg:flex-1 lg:items-center lg:justify-end">
								<Select
									value={cohortFilter}
									onValueChange={(v) => setCohortFilter(v || "all")}
								>
									<SelectTrigger
										aria-label="Filter angkatan"
										className={`${controlClass} lg:w-auto lg:min-w-40`}
									>
										<SelectValue placeholder="Angkatan">
											{cohortFilter === "all"
												? "Semua Angkatan"
												: `Angkatan ${cohortFilter}`}
										</SelectValue>
									</SelectTrigger>
									<SelectContent className="w-auto min-w-(--anchor-width)">
										<SelectItem value="all">Semua Angkatan</SelectItem>
										{availableCohorts.map((c: any) => (
											<SelectItem key={c} value={c.toString()}>
												Angkatan {c}
											</SelectItem>
										))}
									</SelectContent>
								</Select>

								<Select
									value={rombelFilter}
									onValueChange={(v) => setRombelFilter(v || "all")}
								>
									<SelectTrigger
										aria-label="Filter rombel"
										className={`${controlClass} lg:w-auto lg:min-w-40`}
									>
										<SelectValue placeholder="Rombel">
											{rombelFilter === "all" ? "Semua Rombel" : rombelFilter}
										</SelectValue>
									</SelectTrigger>
									<SelectContent className="w-auto min-w-(--anchor-width)">
										<SelectItem value="all">Semua Rombel</SelectItem>
										<SelectItem value="Kelas A">Kelas A</SelectItem>
										<SelectItem value="Kelas B">Kelas B</SelectItem>
									</SelectContent>
								</Select>

								<div className="relative sm:col-span-2 lg:w-60 lg:flex-none">
									<Search
										className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
										aria-hidden="true"
									/>
									<Input
										type="search"
										aria-label="Cari nama atau NIM"
										placeholder="Cari nama atau NIM"
										className="h-11 pr-10 pl-9 text-sm sm:h-9"
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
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

								{hasActiveFilter && (
									<Button
										variant="ghost"
										onClick={() => {
											setCohortFilter("all");
											setRombelFilter("all");
											setSearchQuery("");
										}}
										className="h-11 shrink-0 px-3 text-slate-600 sm:col-span-2 sm:h-9 lg:col-span-1"
									>
										Reset
									</Button>
								)}
							</div>
						)}
					</div>

					<TabsContent
						value="all-service"
						className="border-t border-slate-100 focus-visible:outline-hidden"
					>
						<TabAllServiceMatrix
							allServiceList={allServiceList}
							isLoading={isLoadingAllService}
						/>
					</TabsContent>

					<TabsContent
						value="kuliah"
						className="border-t border-slate-100 focus-visible:outline-hidden"
					>
						<TabPresensiKuliah
							students={filteredStudents}
							isLoading={isLoading}
						/>
					</TabsContent>
				</section>

				<TabsContent value="piket" className="focus-visible:outline-hidden">
					<TabKehadiranPiket />
				</TabsContent>
			</Tabs>
		</div>
	);
}
