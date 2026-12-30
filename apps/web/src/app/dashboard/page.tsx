"use client";

import { RotateCcw, Search } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
	getStudentAccDetails,
	hitungKondisi,
} from "@/components/dashboards/evaluasi/accChecklist";
import { EvaluasiTable } from "@/components/dashboards/evaluasi/EvaluasiTable";
import {
	KONDISI,
	KondisiDivisiChart,
} from "@/components/dashboards/evaluasi/KondisiDivisiChart";
import { RingkasanAngka } from "@/components/dashboards/evaluasi/RingkasanAngka";

const DosenDashboard = dynamic(
	() =>
		import("@/components/dashboards/DosenDashboard").then(
			(mod) => mod.DosenDashboard,
		),
	{ ssr: false },
);

import { SelfieAttendanceNotificationWidget } from "@/components/dashboards/SelfieAttendanceNotificationWidget";
import { SharedDashboardLoader } from "@/components/dashboards/SharedDashboardLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useCrmRules } from "@/hooks/useCrmRules";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useStudentsList } from "@/hooks/useStudentsList";
import { getUserRoles, useAuthStore } from "@/store";

const ROLE_HOME: [string, string][] = [
	["dosen", "/dashboard/mata-kuliah"],
	["pmb", "/dashboard/pmb"],
	["crm", "/dashboard/crm"],
	["akademik", "/dashboard/akademik"],
	["pa", "/dashboard/pa"],
	["magang", "/dashboard/magang"],
	["finance", "/dashboard/finance"],
	["evaluator", "/dashboard/evaluator"],
];

