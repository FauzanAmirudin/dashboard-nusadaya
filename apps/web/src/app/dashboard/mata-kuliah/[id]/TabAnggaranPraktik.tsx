"use client";

import {
	AlertTriangle,
	BookOpen,
	CheckCircle2,
	DollarSign,
	Edit,
	Edit2,
	Eye,
	Loader2,
	PackageCheck,
	Plus,
	RefreshCw,
	Save,
	Trash2,
	UploadCloud,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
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
import { Textarea } from "@/components/ui/textarea";
import { getToken } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openDocumentReview } from "@/utils/document-review";
import { formatRupiah } from "@/utils/format";

interface ItemKebutuhan {
	namaItem: string;
	jumlah: number;
	satuan: string;
	satuanHarga: number;
}

interface ItemSisaBahan {
	namaItem: string;
	jumlahSisa: number;
	satuan: string;
	kondisi: string;
}

interface DosenCourse {
	id: number;
	code: string;
	name: string;
	cohort: number;
	type: string;
	dosenId?: number;
}

interface BudgetRequest {
	id: number;
	dosenId: number;
	courseId?: number;
	course?: {
		id: number;
		name: string;
		code: string;
		cohort: number;
		type: string;
	};
	daftarKebutuhan: ItemKebutuhan[];
	totalNominal: number;
	status: string; // "menunggu" | "disetujui" | "ditolak"
	catatanFinance?: string | null;
	buktiPencairanUrl?: string | null;
	buktiPencairanFileName?: string | null;
	tanggalPencairan?: string | null;
	createdAt: string;
}

interface MaterialReport {
	id: number;
	budgetRequestId: number;
	daftarSisaBahan: ItemSisaBahan[];
	catatanDosen?: string;
	fileUrl?: string;
	fileName?: string;
	createdAt: string;
	budgetRequest?: BudgetRequest;
}

interface TabAnggaranPraktikProps {
	courseId: string;
	canEdit: boolean;
	currentCourse?: {
		id: number;
		name: string;
		code: string;
		cohort: number;
		type: string;
		dosenId?: number;
	};
}

