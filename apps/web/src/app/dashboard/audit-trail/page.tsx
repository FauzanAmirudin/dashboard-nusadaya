"use client";

import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import {
	Activity,
	Award,
	BookOpen,
	FileCheck2,
	GraduationCap,
	History,
	ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
	AuditTrailTable,
	type StaffActorOption,
} from "@/components/security/AuditTrailTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";

interface AuditStats {
	total: number;
	gradeCount: number;
	fileCount: number;
	graduationStatusCount: number;
	last24hCount: number;
}

interface CurriculumAuditRow {
	log: {
		id: number;
		action: string;
		reason: string;
		details: Record<string, unknown> | null;
		createdAt: string;
	};
	actorName: string | null;
	actorRole: string | null;
	studentName: string | null;
	studentNim: string | null;
}

export default function AuditTrailPage() {
	const { user, hasHydrated } = useAuthStore();
	const [stats, setStats] = useState<AuditStats | null>(null);
	const [staffActors, setStaffActors] = useState<StaffActorOption[]>([]);
	const [curriculumLogs, setCurriculumLogs] = useState<CurriculumAuditRow[]>(
		[],
	);
	const [isLoadingCurriculum, setIsLoadingCurriculum] = useState(false);

	const canAccess = hasRole(user, "superadmin", "akademik", "evaluator");

	const fetchStats = useCallback(async () => {
		if (!canAccess) return;
		try {
			const res = await authFetch("/audit-logs/stats");
			const json = await res.json();
			if (res.ok && json.success && json.data) {
				setStats(json.data.summary);
				setStaffActors(json.data.staffActors || []);
			}
		} catch (err) {
			console.error("Failed to fetch audit stats:", err);
		}
	}, [canAccess]);

	const fetchCurriculumLogs = useCallback(async () => {
		if (!canAccess) return;
		setIsLoadingCurriculum(true);
		try {
			const res = await authFetch("/audit-logs/curriculum");
			const json = await res.json();
			if (res.ok && json.success && json.data) {
				setCurriculumLogs(json.data || []);
			}
		} catch (err) {
			console.error("Failed to fetch curriculum audit logs:", err);
		} finally {
			setIsLoadingCurriculum(false);
		}
	}, [canAccess]);

	useEffect(() => {
		if (hasHydrated && canAccess) {
			fetchStats();
			fetchCurriculumLogs();
		}
	}, [hasHydrated, canAccess, fetchStats, fetchCurriculumLogs]);

	if (!hasHydrated) return null;

	if (!canAccess) {
		return (
			<div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
				<div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-4">
					<ShieldAlert className="w-8 h-8" />
				</div>
				<h2 className="text-xl font-bold text-slate-800 mb-2">Akses Ditolak</h2>
				<p className="text-sm text-slate-500 max-w-md mb-6">
					Modul Audit Trail global hanya dapat diakses oleh Superadmin,
					Akademik, dan Evaluator.
				</p>
				<Link href="/dashboard">
					<Button variant="outline">Kembali ke Dashboard</Button>
				</Link>
			</div>
		);
	}

	return (
		<div className="space-y-6 max-w-7xl mx-auto pb-10">
			<div>
				<h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
					<History className="w-6 h-6 text-[#0517B0]" />
					Audit Trail Perubahan Data
				</h1>
				<p className="text-sm text-slate-500 mt-1">
					Pemantauan terpusat seluruh riwayat perubahan nilai, berkas dokumen,
					dan status kelulusan mahasiswa oleh staf.
				</p>
			</div>

			{/* Ringkasan Statistik */}
			<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
				<Card className="bg-white border-slate-200 shadow-xs">
					<CardContent className="p-4 flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-slate-500">
								Perubahan Nilai
							</p>
							<p className="text-2xl font-bold text-indigo-700 mt-1">
								{stats?.gradeCount ?? 0}
							</p>
						</div>
						<div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
							<GraduationCap className="w-5 h-5" />
						</div>
					</CardContent>
				</Card>

				<Card className="bg-white border-slate-200 shadow-xs">
					<CardContent className="p-4 flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-slate-500">
								Perubahan Berkas
							</p>
							<p className="text-2xl font-bold text-amber-700 mt-1">
								{stats?.fileCount ?? 0}
							</p>
						</div>
						<div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
							<FileCheck2 className="w-5 h-5" />
						</div>
					</CardContent>
				</Card>

				<Card className="bg-white border-slate-200 shadow-xs">
					<CardContent className="p-4 flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-slate-500">
								Status Kelulusan &amp; ACC
							</p>
							<p className="text-2xl font-bold text-emerald-700 mt-1">
								{stats?.graduationStatusCount ?? 0}
							</p>
						</div>
						<div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
							<Award className="w-5 h-5" />
						</div>
					</CardContent>
				</Card>

				<Card className="bg-white border-slate-200 shadow-xs">
					<CardContent className="p-4 flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-slate-500">
								Aktivitas 24 Jam
							</p>
							<p className="text-2xl font-bold text-slate-900 mt-1">
								{stats?.last24hCount ?? 0}
							</p>
						</div>
						<div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0517B0] flex items-center justify-center">
							<Activity className="w-5 h-5" />
						</div>
					</CardContent>
				</Card>
			</div>

			<Tabs defaultValue="main" className="w-full space-y-4">
				<TabsList className="bg-slate-100 p-1 rounded-xl">
					<TabsTrigger value="main" className="text-xs font-semibold gap-1.5">
						<History className="w-3.5 h-3.5" />
						Audit Nilai, Berkas &amp; Kelulusan
					</TabsTrigger>
					<TabsTrigger
						value="curriculum"
						className="text-xs font-semibold gap-1.5"
					>
						<BookOpen className="w-3.5 h-3.5" />
						Audit KRS &amp; Periode Akademik
					</TabsTrigger>
				</TabsList>

				<TabsContent value="main">
					<AuditTrailTable staffActors={staffActors} canExport={true} />
				</TabsContent>

				<TabsContent value="curriculum">
					<Card className="bg-white border-slate-200 shadow-sm">
						<CardHeader className="border-b border-slate-100 pb-3">
							<CardTitle className="text-base font-bold text-slate-900">
								Riwayat KRS &amp; Periode Akademik
							</CardTitle>
						</CardHeader>
						<CardContent className="p-0">
							<div className="overflow-x-auto">
								<Table>
									<TableHeader>
										<TableRow className="bg-slate-50">
											<TableHead className="text-xs font-semibold">
												Waktu
											</TableHead>
											<TableHead className="text-xs font-semibold">
												Aksi
											</TableHead>
											<TableHead className="text-xs font-semibold">
												Pelaku
											</TableHead>
											<TableHead className="text-xs font-semibold">
												Mahasiswa
											</TableHead>
											<TableHead className="text-xs font-semibold">
												Alasan
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{isLoadingCurriculum ? (
											<TableRow>
												<TableCell
													colSpan={5}
													className="h-24 text-center text-xs text-slate-500"
												>
													Memuat log kurikulum...
												</TableCell>
											</TableRow>
										) : curriculumLogs.length === 0 ? (
											<TableRow>
												<TableCell
													colSpan={5}
													className="h-24 text-center text-xs text-slate-400"
												>
													Belum ada catatan perubahan KRS atau pembukaan
													periode.
												</TableCell>
											</TableRow>
										) : (
											curriculumLogs.map((row) => (
												<TableRow key={row.log.id}>
													<TableCell className="text-xs text-slate-600 whitespace-nowrap">
														{format(
															new Date(row.log.createdAt),
															"dd MMM yyyy, HH:mm",
															{ locale: idLocale },
														)}
													</TableCell>
													<TableCell>
														<Badge
															variant="outline"
															className="text-[10px] font-mono"
														>
															{row.log.action}
														</Badge>
													</TableCell>
													<TableCell className="text-xs font-medium text-slate-800">
														{row.actorName || "-"}{" "}
														{row.actorRole && (
															<span className="text-slate-400">
																({row.actorRole})
															</span>
														)}
													</TableCell>
													<TableCell className="text-xs text-slate-700">
														{row.studentName
															? `${row.studentName} (${row.studentNim || "-"})`
															: "-"}
													</TableCell>
													<TableCell className="text-xs text-slate-600">
														{row.log.reason}
													</TableCell>
												</TableRow>
											))
										)}
									</TableBody>
								</Table>
							</div>
						</CardContent>
					</Card>
				</TabsContent>
			</Tabs>
		</div>
	);
}