export default function DashboardPage() {
	const router = useRouter();
	const { user, isAuthenticated, hasHydrated } = useAuthStore();

	const [page, setPage] = useState(1);
	const limit = 50;
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedStatus, setSelectedStatus] = useState<string>("all");

	const userRoles = getUserRoles(user);
	const isExecutive = Boolean(
		user &&
			(user.role === "superadmin" ||
				user.role === "director" ||
				user.role === "direktur" ||
				userRoles.includes("superadmin") ||
				userRoles.includes("director") ||
				userRoles.includes("direktur")),
	);

	// Non-superadmin tidak punya menu "Dashboard"; arahkan ke halaman utama
	// di menunya. Urutan sama dengan prioritas role di bawah.
	const roleHome =
		user && !isExecutive
			? ROLE_HOME.find(
					([role]) => user.role === role || userRoles.includes(role),
				)?.[1]
			: undefined;

	const isFilterActive =
		searchQuery.trim() !== "" ||
		selectedCohort !== "all" ||
		selectedStatus !== "all";

	const resetFilters = () => {
		setSearchQuery("");
		setSelectedCohort("all");
		setSelectedStatus("all");
	};

	// Reset page when filter changes
	useEffect(() => {
		setPage(1);
	}, [searchQuery, selectedCohort, selectedStatus]);

	// Server-Side Summary Aggregation (super fast SQL aggregation, cached)
	const { data: summary } = useDashboardSummary({
		cohort: selectedCohort,
		enabled: isExecutive,
	});

	// Semua mahasiswa sekaligus (cache sama dengan Data Mahasiswa): kondisi dihitung
	// dari progres 5 divisi, bukan dari kolom overall_status yang tak pernah diperbarui.
	// shortcut: filter & halaman di klien, pindahkan ke server bila data > ~2000 mahasiswa
	// Aturan ACC CRM (Pengaturan) ikut menentukan progres CRM
	const crmRules = useCrmRules();
	const { data: studentsResult, isLoading: isStudentsLoading } =
		useStudentsList({
			all: true,
			enabled: isExecutive,
		});

	const allRows = useMemo(
		() =>
			(studentsResult?.data || []).map((s) => ({
				s,
				acc: getStudentAccDetails(s, crmRules),
			})),
		[studentsResult?.data, crmRules],
	);
	const cohortRows = allRows.filter(
		({ s }) =>
			selectedCohort === "all" || String(s.student.cohort) === selectedCohort,
	);
	const kondisi = hitungKondisi(cohortRows.map((r) => r.acc.overallStatus));
	const q = searchQuery.trim().toLowerCase();
	const filteredRows = cohortRows.filter(
		({ s, acc }) =>
			(selectedStatus === "all" || acc.overallStatus === selectedStatus) &&
			(!q ||
				s.student.name.toLowerCase().includes(q) ||
				(s.student.nim || "").toLowerCase().includes(q)),
	);
	const rows = filteredRows.slice((page - 1) * limit, page * limit);

	// Cohorts strictly from database summary or loaded students (no dummy fallbacks)
	const cohortYears = useMemo(() => {
		if (summary?.cohorts && summary.cohorts.length > 0) {
			return summary.cohorts;
		}
		return Array.from(new Set(allRows.map(({ s }) => s.student.cohort)))
			.filter(Boolean)
			.sort((a, b) => b - a);
	}, [summary?.cohorts, allRows]);

	useEffect(() => {
		if (!hasHydrated) return;
		if (!isAuthenticated) {
			router.push("/login");
			return;
		}
		if (roleHome) router.replace(roleHome);
	}, [isAuthenticated, hasHydrated, router, roleHome]);

	if (!isAuthenticated || !user) {
		return null;
	}

	if (roleHome) {
		return (
			<p className="p-12 text-center text-sm text-slate-500" role="status">
				Memuat…
			</p>
		);
	}

	// 1. Superadmin & Directors view the Master Executive Dashboard
	if (isExecutive) {
		if (isStudentsLoading) {
			return (
				<p className="p-12 text-center text-sm text-slate-500" role="status">
					Memuat data mahasiswa…
				</p>
			);
		}
		// Proceed down to render Superadmin Executive Dashboard
	} else if (user?.role === "dosen" || userRoles.includes("dosen")) {
		return <DosenDashboard user={user} />;
	} else if (user?.role === "pmb" || userRoles.includes("pmb")) {
		return <SharedDashboardLoader module="pmb" />;
	} else if (user?.role === "crm" || userRoles.includes("crm")) {
		return <SharedDashboardLoader module="crm" />;
	} else if (user?.role === "akademik" || userRoles.includes("akademik")) {
		return <SharedDashboardLoader module="akademik" />;
	} else if (user?.role === "pa" || userRoles.includes("pa")) {
		return <SharedDashboardLoader module="pa" />;
	} else if (user?.role === "magang" || userRoles.includes("magang")) {
		return <SharedDashboardLoader module="magang" />;
	} else if (user?.role === "finance" || userRoles.includes("finance")) {
		return <SharedDashboardLoader module="finance" />;
	} else if (user?.role === "evaluator" || userRoles.includes("evaluator")) {
		return <SharedDashboardLoader module="evaluator" />;
	} else {
		return (
			<div className="p-12 text-center text-slate-500">
				<p className="text-base font-bold text-slate-700">
					Selamat datang di Nusadaya Academy
				</p>
				<p className="text-xs text-slate-400 mt-1">
					Silakan pilih menu panel di bilah samping navigasi.
				</p>
			</div>
		);
	}

	return (
		<div className="mx-auto max-w-[1400px] space-y-6 pb-12">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Dashboard Super Admin
				</h1>
				<Select
					value={selectedCohort}
					onValueChange={(val) => setSelectedCohort(val || "all")}
				>
					<SelectTrigger
						aria-label="Angkatan"
						className="w-full border-slate-200 bg-white text-sm font-medium text-slate-700 data-[size=default]:h-11 sm:data-[size=default]:h-9 sm:w-[170px]"
					>
						<SelectValue placeholder="Angkatan">
							{selectedCohort === "all"
								? "Semua Angkatan"
								: `Angkatan ${selectedCohort}`}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">Semua Angkatan</SelectItem>
						{cohortYears.map((year) => (
							<SelectItem key={year} value={year.toString()}>
								Angkatan {year}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<SelfieAttendanceNotificationWidget />

			<RingkasanAngka
				items={[
					{ label: "Total Mahasiswa", value: cohortRows.length },
					{ label: "ACC Lengkap", value: kondisi.ACC },
					{ label: "Aman", value: kondisi.AMAN },
					{ label: "Berproses", value: kondisi.PROSES },
					{ label: "Butuh Perhatian", value: kondisi.BUTUH_PERHATIAN },
					{
						label: "Layak Berangkat",
						value: summary?.evaluator?.layakBerangkat || 0,
					},
				]}
			/>

			<section
				aria-labelledby="kondisi-divisi"
				className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
			>
				<div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
					<h2
						id="kondisi-divisi"
						className="text-base font-semibold text-slate-900"
					>
						Kondisi per Divisi
					</h2>
					<Link
						href="/dashboard/evaluator"
						className="inline-flex min-h-11 items-center text-sm font-medium text-[#0517B0] hover:underline sm:min-h-9"
					>
						Buka Keputusan Final
					</Link>
				</div>
				<KondisiDivisiChart details={cohortRows.map((r) => r.acc)} />
			</section>

			<section
				aria-labelledby="daftar-mahasiswa"
				className="overflow-hidden rounded-xl border border-slate-200 bg-white"
			>
				<div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
					<h2
						id="daftar-mahasiswa"
						className="text-base font-semibold text-slate-900"
					>
						Mahasiswa
					</h2>
					<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
						<div className="relative sm:w-60">
							<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
							<Input
								aria-label="Cari NIM atau nama"
								placeholder="Cari NIM atau Nama..."
								className="h-11 border-slate-200 bg-white pl-9 text-base sm:h-9 sm:text-sm"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
							/>
						</div>
						<Select
							value={selectedStatus}
							onValueChange={(val) => setSelectedStatus(val || "all")}
						>
							<SelectTrigger
								aria-label="Status"
								className="w-full border-slate-200 bg-white text-sm text-slate-700 data-[size=default]:h-11 sm:data-[size=default]:h-9 sm:w-[160px]"
							>
								<SelectValue placeholder="Status Filter">
									{selectedStatus === "all"
										? "Semua Status"
										: selectedStatus === "ACC"
											? "ACC Lengkap"
											: KONDISI.find((k) => k.key === selectedStatus)?.label}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Status</SelectItem>
								{KONDISI.map((k) => (
									<SelectItem key={k.key} value={k.key}>
										{k.key === "ACC" ? "ACC Lengkap" : k.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{isFilterActive && (
							<Button
								variant="outline"
								onClick={resetFilters}
								className="h-11 gap-1.5 border-slate-200 px-3 text-sm text-slate-600 sm:h-9"
							>
								<RotateCcw className="h-3.5 w-3.5" />
								Reset
							</Button>
						)}
					</div>
				</div>

				<EvaluasiTable
					rows={rows.map((r) => r.s)}
					totalItems={filteredRows.length}
					currentPage={page}
					pageSize={limit}
					onPageChange={setPage}
					detailQuery=""
				/>
			</section>
		</div>
	);
}
