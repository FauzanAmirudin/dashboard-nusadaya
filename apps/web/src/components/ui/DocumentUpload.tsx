"use client";

import {
	Eye,
	FileText,
	Loader2,
	Paperclip,
	Trash2,
	UploadCloud,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { API_URL, authFetch } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openDocumentReview } from "@/utils/document-review";
import { formatDeviceDateTime } from "@/utils/format";

interface DocumentUploadProps {
	studentId: number;
	panel:
		| "pmb"
		| "crm"
		| "finance"
		| "akademik"
		| "pa"
		| "magang"
		| "dosen"
		| "post-internship";
	documentKey: string;
	courseId?: number;
	canEdit: boolean;
	canDelete?: boolean;
	onUploadSuccess?: () => void;
	onDeleteSuccess?: () => void;
	onUpdate?: () => void;
	onDocumentsLoaded?: (documents: any[]) => void;
	hideLabel?: boolean;
	viewUrlBase?: string;
	layout?: "horizontal" | "stacked";
	className?: string;
	/** Ubah nilainya untuk memuat ulang daftar berkas (mis. diunggah pengguna lain) */
	refreshKey?: string;
}

export function DocumentUpload({
	studentId,
	panel,
	documentKey,
	courseId,
	canEdit,
	canDelete = true,
	onUploadSuccess,
	onDeleteSuccess,
	onUpdate,
	onDocumentsLoaded,
	hideLabel = false,
	viewUrlBase,
	layout = "horizontal",
	className,
	refreshKey,
}: DocumentUploadProps) {
	// Pas foto, KTP, dan KK di PMB boleh berupa gambar; selain itu PDF
	const allowImage =
		panel === "pmb" && ["pas_foto", "ktp", "kk"].includes(documentKey);
	const acceptedTypes = allowImage
		? ["application/pdf", "image/jpeg", "image/png"]
		: ["application/pdf"];
	const { token } = useAuthStore();
	const [isUploading, setIsUploading] = useState(false);
	const [isLoading, setIsLoading] = useState(true);
	const [documents, setDocuments] = useState<any[]>([]);

	const fetchDocuments = async () => {
		try {
			const baseUrl =
				panel === "dosen"
					? `${API_URL}/students/${studentId}/course-grades/${courseId}/documents`
					: `${API_URL}/students/${studentId}/${panel}/documents`;
			const fetchUrl = `${baseUrl}?_t=${Date.now()}`;

			const res = await authFetch(fetchUrl);
			if (res.ok) {
				const data = await res.json();
				if (data.success && data.data) {
					let docs: any[] = [];
					if (Array.isArray(data.data)) {
						docs = data.data.filter((d: any) => {
							if (d.documentKey === documentKey) return true;
							if (
								documentKey === "ods_1_report" &&
								(d.documentKey === "ods_report" || d.documentKey === "ods_1")
							)
								return true;
							if (documentKey === "ods_2_report" && d.documentKey === "ods_2")
								return true;
							if (documentKey === "ods_3_report" && d.documentKey === "ods_3")
								return true;
							if (documentKey === "ods_4_report" && d.documentKey === "ods_4")
								return true;
							if (documentKey === "ods_5_report" && d.documentKey === "ods_5")
								return true;
							if (
								documentKey === "pramagang_report" &&
								(d.documentKey === "pramagang" ||
									d.documentKey === "pramagang_documentation")
							)
								return true;
							return false;
						});
					} else {
						docs = data.data[documentKey] || [];
					}
					// Urutkan dari yang terbaru (uploadedAt descending)
					docs.sort(
						(a, b) =>
							new Date(b.uploadedAt).getTime() -
							new Date(a.uploadedAt).getTime(),
					);
					setDocuments(docs);
					if (onDocumentsLoaded) onDocumentsLoaded(docs);
				}
			}
		} catch (error) {
			console.error("Failed to fetch documents", error);
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchDocuments();
	}, [studentId, panel, documentKey, refreshKey]);

	const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		if (!canEdit) return;
		const file = e.target.files?.[0];
		if (!file) return;

		if (!acceptedTypes.includes(file.type)) {
			toast.error(
				allowImage
					? "Hanya file PDF, JPG, atau PNG yang diperbolehkan"
					: "Hanya file PDF yang diperbolehkan",
			);
			return;
		}

		if (file.size > 5 * 1024 * 1024) {
			toast.error("Ukuran file maksimal 5MB");
			return;
		}

		setIsUploading(true);
		try {
			const formData = new FormData();
			formData.append("file", file);
			if (panel !== "dosen") {
				formData.append("documentKey", documentKey);
			}

			const uploadUrl =
				panel === "dosen"
					? `${API_URL}/students/${studentId}/course-grades/${courseId}/upload/${documentKey}`
					: `${API_URL}/students/${studentId}/${panel}/documents`;

			const res = await fetch(uploadUrl, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
				},
				body: formData,
			});

			const data = await res.json();
			if (data.success) {
				toast.success("Dokumen berhasil diunggah");
				await fetchDocuments();
				if (onUploadSuccess) onUploadSuccess();
				if (onUpdate) onUpdate();
			} else {
				toast.error(data.message || "Gagal mengunggah dokumen");
			}
		} catch (error) {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setIsUploading(false);
			// Reset input
			e.target.value = "";
		}
	};

	const handleDelete = async (docId: number) => {
		if (!canEdit) return;

		try {
			const deleteUrl =
				panel === "dosen"
					? `${API_URL}/students/${studentId}/course-grades/${courseId}/documents/${docId}`
					: `${API_URL}/students/${studentId}/${panel}/documents/${docId}`;

			const res = await fetch(deleteUrl, {
				method: "DELETE",
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			const data = await res.json();
			if (data.success) {
				toast.success("Dokumen dihapus");
				const updatedDocs = documents.filter((d) => d.id !== docId);
				setDocuments(updatedDocs);
				if (onDocumentsLoaded) onDocumentsLoaded(updatedDocs);
				if (onDeleteSuccess) onDeleteSuccess();
				if (onUpdate) onUpdate();
			} else {
				toast.error(data.message || "Gagal menghapus");
			}
		} catch (error) {
			toast.error("Terjadi kesalahan jaringan");
		}
	};

	if (isLoading) {
		return <Loader2 className="w-4 h-4 animate-spin text-slate-400" />;
	}

	return (
		<div
			className={`w-full ${className !== undefined ? className : "mt-2"} space-y-2`}
		>
			{documents.map((doc, index) =>
				layout === "stacked" ? (
					<div
						key={doc.id}
						className="flex flex-col bg-white p-3.5 rounded-xl border border-slate-200 w-full space-y-2.5 transition-all shadow-2xs hover:border-slate-300"
					>
						{/* Baris 1: Ikon + Nama File lengkap tanpa terpotong */}
						<div className="flex items-start gap-2.5 w-full">
							<div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center border border-blue-100 shrink-0 mt-0.5 shadow-2xs">
								<FileText className="w-4 h-4 text-[#0517B0]" />
							</div>
							<div className="min-w-0 flex-1">
								<p
									className="text-xs font-bold text-slate-800 break-words leading-snug line-clamp-2"
									title={doc.fileName}
								>
									{doc.fileName}
								</p>
								<span className="text-[10px] text-slate-400 mt-1 block font-medium">
									Diunggah{" "}
									{doc.uploadedAt ? formatDeviceDateTime(doc.uploadedAt) : "-"}
									{index === 0 && (
										<span className="ml-1.5 text-emerald-600 font-bold">
											(Terbaru)
										</span>
									)}
								</span>
							</div>
						</div>

						{/* Baris 2: Tombol Review & Hapus di bawah nama file */}
						<div className="flex items-center gap-2 pt-2 border-t border-slate-100 w-full">
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="flex-1 h-7.5 text-xs font-semibold text-[#0517B0] border-[#0517B0]/25 bg-blue-50/40 hover:bg-blue-100/60 gap-1.5 cursor-pointer shadow-2xs"
								title="Review Dokumen"
								onClick={() =>
									openDocumentReview(
										studentId,
										doc.fileUrl,
										doc.fileName,
										doc.id || "review",
									)
								}
							>
								<Eye className="w-3.5 h-3.5" />
								<span>Review Berkas</span>
							</Button>

							{canEdit && canDelete && (
								<AlertDialog>
									<AlertDialogTrigger
										render={
											<Button
												variant="ghost"
												size="sm"
												className="h-7.5 px-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer"
												title="Hapus Dokumen"
											>
												<Trash2 className="w-3.5 h-3.5" />
											</Button>
										}
									/>
									<AlertDialogContent className="bg-white border-slate-200 text-slate-800 rounded-2xl">
										<AlertDialogTitle>Hapus Dokumen</AlertDialogTitle>
										<AlertDialogDescription className="text-slate-500 text-xs">
											Apakah Anda yakin ingin menghapus berkas{" "}
											<b>{doc.fileName}</b>? Tindakan ini tidak dapat
											dibatalkan.
										</AlertDialogDescription>
										<div className="flex justify-end gap-3 mt-4">
											<AlertDialogCancel className="bg-transparent border-slate-200 hover:bg-slate-50 text-slate-600 h-8 text-xs">
												Batal
											</AlertDialogCancel>
											<AlertDialogAction
												onClick={() => handleDelete(doc.id)}
												className="bg-rose-600 hover:bg-rose-700 text-white h-8 text-xs font-bold"
											>
												Ya, Hapus
											</AlertDialogAction>
										</div>
									</AlertDialogContent>
								</AlertDialog>
							)}
						</div>
					</div>
				) : (
					<div
						key={doc.id}
						className="flex items-center justify-between bg-slate-50/80 px-3 py-1.5 rounded-lg border border-slate-200 w-full"
					>
						<div className="flex items-center gap-2 overflow-hidden min-w-0">
							<div className="w-7 h-7 rounded-md bg-white flex items-center justify-center border border-slate-200 shrink-0">
								<FileText className="w-3.5 h-3.5 text-[#0517B0]" />
							</div>
							<div className="min-w-0 flex flex-col items-start">
								<p
									className="text-xs font-semibold text-slate-800 truncate max-w-[120px] sm:max-w-[160px]"
									title={doc.fileName}
								>
									{doc.fileName}
								</p>
								<span className="text-[10px] text-slate-400">
									{doc.uploadedAt ? formatDeviceDateTime(doc.uploadedAt) : "-"}
									{index === 0 && (
										<span className="ml-1.5 text-emerald-600 font-semibold">
											(Terbaru)
										</span>
									)}
								</span>
							</div>
						</div>
						<div className="flex items-center gap-1 ml-2 shrink-0">
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="h-7 px-2 text-xs font-medium text-[#0517B0] border-[#0517B0]/20 hover:bg-[#0517B0]/10 gap-1 cursor-pointer"
								title="Review Dokumen"
								onClick={() =>
									openDocumentReview(
										studentId,
										doc.fileUrl,
										doc.fileName,
										doc.id || "review",
									)
								}
							>
								<Eye className="w-3 h-3" />
								<span className="hidden sm:inline">Review</span>
							</Button>
							{canEdit && canDelete && (
								<AlertDialog>
									<AlertDialogTrigger
										render={
											<Button
												variant="ghost"
												size="sm"
												className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
												title="Hapus Dokumen"
											>
												<Trash2 className="w-3.5 h-3.5" />
											</Button>
										}
									/>
									<AlertDialogContent className="bg-white border-slate-200 text-slate-800">
										<AlertDialogTitle>Hapus Dokumen</AlertDialogTitle>
										<AlertDialogDescription className="text-slate-500">
											Apakah Anda yakin ingin menghapus dokumen ini? Tindakan
											ini tidak dapat dibatalkan dan file akan dihapus dari
											server.
										</AlertDialogDescription>
										<div className="flex justify-end gap-3 mt-4">
											<AlertDialogCancel className="bg-transparent border-slate-200 hover:bg-slate-50 text-slate-600">
												Batal
											</AlertDialogCancel>
											<AlertDialogAction
												onClick={() => handleDelete(doc.id)}
												className="bg-rose-600 hover:bg-rose-700 text-white"
											>
												Ya, Hapus
											</AlertDialogAction>
										</div>
									</AlertDialogContent>
								</AlertDialog>
							)}
						</div>
					</div>
				),
			)}

			{documents.length === 0 && !canEdit && (
				<div className="flex items-center justify-center h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-400 text-xs font-medium">
					Belum ada dokumen yang diunggah
				</div>
			)}

			{canEdit && (
				<div className="relative">
					{!hideLabel && (
						<label
							htmlFor={`file-upload-${documentKey}`}
							className={`flex items-center justify-center gap-2 w-full rounded-lg cursor-pointer transition-all ${
								documents.length > 0
									? "h-8 border border-dashed border-slate-200 hover:border-slate-300 bg-slate-50/60 hover:bg-slate-100 text-slate-500 text-xs font-medium"
									: "h-9 border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 shadow-2xs text-xs font-medium"
							}`}
							title={
								allowImage
									? "Upload PDF / JPG / PNG (Maks 5MB)"
									: "Upload PDF (Maks 5MB)"
							}
						>
							{isUploading ? (
								<>
									<Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
									<span>Mengunggah...</span>
								</>
							) : (
								<>
									<UploadCloud className="w-3.5 h-3.5 text-slate-500" />
									<span>
										{documents.length > 0
											? "Unggah Versi Baru"
											: allowImage
												? "Unggah PDF / Foto"
												: "Unggah Berkas PDF"}
									</span>
								</>
							)}
						</label>
					)}
					{hideLabel && (
						<label
							htmlFor={`file-upload-${documentKey}`}
							className={`cursor-pointer absolute inset-0 z-10 w-full h-full opacity-0 ${
								!canEdit || isUploading ? "cursor-not-allowed" : ""
							}`}
						></label>
					)}
					<input
						id={`file-upload-${documentKey}`}
						type="file"
						accept={acceptedTypes.join(",")}
						className="hidden"
						onChange={handleUpload}
						disabled={isUploading || !canEdit}
					/>
				</div>
			)}
		</div>
	);
}
