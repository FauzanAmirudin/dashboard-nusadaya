"use client";

import { RotateCcw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
	type AgencyReminder,
	AgencyRemindersCard,
} from "@/components/dashboards/finance/AgencyRemindersCard";
import { FinanceStudentTable } from "@/components/dashboards/finance/FinanceStudentTable";
import {
	calculateTotalPaidStudent,
	getStudentLatestTimestamp,
} from "@/components/dashboards/finance/financeDashboardUtils";
import { WaitingListSection } from "@/components/dashboards/finance/WaitingListSection";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { calculateCohortFromYear } from "@/lib/cohort-generator";
import { getAgencyPaymentTermsSummary } from "@/utils/panel-logic";

export function FinanceDashboard({ user, data = [] }: any) {
	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedStatus, setSelectedStatus] = useState<string>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [sortBy, setSortBy] = useState<
		"recent" | "oldest" | "name" | "paid_desc"
	>("recent");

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

	// Filter by cohort first for reactive KPI
	const cohortData = useMemo(() => {
		if (!data) return [];
		if (selectedCohort === "all") return data;
		return data.filter(
			(s: any) =>
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort))),
		);
	}, [data, selectedCohort]);

	const agencyRemindersQueue = useMemo(() => {
		const queue: AgencyReminder[] = [];

		for (const s of cohortData) {
			if (!s?.student?.id) continue;
			const terms = getAgencyPaymentTermsSummary(
				s.internship,
				s.student?.destinationCountry,
			);
			for (const term of terms) {
				if (!term.isOverdue) continue;
				queue.push({
					rowKey: `${s.student.id}-${term.key}`,
					studentId: s.student.id,
					name: s.student.name || "-",
					nim: s.student.nim ?? null,
					termKey: term.key,
					termLabel: term.key === "dp" ? "DP Agensi" : "Pelunasan Agensi",
					triggerLabel: term.triggerLabel,
					reminderText: term.reminderText,
				});
			}
		}

		return queue;
	}, [cohortData]);

	// KPI Metrics based on cohortData
	const totalStudents = cohortData.length;
	const countAcc = cohortData.filter((s: any) => s.finance?.isAcc).length;
	const countAman = cohortData.filter(
		(s: any) => s.finance?.status === "AMAN",
	).length;
	const countProses = cohortData.filter(
		(s: any) => s.finance?.status === "PROSES",
	).length;
	const countPerhatian = cohortData.filter(
		(s: any) =>
			s.finance?.status === "BUTUH_PERHATIAN" ||
			s.finance?.status === "PERLU_PERHATIAN" ||
			s.finance?.status === "TIDAK_AMAN" ||
			!s.finance?.status,
	).length;
	const countLunasRegistrasi = cohortData.filter(
		(s: any) => s.finance?.registrasiStatus || s.finance?.registrationPaid,
	).length;

	// Filtered & Sorted students for Table (Default: Dynamic Updated At)
	const filteredData = useMemo(() => {
		const q = searchQuery.toLowerCase();
		const result = cohortData.filter((s: any) => {
			const matchSearch =
				!q ||
				(s.student?.name || "").toLowerCase().includes(q) ||
				(s.student?.nim || "").toLowerCase().includes(q) ||
				(s.student?.phone || "").toLowerCase().includes(q) ||
				(s.student?.academicYear || "").toLowerCase().includes(q) ||
				(s.student?.program || "").toLowerCase().includes(q) ||
				(s.student?.subProgram || "").toLowerCase().includes(q);

			const financeStatus = s.finance?.status || "PERLU_PERHATIAN";
			let matchStatus = true;
			if (selectedStatus === "acc") matchStatus = Boolean(s.finance?.isAcc);
			if (selectedStatus === "aman") matchStatus = financeStatus === "AMAN";
			if (selectedStatus === "proses" || selectedStatus === "perhatian")
				matchStatus =
					financeStatus === "PROSES" || financeStatus === "PERLU_PERHATIAN";
			if (
				selectedStatus === "butuh_perhatian" ||
				selectedStatus === "tidak_aman"
			)
				matchStatus =
					financeStatus === "BUTUH_PERHATIAN" ||
					financeStatus === "TIDAK_AMAN" ||
					financeStatus === "PERLU_PERHATIAN";

			return matchSearch && matchStatus;
		});

		// Urutan Dinamis (Default: Paling baru diperbarui / dibuat di paling ATAS)
		return [...result].sort((a: any, b: any) => {
			if (sortBy === "name") {
				return (a.student?.name || "").localeCompare(b.student?.name || "");
			}
			if (sortBy === "paid_desc") {
				const diff =
					calculateTotalPaidStudent(b) - calculateTotalPaidStudent(a);
				if (diff !== 0) return diff;
				return (b.student?.id || 0) - (a.student?.id || 0);
			}
			if (sortBy === "oldest") {
				const timeA = getStudentLatestTimestamp(a);
				const timeB = getStudentLatestTimestamp(b);
				if (timeA !== timeB) return timeA - timeB;
				return (a.student?.id || 0) - (b.student?.id || 0);
			}
			// Default: "recent" (updatedAt/createdAt terbaru berada di paling ATAS)
			const timeA = getStudentLatestTimestamp(a);
			const timeB = getStudentLatestTimestamp(b);
			if (timeB !== timeA) {
				return timeB - timeA; // Descending: Terbaru -> Terlama
			}
			// Tie-breaker: ID terbesar (mahasiswa terdaftar paling baru) di paling atas
			return (b.student?.id || 0) - (a.student?.id || 0);
		});
	}, [cohortData, searchQuery, selectedStatus, sortBy]);

	// Reset page on filter changes
	useEffect(() => {
		setCurrentPage(1);
	}, [selectedCohort, selectedStatus, searchQuery]);

	const paginatedData = useMemo(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredData.slice(start, start + pageSize);
	}, [filteredData, currentPage]);

	const statusTabs = [
		{ key: "all", label: "Semua", count: totalStudents },
		{ key: "acc", label: "Sudah ACC", count: countAcc },
		{ key: "aman", label: "Aman", count: countAman },
		{ key: "proses", label: "Berproses", count: countProses || countPerhatian },
		{ key: "butuh_perhatian", label: "Butuh Perhatian", count: countPerhatian },
	];

	return (
		<div className="mx-auto max-w-[1400px] space-y-6 pb-12">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Dashboard Finance
				</h1>
				<Select
					value={selectedCohort}
					onValueChange={(val) => setSelectedCohort(val || "all")}
				>
					<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm font-medium text-slate-700 sm:h-9 sm:w-[170px]">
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
			</div>

			<WaitingListSection />

			<AgencyRemindersCard queue={agencyRemindersQueue} />

			<Card className="overflow-hidden rounded-xl border-slate-200/90 bg-white shadow-2xs">
				<CardHeader className="space-y-4 border-b border-slate-100 p-4 sm:p-6">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<div>
							<CardTitle className="text-base font-semibold text-slate-900">
								Data Keuangan Mahasiswa
							</CardTitle>
							<p className="mt-0.5 text-xs text-slate-500">
								{totalStudents} mahasiswa · {countLunasRegistrasi} lunas
								registrasi
							</p>
						</div>

						<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
							<div className="relative sm:w-60">
								<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
								<Input
									placeholder="Cari nama, NIM, kontak..."
									className="h-11 rounded-lg border-slate-200 bg-white pl-9 text-sm sm:h-9 sm:text-xs"
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
								/>
							</div>

							<Select
								value={sortBy}
								onValueChange={(val: any) => setSortBy(val)}
							>
								<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm text-slate-700 sm:h-9 sm:w-[145px] sm:text-xs">
									<SelectValue placeholder="Urutkan">
										{sortBy === "recent" && "Terbaru"}
										{sortBy === "oldest" && "Terlama"}
										{sortBy === "name" && "Nama (A-Z)"}
										{sortBy === "paid_desc" && "Total Bayar"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="recent">Terbaru</SelectItem>
									<SelectItem value="oldest">Terlama</SelectItem>
									<SelectItem value="name">Nama (A-Z)</SelectItem>
									<SelectItem value="paid_desc">Total Bayar</SelectItem>
								</SelectContent>
							</Select>

							{(searchQuery.trim() !== "" ||
								sortBy !== "recent" ||
								selectedCohort !== "all" ||
								selectedStatus !== "all") && (
								<Button
									variant="outline"
									onClick={() => {
										setSearchQuery("");
										setSortBy("recent");
										setSelectedCohort("all");
										setSelectedStatus("all");
									}}
									className="h-11 gap-1.5 border-slate-200 px-3 text-sm text-slate-600 sm:h-9 sm:text-xs"
								>
									<RotateCcw className="h-3.5 w-3.5" />
									Reset
								</Button>
							)}
						</div>
					</div>

					<div className="-mx-1 flex gap-1 overflow-x-auto px-1">
						{statusTabs.map((tab) => (
							<button
								key={tab.key}
								type="button"
								onClick={() => setSelectedStatus(tab.key)}
								aria-pressed={selectedStatus === tab.key}
								className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors sm:min-h-9 sm:text-xs ${
									selectedStatus === tab.key
										? "bg-slate-100 font-semibold text-slate-900"
										: "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
								}`}
							>
								{tab.label}
								<span className="font-mono text-[11px] text-slate-500">
									{tab.count}
								</span>
							</button>
						))}
					</div>
				</CardHeader>

				<FinanceStudentTable
					rows={paginatedData}
					totalItems={filteredData.length}
					currentPage={currentPage}
					pageSize={pageSize}
					onPageChange={setCurrentPage}
				/>
			</Card>
		</div>
	);
}
