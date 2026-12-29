"use client";

import {
	ArrowLeft,
	ArrowRight,
	Loader2,
	MessageCircle,
	RefreshCw,
	Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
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
import { TablePagination } from "@/components/ui/TablePagination";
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
import { hasRole, useAuthStore } from "@/store";

// Helper WhatsApp link
function formatWhatsAppUrl(phone: string | null | undefined) {
	if (!phone) return null;
	const clean = phone.replace(/[^0-9]/g, "");
	if (!clean) return null;
	const formatted = clean.startsWith("0") ? `62${clean.slice(1)}` : clean;
	return `https://wa.me/${formatted}`;
}

// Format Indonesian Date
function formatDateIndo(dateStr: string): string {
	try {
		const parts = dateStr.split("-");
		if (parts.length === 3) {
			const year = parseInt(parts[0], 10);
			const month = parseInt(parts[1], 10) - 1;
			const day = parseInt(parts[2], 10);
			const date = new Date(year, month, day);
			return new Intl.DateTimeFormat("id-ID", {
				weekday: "long",
				day: "numeric",
				month: "long",
				year: "numeric",
			}).format(date);
		}
		return dateStr;
	} catch {
		return dateStr;
	}
}

type AttendanceStatus =
	| "hadir"
	| "terlambat"
	| "izin"
	| "sakit"
	| "alpha"
	| null;

interface MemberItem {
	studentId: number;
	name: string;
	nim: string;
	status: AttendanceStatus;
	notes: string;
	recordId?: number | null;
	recordedBy?: string | null;
	recordedAt?: string | null;
}

interface GroupDailyBoard {
	schedule: {
		id: number;
		cohort: number;
		groupName: string;
		room: string;
		dayOfWeek: string;
		startTime: string | null;
		endTime: string | null;
		sessionDate: string | null;
		notes: string | null;
	};
	session: any;
	sessionId: number | null;
	isRecorded: boolean;
	isCompleted: boolean;
	lastRecordedBy: string | null;
	sessionNotes: string;
	members: MemberItem[];
	stats: {
		total: number;
		hadir: number;
		izin: number;
		sakit: number;
		alpha: number;
		unrecorded: number;
		attendanceRate: number;
	};
}

export function KehadiranPiketDashboard({
	hidePageHeader = false,
}: {
	hidePageHeader?: boolean;
} = {}) {
	const { user } = useAuthStore();
	const canEdit = hasRole(user, "akademik") || hasRole(user, "superadmin");

	// Active tab: 'board' | 'history' | 'students'
	const [activeTab, setActiveTab] = useState<"board" | "history" | "students">(
		"board",
	);

	// Date filter for Board
	const [selectedDate, setSelectedDate] = useState<string>(() => {
		const today = new Date();
		const yyyy = today.getFullYear();
		const mm = String(today.getMonth() + 1).padStart(2, "0");
		const dd = String(today.getDate()).padStart(2, "0");
		return `${yyyy}-${mm}-${dd}`;
	});

	const [cohortFilter, setCohortFilter] = useState<string>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [showAllDays, setShowAllDays] = useState(false);

	// Board State
	const [boardData, setBoardData] = useState<{
		date: string;
		dayName: string;
		groups: GroupDailyBoard[];
		summary: {
			totalGroups: number;
			recordedGroups: number;
			totalStudents: number;
			hadir: number;
			izin: number;
			sakit: number;
			alpha: number;
			unrecorded: number;
			attendanceRate: number;
		};
	} | null>(null);

	// Local draft state for live editing before save per group
	// Map of dutyScheduleId -> { members: MemberItem[], sessionNotes: string, isModified: boolean }
	const [groupDrafts, setGroupDrafts] = useState<
		Record<
			number,
			{
				members: MemberItem[];
				sessionNotes: string;
				isModified: boolean;
			}
		>
	>({});

	const [isBoardLoading, setIsBoardLoading] = useState(true);
	const [savingGroupId, setSavingGroupId] = useState<number | null>(null);
	const [attendanceModalGroup, setAttendanceModalGroup] =
		useState<GroupDailyBoard | null>(null);

	// History Tab State
	const [historyData, setHistoryData] = useState<any[]>([]);
	const [isHistoryLoading, setIsHistoryLoading] = useState(false);
	const [historyDateFrom, setHistoryDateFrom] = useState("");
	const [historyDateTo, setHistoryDateTo] = useState("");
	const [historySearch, setHistorySearch] = useState("");
	const [historyCohort, setHistoryCohort] = useState("all");
	const [historyPage, setHistoryPage] = useState(1);
	const historyPageSize = 10;

	// View Session Detail Modal
	const [selectedHistorySession, setSelectedHistorySession] = useState<
		any | null
	>(null);

	// Student Summary Tab State
	const [studentSummaryData, setStudentSummaryData] = useState<any[]>([]);
	const [isStudentSummaryLoading, setIsStudentSummaryLoading] = useState(false);
	const [studentSearch, setStudentSearch] = useState("");
	const [studentCohort, setStudentCohort] = useState("all");
	const [studentStatusFilter, setStudentStatusFilter] = useState("all");
	const [studentPage, setStudentPage] = useState(1);
	const studentPageSize = 20;

	// Dynamic Registered Cohorts generator from live piket & student data
	const cohortYears = useMemo(() => {
		const set = new Set<string | number>();
		if (boardData?.groups) {
			boardData.groups.forEach((g: any) => {
				if (g.schedule?.cohort) set.add(g.schedule.cohort);
			});
		}
		if (historyData && historyData.length > 0) {
			historyData.forEach((h: any) => {
				if (h.cohort) set.add(h.cohort);
				if (h.schedule?.cohort) set.add(h.schedule.cohort);
			});
		}
		if (studentSummaryData && studentSummaryData.length > 0) {
			studentSummaryData.forEach((s: any) => {
				if (s.cohort) set.add(s.cohort);
				if (s.student?.cohort) set.add(s.student.cohort);
			});
		}
		return Array.from(set)
			.map((c) => Number(c))
			.filter((c) => !Number.isNaN(c) && c > 0)
			.sort((a, b) => b - a);
	}, [boardData?.groups, historyData, studentSummaryData]);

	// ==========================================
	// 1. FETCH DAILY BOARD
	// ==========================================
	const fetchDailyBoard = async () => {
		setIsBoardLoading(true);
		try {
			const queryParams = new URLSearchParams({
				date: selectedDate,
				cohort: cohortFilter,
				allDays: showAllDays ? "true" : "false",
			});
			if (searchQuery) queryParams.set("search", searchQuery);

			const res = await fetch(
				`${API_URL}/attendance/piket/daily-board?${queryParams.toString()}`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			const json = await res.json();
			if (json.success && json.data) {
				setBoardData(json.data);
				// Initialize drafts
				const initialDrafts: Record<
					number,
					{
						members: MemberItem[];
						sessionNotes: string;
						isModified: boolean;
					}
				> = {};
				json.data.groups.forEach((g: GroupDailyBoard) => {
					initialDrafts[g.schedule.id] = {
						members: g.members.map((m) => ({ ...m })),
						sessionNotes: g.sessionNotes || "",
						isModified: false,
					};
				});
				setGroupDrafts(initialDrafts);
			} else {
				toast.error("Gagal memuat papan presensi harian");
			}
		} catch (err) {
			console.error("Error fetching daily board:", err);
			toast.error("Terjadi kesalahan koneksi server");
		} finally {
			setIsBoardLoading(false);
		}
	};

	// ==========================================
	// 2. FETCH HISTORY
	// ==========================================
	const fetchHistory = async () => {
		setIsHistoryLoading(true);
		try {
			const queryParams = new URLSearchParams();
			if (historyCohort !== "all") queryParams.set("cohort", historyCohort);
			if (historyDateFrom) queryParams.set("dateFrom", historyDateFrom);
			if (historyDateTo) queryParams.set("dateTo", historyDateTo);
			if (historySearch) queryParams.set("search", historySearch);

			const res = await fetch(
				`${API_URL}/attendance/piket/rekap-history?${queryParams.toString()}`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			const json = await res.json();
			if (json.success && json.data) {
				setHistoryData(json.data);
			}
		} catch (err) {
			console.error("Error fetching history:", err);
			toast.error("Gagal memuat riwayat presensi piket");
		} finally {
			setIsHistoryLoading(false);
		}
	};

	// ==========================================
	// 3. FETCH STUDENT SUMMARY
	// ==========================================
	const fetchStudentSummary = async () => {
		setIsStudentSummaryLoading(true);
		try {
			const queryParams = new URLSearchParams();
			if (studentCohort !== "all") queryParams.set("cohort", studentCohort);
			if (studentSearch) queryParams.set("search", studentSearch);
			if (studentStatusFilter !== "all")
				queryParams.set("status", studentStatusFilter);

			const res = await fetch(
				`${API_URL}/attendance/piket/student-summary?${queryParams.toString()}`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			const json = await res.json();
			if (json.success && json.data) {
				setStudentSummaryData(json.data);
			}
		} catch (err) {
			console.error("Error fetching student summary:", err);
			toast.error("Gagal memuat rekap mahasiswa");
		} finally {
			setIsStudentSummaryLoading(false);
		}
	};

	useEffect(() => {
		if (activeTab === "board") {
			fetchDailyBoard();
		} else if (activeTab === "history") {
			fetchHistory();
		} else if (activeTab === "students") {
			fetchStudentSummary();
		}
	}, [
		activeTab,
		selectedDate,
		cohortFilter,
		showAllDays,
		historyCohort,
		historyDateFrom,
		historyDateTo,
		studentCohort,
		studentStatusFilter,
	]);

	// Handlers for Date Navigation
	const handleDateChange = (newDateStr: string) => {
		setSelectedDate(newDateStr);
	};

	const handleShiftDate = (days: number) => {
		const current = new Date(selectedDate + "T00:00:00Z");
		current.setUTCDate(current.getUTCDate() + days);
		const yyyy = current.getUTCFullYear();
		const mm = String(current.getUTCMonth() + 1).padStart(2, "0");
		const dd = String(current.getUTCDate()).padStart(2, "0");
		setSelectedDate(`${yyyy}-${mm}-${dd}`);
	};

	const handleSetToday = () => {
		const today = new Date();
		const yyyy = today.getFullYear();
		const mm = String(today.getMonth() + 1).padStart(2, "0");
		const dd = String(today.getDate()).padStart(2, "0");
		setSelectedDate(`${yyyy}-${mm}-${dd}`);
	};

	// Draft updates
	const handleMemberStatusChange = (
		scheduleId: number,
		studentId: number,
		newStatus: "hadir" | "terlambat" | "izin" | "sakit" | "alpha",
	) => {
		setGroupDrafts((prev) => {
			const current = prev[scheduleId];
			if (!current) return prev;
			const updatedMembers = current.members.map((m) => {
				if (m.studentId === studentId) {
					return { ...m, status: newStatus };
				}
				return m;
			});
			return {
				...prev,
				[scheduleId]: {
					...current,
					members: updatedMembers,
					isModified: true,
				},
			};
		});
	};

	const handleMemberNotesChange = (
		scheduleId: number,
		studentId: number,
		notes: string,
	) => {
		setGroupDrafts((prev) => {
			const current = prev[scheduleId];
			if (!current) return prev;
			const updatedMembers = current.members.map((m) => {
				if (m.studentId === studentId) {
					return { ...m, notes };
				}
				return m;
			});
			return {
				...prev,
				[scheduleId]: {
					...current,
					members: updatedMembers,
					isModified: true,
				},
			};
		});
	};

	const handleGroupSessionNotesChange = (scheduleId: number, notes: string) => {
		setGroupDrafts((prev) => {
			const current = prev[scheduleId];
			if (!current) return prev;
			return {
				...prev,
				[scheduleId]: {
					...current,
					sessionNotes: notes,
					isModified: true,
				},
			};
		});
	};

	const handleMarkAllHadir = (scheduleId: number) => {
		setGroupDrafts((prev) => {
			const current = prev[scheduleId];
			if (!current) return prev;
			const updatedMembers = current.members.map((m) => ({
				...m,
				status: "hadir" as AttendanceStatus,
			}));
			return {
				...prev,
				[scheduleId]: {
					...current,
					members: updatedMembers,
					isModified: true,
				},
			};
		});
		toast.info("Semua anggota ditandai Hadir (Draft)");
	};

	// Save attendance for a single group
	const handleSaveGroupAttendance = async (scheduleId: number) => {
		const draft = groupDrafts[scheduleId];
		if (!draft) return;

		setSavingGroupId(scheduleId);
		try {
			const recordsToSave = draft.members
				.filter((m) => m.status !== null)
				.map((m) => ({
					studentId: m.studentId,
					status: m.status as
						| "hadir"
						| "terlambat"
						| "izin"
						| "sakit"
						| "alpha",
					notes: m.notes || undefined,
				}));

			if (recordsToSave.length === 0) {
				toast.warning("Pilih setidaknya 1 status kehadiran sebelum menyimpan");
				setSavingGroupId(null);
				return;
			}

			const payload = {
				dutyScheduleId: scheduleId,
				sessionDate: selectedDate,
				notes: draft.sessionNotes || undefined,
				records: recordsToSave,
			};

			const res = await fetch(`${API_URL}/attendance/piket/daily-board/save`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${getToken()}`,
				},
				body: JSON.stringify(payload),
			});

			const json = await res.json();
			if (json.success) {
				toast.success("Presensi piket berhasil disimpan");
				// Mark as clean draft
				setGroupDrafts((prev) => ({
					...prev,
					[scheduleId]: {
						...prev[scheduleId],
						isModified: false,
					},
				}));
				fetchDailyBoard();
			} else {
				toast.error(json.message || "Gagal menyimpan presensi");
			}
		} catch (err) {
			console.error("Save error:", err);
			toast.error("Gagal menyimpan data presensi");
		} finally {
			setSavingGroupId(null);
		}
	};

	// Export Handlers

	// Paginated Data
	const paginatedHistory = useMemo(() => {
		const start = (historyPage - 1) * historyPageSize;
		return historyData.slice(start, start + historyPageSize);
	}, [historyData, historyPage]);

	const paginatedStudents = useMemo(() => {
		const start = (studentPage - 1) * studentPageSize;
		return studentSummaryData.slice(start, start + studentPageSize);
	}, [studentSummaryData, studentPage]);

	const LOW_RATE = 70;
	const rateClass = (rate: number) =>
		rate < LOW_RATE ? "text-rose-600" : "text-slate-900";
	const controlClass = "h-11 w-full bg-white text-sm sm:h-9";
	const headClass = "text-xs font-semibold text-slate-600";
	const scheduleLink = (
		<Link
			href="/dashboard/penjadwalan"
			className={cn(
				buttonVariants({ variant: "outline" }),
				"h-11 w-full shrink-0 px-4 sm:h-9 sm:w-auto",
			)}
		>
			Atur jadwal piket
		</Link>
	);
	const subTabs = [
		{ key: "board", label: "Presensi harian" },
		{ key: "history", label: "Riwayat" },
		{ key: "students", label: "Kepatuhan" },
	] as const;
	const statusFilters = [
		{ key: "all", label: "Semua" },
		{ key: "aman", label: "Aman (≥85%)" },
		{ key: "perhatian", label: "Perlu perhatian" },
		{ key: "tidak_aman", label: "Tidak aman (<70%)" },
	];
	const segmentClass = (active: boolean) =>
		cn(
			"min-h-11 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-8",
			active
				? "bg-white text-slate-900 shadow-xs"
				: "text-slate-600 hover:text-slate-900",
		);
	const cohortSelect = (
		id: string,
		value: string,
		onChange: (v: string) => void,
	) => (
		<Select value={value} onValueChange={(val) => onChange(val || "all")}>
			<SelectTrigger
				id={id}
				aria-label="Filter angkatan"
				className={cn(controlClass, "sm:w-auto sm:min-w-40")}
			>
				<SelectValue placeholder="Angkatan">
					{value === "all" ? "Semua Angkatan" : `Angkatan ${value}`}
				</SelectValue>
			</SelectTrigger>
			<SelectContent className="w-auto min-w-(--anchor-width)">
				<SelectItem value="all">Semua Angkatan</SelectItem>
				{cohortYears.map((year) => (
					<SelectItem key={year} value={year.toString()}>
						Angkatan {year}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
	const searchBox = (
		value: string,
		onChange: (v: string) => void,
		label: string,
	) => (
		<div className="relative w-full sm:w-64">
			<Search
				className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
				aria-hidden="true"
			/>
			<Input
				type="search"
				aria-label={label}
				placeholder={label}
				value={value}
				onChange={(e) => onChange(e.target.value)}
				className="h-11 pl-9 text-sm sm:h-9"
			/>
		</div>
	);
	const refreshButton = (onClick: () => void, loading: boolean) => (
		<Button
			variant="outline"
			size="icon"
			onClick={onClick}
			aria-label="Muat ulang"
			className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
		>
			<RefreshCw
				className={cn("h-4 w-4", loading && "animate-spin")}
				aria-hidden="true"
			/>
		</Button>
	);
	const loadingState = (text: string) => (
		<div
			className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500"
			role="status"
		>
			<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
			{text}
		</div>
	);

	return (
		<div className="space-y-6 pb-12">
			{!hidePageHeader && (
				<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
							Kehadiran Piket
						</h1>
						<p className="mt-1 text-sm text-slate-500">
							Presensi harian kelompok piket dan rekap kepatuhan mahasiswa.
						</p>
					</div>
					{scheduleLink}
				</header>
			)}

			<section className="rounded-xl border border-slate-200 bg-white">
				{/* Navigasi sub-tab */}
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
					<fieldset className="m-0 min-w-0 border-0 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-flex sm:w-fit">
						<legend className="sr-only">Tampilan piket</legend>
						{subTabs.map((t) => (
							<button
								key={t.key}
								type="button"
								aria-pressed={activeTab === t.key}
								onClick={() => setActiveTab(t.key)}
								className={segmentClass(activeTab === t.key)}
							>
								{t.label}
							</button>
						))}
					</fieldset>
					{hidePageHeader && scheduleLink}
				</div>

				{/* ================= TAB 1: PRESENSI HARIAN ================= */}
				{activeTab === "board" && (
					<>
						<div className="space-y-3 border-t border-slate-100 p-4 sm:px-6">
							<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
								<div className="flex items-center gap-2">
									<Button
										variant="outline"
										size="icon"
										onClick={() => handleShiftDate(-1)}
										aria-label="Hari sebelumnya"
										className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
									>
										<ArrowLeft className="h-4 w-4" aria-hidden="true" />
									</Button>
									<Input
										type="date"
										aria-label="Tanggal piket"
										value={selectedDate}
										onChange={(e) => handleDateChange(e.target.value)}
										className="h-11 min-w-0 flex-1 text-sm sm:h-9 sm:w-40 sm:flex-none"
									/>
									<Button
										variant="outline"
										size="icon"
										onClick={() => handleShiftDate(1)}
										aria-label="Hari berikutnya"
										className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
									>
										<ArrowRight className="h-4 w-4" aria-hidden="true" />
									</Button>
									<Button
										variant="ghost"
										onClick={handleSetToday}
										className="h-11 shrink-0 px-3 sm:h-9"
									>
										Hari ini
									</Button>
								</div>

								<div className="grid grid-cols-1 gap-3 sm:flex sm:items-center">
									{cohortSelect("piketCohort", cohortFilter, setCohortFilter)}
									<Button
										variant="outline"
										aria-pressed={showAllDays}
										onClick={() => setShowAllDays(!showAllDays)}
										className={cn(
											"h-11 shrink-0 px-4 sm:h-9",
											showAllDays && "bg-slate-100 text-slate-900",
										)}
									>
										{showAllDays ? "Semua hari" : "Tampilkan semua hari"}
									</Button>
									{searchBox(
										searchQuery,
										setSearchQuery,
										"Cari kelompok, ruangan, nama",
									)}
								</div>
							</div>
							<p className="text-sm font-medium text-slate-700">
								{formatDateIndo(selectedDate)}
							</p>
						</div>

						{isBoardLoading ? (
							loadingState("Memuat kelompok piket…")
						) : !boardData || boardData.groups.length === 0 ? (
							<div className="space-y-4 border-t border-slate-100 px-4 py-12 text-center">
								<p className="text-sm text-slate-500">
									Tidak ada kelompok piket terjadwal untuk hari{" "}
									{boardData?.dayName || "ini"}.
								</p>
								<div className="flex flex-col justify-center gap-2 sm:flex-row">
									<Button
										variant="outline"
										onClick={() => setShowAllDays(true)}
										className="h-11 px-4 sm:h-9"
									>
										Lihat semua kelompok
									</Button>
									<Link
										href="/dashboard/penjadwalan"
										className={cn(
											buttonVariants(),
											"h-11 bg-[#0517B0] px-4 text-white hover:bg-[#0517B0]/90 sm:h-9",
										)}
									>
										Buat jadwal piket
									</Link>
								</div>
							</div>
						) : (
							<ul className="divide-y divide-slate-100 border-t border-slate-100">
								{boardData.groups.map((group) => {
									const draft = groupDrafts[group.schedule.id];
									const members = draft ? draft.members : group.members;
									const isModified = draft?.isModified;
									const count = (s: AttendanceStatus) =>
										members.filter((m) => m.status === s).length;
									const hadirCount = count("hadir");
									const totalMembers = members.length;

									return (
										<li
											key={group.schedule.id}
											className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6"
										>
											<div className="min-w-0 flex-1">
												<p className="text-sm font-semibold break-words text-slate-900">
													{group.schedule.groupName}
												</p>
												<p className="mt-0.5 text-xs text-slate-500">
													Angkatan {group.schedule.cohort} ·{" "}
													{group.schedule.dayOfWeek} · {group.schedule.room}
													{group.schedule.startTime &&
														group.schedule.endTime &&
														` · ${group.schedule.startTime}–${group.schedule.endTime}`}
												</p>
											</div>

											<div className="flex items-baseline justify-between gap-4 sm:block sm:w-44 sm:text-right">
												<p className="text-sm font-medium text-slate-900 tabular-nums">
													{hadirCount}/{totalMembers} hadir
												</p>
												<p className="mt-0.5 text-xs text-slate-500 tabular-nums">
													Izin {count("izin")} · Sakit {count("sakit")} · Tanpa
													Keterangan {count("alpha")}
												</p>
											</div>

											<p
												className={cn(
													"text-xs sm:w-28 sm:text-right",
													isModified ? "text-amber-700" : "text-slate-500",
												)}
											>
												{isModified
													? "Belum disimpan"
													: group.isRecorded
														? "Tersimpan"
														: "Belum diisi"}
											</p>

											<Button
												variant={group.isRecorded ? "outline" : "default"}
												onClick={() => setAttendanceModalGroup(group)}
												className={cn(
													"h-11 w-full shrink-0 px-4 sm:h-9 sm:w-36",
													!group.isRecorded &&
														"bg-[#0517B0] text-white hover:bg-[#0517B0]/90",
												)}
											>
												{group.isRecorded ? "Ubah presensi" : "Isi presensi"}
											</Button>
										</li>
									);
								})}
							</ul>
						)}
					</>
				)}

				{/* ================= TAB 2: RIWAYAT ================= */}
				{activeTab === "history" && (
					<>
						<div className="flex flex-col gap-3 border-t border-slate-100 p-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
							<div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center">
								{cohortSelect("historyCohort", historyCohort, setHistoryCohort)}
								<div className="grid grid-cols-2 items-center gap-2 sm:flex">
									<Input
										type="date"
										aria-label="Dari tanggal"
										value={historyDateFrom}
										onChange={(e) => setHistoryDateFrom(e.target.value)}
										className="h-11 text-sm sm:h-9 sm:w-40"
									/>
									<Input
										type="date"
										aria-label="Sampai tanggal"
										value={historyDateTo}
										onChange={(e) => setHistoryDateTo(e.target.value)}
										className="h-11 text-sm sm:h-9 sm:w-40"
									/>
								</div>
								{(historyDateFrom || historyDateTo) && (
									<Button
										variant="ghost"
										onClick={() => {
											setHistoryDateFrom("");
											setHistoryDateTo("");
										}}
										className="h-11 px-3 text-slate-600 sm:h-9"
									>
										Reset tanggal
									</Button>
								)}
							</div>
							<div className="flex items-center gap-2">
								{searchBox(
									historySearch,
									setHistorySearch,
									"Cari kelompok, ruangan, mahasiswa",
								)}
								{refreshButton(fetchHistory, isHistoryLoading)}
							</div>
						</div>

						{isHistoryLoading ? (
							loadingState("Memuat riwayat piket…")
						) : historyData.length === 0 ? (
							<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
								Belum ada riwayat presensi piket.
							</p>
						) : (
							<Table>
								<TableHeader className="hidden bg-slate-50 md:table-header-group">
									<TableRow className="hover:bg-transparent">
										<TableHead className={cn(headClass, "px-4 sm:px-6")}>
											Sesi
										</TableHead>
										<TableHead
											className={cn(
												headClass,
												"hidden text-right lg:table-cell",
											)}
										>
											Hadir
										</TableHead>
										<TableHead
											className={cn(
												headClass,
												"hidden text-right lg:table-cell",
											)}
										>
											Izin/Sakit
										</TableHead>
										<TableHead
											className={cn(
												headClass,
												"hidden text-right lg:table-cell",
											)}
										>
											Tanpa Keterangan
										</TableHead>
										<TableHead className={cn(headClass, "text-right")}>
											Kehadiran
										</TableHead>
										<TableHead
											className={cn(headClass, "hidden xl:table-cell")}
										>
											Pencatat
										</TableHead>
										<TableHead className="px-4 sm:px-6">
											<span className="sr-only">Aksi</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{paginatedHistory.map((session) => (
										<TableRow key={session.id}>
											<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
												<p className="truncate text-sm font-semibold text-slate-900">
													{session.groupName}
												</p>
												<p className="mt-0.5 truncate text-xs text-slate-500">
													{formatDateIndo(session.sessionDate)} ·{" "}
													{session.startTime}–{session.endTime}
												</p>
												<p className="mt-0.5 truncate text-xs text-slate-500">
													{session.room} · Angkatan {session.cohort}
													<span className="lg:hidden">
														{" "}
														· {session.stats.hadir}/{session.stats.total} hadir
													</span>
												</p>
											</TableCell>
											<TableCell className="hidden text-right text-sm text-slate-700 tabular-nums lg:table-cell">
												{session.stats.hadir}/{session.stats.total}
											</TableCell>
											<TableCell className="hidden text-right text-sm text-slate-700 tabular-nums lg:table-cell">
												{session.stats.izin + session.stats.sakit}
											</TableCell>
											<TableCell className="hidden text-right text-sm text-slate-700 tabular-nums lg:table-cell">
												{session.stats.alpha}
											</TableCell>
											<TableCell
												className={cn(
													"text-right text-base font-semibold tabular-nums",
													rateClass(session.stats.attendanceRate),
												)}
											>
												{session.stats.attendanceRate}%
											</TableCell>
											<TableCell className="hidden text-sm text-slate-600 xl:table-cell">
												{session.recordedBy}
											</TableCell>
											<TableCell className="w-px px-4 text-right sm:px-6">
												<Button
													variant="outline"
													onClick={() => setSelectedHistorySession(session)}
													className="h-11 px-4 sm:h-8"
												>
													Rincian
												</Button>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}

						{historyData.length > historyPageSize && (
							<div className="border-t border-slate-100 p-4 sm:px-6">
								<TablePagination
									currentPage={historyPage}
									totalItems={historyData.length}
									pageSize={historyPageSize}
									totalPages={Math.ceil(historyData.length / historyPageSize)}
									onPageChange={setHistoryPage}
								/>
							</div>
						)}
					</>
				)}

				{/* ================= TAB 3: KEPATUHAN MAHASISWA ================= */}
				{activeTab === "students" && (
					<>
						<div className="flex flex-col gap-3 border-t border-slate-100 p-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
							<div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center">
								{cohortSelect("studentCohort", studentCohort, setStudentCohort)}
								<fieldset className="m-0 min-w-0 border-0 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-flex">
									<legend className="sr-only">Filter status kepatuhan</legend>
									{statusFilters.map((f) => (
										<button
											key={f.key}
											type="button"
											aria-pressed={studentStatusFilter === f.key}
											onClick={() => setStudentStatusFilter(f.key)}
											className={segmentClass(studentStatusFilter === f.key)}
										>
											{f.label}
										</button>
									))}
								</fieldset>
							</div>
							<div className="flex items-center gap-2">
								{searchBox(
									studentSearch,
									setStudentSearch,
									"Cari NIM atau nama",
								)}
								{refreshButton(fetchStudentSummary, isStudentSummaryLoading)}
							</div>
						</div>

						{isStudentSummaryLoading ? (
							loadingState("Memuat data kepatuhan…")
						) : studentSummaryData.length === 0 ? (
							<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
								Tidak ada mahasiswa yang cocok dengan filter.
							</p>
						) : (
							<Table>
								<TableHeader className="hidden bg-slate-50 md:table-header-group">
									<TableRow className="hover:bg-transparent">
										<TableHead className={cn(headClass, "px-4 sm:px-6")}>
											Mahasiswa
										</TableHead>
										<TableHead
											className={cn(headClass, "hidden xl:table-cell")}
										>
											Program
										</TableHead>
										<TableHead
											className={cn(
												headClass,
												"hidden text-right lg:table-cell",
											)}
										>
											Hadir
										</TableHead>
										<TableHead className={cn(headClass, "text-right")}>
											Kehadiran
										</TableHead>
										<TableHead className="px-4 sm:px-6">
											<span className="sr-only">Aksi</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{paginatedStudents.map((s) => {
										const waUrl = formatWhatsAppUrl(s.phone);
										const statusText =
											s.complianceStatus === "AMAN"
												? "Aman"
												: s.complianceStatus === "PERLU_PERHATIAN"
													? "Perlu perhatian"
													: "Tidak aman";
										return (
											<TableRow key={s.id}>
												<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
													<p className="truncate text-sm font-semibold text-slate-900">
														{s.name}
													</p>
													<p className="mt-0.5 truncate text-xs text-slate-500">
														{s.nim || "NIM belum ada"} · Angkatan {s.cohort}
														<span className="xl:hidden">
															{s.program && ` · ${s.program}`}
														</span>
														<span className="lg:hidden">
															{" "}
															· {s.totalHadir}/{s.totalJadwal} sesi
														</span>
													</p>
												</TableCell>
												<TableCell className="hidden text-sm whitespace-normal text-slate-700 xl:table-cell">
													{s.program || "-"}
													{s.subProgram && (
														<p className="mt-0.5 text-xs text-slate-500">
															{s.subProgram}
														</p>
													)}
												</TableCell>
												<TableCell className="hidden text-right text-sm text-slate-700 tabular-nums lg:table-cell">
													{s.totalHadir}/{s.totalJadwal} sesi
												</TableCell>
												<TableCell className="text-right">
													<p
														className={cn(
															"text-base font-semibold tabular-nums",
															s.complianceStatus === "TIDAK_AMAN"
																? "text-rose-600"
																: "text-slate-900",
														)}
													>
														{s.attendanceRate}%
													</p>
													<p
														className={cn(
															"mt-0.5 text-xs",
															s.complianceStatus === "TIDAK_AMAN"
																? "text-rose-600"
																: "text-slate-500",
														)}
													>
														{statusText}
													</p>
												</TableCell>
												<TableCell className="w-px px-4 sm:px-6">
													<div className="flex items-center justify-end gap-2">
														{waUrl && (
															<a
																href={waUrl}
																target="_blank"
																rel="noreferrer"
																aria-label={`Kirim WhatsApp ke ${s.name}`}
																title="Kirim WhatsApp"
																className={cn(
																	buttonVariants({
																		variant: "ghost",
																		size: "icon",
																	}),
																	"h-11 w-11 text-slate-600 sm:h-8 sm:w-8",
																)}
															>
																<MessageCircle
																	className="h-4 w-4"
																	aria-hidden="true"
																/>
															</a>
														)}
														<Link
															href={`/dashboard/students/${s.id}`}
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

						{studentSummaryData.length > studentPageSize && (
							<div className="border-t border-slate-100 p-4 sm:px-6">
								<TablePagination
									currentPage={studentPage}
									totalItems={studentSummaryData.length}
									pageSize={studentPageSize}
									totalPages={Math.ceil(
										studentSummaryData.length / studentPageSize,
									)}
									onPageChange={setStudentPage}
								/>
							</div>
						)}
					</>
				)}
			</section>

			{/* Modal rincian sesi riwayat */}
			{selectedHistorySession && (
				<Dialog
					open={!!selectedHistorySession}
					onOpenChange={(open) => !open && setSelectedHistorySession(null)}
				>
					<DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle className="text-base font-semibold text-slate-900 sm:text-lg">
								{selectedHistorySession.groupName}
							</DialogTitle>
							<DialogDescription className="text-sm text-slate-500">
								{formatDateIndo(selectedHistorySession.sessionDate)}
							</DialogDescription>
						</DialogHeader>

						<div className="space-y-5">
							<dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
								{[
									{ label: "Ruangan", value: selectedHistorySession.room },
									{
										label: "Waktu",
										value: `${selectedHistorySession.startTime}–${selectedHistorySession.endTime}`,
									},
									{
										label: "Angkatan",
										value: selectedHistorySession.cohort,
									},
									{
										label: "Dicatat oleh",
										value: selectedHistorySession.recordedBy,
									},
								].map((item) => (
									<div key={item.label} className="min-w-0">
										<dt className="text-xs text-slate-500">{item.label}</dt>
										<dd className="mt-0.5 break-words font-medium text-slate-900">
											{item.value || "-"}
										</dd>
									</div>
								))}
							</dl>

							{selectedHistorySession.notes && (
								<div className="text-sm">
									<p className="text-xs text-slate-500">Catatan</p>
									<p className="mt-0.5 text-slate-700">
										{selectedHistorySession.notes}
									</p>
								</div>
							)}

							<ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
								{selectedHistorySession.records.map((r: any) => (
									<li
										key={r.id}
										className="flex items-start justify-between gap-3 px-4 py-3"
									>
										<div className="min-w-0">
											<p className="truncate text-sm font-medium text-slate-900">
												{r.student?.name || "-"}
											</p>
											<p className="mt-0.5 text-xs break-words text-slate-500">
												{r.student?.nim || "-"}
												{r.notes && ` · ${r.notes}`}
											</p>
										</div>
										<span
											className={cn(
												"shrink-0 text-sm capitalize",
												r.status === "alpha"
													? "text-rose-600"
													: "text-slate-700",
											)}
										>
											{r.status || "alpha"}
										</span>
									</li>
								))}
							</ul>
						</div>

						<div className="flex justify-end pt-2">
							<Button
								variant="outline"
								onClick={() => setSelectedHistorySession(null)}
								className="h-11 w-full sm:h-9 sm:w-auto"
							>
								Tutup
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}

			{/* Modal input & kelola presensi harian kelompok */}
			{attendanceModalGroup && (
				<GroupAttendanceDialog
					group={attendanceModalGroup}
					boardDate={selectedDate}
					boardDayName={boardData?.dayName || "Hari Ini"}
					canEdit={canEdit}
					draft={groupDrafts[attendanceModalGroup.schedule.id]}
					isSaving={savingGroupId === attendanceModalGroup.schedule.id}
					onClose={() => setAttendanceModalGroup(null)}
					onStatusChange={handleMemberStatusChange}
					onNotesChange={handleMemberNotesChange}
					onSessionNotesChange={handleGroupSessionNotesChange}
					onMarkAllHadir={handleMarkAllHadir}
					onSave={async (scheduleId) => {
						await handleSaveGroupAttendance(scheduleId);
						setAttendanceModalGroup(null);
					}}
				/>
			)}
		</div>
	);
}

const MEMBER_STATUSES = [
	{ key: "hadir", label: "Hadir" },
	{ key: "terlambat", label: "Terlambat" },
	{ key: "izin", label: "Izin" },
	{ key: "sakit", label: "Sakit" },
	{ key: "alpha", label: "Tanpa Keterangan" },
] as const;

/**
 * Modal Dialog untuk Input & Kelola Detail Kehadiran Kelompok Piket
 */
function GroupAttendanceDialog({
	group,
	boardDate,
	boardDayName,
	canEdit,
	draft,
	isSaving,
	onClose,
	onStatusChange,
	onNotesChange,
	onSessionNotesChange,
	onMarkAllHadir,
	onSave,
}: {
	group: GroupDailyBoard;
	boardDate: string;
	boardDayName: string;
	canEdit: boolean;
	draft:
		| {
				members: MemberItem[];
				sessionNotes: string;
				isModified: boolean;
		  }
		| undefined;
	isSaving: boolean;
	onClose: () => void;
	onStatusChange: (
		scheduleId: number,
		studentId: number,
		status: "hadir" | "terlambat" | "izin" | "sakit" | "alpha",
	) => void;
	onNotesChange: (scheduleId: number, studentId: number, notes: string) => void;
	onSessionNotesChange: (scheduleId: number, notes: string) => void;
	onMarkAllHadir: (scheduleId: number) => void;
	onSave: (scheduleId: number) => Promise<void>;
}) {
	const members = draft ? draft.members : group.members;
	const sessionNotes =
		draft !== undefined ? draft.sessionNotes : group.sessionNotes || "";
	const isModified = draft?.isModified || false;

	const count = (s: AttendanceStatus) =>
		members.filter((m) => m.status === s).length;
	const unrecordedCount = members.filter((m) => !m.status).length;
	const totalMembers = members.length;
	const sessionNotesId = `piket-notes-${group.schedule.id}`;

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
				<div className="shrink-0 border-b border-slate-100 px-4 py-4 pr-12 sm:px-6">
					<DialogTitle className="text-base font-semibold text-slate-900 sm:text-lg">
						{group.schedule.groupName}
					</DialogTitle>
					<DialogDescription className="mt-0.5 text-sm text-slate-500">
						{boardDayName}, {formatDateIndo(boardDate)} · {group.schedule.room}
						{group.schedule.startTime &&
							group.schedule.endTime &&
							` · ${group.schedule.startTime}–${group.schedule.endTime}`}{" "}
						· Angkatan {group.schedule.cohort}
					</DialogDescription>
				</div>

				<div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-slate-600 tabular-nums">
							{count("hadir")} hadir · {count("izin")} izin · {count("sakit")}{" "}
							sakit · {count("alpha")} alpha
							<span className="block text-xs text-slate-500">
								{totalMembers - unrecordedCount}/{totalMembers} mahasiswa
								tercatat
							</span>
						</p>
						{canEdit && (
							<Button
								type="button"
								variant="outline"
								onClick={() => onMarkAllHadir(group.schedule.id)}
								className="h-11 w-full shrink-0 px-4 sm:h-9 sm:w-auto"
							>
								Tandai semua hadir
							</Button>
						)}
					</div>

					<ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
						{members.map((member, index) => (
							<li
								key={member.studentId || index}
								className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between"
							>
								<div className="min-w-0">
									<p className="truncate text-sm font-medium text-slate-900">
										{member.name}
									</p>
									<p className="mt-0.5 text-xs text-slate-500">
										{member.nim || "NIM belum ada"}
									</p>
								</div>

								<div className="flex flex-col gap-2 sm:flex-row sm:items-center md:shrink-0">
									<fieldset className="m-0 min-w-0 border-0 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
										<legend className="sr-only">{`Status kehadiran ${member.name}`}</legend>
										{MEMBER_STATUSES.map((st) => {
											const active = member.status === st.key;
											return (
												<button
													key={st.key}
													type="button"
													disabled={!canEdit}
													aria-pressed={active}
													onClick={() =>
														onStatusChange(
															group.schedule.id,
															member.studentId,
															st.key,
														)
													}
													className={cn(
														"min-h-11 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:cursor-not-allowed sm:min-h-8",
														active
															? cn(
																	"bg-white shadow-xs",
																	st.key === "alpha"
																		? "text-rose-600"
																		: "text-slate-900",
																)
															: "text-slate-600 hover:text-slate-900",
													)}
												>
													{st.label}
												</button>
											);
										})}
									</fieldset>

									<Input
										aria-label={`Keterangan ${member.name}`}
										placeholder="Keterangan"
										disabled={!canEdit}
										value={member.notes || ""}
										onChange={(e) =>
											onNotesChange(
												group.schedule.id,
												member.studentId,
												e.target.value,
											)
										}
										className="h-11 w-full text-sm sm:h-9 sm:w-36"
									/>
								</div>
							</li>
						))}
					</ul>

					<div className="space-y-1.5">
						<Label
							htmlFor={sessionNotesId}
							className="text-xs font-medium text-slate-600"
						>
							Catatan kebersihan atau kendala (opsional)
						</Label>
						<Input
							id={sessionNotesId}
							placeholder="Kondisi ruangan atau evaluasi kelompok"
							disabled={!canEdit}
							value={sessionNotes}
							onChange={(e) =>
								onSessionNotesChange(group.schedule.id, e.target.value)
							}
							className="h-11 text-sm sm:h-9"
						/>
					</div>
				</div>

				<div className="flex shrink-0 flex-col-reverse gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<p className="text-center text-xs text-amber-700 sm:text-left">
						{isModified && "Perubahan belum disimpan"}
					</p>
					<div className="flex flex-col-reverse gap-2 sm:flex-row">
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={isSaving}
							className="h-11 px-4 sm:h-9"
						>
							Batal
						</Button>
						{canEdit && (
							<Button
								type="button"
								disabled={isSaving}
								onClick={() => onSave(group.schedule.id)}
								className="h-11 gap-2 bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:h-9"
							>
								{isSaving && (
									<Loader2
										className="h-4 w-4 animate-spin"
										aria-hidden="true"
									/>
								)}
								Simpan presensi
							</Button>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
