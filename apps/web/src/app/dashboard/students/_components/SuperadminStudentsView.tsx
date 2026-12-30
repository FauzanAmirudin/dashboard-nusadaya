"use client";

import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { getStudentAccDetails } from "@/components/dashboards/evaluasi/accChecklist";
import { AccCell } from "@/components/dashboards/evaluasi/EvaluasiTable";
import { RingkasanAngka } from "@/components/dashboards/evaluasi/RingkasanAngka";
import {
	DecisionText,
	MoreMenu,
	StudentCell,
} from "@/components/dashboards/evaluasi/shared";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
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
import { useCrmRules } from "@/hooks/useCrmRules";
import { prefetchStudentDetail } from "@/hooks/useStudentsList";
import { calculateCohortFromYear } from "@/lib/cohort-generator";
import { API_URL } from "@/lib/eden";
import type { CrmRules } from "@/utils/panel-logic";
import { formatWhatsAppUrl, type StudentData } from "./shared";

const thClass = "py-3 text-xs font-semibold text-slate-600";

function Mahasiswa({ s }: { s: StudentData }) {
	const foto = s.student.profilePhotoUrl;
	return (
		<div className="flex min-w-0 items-start gap-3">
			<Avatar className="h-9 w-9 shrink-0 rounded-full border border-slate-200">
				{foto ? (
					<img
						src={foto.startsWith("http") ? foto : `${API_URL}${foto}`}
						alt=""
						className="h-full w-full rounded-full object-cover"
					/>
				) : (
					<AvatarPersonFallback />
				)}
			</Avatar>
			<StudentCell s={s} />
		</div>
	);
}

function WhatsApp({ phone }: { phone?: string | null }) {
	if (!phone) return <span className="text-xs text-slate-400">-</span>;
	const url = formatWhatsAppUrl(phone);
	if (!url)
		return <span className="font-mono text-xs text-slate-700">{phone}</span>;
	return (
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer"
			title="Chat WhatsApp"
			className="inline-flex min-h-11 items-center font-mono text-xs font-medium text-[#0517B0] hover:underline"
		>
			{phone}
		</a>
	);
}

function Status({ s, crmRules }: { s: StudentData; crmRules: CrmRules }) {
	return (
		<div className="space-y-1">
			<PanelStatusBadge
				status={getStudentAccDetails(s, crmRules).overallStatus}
				size="sm"
			/>
			<p className="text-xs text-slate-500">
				Keputusan: <DecisionText value={s.decision?.evaluatorDecision} />
			</p>
		</div>
	);
}

