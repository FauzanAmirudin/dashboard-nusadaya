"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Archive, HelpCircle, RotateCcw, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
	getAcademicYear,
	getCrmChecklist,
	getPmbChecklist,
} from "@/components/dashboards/evaluasi/accChecklist";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { StatItem } from "@/components/ui/StatItem";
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
import { useCrmRules } from "@/hooks/useCrmRules";
import { prefetchStudentDetail } from "@/hooks/useStudentsList";
import { calculateCohortFromYear } from "@/lib/cohort-generator";
import { calculateProgressStatus } from "@/utils/status";
import {
	formatWhatsAppUrl,
	getAcademicChecklist,
	getFinanceChecklist,
	getInternshipChecklist,
	getPaChecklist,
	type StudentData,
} from "./shared";

/** Tampilan per divisi (PMB, CRM, Akademik, Finance, Magang, PA, dst). */
export function DivisionStudentsView({
	data,
	user,
	role,
}: {
	data: StudentData[];
	user: any;
	role: string;
}) {
	const router = useRouter();
	const crmRules = useCrmRules();
	const queryClient = useQueryClient();
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedRombel, setSelectedRombel] = useState<string>("all");
	const [selectedStatus, setSelectedStatus] = useState<string>("all");
	const [currentPage, setCurrentPage] = useState(1);
	const pageSize = 20;

	// Filter data by PA assignment if user is role 'pa'
	const baseData = useMemo(() => {
		if (!data) return [];
		if (role === "pa" && user?.id) {
			return data.filter((s: any) => s.student?.paId === user.id);
		}
		return data;
	}, [data, role, user?.id]);

	// Cohorts derived strictly from student data
	const availableCohorts = useMemo(() => {
		const cohorts = new Set<string>();
		if (baseData && baseData.length > 0) {
			baseData.forEach((s: any) => {
				if (s.student?.cohort) cohorts.add(s.student.cohort.toString());
			});
		}
		return Array.from(cohorts).sort((a, b) => {
			const numA = Number(a);
			const numB = Number(b);
			if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numB - numA;
			return b.localeCompare(a);
		});
	}, [baseData]);

	// Rombels derived strictly from student data
	const availableRombels = useMemo(() => {
		const rombels = new Set<string>();
		if (baseData && baseData.length > 0) {
			baseData.forEach((s: any) => {
				if (s.student?.rombel) rombels.add(s.student.rombel.trim());
			});
		}
		if (rombels.size === 0) {
			rombels.add("Kelas A");
			rombels.add("Kelas B");
		}
		return Array.from(rombels).sort();
	}, [baseData]);

	// Role configuration: title, context tab, checklist resolver
	const config = useMemo(() => {
		switch (role) {
			case "pmb":
				return {
					title: "Daftar Mahasiswa - Divisi PMB",
					subtitle:
						"Menampilkan semua mahasiswa terdaftar dan progres berkas pendaftaran PMB.",
					context: "pmb",
					progressLabel: "Progress PMB (16)",
					getChecklist: (s: StudentData) => getPmbChecklist(s.pmb),
					getStatus: (s: StudentData) => s.pmb?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.pmb?.isAcc),
				};
			case "crm":
				return {
					title: "Daftar Mahasiswa - Divisi CRM",
					subtitle:
						"Menampilkan semua mahasiswa terdaftar dan progres konsultasi/monitoring CRM.",
					context: "crm",
					progressLabel: "Progress CRM",
					getChecklist: (s: StudentData) => getCrmChecklist(s.crm, crmRules),
					getStatus: (s: StudentData) => s.crm?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.crm?.isAcc),
				};
			case "finance":
				return {
					title: "Daftar Mahasiswa - Divisi Keuangan",
					subtitle:
						"Menampilkan semua mahasiswa terdaftar dan progres kewajiban pembayaran keuangan.",
					context: "finance",
					progressLabel: "Progress Bayar (4)",
					getChecklist: (s: StudentData) => getFinanceChecklist(s.finance),
					getStatus: (s: StudentData) => s.finance?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.finance?.isAcc),
				};
			case "magang":
				return {
					title: "Daftar Mahasiswa - Divisi Magang & Hublu",
					subtitle:
						"Menampilkan semua mahasiswa terdaftar dan progres kelengkapan dokumen keberangkatan magang.",
					context: "magang",
					progressLabel: "Progress Magang",
					getChecklist: (s: StudentData) => getInternshipChecklist(s),
					getStatus: (s: StudentData) =>
						s.internship?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.internship?.isAcc),
				};
			case "pa":
				return {
					title: "Daftar Mahasiswa Bimbingan PA",
					subtitle: `Menampilkan daftar mahasiswa bimbingan dari Pembimbing Akademik: ${user?.fullName || "Anda"}.`,
					context: "pa",
					progressLabel: "Progress PA (3)",
					getChecklist: (s: StudentData) => getPaChecklist(s.pa),
					getStatus: (s: StudentData) => s.pa?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.pa?.isAcc),
				};
			default:
				return {
					title: "Daftar Mahasiswa - Divisi Akademik",
					subtitle:
						"Menampilkan semua mahasiswa terdaftar dan progres evaluasi akademik serta presensi.",
					context: "akademik",
					progressLabel: "Progress Akademik (7)",
					getChecklist: (s: StudentData) => getAcademicChecklist(s),
					getStatus: (s: StudentData) =>
						s.academic?.status || "PERLU_PERHATIAN",
					getIsAcc: (s: StudentData) => Boolean(s.academic?.isAcc),
				};
		}
	}, [role, user?.fullName]);

	// Filter data by Cohort, Status, and Search
	const filteredData = useMemo(() => {
		return baseData.filter((s) => {
			const q = searchQuery.toLowerCase();
			const matchSearch =
				!q ||
				(s.student?.name || "").toLowerCase().includes(q) ||
				(s.student?.nim || "").toLowerCase().includes(q) ||
				(s.student?.phone || "").toLowerCase().includes(q) ||
				(s.student?.program || "").toLowerCase().includes(q);

			const matchCohort =
				selectedCohort === "all" ||
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort)));

			const checklist = config.getChecklist(s);
			const isAcc = config.getIsAcc(s);
			const studentStatus = calculateProgressStatus(
				checklist.completed,
				checklist.total,
				isAcc,
			);

			let matchStatus = true;
			if (selectedStatus === "acc") matchStatus = studentStatus === "ACC";
			if (selectedStatus === "aman") matchStatus = studentStatus === "AMAN";
			if (selectedStatus === "proses") matchStatus = studentStatus === "PROSES";
			if (selectedStatus === "butuh_perhatian")
				matchStatus = studentStatus === "BUTUH_PERHATIAN";
			const studentRombel = (s.student?.rombel || "Kelas A").trim();
			const matchRombel =
				selectedRombel === "all" ||
				studentRombel.toLowerCase() === selectedRombel.toLowerCase();

			return matchSearch && matchCohort && matchStatus && matchRombel;
		});
	}, [
		baseData,
		searchQuery,
		selectedCohort,
		selectedRombel,
		selectedStatus,
		config,
	]);

	// Reset page on filter changes
	useEffect(() => {
		setCurrentPage(1);
	}, [selectedCohort, selectedRombel, selectedStatus, searchQuery]);

	const paginatedData = useMemo(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredData.slice(start, start + pageSize);
	}, [filteredData, currentPage]);

	// KPI Metrics based on baseData using 4 standardized categories
	const totalStudents = baseData.length;
	const countAcc = baseData.filter((s) => {
		const cl = config.getChecklist(s);
		return (
			calculateProgressStatus(cl.completed, cl.total, config.getIsAcc(s)) ===
			"ACC"
		);
	}).length;
	const countAman = baseData.filter((s) => {
		const cl = config.getChecklist(s);
		return (
			calculateProgressStatus(cl.completed, cl.total, config.getIsAcc(s)) ===
			"AMAN"
		);
	}).length;
	const countProses = baseData.filter((s) => {
		const cl = config.getChecklist(s);
		return (
			calculateProgressStatus(cl.completed, cl.total, config.getIsAcc(s)) ===
			"PROSES"
		);
	}).length;
	const countPerhatian = baseData.filter((s) => {
		const cl = config.getChecklist(s);
		return (
			calculateProgressStatus(cl.completed, cl.total, config.getIsAcc(s)) ===
			"BUTUH_PERHATIAN"
		);
	}).length;

	return (
		<div className="space-y-6 pb-12">
			{/* Header */}
			<div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
				<div>
					<div className="flex items-center gap-3">
						<div>
							<div className="flex items-center gap-2">
								<h1 className="text-xl sm:text-2xl font-bold text-slate-900">
									{config.title}
								</h1>
								{role === "pa" && (
									<Badge className="bg-teal-50 text-teal-700 border-teal-200 text-xs">
										Bimbingan Anda
									</Badge>
								)}
							</div>
							<p className="text-slate-500 text-xs sm:text-sm mt-0.5">
								{config.subtitle}
							</p>
						</div>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-2.5">
					{role === "pmb" && (
						<>
							<Link href="/dashboard/students/archive">
								<Button
									variant="outline"
									size="sm"
									className="border-slate-200 text-slate-700 hover:bg-slate-50 text-xs gap-1.5 h-9 font-medium"
								>
									<Archive className="w-3.5 h-3.5 text-slate-500" />
									Lihat Arsip
								</Button>
							</Link>
							<Link href="/dashboard/students/add">
								<Button
									size="sm"
									className="h-11 sm:h-10 bg-[#0517B0] text-sm font-semibold text-white hover:bg-[#0517B0]/90"
								>
									<UserPlus className="w-3.5 h-3.5" />
									Tambah Mahasiswa
								</Button>
							</Link>
						</>
					)}
				</div>
			</div>

			{/* KPI Summary Cards (5 Standardized Categories) */}
			<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
				<StatItem label="Total Mahasiswa" value={totalStudents} />
				<StatItem label="Sudah ACC Divisi" value={countAcc} />
				<StatItem label="Status Aman" value={countAman} />
				<StatItem label="Berproses" value={countProses} />
				<StatItem
					label="Butuh Perhatian"
					value={countPerhatian}
					className="col-span-2 sm:col-span-1"
				/>
			</div>

			{/* Main Table Card */}
			<Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
				<CardHeader className="border-b border-slate-200 bg-slate-50/70 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
					<div>
						<CardTitle className="text-slate-900 text-base font-semibold">
							Daftar Mahasiswa Terdaftar
						</CardTitle>
						<p className="text-xs text-slate-500 mt-0.5">
							Menampilkan {filteredData.length} dari {totalStudents} mahasiswa.
						</p>
					</div>

					{/* Filters & Search */}
					<div className="flex flex-wrap items-center gap-2.5">
						<div className="relative w-full sm:w-60">
							<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
							<Input
								placeholder="Cari NIM, Nama, No HP..."
								className="pl-9 h-11 sm:h-10 text-base sm:text-sm bg-white border-slate-200"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
							/>
						</div>

						<Select
							value={selectedCohort}
							onValueChange={(val) => setSelectedCohort(val || "all")}
						>
							<SelectTrigger className="w-full sm:w-[130px] h-11 sm:h-10 text-base sm:text-sm bg-white border-slate-200">
								<SelectValue placeholder="Angkatan">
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
							value={selectedRombel}
							onValueChange={(val) => setSelectedRombel(val || "all")}
						>
							<SelectTrigger className="w-full sm:w-[130px] h-11 sm:h-10 text-base sm:text-sm bg-white border-slate-200">
								<SelectValue placeholder="Rombel">
									{selectedRombel === "all" ? "Semua Rombel" : selectedRombel}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Rombel</SelectItem>
								{availableRombels.map((rombel) => (
									<SelectItem key={rombel} value={rombel}>
										{rombel}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<Select
							value={selectedStatus}
							onValueChange={(val) => setSelectedStatus(val || "all")}
						>
							<SelectTrigger className="w-full sm:w-[155px] h-11 sm:h-10 text-base sm:text-sm bg-white border-slate-200">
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
								<SelectItem value="acc">Sudah ACC</SelectItem>
								<SelectItem value="aman">Aman</SelectItem>
								<SelectItem value="proses">Berproses</SelectItem>
								<SelectItem value="butuh_perhatian">Butuh Perhatian</SelectItem>
							</SelectContent>
						</Select>

						{/* Reset Button Inline */}
						{(searchQuery.trim() !== "" ||
							selectedCohort !== "all" ||
							selectedRombel !== "all" ||
							selectedStatus !== "all") && (
							<Button
								variant="outline"
								size="sm"
								onClick={() => {
									setSearchQuery("");
									setSelectedCohort("all");
									setSelectedRombel("all");
									setSelectedStatus("all");
								}}
								className="h-9 px-3 text-xs border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 gap-1.5 font-medium transition-colors"
							>
								<RotateCcw className="w-3.5 h-3.5 text-slate-500" />
								Reset
							</Button>
						)}
					</div>
				</CardHeader>

				<CardContent className="p-0">
					<div className="overflow-x-auto">
						<Table>
							<TableHeader className="bg-slate-50 sticky top-0 z-10">
								<TableRow className="border-slate-200">
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs">
										Nama Mahasiswa & NIM
									</TableHead>
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs text-center w-32">
										Angkatan & Rombel
									</TableHead>
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs text-center w-32">
										Tahun Ajaran
									</TableHead>
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs min-w-[160px]">
										Peminatan
									</TableHead>
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs min-w-[140px]">
										No. WhatsApp
									</TableHead>
									<TableHead className="py-3.5 font-bold text-slate-700 text-xs text-center min-w-[180px]">
										{config.progressLabel} & Status
									</TableHead>
									<TableHead className="sticky right-0 z-10 bg-slate-50 py-3.5 font-bold text-slate-700 text-xs text-right pr-6 w-24">
										Aksi
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{paginatedData.map((s) => {
									const { items, completed, total, isDone } =
										config.getChecklist(s);
									const isAcc = config.getIsAcc(s);
									const studentStatus = calculateProgressStatus(
										completed,
										total,
										isAcc,
									);
									const waUrl = formatWhatsAppUrl(s.student?.phone);

									return (
										<TableRow
											key={s.student.id}
											className="border-slate-100 hover:bg-blue-50/40 transition-colors cursor-pointer"
											onMouseEnter={() =>
												prefetchStudentDetail(queryClient, s.student.id)
											}
										>
											<TableCell>
												<div className="font-bold text-slate-900 text-sm">
													{s.student.name}
												</div>
												<div className="flex items-center gap-1.5 mt-0.5">
													<span className="font-mono text-xs font-semibold text-slate-500">
														{s.student.nim || "Belum ada NIM"}
													</span>
													{s.student.nickname && (
														<span className="text-[11px] text-slate-400">
															({s.student.nickname})
														</span>
													)}
												</div>
											</TableCell>

											<TableCell className="text-center">
												<span className="block text-xs font-semibold text-slate-700">
													{s.student.cohort
														? `Angkatan ${s.student.cohort}`
														: "-"}
												</span>
												<span className="text-[11px] text-slate-500">
													{s.student.rombel || "Kelas A"}
												</span>
											</TableCell>

											<TableCell className="text-center font-medium text-xs text-slate-700">
												{getAcademicYear(s.student)}
											</TableCell>

											<TableCell>
												<PeminatanBadge
													subProgram={s.student.subProgram}
													destinationCountry={s.student.destinationCountry}
													program={s.student.program}
												/>
											</TableCell>

											<TableCell>
												{s.student?.phone ? (
													waUrl ? (
														<a
															href={waUrl}
															target="_blank"
															rel="noopener noreferrer"
															className="inline-flex min-h-11 items-center text-xs font-medium text-[#0517B0] hover:underline"
															title="Chat WhatsApp"
														>
															<span className="font-mono">
																{s.student.phone}
															</span>
														</a>
													) : (
														<span className="text-xs font-mono text-slate-700">
															{s.student.phone}
														</span>
													)
												) : (
													<span className="text-slate-400 text-xs italic">
														-
													</span>
												)}
											</TableCell>

											{/* Checklist Progress + Status Badge */}
											<TableCell className="text-center">
												<TooltipProvider>
													<Tooltip>
														<TooltipTrigger className="w-full cursor-pointer">
															<div className="flex flex-col items-center gap-1.5">
																<div className="flex items-center justify-between w-full text-[11px] font-bold text-slate-700 px-1">
																	<span>
																		{completed}/{total} Item
																	</span>
																	<PanelStatusBadge
																		status={studentStatus}
																		size="sm"
																		useShortLabel
																	/>
																</div>
																<div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
																	<div
																		className={`h-full rounded-full transition-all duration-300 ${
																			isAcc || isDone
																				? "bg-emerald-500"
																				: completed / total > 0.3
																					? "bg-amber-500"
																					: "bg-rose-500"
																		}`}
																		style={{
																			width: `${(completed / total) * 100}%`,
																		}}
																	/>
																</div>
															</div>
														</TooltipTrigger>
														<TooltipContent className="w-64 p-3.5 bg-slate-950 text-white rounded-xl shadow-md border border-slate-800 text-xs flex flex-col space-y-2 z-50">
															<div className="flex items-center justify-between border-b border-slate-800 pb-1.5 w-full">
																<span className="font-bold text-slate-100 text-xs">
																	Indikator Divisi:
																</span>
																<span className="text-[11px] font-mono text-emerald-400 font-bold">
																	{completed}/{total} Selesai
																</span>
															</div>
															<div className="flex flex-col space-y-1.5 w-full">
																{items.map((it) => (
																	<div
																		key={it.name}
																		className="flex items-center justify-between text-[11px] w-full"
																	>
																		<span className="text-slate-300 font-medium truncate max-w-[150px]">
																			{it.name}
																		</span>
																		<span
																			className={`font-semibold ${
																				it.done
																					? "text-emerald-400"
																					: "text-slate-500"
																			}`}
																		>
																			{it.done ? "✓ Selesai" : "Belum"}
																		</span>
																	</div>
																))}
															</div>
														</TooltipContent>
													</Tooltip>
												</TooltipProvider>
											</TableCell>

											{/* Action */}
											<TableCell className="sticky right-0 bg-white text-right pr-6">
												<div className="flex items-center justify-end gap-1.5">
													{role === "pmb" && (
														<Button
															size="sm"
															variant="outline"
															onClick={() =>
																router.push(
																	`/dashboard/students/${s.student.id}/profile`,
																)
															}
															className="h-11 sm:h-9 text-xs font-semibold text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 gap-1 px-2.5 cursor-pointer"
															title="Lihat & Edit Detail Profil Mahasiswa"
														>
															Lihat
														</Button>
													)}
													<Button
														size="sm"
														variant="outline"
														onClick={() =>
															router.push(
																`/dashboard/students/${s.student.id}?tab=${config.context}`,
															)
														}
														className="h-11 sm:h-9 border-[#0517B0] bg-[#0517B0] text-xs font-semibold text-white hover:bg-[#0517B0]/90 hover:text-white gap-1 px-3 cursor-pointer"
														title="Periksa Progres Divisi"
													>
														Periksa
													</Button>
												</div>
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>

						{filteredData.length === 0 && (
							<div className="text-center py-12 text-slate-500">
								<HelpCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
								<p className="text-sm font-semibold">
									Tidak ada data mahasiswa ditemukan.
								</p>
								<p className="text-xs text-slate-400 mt-0.5">
									Coba ubah kata kunci pencarian atau filter yang digunakan.
								</p>
							</div>
						)}

						<TablePagination
							currentPage={currentPage}
							totalItems={filteredData.length}
							pageSize={pageSize}
							onPageChange={setCurrentPage}
							itemName="Mahasiswa"
						/>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}
