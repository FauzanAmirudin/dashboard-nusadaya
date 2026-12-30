"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import {
	Dialog,
	DialogClose,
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
import { useAuthStore } from "@/store";

const TRI_DHARMA_CATEGORIES = [
	{ value: "pkm", label: "Pengabdian Kepada Masyarakat (PKM)" },
	{ value: "penelitian", label: "Penelitian (Dosen & Mahasiswa)" },
];

const TRI_DHARMA_LOCATIONS = [
	{ value: "sekolah_mitra", label: "Sekolah Mitra" },
	{ value: "desa_binaan", label: "Desa Binaan" },
];

interface OdsTriDharmaProps {
	studentId: number;
	crmState: any;
	canEdit: boolean;
	fetchCrmData: () => void;
	onUpdate: () => void;
}

export function OdsTriDharma({
	studentId,
	crmState,
	canEdit,
	fetchCrmData,
	onUpdate,
}: OdsTriDharmaProps) {
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
	const crm = crmState?.crm;
	// --- Segmen 9: Integrasi Tri Dharma (PKM & Penelitian) State ---
	const [triDharmaList, setTriDharmaList] = useState<any[]>([]);
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingActivity, setEditingActivity] = useState<any | null>(null);

	const [formCategory, setFormCategory] = useState<"pkm" | "penelitian">("pkm");
	const [formLocationType, setFormLocationType] = useState<
		"sekolah_mitra" | "desa_binaan"
	>("sekolah_mitra");
	const [formLocationName, setFormLocationName] = useState("");
	const [formTitle, setFormTitle] = useState("");
	const [formDate, setFormDate] = useState("");
	const [formLecturer, setFormLecturer] = useState("");
	const [formDescription, setFormDescription] = useState("");
	const [formIsDone, setFormIsDone] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Revision Dialog State
	const [isRevisionOpen, setIsRevisionOpen] = useState(false);
	const [revisionActivityId, setRevisionActivityId] = useState<string | null>(
		null,
	);
	const [revisionNotes, setRevisionNotes] = useState("");
	const [isReviewing, setIsReviewing] = useState(false);

	useEffect(() => {
		if (crm?.triDharmaDetails) {
			try {
				let parsed = crm.triDharmaDetails;
				if (typeof parsed === "string") {
					parsed = JSON.parse(parsed);
				}
				if (Array.isArray(parsed)) {
					setTriDharmaList(parsed);
				}
			} catch (e) {
				console.error("Failed to parse triDharmaDetails", e);
			}
		} else {
			setTriDharmaList([]);
		}
	}, [crm]);

	// --- Tri Dharma Handlers ---
	const handleOpenAdd = () => {
		setEditingActivity(null);
		setFormCategory("pkm");
		setFormLocationType("sekolah_mitra");
		setFormLocationName("");
		setFormTitle("");
		setFormDate("");
		setFormLecturer("");
		setFormDescription("");
		setFormIsDone(true);
		setIsModalOpen(true);
	};

	const handleOpenEdit = (act: any) => {
		setEditingActivity(act);
		setFormCategory(act.category || "pkm");
		setFormLocationType(act.locationType || "sekolah_mitra");
		setFormLocationName(act.locationName || "");
		setFormTitle(act.title || "");
		setFormDate(act.date || "");
		setFormLecturer(act.lecturerName || "");
		setFormDescription(act.description || "");
		setFormIsDone(Boolean(act.isDone || act.status === "DISETUJUI"));
		setIsModalOpen(true);
	};

	const handleSaveActivity = async () => {
		if (!formLocationName.trim() || !formTitle.trim()) {
			toast.error("Nama lokasi dan judul/topik kegiatan wajib diisi");
			return;
		}
		setIsSubmitting(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/tri-dharma`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({
						id: editingActivity?.id,
						category: formCategory,
						locationType: formLocationType,
						locationName: formLocationName,
						title: formTitle,
						date: formDate,
						lecturerName: formLecturer,
						description: formDescription,
						isDone: formIsDone,
						status: formIsDone ? "DISETUJUI" : "MENUNGGU_REVIEW",
					}),
				},
			);
			const data = await res.json();
			if (data.success) {
				toast.success(
					editingActivity
						? "Kegiatan Tri Dharma berhasil diperbarui"
						: "Kegiatan Tri Dharma berhasil ditambahkan",
				);
				setIsModalOpen(false);
				fetchCrmData();
				onUpdate();
			} else {
				toast.error(data.message || "Gagal menyimpan kegiatan Tri Dharma");
			}
		} catch (err) {
			toast.error(
				"Terjadi kesalahan sistem saat menyimpan kegiatan Tri Dharma",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleReviewActivity = async (
		activityId: string,
		action: "APPROVE" | "REVISE",
		notes?: string,
	) => {
		setIsReviewing(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/review-tri-dharma`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({
						activityId,
						action,
						notes,
					}),
				},
			);
			const data = await res.json();
			if (data.success) {
				toast.success(
					action === "APPROVE"
						? "Kegiatan Tri Dharma berhasil disetujui (ACC)"
						: "Status diubah menjadi Perlu Revisi",
				);
				if (action === "REVISE") setIsRevisionOpen(false);
				fetchCrmData();
				onUpdate();
			} else {
				toast.error(
					data.message || "Gagal memproses review kegiatan Tri Dharma",
				);
			}
		} catch (err) {
			toast.error("Terjadi kesalahan saat memproses review");
		} finally {
			setIsReviewing(false);
		}
	};

	const handleDeleteActivity = async (activityId: string) => {
		if (!confirm("Apakah Anda yakin ingin menghapus kegiatan Tri Dharma ini?"))
			return;
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/tri-dharma/${activityId}`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${token}`,
					},
				},
			);
			const data = await res.json();
			if (data.success) {
				toast.success("Kegiatan Tri Dharma berhasil dihapus");
				fetchCrmData();
				onUpdate();
			} else {
				toast.error(data.message || "Gagal menghapus kegiatan Tri Dharma");
			}
		} catch (err) {
			toast.error("Terjadi kesalahan saat menghapus kegiatan");
		}
	};

	const approvedTriDharmaCount = triDharmaList.filter(
		(act) => act.status === "DISETUJUI" || Boolean(act.isDone),
	).length;
	const pendingTriDharmaCount = triDharmaList.filter(
		(act) => act.status === "MENUNGGU_REVIEW",
	).length;

	return (
		<>
			{/* Tri Dharma: PKM & penelitian */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
					<div className="min-w-0">
						<h3 className="text-base font-bold text-slate-900">
							Tri Dharma Perguruan Tinggi
						</h3>
						<p className="mt-0.5 text-sm text-slate-500">
							{approvedTriDharmaCount} disetujui
							{pendingTriDharmaCount > 0
								? `, ${pendingTriDharmaCount} menunggu review`
								: ""}
							.
						</p>
					</div>
					{canEdit && (
						<Button
							onClick={handleOpenAdd}
							variant="outline"
							className="h-11 w-full shrink-0 border-slate-200 text-sm font-semibold text-[#0517B0] hover:text-[#0517B0] sm:h-10 sm:w-auto"
						>
							Tambah kegiatan
						</Button>
					)}
				</div>

				{triDharmaList.length === 0 ? (
					<p className="border-t border-slate-200 p-4 text-center text-sm text-slate-500">
						Belum ada kegiatan Tri Dharma.
					</p>
				) : (
					<ul className="divide-y divide-slate-100 border-t border-slate-200">
						{triDharmaList.map((act) => {
							const isApproved =
								act.status === "DISETUJUI" || Boolean(act.isDone);
							const isPending = act.status === "MENUNGGU_REVIEW";
							const isRevision = act.status === "PERLU_REVISI";
							const statusText = isApproved
								? "Disetujui"
								: isPending
									? "Menunggu review"
									: isRevision
										? "Perlu revisi"
										: "Belum diisi";
							const statusTone = isApproved
								? "text-emerald-700"
								: isPending
									? "text-amber-700"
									: isRevision
										? "text-rose-700"
										: "text-slate-400";
							const categoryLabel =
								TRI_DHARMA_CATEGORIES.find((c) => c.value === act.category)
									?.label ||
								(act.category === "penelitian"
									? "Penelitian"
									: "Pengabdian Kepada Masyarakat (PKM)");
							const locationTypeLabel =
								TRI_DHARMA_LOCATIONS.find(
									(loc) => loc.value === act.locationType,
								)?.label ||
								(act.locationType === "desa_binaan"
									? "Desa Binaan"
									: "Sekolah Mitra");

							return (
								<li key={act.id} className="space-y-3 p-4 sm:px-6">
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0">
											<p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
												{act.title || "Tanpa judul kegiatan"}
											</p>
											<p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]">
												{categoryLabel} · {locationTypeLabel}:{" "}
												{act.locationName || "-"}
											</p>
										</div>
										<span
											className={`shrink-0 text-sm font-semibold ${statusTone}`}
										>
											{statusText}
										</span>
									</div>

									<p className="text-sm text-slate-700">
										{act.date
											? new Date(act.date).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "long",
													year: "numeric",
												})
											: "Tanggal belum diisi"}
										<span className="text-slate-500">
											{" "}
											· Dosen pembimbing: {act.lecturerName || "-"}
										</span>
									</p>

									{act.description && (
										<p className="text-sm text-slate-600 [overflow-wrap:anywhere]">
											{act.description}
										</p>
									)}

									{act.reviewNotes && (
										<p
											role="status"
											className={`rounded-lg border px-3 py-2 text-sm ${
												isRevision
													? "border-rose-200 bg-rose-50 text-rose-800"
													: "border-emerald-200 bg-emerald-50 text-emerald-800"
											}`}
										>
											<span className="font-semibold">Catatan review CRM:</span>{" "}
											{act.reviewNotes}
										</p>
									)}

									<details>
										<summary className="flex min-h-11 cursor-pointer items-center rounded-sm text-sm font-semibold text-[#0517B0] outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
											Laporan &amp; bukti (PDF)
										</summary>
										<div className="mt-1">
											<DocumentUpload
												studentId={studentId}
												panel="crm"
												documentKey={`tri_dharma_${act.id}_report`}
												canEdit={canEdit}
												onUpdate={() => {
													fetchCrmData();
													onUpdate();
												}}
											/>
										</div>
									</details>

									{canEdit && (
										<div className="flex flex-wrap items-center gap-2">
											{!isApproved && (
												<Button
													onClick={() =>
														handleReviewActivity(act.id, "APPROVE")
													}
													disabled={isReviewing}
													className="h-10 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold"
												>
													Setujui
												</Button>
											)}
											{!isRevision && (
												<Button
													variant="outline"
													onClick={() => {
														setRevisionActivityId(act.id);
														setRevisionNotes(act.reviewNotes || "");
														setIsRevisionOpen(true);
													}}
													disabled={isReviewing}
													className="h-10 border-slate-200 text-sm font-semibold text-slate-700"
												>
													Minta revisi
												</Button>
											)}
											<Button
												variant="ghost"
												onClick={() => handleOpenEdit(act)}
												className="h-10 text-sm text-slate-600"
											>
												Edit
											</Button>
											<Button
												variant="ghost"
												onClick={() => handleDeleteActivity(act.id)}
												className="h-10 text-sm text-rose-600 hover:text-rose-700 hover:bg-rose-50"
											>
												Hapus
											</Button>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</section>

			{/* ─── DIALOG TAMBAH / EDIT TRI DHARMA ─── */}
			<Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
				<DialogContent className="max-w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:max-w-lg sm:p-5">
					<DialogHeader>
						<DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
							{editingActivity
								? "Edit Kegiatan Tri Dharma"
								: "Tambah Kegiatan Tri Dharma"}
						</DialogTitle>
						<DialogDescription className="sr-only">
							Formulir kegiatan penelitian atau pengabdian masyarakat.
						</DialogDescription>
					</DialogHeader>

					<div className="my-2 space-y-4 text-sm sm:space-y-5">
						<div className="space-y-5">
							<div>
								<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
									Kategori Kegiatan <span className="text-rose-500">*</span>
								</Label>
								<Select
									value={formCategory}
									onValueChange={(val: any) => setFormCategory(val)}
								>
									<SelectTrigger className="h-11 text-base sm:text-sm bg-white">
										<SelectValue placeholder="Pilih Kategori">
											{TRI_DHARMA_CATEGORIES.find(
												(c) => c.value === formCategory,
											)?.label || "Pilih Kategori"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{TRI_DHARMA_CATEGORIES.map((cat) => (
											<SelectItem
												key={cat.value}
												value={cat.value}
												className="text-xs"
											>
												{cat.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div>
								<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
									Tipe Lokasi Pelaksanaan{" "}
									<span className="text-rose-500">*</span>
								</Label>
								<Select
									value={formLocationType}
									onValueChange={(val: any) => setFormLocationType(val)}
								>
									<SelectTrigger className="h-11 text-base sm:text-sm bg-white">
										<SelectValue placeholder="Pilih Tipe Lokasi">
											{TRI_DHARMA_LOCATIONS.find(
												(loc) => loc.value === formLocationType,
											)?.label || "Pilih Tipe Lokasi"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{TRI_DHARMA_LOCATIONS.map((loc) => (
											<SelectItem
												key={loc.value}
												value={loc.value}
												className="text-xs"
											>
												{loc.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>

						<div>
							<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
								Nama{" "}
								{formLocationType === "desa_binaan"
									? "Desa Binaan"
									: "Sekolah Mitra"}{" "}
								<span className="text-rose-500">*</span>
							</Label>
							<Input
								placeholder={
									formLocationType === "desa_binaan"
										? "Contoh: Desa Binaan Hanura, Pesawaran"
										: "Contoh: SMK Negeri 1 Bandar Lampung"
								}
								value={formLocationName}
								onChange={(e) => setFormLocationName(e.target.value)}
								className="h-11 text-base sm:text-sm bg-white"
							/>
						</div>

						<div>
							<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
								Judul / Topik Kegiatan <span className="text-rose-500">*</span>
							</Label>
							<Input
								placeholder="Contoh: Pelatihan Standar Pelayanan Prima & Food Safety"
								value={formTitle}
								onChange={(e) => setFormTitle(e.target.value)}
								className="h-11 text-base sm:text-sm bg-white"
							/>
						</div>

						<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
							<div>
								<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
									Tanggal Pelaksanaan
								</Label>
								<Input
									type="date"
									value={formDate}
									onChange={(e) => setFormDate(e.target.value)}
									className="h-11 text-base sm:text-sm bg-white"
								/>
							</div>

							<div>
								<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
									Dosen Pendamping
								</Label>
								<Input
									placeholder="Contoh: Dr. Budi Santoso, M.Par"
									value={formLecturer}
									onChange={(e) => setFormLecturer(e.target.value)}
									className="h-11 text-base sm:text-sm bg-white"
								/>
							</div>
						</div>

						<div>
							<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
								Deskripsi / Ringkasan Pelaksanaan (Opsional)
							</Label>
							<Textarea
								placeholder="Tuliskan gambaran ringkas pelaksanaan dan luaran kegiatan..."
								value={formDescription}
								onChange={(e) => setFormDescription(e.target.value)}
								className="text-base sm:text-sm bg-white min-h-24"
							/>
						</div>

						<div className="flex items-start gap-2 pt-1">
							<Checkbox
								id="tri-dharma-done"
								checked={formIsDone}
								onCheckedChange={(checked) => setFormIsDone(Boolean(checked))}
								className="data-[state=checked]:bg-[#0517B0] data-[state=checked]:border-[#0517B0]"
							/>
							<Label
								htmlFor="tri-dharma-done"
								className="text-xs font-semibold leading-5 text-slate-700 cursor-pointer"
							>
								Tandai kegiatan ini langsung disetujui (ACC / Selesai)
							</Label>
						</div>
					</div>

					<DialogFooter className="sticky bottom-0 mt-2 gap-2 bg-slate-50 sm:-mx-5 sm:-mb-5">
						<DialogClose asChild>
							<Button variant="outline" className="h-11 text-sm">
								Batal
							</Button>
						</DialogClose>
						<Button
							onClick={handleSaveActivity}
							disabled={isSubmitting}
							className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold"
						>
							{isSubmitting ? (
								<>
									<Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
									Menyimpan...
								</>
							) : editingActivity ? (
								"Simpan Perubahan"
							) : (
								"Tambah Kegiatan"
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* ─── DIALOG CATATAN REVISI TRI DHARMA ─── */}
			<Dialog open={isRevisionOpen} onOpenChange={setIsRevisionOpen}>
				<DialogContent className="max-w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:max-w-md sm:p-5">
					<DialogHeader>
						<DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
							Minta Revisi Kegiatan Tri Dharma
						</DialogTitle>
						<DialogDescription className="text-xs text-slate-500">
							Berikan instruksi perbaikan dokumen laporan atau kelengkapan data
							kegiatan untuk mahasiswa.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 my-2 text-sm">
						<div>
							<Label className="text-sm font-medium text-slate-700 block mb-1 leading-snug">
								Catatan Revisi <span className="text-rose-500">*</span>
							</Label>
							<Textarea
								placeholder="Contoh: Lampirkan bukti tanda tangan surat pengesahan dari sekolah mitra dan scan PDF yang lebih jelas."
								value={revisionNotes}
								onChange={(e) => setRevisionNotes(e.target.value)}
								className="text-base sm:text-sm bg-white min-h-28"
							/>
						</div>
					</div>

					<DialogFooter className="sticky bottom-0 mt-2 gap-2 bg-slate-50 sm:-mx-5 sm:-mb-5">
						<DialogClose asChild>
							<Button variant="outline" className="h-11 text-sm">
								Batal
							</Button>
						</DialogClose>
						<Button
							onClick={() => {
								if (revisionActivityId) {
									handleReviewActivity(
										revisionActivityId,
										"REVISE",
										revisionNotes,
									);
								}
							}}
							disabled={isReviewing || !revisionNotes.trim()}
							className="h-11 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
						>
							{isReviewing ? (
								<>
									<Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
									Menyimpan...
								</>
							) : (
								"Kirim Catatan Revisi"
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
