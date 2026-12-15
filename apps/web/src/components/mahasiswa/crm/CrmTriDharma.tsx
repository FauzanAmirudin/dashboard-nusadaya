"use client";

import {
	AlertCircle,
	BookOpen,
	MapPin,
	Pencil,
	Plus,
	RefreshCw,
	School,
	Send,
	Trash2,
	X,
} from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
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

import {
	formatDate,
	TRI_DHARMA_CATEGORIES,
	TRI_DHARMA_LOCATIONS,
} from "./crm-shared";

/** Tri Dharma (PKM & Penelitian), Segmen 9. Dipindah dari panel CRM mahasiswa. */
export function CrmTriDharma({
	studentId,
	isCrmAcc,
	triDharmaList,
	onChanged,
	embedded = false,
}: {
	studentId: number;
	isCrmAcc: boolean;
	triDharmaList: any[];
	onChanged: () => void;
	/** Di dalam lipatan halaman: judul sudah ada di ringkasan. */
	embedded?: boolean;
}) {
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
	const fetchData = onChanged;
	const [isEditingTriDharma, setIsEditingTriDharma] = useState(false);
	// Tri Dharma Inputs - Segmen 9 (PKM & Penelitian)
	const [editingTriDharmaId, setEditingTriDharmaId] = useState<string | null>(
		null,
	);
	const [triDharmaCategory, setTriDharmaCategory] = useState<
		"pkm" | "penelitian"
	>("pkm");
	const [triDharmaLocationType, setTriDharmaLocationType] = useState<
		"sekolah_mitra" | "desa_binaan"
	>("sekolah_mitra");
	const [triDharmaLocationName, setTriDharmaLocationName] = useState("");
	const [triDharmaTitle, setTriDharmaTitle] = useState("");
	const [triDharmaDate, setTriDharmaDate] = useState("");
	const [triDharmaLecturer, setTriDharmaLecturer] = useState("");
	const [triDharmaDescription, setTriDharmaDescription] = useState("");
	const [isSubmittingTriDharma, setIsSubmittingTriDharma] = useState(false);
	const [isDeletingTriDharmaId, setIsDeletingTriDharmaId] = useState<
		string | null
	>(null);

	const resetTriDharmaForm = useCallback(() => {
		setEditingTriDharmaId(null);
		setTriDharmaCategory("pkm");
		setTriDharmaLocationType("sekolah_mitra");
		setTriDharmaLocationName("");
		setTriDharmaTitle("");
		setTriDharmaDate("");
		setTriDharmaLecturer("");
		setTriDharmaDescription("");
	}, []);

	const handleSubmitTriDharma = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!triDharmaLocationName.trim() || !triDharmaTitle.trim()) {
			toast.error("Nama lokasi dan judul/topik kegiatan wajib diisi");
			return;
		}
		setIsSubmittingTriDharma(true);
		try {
			const res = await fetch(`${API_URL}/mahasiswa/panel/crm/tri-dharma`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					id: editingTriDharmaId || undefined,
					category: triDharmaCategory,
					locationType: triDharmaLocationType,
					locationName: triDharmaLocationName.trim(),
					title: triDharmaTitle.trim(),
					date: triDharmaDate,
					lecturerName: triDharmaLecturer.trim(),
					description: triDharmaDescription.trim(),
				}),
			});
			const json = await res.json();
			if (json.success) {
				toast.success(
					editingTriDharmaId
						? "Data kegiatan Tri Dharma berhasil diperbarui"
						: "Kegiatan Tri Dharma berhasil disetorkan dan menunggu review admin",
				);
				resetTriDharmaForm();
				setIsEditingTriDharma(false);
				fetchData();
			} else {
				toast.error(json.message || "Gagal menyetorkan kegiatan Tri Dharma");
			}
		} catch (err) {
			toast.error("Terjadi kesalahan sistem saat menyetorkan data");
		} finally {
			setIsSubmittingTriDharma(false);
		}
	};

	const handleDeleteTriDharma = async (activityId: string) => {
		if (!confirm("Apakah Anda yakin ingin menghapus kegiatan Tri Dharma ini?"))
			return;
		setIsDeletingTriDharmaId(activityId);
		try {
			const res = await fetch(
				`${API_URL}/mahasiswa/panel/crm/tri-dharma/${activityId}`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${token}`,
					},
				},
			);
			const json = await res.json();
			if (json.success) {
				toast.success("Kegiatan Tri Dharma berhasil dihapus");
				fetchData();
			} else {
				toast.error(json.message || "Gagal menghapus kegiatan");
			}
		} catch (err) {
			toast.error("Terjadi kesalahan saat menghapus");
		} finally {
			setIsDeletingTriDharmaId(null);
		}
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
				{embedded ? (
					<p className="text-sm text-slate-500">
						{triDharmaList.length === 0
							? "Belum ada kegiatan."
							: `${triDharmaList.length} kegiatan`}
					</p>
				) : (
					<div className="min-w-0">
						<h2 className="text-base font-semibold text-slate-900">
							Tri Dharma (PKM &amp; penelitian)
						</h2>
						<p className="mt-1 text-sm text-slate-500">
							Pengabdian masyarakat atau penelitian bersama dosen pembimbing.
						</p>
					</div>
				)}

				{isCrmAcc ? (
					<span className="inline-flex items-center gap-1 text-xs font-semibold text-st-selesai-fg">
						Terkunci (ACC)
					</span>
				) : (
					<div className="self-start sm:self-auto">
						{!isEditingTriDharma ? (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => {
									resetTriDharmaForm();
									setIsEditingTriDharma(true);
								}}
								className="h-11 w-full gap-1.5 px-4 text-sm font-medium sm:w-auto"
							>
								<Plus className="w-3.5 h-3.5" /> Ajukan kegiatan
							</Button>
						) : (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => {
									resetTriDharmaForm();
									setIsEditingTriDharma(false);
								}}
								className="h-11 w-full gap-1.5 px-4 text-sm font-medium sm:w-auto"
							>
								<X className="w-3.5 h-3.5" /> Tutup Form
							</Button>
						)}
					</div>
				)}
			</div>

			{/* Form Pengajuan / Edit Kegiatan Tri Dharma */}
			{isEditingTriDharma && !isCrmAcc && (
				<form
					onSubmit={handleSubmitTriDharma}
					className="p-5 rounded-2xl border border-st-info-line bg-st-info/30 space-y-4 shadow-sm"
				>
					<div className="flex items-center justify-between pb-2 border-b border-st-info-line">
						<h4 className="text-xs font-bold uppercase tracking-wider text-st-info-fg flex items-center gap-1.5">
							<Pencil className="w-3.5 h-3.5" />
							{editingTriDharmaId
								? "Edit Pengajuan Kegiatan Tri Dharma"
								: "Form Setor Kegiatan Tri Dharma Baru"}
						</h4>
						{editingTriDharmaId && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={resetTriDharmaForm}
								className="h-6 text-[11px] text-slate-500 hover:text-slate-800"
							>
								Batalkan Edit
							</Button>
						)}
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
						<div>
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Kategori Kegiatan{" "}
								<span className="text-st-bermasalah-solid">*</span>
							</Label>
							<Select
								value={triDharmaCategory}
								onValueChange={(val: any) => setTriDharmaCategory(val)}
							>
								<SelectTrigger className="h-11 sm:h-8 text-xs bg-white">
									<SelectValue placeholder="Pilih Kategori">
										{TRI_DHARMA_CATEGORIES.find(
											(c) => c.value === triDharmaCategory,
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
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Tipe Lokasi Pelaksanaan{" "}
								<span className="text-st-bermasalah-solid">*</span>
							</Label>
							<Select
								value={triDharmaLocationType}
								onValueChange={(val: any) => setTriDharmaLocationType(val)}
							>
								<SelectTrigger className="h-11 sm:h-8 text-xs bg-white">
									<SelectValue placeholder="Pilih Tipe Lokasi">
										{TRI_DHARMA_LOCATIONS.find(
											(loc) => loc.value === triDharmaLocationType,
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

						<div className="sm:col-span-2">
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Nama{" "}
								{triDharmaLocationType === "desa_binaan"
									? "Desa Binaan"
									: "Sekolah Mitra"}{" "}
								<span className="text-st-bermasalah-solid">*</span>
							</Label>
							<Input
								placeholder={
									triDharmaLocationType === "desa_binaan"
										? "Contoh: Desa Binaan Sabah Balau, Lampung Selatan"
										: "Contoh: SMK Negeri 1 Bandar Lampung"
								}
								value={triDharmaLocationName}
								onChange={(e) => setTriDharmaLocationName(e.target.value)}
								className="h-11 sm:h-8 text-xs bg-white"
								required
							/>
						</div>

						<div className="sm:col-span-2">
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Judul / Topik Kegiatan{" "}
								<span className="text-st-bermasalah-solid">*</span>
							</Label>
							<Input
								placeholder="Contoh: Sosialisasi Penerapan Higiene & Sanitasi di Kantin Sekolah"
								value={triDharmaTitle}
								onChange={(e) => setTriDharmaTitle(e.target.value)}
								className="h-11 sm:h-8 text-xs bg-white"
								required
							/>
						</div>

						<div>
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Tanggal Pelaksanaan
							</Label>
							<Input
								type="date"
								value={triDharmaDate}
								onChange={(e) => setTriDharmaDate(e.target.value)}
								className="h-11 sm:h-8 text-xs bg-white"
							/>
						</div>

						<div>
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Dosen Pembimbing / Pendamping
							</Label>
							<Input
								placeholder="Contoh: Dr. Budi Santoso, M.Par"
								value={triDharmaLecturer}
								onChange={(e) => setTriDharmaLecturer(e.target.value)}
								className="h-11 sm:h-8 text-xs bg-white"
							/>
						</div>

						<div className="sm:col-span-2">
							<Label className="text-[11px] font-bold text-slate-700 block mb-1">
								Deskripsi / Ringkasan Pelaksanaan (Opsional)
							</Label>
							<Textarea
								placeholder="Tuliskan ringkasan kegiatan dan peran mahasiswa..."
								value={triDharmaDescription}
								onChange={(e) => setTriDharmaDescription(e.target.value)}
								className="text-xs bg-white min-h-[50px]"
							/>
						</div>
					</div>

					<div className="flex justify-end gap-2 pt-2 border-t border-st-info-line">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => {
								resetTriDharmaForm();
								setIsEditingTriDharma(false);
							}}
							className="h-11 sm:h-8 text-xs"
						>
							Batal
						</Button>
						<Button
							type="submit"
							size="sm"
							disabled={isSubmittingTriDharma}
							className="h-11 sm:h-8 text-xs font-bold bg-primary hover:bg-primary/90 text-white gap-1.5"
						>
							{isSubmittingTriDharma ? (
								<>
									<RefreshCw className="w-3.5 h-3.5 animate-spin" />
									Menyimpan...
								</>
							) : (
								<>
									<Send className="w-3.5 h-3.5" />
									{editingTriDharmaId
										? "Simpan Perubahan"
										: "Setorkan Kegiatan"}
								</>
							)}
						</Button>
					</div>
				</form>
			)}

			{/* Daftar Kegiatan Tri Dharma yang Disetor */}
			{triDharmaList.length === 0 ? (
				embedded ? null : (
					<div className="p-6 rounded-2xl border border-dashed border-st-info-line bg-st-info/20 text-center">
						<BookOpen className="w-8 h-8 text-st-info mx-auto mb-2" />
						<p className="text-xs font-semibold text-slate-700">
							Belum ada kegiatan Tri Dharma yang disetorkan
						</p>
						<p className="text-[11px] text-slate-500 mt-0.5">
							Klik tombol "Ajukan kegiatan" di atas untuk menyetorkan laporan
							kegiatan PKM atau penelitian Anda.
						</p>
					</div>
				)
			) : (
				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					{triDharmaList.map((act: any) => {
						const isApproved =
							act.status === "DISETUJUI" || Boolean(act.isDone);
						const isRevision = act.status === "PERLU_REVISI";

						return (
							<div
								key={act.id}
								className={`p-4 rounded-2xl border transition-all space-y-3 ${
									isApproved
										? "border-st-selesai-line bg-st-selesai/20"
										: isRevision
											? "border-st-bermasalah-line bg-st-bermasalah/20"
											: "border-slate-200 bg-white"
								}`}
							>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<div className="flex flex-wrap items-center gap-1.5">
										<Badge
											className={
												act.category === "penelitian"
													? "bg-st-info text-st-info-fg border-0 text-[10px] font-bold"
													: "bg-st-info text-st-info-fg border-0 text-[10px] font-bold"
											}
										>
											{TRI_DHARMA_CATEGORIES.find(
												(c) => c.value === act.category,
											)?.label ||
												(act.category === "penelitian"
													? "Penelitian"
													: "Pengabdian (PKM)")}
										</Badge>

										<Badge
											variant="outline"
											className={
												act.locationType === "desa_binaan"
													? "bg-st-selesai text-st-selesai-fg border-st-selesai-line text-[10px] gap-1 font-semibold"
													: "bg-st-perlu text-st-perlu-fg border-st-perlu-line text-[10px] gap-1 font-semibold"
											}
										>
											{act.locationType === "desa_binaan" ? (
												<MapPin className="w-3 h-3 text-st-selesai-solid" />
											) : (
												<School className="w-3 h-3 text-st-perlu-solid" />
											)}
											{TRI_DHARMA_LOCATIONS.find(
												(loc) => loc.value === act.locationType,
											)?.label ||
												(act.locationType === "desa_binaan"
													? "Desa Binaan"
													: "Sekolah Mitra")}
										</Badge>
									</div>

									{isApproved ? (
										<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-selesai-fg">
											Disetujui
										</span>
									) : isRevision ? (
										<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-bermasalah-fg">
											Perlu Revisi
										</span>
									) : (
										<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-menunggu-fg">
											Menunggu Review
										</span>
									)}
								</div>

								<div>
									<h4 className="text-sm font-bold text-slate-800 leading-snug">
										{act.title || "Tanpa Judul"}
									</h4>
									<p className="text-xs text-slate-600 font-medium mt-1">
										<span className="font-semibold text-slate-700">
											Lokasi:
										</span>{" "}
										{act.locationName || "-"}
									</p>
								</div>

								<div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
									<div>
										<span className="text-[10px] uppercase font-bold text-slate-500 block">
											Tanggal
										</span>
										<span className="text-slate-700 font-medium">
											{formatDate(act.date)}
										</span>
									</div>
									<div>
										<span className="text-[10px] uppercase font-bold text-slate-500 block">
											Dosen Pembimbing
										</span>
										<span className="text-slate-700 font-medium truncate block">
											{act.lecturerName || "-"}
										</span>
									</div>
								</div>

								{act.description && (
									<p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
										{act.description}
									</p>
								)}

								{act.reviewNotes && (
									<div
										className={`text-xs p-2.5 rounded-lg border flex items-start gap-2 ${
											isRevision
												? "bg-st-bermasalah border-st-bermasalah-line text-st-bermasalah-fg"
												: "bg-st-selesai border-st-selesai-line text-st-selesai-fg"
										}`}
									>
										<AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
										<div>
											<p className="font-bold text-[11px]">
												Catatan Admin CRM:
											</p>
											<p className="text-[11px] mt-0.5">{act.reviewNotes}</p>
										</div>
									</div>
								)}

								{/* Upload Laporan Kegiatan PDF */}
								<div className="pt-2 border-t border-slate-100">
									<div className="flex items-center justify-between mb-1.5">
										<Label className="text-[10px] uppercase font-bold text-slate-500 block">
											Laporan / Bukti Berkas PDF
										</Label>
									</div>
									<DocumentUpload
										studentId={studentId}
										panel="crm"
										documentKey={`tri_dharma_${act.id}_report`}
										layout="stacked"
										canEdit={!isApproved && !isCrmAcc}
										canDelete={!isApproved && !isCrmAcc}
										onUploadSuccess={fetchData}
										onDeleteSuccess={fetchData}
										viewUrlBase="/mahasiswa/dokumen"
									/>
								</div>

								{/* Tombol Aksi Mahasiswa */}
								{!isApproved && !isCrmAcc && (
									<div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => {
												setEditingTriDharmaId(act.id);
												setTriDharmaCategory(act.category || "pkm");
												setTriDharmaLocationType(
													act.locationType || "sekolah_mitra",
												);
												setTriDharmaLocationName(act.locationName || "");
												setTriDharmaTitle(act.title || "");
												setTriDharmaDate(act.date || "");
												setTriDharmaLecturer(act.lecturerName || "");
												setTriDharmaDescription(act.description || "");
												setIsEditingTriDharma(true);
											}}
											className="text-xs h-7 px-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
										>
											<Pencil className="w-3 h-3 mr-1" /> Edit
										</Button>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => handleDeleteTriDharma(act.id)}
											disabled={isDeletingTriDharmaId === act.id}
											className="text-xs h-7 px-2.5 text-st-bermasalah-solid hover:text-st-bermasalah-fg hover:bg-st-bermasalah"
										>
											<Trash2 className="w-3 h-3 mr-1" /> Hapus
										</Button>
									</div>
								)}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
