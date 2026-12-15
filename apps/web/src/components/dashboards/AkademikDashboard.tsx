"use client";

import {
	ArrowLeft,
	ChevronRight,
	MessageCircle,
	RotateCcw,
	Search,
	SlidersHorizontal,
	X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SelfieAttendanceNotificationWidget } from "@/components/dashboards/SelfieAttendanceNotificationWidget";
import { AkademikAdminTools } from "@/components/panels/akademik/AkademikAdminTools";
import { KrsApprovalList } from "@/components/panels/pa/KrsApprovalList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
	calculateCohortFromYear,
	getAcademicYearFromCohort,
	getSemesterTypeFromCohort,
} from "@/lib/cohort-generator";
import { hasRole, useAuthStore } from "@/store";
import { groupByCohort, hasLowGpa, NO_COHORT_KEY } from "@/utils/panel-logic";
import { normalizeStatus } from "@/utils/status";

function formatWhatsAppUrl(phone: string | null | undefined) {
	if (!phone) return null;
	const clean = phone.replace(/[^0-9]/g, "");
	if (!clean) return null;
	const formatted = clean.startsWith("0") ? `62${clean.slice(1)}` : clean;
	return `https://wa.me/${formatted}`;
}

// Satu-satunya indikator status per baris (konsisten dengan KPI & filter)
const STATUS_PILL: Record<
	string,
	{ label: string; className: string; dot: string }
> = {
	ACC: {
		label: "ACC",
		className: "bg-blue-50 text-[#0517B0] border-blue-200",
		dot: "bg-[#0517B0]",
	},
	AMAN: {
		label: "Aman",
		className: "bg-emerald-50 text-emerald-700 border-emerald-200",
		dot: "bg-emerald-500",
	},
	PROSES: {
		label: "Berproses",
		className: "bg-amber-50 text-amber-800 border-amber-200",
		dot: "bg-amber-500",
	},
	BUTUH_PERHATIAN: {
		label: "Perlu Perhatian",
		className: "bg-rose-50 text-rose-700 border-rose-200",
		dot: "bg-rose-500",
	},
};

const STATUS_FILTER_LABEL: Record<string, string> = {
	acc: "Sudah ACC",
	aman: "Aman",
	proses: "Berproses",
	selesai: "Aman / ACC",
	butuh_perhatian: "Perlu Perhatian",
	absensi: "Absensi ≥ 80%",
	pddikti_menunggu: "Belum terdaftar PDDIKTI",
};

const statusFilterLabel = (key: string) =>
	STATUS_FILTER_LABEL[key] ?? "Semua Status";

function isAttendanceOk(s: any) {
	const total = s.academic?.attendanceTotal || 0;
	const present = s.academic?.attendancePresent || 0;
	return total > 0 && present / total >= 0.8;
}

function getAcademicChecklist(s: any) {
	// AKD-146: 8 syarat ACC Akademik dari server (sama di semua halaman)
	if (s.accRequirements) {
		const req = s.accRequirements;
		const total = s.academic?.attendanceTotal || 0;
		const present = s.academic?.attendancePresent || 0;
		return {
			items: (req.items as any[])
				.filter((i: any) => i.applicable)
				.map((i: any): { name: string; done: boolean } => ({
					name: i.label,
					done: i.met,
				})),
			completed: req.metCount,
			total: req.totalCount,
			isDone: req.allMet,
			attendancePct: total > 0 ? Math.round((present / total) * 100) : null,
			attendanceOk: isAttendanceOk(s),
		};
	}
	const totalKehadiran = s.academic?.attendanceTotal || 0;
	const hadirKehadiran = s.academic?.attendancePresent || 0;
	const attendancePct =
		totalKehadiran > 0
			? Math.round((hadirKehadiran / totalKehadiran) * 100)
			: null;

	const items = [
		{ name: "Input PDDIKTI", done: Boolean(s.academic?.pddiktiInput) },
		{ name: "Lulus UTS", done: Boolean(s.academic?.utsPassed) },
		{ name: "Lulus UAS", done: Boolean(s.academic?.uasPassed) },
		{ name: "Indikator Sikap", done: Boolean(s.academic?.attitudeIndicator) },
		{
			name: "Tugas Kuliah Selesai",
			done: Boolean(s.academic?.assignmentsCompleted),
		},
		{
			name: "Komunikasi Akademik",
			done: Boolean(s.academic?.academicCommunication),
		},
		{
			name: "Asesmen Pra-keberangkatan",
			done: Boolean(s.academic?.assessmentCompleted),
		},
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
		attendancePct,
		attendanceOk: isAttendanceOk(s),
	};
}