/** Tampilan master superadmin & direktur: 5 divisi, ACC, keputusan. */
export function SuperadminStudentsView({
	data,
	user,
}: {
	data: StudentData[];
	user: any;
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

	// Cohorts derived strictly from student data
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

	// Rombels derived strictly from student data
	const availableRombels = useMemo(() => {
		const rombels = new Set<string>();
		if (data && data.length > 0) {
			data.forEach((s: any) => {
				if (s.student?.rombel) rombels.add(s.student.rombel.trim());
			});
		}
		if (rombels.size === 0) {
			rombels.add("Kelas A");
			rombels.add("Kelas B");
		}
		return Array.from(rombels).sort();
	}, [data]);

	// Filtered students by Cohort, Status, and Search
	const filteredData = useMemo(() => {
		return data.filter((s) => {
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

			const { isAllAcc, overallStatus } = getStudentAccDetails(s, crmRules);
			let matchStatus = true;
			if (selectedStatus === "acc_lengkap") matchStatus = isAllAcc;
			if (selectedStatus === "aman") matchStatus = overallStatus === "AMAN";
			if (selectedStatus === "proses") matchStatus = overallStatus === "PROSES";
			if (selectedStatus === "butuh_perhatian")
				matchStatus = overallStatus === "BUTUH_PERHATIAN";
			if (selectedStatus === "layak_berangkat")
				matchStatus =
					s.decision?.evaluatorDecision === "layak_berangkat" ||
					s.decision?.isApprovedByDirector === true;

			const studentRombel = (s.student?.rombel || "Kelas A").trim();
			const matchRombel =
				selectedRombel === "all" ||
				studentRombel.toLowerCase() === selectedRombel.toLowerCase();

			return matchSearch && matchCohort && matchStatus && matchRombel;
		});
	}, [data, searchQuery, selectedCohort, selectedRombel, selectedStatus]);

	// Reset page on filter changes
	useEffect(() => {
		setCurrentPage(1);
	}, [selectedCohort, selectedRombel, selectedStatus, searchQuery]);

	const paginatedData = useMemo(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredData.slice(start, start + pageSize);
	}, [filteredData, currentPage]);

	const cohortData = useMemo(() => {
		if (selectedCohort === "all") return data;
		return data.filter(
			(s) =>
				s.student?.cohort?.toString() === selectedCohort ||
				(Number(selectedCohort) >= 2000 &&
					s.student?.cohort ===
						calculateCohortFromYear(Number(selectedCohort))),
		);
	}, [data, selectedCohort]);

	// KPI Stats based on selected cohort using 4 standardized categories
	const totalStudents = cohortData.length;
	const countAccLengkap = cohortData.filter(
		(s) => getStudentAccDetails(s, crmRules).isAllAcc,
	).length;
	const countAman = cohortData.filter(
		(s) => getStudentAccDetails(s, crmRules).overallStatus === "AMAN",
	).length;
	const countProses = cohortData.filter(
		(s) => getStudentAccDetails(s, crmRules).overallStatus === "PROSES",
	).length;
	const countPerhatian = cohortData.filter(
		(s) =>
			getStudentAccDetails(s, crmRules).overallStatus === "BUTUH_PERHATIAN",
	).length;
	const countLayakBerangkat = cohortData.filter(
		(s) =>
			s.decision?.evaluatorDecision === "layak_berangkat" ||
			s.decision?.isApprovedByDirector === true,
	).length;

	const aksi = (s: StudentData) => (
		<div className="flex items-center justify-end gap-1.5">
			<Button
				size="sm"
				variant="outline"
				onClick={() => router.push(`/dashboard/students/${s.student.id}`)}
				className="h-11 border-blue-200 px-3 text-xs font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-8"
			>
				Periksa
			</Button>
			{(user?.role === "superadmin" || user?.role === "pmb") && (
				<MoreMenu
					items={[
						{
							label: "Lihat profil",
							onClick: () =>
								router.push(`/dashboard/students/${s.student.id}/profile`),
						},
					]}
				/>
			)}
		</div>
	);

	return (
		<div className="mx-auto max-w-[1400px] space-y-6 pb-12">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Semua Mahasiswa
				</h1>
				<div className="flex items-center gap-2">
					<Button
						nativeButton={false}
						render={<Link href="/dashboard/students/add" />}
						className="h-11 flex-1 gap-1.5 bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#04128A] sm:h-9 sm:flex-none"
					>
						<UserPlus className="h-4 w-4" />
						Tambah Mahasiswa
					</Button>
					<MoreMenu
						items={[
							{
								label: "Arsip",
								onClick: () => router.push("/dashboard/students/archive"),
							},
						]}
					/>
				</div>
			</div>

			<RingkasanAngka
				items={[
					{ label: "Total Mahasiswa", value: totalStudents },
					{ label: "ACC Lengkap", value: countAccLengkap },
					{ label: "Aman", value: countAman },
					{ label: "Berproses", value: countProses },
					{ label: "Butuh Perhatian", value: countPerhatian },
					{ label: "Layak Berangkat", value: countLayakBerangkat },
				]}
			/>

			<section
				aria-label="Daftar mahasiswa"
				className="overflow-hidden rounded-xl border border-slate-200 bg-white"
			>
				<div className="flex flex-col gap-2 border-b border-slate-100 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-6">
					<div className="relative sm:w-64">
						<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
						<Input
							aria-label="Cari NIM, nama, atau nomor HP"
							placeholder="Cari NIM, Nama, No HP..."
							className="h-11 border-slate-200 bg-white pl-9 text-base sm:h-9 sm:text-sm"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
						/>
					</div>

					<Select
						value={selectedCohort}
						onValueChange={(val) => setSelectedCohort(val || "all")}
					>
						<SelectTrigger
							aria-label="Angkatan"
							className="w-full border-slate-200 bg-white text-sm data-[size=default]:h-11 sm:data-[size=default]:h-9 sm:w-[170px]"
						>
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
						<SelectTrigger
							aria-label="Rombel"
							className="w-full border-slate-200 bg-white text-sm data-[size=default]:h-11 sm:data-[size=default]:h-9 sm:w-[170px]"
						>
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
						<SelectTrigger
							aria-label="Status"
							className="w-full border-slate-200 bg-white text-sm data-[size=default]:h-11 sm:data-[size=default]:h-9 sm:w-[170px]"
						>
							<SelectValue placeholder="Status Filter">
								{selectedStatus === "all"
									? "Semua Status"
									: selectedStatus === "acc_lengkap"
										? "ACC Lengkap"
										: selectedStatus === "aman"
											? "Aman"
											: selectedStatus === "proses"
												? "Berproses"
												: selectedStatus === "butuh_perhatian"
													? "Butuh Perhatian"
													: "Layak Berangkat"}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">Semua Status</SelectItem>
							<SelectItem value="acc_lengkap">ACC Lengkap</SelectItem>
							<SelectItem value="aman">Aman</SelectItem>
							<SelectItem value="proses">Berproses</SelectItem>
							<SelectItem value="butuh_perhatian">Butuh Perhatian</SelectItem>
							<SelectItem value="layak_berangkat">Layak Berangkat</SelectItem>
						</SelectContent>
					</Select>

					{(searchQuery.trim() !== "" ||
						selectedCohort !== "all" ||
						selectedRombel !== "all" ||
						selectedStatus !== "all") && (
						<Button
							variant="outline"
							onClick={() => {
								setSearchQuery("");
								setSelectedCohort("all");
								setSelectedRombel("all");
								setSelectedStatus("all");
							}}
							className="h-11 gap-1.5 border-slate-200 px-3 text-sm text-slate-600 sm:h-9"
						>
							<RotateCcw className="w-3.5 h-3.5" />
							Reset
						</Button>
					)}
				</div>

				{/* Desktop & tablet */}
				<div className="hidden overflow-x-auto sm:block">
					<Table>
						<TableHeader className="bg-slate-50">
							<TableRow className="border-slate-200">
								<TableHead className={`${thClass} min-w-[220px] pl-6`}>
									Mahasiswa
								</TableHead>
								<TableHead className={thClass}>Angkatan & Rombel</TableHead>
								<TableHead className={thClass}>WhatsApp</TableHead>
								<TableHead className={thClass}>Progres ACC</TableHead>
								<TableHead className={thClass}>Status</TableHead>
								<TableHead
									className={`${thClass} sticky right-0 bg-slate-50 pr-6 text-right`}
								>
									Aksi
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{paginatedData.map((s) => (
								<TableRow
									key={s.student.id}
									className="border-slate-100 align-top hover:bg-slate-50"
									onMouseEnter={() =>
										prefetchStudentDetail(queryClient, s.student.id)
									}
								>
									<TableCell className="whitespace-normal pl-6">
										<Mahasiswa s={s} />
									</TableCell>
									<TableCell className="text-xs text-slate-700">
										<span className="block font-medium">
											{s.student.cohort ? `Angkatan ${s.student.cohort}` : "-"}
										</span>
										<span className="text-slate-500">
											{s.student.rombel || "Kelas A"}
										</span>
									</TableCell>
									<TableCell>
										<WhatsApp phone={s.student.phone} />
									</TableCell>
									<TableCell>
										<AccCell s={s} />
									</TableCell>
									<TableCell>
										<Status s={s} crmRules={crmRules} />
									</TableCell>
									<TableCell className="sticky right-0 bg-white pr-6">
										{aksi(s)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>

				{/* Ponsel: daftar satu kolom */}
				<ul className="divide-y divide-slate-100 sm:hidden">
					{paginatedData.map((s) => (
						<li key={s.student.id} className="space-y-3 p-4">
							<Mahasiswa s={s} />
							<div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-slate-600">
								<span>
									{s.student.cohort ? `Angkatan ${s.student.cohort} · ` : ""}
									{s.student.rombel || "Kelas A"}
								</span>
								<WhatsApp phone={s.student.phone} />
							</div>
							<Status s={s} crmRules={crmRules} />
							<AccCell s={s} />
							{aksi(s)}
						</li>
					))}
				</ul>

				{filteredData.length === 0 && (
					<div className="px-4 py-12 text-center">
						<p className="text-sm font-semibold text-slate-700">
							Tidak ada data mahasiswa ditemukan.
						</p>
						<p className="mt-0.5 text-xs text-slate-500">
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
			</section>
		</div>
	);
}
