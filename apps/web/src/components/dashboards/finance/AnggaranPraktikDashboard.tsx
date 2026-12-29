"use client";

import { Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { TablePagination } from "@/components/ui/TablePagination";
import { api, getFileUrl, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { formatRupiah } from "@/utils/format";
import { AnggaranConfirmDialogs } from "./AnggaranConfirmDialogs";
import { PengajuanList, SisaBahanList } from "./AnggaranPraktikLists";
import { AnggaranReportDialog } from "./AnggaranReportDialog";
import { AnggaranReviewDialog } from "./AnggaranReviewDialog";
import type { BudgetRequest, MaterialReport } from "./anggaranPraktikTypes";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export function AnggaranPraktikDashboard() {
	const { user, token } = useAuthStore();
	const authToken = token || getToken();
	const isFinance = hasRole(user, "finance");
	const canManage = isFinance;

	const [activeTab, setActiveTab] = useState<"pengajuan" | "sisa-bahan">(
		"pengajuan",
	);
	const [requests, setRequests] = useState<BudgetRequest[]>([]);
	const [reports, setReports] = useState<MaterialReport[]>([]);
	const [loading, setLoading] = useState(true);

	// Filters
	const [searchQuery, setSearchQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState<string>("all");

	// Pagination
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(10);

	// Review & Action State
	const [selectedRequest, setSelectedRequest] = useState<BudgetRequest | null>(
		null,
	);
	const [selectedReport, setSelectedReport] = useState<MaterialReport | null>(
		null,
	);
	const [isReviewOpen, setIsReviewOpen] = useState(false);
	const [isReportDetailOpen, setIsReportDetailOpen] = useState(false);
	const [isRejecting, setIsRejecting] = useState(false);
	const [rejectReason, setRejectReason] = useState("");
	const [actionLoading, setActionLoading] = useState(false);

	// Bukti Pencairan State
	const [proofFile, setProofFile] = useState<File | null>(null);
	const [uploadingProof, setUploadingProof] = useState(false);
	const [isChangeProofMode, setIsChangeProofMode] = useState(false);
	const [proofToDelete, setProofToDelete] = useState<number | null>(null);
	const [resetRequestId, setResetRequestId] = useState<number | null>(null);

	const fetchData = async () => {
		try {
			setLoading(true);
			const [reqRes, repRes] = await Promise.all([
				api.finance["anggaran-praktik"].get(),
				api.finance["laporan-sisa-bahan"].get(),
			]);

			if (reqRes.data?.success) {
				setRequests((reqRes.data.data as any) || []);
			}
			if (repRes.data?.success) {
				setReports((repRes.data.data as any) || []);
			}
		} catch (e) {
			console.error("Failed to fetch anggaran praktik data", e);
			toast.error("Gagal memuat data anggaran praktik");
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		fetchData();
	}, []);

	// Reset pagination on filter changes
	useEffect(() => {
		setPage(1);
	}, [searchQuery, statusFilter, activeTab]);

	// KPI Metrics Calculations
	const kpi = useMemo(() => {
		const totalRequests = requests.length;
		const pendingCount = requests.filter(
			(r) => r.status === "menunggu" || !r.status,
		).length;
		const approvedRequests = requests.filter((r) => r.status === "disetujui");
		const approvedCount = approvedRequests.length;
		const approvedTotalNominal = approvedRequests.reduce(
			(acc, curr) => acc + (Number(curr.totalNominal) || 0),
			0,
		);
		const rejectedCount = requests.filter((r) => r.status === "ditolak").length;
		const totalReports = reports.length;

		return {
			totalRequests,
			pendingCount,
			approvedCount,
			approvedTotalNominal,
			rejectedCount,
			totalReports,
		};
	}, [requests, reports]);

	// Filtered Requests
	const filteredRequests = useMemo(() => {
		return requests.filter((r) => {
			const q = searchQuery.toLowerCase().trim();
			const dosenName = (
				r.dosen?.fullName ||
				r.dosen?.username ||
				""
			).toLowerCase();
			const courseName = (r.course?.name || "").toLowerCase();
			const courseCode = (r.course?.code || "").toLowerCase();
			const matchesSearch =
				!q ||
				dosenName.includes(q) ||
				courseName.includes(q) ||
				courseCode.includes(q);

			const matchesStatus =
				statusFilter === "all" ||
				(statusFilter === "menunggu" &&
					(r.status === "menunggu" || !r.status)) ||
				r.status === statusFilter;

			return matchesSearch && matchesStatus;
		});
	}, [requests, searchQuery, statusFilter]);

	// Filtered Reports
	const filteredReports = useMemo(() => {
		return reports.filter((r) => {
			const q = searchQuery.toLowerCase().trim();
			const dosenName = (
				r.dosen?.fullName ||
				r.dosen?.username ||
				""
			).toLowerCase();
			const courseName = (r.budgetRequest?.course?.name || "").toLowerCase();
			const courseCode = (r.budgetRequest?.course?.code || "").toLowerCase();
			return (
				!q ||
				dosenName.includes(q) ||
				courseName.includes(q) ||
				courseCode.includes(q)
			);
		});
	}, [reports, searchQuery]);

	// Paginated items
	const paginatedRequests = useMemo(() => {
		const start = (page - 1) * pageSize;
		return filteredRequests.slice(start, start + pageSize);
	}, [filteredRequests, page, pageSize]);

	const paginatedReports = useMemo(() => {
		const start = (page - 1) * pageSize;
		return filteredReports.slice(start, start + pageSize);
	}, [filteredReports, page, pageSize]);

	// Actions
	const handleApprove = async (id: number) => {
		if (!canManage) return;
		try {
			setActionLoading(true);

			// If a proof file was attached before clicking approve, upload it directly with approval
			let uploadedUrl: string | undefined;
			let uploadedName: string | undefined;

			if (proofFile) {
				const formData = new FormData();
				formData.append("file", proofFile);
				const uploadRes = await fetch(
					`${API_URL}/finance/anggaran-praktik/${id}/upload-bukti`,
					{
						method: "POST",
						headers: { Authorization: `Bearer ${authToken}` },
						body: formData,
					},
				);
				let uploadJson: any = {};
				try {
					const uploadText = await uploadRes.text();
					uploadJson = JSON.parse(uploadText);
				} catch {
					uploadJson = {
						success: false,
						message: "Respon server tidak valid saat upload",
					};
				}

				if (!uploadRes.ok || !uploadJson.success) {
					toast.error(
						uploadJson.message || "Gagal mengunggah berkas bukti transfer",
					);
					setActionLoading(false);
					return;
				}
				uploadedUrl = uploadJson.data?.buktiPencairanUrl;
				uploadedName = uploadJson.data?.buktiPencairanFileName;
			}

			const { data, error } = await api.finance["anggaran-praktik"][
				id.toString()
			].approve.patch(
				uploadedUrl
					? {
							buktiPencairanUrl: uploadedUrl,
							buktiPencairanFileName: uploadedName,
							tanggalPencairan: new Date().toISOString(),
						}
					: {},
			);

			if (!error && (data as any)?.success !== false) {
				toast.success("Pengajuan anggaran berhasil disetujui");
				setIsReviewOpen(false);
				setSelectedRequest(null);
				setProofFile(null);
				setIsChangeProofMode(false);
				fetchData();
			} else {
				const errMsg =
					(error as any)?.value?.message ||
					(data as any)?.message ||
					"Gagal menyetujui pengajuan anggaran";
				toast.error(errMsg);
			}
		} catch (e: any) {
			console.error("Approve error:", e);
			toast.error(
				e?.message || "Terjadi kesalahan sistem saat menyetujui anggaran",
			);
		} finally {
			setActionLoading(false);
		}
	};

	const handleUploadProof = async (requestId: number, fileToUpload?: File) => {
		const targetFile = fileToUpload || proofFile;
		if (!targetFile) {
			toast.error("Pilih file bukti pencairan terlebih dahulu (PDF/Gambar)");
			return;
		}

		setUploadingProof(true);
		try {
			const formData = new FormData();
			formData.append("file", targetFile);

			const res = await fetch(
				`${API_URL}/finance/anggaran-praktik/${requestId}/upload-bukti`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${authToken}`,
					},
					body: formData,
				},
			);

			let json: any = {};
			try {
				const text = await res.text();
				json = JSON.parse(text);
			} catch {
				json = { success: false, message: "Respon server tidak valid" };
			}

			if (res.ok && json.success) {
				toast.success("Bukti pencairan anggaran berhasil diunggah");
				setProofFile(null);
				setIsChangeProofMode(false);

				if (selectedRequest && selectedRequest.id === requestId) {
					setSelectedRequest({
						...selectedRequest,
						buktiPencairanUrl: json.data?.buktiPencairanUrl,
						buktiPencairanFileName: json.data?.buktiPencairanFileName,
						tanggalPencairan: json.data?.tanggalPencairan,
					});
				}
				fetchData();
			} else {
				toast.error(json.message || "Gagal mengunggah bukti pencairan");
			}
		} catch (error) {
			console.error("Upload proof error:", error);
			toast.error("Terjadi kesalahan sistem saat mengunggah berkas");
		} finally {
			setUploadingProof(false);
		}
	};

	const handleDeleteProof = async (requestId: number) => {
		setUploadingProof(true);
		try {
			const res = await fetch(
				`${API_URL}/finance/anggaran-praktik/${requestId}/bukti`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${authToken}`,
					},
				},
			);
			let json: any = {};
			try {
				const text = await res.text();
				json = JSON.parse(text);
			} catch {
				json = { success: false, message: "Respon server tidak valid" };
			}
			if (res.ok && json.success) {
				toast.success("Bukti pencairan anggaran berhasil dihapus");
				if (selectedRequest && selectedRequest.id === requestId) {
					setSelectedRequest({
						...selectedRequest,
						buktiPencairanUrl: null,
						buktiPencairanFileName: null,
						tanggalPencairan: null,
					});
				}
				fetchData();
			} else {
				toast.error(json.message || "Gagal menghapus bukti pencairan");
			}
		} catch (error) {
			console.error("Delete proof error:", error);
			toast.error("Terjadi kesalahan sistem saat menghapus berkas");
		} finally {
			setUploadingProof(false);
		}
	};

	const handleReject = async (id: number) => {
		if (!canManage) return;
		const reason = rejectReason.trim();
		if (!reason) {
			toast.error("Mohon berikan catatan alasan penolakan");
			return;
		}
		try {
			setActionLoading(true);
			const { data, error } = await api.finance["anggaran-praktik"][
				id.toString()
			].reject.patch({ catatanFinance: reason });
			if (!error && (data as any)?.success !== false) {
				toast.success("Pengajuan anggaran ditolak");
				setIsReviewOpen(false);
				setIsRejecting(false);
				setRejectReason("");
				setSelectedRequest(null);
				setProofFile(null);
				setIsChangeProofMode(false);
				fetchData();
			} else {
				const errMsg =
					(error as any)?.value?.message ||
					(data as any)?.message ||
					"Gagal menolak pengajuan anggaran";
				toast.error(errMsg);
			}
		} catch (e: any) {
			toast.error(
				e?.message || "Terjadi kesalahan sistem saat menolak anggaran",
			);
		} finally {
			setActionLoading(false);
		}
	};

	const handleReset = async (id: number) => {
		if (!canManage) return;
		try {
			setActionLoading(true);
			const { data, error } =
				await api.finance["anggaran-praktik"][id.toString()].reset.patch();
			if (!error && (data as any)?.success !== false) {
				toast.success("Status anggaran dikembalikan ke Menunggu");
				setIsReviewOpen(false);
				setIsRejecting(false);
				setSelectedRequest(null);
				setProofFile(null);
				setIsChangeProofMode(false);
				fetchData();
			} else {
				toast.error("Gagal mereset status anggaran");
			}
		} catch (e) {
			toast.error("Terjadi kesalahan sistem saat mereset status");
		} finally {
			setActionLoading(false);
		}
	};

	const openReview = (req: BudgetRequest) => {
		setSelectedRequest(req);
		setIsRejecting(false);
		setRejectReason(req.catatanFinance || "");
		setProofFile(null);
		setIsChangeProofMode(false);
		setIsReviewOpen(true);
	};

	const openReportDetail = (rep: MaterialReport) => {
		setSelectedReport(rep);
		setIsReportDetailOpen(true);
	};

	const hasFilter = Boolean(searchQuery) || statusFilter !== "all";
	const resetFilter = () => {
		setSearchQuery("");
		setStatusFilter("all");
	};
	const statusChips = [
		{ id: "all", label: "Semua", count: requests.length },
		{ id: "menunggu", label: "Menunggu", count: kpi.pendingCount },
		{ id: "disetujui", label: "Disetujui", count: kpi.approvedCount },
		{ id: "ditolak", label: "Ditolak", count: kpi.rejectedCount },
	];

	return (
		<div className="mx-auto min-h-screen max-w-[1400px] space-y-6 p-4 sm:p-6 lg:p-8">
			<header>
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Anggaran Praktik
				</h1>
				<p className="mt-1 text-sm text-slate-500">
					Tinjau dan setujui anggaran bahan praktik dosen.
				</p>
			</header>

			<dl className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:gap-8 sm:divide-y-0">
				<div className="flex min-h-11 items-center justify-between gap-3 py-2 sm:block sm:min-h-0 sm:py-0">
					<dt className="text-sm text-slate-500">Menunggu tinjauan</dt>
					<dd
						className={`text-xl font-bold sm:text-2xl ${
							kpi.pendingCount > 0 ? "text-amber-700" : "text-slate-900"
						}`}
					>
						{kpi.pendingCount}
					</dd>
				</div>
				<div className="flex min-h-11 items-center justify-between gap-3 py-2 sm:block sm:min-h-0 sm:py-0">
					<dt className="text-sm text-slate-500">
						Anggaran disetujui
						<span className="block text-xs sm:ml-1 sm:inline sm:text-sm sm:before:content-['('] sm:after:content-[')']">
							{kpi.approvedCount} pengajuan
						</span>
					</dt>
					<dd className="whitespace-nowrap font-mono text-lg font-bold text-slate-900 sm:text-2xl">
						{formatRupiah(kpi.approvedTotalNominal)}
					</dd>
				</div>
			</dl>

			<section className="-mx-4 overflow-hidden border-y border-slate-200/90 bg-white sm:mx-0 sm:rounded-2xl sm:border">
				<div className="space-y-4 border-b border-slate-200/90 p-4 sm:p-5">
					<div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
						<div
							role="tablist"
							className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 md:flex"
						>
							{(
								[
									["pengajuan", `Pengajuan (${requests.length})`],
									["sisa-bahan", `Sisa Bahan (${reports.length})`],
								] as const
							).map(([id, label]) => (
								<button
									key={id}
									type="button"
									role="tab"
									aria-selected={activeTab === id}
									onClick={() => setActiveTab(id)}
									className={`min-h-11 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition-colors sm:px-4 md:min-h-9 ${
										activeTab === id
											? "bg-white text-[#0517B0] shadow-xs"
											: "text-slate-600 hover:text-slate-900"
									}`}
								>
									{label}
								</button>
							))}
						</div>

						<div className="relative w-full md:w-80">
							<Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
							<Input
								type="text"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								placeholder="Cari Dosen, Mata Kuliah, Kode..."
								className="h-11 rounded-xl border-slate-200 bg-slate-50 pl-9 pr-10 text-base focus:bg-white md:h-9 md:text-xs"
							/>
							{searchQuery && (
								<button
									type="button"
									onClick={() => setSearchQuery("")}
									aria-label="Hapus pencarian"
									className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-600"
								>
									<X className="h-4 w-4" />
								</button>
							)}
						</div>
					</div>

					{activeTab === "pengajuan" && (
						<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
							{statusChips.map((c) => (
								<button
									key={c.id}
									type="button"
									aria-pressed={statusFilter === c.id}
									onClick={() => setStatusFilter(c.id)}
									className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition-colors sm:min-h-9 ${
										statusFilter === c.id
											? "border-[#0517B0] bg-[#0517B0] text-white"
											: "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
									}`}
								>
									{c.label} {c.count}
								</button>
							))}
						</div>
					)}
				</div>

				{activeTab === "pengajuan" ? (
					<PengajuanList
						loading={loading}
						items={paginatedRequests}
						totalFiltered={filteredRequests.length}
						canManage={canManage}
						hasFilter={hasFilter}
						onReset={resetFilter}
						onOpen={openReview}
					/>
				) : (
					<SisaBahanList
						loading={loading}
						items={paginatedReports}
						totalFiltered={filteredReports.length}
						hasFilter={Boolean(searchQuery)}
						onReset={resetFilter}
						onOpen={openReportDetail}
					/>
				)}

				<div className="border-t border-slate-200/80 p-4">
					<TablePagination
						currentPage={page}
						totalItems={
							activeTab === "pengajuan"
								? filteredRequests.length
								: filteredReports.length
						}
						pageSize={pageSize}
						onPageChange={setPage}
						onPageSizeChange={setPageSize}
						pageSizeOptions={[5, 10, 20, 50]}
						itemName={activeTab === "pengajuan" ? "Pengajuan" : "Laporan Sisa"}
					/>
				</div>
			</section>

			<AnggaranReviewDialog
				open={isReviewOpen}
				onOpenChange={setIsReviewOpen}
				request={selectedRequest}
				canManage={canManage}
				actionLoading={actionLoading}
				uploadingProof={uploadingProof}
				isRejecting={isRejecting}
				setIsRejecting={setIsRejecting}
				rejectReason={rejectReason}
				setRejectReason={setRejectReason}
				proofFile={proofFile}
				setProofFile={setProofFile}
				isChangeProofMode={isChangeProofMode}
				setIsChangeProofMode={setIsChangeProofMode}
				setProofToDelete={setProofToDelete}
				setResetRequestId={setResetRequestId}
				onApprove={handleApprove}
				onReject={handleReject}
				onUploadProof={handleUploadProof}
			/>
			<AnggaranReportDialog
				open={isReportDetailOpen}
				onOpenChange={setIsReportDetailOpen}
				report={selectedReport}
			/>
			<AnggaranConfirmDialogs
				proofToDelete={proofToDelete}
				setProofToDelete={setProofToDelete}
				resetRequestId={resetRequestId}
				setResetRequestId={setResetRequestId}
				actionLoading={actionLoading}
				uploadingProof={uploadingProof}
				onDeleteProof={handleDeleteProof}
				onReset={handleReset}
			/>
		</div>
	);
}