function ProgressBar({
	completed,
	total,
	isDone,
	unit,
}: {
	completed: number;
	total: number;
	isDone: boolean;
	/** "%" menampilkan persen saja (dipakai ringkasan angkatan). */
	unit?: "%";
}) {
	return (
		<div className="w-full">
			<div className="flex items-center justify-between text-xs font-semibold text-slate-700">
				<span className="tabular-nums">
					{unit === "%" ? `${completed}%` : `${completed}/${total} item`}
				</span>
				{unit !== "%" && (
					<span
						className={`tabular-nums ${isDone ? "text-emerald-600" : "text-slate-500"}`}
					>
						{Math.round((completed / total) * 100)}%
					</span>
				)}
			</div>
			<div className="mt-1 h-2 w-full overflow-hidden rounded-full border border-slate-200/60 bg-slate-100">
				<div
					className={`h-full rounded-full transition-all duration-300 ${
						isDone
							? "bg-emerald-500"
							: (unit === "%" ? completed >= 30 : completed >= 3)
								? "bg-blue-500"
								: "bg-amber-500"
					}`}
					style={{ width: `${(completed / total) * 100}%` }}
				/>
			</div>
		</div>
	);
}

type CohortGroupRow = ReturnType<typeof groupByCohort>[number];

function cohortLabel(cohort: string) {
	return cohort === NO_COHORT_KEY ? "Tanpa Angkatan" : `Angkatan ${cohort}`;
}

function cohortPeriod(cohort: string) {
	const n = Number(cohort);
	if (cohort === NO_COHORT_KEY || Number.isNaN(n)) return null;
	const semester = getSemesterTypeFromCohort(n);
	const year = getAcademicYearFromCohort(n);
	if (!semester) return `Tahun ajaran ${year}`;
	return `${semester === "ganjil" ? "Ganjil" : "Genap"} ${year}`;
}

