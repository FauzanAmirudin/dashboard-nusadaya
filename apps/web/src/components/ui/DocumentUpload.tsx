"use client";

import { Loader2, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { usePathname } from "next/navigation";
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
import { DocumentReject } from "@/components/ui/DocumentReject";
import { API_URL, authFetch } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openDocumentReview } from "@/utils/document-review";
import { formatDeviceDateTime } from "@/utils/format";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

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
	/** Tanpa kotak bergaris di sekitar tiap berkas (untuk dipakai di dalam kartu). */
	flat?: boolean;
	/** Tidak dipakai lagi: semua kartu berkas memakai satu tampilan. */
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
	className,
	refreshKey,
	flat = false,
}: DocumentUploadProps) {
	const { token } = useAuthStore();
	// Pas foto diunggah sebagai gambar (JPG/PNG), berkas lain PDF.
	const isFoto =
		documentKey === "pas_foto" || documentKey.startsWith("pas_foto_");
	// KTP dan KK di PMB boleh PDF atau foto (JPG/PNG)
	const allowImage = panel === "pmb" && ["ktp", "kk"].includes(documentKey);
	// Di portal mahasiswa, pratinjau memakai halaman portal sendiri (bukan halaman dashboard staf).
	const inPortalMahasiswa = usePathname()?.startsWith("/mahasiswa") ?? false;
	const previewDoc = (doc: {
		id?: number | string;
		fileUrl: string;
		fileName?: string | null;
	}) =>
		inPortalMahasiswa
			? openMahasiswaPreview(doc.fileUrl, doc.fileName)
			: openDocumentReview(
					studentId,
					doc.fileUrl,
					doc.fileName,
					doc.id || "review",
				);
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
		// Kosongkan nilai input agar file yang sama bisa dipilih ulang
		e.target.value = "";
		if (!file) return;

		// Safari (Mac/iOS) kadang mengirim MIME kosong; terima juga berdasar ekstensi (AKD-023)
		const name = file.name.toLowerCase();
		const valid = isFoto
			? /\.(jpe?g|png)$/.test(name) &&
				(!file.type || ["image/jpeg", "image/png"].includes(file.type))
			: file.type === "application/pdf" ||
				name.endsWith(".pdf") ||
				(allowImage &&
					/\.(jpe?g|png)$/.test(name) &&
					(!file.type || ["image/jpeg", "image/png"].includes(file.type)));
		if (!valid) {
			toast.error(
				isFoto
					? "Pas foto harus berformat JPG, JPEG, atau PNG. Format lain ditolak."
					: allowImage
						? "Hanya file PDF, JPG, atau PNG yang diperbolehkan."
						: "Hanya file PDF yang diperbolehkan. Format lain ditolak.",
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
		return <Loader2 className="w-4 h-4 animate-spin text-slate-500" />;
	}

	return (
		<div className={`w-full ${className ?? "mt-2"} space-y-3`}>
			{documents.map((doc, index) => (
				<div
					key={doc.id}
					className={`flex w-full flex-col gap-3 ${flat ? "" : "rounded-xl border border-slate-200 bg-white p-4"}`}
				>
					<div className="min-w-0">
						<p
							className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]"
							title={doc.fileName}
						>
							{doc.fileName}
						</p>
						<p className="mt-0.5 text-xs text-slate-500">
							Diunggah{" "}
							{doc.uploadedAt ? formatDeviceDateTime(doc.uploadedAt) : "-"}
							{index === 0 && " · Terbaru"}
						</p>
					</div>

					<DocumentReject
						doc={doc}
						panel={panel}
						studentId={studentId}
						onRejected={() => {
							fetchDocuments();
							onUpdate?.();
						}}
						actions={
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="h-11 cursor-pointer px-4 text-xs font-semibold sm:h-8"
								title="Lihat dokumen"
								onClick={() => previewDoc(doc)}
							>
								Lihat
							</Button>
						}
						trailing={
							<>
								{canEdit && canDelete && (
									<AlertDialog>
										<AlertDialogTrigger
											render={
												<Button
													variant="ghost"
													size="sm"
													className="h-11 w-11 p-0 text-slate-500 hover:text-st-bermasalah-solid hover:bg-st-bermasalah cursor-pointer sm:h-8 sm:w-8"
													title="Hapus Dokumen"
													aria-label="Hapus dokumen"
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
													className="bg-st-bermasalah-solid hover:bg-st-bermasalah-solid/90 text-white h-8 text-xs font-bold"
												>
													Ya, Hapus
												</AlertDialogAction>
											</div>
										</AlertDialogContent>
									</AlertDialog>
								)}
							</>
						}
					/>
				</div>
			))}

			{documents.length === 0 && !canEdit && (
				<div className="flex items-center justify-center p-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 text-slate-500 text-xs font-medium">
					Belum ada dokumen yang diunggah
				</div>
			)}

			{canEdit && (
				<div className="relative">
					{!hideLabel && (
						<label
							htmlFor={`file-upload-${documentKey}`}
							className="flex items-center justify-center gap-2 w-full h-10 rounded border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-500 cursor-pointer transition-colors"
							title={
								isFoto
									? "Unggah foto JPG/PNG (Maks 5MB)"
									: "Upload PDF (Maks 5MB)"
							}
						>
							{isUploading ? (
								<>
									<Loader2 className="w-4 h-4 animate-spin" />
									<span className="text-xs font-medium">Mengunggah...</span>
								</>
							) : (
								<>
									<UploadCloud className="w-4 h-4" />
									<span className="text-xs font-medium">
										{documents.length > 0
											? "Unggah File Tambahan (Versi Baru)"
											: isFoto
												? "Unggah Foto (JPG/PNG)"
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
						accept={
							isFoto
								? ".jpg,.jpeg,.png,image/jpeg,image/png"
								: allowImage
									? ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
									: ".pdf,application/pdf"
						}
						className="sr-only"
						onChange={handleUpload}
						disabled={isUploading || !canEdit}
					/>
				</div>
			)}
		</div>
	);
}
