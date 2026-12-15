"use client";

import {
	Loader2,
	MoreHorizontal,
	Plus,
	Printer,
	RotateCcw,
	Search,
	X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_ROMBEL_OPTIONS } from "@/constants/rooms";
import { api } from "@/lib/eden";
import { PrintableScheduleView } from "./PrintableScheduleView";
import { roomNames, useRooms } from "./rooms";

const DAYS_OF_WEEK = [
	"Senin",
	"Selasa",
	"Rabu",
	"Kamis",
	"Jumat",
	"Sabtu",
	"Minggu",
];

export function TabJadwalPraktikum({ canEdit }: { canEdit: boolean }) {
	const [schedules, setSchedules] = useState<any[]>([]);
	const [dosens, setDosens] = useState<any[]>([]);
	const [courses, setCourses] = useState<any[]>([]);
	const [registeredCohorts, setRegisteredCohorts] = useState<number[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	// Filters
	const [searchQuery, setSearchQuery] = useState("");
	const [cohortFilter, setCohortFilter] = useState("all");
	const [rombelFilter, setRombelFilter] = useState("all");
	const [dayFilter, setDayFilter] = useState("all");
	const [showFilters, setShowFilters] = useState(false); // ponsel: filter dilipat
	const [peminatanFilter, setPeminatanFilter] = useState("all");

	// Modal states
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingSchedule, setEditingSchedule] = useState<any>(null);
	const [deleteId, setDeleteId] = useState<number | null>(null);

	const fetchSchedules = async () => {
		setIsLoading(true);
		try {
			const query: any = {};
			if (cohortFilter !== "all") query.cohort = cohortFilter;
			if (rombelFilter !== "all") query.rombel = rombelFilter;
			if (dayFilter !== "all") query.dayOfWeek = dayFilter;

			const { data, error } = await (api as any).scheduling[
				"practicum-schedules"
			].get({
				$query: query,
			});
			if (!error && data?.success) {
				setSchedules(data.data || []);
			}
		} catch {
			toast.error("Gagal memuat jadwal praktikum");
		} finally {
			setIsLoading(false);
		}
	};

	const fetchDosens = async () => {
		try {
			const { data, error } = await (api as any).users.get({
				$query: { role: "dosen" },
			});
			if (!error && data?.data) {
				setDosens(data.data);
			}
		} catch (error) {
			console.error("Error fetching dosens:", error);
		}
	};

	const fetchCourses = async () => {
		try {
			const { data, error } = await (api as any).courses.get();
			if (!error && data?.success && Array.isArray(data.data)) {
				setCourses(data.data);
			}
		} catch (error) {
			console.error("Error fetching courses:", error);
		}
	};

	const fetchRegisteredCohorts = async () => {
		try {
			const res = await (api as any).students.cohorts.get();
			if (res.data?.success && Array.isArray(res.data.data)) {
				setRegisteredCohorts(res.data.data);
				return;
			}
			const summaryRes = await (api as any).dashboard.summary.get({
				$query: { archived: "false" },
			});
			if (summaryRes.data?.data?.cohorts) {
				setRegisteredCohorts(summaryRes.data.data.cohorts);
			}
		} catch (error) {
			console.error("Error fetching registered cohorts:", error);
		}
	};

	useEffect(() => {
		fetchDosens();
		fetchCourses();
		fetchRegisteredCohorts();
	}, []);

	useEffect(() => {
		fetchSchedules();
	}, [cohortFilter, rombelFilter, dayFilter]);

	// Extract unique cohort list dynamically from registered students, courses, and schedules
	const dynamicCohorts = useMemo(() => {
		const cohorts = new Set<string>();
		registeredCohorts.forEach((c) => cohorts.add(c.toString()));
		courses.forEach((c) => {
			if (c.cohort) cohorts.add(c.cohort.toString());
		});
		schedules.forEach((s) => {
			if (s.cohort) cohorts.add(s.cohort.toString());
		});
		if (cohorts.size === 0) {
			[16, 15, 14].forEach((c) => cohorts.add(c.toString()));
		}
		return Array.from(cohorts).sort((a, b) => Number(b) - Number(a));
	}, [registeredCohorts, courses, schedules]);

	// Extract unique rombel list dynamically
	const dynamicRombels = useMemo(() => {
		const rombels = new Set<string>(["Kelas A", "Kelas B"]);
		schedules.forEach((s) => {
			if (s.rombel) rombels.add(s.rombel);
		});
		return Array.from(rombels).sort();
	}, [schedules]);

	// Extract unique peminatan list dynamically from courses
	const availablePeminatans = useMemo(() => {
		const set = new Set<string>();
		courses.forEach((c) => {
			if (c.peminatan && c.peminatan.trim()) {
				set.add(c.peminatan.trim());
			}
		});
		return Array.from(set).sort();
	}, [courses]);

	// Client-side search and peminatan filter
	const filteredSchedules = useMemo(() => {
		return schedules.filter((s) => {
			if (searchQuery.trim()) {
				const q = searchQuery.toLowerCase();
				const match =
					s.subject?.toLowerCase().includes(q) ||
					s.room?.toLowerCase().includes(q) ||
					s.rombel?.toLowerCase().includes(q) ||
					s.dosen?.fullName?.toLowerCase().includes(q) ||
					s.dosen?.name?.toLowerCase().includes(q) ||
					s.dosenPendamping?.fullName?.toLowerCase().includes(q) ||
					s.dayOfWeek?.toLowerCase().includes(q);
				if (!match) return false;
			}

			if (peminatanFilter !== "all") {
				const matched = courses.find(
					(c) =>
						c.name.toLowerCase() === (s.subject || "").toLowerCase() ||
						`${c.code} - ${c.name}`.toLowerCase() ===
							(s.subject || "").toLowerCase(),
				);
				if (!matched || matched.peminatan !== peminatanFilter) {
					return false;
				}
			}

			return true;
		});
	}, [schedules, searchQuery, peminatanFilter, courses]);

	const handleDeleteConfirm = async () => {
		if (!deleteId) return;
		try {
			const { error } = await (api as any).scheduling["practicum-schedules"][
				deleteId.toString()
			].delete();
			if (!error) {
				toast.success("Jadwal praktikum berhasil dihapus");
				fetchSchedules();
			} else {
				toast.error("Gagal menghapus jadwal");
			}
		} catch {
			toast.error("Gagal menghapus jadwal");
		} finally {
			setDeleteId(null);
		}
	};

	const hasActiveFilters =
		searchQuery !== "" ||
		cohortFilter !== "all" ||
		rombelFilter !== "all" ||
		dayFilter !== "all" ||
		peminatanFilter !== "all";

	const resetFilters = () => {
		setSearchQuery("");
		setCohortFilter("all");
		setRombelFilter("all");
		setDayFilter("all");
		setPeminatanFilter("all");
	};

	const handlePrint = () => {
		const originalTitle = document.title;
		const nameParts: string[] = ["Jadwal Praktikum NusadayaAcademy"];
		if (cohortFilter !== "all") {
			nameParts.push(`Angkatan ${cohortFilter}`);
		}
		if (peminatanFilter !== "all") {
			nameParts.push(`Minat ${peminatanFilter}`);
		}
		if (rombelFilter !== "all") {
			nameParts.push(rombelFilter);
		}
		document.title = nameParts.join(" ");
		window.print();
		setTimeout(() => {
			document.title = originalTitle;
		}, 1000);
	};

	// Dikelompokkan per hari (Senin–...), lalu urut jam mulai
	const groupedSchedules = [
		...DAYS_OF_WEEK,
		...new Set(
			filteredSchedules
				.map((s: any) => s.dayOfWeek)
				.filter((d: string) => !DAYS_OF_WEEK.includes(d)),
		),
	]
		.map(
			(day) =>
				[
					day,
					filteredSchedules
						.filter((s: any) => s.dayOfWeek === day)
						.sort((a: any, b: any) =>
							(a.startTime || "").localeCompare(b.startTime || ""),
						),
				] as const,
		)
		.filter(([, items]) => items.length > 0);

	return (
		<>
			<div className="space-y-4 no-print print:hidden">
				{/* Main Card Container */}
				<div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
					{/* Top Action & Toolbar */}
					<div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col gap-4">
						<div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
							<div className="min-w-0">
								<h2 className="text-base font-semibold text-slate-900">
									Daftar Jadwal Praktikum{" "}
									<span className="text-sm font-normal text-slate-500">
										({filteredSchedules.length})
									</span>
								</h2>
								<p className="text-xs text-slate-500">
									Alokasi waktu praktikum kejuruan, lab bahasa, dan simulasi
									industri
								</p>
							</div>

							<div className="flex w-full gap-2 sm:w-auto">
								<Button
									variant="outline"
									onClick={handlePrint}
									aria-label="Cetak jadwal"
									className="h-11 shrink-0 rounded-xl border-slate-200 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:h-10"
								>
									<Printer className="w-4 h-4 sm:mr-1.5" />
									<span className="hidden sm:inline">Cetak Jadwal</span>
								</Button>

								{canEdit && (
									<Button
										onClick={() => {
											setEditingSchedule(null);
											setIsModalOpen(true);
										}}
										className="h-11 min-w-0 flex-1 rounded-xl bg-[#0517B0] px-3.5 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10 sm:flex-none"
									>
										<Plus className="w-4 h-4 mr-1.5" />
										Tambah Jadwal Praktikum
									</Button>
								)}
							</div>
						</div>

						{/* Search and Filters Bar */}
						<div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
							<div className="relative min-w-0 flex-1 sm:min-w-56">
								<Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
								<Input
									placeholder="Cari mata kuliah praktikum, instruktur, lab, rombel..."
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="pl-9 pr-8 h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200"
								/>
								{searchQuery && (
									<button
										type="button"
										onClick={() => setSearchQuery("")}
										className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
									>
										<X className="w-3.5 h-3.5" />
									</button>
								)}
							</div>
							<Button
								variant="outline"
								onClick={() => setShowFilters((v) => !v)}
								aria-expanded={showFilters}
								className="h-11 shrink-0 rounded-xl border-slate-200 px-3.5 text-sm font-semibold text-slate-700 md:hidden"
							>
								Filter
								{(cohortFilter !== "all" ? 1 : 0) +
									(rombelFilter !== "all" ? 1 : 0) +
									(peminatanFilter !== "all" ? 1 : 0) +
									(dayFilter !== "all" ? 1 : 0) >
								0
									? ` (${(cohortFilter !== "all" ? 1 : 0) + (rombelFilter !== "all" ? 1 : 0) + (peminatanFilter !== "all" ? 1 : 0) + (dayFilter !== "all" ? 1 : 0)})`
									: ""}
							</Button>

							<div
								className={`${showFilters ? "block" : "hidden"} w-full sm:w-40 md:block`}
							>
								<Select
									value={cohortFilter}
									onValueChange={(val) => setCohortFilter(val || "all")}
								>
									<SelectTrigger className="h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200">
										<SelectValue placeholder="Semua Angkatan">
											{cohortFilter === "all"
												? "Semua Angkatan"
												: `Angkatan ${cohortFilter}`}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">Semua Angkatan</SelectItem>
										{dynamicCohorts.map((cohort) => (
											<SelectItem key={cohort} value={cohort}>
												Angkatan {cohort}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div
								className={`${showFilters ? "block" : "hidden"} w-full sm:w-40 md:block`}
							>
								<Select
									value={rombelFilter}
									onValueChange={(val) => setRombelFilter(val || "all")}
								>
									<SelectTrigger className="h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200">
										<SelectValue placeholder="Semua Rombel">
											{rombelFilter === "all" ? "Semua Rombel" : rombelFilter}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">Semua Rombel</SelectItem>
										{dynamicRombels.map((rombel) => (
											<SelectItem key={rombel} value={rombel}>
												{rombel}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							{/* Filter Peminatan */}
							{availablePeminatans.length > 0 && (
								<div
									className={`${showFilters ? "block" : "hidden"} w-full sm:w-40 md:block`}
								>
									<Select
										value={peminatanFilter}
										onValueChange={(val) => setPeminatanFilter(val || "all")}
									>
										<SelectTrigger className="h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200">
											<SelectValue placeholder="Semua Minat">
												{peminatanFilter === "all"
													? "Semua Minat"
													: peminatanFilter}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">Semua Minat</SelectItem>
											{availablePeminatans.map((p) => (
												<SelectItem key={p} value={p}>
													{p}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							)}

							<div
								className={`${showFilters ? "block" : "hidden"} w-full sm:w-36 md:block`}
							>
								<Select
									value={dayFilter}
									onValueChange={(val) => setDayFilter(val || "all")}
								>
									<SelectTrigger className="h-11 sm:h-10 text-base sm:text-sm rounded-xl bg-white border-slate-200">
										<SelectValue placeholder="Semua Hari">
											{dayFilter === "all" ? "Semua Hari" : dayFilter}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">Semua Hari</SelectItem>
										{DAYS_OF_WEEK.map((day) => (
											<SelectItem key={day} value={day}>
												{day}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							{hasActiveFilters && (
								<Button
									variant="ghost"
									size="sm"
									onClick={resetFilters}
									className="h-11 sm:h-10 px-2.5 text-xs text-slate-600 hover:text-slate-900 rounded-xl"
								>
									<RotateCcw className="w-3.5 h-3.5 mr-1" />
									Reset
								</Button>
							)}
						</div>
					</div>

					{/* Table Body */}
					<div className="p-0">
						{isLoading ? (
							<div className="flex flex-col items-center justify-center py-16 gap-3">
								<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
								<p className="text-xs text-slate-500 font-medium">
									Memuat jadwal praktikum...
								</p>
							</div>
						) : filteredSchedules.length === 0 ? (
							<div className="flex flex-col items-center justify-center py-16 text-center px-4">
								<p className="text-sm font-semibold text-slate-800">
									Tidak ada jadwal praktikum
								</p>
								<p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
									{hasActiveFilters
										? "Tidak ada jadwal praktikum yang cocok dengan kata kunci atau filter yang dipilih."
										: "Belum ada data jadwal praktikum yang ditambahkan."}
								</p>
								{hasActiveFilters ? (
									<Button
										variant="outline"
										size="sm"
										onClick={resetFilters}
										className="rounded-xl text-xs"
									>
										Reset Filter
									</Button>
								) : canEdit ? (
									<Button
										onClick={() => {
											setEditingSchedule(null);
											setIsModalOpen(true);
										}}
										className="h-11 rounded-xl bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10"
									>
										Tambah Jadwal Praktikum
									</Button>
								) : null}
							</div>
						) : (
							<>
								{/* Ponsel: daftar ringkas per hari (tabel hanya md ke atas) */}
								<div className="md:hidden">
									{groupedSchedules.map(([day, items]) => (
										<section key={day}>
											<h3 className="bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700">
												{day}{" "}
												<span className="font-normal text-slate-500">
													· {items.length} jadwal
												</span>
											</h3>
											<ul className="divide-y divide-slate-100">
												{items.map((s: any) => (
													<li
														key={s.id}
														className="flex items-start gap-3 px-4 py-3"
													>
														<div className="min-w-0 flex-1">
															<p className="text-xs tabular-nums text-slate-500">
																{s.startTime}–{s.endTime} · {s.room}
															</p>
															<p className="mt-0.5 line-clamp-2 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
																{s.subject}
															</p>
														</div>
														{canEdit && (
															<DropdownMenu>
																<DropdownMenuTrigger
																	aria-label={`Aksi untuk ${s.subject}`}
																	className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
																>
																	<MoreHorizontal className="h-4 w-4" />
																</DropdownMenuTrigger>
																<DropdownMenuContent align="end">
																	<DropdownMenuItem
																		onClick={() => {
																			setEditingSchedule(s);
																			setIsModalOpen(true);
																		}}
																	>
																		Edit
																	</DropdownMenuItem>
																	<DropdownMenuItem
																		className="text-red-600"
																		onClick={() => setDeleteId(s.id)}
																	>
																		Hapus jadwal
																	</DropdownMenuItem>
																</DropdownMenuContent>
															</DropdownMenu>
														)}
													</li>
												))}
											</ul>
										</section>
									))}
								</div>
								<div className="hidden overflow-x-auto md:block">
									<Table>
										<TableHeader className="bg-slate-50">
											<TableRow className="hover:bg-transparent">
												<TableHead className="w-28 pl-4 text-xs font-semibold text-slate-600 py-3 sm:pl-5">
													Jam
												</TableHead>
												<TableHead className="text-xs font-semibold text-slate-600 py-3">
													Mata kuliah
												</TableHead>
												<TableHead className="hidden lg:table-cell w-56 text-xs font-semibold text-slate-600 py-3">
													Dosen
												</TableHead>
												<TableHead className="hidden md:table-cell w-20 text-xs font-semibold text-slate-600 py-3">
													Kelas
												</TableHead>
												<TableHead className="hidden md:table-cell w-40 text-xs font-semibold text-slate-600 py-3">
													Ruangan
												</TableHead>
												{canEdit && (
													<TableHead className="sticky right-0 bg-slate-50 w-36 text-xs font-semibold text-slate-600 py-3 text-right pr-2 sm:pr-5">
														Aksi
													</TableHead>
												)}
											</TableRow>
										</TableHeader>
										{groupedSchedules.map(([day, items]) => (
											<TableBody key={day}>
												<TableRow className="bg-slate-50 hover:bg-slate-50">
													<TableCell
														colSpan={canEdit ? 6 : 5}
														className="pl-4 py-2 text-xs font-semibold text-slate-700 sm:pl-5"
													>
														{day}{" "}
														<span className="font-normal text-slate-500">
															· {items.length} jadwal
														</span>
													</TableCell>
												</TableRow>
												{items.map((s) => (
													<TableRow key={s.id}>
														<TableCell className="pl-4 py-3 text-xs font-medium tabular-nums text-slate-700 sm:pl-5">
															{s.startTime}–{s.endTime}
														</TableCell>
														<TableCell
															className="w-full max-w-0 py-3"
															title={[
																s.subject,
																s.dosenPendamping
																	? `Pendamping: ${s.dosenPendamping.fullName || s.dosenPendamping.name}`
																	: null,
																s.notes ? `Catatan: ${s.notes}` : null,
															]
																.filter(Boolean)
																.join("\n")}
														>
															<span className="block truncate text-sm font-medium text-slate-900">
																{s.subject}
															</span>
															<span className="block truncate text-xs text-slate-500 md:hidden">
																{s.room}
															</span>
														</TableCell>
														<TableCell className="hidden max-w-56 truncate py-3 text-xs text-slate-700 lg:table-cell">
															{s.dosen?.fullName || s.dosen?.name || "-"}
														</TableCell>
														<TableCell className="hidden py-3 text-xs text-slate-700 md:table-cell">
															{s.cohort} ·{" "}
															{(s.rombel || "Kelas A").replace(/^Kelas /, "")}
														</TableCell>
														<TableCell className="hidden max-w-40 truncate py-3 text-xs text-slate-700 md:table-cell">
															{s.room}
														</TableCell>
														{canEdit && (
															<TableCell className="sticky right-0 bg-white py-3 pr-2 text-right sm:pr-5">
																<div className="flex items-center justify-end gap-1.5">
																	<Button
																		variant="outline"
																		onClick={() => {
																			setEditingSchedule(s);
																			setIsModalOpen(true);
																		}}
																		className="h-11 px-3 text-xs font-semibold sm:h-9"
																	>
																		Edit
																	</Button>
																	<DropdownMenu>
																		<DropdownMenuTrigger
																			aria-label={`Aksi lain untuk ${s.subject}`}
																			className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 sm:h-9 sm:w-9"
																		>
																			<MoreHorizontal className="h-4 w-4" />
																		</DropdownMenuTrigger>
																		<DropdownMenuContent align="end">
																			<DropdownMenuItem
																				className="text-red-600"
																				onClick={() => setDeleteId(s.id)}
																			>
																				Hapus jadwal
																			</DropdownMenuItem>
																		</DropdownMenuContent>
																	</DropdownMenu>
																</div>
															</TableCell>
														)}
													</TableRow>
												))}
											</TableBody>
										))}
									</Table>
								</div>
							</>
						)}
					</div>
				</div>

				{/* Form Modal Dialog */}
				{isModalOpen && (
					<PracticumScheduleDialog
						dosens={dosens}
						courses={courses}
						cohortOptions={dynamicCohorts}
						schedule={editingSchedule}
						onClose={() => setIsModalOpen(false)}
						onSuccess={() => {
							setIsModalOpen(false);
							fetchSchedules();
						}}
					/>
				)}

				{/* Delete Confirmation Alert Dialog */}
				<AlertDialog
					open={deleteId !== null}
					onOpenChange={(open) => !open && setDeleteId(null)}
				>
					<AlertDialogContent className="rounded-2xl">
						<AlertDialogHeader>
							<AlertDialogTitle className="text-base font-bold text-slate-900">
								Hapus Jadwal Praktikum
							</AlertDialogTitle>
							<AlertDialogDescription className="text-xs text-slate-600">
								Apakah Anda yakin ingin menghapus jadwal sesi praktikum ini?
								Tindakan ini tidak dapat dibatalkan.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel className="rounded-xl text-xs">
								Batal
							</AlertDialogCancel>
							<AlertDialogAction
								onClick={handleDeleteConfirm}
								className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs"
							>
								Hapus Jadwal
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</div>

			<PrintableScheduleView
				title="JADWAL PRAKTIKUM & LABORATORIUM"
				schedules={filteredSchedules}
				cohortFilter={cohortFilter}
				rombelFilter={rombelFilter}
				dayFilter={dayFilter}
				peminatanFilter={peminatanFilter}
			/>
		</>
	);
}

function PracticumScheduleDialog({
	dosens,
	courses = [],
	cohortOptions = [],
	schedule,
	onClose,
	onSuccess,
}: {
	dosens: any[];
	courses?: any[];
	cohortOptions?: string[];
	schedule: any;
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [isSaving, setIsSaving] = useState(false);
	const [roomType, setRoomType] = useState<string>(schedule?.room || "");
	const { data: rooms = [] } = useRooms();
	const roomOptions = roomNames(rooms, ["lab", "kelas"], schedule?.room);

	// Determine matched course from registered courses
	const matchedCourse = courses.find(
		(c) =>
			c.name.toLowerCase() === (schedule?.subject || "").toLowerCase() ||
			`${c.code} - ${c.name}`.toLowerCase() ===
				(schedule?.subject || "").toLowerCase(),
	);

	const [selectedCourseId, setSelectedCourseId] = useState<string>(
		matchedCourse
			? matchedCourse.id.toString()
			: schedule?.subject
				? "custom"
				: "",
	);

	const [form, setForm] = useState({
		subject: schedule?.subject || "",
		dosenId: schedule?.dosenId?.toString() || "",
		dosenPendampingId: schedule?.dosenPendampingId
			? schedule.dosenPendampingId.toString()
			: schedule?.dosenPendamping?.id
				? schedule.dosenPendamping.id.toString()
				: "none",
		cohort:
			schedule?.cohort?.toString() ||
			(cohortOptions[0] ? cohortOptions[0].toString() : "16"),
		rombel: schedule?.rombel || "Kelas A",
		dayOfWeek: schedule?.dayOfWeek || "",
		startTime: schedule?.startTime || "",
		endTime: schedule?.endTime || "",
		notes: schedule?.notes || "",
	});

	const modalCohorts = useMemo(() => {
		const set = new Set<string>(cohortOptions.map(String));
		if (form.cohort) set.add(form.cohort.toString());
		if (schedule?.cohort) set.add(schedule.cohort.toString());
		if (set.size === 0) {
			[16, 15, 14].forEach((c) => set.add(c.toString()));
		}
		return Array.from(set).sort((a, b) => Number(b) - Number(a));
	}, [cohortOptions, form.cohort, schedule?.cohort]);

	const handleCourseSelect = (val: string | null) => {
		if (!val) return;
		setSelectedCourseId(val);
		if (val === "custom") return;
		const c = courses.find((item) => item.id.toString() === val);
		if (c) {
			setForm((prev) => ({
				...prev,
				subject: c.name,
				dosenId: c.dosenId ? c.dosenId.toString() : prev.dosenId,
				dosenPendampingId: c.dosenPendampingId
					? c.dosenPendampingId.toString()
					: c.dosenPendamping?.id
						? c.dosenPendamping.id.toString()
						: prev.dosenPendampingId,
				cohort: c.cohort ? c.cohort.toString() : prev.cohort,
				rombel: c.rombel || prev.rombel,
			}));
		}
	};

	const handleSave = async () => {
		const targetRoom = roomType.trim();

		if (
			!form.subject ||
			!form.cohort ||
			!targetRoom ||
			!form.rombel ||
			!form.dayOfWeek ||
			!form.startTime ||
			!form.endTime
		) {
			toast.error(
				"Mohon lengkapi data wajib (Mata Kuliah Praktik, Angkatan, Rombel, Ruangan/Lab, Hari, dan Waktu)",
			);
			return;
		}

		const dosenIdVal = form.dosenId ? parseInt(form.dosenId, 10) : undefined;
		const dosenPendampingIdVal =
			form.dosenPendampingId && form.dosenPendampingId !== "none"
				? parseInt(form.dosenPendampingId, 10)
				: null;

		if (
			dosenIdVal &&
			dosenPendampingIdVal &&
			dosenIdVal === dosenPendampingIdVal
		) {
			toast.error("Dosen pendamping tidak boleh sama dengan dosen utama");
			return;
		}

		setIsSaving(true);
		try {
			const payload = {
				...form,
				room: targetRoom,
				rombel: form.rombel.trim(),
				dosenId: dosenIdVal,
				dosenPendampingId: dosenPendampingIdVal,
			};

			let error;
			if (schedule?.id) {
				const res = await (api as any).scheduling["practicum-schedules"][
					schedule.id.toString()
				].patch(payload);
				error = res.error;
			} else {
				const res = await (api as any).scheduling["practicum-schedules"].post(
					payload,
				);
				error = res.error;
			}

			if (error) {
				const msg =
					typeof error.value === "object" && (error.value as any)?.message
						? (error.value as any).message
						: typeof error.value === "string"
							? error.value
							: "Terjadi kesalahan saat menyimpan jadwal praktikum";
				toast.error(msg);
				setIsSaving(false);
				return;
			}

			toast.success(
				schedule
					? "Jadwal praktikum diperbarui"
					: "Jadwal praktikum berhasil ditambahkan",
			);
			onSuccess();
		} catch (err: any) {
			toast.error(err?.message || "Terjadi kesalahan");
		} finally {
			setIsSaving(false);
		}
	};

	const extraOpen = Boolean(schedule?.dosenPendampingId || schedule?.notes);

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-2xl sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold text-slate-900">
						{schedule ? "Edit Jadwal Praktikum" : "Tambah Jadwal Praktikum"}
					</DialogTitle>
				</DialogHeader>

				<div className="space-y-5 py-2">
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Mata kuliah praktik <span className="text-rose-500">*</span>
						</Label>

						{courses.length > 0 ? (
							<Select
								value={selectedCourseId}
								onValueChange={(val) => handleCourseSelect(val || "")}
							>
								<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
									<SelectValue placeholder="-- Pilih Mata Kuliah Praktik --">
										{selectedCourseId
											? (() => {
													const c = courses.find(
														(item) => item.id.toString() === selectedCourseId,
													);
													return c
														? `${c.code ? `${c.code} · ` : ""}${c.name}`
														: form.subject || "Pilih Mata Kuliah Praktik";
												})()
											: form.subject || "Pilih Mata Kuliah Praktik"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="max-h-60">
									{courses.map((c) => (
										<SelectItem key={c.id} value={c.id.toString()}>
											<div className="flex items-center gap-1.5">
												{c.code && (
													<span className="font-mono font-bold text-slate-600">
														[{c.code}]
													</span>
												)}
												<span className="font-medium text-slate-900">
													{c.name}
												</span>
												<span className="text-[11px] text-slate-400">
													(Angk. {c.cohort} • {c.rombel || "Semua"} •{" "}
													{c.type === "praktik" ? "Praktik" : "Teori"})
												</span>
											</div>
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						) : (
							<Input
								value={form.subject}
								onChange={(e) => setForm({ ...form, subject: e.target.value })}
								placeholder="Contoh: Praktikum Simulasi Wawancara Kerja"
								className="h-11 rounded-xl text-sm sm:h-10"
							/>
						)}

						{selectedCourseId && selectedCourseId !== "custom" && (
							<p className="text-xs text-slate-500">
								Dosen, angkatan, dan rombel terisi otomatis.
							</p>
						)}
					</div>
					<div className="grid gap-4 sm:grid-cols-3">
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Hari <span className="text-rose-500">*</span>
							</Label>
							<Select
								value={form.dayOfWeek}
								onValueChange={(v) => setForm({ ...form, dayOfWeek: v || "" })}
							>
								<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
									<SelectValue placeholder="Pilih Hari" />
								</SelectTrigger>
								<SelectContent>
									{DAYS_OF_WEEK.map((day) => (
										<SelectItem key={day} value={day}>
											{day}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Jam mulai <span className="text-rose-500">*</span>
							</Label>
							<Input
								type="time"
								value={form.startTime}
								onChange={(e) =>
									setForm({ ...form, startTime: e.target.value })
								}
								className="h-11 rounded-xl text-sm sm:h-10"
							/>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Jam selesai <span className="text-rose-500">*</span>
							</Label>
							<Input
								type="time"
								value={form.endTime}
								onChange={(e) => setForm({ ...form, endTime: e.target.value })}
								className="h-11 rounded-xl text-sm sm:h-10"
							/>
						</div>
					</div>
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Ruangan / lab <span className="text-rose-500">*</span>
						</Label>
						<Select
							value={roomType}
							onValueChange={(val) => setRoomType(val || "")}
						>
							<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
								<SelectValue placeholder="Pilih Ruang / Lab" />
							</SelectTrigger>
							<SelectContent>
								{roomOptions.map((r) => (
									<SelectItem key={r} value={r}>
										{r}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{roomOptions.length === 0 && (
							<p className="text-xs text-slate-500">
								Belum ada ruangan. Tambahkan lewat tombol Kelola ruangan.
							</p>
						)}
					</div>
					<div className="grid gap-4 sm:grid-cols-3">
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Instruktur / dosen
							</Label>
							<Select
								value={form.dosenId}
								onValueChange={(v) => {
									const newDosenId = v || "";
									if (newDosenId === form.dosenPendampingId) {
										setForm({
											...form,
											dosenId: newDosenId,
											dosenPendampingId: "none",
										});
									} else {
										setForm({ ...form, dosenId: newDosenId });
									}
								}}
							>
								<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
									<SelectValue placeholder="Pilih Instruktur">
										{form.dosenId
											? dosens.find((d) => d.id.toString() === form.dosenId)
													?.fullName ||
												schedule?.dosen?.fullName ||
												"Memuat..."
											: undefined}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{dosens.map((d) => (
										<SelectItem key={d.id} value={d.id.toString()}>
											{d.fullName}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Angkatan <span className="text-rose-500">*</span>
							</Label>
							<Select
								value={form.cohort}
								onValueChange={(val) => setForm({ ...form, cohort: val || "" })}
							>
								<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
									<SelectValue placeholder="Pilih Angkatan">
										{form.cohort ? `Angkatan ${form.cohort}` : "Pilih Angkatan"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{modalCohorts.map((c) => (
										<SelectItem key={c} value={c}>
											Angkatan {c}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Rombel <span className="text-rose-500">*</span>
							</Label>
							<Input
								value={form.rombel}
								onChange={(e) => setForm({ ...form, rombel: e.target.value })}
								placeholder="Contoh: Kelas A, Kelas B, Gabungan..."
								className="h-11 rounded-xl text-sm sm:h-10"
							/>
							{/* Quick preset pills */}
							<div className="flex flex-wrap gap-1.5 pt-1">
								{DEFAULT_ROMBEL_OPTIONS.map((opt) => (
									<button
										key={opt}
										type="button"
										onClick={() => setForm({ ...form, rombel: opt })}
										className={`min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors ${
											form.rombel === opt
												? "bg-[#0517B0] text-white"
												: "bg-slate-100 text-slate-600 hover:bg-slate-200"
										}`}
									>
										{opt}
									</button>
								))}
							</div>
						</div>
					</div>
					<details open={extraOpen} className="border-t border-slate-100 pt-3">
						<summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium text-slate-700 hover:text-slate-900">
							Opsi tambahan
							<span className="ml-1.5 text-xs font-normal text-slate-500">
								(dosen pendamping, catatan)
							</span>
						</summary>
						<div className="mt-2 grid gap-4">
							<div className="space-y-1.5">
								<div className="flex items-center justify-between">
									<Label className="text-sm font-medium text-slate-700">
										Dosen pendamping
									</Label>
									{form.dosenPendampingId &&
										form.dosenPendampingId !== "none" && (
											<button
												type="button"
												onClick={() =>
													setForm({ ...form, dosenPendampingId: "none" })
												}
												className="text-[11px] text-slate-400 hover:text-rose-600 transition-colors"
											>
												Hapus
											</button>
										)}
								</div>
								<Select
									value={form.dosenPendampingId || "none"}
									onValueChange={(v) =>
										setForm({ ...form, dosenPendampingId: v || "none" })
									}
								>
									<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
										{form.dosenPendampingId &&
										form.dosenPendampingId !== "none" ? (
											(() => {
												const selected = dosens.find(
													(d) => d.id.toString() === form.dosenPendampingId,
												);
												return (
													<span className="text-slate-900">
														{selected?.fullName ||
															`Dosen #${form.dosenPendampingId}`}
													</span>
												);
											})()
										) : (
											<span className="text-slate-400">Tidak ada</span>
										)}
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="none">
											<span className="text-slate-500">Tidak ada</span>
										</SelectItem>
										{dosens
											.filter((d) => d.id.toString() !== form.dosenId)
											.map((d) => (
												<SelectItem key={d.id} value={d.id.toString()}>
													{d.fullName}
												</SelectItem>
											))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-1.5">
								<Label className="text-sm font-medium text-slate-700">
									Catatan
								</Label>
								<Textarea
									value={form.notes}
									onChange={(e) => setForm({ ...form, notes: e.target.value })}
									placeholder="Tambahkan instruksi peralatan lab atau informasi modul jika ada..."
									rows={2}
									className="text-sm rounded-xl resize-none"
								/>
							</div>
						</div>
					</details>
				</div>

				<DialogFooter className="gap-2 border-t border-slate-100 pt-4">
					<Button
						variant="outline"
						onClick={onClose}
						disabled={isSaving}
						className="h-11 rounded-xl text-sm sm:h-10"
					>
						Batal
					</Button>
					<Button
						onClick={handleSave}
						disabled={isSaving}
						className="h-11 rounded-xl bg-[#0517B0] text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10"
					>
						{isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
						Simpan jadwal
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