function StatusCounts({ group }: { group: CohortGroupRow }) {
	const items = [
		{ key: "BUTUH_PERHATIAN", n: group.perhatian },
		{ key: "PROSES", n: group.proses },
		{ key: "AMAN", n: group.aman },
		{ key: "ACC", n: group.acc },
	].filter((i) => i.n > 0);
	if (items.length === 0) return <span className="text-slate-400">—</span>;
	return (
		<div className="flex flex-wrap gap-1.5">
			{items.map((i) => {
				const pill = STATUS_PILL[i.key];
				return (
					<span
						key={i.key}
						className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${pill.className}`}
					>
						<span className={`size-1.5 rounded-full ${pill.dot}`} />
						{i.n} {pill.label}
					</span>
				);
			})}
		</div>
	);
}

// Ringkasan per angkatan. "Lihat Mahasiswa" berpindah tampilan di halaman
// yang sama (bukan modal) lewat ?angkatan= di URL.
function CohortSummary({
	groups,
	onOpen,
}: {
	groups: CohortGroupRow[];
	onOpen: (cohort: string) => void;
}) {
	if (groups.length === 0) {
		return (
			<div className="border-t border-slate-200 px-4 py-12 text-center">
				<p className="text-sm font-semibold text-slate-700">
					Belum ada data angkatan.
				</p>
			</div>
		);
	}
	return (
		<>
			{/* Desktop & tablet: tabel */}
			<div className="hidden md:block overflow-x-auto border-t border-slate-200">
				<Table>
					<TableHeader className="bg-slate-100/80">
						<TableRow className="border-slate-200 hover:bg-transparent">
							<TableHead className="py-3 pl-6 text-xs font-semibold text-slate-600">
								Angkatan
							</TableHead>
							<TableHead className="py-3 text-xs font-semibold text-slate-600">
								Mahasiswa
							</TableHead>
							<TableHead className="py-3 text-xs font-semibold text-slate-600">
								Sebaran Status
							</TableHead>
							<TableHead className="py-3 text-xs font-semibold text-slate-600 w-48">
								Rata-rata Progres
							</TableHead>
							<TableHead className="py-3 text-xs font-semibold text-slate-600">
								Absensi ≥ 80%
							</TableHead>
							<TableHead className="py-3 pr-6 text-right w-48">
								<span className="sr-only">Aksi</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{groups.map((g) => {
							const period = cohortPeriod(g.cohort);
							return (
								<TableRow
									key={g.cohort}
									className="border-slate-100 hover:bg-blue-50/40 transition-colors"
								>
									<TableCell className="py-4 pl-6">
										<div className="font-semibold text-slate-900 text-sm">
											{cohortLabel(g.cohort)}
										</div>
										{period && (
											<div className="mt-0.5 text-xs text-slate-500">
												{period}
											</div>
										)}
									</TableCell>
									<TableCell className="py-4 text-sm font-semibold tabular-nums text-slate-900">
										{g.total}
									</TableCell>
									<TableCell className="py-4 whitespace-normal">
										<StatusCounts group={g} />
									</TableCell>
									<TableCell className="py-4">
										<ProgressBar
											completed={g.avgProgressPct}
											total={100}
											isDone={g.avgProgressPct >= 100}
											unit="%"
										/>
									</TableCell>
									<TableCell className="py-4 text-sm tabular-nums text-slate-700">
										{g.attendanceOk}/{g.total}
									</TableCell>
									<TableCell className="py-4 pr-6 text-right">
										<Button
											size="sm"
											variant="outline"
											onClick={() => onOpen(g.cohort)}
											className="h-9 px-3 text-sm font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 hover:text-[#0517B0] gap-1"
										>
											Lihat Mahasiswa
											<ChevronRight className="w-4 h-4" />
										</Button>
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</div>

			{/* Mobile: daftar satu kolom */}
			<ul className="md:hidden divide-y divide-slate-100 border-t border-slate-200">
				{groups.map((g) => {
					const period = cohortPeriod(g.cohort);
					return (
						<li key={g.cohort} className="space-y-2.5 p-4">
							<div className="flex items-baseline justify-between gap-2">
								<div className="min-w-0">
									<p className="font-semibold text-slate-900 text-base">
										{cohortLabel(g.cohort)}
									</p>
									{period && <p className="text-xs text-slate-500">{period}</p>}
								</div>
								<span className="shrink-0 text-sm font-semibold tabular-nums text-slate-700">
									{g.total} mahasiswa
								</span>
							</div>
							<StatusCounts group={g} />
							<ProgressBar
								completed={g.avgProgressPct}
								total={100}
								isDone={g.avgProgressPct >= 100}
								unit="%"
							/>
							<p className="text-xs text-slate-600">
								Absensi ≥ 80%: {g.attendanceOk}/{g.total}
							</p>
							<Button
								variant="outline"
								onClick={() => onOpen(g.cohort)}
								className="w-full h-11 text-sm font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 hover:text-[#0517B0] gap-1"
							>
								Lihat Mahasiswa
								<ChevronRight className="w-4 h-4" />
							</Button>
						</li>
					);
				})}
			</ul>
		</>
	);
}

export function AkademikDashboard({
	data = [],
	searchQuery,
	setSearchQuery,
	user: propUser,
	onUpdate,
}: any) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const { user: authUser } = useAuthStore();
	const user = propUser || authUser;
	const [selectedRombel, setSelectedRombel] = useState<string>("all");
	const [selectedStatus, setSelectedStatus] = useState<string>("all");
	const [localSearch, setLocalSearch] = useState(searchQuery || "");
	const [currentPage, setCurrentPage] = useState(1);
	// Ponsel: filter dilipat agar daftar mahasiswa cepat terlihat
	const [filterOpen, setFilterOpen] = useState(false);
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

	const hasNoCohort = useMemo(
		() => (data || []).some((s: any) => !s.student?.cohort),
		[data],
	);

	// Angkatan terpilih disimpan di URL (?angkatan=17) agar tombol Back,
	// refresh, dan tautan tetap membawa ke angkatan yang sama.
	const cohortParam = searchParams.get("angkatan");
	const selectedCohort =
		cohortParam &&
		((cohortParam === NO_COHORT_KEY && hasNoCohort) ||
			availableCohorts.includes(cohortParam))
			? cohortParam
			: "all";

	const setSelectedCohort = (value: string) => {
		const params = new URLSearchParams(searchParams.toString());
		if (value === "all") {
			params.delete("angkatan");
			setSelectedRombel("all");
		} else {
			params.set("angkatan", value);
		}
		const qs = params.toString();
		router.push(qs ? `${pathname}?${qs}` : pathname);
	};

	// Available rombels dynamically derived strictly from student data
	const availableRombels = useMemo(() => {
		const rombels = new Set<string>();
		if (data && data.length > 0) {
			data.forEach((s: any) => {
				if (s.student?.rombel) {
					rombels.add(s.student.rombel.trim());
				}
			});
		}
		if (rombels.size === 0) {
			rombels.add("Kelas A");
			rombels.add("Kelas B");
		}
		return Array.from(rombels).sort();
	}, [data]);

	// Filter by cohort first for reactive KPI
	const cohortData = useMemo(() => {
		if (!data) return [];
		if (selectedCohort === "all") return data;
		if (selectedCohort === NO_COHORT_KEY)
			return data.filter((s: any) => !s.student?.cohort);
		return data.filter(
			(s: any) =>
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort))),
		);
	}, [data, selectedCohort]);

	const statusOf = (s: any) =>
		normalizeStatus(s.academic?.status, s.academic?.isAcc);

	const cohortGroups = useMemo(
		() =>
			groupByCohort(data || [], (s: any) => {
				const { completed, total, attendanceOk } = getAcademicChecklist(s);
				return {
					status: normalizeStatus(s.academic?.status, s.academic?.isAcc),
					completed,
					total,
					attendanceOk,
				};
			}),
		[data],
	);

	// KPI Metrics based on cohortData
	const totalStudents = cohortData.length;
	const countAcc = cohortData.filter((s: any) => statusOf(s) === "ACC").length;
	const countAman = cohortData.filter(
		(s: any) => statusOf(s) === "AMAN",
	).length;
	const countProses = cohortData.filter(
		(s: any) => statusOf(s) === "PROSES",
	).length;
	const countPerhatian = cohortData.filter(
		(s: any) => statusOf(s) === "BUTUH_PERHATIAN",
	).length;
	const countAttendanceOk = cohortData.filter(isAttendanceOk).length;

	// Filtered students for Table
	const filteredData = useMemo(() => {
		const q = (searchQuery || localSearch).toLowerCase();
		return cohortData.filter((s: any) => {
			const matchSearch =
				!q ||
				(s.student?.name || "").toLowerCase().includes(q) ||
				(s.student?.nim || "").toLowerCase().includes(q) ||
				(s.student?.program || "").toLowerCase().includes(q) ||
				(s.student?.subProgram || "").toLowerCase().includes(q) ||
				(s.student?.destinationCountry || "").toLowerCase().includes(q) ||
				(s.student?.phone || "").toLowerCase().includes(q) ||
				(s.student?.rombel || "").toLowerCase().includes(q);

			const academicStatus = statusOf(s);
			let matchStatus = true;
			if (selectedStatus === "acc") matchStatus = academicStatus === "ACC";
			if (selectedStatus === "aman") matchStatus = academicStatus === "AMAN";
			if (selectedStatus === "proses")
				matchStatus = academicStatus === "PROSES";
			if (selectedStatus === "butuh_perhatian")
				matchStatus = academicStatus === "BUTUH_PERHATIAN";
			if (selectedStatus === "selesai")
				matchStatus = academicStatus === "ACC" || academicStatus === "AMAN";
			if (selectedStatus === "absensi") matchStatus = isAttendanceOk(s);
			// AKD-037: pantau mahasiswa yang belum terdaftar PDDIKTI
			if (selectedStatus === "pddikti_menunggu")
				matchStatus = !s.academic?.pddiktiInput;

			const studentRombel = (s.student?.rombel || "Kelas A").trim();
			const matchRombel =
				selectedRombel === "all" ||
				studentRombel.toLowerCase() === selectedRombel.toLowerCase();

			return matchSearch && matchStatus && matchRombel;
		});
	}, [cohortData, localSearch, searchQuery, selectedStatus, selectedRombel]);

	// Reset page on filter changes
	useEffect(() => {
		setCurrentPage(1);
	}, [selectedCohort, selectedRombel, selectedStatus, localSearch]);

	const paginatedData = useMemo(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredData.slice(start, start + pageSize);
	}, [filteredData, currentPage]);

	const kpiTiles = [
		{
			key: "all",
			label: "Total Mahasiswa",
			value: totalStudents,
			tone: "bg-blue-50/70 border-blue-100 hover:border-blue-300",
			activeTone: "bg-blue-50 border-[#0517B0]",
			valueTone: "text-[#0517B0]",
		},
		{
			key: "butuh_perhatian",
			label: "Perlu Perhatian",
			value: countPerhatian,
			tone: "bg-rose-50/70 border-rose-100 hover:border-rose-300",
			activeTone: "bg-rose-50 border-rose-500",
			valueTone: "text-rose-700",
		},
		{
			key: "proses",
			label: "Berproses",
			value: countProses,
			tone: "bg-amber-50/70 border-amber-100 hover:border-amber-300",
			activeTone: "bg-amber-50 border-amber-500",
			valueTone: "text-amber-700",
		},
		{
			key: "selesai",
			label: "Aman / ACC",
			value: countAman + countAcc,
			tone: "bg-emerald-50/70 border-emerald-100 hover:border-emerald-300",
			activeTone: "bg-emerald-50 border-emerald-500",
			valueTone: "text-emerald-700",
		},
		{
			key: "absensi",
			label: "Absensi ≥ 80%",
			value: countAttendanceOk,
			tone: "bg-indigo-50/70 border-indigo-100 hover:border-indigo-300",
			activeTone: "bg-indigo-50 border-indigo-500",
			valueTone: "text-indigo-700",
		},
	];

	const hasActiveFilter =
		(searchQuery !== undefined ? searchQuery : localSearch).trim() !== "" ||
		selectedCohort !== "all" ||
		selectedRombel !== "all" ||
		selectedStatus !== "all";

	// Daftar angkatan hanya tampil saat tidak ada angkatan/pencarian/status aktif;
	// selain itu tabel mahasiswa (satu angkatan, atau hasil lintas angkatan).
	const searchActive =
		(searchQuery !== undefined ? searchQuery : localSearch).trim() !== "";
	const showStudents =
		selectedCohort !== "all" || searchActive || selectedStatus !== "all";

	const activeFilterCount = [
		selectedCohort,
		selectedRombel,
		selectedStatus,
	].filter((v) => v !== "all").length;

	const resetFilters = () => {
		setLocalSearch("");
		setSearchQuery?.("");
		setSelectedCohort("all");
		setSelectedRombel("all");
		setSelectedStatus("all");
	};

	const periksaHref = (id: number | string) =>
		`/dashboard/students/${id}?tab=akademik`;

	return (
		<div className="space-y-4 sm:space-y-6 pb-12">
			{/* Header ringkas */}
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h1 className="text-xl sm:text-2xl font-bold text-slate-900">
						Dashboard Akademik
					</h1>
					<p className="hidden sm:block text-slate-500 text-sm mt-0.5">
						Monitoring kelulusan UTS/UAS, kehadiran, input PDDIKTI, dan
						penilaian sikap mahasiswa.
					</p>
				</div>
				{hasRole(user, "akademik", "superadmin") && (
					<AkademikAdminTools
						cohorts={availableCohorts}
						rombels={availableRombels}
						onUpdate={onUpdate}
					/>
				)}
			</div>

			{/* Verifikasi selfie presensi & peringatan fraud */}
			<SelfieAttendanceNotificationWidget />

			{/* KPI: klik untuk memfilter tabel */}
			<div className="-mx-6 flex snap-x gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-5">
				{kpiTiles.map((k) => {
					const active = selectedStatus === k.key;
					return (
						<button
							key={k.key}
							type="button"
							aria-pressed={active}
							onClick={() =>
								setSelectedStatus(active || k.key === "all" ? "all" : k.key)
							}
							className={`min-w-32 shrink-0 snap-start rounded-xl border p-3 text-left transition-colors sm:min-w-0 sm:p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 ${
								active ? k.activeTone : k.tone
							}`}
						>
							<span
								className={`block text-xl sm:text-3xl font-bold leading-none tabular-nums ${k.valueTone}`}
							>
								{k.value}
							</span>
							<span className="mt-1 block whitespace-nowrap text-xs sm:mt-1.5 sm:whitespace-normal sm:text-sm font-medium leading-tight text-slate-700">
								{k.label}
							</span>
						</button>
					);
				})}
			</div>

			{selectedStatus !== "all" && (
				<div className="flex items-center gap-2 text-xs text-slate-600">
					<span>Filter aktif:</span>
					<button
						type="button"
						onClick={() => setSelectedStatus("all")}
						className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium hover:bg-slate-50"
					>
						{statusFilterLabel(selectedStatus)}
						<X className="w-3 h-3" />
					</button>
				</div>
			)}

			{/* AKD-085/086: KRS yang lewat masa pemeriksaan PA */}
			<KrsApprovalList variant="akademik" />

			<section className="rounded-xl border border-slate-200 bg-white">
				{/* Judul + toolbar filter (baris sendiri agar tidak berdesakan) */}
				<div className="space-y-3 p-3 sm:space-y-4 sm:p-6">
					{showStudents && selectedCohort !== "all" && (
						<Button
							type="button"
							variant="ghost"
							onClick={() => setSelectedCohort("all")}
							className="-ml-2 h-9 gap-1.5 px-2 text-sm font-medium text-slate-600 hover:text-[#0517B0]"
						>
							<ArrowLeft className="w-4 h-4" />
							Semua Angkatan
						</Button>
					)}
					<div className="flex items-baseline justify-between gap-2 sm:block">
						<h2 className="text-base sm:text-lg font-bold text-slate-900">
							{!showStudents
								? "Daftar Angkatan"
								: selectedCohort !== "all"
									? cohortLabel(selectedCohort)
									: "Daftar Mahasiswa"}
						</h2>
						<p className="text-xs sm:text-sm text-slate-500 sm:mt-0.5">
							{!showStudents ? (
								<>
									{cohortGroups.length} angkatan · {totalStudents} mahasiswa
								</>
							) : (
								<>
									<span className="sm:hidden tabular-nums">
										{filteredData.length}/{totalStudents}
									</span>
									<span className="hidden sm:inline">
										{selectedCohort !== "all" &&
											cohortPeriod(selectedCohort) &&
											`${cohortPeriod(selectedCohort)} · `}
										Menampilkan {filteredData.length} dari {totalStudents}{" "}
										mahasiswa
										{selectedCohort === "all" ? " terdaftar." : "."}
									</span>
								</>
							)}
						</p>
					</div>

					<div className="flex flex-col gap-2.5 md:flex-row md:items-center">
						<div className="flex items-center gap-2 md:contents">
							<div className="relative w-full md:flex-1 md:max-w-md">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
								<Input
									placeholder="Cari nama, NIM, peminatan, WA..."
									className="pl-9 h-10 text-sm bg-white border-slate-200"
									value={searchQuery !== undefined ? searchQuery : localSearch}
									onChange={(e) => {
										setLocalSearch(e.target.value);
										setSearchQuery?.(e.target.value);
									}}
								/>
							</div>
							<Button
								type="button"
								variant="outline"
								aria-expanded={filterOpen}
								aria-controls="filter-akademik"
								onClick={() => setFilterOpen((v) => !v)}
								className={`${showStudents ? "" : "hidden"} md:hidden h-10 shrink-0 gap-1.5 border-slate-200 px-3 text-sm font-medium text-slate-700`}
							>
								<SlidersHorizontal className="w-4 h-4" />
								Filter
								{activeFilterCount > 0 && (
									<span className="rounded-full bg-[#0517B0] px-1.5 text-xs font-semibold tabular-nums text-white">
										{activeFilterCount}
									</span>
								)}
							</Button>
						</div>

						<div
							id="filter-akademik"
							className={`${showStudents && filterOpen ? "grid" : "hidden"} grid-cols-2 gap-2.5 ${showStudents ? "md:flex" : ""} md:items-center`}
						>
							<Select
								value={selectedCohort}
								onValueChange={(val) => setSelectedCohort(val || "all")}
							>
								<SelectTrigger className="w-full md:w-44 h-10 text-sm bg-white border-slate-200">
									<SelectValue placeholder="Angkatan">
										{selectedCohort === "all"
											? "Semua Angkatan"
											: cohortLabel(selectedCohort)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Angkatan</SelectItem>
									{availableCohorts.map((cohort) => (
										<SelectItem key={cohort} value={cohort}>
											Angkatan {cohort}
										</SelectItem>
									))}
									{hasNoCohort && (
										<SelectItem value={NO_COHORT_KEY}>
											Tanpa Angkatan
										</SelectItem>
									)}
								</SelectContent>
							</Select>

							<Select
								value={selectedRombel}
								onValueChange={(val) => setSelectedRombel(val || "all")}
							>
								<SelectTrigger className="w-full md:w-40 h-10 text-sm bg-white border-slate-200">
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
								<SelectTrigger className="col-span-2 w-full md:col-span-1 md:w-52 h-10 text-sm bg-white border-slate-200">
									<SelectValue placeholder="Status Filter">
										{selectedStatus === "all"
											? "Semua Status"
											: statusFilterLabel(selectedStatus)}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Status</SelectItem>
									<SelectItem value="butuh_perhatian">
										Perlu Perhatian
									</SelectItem>
									<SelectItem value="proses">Berproses</SelectItem>
									<SelectItem value="aman">Aman</SelectItem>
									<SelectItem value="acc">Sudah ACC</SelectItem>
									<SelectItem value="selesai">Aman / ACC</SelectItem>
									<SelectItem value="absensi">Absensi ≥ 80%</SelectItem>
									<SelectItem value="pddikti_menunggu">
										Belum terdaftar PDDIKTI
									</SelectItem>
								</SelectContent>
							</Select>

							{hasActiveFilter && (
								<Button
									variant="outline"
									size="sm"
									onClick={resetFilters}
									className="col-span-2 md:col-span-1 h-10 px-3 text-sm border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 gap-1.5 font-medium"
								>
									<RotateCcw className="w-3.5 h-3.5 text-slate-500" />
									Reset
								</Button>
							)}
						</div>
						{hasActiveFilter && !filterOpen && (
							<button
								type="button"
								onClick={resetFilters}
								className="md:hidden inline-flex items-center gap-1.5 self-start text-xs font-medium text-slate-600 underline underline-offset-2"
							>
								<RotateCcw className="w-3 h-3" />
								Reset filter
							</button>
						)}
					</div>
				</div>

				{!showStudents && (
					<CohortSummary
						groups={cohortGroups}
						onOpen={(cohort) => setSelectedCohort(cohort)}
					/>
				)}

				{showStudents && (
					<>
						{/* Desktop & tablet: tabel */}
						<div className="hidden md:block overflow-x-auto border-t border-slate-200">
							<Table>
								<TableHeader className="bg-slate-100/80">
									<TableRow className="border-slate-200 hover:bg-transparent">
										<TableHead className="min-w-48 py-3 pl-6 text-xs font-semibold text-slate-600">
											Mahasiswa
										</TableHead>
										<TableHead className="py-3 text-xs font-semibold text-slate-600">
											Peminatan
										</TableHead>
										<TableHead className="hidden 2xl:table-cell py-3 text-xs font-semibold text-slate-600">
											WhatsApp
										</TableHead>
										<TableHead className="py-3 text-xs font-semibold text-slate-600 w-56">
											Progres Akademik
										</TableHead>
										<TableHead className="py-3 text-xs font-semibold text-slate-600 w-40">
											Status
										</TableHead>
										<TableHead className="py-3 pr-6 text-right w-32">
											<span className="sr-only">Aksi</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{paginatedData.map((s: any) => {
										const {
											items,
											completed,
											total,
											isDone,
											attendancePct,
											attendanceOk,
										} = getAcademicChecklist(s);
										const pill =
											STATUS_PILL[statusOf(s)] ?? STATUS_PILL.BUTUH_PERHATIAN;
										const waUrl = formatWhatsAppUrl(s.student?.phone);

										return (
											<TableRow
												key={s.student.id}
												className="border-slate-100 hover:bg-blue-50/40 transition-colors"
											>
												{/* Mahasiswa */}
												<TableCell className="py-4 pl-6 whitespace-normal min-w-0">
													<Link
														href={`/dashboard/students/${s.student.id}/profile`}
														className="font-semibold text-slate-900 text-sm hover:text-[#0517B0] hover:underline underline-offset-2 [overflow-wrap:anywhere] rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
														title="Lihat profil mahasiswa"
													>
														{s.student.name}
													</Link>
													<div className="mt-0.5 text-xs text-slate-500">
														<span className="font-mono">
															{s.student.nim || "Belum ada NIM"}
														</span>
														{s.student.cohort && (
															<span> · Angkatan {s.student.cohort}</span>
														)}
														<span> · {s.student.rombel || "Kelas A"}</span>
													</div>
													{/* WA di bawah nama saat kolom WhatsApp disembunyikan (<1536px) */}
													{waUrl && (
														<a
															href={waUrl}
															target="_blank"
															rel="noopener noreferrer"
															className="2xl:hidden mt-1 inline-flex items-center gap-1 text-xs font-mono text-slate-600 hover:text-emerald-700"
															aria-label={`Chat WhatsApp ${s.student.name}`}
														>
															<MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
															{s.student.phone}
														</a>
													)}
												</TableCell>

												{/* Peminatan (dengan bendera) */}
												<TableCell className="py-4 whitespace-normal">
													<PeminatanBadge
														subProgram={s.student.subProgram}
														destinationCountry={s.student.destinationCountry}
														program={s.student.program}
														variant="inline"
														className="text-sm"
													/>
												</TableCell>

												{/* WhatsApp */}
												<TableCell className="hidden 2xl:table-cell py-4">
													{s.student?.phone ? (
														waUrl ? (
															<a
																href={waUrl}
																target="_blank"
																rel="noopener noreferrer"
																className="inline-flex items-center gap-1.5 text-sm font-mono text-slate-700 hover:text-emerald-700 transition-colors"
																title="Chat WhatsApp"
															>
																<MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
																{s.student.phone}
															</a>
														) : (
															<span className="text-sm font-mono text-slate-700">
																{s.student.phone}
															</span>
														)
													) : (
														<span className="text-slate-400 text-sm">—</span>
													)}
												</TableCell>

												{/* Progres: bar + kehadiran; tooltip rincian 7 indikator */}
												<TableCell className="py-4">
													<TooltipProvider>
														<Tooltip>
															<TooltipTrigger className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
																<ProgressBar
																	completed={completed}
																	total={total}
																	isDone={isDone}
																/>
																<span
																	className={`mt-1 block text-xs ${
																		attendancePct === null
																			? "text-slate-400"
																			: attendanceOk
																				? "text-emerald-700"
																				: "text-amber-700"
																	}`}
																>
																	{attendancePct === null
																		? "Belum ada data kehadiran"
																		: `Hadir ${attendancePct}%`}
																</span>
																{hasLowGpa(s.academic?.gpa) && (
																	<span className="mt-0.5 block text-xs font-semibold text-rose-700">
																		IPK {(s.academic.gpa / 100).toFixed(2)}{" "}
																		(peringatan)
																	</span>
																)}
															</TooltipTrigger>
															<TooltipContent className="bg-slate-900 text-white rounded-lg px-3 py-2 text-xs">
																<ul className="space-y-1">
																	{items.map((it) => (
																		<li
																			key={it.name}
																			className="flex items-center gap-2"
																		>
																			<span
																				className={
																					it.done
																						? "text-emerald-400"
																						: "text-rose-400"
																				}
																				aria-hidden="true"
																			>
																				{it.done ? "✓" : "✗"}
																			</span>
																			{it.name}
																			<span className="sr-only">
																				{it.done ? "lengkap" : "belum lengkap"}
																			</span>
																		</li>
																	))}
																</ul>
															</TooltipContent>
														</Tooltip>
													</TooltipProvider>
												</TableCell>

												{/* Status */}
												<TableCell className="py-4">
													<span
														className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pill.className}`}
													>
														<span
															className={`size-1.5 rounded-full ${pill.dot}`}
														/>
														{pill.label}
													</span>
												</TableCell>

												{/* Aksi: hanya tombol Periksa */}
												<TableCell className="py-4 pr-6 text-right">
													<Button
														size="sm"
														variant="outline"
														onClick={() =>
															router.push(periksaHref(s.student.id))
														}
														className="h-9 px-3 text-sm font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 hover:text-[#0517B0] gap-1"
														title="Periksa Berkas & Modul Akademik"
													>
														Periksa
														<ChevronRight className="w-4 h-4" />
													</Button>
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</div>

						{/* Mobile: daftar satu kolom, tanpa scroll horizontal */}
						<ul className="md:hidden divide-y divide-slate-100 border-t border-slate-200">
							{paginatedData.map((s: any) => {
								const {
									completed,
									total,
									isDone,
									attendancePct,
									attendanceOk,
								} = getAcademicChecklist(s);
								const pill =
									STATUS_PILL[statusOf(s)] ?? STATUS_PILL.BUTUH_PERHATIAN;
								const waUrl = formatWhatsAppUrl(s.student?.phone);
								return (
									<li key={s.student.id} className="space-y-2.5 p-4">
										<div className="min-w-0">
											<Link
												href={`/dashboard/students/${s.student.id}/profile`}
												className="font-semibold text-slate-900 text-base [overflow-wrap:anywhere] hover:text-[#0517B0]"
											>
												{s.student.name}
											</Link>
											<div className="mt-0.5 text-xs text-slate-500">
												<span className="font-mono">
													{s.student.nim || "Belum ada NIM"}
												</span>
												{s.student.cohort && (
													<span> · Angkatan {s.student.cohort}</span>
												)}
												<span> · {s.student.rombel || "Kelas A"}</span>
											</div>
										</div>
										<PeminatanBadge
											subProgram={s.student.subProgram}
											destinationCountry={s.student.destinationCountry}
											program={s.student.program}
											variant="inline"
											className="text-sm min-w-0"
										/>
										<ProgressBar
											completed={completed}
											total={total}
											isDone={isDone}
										/>
										<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
											<span
												className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pill.className}`}
											>
												<span className={`size-1.5 rounded-full ${pill.dot}`} />
												{pill.label}
											</span>
											{attendancePct !== null && (
												<span
													className={`text-xs ${attendanceOk ? "text-emerald-700" : "text-amber-700"}`}
												>
													Hadir {attendancePct}%
												</span>
											)}
											{waUrl && (
												<a
													href={waUrl}
													target="_blank"
													rel="noopener noreferrer"
													className="inline-flex min-h-11 items-center gap-1 text-xs font-mono text-slate-700"
													aria-label={`Chat WhatsApp ${s.student.name}`}
												>
													<MessageCircle className="w-4 h-4 text-emerald-600" />
													{s.student.phone}
												</a>
											)}
										</div>
										<Button
											variant="outline"
											onClick={() => router.push(periksaHref(s.student.id))}
											className="w-full h-11 text-sm font-semibold text-[#0517B0] border-blue-200 hover:bg-blue-50 hover:text-[#0517B0] gap-1"
										>
											Periksa
											<ChevronRight className="w-4 h-4" />
										</Button>
									</li>
								);
							})}
						</ul>

						{filteredData.length === 0 && (
							<div className="border-t border-slate-200 px-4 py-12 text-center">
								<p className="text-sm font-semibold text-slate-700">
									Tidak ada mahasiswa yang cocok.
								</p>
								<p className="text-sm text-slate-500 mt-1">
									Ubah kata kunci atau filter, atau tekan Reset.
								</p>
							</div>
						)}

						<div className="border-t border-slate-200">
							<TablePagination
								currentPage={currentPage}
								totalItems={filteredData.length}
								pageSize={pageSize}
								onPageChange={setCurrentPage}
								itemName="Mahasiswa Akademik"
							/>
						</div>
					</>
				)}
			</section>
		</div>
	);
}
