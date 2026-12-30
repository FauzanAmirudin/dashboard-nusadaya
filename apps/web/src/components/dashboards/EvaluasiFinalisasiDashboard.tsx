"use client";

import { RotateCcw, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { StatusRequestList } from "@/components/panels/akademik/StatusRequestList";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCrmRules } from "@/hooks/useCrmRules";
import { calculateCohortFromYear } from "@/lib/cohort-generator";
import { api } from "@/lib/eden";
import { getStudentAccDetails } from "./evaluasi/accChecklist";
import { EvaluasiTable } from "./evaluasi/EvaluasiTable";
import { FinalisasiTable } from "./evaluasi/FinalisasiTable";
import { DepartureDialog } from "./evaluasi/KeputusanDialogs";

interface EvaluasiFinalisasiDashboardProps {
	data: any[];
	searchQuery: string;
	setSearchQuery: (val: string) => void;
	user: any;
	onUpdate?: () => void;
}

const DECISION_FILTER_LABEL: Record<string, string> = {
	all: "Semua Keputusan",
	layak_berangkat: "Layak Berangkat",
	ttd_kontrak: "TTD Kontrak",
	lanjut_interview: "Lanjut Interview",
	remedial: "Belum Layak",
	menunggu: "Menunggu",
};

export function EvaluasiFinalisasiDashboard({
	data,
	searchQuery,
	setSearchQuery,
	user,
	onUpdate,
}: EvaluasiFinalisasiDashboardProps) {
	const searchParams = useSearchParams();
	const crmRules = useCrmRules();
	const initialTab =
		searchParams.get("tab") === "finalisasi" ? "finalisasi" : "evaluasi";

	const [activeTab, setActiveTab] = useState<string>(initialTab);
	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedDecisionFilter, setSelectedDecisionFilter] =
		useState<string>("all");
	const [selectedStatusFilter, setSelectedStatusFilter] =
		useState<string>("all");
	const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

	// Departure Setting Modal State
	const [departureModalOpen, setDepartureModalOpen] = useState(false);
	const [departureStudent, setDepartureStudent] = useState<any | null>(null);
	const [departureDate, setDepartureDate] = useState<string>("");
	const [directorNotes, setDirectorNotes] = useState<string>("");
	const [confidentialNotes, setConfidentialNotes] = useState<string>("");
	const [isSavingDeparture, setIsSavingDeparture] = useState(false);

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

	// Filtered for Main Table (Evaluasi Tab)
	const filteredData = useMemo(() => {
		if (!data) return [];
		return data.filter((s: any) => {
			// Search filter
			const q = searchQuery.toLowerCase();
			const matchSearch =
				!q ||
				(s.student?.name || "").toLowerCase().includes(q) ||
				(s.student?.nim || "").toLowerCase().includes(q) ||
				(s.student?.phone || "").toLowerCase().includes(q) ||
				(s.student?.program || "").toLowerCase().includes(q);

			// Cohort filter
			const matchCohort =
				selectedCohort === "all" ||
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort)));

			// Decision filter
			const studentDecision = s.decision?.evaluatorDecision || "menunggu";
			const matchDecision =
				selectedDecisionFilter === "all" ||
				studentDecision === selectedDecisionFilter;

			// Status filter
			const { isAllAcc, overallStatus } = getStudentAccDetails(s, crmRules);
			let matchStatus = true;
			if (selectedStatusFilter === "acc_lengkap") matchStatus = isAllAcc;
			if (selectedStatusFilter === "aman")
				matchStatus = overallStatus === "AMAN";
			if (selectedStatusFilter === "proses")
				matchStatus = overallStatus === "PROSES";
			if (selectedStatusFilter === "butuh_perhatian")
				matchStatus = overallStatus === "BUTUH_PERHATIAN";
			if (selectedStatusFilter === "layak_berangkat")
				matchStatus =
					s.decision?.evaluatorDecision === "layak_berangkat" ||
					s.decision?.isApprovedByDirector === true;

			return matchSearch && matchCohort && matchDecision && matchStatus;
		});
	}, [
		data,
		searchQuery,
		selectedCohort,
		selectedDecisionFilter,
		selectedStatusFilter,
	]);

	// Filtered for Candidates Tab (Layak Berangkat or Approved)
	const candidatesData = useMemo(() => {
		return filteredData.filter(
			(s: any) =>
				s.decision?.evaluatorDecision === "layak_berangkat" ||
				s.decision?.isApprovedByDirector === true,
		);
	}, [filteredData]);

	// Pagination States
	const [evaluasiPage, setEvaluasiPage] = useState(1);
	const [evaluasiPageSize, setEvaluasiPageSize] = useState(20);
	const [finalisasiPage, setFinalisasiPage] = useState(1);
	const [finalisasiPageSize, setFinalisasiPageSize] = useState(20);

	useEffect(() => {
		setEvaluasiPage(1);
		setFinalisasiPage(1);
	}, [
		searchQuery,
		selectedCohort,
		selectedDecisionFilter,
		selectedStatusFilter,
	]);

	const paginatedEvaluasiData = useMemo(() => {
		const start = (evaluasiPage - 1) * evaluasiPageSize;
		return filteredData.slice(start, start + evaluasiPageSize);
	}, [filteredData, evaluasiPage, evaluasiPageSize]);

	const paginatedFinalisasiData = useMemo(() => {
		const start = (finalisasiPage - 1) * finalisasiPageSize;
		return candidatesData.slice(start, start + finalisasiPageSize);
	}, [candidatesData, finalisasiPage, finalisasiPageSize]);

	const cohortData = useMemo(() => {
		if (!data) return [];
		if (selectedCohort === "all") return data;
		return data.filter(
			(s: any) => s.student?.cohort?.toString() === selectedCohort,
		);
	}, [data, selectedCohort]);

	// KPI Stats based on selected cohort (matching /dashboard/students)
	const totalStudents = cohortData.length;
	const countAccLengkap = cohortData.filter(
		(s: any) => getStudentAccDetails(s, crmRules).isAllAcc,
	).length;
	const countAman = cohortData.filter(
		(s: any) => getStudentAccDetails(s, crmRules).overallStatus === "AMAN",
	).length;
	const countProses = cohortData.filter(
		(s: any) => getStudentAccDetails(s, crmRules).overallStatus === "PROSES",
	).length;
	const countPerhatian = cohortData.filter(
		(s: any) =>
			getStudentAccDetails(s, crmRules).overallStatus === "BUTUH_PERHATIAN",
	).length;
	const countLayakBerangkat = cohortData.filter(
		(s: any) =>
			s.decision?.evaluatorDecision === "layak_berangkat" ||
			s.decision?.isApprovedByDirector === true,
	).length;

	// Handle Open Departure Setting
	const handleOpenDeparture = (studentItem: any) => {
		setDepartureStudent(studentItem);
		setDepartureDate(
			studentItem.decision?.departureDate
				? new Date(studentItem.decision.departureDate)
						.toISOString()
						.split("T")[0]
				: "",
		);
		setDirectorNotes(studentItem.decision?.notes || "");
		setConfidentialNotes(studentItem.decision?.confidentialNotes || "");
		setDepartureModalOpen(true);
	};

	// Save Departure & Director Approval
	const handleSaveDeparture = async (isApproved: boolean) => {
		if (!departureStudent) return;
		setIsSavingDeparture(true);
		try {
			const res = await api.students[departureStudent.student.id][
				"final-decision"
			]["director-approval"].patch({
				isApproved,
				departureDate: departureDate || undefined,
				notes: directorNotes || undefined,
			});

			if (confidentialNotes) {
				await api.students[departureStudent.student.id]["final-decision"][
					"confidential-notes"
				].patch({
					confidentialNotes,
				});
			}

			if (res.data?.success) {
				toast.success(
					isApproved
						? `Persetujuan & Jadwal ${departureStudent.student.name} berhasil disimpan`
						: "Persetujuan dicabut",
				);
				setDepartureModalOpen(false);
				onUpdate?.();
			} else {
				toast.error(
					(res.error?.value as any)?.message ||
						res.data?.message ||
						"Gagal memproses data",
				);
			}
		} catch (err: any) {
			toast.error(err?.message || "Terjadi kesalahan saat menyimpan");
		} finally {
			setIsSavingDeparture(false);
		}
	};

	const statusTabs = [
		{ key: "all", label: "Semua", count: totalStudents },
		{ key: "acc_lengkap", label: "ACC Lengkap", count: countAccLengkap },
		{ key: "aman", label: "Aman", count: countAman },
		{ key: "proses", label: "Berproses", count: countProses },
		{ key: "butuh_perhatian", label: "Butuh Perhatian", count: countPerhatian },
		{
			key: "layak_berangkat",
			label: "Layak Berangkat",
			count: countLayakBerangkat,
		},
	];
	const hasActiveFilter =
		searchQuery.trim() !== "" ||
		selectedCohort !== "all" ||
		selectedStatusFilter !== "all" ||
		selectedDecisionFilter !== "all";
	const tabTriggerClass =
		"min-h-11 gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-500 data-active:bg-slate-100 data-active:font-semibold data-active:text-slate-900 sm:min-h-9";

	return (
		<div className="mx-auto max-w-[1400px] space-y-6 pb-12">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Panel Finalisasi & SK
				</h1>
				<Select
					value={selectedCohort}
					onValueChange={(val) => setSelectedCohort(val || "all")}
				>
					<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm font-medium text-slate-700 sm:h-9 sm:w-[170px]">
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
			</div>

			{/* AKD-192/195: keputusan Direksi atas DO & pengunduran diri */}
			<StatusRequestList variant="direksi" />

			<Card className="overflow-hidden rounded-xl border-slate-200/90 bg-white shadow-2xs">
				<Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
					<CardHeader className="space-y-4 border-b border-slate-100 p-4 sm:p-6">
						<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
							<TabsList className="h-auto gap-1 bg-transparent p-0">
								<TabsTrigger value="evaluasi" className={tabTriggerClass}>
									Evaluasi
									<span className="font-mono text-[11px] text-slate-500">
										{filteredData.length}
									</span>
								</TabsTrigger>
								<TabsTrigger value="finalisasi" className={tabTriggerClass}>
									Finalisasi & SK
									<span className="font-mono text-[11px] text-slate-500">
										{candidatesData.length}
									</span>
								</TabsTrigger>
							</TabsList>

							<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
								<div className="relative sm:w-60">
									<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
									<Input
										placeholder="Cari NIM, Nama, No HP..."
										className="h-11 rounded-lg border-slate-200 bg-white pl-9 text-sm sm:h-9 sm:text-xs"
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
									/>
								</div>

								{activeTab === "evaluasi" && (
									<Select
										value={selectedDecisionFilter}
										onValueChange={(val) =>
											setSelectedDecisionFilter(val || "all")
										}
									>
										<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm text-slate-700 sm:h-9 sm:w-[150px] sm:text-xs">
											<SelectValue placeholder="Keputusan">
												{DECISION_FILTER_LABEL[selectedDecisionFilter] ??
													selectedDecisionFilter}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">Semua Keputusan</SelectItem>
											<SelectItem value="layak_berangkat">
												Layak Berangkat
											</SelectItem>
											<SelectItem value="ttd_kontrak">TTD Kontrak</SelectItem>
											<SelectItem value="lanjut_interview">
												Lanjut Interview
											</SelectItem>
											<SelectItem value="remedial">Belum Layak</SelectItem>
											<SelectItem value="menunggu">Menunggu</SelectItem>
										</SelectContent>
									</Select>
								)}

								{hasActiveFilter && (
									<Button
										variant="outline"
										onClick={() => {
											setSearchQuery("");
											setSelectedCohort("all");
											setSelectedStatusFilter("all");
											setSelectedDecisionFilter("all");
										}}
										className="h-11 gap-1.5 border-slate-200 px-3 text-sm text-slate-600 sm:h-9 sm:text-xs"
									>
										<RotateCcw className="h-3.5 w-3.5" />
										Reset
									</Button>
								)}
							</div>
						</div>

						{activeTab === "evaluasi" && (
							<div className="-mx-1 flex gap-1 overflow-x-auto px-1">
								{statusTabs.map((tab) => (
									<button
										key={tab.key}
										type="button"
										onClick={() => setSelectedStatusFilter(tab.key)}
										aria-pressed={selectedStatusFilter === tab.key}
										className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors sm:min-h-9 sm:text-xs ${
											selectedStatusFilter === tab.key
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
						)}
					</CardHeader>

					<TabsContent value="evaluasi" className="m-0 p-0">
						<EvaluasiTable
							rows={paginatedEvaluasiData}
							totalItems={filteredData.length}
							currentPage={evaluasiPage}
							pageSize={evaluasiPageSize}
							onPageChange={setEvaluasiPage}
						/>
					</TabsContent>

					<TabsContent value="finalisasi" className="m-0 p-0">
						<FinalisasiTable
							rows={paginatedFinalisasiData}
							totalItems={candidatesData.length}
							currentPage={finalisasiPage}
							pageSize={finalisasiPageSize}
							onPageChange={setFinalisasiPage}
							onDeparture={handleOpenDeparture}
						/>
					</TabsContent>
				</Tabs>
			</Card>

			<DepartureDialog
				open={departureModalOpen}
				onOpenChange={setDepartureModalOpen}
				student={departureStudent}
				departureDate={departureDate}
				onDepartureDateChange={setDepartureDate}
				directorNotes={directorNotes}
				onDirectorNotesChange={setDirectorNotes}
				confidentialNotes={confidentialNotes}
				onConfidentialNotesChange={setConfidentialNotes}
				saving={isSavingDeparture}
				onSave={handleSaveDeparture}
			/>
		</div>
	);
}
