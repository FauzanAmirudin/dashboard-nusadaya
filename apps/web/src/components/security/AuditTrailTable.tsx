"use client";

import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import {
	ArrowRight,
	Award,
	ChevronLeft,
	ChevronRight,
	Download,
	Eye,
	FileCheck2,
	GraduationCap,
	History,
	KeyRound,
	RefreshCw,
	Search,
	ShieldCheck,
	UserCog,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { authFetch } from "@/lib/eden";

export interface AuditTrailItem {
	id: number;
	userId: number | null;
	studentId: number | null;
	category: string;
	panel: string | null;
	action: string;
	entity: string;
	entityId: number | null;
	actorName: string;
	actorRole: string | null;
	targetLabel: string | null;
	beforeData: Record<string, unknown> | null;
	afterData: Record<string, unknown> | null;
	summary: string | null;
	reason: string | null;
	ipAddress: string | null;
	details: Record<string, unknown> | null;
	createdAt: string;
	student: {
		id: number;
		name: string | null;
		nim: string | null;
		cohort: number | null;
		program: string | null;
	} | null;
}

export interface StaffActorOption {
	id: number;
	fullName: string | null;
	role: string | null;
}

interface AuditTrailTableProps {
	studentId?: number;
	staffActors?: StaffActorOption[];
	canExport?: boolean;
	defaultCategory?: string;
}

const CATEGORY_META: Record<
	string,
	{ label: string; className: string; icon: typeof History }
> = {
	grade: {
		label: "Perubahan Nilai",
		className: "bg-indigo-50 text-indigo-700 border-indigo-200",
		icon: GraduationCap,
	},
	file: {
		label: "Perubahan Berkas",
		className: "bg-amber-50 text-amber-700 border-amber-200",
		icon: FileCheck2,
	},
	graduation_status: {
		label: "Status Kelulusan",
		className: "bg-emerald-50 text-emerald-700 border-emerald-200",
		icon: Award,
	},
	password: {
		label: "Kata Sandi",
		className: "bg-rose-50 text-rose-700 border-rose-200",
		icon: KeyRound,
	},
	session: {
		label: "Sesi Login",
		className: "bg-sky-50 text-sky-700 border-sky-200",
		icon: ShieldCheck,
	},
	user: {
		label: "Akun Pengguna",
		className: "bg-purple-50 text-purple-700 border-purple-200",
		icon: UserCog,
	},
	student: {
		label: "Data Mahasiswa",
		className: "bg-slate-100 text-slate-700 border-slate-200",
		icon: History,
	},
	other: {
		label: "Lainnya",
		className: "bg-slate-100 text-slate-600 border-slate-200",
		icon: History,
	},
};

function formatFieldValue(val: unknown): string {
	if (val === null || val === undefined || val === "") return "-";
	if (typeof val === "boolean") return val ? "Ya" : "Tidak";
	if (typeof val === "object") {
		try {
			return JSON.stringify(val);
		} catch {
			return String(val);
		}
	}
	return String(val);
}

export function AuditTrailTable({
	studentId,
	staffActors = [],
	canExport = false,
	defaultCategory = "all",
}: AuditTrailTableProps) {
	const [items, setItems] = useState<AuditTrailItem[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isExporting, setIsExporting] = useState(false);

	const [category, setCategory] = useState(defaultCategory);
	const [panel, setPanel] = useState("all");
	const [userId, setUserId] = useState("all");
	const [actorScope, setActorScope] = useState<"staff_only" | "all">(
		"staff_only",
	);
	const [searchInput, setSearchInput] = useState("");
	const [searchQuery, setSearchQuery] = useState("");
	const [dateFrom, setDateFrom] = useState("");
	const [dateTo, setDateTo] = useState("");

	const [page, setPage] = useState(1);
	const [totalPages, setTotalPages] = useState(1);
	const [total, setTotal] = useState(0);
	const [studentSummary, setStudentSummary] = useState<{
		total: number;
		gradeCount: number;
		fileCount: number;
		graduationStatusCount: number;
	} | null>(null);

	const [selectedItem, setSelectedItem] = useState<AuditTrailItem | null>(null);

	// Debounce pencarian teks agar tidak menembak API di setiap ketukan
	useEffect(() => {
		const timer = setTimeout(() => {
			setSearchQuery(searchInput.trim());
			setPage(1);
		}, 350);
		return () => clearTimeout(timer);
	}, [searchInput]);

	const buildQueryString = useCallback(
		(targetPage: number, includePagination = true) => {
			const params = new URLSearchParams();
			if (includePagination) {
				params.set("page", String(targetPage));
				params.set("limit", "20");
			}
			if (category !== "all") params.set("category", category);
			if (panel !== "all") params.set("panel", panel);
			if (userId !== "all") params.set("userId", userId);
			params.set("actorScope", actorScope);
			if (searchQuery) params.set("search", searchQuery);
			if (dateFrom) params.set("dateFrom", dateFrom);
			if (dateTo) params.set("dateTo", dateTo);
			if (studentId) params.set("studentId", String(studentId));
			return params.toString();
		},
		[
			category,
			panel,
			userId,
			actorScope,
			searchQuery,
			dateFrom,
			dateTo,
			studentId,
		],
	);

	const fetchLogs = useCallback(async () => {
		setIsLoading(true);
		try {
			const endpoint = studentId
				? `/audit-logs/students/${studentId}?${buildQueryString(page)}`
				: `/audit-logs?${buildQueryString(page)}`;

			const res = await authFetch(endpoint);
			const json = await res.json();
			if (res.ok && json.success && json.data) {
				setItems(json.data.items || []);
				setTotal(json.data.pagination?.total ?? 0);
				setTotalPages(json.data.pagination?.totalPages ?? 1);
				if (json.data.summary) {
					setStudentSummary(json.data.summary);
				}
			} else {
				toast.error(json?.message || "Gagal memuat riwayat audit");
			}
		} catch (err) {
			console.error("Failed to fetch audit logs:", err);
			toast.error("Tidak dapat memuat data audit trail");
		} finally {
			setIsLoading(false);
		}
	}, [studentId, buildQueryString, page]);

	useEffect(() => {
		fetchLogs();
	}, [fetchLogs]);

	const handleExportCsv = async () => {
		setIsExporting(true);
		try {
			const qs = buildQueryString(1, false);
			const res = await authFetch(`/audit-logs/export?${qs}`);
			if (!res.ok) {
				toast.error("Gagal mengekspor CSV audit trail");
				return;
			}
			const blob = await res.blob();
			const url = window.URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `audit_trail_nusadaya_${new Date().toISOString().slice(0, 10)}.csv`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			window.URL.revokeObjectURL(url);
			toast.success("CSV Audit Trail berhasil diunduh");
		} catch {
			toast.error("Terjadi kesalahan saat mengekspor CSV");
		} finally {
			setIsExporting(false);
		}
	};

	const renderDiffRows = (item: AuditTrailItem) => {
		const beforeObj = item.beforeData || {};
		const afterObj = item.afterData || {};
		const keys = Array.from(
			new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]),
		);

		if (keys.length === 0) {
			return (
				<p className="text-xs text-slate-500 italic">
					Tidak ada data perubahan terstruktur pada entri ini.
				</p>
			);
		}

		return (
			<div className="border border-slate-200 rounded-lg overflow-hidden">
				<Table>
					<TableHeader>
						<TableRow className="bg-slate-50">
							<TableHead className="text-xs font-semibold">Field</TableHead>
							<TableHead className="text-xs font-semibold text-rose-700">
								Sebelum
							</TableHead>
							<TableHead className="text-xs font-semibold text-emerald-700">
								Sesudah
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{keys.map((key) => (
							<TableRow key={key}>
								<TableCell className="font-mono text-xs text-slate-700">
									{key}
								</TableCell>
								<TableCell className="text-xs text-rose-700 bg-rose-50/40 break-all">
									{formatFieldValue(beforeObj[key])}
								</TableCell>
								<TableCell className="text-xs text-emerald-700 bg-emerald-50/40 break-all">
									{formatFieldValue(afterObj[key])}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
		);
	};

	const categoryTabs = studentId
		? [
				{ id: "all", label: "Semua", count: studentSummary?.total },
				{
					id: "grade",
					label: "Nilai",
					count: studentSummary?.gradeCount,
				},
				{
					id: "file",
					label: "Berkas",
					count: studentSummary?.fileCount,
				},
				{
					id: "graduation_status",
					label: "Status Kelulusan & ACC",
					count: studentSummary?.graduationStatusCount,
				},
			]
		: [
				{ id: "all", label: "Semua Kategori" },
				{ id: "grade", label: "Perubahan Nilai" },
				{ id: "file", label: "Perubahan Berkas" },
				{ id: "graduation_status", label: "Status Kelulusan & ACC" },
				{ id: "password", label: "Kata Sandi" },
				{ id: "session", label: "Sesi Login" },
				{ id: "user", label: "Manajemen Akun" },
			];

	return (
		<div className="space-y-4">
			<Card className="bg-white border-slate-200 shadow-sm">
				<CardHeader className="border-b border-slate-100 pb-4 space-y-4">
					<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
						<div>
							<CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
								<History className="w-5 h-5 text-[#0517B0]" />
								{studentId
									? "Riwayat Perubahan Nilai, Berkas, & Status Kelulusan"
									: "Log Aktivitas & Audit Trail Staf"}
							</CardTitle>
							<p className="text-xs text-slate-500 mt-1">
								Menampilkan jejak perubahan kronologis beserta pelaku staf dan
								perbandingan sebelum-sesudah.
							</p>
						</div>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={fetchLogs}
								disabled={isLoading}
								className="gap-1.5"
							>
								<RefreshCw
									className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
								/>
								Segarkan
							</Button>
							{canExport && (
								<Button
									type="button"
									size="sm"
									onClick={handleExportCsv}
									disabled={isExporting}
									className="bg-[#0517B0] hover:bg-blue-800 text-white gap-1.5"
								>
									<Download className="w-3.5 h-3.5" />
									{isExporting ? "Mengekspor..." : "Ekspor CSV"}
								</Button>
							)}
						</div>
					</div>

					{/* Category Quick Tabs */}
					<div className="flex flex-wrap gap-1.5">
						{categoryTabs.map((tab) => (
							<button
								key={tab.id}
								type="button"
								onClick={() => {
									setCategory(tab.id);
									setPage(1);
								}}
								className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
									category === tab.id
										? "bg-[#0517B0] text-white border-[#0517B0] shadow-xs"
										: "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
								}`}
							>
								<span>{tab.label}</span>
								{"count" in tab && typeof tab.count === "number" && (
									<span
										className={`px-1.5 py-0.5 rounded-full text-[10px] ${
											category === tab.id
												? "bg-white/20 text-white"
												: "bg-slate-200 text-slate-700"
										}`}
									>
										{tab.count}
									</span>
								)}
							</button>
						))}
					</div>

					{/* Filter Controls */}
					<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
						<div className="relative lg:col-span-2">
							<Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
							<Input
								value={searchInput}
								onChange={(e) => setSearchInput(e.target.value)}
								placeholder={
									studentId
										? "Cari staf, target, mata kuliah, atau nama file..."
										: "Cari mahasiswa, NIM, staf, target, atau ringkasan..."
								}
								className="pl-9 h-9 text-xs"
							/>
						</div>

						<Select
							value={panel}
							onValueChange={(v) => {
								setPanel(v || "all");
								setPage(1);
							}}
						>
							<SelectTrigger className="h-9 text-xs">
								<SelectValue placeholder="Semua Panel" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Panel</SelectItem>
								<SelectItem value="akademik">Akademik & Nilai</SelectItem>
								<SelectItem value="final_decision">Keputusan Final</SelectItem>
								<SelectItem value="pmb">PMB</SelectItem>
								<SelectItem value="crm">CRM</SelectItem>
								<SelectItem value="finance">Keuangan</SelectItem>
								<SelectItem value="pa">PA</SelectItem>
								<SelectItem value="magang">Magang</SelectItem>
							</SelectContent>
						</Select>

						<Select
							value={actorScope}
							onValueChange={(v) => {
								setActorScope((v as "staff_only" | "all") || "staff_only");
								setPage(1);
							}}
						>
							<SelectTrigger className="h-9 text-xs">
								<SelectValue placeholder="Scope Aktor" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="staff_only">Hanya Aksi Staf</SelectItem>
								<SelectItem value="all">Semua Aktor</SelectItem>
							</SelectContent>
						</Select>

						{!studentId && staffActors.length > 0 ? (
							<Select
								value={userId}
								onValueChange={(v) => {
									setUserId(v || "all");
									setPage(1);
								}}
							>
								<SelectTrigger className="h-9 text-xs">
									<SelectValue placeholder="Semua Staf" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Staf</SelectItem>
									{staffActors.map((actor) => (
										<SelectItem key={actor.id} value={String(actor.id)}>
											{actor.fullName || `User #${actor.id}`} (
											{actor.role || "-"})
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						) : (
							<div className="flex gap-1.5">
								<Input
									type="date"
									value={dateFrom}
									onChange={(e) => {
										setDateFrom(e.target.value);
										setPage(1);
									}}
									className="h-9 text-xs"
									title="Dari tanggal"
								/>
								<Input
									type="date"
									value={dateTo}
									onChange={(e) => {
										setDateTo(e.target.value);
										setPage(1);
									}}
									className="h-9 text-xs"
									title="Sampai tanggal"
								/>
							</div>
						)}
					</div>

					{!studentId && (
						<div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
							<span>Rentang Tanggal:</span>
							<Input
								type="date"
								value={dateFrom}
								onChange={(e) => {
									setDateFrom(e.target.value);
									setPage(1);
								}}
								className="h-8 text-xs w-40"
							/>
							<span>s/d</span>
							<Input
								type="date"
								value={dateTo}
								onChange={(e) => {
									setDateTo(e.target.value);
									setPage(1);
								}}
								className="h-8 text-xs w-40"
							/>
							{(dateFrom ||
								dateTo ||
								searchInput ||
								panel !== "all" ||
								userId !== "all" ||
								category !== "all") && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									className="h-8 text-xs text-slate-500"
									onClick={() => {
										setCategory("all");
										setPanel("all");
										setUserId("all");
										setSearchInput("");
										setSearchQuery("");
										setDateFrom("");
										setDateTo("");
										setPage(1);
									}}
								>
									Reset Filter
								</Button>
							)}
						</div>
					)}
				</CardHeader>

				<CardContent className="p-0">
					<div className="overflow-x-auto">
						<Table>
							<TableHeader>
								<TableRow className="bg-slate-50/70">
									<TableHead className="text-xs font-semibold w-40">
										Waktu
									</TableHead>
									<TableHead className="text-xs font-semibold w-36">
										Kategori
									</TableHead>
									<TableHead className="text-xs font-semibold w-44">
										Pelaku (Staf)
									</TableHead>
									{!studentId && (
										<TableHead className="text-xs font-semibold w-48">
											Mahasiswa
										</TableHead>
									)}
									<TableHead className="text-xs font-semibold">
										Perubahan &amp; Ringkasan
									</TableHead>
									<TableHead className="text-xs font-semibold text-right w-24">
										Detail
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{isLoading ? (
									<TableRow>
										<TableCell
											colSpan={studentId ? 5 : 6}
											className="h-32 text-center text-xs text-slate-500"
										>
											Memuat riwayat audit trail...
										</TableCell>
									</TableRow>
								) : items.length === 0 ? (
									<TableRow>
										<TableCell
											colSpan={studentId ? 5 : 6}
											className="h-32 text-center text-xs text-slate-400"
										>
											Belum ada catatan audit yang sesuai dengan filter.
										</TableCell>
									</TableRow>
								) : (
									items.map((item) => {
										const meta =
											CATEGORY_META[item.category] || CATEGORY_META.other;
										const IconComp = meta.icon;
										const hasDiff =
											(item.beforeData &&
												Object.keys(item.beforeData).length > 0) ||
											(item.afterData &&
												Object.keys(item.afterData).length > 0);

										return (
											<TableRow
												key={item.id}
												className="hover:bg-slate-50/60 transition-colors"
											>
												<TableCell className="text-xs text-slate-600 align-top whitespace-nowrap">
													<div className="font-medium text-slate-800">
														{format(new Date(item.createdAt), "dd MMM yyyy", {
															locale: idLocale,
														})}
													</div>
													<div className="text-[11px] text-slate-400 font-mono">
														{format(new Date(item.createdAt), "HH:mm:ss")}
													</div>
												</TableCell>

												<TableCell className="align-top">
													<Badge
														variant="outline"
														className={`text-[10px] font-semibold gap-1 ${meta.className}`}
													>
														<IconComp className="w-3 h-3" />
														{meta.label}
													</Badge>
													{item.panel && (
														<div className="mt-1">
															<span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
																Panel: {item.panel}
															</span>
														</div>
													)}
												</TableCell>

												<TableCell className="align-top">
													<div className="text-xs font-semibold text-slate-800">
														{item.actorName}
													</div>
													{item.actorRole && (
														<Badge
															variant="secondary"
															className="text-[10px] mt-0.5 capitalize"
														>
															{item.actorRole}
														</Badge>
													)}
												</TableCell>

												{!studentId && (
													<TableCell className="align-top">
														{item.student ? (
															<div>
																<Link
																	href={`/dashboard/students/${item.student.id}`}
																	className="text-xs font-semibold text-[#0517B0] hover:underline block"
																>
																	{item.student.name || "-"}
																</Link>
																<span className="text-[11px] font-mono text-slate-500">
																	{item.student.nim || "Belum ber-NIM"}
																</span>
															</div>
														) : (
															<span className="text-xs text-slate-400">-</span>
														)}
													</TableCell>
												)}

												<TableCell className="align-top max-w-md">
													<div className="text-xs font-medium text-slate-900">
														{item.summary || item.targetLabel || item.action}
													</div>
													{item.targetLabel && item.summary && (
														<div className="text-[11px] text-slate-500 mt-0.5">
															Target: {item.targetLabel}
														</div>
													)}
													{item.reason && (
														<div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded px-2 py-0.5 mt-1 inline-block">
															Catatan: {item.reason}
														</div>
													)}
													{hasDiff && (
														<div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
															{Object.keys({
																...(item.beforeData || {}),
																...(item.afterData || {}),
															})
																.slice(0, 2)
																.map((k) => (
																	<span
																		key={k}
																		className="inline-flex items-center gap-1 bg-slate-100 rounded px-1.5 py-0.5 font-mono text-[10px]"
																	>
																		<span className="text-slate-500">{k}:</span>
																		{item.beforeData?.[k] !== undefined && (
																			<>
																				<span className="text-rose-600 line-through">
																					{formatFieldValue(item.beforeData[k])}
																				</span>
																				<ArrowRight className="w-2.5 h-2.5 text-slate-400" />
																			</>
																		)}
																		<span className="text-emerald-700 font-semibold">
																			{formatFieldValue(item.afterData?.[k])}
																		</span>
																	</span>
																))}
														</div>
													)}
												</TableCell>

												<TableCell className="text-right align-top">
													<Button
														type="button"
														variant="ghost"
														size="sm"
														onClick={() => setSelectedItem(item)}
														className="h-7 px-2 text-xs text-[#0517B0] hover:bg-blue-50 gap-1"
													>
														<Eye className="w-3.5 h-3.5" />
														Detail
													</Button>
												</TableCell>
											</TableRow>
										);
									})
								)}
							</TableBody>
						</Table>
					</div>

					{/* Pagination Footer */}
					<div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
						<span>
							Menampilkan {items.length} dari {total} catatan audit
						</span>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={page <= 1 || isLoading}
								onClick={() => setPage((p) => Math.max(1, p - 1))}
								className="h-7 px-2.5 text-xs"
							>
								<ChevronLeft className="w-3.5 h-3.5" />
							</Button>
							<span className="font-medium text-slate-700">
								Halaman {page} / {totalPages}
							</span>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={page >= totalPages || isLoading}
								onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
								className="h-7 px-2.5 text-xs"
							>
								<ChevronRight className="w-3.5 h-3.5" />
							</Button>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* Detail Diff Modal */}
			<Dialog
				open={Boolean(selectedItem)}
				onOpenChange={(open) => {
					if (!open) setSelectedItem(null);
				}}
			>
				<DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-base">
							<History className="w-4 h-4 text-[#0517B0]" />
							Detail Jejak Audit #{selectedItem?.id}
						</DialogTitle>
						<DialogDescription className="text-xs">
							{selectedItem?.createdAt &&
								format(
									new Date(selectedItem.createdAt),
									"dd MMMM yyyy, HH:mm:ss",
									{ locale: idLocale },
								)}
						</DialogDescription>
					</DialogHeader>

					{selectedItem && (
						<div className="space-y-4 text-sm">
							<div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
								<div>
									<span className="text-slate-400 block">Aksi</span>
									<span className="font-mono font-semibold text-slate-800">
										{selectedItem.action}
									</span>
								</div>
								<div>
									<span className="text-slate-400 block">Kategori / Panel</span>
									<span className="font-semibold text-slate-800 capitalize">
										{CATEGORY_META[selectedItem.category]?.label ||
											selectedItem.category}{" "}
										{selectedItem.panel ? `• ${selectedItem.panel}` : ""}
									</span>
								</div>
								<div>
									<span className="text-slate-400 block">Pelaku</span>
									<span className="font-semibold text-slate-800">
										{selectedItem.actorName} ({selectedItem.actorRole || "-"})
									</span>
								</div>
								<div>
									<span className="text-slate-400 block">IP Address</span>
									<span className="font-mono text-slate-700">
										{selectedItem.ipAddress || "-"}
									</span>
								</div>
								{selectedItem.student && (
									<div className="col-span-2">
										<span className="text-slate-400 block">Mahasiswa</span>
										<Link
											href={`/dashboard/students/${selectedItem.student.id}`}
											className="font-semibold text-[#0517B0] hover:underline"
										>
											{selectedItem.student.name} (
											{selectedItem.student.nim || "Tanpa NIM"})
										</Link>
									</div>
								)}
							</div>

							{selectedItem.summary && (
								<div>
									<h4 className="text-xs font-semibold text-slate-700 mb-1">
										Ringkasan
									</h4>
									<p className="text-xs text-slate-700 bg-white p-2.5 rounded border border-slate-200">
										{selectedItem.summary}
									</p>
								</div>
							)}

							{selectedItem.reason && (
								<div>
									<h4 className="text-xs font-semibold text-slate-700 mb-1">
										Alasan / Catatan Staf
									</h4>
									<p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded border border-amber-200">
										{selectedItem.reason}
									</p>
								</div>
							)}

							<div>
								<h4 className="text-xs font-semibold text-slate-700 mb-1.5">
									Perbandingan Data (Sebelum vs Sesudah)
								</h4>
								{renderDiffRows(selectedItem)}
							</div>
						</div>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