export function TabAnggaranPraktik({
	courseId,
	canEdit,
	currentCourse,
}: TabAnggaranPraktikProps) {
	const { user, token } = useAuthStore();
	const authToken = token || getToken();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

	const [requests, setRequests] = useState<BudgetRequest[]>([]);
	const [reports, setReports] = useState<MaterialReport[]>([]);
	const [dosenCourses, setDosenCourses] = useState<DosenCourse[]>(
		currentCourse ? [currentCourse] : [],
	);
	const [selectedCourseId, setSelectedCourseId] = useState<string>(
		courseId || (currentCourse?.id?.toString() ?? ""),
	);
	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);

	// Panel Edit Mode States (matching standard dashboard behavior)
	const [isEditingRequests, setIsEditingRequests] = useState(false);
	const [isEditingReports, setIsEditingReports] = useState(false);

	// Modal State Section 1: Pengajuan / Revisi
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingRequestId, setEditingRequestId] = useState<number | null>(null);
	const [items, setItems] = useState<ItemKebutuhan[]>([
		{ namaItem: "", jumlah: 1, satuan: "pcs", satuanHarga: 0 },
	]);

	// Modal State Section 2: Laporan Sisa Bahan
	const [isReportModalOpen, setIsReportModalOpen] = useState(false);
	const [editingReportId, setEditingReportId] = useState<number | null>(null);
	const [selectedRequestId, setSelectedRequestId] = useState<string>("");
	const [sisaItems, setSisaItems] = useState<ItemSisaBahan[]>([
		{ namaItem: "", jumlahSisa: 0, satuan: "pcs", kondisi: "Baik" },
	]);
	const [catatanDosen, setCatatanDosen] = useState("");
	const [reportFile, setReportFile] = useState<File | null>(null);

	// Hanya pengajuan praktik yang telah disetujui (ACC) oleh Finance yang dapat dilaporkan sisa bahannya
	const approvedRequests = useMemo(() => {
		return requests.filter((r) => r.status === "disetujui");
	}, [requests]);

	const fetchRequests = async () => {
		try {
			const res = await fetch(
				`${API_URL}/courses/${courseId}/budget-requests`,
				{
					headers: { Authorization: `Bearer ${authToken}` },
				},
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success) setRequests(json.data || []);
			}
		} catch (error) {
			console.error("Failed to fetch budget requests", error);
		}
	};

	const fetchDosenCourses = async () => {
		try {
			const res = await fetch(`${API_URL}/courses`, {
				headers: { Authorization: `Bearer ${authToken}` },
			});
			if (res.ok) {
				const json = await res.json();
				if (json.success) {
					const allCourses = (json.data as any[]) || [];
					let filtered = allCourses;
					if (user?.role === "dosen") {
						filtered = allCourses.filter(
							(c) =>
								(c.dosenId === user.id ||
									c.dosen?.id === user.id ||
									c.dosenPendampingId === user.id) &&
								c.type === "praktik",
						);
					} else {
						filtered = allCourses.filter((c) => c.type === "praktik");
					}
					// Ensure current course is included if it's praktik
					if (
						currentCourse &&
						currentCourse.type === "praktik" &&
						!filtered.some((c) => c.id === currentCourse.id)
					) {
						filtered = [currentCourse, ...filtered];
					} else if (
						courseId &&
						!filtered.some((c) => c.id.toString() === courseId.toString())
					) {
						const cur = allCourses.find(
							(c) =>
								c.id.toString() === courseId.toString() && c.type === "praktik",
						);
						if (cur) filtered = [cur, ...filtered];
					}
					setDosenCourses(filtered);
				}
			}
		} catch (error) {
			console.error("Failed to fetch dosen courses", error);
		}
	};

	const fetchReports = async () => {
		try {
			const res = await fetch(`${API_URL}/dosen/laporan-sisa-bahan`, {
				headers: { Authorization: `Bearer ${authToken}` },
			});
			if (res.ok) {
				const json = await res.json();
				if (json.success) {
					const allReports = (json.data as any[]) || [];
					const filtered = courseId
						? allReports.filter(
								(r) =>
									r.budgetRequest?.courseId?.toString() ===
										courseId.toString() ||
									r.budgetRequest?.course?.id?.toString() ===
										courseId.toString(),
							)
						: allReports;
					setReports(filtered);
				}
			}
		} catch (error) {
			console.error("Failed to fetch material reports", error);
		}
	};

	useEffect(() => {
		if (!courseId) return;
		setIsLoading(true);
		Promise.all([fetchRequests(), fetchDosenCourses(), fetchReports()]).finally(
			() => setIsLoading(false),
		);
	}, [token, courseId, user]);

	// Calculate Total Nominal of Budget Request
	const totalNominalCalculated = items.reduce(
		(sum, item) =>
			sum + (Number(item.jumlah) || 0) * (Number(item.satuanHarga) || 0),
		0,
	);

	// Helper to extract clear human-readable names of requested materials
	const getItemsSummary = (req?: any) => {
		if (!req) return "Kebutuhan Praktik";
		const daftar = req.daftarKebutuhan;
		if (!daftar || !Array.isArray(daftar) || daftar.length === 0) {
			return "Kebutuhan Bahan Praktikum";
		}
		const itemNames = daftar
			.map((item: any) => (item.namaItem || item.name || "").trim())
			.filter(Boolean);
		if (itemNames.length === 0) return "Kebutuhan Bahan Praktikum";
		if (itemNames.length <= 3) return itemNames.join(", ");
		return `${itemNames.slice(0, 3).join(", ")} (+${itemNames.length - 3} bahan lainnya)`;
	};

	const handleAddItem = () => {
		setItems([
			...items,
			{ namaItem: "", jumlah: 1, satuan: "pcs", satuanHarga: 0 },
		]);
	};

	const handleRemoveItem = (index: number) => {
		if (items.length <= 1) return;
		setItems(items.filter((_, i) => i !== index));
	};

	const handleItemChange = (
		index: number,
		field: keyof ItemKebutuhan,
		val: any,
	) => {
		const updated = [...items];
		updated[index] = { ...updated[index], [field]: val };
		setItems(updated);
	};

	const handleOpenNewModal = () => {
		setEditingRequestId(null);
		setSelectedCourseId(courseId || (dosenCourses[0]?.id.toString() ?? ""));
		setItems([{ namaItem: "", jumlah: 1, satuan: "pcs", satuanHarga: 0 }]);
		setIsModalOpen(true);
	};

	const handleOpenRevisiModal = (req: BudgetRequest) => {
		setEditingRequestId(req.id);
		setSelectedCourseId(
			req.courseId?.toString() ||
				req.course?.id?.toString() ||
				courseId ||
				(dosenCourses[0]?.id.toString() ?? ""),
		);
		setItems(
			req.daftarKebutuhan && req.daftarKebutuhan.length > 0
				? req.daftarKebutuhan
				: [{ namaItem: "", jumlah: 1, satuan: "pcs", satuanHarga: 0 }],
		);
		setIsModalOpen(true);
	};

	const handleSaveBudgetRequest = async () => {
		const sanitizedItems = items.map((i) => ({
			namaItem: (i.namaItem || "").trim(),
			jumlah: Math.max(1, Number(i.jumlah) || 1),
			satuan: (i.satuan || "").trim() || "pcs",
			satuanHarga: Math.max(0, Number(i.satuanHarga) || 0),
		}));

		if (
			sanitizedItems.some(
				(i) => !i.namaItem || i.jumlah <= 0 || i.satuanHarga <= 0,
			)
		) {
			toast.error(
				"Lengkapi rincian nama barang, kuantitas, dan harga satuan per-item",
			);
			return;
		}

		const targetCourseId = selectedCourseId || courseId;
		if (!targetCourseId) {
			toast.error("Pilih mata kuliah praktik terlebih dahulu");
			return;
		}

		setIsSaving(true);
		try {
			const calculatedTotal = sanitizedItems.reduce(
				(sum, item) => sum + item.jumlah * item.satuanHarga,
				0,
			);
			const payload = {
				courseId: Number(targetCourseId),
				daftarKebutuhan: sanitizedItems,
				totalNominal: calculatedTotal,
			};

			const endpoint = editingRequestId
				? `${API_URL}/courses/${targetCourseId}/budget-requests/${editingRequestId}`
				: `${API_URL}/courses/${targetCourseId}/budget-requests`;
			const method = editingRequestId ? "PUT" : "POST";

			const res = await fetch(endpoint, {
				method,
				headers: {
					Authorization: `Bearer ${authToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(payload),
			});

			let json: any = {};
			try {
				const text = await res.text();
				json = JSON.parse(text);
			} catch {
				json = { success: false, message: "Respon server tidak valid" };
			}

			if (res.ok && json.success) {
				toast.success(
					editingRequestId
						? "Revisi pengajuan anggaran berhasil dikirimkan ke Finance"
						: "Pengajuan anggaran praktik berhasil diajukan",
				);
				setIsModalOpen(false);
				fetchRequests();
			} else {
				toast.error(json.message || "Gagal menyimpan pengajuan anggaran");
			}
		} catch (error: any) {
			console.error("Save budget request error:", error);
			toast.error(
				error?.message || "Terjadi kesalahan saat menyimpan pengajuan",
			);
		} finally {
			setIsSaving(false);
		}
	};

	// Custom Delete Confirmation Modal State
	const [deleteTarget, setDeleteTarget] = useState<{
		type: "request" | "report";
		id: number;
		name: string;
	} | null>(null);

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		setIsSaving(true);
		try {
			if (deleteTarget.type === "request") {
				const res = await fetch(
					`${API_URL}/courses/${courseId}/budget-requests/${deleteTarget.id}`,
					{
						method: "DELETE",
						headers: { Authorization: `Bearer ${authToken}` },
					},
				);
				const json = await res.json();
				if (res.ok && json.success) {
					toast.success("Pengajuan anggaran berhasil dihapus");
					setDeleteTarget(null);
					fetchRequests();
				} else {
					toast.error(json.message || "Gagal menghapus pengajuan anggaran");
				}
			} else {
				const res = await fetch(
					`${API_URL}/dosen/laporan-sisa-bahan/${deleteTarget.id}`,
					{
						method: "DELETE",
						headers: { Authorization: `Bearer ${authToken}` },
					},
				);
				const json = await res.json();
				if (res.ok && json.success) {
					toast.success("Laporan sisa bahan berhasil dihapus");
					setDeleteTarget(null);
					await Promise.all([fetchRequests(), fetchReports()]);
				} else {
					toast.error(json.message || "Gagal menghapus laporan sisa bahan");
				}
			}
		} catch (e: any) {
			console.error("Delete error:", e);
			toast.error("Terjadi kesalahan saat menghapus data");
		} finally {
			setIsSaving(false);
		}
	};

	// Section 2: Material Report Handlers
	const handleOpenNewReportModal = () => {
		if (approvedRequests.length === 0) {
			toast.error(
				"Belum ada pengajuan bahan praktik yang disetujui (ACC) oleh Finance untuk mata kuliah ini.",
			);
			return;
		}
		setEditingReportId(null);
		setSelectedRequestId(
			approvedRequests.length === 1 ? approvedRequests[0].id.toString() : "",
		);
		setSisaItems([
			{ namaItem: "", jumlahSisa: 0, satuan: "pcs", kondisi: "Baik" },
		]);
		setCatatanDosen("");
		setReportFile(null);
		setIsReportModalOpen(true);
	};

	const handleOpenEditReportModal = (rep: MaterialReport) => {
		setEditingReportId(rep.id);
		setSelectedRequestId(rep.budgetRequestId.toString());
		setSisaItems(
			rep.daftarSisaBahan && rep.daftarSisaBahan.length > 0
				? rep.daftarSisaBahan
				: [{ namaItem: "", jumlahSisa: 0, satuan: "pcs", kondisi: "Baik" }],
		);
		setCatatanDosen(rep.catatanDosen || "");
		setReportFile(null);
		setIsReportModalOpen(true);
	};

	const handleAddSisaItem = () => {
		setSisaItems([
			...sisaItems,
			{ namaItem: "", jumlahSisa: 0, satuan: "pcs", kondisi: "Baik" },
		]);
	};

	const handleRemoveSisaItem = (index: number) => {
		if (sisaItems.length <= 1) return;
		setSisaItems(sisaItems.filter((_, i) => i !== index));
	};

	const handleSisaItemChange = (
		index: number,
		field: keyof ItemSisaBahan,
		val: any,
	) => {
		const updated = [...sisaItems];
		updated[index] = { ...updated[index], [field]: val };
		setSisaItems(updated);
	};

	const handleSaveMaterialReport = async () => {
		if (!selectedRequestId) {
			toast.error("Pilih pengajuan praktik terlebih dahulu");
			return;
		}
		if (sisaItems.some((i) => !i.namaItem.trim())) {
			toast.error("Lengkapi rincian nama sisa bahan");
			return;
		}

		setIsSaving(true);
		try {
			const formData = new FormData();
			formData.append("budgetRequestId", selectedRequestId);
			formData.append("daftarSisaBahan", JSON.stringify(sisaItems));
			formData.append("catatanDosen", catatanDosen);
			if (reportFile) {
				formData.append("file", reportFile);
			}

			const endpoint = editingReportId
				? `${API_URL}/dosen/laporan-sisa-bahan/${editingReportId}`
				: `${API_URL}/dosen/laporan-sisa-bahan`;
			const method = editingReportId ? "PUT" : "POST";

			const res = await fetch(endpoint, {
				method,
				headers: { Authorization: `Bearer ${authToken}` },
				body: formData,
			});

			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					editingReportId
						? "Laporan sisa bahan praktikum berhasil diperbarui"
						: "Laporan sisa bahan praktikum berhasil diunggah",
				);
				setIsReportModalOpen(false);
				setSelectedRequestId("");
				setCatatanDosen("");
				setReportFile(null);
				setEditingReportId(null);
				fetchReports();
			} else {
				toast.error(json.message || "Gagal menyimpan laporan sisa bahan");
			}
		} catch (error: any) {
			console.error("Save material report error:", error);
			toast.error(
				error?.message || "Terjadi kesalahan saat menyimpan laporan sisa bahan",
			);
		} finally {
			setIsSaving(false);
		}
	};

	if (isLoading) {
		return (
			<div className="flex justify-center p-12">
				<Loader2 className="w-8 h-8 animate-spin text-slate-400" />
			</div>
		);
	}

	return (
		<div className="space-y-8">
			{/* SECTION 1: Pengajuan & Revisi Anggaran Praktik */}
			<Card className="border border-slate-200 shadow-sm">
				<CardHeader className="bg-slate-50 border-b border-slate-100 py-3.5 px-4 flex flex-row items-center justify-between">
					<div>
						<CardTitle className="text-base font-semibold text-slate-900">
							Pengajuan & Revisi Anggaran Praktik
						</CardTitle>
						<p className="mt-0.5 text-xs text-slate-500">
							Pengajuan belanja kebutuhan praktik secara berkala dan pemantauan
							status persetujuan Finance.
						</p>
						<p className="mt-1 text-xs text-slate-600">
							<span className="font-semibold">Syarat ACC Keuangan:</span>{" "}
							pengajuan diperiksa Finance (Menunggu → Disetujui atau Ditolak).
							Yang ditolak bisa diperbaiki lalu diajukan ulang. Laporan sisa
							bahan baru bisa dibuat setelah pengajuan disetujui Finance.
						</p>
					</div>
					{canEdit && (
						<div className="flex items-center gap-2">
							{/* AKD-203: tombol pengajuan baru selalu terlihat */}
							<Button
								onClick={handleOpenNewModal}
								size="sm"
								className="bg-[#0517B0] hover:bg-[#04128d] text-white text-xs gap-1.5 h-8 font-bold"
							>
								<Plus className="w-3.5 h-3.5" />
								Buat Pengajuan Baru
							</Button>
							{!isEditingRequests ? (
								<Button
									variant="outline"
									onClick={() => setIsEditingRequests(true)}
									size="sm"
									className="text-xs gap-1.5 h-8 border-slate-300 font-semibold"
								>
									<Edit2 className="w-3.5 h-3.5" />
									Edit Data
								</Button>
							) : (
								<Button
									variant="outline"
									size="sm"
									onClick={() => setIsEditingRequests(false)}
									className="text-xs h-8 border-slate-300 font-semibold"
								>
									Selesai Edit
								</Button>
							)}
						</div>
					)}
				</CardHeader>
				<CardContent className="p-5 space-y-4">
					{requests.length === 0 ? (
						<div className="text-center p-8 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
							<DollarSign className="w-8 h-8 text-slate-300 mx-auto mb-2" />
							<p className="text-sm font-medium text-slate-600">
								Belum ada pengajuan anggaran praktik
							</p>
							<p className="text-xs text-slate-400 mt-1">
								Klik &quot;Buat Pengajuan Baru&quot; untuk mengajukan rincian
								anggaran.
							</p>
						</div>
					) : (
						<div className="space-y-4">
							{requests.map((req, idx) => (
								<div
									key={req.id}
									className={`p-4 rounded-xl border transition-colors space-y-3 ${
										req.status === "ditolak"
											? "border-rose-200 bg-rose-50/30"
											: req.status === "disetujui"
												? "border-emerald-200 bg-emerald-50/20"
												: "border-slate-200 bg-slate-50/50"
									}`}
								>
									<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
										<div className="flex items-center gap-3">
											<span className="text-xs font-bold bg-slate-200 text-slate-700 w-6 h-6 rounded-full flex items-center justify-center">
												{idx + 1}
											</span>
											<div>
												<div className="flex items-center gap-2 flex-wrap">
													<h4 className="text-sm font-bold text-slate-800">
														Pengajuan Anggaran #{req.id}
													</h4>
													{req.course && (
														<span className="text-xs font-medium text-slate-500">
															[{req.course.code}] {req.course.name}
														</span>
													)}
												</div>
												<span className="text-xs text-slate-500">
													Diajukan pada:{" "}
													{new Date(req.createdAt).toLocaleDateString("id-ID", {
														day: "numeric",
														month: "long",
														year: "numeric",
													})}
												</span>
											</div>
										</div>
										<div className="flex items-center gap-3">
											{canEdit &&
												(isEditingRequests || req.status === "ditolak") && (
													<div className="flex items-center gap-1.5">
														<Button
															onClick={() => handleOpenRevisiModal(req)}
															size="sm"
															variant="outline"
															className="text-xs h-11 sm:h-8 gap-1 border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
														>
															<Edit2 className="w-3.5 h-3.5 text-slate-600" />
															Edit Data
														</Button>
														<Button
															onClick={() =>
																setDeleteTarget({
																	type: "request",
																	id: req.id,
																	name: `Pengajuan #${req.id}`,
																})
															}
															size="sm"
															variant="outline"
															className="text-xs h-11 sm:h-8 gap-1 border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold"
														>
															<Trash2 className="w-3.5 h-3.5" />
															Hapus
														</Button>
													</div>
												)}
											{req.status === "disetujui" && (
												<span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
													Disetujui Finance
												</span>
											)}
											{req.status === "menunggu" && (
												<span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
													Menunggu Review Finance
												</span>
											)}
											{req.status === "ditolak" && (
												<span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
													Ditolak / Perlu Revisi
												</span>
											)}
										</div>
									</div>

									{/* List Rincian Barang */}
									<div className="space-y-2">
										<span className="text-xs font-bold text-slate-700 block">
											Rincian Pembelian:
										</span>
										<div className="bg-white rounded-lg border border-slate-200 overflow-hidden text-xs">
											<table className="table-zebra w-full text-left">
												<thead className="bg-slate-100/80 text-slate-600 font-bold border-b border-slate-200">
													<tr>
														<th className="p-2">Nama Barang / Bahan</th>
														<th className="p-2 text-center">Jumlah</th>
														<th className="p-2 text-right">Harga Satuan</th>
														<th className="p-2 text-right">Subtotal</th>
													</tr>
												</thead>
												<tbody className="divide-y divide-slate-100">
													{req.daftarKebutuhan?.map((item, itemIdx) => (
														<tr key={itemIdx}>
															<td className="p-2 font-medium text-slate-800">
																{item.namaItem}
															</td>
															<td className="p-2 text-center text-slate-600">
																{item.jumlah} {item.satuan}
															</td>
															<td className="p-2 text-right text-slate-600">
																{formatRupiah(item.satuanHarga)}
															</td>
															<td className="p-2 text-right font-semibold text-slate-800">
																{formatRupiah(
																	(item.jumlah || 0) * (item.satuanHarga || 0),
																)}
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
										<div className="flex justify-end pt-1">
											<span className="text-xs font-bold text-slate-800">
												Total Pengajuan:{" "}
												<span className="text-indigo-700 text-sm">
													{formatRupiah(req.totalNominal)}
												</span>
											</span>
										</div>
									</div>

									{/* Info Bukti Pencairan Finance (Jika Disetujui) */}
									{req.status === "disetujui" && (
										<div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
											<div className="flex items-center gap-2 text-xs text-emerald-800 font-medium">
												<CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
												<span>
													{req.buktiPencairanUrl
														? "Anggaran telah dicairkan oleh Finance. Berkas bukti transfer/pencairan tersedia."
														: "Anggaran telah disetujui oleh Finance dan siap dicairkan."}
												</span>
											</div>
											{req.buktiPencairanUrl && (
												<Button
													size="sm"
													variant="outline"
													onClick={() => {
														openDocumentReview(
															"anggaran-praktik",
															req.buktiPencairanUrl,
															req.buktiPencairanFileName ||
																`Bukti_Pencairan_Anggaran_${req.id}.pdf`,
															req.id,
														);
													}}
													className="text-xs h-7.5 gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-100 font-semibold shrink-0 shadow-2xs"
													title="Review Dokumen Bukti Pencairan"
												>
													<Eye className="w-3.5 h-3.5 text-emerald-600" />
													Review Bukti
												</Button>
											)}
										</div>
									)}

									{/* Catatan Revisi Finance & Action Revisi */}
									{req.status === "ditolak" && (
										<div className="p-3 bg-rose-100/60 border border-rose-200 rounded-lg space-y-2">
											<div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
												<AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
												Catatan Perbaikan dari Finance:
											</div>
											<p className="text-xs text-rose-900 leading-relaxed pl-5 font-medium">
												{req.catatanFinance ||
													"Silakan periksa kembali rincian nominal dan jumlah kebutuhan barang."}
											</p>

											{canEdit && (
												<div className="pt-1 flex justify-end gap-2">
													<Button
														onClick={() =>
															setDeleteTarget({
																type: "request",
																id: req.id,
																name: `Pengajuan #${req.id}`,
															})
														}
														size="sm"
														variant="outline"
														className="border-rose-200 text-rose-700 hover:bg-rose-50 text-xs gap-1.5 h-8 font-bold"
													>
														<Trash2 className="w-3.5 h-3.5" />
														Hapus Pengajuan
													</Button>
													<Button
														onClick={() => handleOpenRevisiModal(req)}
														size="sm"
														className="bg-rose-600 hover:bg-rose-700 text-white text-xs gap-1.5 h-8 font-bold"
													>
														<RefreshCw className="w-3.5 h-3.5" />
														Revisi & Ajukan Ulang
													</Button>
												</div>
											)}
										</div>
									)}
								</div>
							))}
						</div>
					)}
				</CardContent>
			</Card>

			{/* SECTION 2: Laporan Sisa Bahan Praktik */}
			<Card className="border border-slate-200 shadow-sm">
				<CardHeader className="bg-slate-50 border-b border-slate-100 py-3.5 px-4 flex flex-row items-center justify-between">
					<div>
						<CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
							<PackageCheck className="w-4 h-4 text-indigo-600" />
							2. Laporan Sisa Bahan Praktik
						</CardTitle>
						<p className="text-xs text-slate-500 mt-0.5">
							Pendataan sisa material/bahan praktikum yang telah digunakan
							setelah kegiatan praktik selesai.
						</p>
					</div>
					{canEdit && (
						<div className="flex items-center gap-2">
							{!isEditingReports ? (
								<Button
									onClick={() => setIsEditingReports(true)}
									size="sm"
									className="bg-[#0517B0] hover:bg-[#04128d] text-white text-xs gap-1.5 h-8 font-bold"
								>
									<Edit2 className="w-3.5 h-3.5" />
									Edit Data
								</Button>
							) : (
								<>
									<Button
										onClick={handleOpenNewReportModal}
										size="sm"
										className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5 h-8 font-bold"
									>
										<UploadCloud className="w-3.5 h-3.5" />
										Unggah Laporan Sisa Bahan
									</Button>
									<Button
										variant="outline"
										size="sm"
										onClick={() => setIsEditingReports(false)}
										className="text-xs h-8 border-slate-300 font-semibold"
									>
										Selesai Edit
									</Button>
								</>
							)}
						</div>
					)}
				</CardHeader>
				<CardContent className="p-5 space-y-4">
					{reports.length === 0 ? (
						<div className="text-center p-8 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
							<PackageCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
							<p className="text-sm font-medium text-slate-600">
								Belum ada laporan sisa bahan
							</p>
							<p className="text-xs text-slate-400 mt-1">
								Klik &quot;Edit Data&quot; lalu &quot;Unggah Laporan Sisa
								Bahan&quot; untuk mendata sisa material.
							</p>
						</div>
					) : (
						<div className="space-y-4">
							{reports.map((rep, idx) => {
								const relatedReq = requests.find(
									(r) => r.id === rep.budgetRequestId,
								);
								return (
									<div
										key={rep.id}
										className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
									>
										<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
											<div className="flex items-center gap-3">
												<span className="text-xs font-bold bg-indigo-100 text-indigo-800 w-6 h-6 rounded-full flex items-center justify-center">
													{idx + 1}
												</span>
												<div>
													<h4 className="text-sm font-bold text-slate-800">
														{relatedReq
															? getItemsSummary(relatedReq)
															: rep.budgetRequest
																? getItemsSummary(rep.budgetRequest)
																: `Pengajuan Praktik #${rep.budgetRequestId}`}
													</h4>
													<span className="text-xs text-slate-500">
														Diunggah pada:{" "}
														{new Date(rep.createdAt).toLocaleDateString(
															"id-ID",
															{
																day: "numeric",
																month: "long",
																year: "numeric",
															},
														)}
													</span>
												</div>
											</div>

											<div className="flex items-center gap-2">
												{canEdit && isEditingReports && (
													<div className="flex items-center gap-1.5">
														<Button
															onClick={() => handleOpenEditReportModal(rep)}
															size="sm"
															variant="outline"
															className="text-xs h-11 sm:h-8 gap-1 border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
														>
															<Edit2 className="w-3.5 h-3.5 text-slate-600" />
															Edit Laporan
														</Button>
														<Button
															onClick={() =>
																setDeleteTarget({
																	type: "report",
																	id: rep.id,
																	name: `Laporan #${rep.budgetRequestId}`,
																})
															}
															size="sm"
															variant="outline"
															className="text-xs h-11 sm:h-8 gap-1 border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold"
														>
															<Trash2 className="w-3.5 h-3.5" />
															Hapus
														</Button>
													</div>
												)}
												{rep.fileName && (
													<Button
														type="button"
														variant="ghost"
														size="sm"
														onClick={() => {
															openDocumentReview(
																"laporan-sisa-bahan",
																rep.fileUrl,
																rep.fileName ||
																	`Lampiran_Laporan_${rep.id}.pdf`,
																rep.id,
															);
														}}
														className="inline-flex items-center gap-1.5 text-xs text-[#0517B0] font-bold hover:bg-blue-50 h-7 px-2 cursor-pointer"
														title="Review Berkas Laporan"
													>
														<Eye className="w-3.5 h-3.5" />
														Review Berkas
													</Button>
												)}
											</div>
										</div>

										{/* Rincian Material Sisa */}
										<div className="space-y-2">
											<span className="text-xs font-bold text-slate-700 block">
												Rincian Sisa Material / Bahan:
											</span>
											<div className="bg-white rounded-lg border border-slate-200 overflow-hidden text-xs">
												<table className="table-zebra w-full text-left">
													<thead className="bg-slate-100/80 text-slate-600 font-bold border-b border-slate-200">
														<tr>
															<th className="p-2">Nama Barang / Bahan</th>
															<th className="p-2 text-center">Jumlah Sisa</th>
															<th className="p-2 text-center">Kondisi</th>
														</tr>
													</thead>
													<tbody className="divide-y divide-slate-100">
														{rep.daftarSisaBahan?.map((item, itemIdx) => (
															<tr key={itemIdx}>
																<td className="p-2 font-medium text-slate-800">
																	{item.namaItem}
																</td>
																<td className="p-2 text-center text-slate-600">
																	{item.jumlahSisa} {item.satuan}
																</td>
																<td className="p-2 text-center">
																	<Badge
																		variant="outline"
																		className={`text-[11px] font-semibold ${
																			item.kondisi === "Baik"
																				? "bg-emerald-50 text-emerald-700 border-emerald-200"
																				: item.kondisi === "Rusak"
																					? "bg-rose-50 text-rose-700 border-rose-200"
																					: item.kondisi === "Kedaluwarsa"
																						? "bg-amber-50 text-amber-700 border-amber-200"
																						: item.kondisi ===
																								"Perlu Penanganan"
																							? "bg-blue-50 text-blue-700 border-blue-200"
																							: "bg-slate-100 text-slate-700 border-slate-200"
																		}`}
																	>
																		{item.kondisi || "Baik"}
																	</Badge>
																</td>
															</tr>
														))}
													</tbody>
												</table>
											</div>
											{rep.catatanDosen && (
												<p className="text-xs text-slate-600 italic bg-white p-2.5 rounded-lg border border-slate-100">
													&quot;{rep.catatanDosen}&quot;
												</p>
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</CardContent>
			</Card>

			{/* MODAL SECTION 1: Pengajuan & Revisi Anggaran Praktik */}
			<Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
				<DialogContent className="sm:max-w-5xl w-[92vw] max-h-[90vh] overflow-y-auto p-6 border border-slate-200 shadow-md">
					<DialogHeader className="pb-2 border-b border-slate-100">
						<DialogTitle className="text-lg font-bold text-slate-800 flex items-center gap-2">
							<DollarSign className="w-5 h-5 text-indigo-600" />
							{editingRequestId
								? "Revisi Pengajuan Anggaran Praktik"
								: "Pengajuan Anggaran Praktik Baru"}
						</DialogTitle>
					</DialogHeader>

					<div className="space-y-5 py-3">
						{/* Mata Kuliah Dropdown */}
						<div className="space-y-1.5 bg-slate-50/80 p-3.5 rounded-xl border border-slate-200">
							<Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
								<BookOpen className="w-3.5 h-3.5 text-indigo-600" />
								Mata Kuliah Praktik *
							</Label>
							<Select
								value={selectedCourseId}
								onValueChange={(val) => setSelectedCourseId(val || "")}
							>
								{(() => {
									const selectedCourseObj =
										dosenCourses.find(
											(c) => c.id.toString() === selectedCourseId,
										) ||
										(currentCourse &&
										currentCourse.id.toString() === selectedCourseId
											? currentCourse
											: undefined);

									return (
										<SelectTrigger className="w-full bg-white border-slate-200 text-xs h-10 font-semibold text-slate-800">
											<SelectValue placeholder="Pilih Mata Kuliah Praktik...">
												{selectedCourseObj
													? `[${selectedCourseObj.code}] ${selectedCourseObj.name} (Angk. ${selectedCourseObj.cohort})`
													: undefined}
											</SelectValue>
										</SelectTrigger>
									);
								})()}
								<SelectContent className="max-h-60">
									{dosenCourses.map((c) => (
										<SelectItem key={c.id} value={c.id.toString()}>
											<div className="flex items-center gap-2 py-0.5">
												<span className="font-bold text-indigo-600 font-mono">
													[{c.code}]
												</span>
												<span className="font-medium text-slate-800">
													{c.name}
												</span>
												<span className="text-[11px] text-slate-400">
													(Angk. {c.cohort} • {c.type})
												</span>
											</div>
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-[11px] text-slate-500 mt-1">
								{user?.role === "dosen"
									? "Menampilkan daftar mata kuliah yang Anda ampu sebagai dosen."
									: "Pilih mata kuliah yang dialokasikan untuk pengajuan anggaran ini."}
							</p>
						</div>

						{/* Dynamic Items Table */}
						<div className="space-y-3 pt-2">
							<div className="flex items-center justify-between">
								<Label className="text-xs font-bold text-slate-800 block">
									Rincian Pembelian Barang & Nominal Harga *
								</Label>
								<Button
									type="button"
									onClick={handleAddItem}
									variant="outline"
									size="sm"
									className="text-xs h-8 gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold"
								>
									<Plus className="w-3.5 h-3.5" /> Tambah Baris Barang
								</Button>
							</div>

							<div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
								<div className="bg-slate-100/90 text-slate-700 text-xs font-bold px-4 py-2.5 grid grid-cols-12 gap-2 border-b border-slate-200">
									<div className="col-span-5">Nama Barang / Bahan</div>
									<div className="col-span-2 text-center">Jumlah</div>
									<div className="col-span-2 text-center">Satuan</div>
									<div className="col-span-2 text-right">Harga Satuan (Rp)</div>
									<div className="col-span-1 text-center">Aksi</div>
								</div>

								<div className="p-3 space-y-2.5 max-h-[350px] overflow-y-auto">
									{items.map((item, idx) => (
										<div
											key={idx}
											className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-slate-50/70 border border-slate-200/80 hover:bg-slate-50 transition-colors"
										>
											<div className="col-span-5">
												<Input
													placeholder="Nama barang / bahan..."
													value={item.namaItem}
													onChange={(e) =>
														handleItemChange(idx, "namaItem", e.target.value)
													}
													className="text-xs h-9 bg-white"
												/>
											</div>
											<div className="col-span-2">
												<Input
													type="number"
													min={1}
													placeholder="1"
													value={
														item.jumlah === 0 || !item.jumlah ? "" : item.jumlah
													}
													onChange={(e) =>
														handleItemChange(
															idx,
															"jumlah",
															e.target.value === ""
																? ""
																: Number(e.target.value),
														)
													}
													className="text-xs h-9 text-center bg-white"
												/>
											</div>
											<div className="col-span-2">
												<Input
													placeholder="Satuan"
													value={item.satuan}
													onChange={(e) =>
														handleItemChange(idx, "satuan", e.target.value)
													}
													className="text-xs h-9 bg-white"
												/>
											</div>
											<div className="col-span-2">
												<Input
													type="number"
													min={0}
													placeholder="Harga Satuan"
													value={
														item.satuanHarga === 0 || !item.satuanHarga
															? ""
															: item.satuanHarga
													}
													onChange={(e) =>
														handleItemChange(
															idx,
															"satuanHarga",
															e.target.value === ""
																? ""
																: Number(e.target.value),
														)
													}
													className="text-xs h-9 text-right font-medium bg-white"
												/>
											</div>
											<div className="col-span-1 flex justify-center">
												{items.length > 1 && (
													<Button
														type="button"
														onClick={() => handleRemoveItem(idx)}
														variant="ghost"
														size="sm"
														className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
													>
														<Trash2 className="w-4 h-4" />
													</Button>
												)}
											</div>
										</div>
									))}
								</div>
							</div>
						</div>

						<div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-xl flex justify-between items-center">
							<span className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
								Total Nominal Pengajuan Anggaran:
							</span>
							<span className="font-extrabold text-indigo-700 text-base">
								{formatRupiah(totalNominalCalculated)}
							</span>
						</div>
					</div>

					<DialogFooter className="pt-3 border-t border-slate-100 gap-2">
						<Button
							variant="outline"
							onClick={() => setIsModalOpen(false)}
							disabled={isSaving}
							className="text-xs h-9 px-4"
						>
							Batal
						</Button>
						<Button
							onClick={handleSaveBudgetRequest}
							disabled={isSaving}
							className="bg-[#0517B0] hover:bg-[#04128d] text-white text-xs gap-1.5 h-9 px-6 font-bold"
						>
							{isSaving ? (
								<Loader2 className="w-4 h-4 animate-spin" />
							) : (
								<Save className="w-4 h-4" />
							)}
							{editingRequestId
								? "Kirim Ulang Revisi"
								: "Kirim Pengajuan Anggaran"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* MODAL SECTION 2: Laporan Sisa Bahan Praktik */}
			<Dialog open={isReportModalOpen} onOpenChange={setIsReportModalOpen}>
				<DialogContent className="sm:max-w-4xl w-[92vw] max-h-[90vh] overflow-y-auto p-6 border border-slate-200 shadow-md">
					<DialogHeader className="pb-2 border-b border-slate-100">
						<DialogTitle className="text-lg font-bold text-slate-800 flex items-center gap-2">
							<PackageCheck className="w-5 h-5 text-indigo-600" />
							{editingReportId
								? "Edit Laporan Sisa Bahan Praktikum"
								: "Unggah Laporan Sisa Bahan Praktikum"}
						</DialogTitle>
					</DialogHeader>

					<div className="space-y-5 py-3">
						<div>
							<div className="flex items-center justify-between mb-1.5">
								<Label className="text-xs font-bold text-slate-700">
									Pilih Pengajuan Praktik (Hanya yang Telah di-ACC) *
								</Label>
								{approvedRequests.length > 0 && (
									<span className="text-[11px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
										{approvedRequests.length} Pengajuan di-ACC
									</span>
								)}
							</div>
							<Select
								value={selectedRequestId}
								onValueChange={(val) => setSelectedRequestId(val || "")}
							>
								<SelectTrigger className="text-xs sm:text-sm h-11 bg-white border-slate-200 shadow-2xs font-medium">
									{(() => {
										if (!selectedRequestId) {
											return (
												<span className="text-slate-400">
													{approvedRequests.length === 0
														? "Tidak ada pengajuan bahan yang telah di-ACC Finance..."
														: "Pilih Kebutuhan Praktikum yang Telah di-ACC Finance..."}
												</span>
											);
										}
										const selectedReq = requests.find(
											(r) => r.id.toString() === selectedRequestId,
										);
										if (!selectedReq) {
											return (
												<span className="text-slate-700 font-semibold">
													Pengajuan #{selectedRequestId}
												</span>
											);
										}
										const summary = getItemsSummary(selectedReq);
										return (
											<div className="flex items-center justify-between w-full pr-2 text-left truncate">
												<span className="font-semibold text-slate-800 truncate">
													{summary}
												</span>
												<span className="text-xs text-emerald-700 font-bold ml-2 shrink-0 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
													✓ ACC: {formatRupiah(selectedReq.totalNominal)}
												</span>
											</div>
										);
									})()}
								</SelectTrigger>
								<SelectContent className="max-h-[300px]">
									{approvedRequests.map((r) => {
										const summary = getItemsSummary(r);
										const count = r.daftarKebutuhan?.length || 0;
										const dateStr = r.createdAt
											? new Date(r.createdAt).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "short",
													year: "numeric",
												})
											: "";

										return (
											<SelectItem
												key={r.id}
												value={r.id.toString()}
												className="py-2.5 cursor-pointer"
											>
												<div className="flex flex-col gap-0.5 text-left w-full">
													<div className="flex items-center justify-between gap-3">
														<span className="font-bold text-slate-900 text-xs sm:text-sm">
															{summary}
														</span>
														<span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
															✓ ACC ({formatRupiah(r.totalNominal)})
														</span>
													</div>
													<div className="flex items-center gap-2 text-[11px] text-slate-500 font-normal">
														<span>{count} rincian bahan</span>
														{dateStr && <span>• Diajukan {dateStr}</span>}
														{r.course && <span>• {r.course.name}</span>}
													</div>
												</div>
											</SelectItem>
										);
									})}
									{approvedRequests.length === 0 && (
										<div className="p-4 text-center text-xs text-amber-700 bg-amber-50/80 rounded-lg space-y-1">
											<p className="font-bold">
												Tidak ada pengajuan yang telah di-ACC
											</p>
											<p className="text-[11px] text-amber-900/80">
												Hanya pengajuan bahan praktik yang telah disetujui (ACC)
												oleh divisi Finance yang dapat dilaporkan sisa bahannya.
											</p>
										</div>
									)}
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-3 pt-1">
							<div className="flex items-center justify-between">
								<Label className="text-xs font-bold text-slate-800 block">
									Rincian Sisa Material / Bahan Praktikum *
								</Label>
								<Button
									type="button"
									onClick={handleAddSisaItem}
									variant="outline"
									size="sm"
									className="text-xs h-8 gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold"
								>
									<Plus className="w-3.5 h-3.5" /> Tambah Item Sisa
								</Button>
							</div>

							<div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
								<div className="bg-slate-100/90 text-slate-700 text-xs font-bold px-3 py-2.5 grid grid-cols-12 gap-2 border-b border-slate-200">
									<div className="col-span-4">Nama Material Sisa</div>
									<div className="col-span-2 text-center">Jumlah Sisa</div>
									<div className="col-span-2 text-center">Satuan</div>
									<div className="col-span-3 text-center">Kondisi Bahan</div>
									<div className="col-span-1 text-center">Aksi</div>
								</div>

								<div className="p-3 space-y-2.5 max-h-[280px] overflow-y-auto">
									{sisaItems.map((item, idx) => (
										<div
											key={idx}
											className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-slate-50/70 border border-slate-200/80"
										>
											<div className="col-span-4">
												<Input
													placeholder="Nama material sisa..."
													value={item.namaItem}
													onChange={(e) =>
														handleSisaItemChange(
															idx,
															"namaItem",
															e.target.value,
														)
													}
													className="text-xs h-9 bg-white"
												/>
											</div>
											<div className="col-span-2">
												<Input
													type="number"
													min={0}
													placeholder="Jumlah"
													value={item.jumlahSisa}
													onChange={(e) =>
														handleSisaItemChange(
															idx,
															"jumlahSisa",
															Number(e.target.value) || 0,
														)
													}
													className="text-xs h-9 text-center bg-white"
												/>
											</div>
											<div className="col-span-2">
												<Input
													placeholder="Satuan"
													value={item.satuan}
													onChange={(e) =>
														handleSisaItemChange(idx, "satuan", e.target.value)
													}
													className="text-xs h-9 bg-white"
												/>
											</div>
											<div className="col-span-3">
												<Select
													value={item.kondisi || "Baik"}
													onValueChange={(val) =>
														handleSisaItemChange(idx, "kondisi", val)
													}
												>
													<SelectTrigger className="text-xs h-9 bg-white border-slate-200">
														<SelectValue placeholder="Pilih kondisi" />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="Baik">
															<span className="flex items-center gap-1.5 text-emerald-700 font-medium">
																<span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
																Baik / Layak
															</span>
														</SelectItem>
														<SelectItem value="Rusak">
															<span className="flex items-center gap-1.5 text-rose-700 font-medium">
																<span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
																Rusak / Cacat
															</span>
														</SelectItem>
														<SelectItem value="Kedaluwarsa">
															<span className="flex items-center gap-1.5 text-amber-700 font-medium">
																<span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
																Kedaluwarsa
															</span>
														</SelectItem>
														<SelectItem value="Perlu Penanganan">
															<span className="flex items-center gap-1.5 text-blue-700 font-medium">
																<span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
																Perlu Penanganan
															</span>
														</SelectItem>
														<SelectItem value="Habis">
															<span className="flex items-center gap-1.5 text-slate-700 font-medium">
																<span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
																Habis Terpakai
															</span>
														</SelectItem>
													</SelectContent>
												</Select>
											</div>
											<div className="col-span-1 flex justify-center">
												{sisaItems.length > 1 && (
													<Button
														type="button"
														onClick={() => handleRemoveSisaItem(idx)}
														variant="ghost"
														size="sm"
														className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
													>
														<Trash2 className="w-4 h-4" />
													</Button>
												)}
											</div>
										</div>
									))}
								</div>
							</div>
						</div>

						<div>
							<Label className="text-xs font-bold text-slate-700 block mb-1.5">
								Catatan Pelaksanaan Praktik
							</Label>
							<Textarea
								placeholder="Catatan kendala atau keterangan sisa material pasca praktik..."
								value={catatanDosen}
								onChange={(e) => setCatatanDosen(e.target.value)}
								className="text-xs min-h-[80px] bg-slate-50/50"
							/>
						</div>

						<div>
							<Label className="text-xs font-bold text-slate-700 block mb-1">
								Upload Berkas Dokumen Laporan (Wajib Berformat PDF)
							</Label>
							<p className="text-[11px] text-slate-500 mb-1.5">
								Standar administrasi akademik (Segmen 5 & 12): Berkas lampiran
								sisa bahan praktik wajib berformat PDF.
							</p>
							<Input
								type="file"
								accept=".pdf,application/pdf"
								onChange={(e) => {
									const f = e.target.files?.[0];
									if (f) {
										if (
											f.type !== "application/pdf" &&
											!f.name.toLowerCase().endsWith(".pdf")
										) {
											toast.error(
												"Format berkas tidak valid. Dokumen laporan sisa bahan wajib berformat PDF.",
											);
											e.target.value = "";
											setReportFile(null);
											return;
										}
										setReportFile(f);
									} else {
										setReportFile(null);
									}
								}}
								className="text-xs h-10 cursor-pointer bg-slate-50/50"
							/>
						</div>
					</div>

					<DialogFooter className="pt-3 border-t border-slate-100 gap-2">
						<Button
							variant="outline"
							onClick={() => setIsReportModalOpen(false)}
							disabled={isSaving}
							className="text-xs h-9 px-4"
						>
							Batal
						</Button>
						<Button
							onClick={handleSaveMaterialReport}
							disabled={
								isSaving || !selectedRequestId || approvedRequests.length === 0
							}
							className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5 h-9 px-6 font-bold"
						>
							{isSaving ? (
								<Loader2 className="w-4 h-4 animate-spin" />
							) : (
								<UploadCloud className="w-4 h-4" />
							)}
							{editingReportId
								? "Simpan Perubahan Laporan"
								: "Simpan Laporan Sisa Bahan"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* MODAL HAPUS: Sleek Custom Delete Confirmation Dialog */}
			<Dialog
				open={deleteTarget !== null}
				onOpenChange={(open) => !open && setDeleteTarget(null)}
			>
				<DialogContent className="max-w-md p-6 border border-rose-100 shadow-md rounded-xl">
					<DialogHeader className="space-y-2 text-center">
						<div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-1">
							<Trash2 className="w-6 h-6" />
						</div>
						<DialogTitle className="text-center text-lg font-bold text-slate-800">
							Konfirmasi Hapus{" "}
							{deleteTarget?.type === "request"
								? "Pengajuan Anggaran"
								: "Laporan Sisa Bahan"}
						</DialogTitle>
						<DialogDescription className="text-center text-xs text-slate-600 leading-relaxed">
							Apakah Anda yakin ingin menghapus data{" "}
							<span className="font-bold text-slate-900">
								&quot;{deleteTarget?.name}&quot;
							</span>
							?
							<br />
							Tindakan ini akan menghapus data secara permanen dari sistem.
						</DialogDescription>
					</DialogHeader>

					<DialogFooter className="pt-4 flex sm:flex-row flex-col-reverse gap-2 border-t border-slate-100 mt-2">
						<Button
							variant="outline"
							onClick={() => setDeleteTarget(null)}
							disabled={isSaving}
							className="w-full sm:w-1/2 text-xs h-9 border-slate-300 font-semibold"
						>
							Batal
						</Button>
						<Button
							onClick={confirmDelete}
							disabled={isSaving}
							className="w-full sm:w-1/2 bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 font-bold gap-1.5"
						>
							{isSaving ? (
								<Loader2 className="w-3.5 h-3.5 animate-spin" />
							) : (
								<Trash2 className="w-3.5 h-3.5" />
							)}
							Ya, Hapus Data
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
