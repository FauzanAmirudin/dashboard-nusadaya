"use client";

import {
	ChevronDown,
	Loader2,
	Lock,
	MoreHorizontal,
	Plus,
	RotateCcw,
	Search,
	X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { api } from "@/lib/eden";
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

export function TabJadwalPiket({ canEdit }: { canEdit: boolean }) {
	const [schedules, setSchedules] = useState<any[]>([]);
	const [students, setStudents] = useState<any[]>([]);
	// Piket memakai area piket dan lab (lab juga dibersihkan)
	const { data: rooms = [] } = useRooms();
	const [isLoading, setIsLoading] = useState(true);

	// Filters
	const [searchQuery, setSearchQuery] = useState("");
	const [cohortFilter, setCohortFilter] = useState("all");
	const [dayFilter, setDayFilter] = useState("all");
	const [showFilters, setShowFilters] = useState(false); // ponsel: filter dilipat

	// Modal states
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingSchedule, setEditingSchedule] = useState<any>(null);
	const [deleteId, setDeleteId] = useState<number | null>(null);

	const [registeredCohorts, setRegisteredCohorts] = useState<number[]>([]);

	const fetchSchedules = async () => {
		setIsLoading(true);
		try {
			const query: any = {};
			if (cohortFilter !== "all") query.cohort = cohortFilter;
			if (dayFilter !== "all") query.dayOfWeek = dayFilter;

			const { data, error } = await (api as any).scheduling[
				"duty-schedules"
			].get({
				$query: query,
			});
			if (!error && data?.success) {
				setSchedules(data.data || []);
			}
		} catch {
			toast.error("Gagal memuat jadwal piket");
		} finally {
			setIsLoading(false);
		}
	};

	const fetchStudents = async () => {
		try {
			const { data, error } = await api.students.get({
				$query: { all: "true" },
			});
			if (!error && data?.data) {
				setStudents(data.data.map((item: any) => item.student));
			}
		} catch (error) {
			console.error("Error fetching students:", error);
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
		fetchStudents();
		fetchRegisteredCohorts();
	}, []);

	useEffect(() => {
		fetchSchedules();
	}, [cohortFilter, dayFilter]);

	// Extract unique cohorts dynamically from registered cohorts, students, and schedules
	const dynamicCohorts = useMemo(() => {
		const cohorts = new Set<string>();
		registeredCohorts.forEach((c) => cohorts.add(c.toString()));
		students.forEach((s) => {
			if (s.cohort) cohorts.add(s.cohort.toString());
		});
		schedules.forEach((s) => {
			if (s.cohort) cohorts.add(s.cohort.toString());
		});
		if (cohorts.size === 0) {
			[17, 16, 15, 14].forEach((c) => cohorts.add(c.toString()));
		}
		return Array.from(cohorts).sort((a, b) => Number(b) - Number(a));
	}, [registeredCohorts, students, schedules]);

	// Filter schedules client side
	const filteredSchedules = useMemo(() => {
		if (!searchQuery.trim()) return schedules;
		const q = searchQuery.toLowerCase();
		return schedules.filter(
			(s) =>
				s.groupName?.toLowerCase().includes(q) ||
				s.room?.toLowerCase().includes(q) ||
				s.dayOfWeek?.toLowerCase().includes(q) ||
				(Array.isArray(s.members) &&
					s.members.some(
						(m: any) =>
							m.name?.toLowerCase().includes(q) || (m.nim && m.nim.includes(q)),
					)),
		);
	}, [schedules, searchQuery]);

	const handleDeleteConfirm = async () => {
		if (!deleteId) return;
		try {
			const { error } = await (api as any).scheduling["duty-schedules"][
				deleteId.toString()
			].delete();
			if (!error) {
				toast.success("Jadwal piket berhasil dihapus");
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
		searchQuery !== "" || cohortFilter !== "all" || dayFilter !== "all";

	const resetFilters = () => {
		setSearchQuery("");
		setCohortFilter("all");
		setDayFilter("all");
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
		<div className="space-y-4">
			{/* Main Card Container */}
			<div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
				{/* Top Action & Toolbar */}
				<div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col gap-4">
					<div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
						<div className="min-w-0">
							<h2 className="text-base font-semibold text-slate-900">
								Daftar Jadwal Piket Mahasiswa{" "}
								<span className="text-sm font-normal text-slate-500">
									({filteredSchedules.length})
								</span>
							</h2>
							<p className="text-xs text-slate-500">
								Pembagian kelompok piket kebersihan dan ketertiban area kampus
							</p>
						</div>

						{canEdit && (
							<div className="flex w-full gap-2 sm:w-auto">
								<Button
									onClick={() => {
										setEditingSchedule(null);
										setIsModalOpen(true);
									}}
									className="h-11 min-w-0 flex-1 rounded-xl bg-[#0517B0] px-3.5 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10 sm:flex-none"
								>
									<Plus className="w-4 h-4 mr-1.5" />
									Tambah Kelompok Piket
								</Button>
							</div>
						)}
					</div>

					{/* Search and Filters Bar */}
					<div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
						<div className="relative min-w-0 flex-1 sm:min-w-56">
							<Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
							<Input
								placeholder="Cari kelompok, nama mahasiswa, ruangan..."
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
								(dayFilter !== "all" ? 1 : 0) >
							0
								? ` (${(cohortFilter !== "all" ? 1 : 0) + (dayFilter !== "all" ? 1 : 0)})`
								: ""}
						</Button>

						<div
							className={`${showFilters ? "block" : "hidden"} w-full sm:w-[170px] md:block`}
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
								Memuat jadwal piket...
							</p>
						</div>
					) : filteredSchedules.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-16 text-center px-4">
							<p className="text-sm font-semibold text-slate-800">
								Tidak ada jadwal piket
							</p>
							<p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
								{hasActiveFilters
									? "Tidak ada kelompok piket yang cocok dengan kata kunci atau filter yang dipilih."
									: "Belum ada kelompok jadwal piket yang ditambahkan."}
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
									<Plus className="w-4 h-4 mr-1.5" />
									Tambah Kelompok Baru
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
															{s.startTime && s.endTime
																? `${s.startTime}–${s.endTime}`
																: "Sepanjang hari"}{" "}
															· {s.room}
															{Array.isArray(s.members) && s.members.length > 0
																? ` · ${s.members.length} orang`
																: ""}
														</p>
														<p className="mt-0.5 line-clamp-2 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
															{s.groupName}
														</p>
													</div>
													{canEdit && (
														<DropdownMenu>
															<DropdownMenuTrigger
																aria-label={`Aksi untuk ${s.groupName}`}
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
												Kelompok
											</TableHead>
											<TableHead className="hidden md:table-cell w-24 text-xs font-semibold text-slate-600 py-3">
												Angkatan
											</TableHead>
											<TableHead className="hidden md:table-cell w-28 text-xs font-semibold text-slate-600 py-3">
												Anggota
											</TableHead>
											<TableHead className="hidden lg:table-cell w-48 text-xs font-semibold text-slate-600 py-3">
												Area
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
														{s.startTime && s.endTime
															? `${s.startTime}–${s.endTime}`
															: "Sepanjang hari"}
													</TableCell>
													<TableCell
														className="w-full max-w-0 py-3"
														title={s.notes ? `Catatan: ${s.notes}` : undefined}
													>
														<span className="block truncate text-sm font-medium text-slate-900">
															{s.groupName}
														</span>
														<span className="block truncate text-xs text-slate-500 lg:hidden">
															{s.room}
														</span>
													</TableCell>
													<TableCell className="hidden py-3 text-xs text-slate-700 md:table-cell">
														{s.cohort}
													</TableCell>
													<TableCell
														className="hidden py-3 text-xs text-slate-700 md:table-cell"
														title={
															Array.isArray(s.members)
																? s.members.map((m: any) => m.name).join(", ")
																: undefined
														}
													>
														{Array.isArray(s.members) &&
														s.members.length > 0 ? (
															`${s.members.length} orang`
														) : (
															<span className="text-slate-400">Belum ada</span>
														)}
													</TableCell>
													<TableCell className="hidden max-w-48 truncate py-3 text-xs text-slate-700 lg:table-cell">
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
																		aria-label={`Aksi lain untuk ${s.groupName}`}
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
				<DutyScheduleDialog
					students={students}
					schedule={editingSchedule}
					existingSchedules={schedules}
					cohortOptions={dynamicCohorts}
					areas={roomNames(rooms, ["piket", "lab"])}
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
							Hapus Jadwal Piket
						</AlertDialogTitle>
						<AlertDialogDescription className="text-xs text-slate-600">
							Apakah Anda yakin ingin menghapus kelompok piket ini? Tindakan ini
							tidak dapat dibatalkan.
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
	);
}

function DutyScheduleDialog({
	students,
	schedule,
	existingSchedules = [],
	cohortOptions = [],
	areas,
	onClose,
	onSuccess,
}: {
	students: any[];
	schedule: any;
	existingSchedules?: any[];
	cohortOptions?: string[];
	areas: string[];
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [isSaving, setIsSaving] = useState(false);
	const [form, setForm] = useState({
		cohort: schedule?.cohort?.toString() || "",
		groupName: schedule?.groupName || "",
		room: schedule?.room || "",
		dayOfWeek: schedule?.dayOfWeek || "",
		startTime: schedule?.startTime || "",
		endTime: schedule?.endTime || "",
	});

	const modalCohorts = useMemo(() => {
		const set = new Set<string>(cohortOptions.map(String));
		if (form.cohort) set.add(form.cohort.toString());
		if (schedule?.cohort) set.add(schedule.cohort.toString());
		students.forEach((s) => {
			if (s.cohort) set.add(s.cohort.toString());
		});
		if (set.size === 0) {
			[17, 16, 15, 14].forEach((c) => set.add(c.toString()));
		}
		return Array.from(set).sort((a, b) => Number(b) - Number(a));
	}, [cohortOptions, form.cohort, schedule?.cohort, students]);

	const availableRooms = useMemo(() => {
		const rooms = new Set<string>(areas);
		if (schedule?.room && schedule.room.trim()) {
			rooms.add(schedule.room.trim());
		}
		existingSchedules.forEach((s) => {
			if (s.room && s.room.trim()) rooms.add(s.room.trim());
		});
		return Array.from(rooms);
	}, [existingSchedules, schedule?.room, areas]);

	const [selectedMembers, setSelectedMembers] = useState<any[]>(
		schedule?.members || [],
	);
	const [studentSearch, setStudentSearch] = useState("");
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const dropdownRef = useRef<HTMLDivElement>(null);

	// Handle click outside to close dropdown
	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			if (
				dropdownRef.current &&
				!dropdownRef.current.contains(event.target as Node)
			) {
				setIsDropdownOpen(false);
			}
		};
		document.addEventListener("mousedown", handleClickOutside);
		return () => document.removeEventListener("mousedown", handleClickOutside);
	}, []);

	// Build map of students who already have a duty schedule in other groups
	const assignedStudentsMap = useMemo(() => {
		const map = new Map<number, { groupName: string; dayOfWeek: string }>();
		if (!existingSchedules) return map;

		for (const sched of existingSchedules) {
			if (schedule?.id && sched.id === schedule.id) continue;

			if (Array.isArray(sched.members)) {
				for (const m of sched.members) {
					const memberId = m.id || m.studentId;
					if (memberId) {
						map.set(Number(memberId), {
							groupName: sched.groupName || "Kelompok Lain",
							dayOfWeek: sched.dayOfWeek || "-",
						});
					}
				}
			}
		}
		return map;
	}, [existingSchedules, schedule]);

	// Filter available students
	const availableStudents = useMemo(() => {
		return students.filter(
			(s) =>
				(form.cohort ? s.cohort === parseInt(form.cohort, 10) : true) &&
				!selectedMembers.find((m) => m.id === s.id) &&
				!assignedStudentsMap.has(s.id),
		);
	}, [students, form.cohort, selectedMembers, assignedStudentsMap]);

	const filteredStudents = useMemo(() => {
		if (!studentSearch.trim()) return availableStudents;
		const q = studentSearch.toLowerCase();
		return availableStudents.filter(
			(s) => s.name.toLowerCase().includes(q) || (s.nim && s.nim.includes(q)),
		);
	}, [availableStudents, studentSearch]);

	// If search query matches an already assigned student
	const alreadyAssignedSearchResults = useMemo(() => {
		if (!studentSearch.trim()) return [];
		const q = studentSearch.toLowerCase();
		return students.filter(
			(s) =>
				(form.cohort ? s.cohort === parseInt(form.cohort, 10) : true) &&
				assignedStudentsMap.has(s.id) &&
				!selectedMembers.find((m) => m.id === s.id) &&
				(s.name.toLowerCase().includes(q) || (s.nim && s.nim.includes(q))),
		);
	}, [
		students,
		form.cohort,
		assignedStudentsMap,
		selectedMembers,
		studentSearch,
	]);

	const handleAddMember = (student: any) => {
		if (assignedStudentsMap.has(student.id)) {
			const assigned = assignedStudentsMap.get(student.id);
			toast.error(
				`Mahasiswa ${student.name} sudah mendapat jadwal di "${assigned?.groupName}" (Hari ${assigned?.dayOfWeek}) dan tidak dapat dipilih lagi.`,
			);
			return;
		}

		setSelectedMembers([
			...selectedMembers,
			{
				id: student.id,
				name: student.name,
				nim: student.nim,
				cohort: student.cohort,
			},
		]);
		setStudentSearch("");
	};

	const handleRemoveMember = (id: number) => {
		setSelectedMembers(selectedMembers.filter((m) => m.id !== id));
	};

	const handleSave = async () => {
		if (
			!form.cohort ||
			!form.groupName ||
			!form.room ||
			!form.dayOfWeek ||
			selectedMembers.length === 0
		) {
			toast.error(
				"Mohon lengkapi Angkatan, Nama Kelompok, Ruangan, Hari, dan setidaknya 1 Anggota Mahasiswa",
			);
			return;
		}

		setIsSaving(true);
		try {
			const payload = {
				...form,
				startTime: form.startTime || undefined,
				endTime: form.endTime || undefined,
				members: selectedMembers,
			};

			let error;
			if (schedule?.id) {
				const res = await (api as any).scheduling["duty-schedules"][
					schedule.id.toString()
				].patch(payload);
				error = res.error;
			} else {
				const res = await (api as any).scheduling["duty-schedules"].post(
					payload,
				);
				error = res.error;

				if (error) {
					const msg =
						typeof error.value === "object" && (error.value as any)?.message
							? (error.value as any).message
							: typeof error.value === "string"
								? error.value
								: "Terjadi kesalahan saat menyimpan jadwal";
					toast.error(msg);
					setIsSaving(false);
					return;
				}
			}

			if (!error) {
				toast.success(
					schedule
						? "Jadwal piket diperbarui"
						: "Jadwal piket berhasil ditambahkan",
				);
				onSuccess();
			} else {
				toast.error(
					schedule ? "Gagal memperbarui jadwal" : "Gagal menambahkan jadwal",
				);
			}
		} catch (err: any) {
			toast.error(err?.message || "Terjadi kesalahan");
		} finally {
			setIsSaving(false);
		}
	};

	const extraOpen = Boolean(schedule?.startTime || schedule?.endTime);

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-xl sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold text-slate-900">
						{schedule ? "Edit jadwal piket" : "Tambah jadwal piket"}
					</DialogTitle>
				</DialogHeader>

				<div className="grid gap-4 py-2 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Angkatan <span className="text-rose-500">*</span>
						</Label>
						<Select
							value={form.cohort}
							onValueChange={(val) => {
								const cleanVal = val || "";
								setForm({ ...form, cohort: cleanVal });
								// AKD-049: anggota yang sudah dipilih tetap dipertahankan saat
								// ganti angkatan, sehingga satu kelompok bisa lintas angkatan.
							}}
						>
							<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
								<SelectValue placeholder="Pilih Angkatan">
									{form.cohort ? `Angkatan ${form.cohort}` : "Pilih Angkatan"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent className="max-h-56">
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
							Nama kelompok <span className="text-rose-500">*</span>
						</Label>
						<Input
							value={form.groupName}
							onChange={(e) => setForm({ ...form, groupName: e.target.value })}
							placeholder="Contoh: Kelompok Piket A"
							className="h-11 rounded-xl text-sm sm:h-10"
						/>
					</div>

					{/* Anggota Mahasiswa Multi-Select */}
					<div className="space-y-1.5 sm:col-span-2">
						<div className="flex items-center justify-between">
							<Label className="text-sm font-medium text-slate-700">
								Anggota <span className="text-rose-500">*</span>
							</Label>
							<span className="text-xs text-slate-500">
								{selectedMembers.length} dipilih
							</span>
						</div>

						<div className="border rounded-xl p-3 space-y-2.5 bg-slate-50/70 border-slate-200">
							{/* Selected Badges */}
							{selectedMembers.length > 0 && (
								<div className="flex flex-wrap gap-1.5 pb-1">
									{selectedMembers.map((m) => (
										<span
											key={m.id}
											className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 shadow-2xs text-slate-800"
										>
											<span>
												{m.name}
												{m.cohort && String(m.cohort) !== form.cohort && (
													<span className="ml-1 font-normal text-slate-500">
														· Angk. {m.cohort}
													</span>
												)}
											</span>
											<button
												type="button"
												onClick={() => handleRemoveMember(m.id)}
												aria-label={`Hapus ${m.name}`}
												className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600"
											>
												<X className="w-3.5 h-3.5" />
											</button>
										</span>
									))}
								</div>
							)}

							{/* Search & Selector Dropdown */}
							<div className="relative" ref={dropdownRef}>
								<div className="relative flex items-center">
									<Search className="absolute left-3 w-4 h-4 text-slate-400 pointer-events-none" />
									<Input
										placeholder={
											form.cohort
												? "Ketik nama mahasiswa untuk menambahkan..."
												: "Isi angkatan terlebih dahulu..."
										}
										value={studentSearch}
										onChange={(e) => {
											setStudentSearch(e.target.value);
											setIsDropdownOpen(true);
										}}
										onFocus={() => setIsDropdownOpen(true)}
										onClick={() => setIsDropdownOpen(true)}
										disabled={!form.cohort}
										className="h-11 rounded-xl border-slate-200 bg-white pr-9 pl-9 text-sm sm:h-10"
									/>
									<ChevronDown
										className={`absolute right-3 w-4 h-4 text-slate-400 pointer-events-none transition-transform duration-200 ${
											isDropdownOpen ? "rotate-180 text-[#0517B0]" : ""
										}`}
									/>
								</div>

								{isDropdownOpen && form.cohort && (
									<div className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-md overflow-hidden">
										<div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500 font-medium">
											<span>
												Mahasiswa Tersedia ({availableStudents.length})
											</span>
											{filteredStudents.length > 5 && (
												<span className="text-[10px] text-[#0517B0] bg-blue-50 px-1.5 py-0.5 rounded font-medium">
													Scroll ke bawah
												</span>
											)}
										</div>

										<div className="max-h-[200px] overflow-y-auto divide-y divide-slate-100">
											{filteredStudents.length > 0 ||
											alreadyAssignedSearchResults.length > 0 ? (
												<>
													{filteredStudents.map((s) => (
														<div
															key={s.id}
															className="px-3 py-2 text-xs cursor-pointer hover:bg-blue-50/80 transition-colors flex items-center justify-between group"
															onMouseDown={(e) => {
																e.preventDefault();
																handleAddMember(s);
															}}
														>
															<div className="flex items-center gap-2.5 min-w-0">
																<div className="w-6 h-6 rounded-full bg-blue-100 text-[#0517B0] font-bold text-[10px] flex items-center justify-center shrink-0">
																	{s.name
																		? s.name.charAt(0).toUpperCase()
																		: "M"}
																</div>
																<div className="truncate">
																	<div className="font-semibold text-slate-800 group-hover:text-[#0517B0] truncate">
																		{s.name}
																	</div>
																	<div className="text-[10px] text-slate-400 font-mono">
																		NIM: {s.nim || "-"}
																	</div>
																</div>
															</div>
															<span className="text-[10px] font-semibold text-[#0517B0] bg-blue-50 group-hover:bg-[#0517B0] group-hover:text-white px-2 py-0.5 rounded transition-colors shrink-0 ml-2">
																+ Tambah
															</span>
														</div>
													))}

													{alreadyAssignedSearchResults.map((s) => {
														const assigned = assignedStudentsMap.get(s.id);
														return (
															<div
																key={s.id}
																className="px-3 py-2 text-xs bg-slate-50 opacity-60 cursor-not-allowed flex items-center justify-between"
															>
																<div className="flex items-center gap-2 min-w-0">
																	<div className="w-6 h-6 rounded-full bg-slate-200 text-slate-500 font-bold text-[10px] flex items-center justify-center shrink-0">
																		{s.name
																			? s.name.charAt(0).toUpperCase()
																			: "M"}
																	</div>
																	<div className="truncate">
																		<div className="font-medium text-slate-600 truncate">
																			{s.name}
																		</div>
																		<div className="text-[10px] text-slate-400 font-mono">
																			NIM: {s.nim || "-"}
																		</div>
																	</div>
																</div>
																<span className="text-[10px] font-medium text-slate-600 bg-slate-200 px-2 py-0.5 rounded flex items-center gap-1 shrink-0 ml-2">
																	<Lock className="w-3 h-3 text-slate-500" />
																	{assigned?.groupName} ({assigned?.dayOfWeek})
																</span>
															</div>
														);
													})}
												</>
											) : (
												<div className="p-4 text-xs text-slate-500 text-center">
													{studentSearch
														? `Tidak ada mahasiswa "${studentSearch}" yang tersedia`
														: "Semua mahasiswa angkatan ini telah memiliki jadwal piket"}
												</div>
											)}
										</div>
									</div>
								)}
							</div>
						</div>
					</div>

					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Hari <span className="text-rose-500">*</span>
						</Label>
						<Select
							value={form.dayOfWeek}
							onValueChange={(v) => setForm({ ...form, dayOfWeek: v })}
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
							Area <span className="text-rose-500">*</span>
						</Label>

						<Select
							value={form.room || undefined}
							onValueChange={(val) => setForm({ ...form, room: val || "" })}
						>
							<SelectTrigger className="w-full rounded-xl text-sm data-[size=default]:h-11 sm:data-[size=default]:h-10">
								<SelectValue placeholder="Pilih Ruangan / Area">
									{form.room || "Pilih Ruangan / Area"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent className="max-h-60">
								{areas.map((r) => (
									<SelectItem key={r} value={r}>
										{r}
									</SelectItem>
								))}
								{availableRooms
									.filter((r) => !areas.includes(r))
									.map((r) => (
										<SelectItem key={r} value={r}>
											{r}
										</SelectItem>
									))}
							</SelectContent>
						</Select>
					</div>

					<details
						open={extraOpen}
						className="border-t border-slate-100 pt-3 sm:col-span-2"
					>
						<summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-700 sm:min-h-10">
							Opsi tambahan{" "}
							<span className="ml-1 font-normal text-slate-500">
								(jam piket)
							</span>
						</summary>
						<div className="mt-2 grid grid-cols-2 gap-4">
							<div className="space-y-1.5">
								<Label className="text-sm font-medium text-slate-700">
									Jam mulai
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
									Jam selesai
								</Label>
								<Input
									type="time"
									value={form.endTime}
									onChange={(e) =>
										setForm({ ...form, endTime: e.target.value })
									}
									className="h-11 rounded-xl text-sm sm:h-10"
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
