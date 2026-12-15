"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AssessmentRecord {
	id: number;
	studentId: number;
	score: number | null;
	notes: string | null;
	resultFileUrl: string | null;
	resultFileName: string | null;
	resultFileSize: number | null;
	status: "belum_dimulai" | "nilai_diisi" | "pdf_diunggah" | "selesai";
	assessedBy: number | null;
	assessedAt: string | null;
	assessedByUser: { fullName: string; username: string } | null;
	updatedAt: string;
}

interface AssessmentNote {
	id: number;
	assessmentId: number;
	content: string;
	createdBy: number | null;
	createdAt: string;
	updatedAt: string;
	author: { fullName: string; username: string } | null;
}

interface AssessmentFormCardProps {
	studentId: number;
	assessment: AssessmentRecord | null;
	canEdit: boolean;
	token: string | null;
	onRefresh: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getGradeLetter(score: number): string {
	if (score >= 90) return "A";
	if (score >= 80) return "B+";
	if (score >= 70) return "B";
	if (score >= 60) return "C+";
	if (score >= 50) return "C";
	return "D";
}

function formatDateTime(dateStr: string): string {
	try {
		return new Intl.DateTimeFormat("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		}).format(new Date(dateStr));
	} catch {
		return dateStr;
	}
}

function getRelativeTime(dateStr: string): string {
	try {
		const diff = Date.now() - new Date(dateStr).getTime();
		const minutes = Math.floor(diff / 60000);
		if (minutes < 1) return "Baru saja";
		if (minutes < 60) return `${minutes} menit lalu`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours} jam lalu`;
		const days = Math.floor(hours / 24);
		if (days < 7) return `${days} hari lalu`;
		return formatDateTime(dateStr);
	} catch {
		return dateStr;
	}
}

const STATUS_LABEL: Record<AssessmentRecord["status"], string> = {
	belum_dimulai: "Belum dimulai",
	nilai_diisi: "Nilai diisi",
	pdf_diunggah: "PDF diunggah",
	selesai: "Selesai",
};

const primaryButton = "h-11 bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90";
const textButton =
	"inline-flex min-h-11 items-center rounded-md text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 disabled:opacity-50 sm:min-h-0";
const sectionClass = "border-t border-slate-100 p-4 sm:p-6";
const sectionTitle = "text-sm font-semibold text-slate-900";

// ── Sub-component: Nilai ──────────────────────────────────────────────────────

function ScoreCard({
	studentId,
	assessment,
	canEdit,
	onRefresh,
}: {
	studentId: number;
	assessment: AssessmentRecord | null;
	canEdit: boolean;
	onRefresh: () => void;
}) {
	const [scoreInput, setScoreInput] = useState<string>(
		assessment?.score !== null && assessment?.score !== undefined
			? String(assessment.score)
			: "",
	);
	const [isSaving, setIsSaving] = useState(false);
	const [isEditing, setIsEditing] = useState(false);

	const hasScore =
		assessment?.score !== null && assessment?.score !== undefined;

	const handleSave = async () => {
		if (scoreInput === "") {
			toast.error("Nilai tidak boleh kosong");
			return;
		}
		const scoreNum = Math.max(0, Math.min(100, Number(scoreInput) || 0));
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ score: scoreNum }),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Nilai berhasil disimpan");
			setIsEditing(false);
			onRefresh();
		} catch {
			toast.error("Gagal menyimpan nilai");
		} finally {
			setIsSaving(false);
		}
	};

	const showForm = isEditing || (!hasScore && canEdit);

	return (
		<div className={sectionClass}>
			<div className="flex items-baseline justify-between gap-4">
				<h3 className={sectionTitle}>Nilai</h3>
				{hasScore && !isEditing && canEdit && (
					<button
						type="button"
						onClick={() => setIsEditing(true)}
						className={cn(textButton, "text-[#0517B0]")}
					>
						Ubah nilai
					</button>
				)}
			</div>

			{hasScore && !isEditing && (
				<p className="mt-2 tabular-nums">
					<span className="text-3xl font-semibold text-slate-900">
						{assessment!.score}
					</span>
					<span className="text-sm text-slate-500"> /100</span>
					<span className="ml-3 text-lg font-medium text-slate-700">
						{getGradeLetter(assessment!.score!)}
					</span>
				</p>
			)}

			{!hasScore && !showForm && (
				<p className="mt-2 text-sm text-slate-500">Belum ada nilai.</p>
			)}

			{showForm && (
				<div className="mt-3 space-y-2">
					<Label
						htmlFor={`score-${studentId}`}
						className="text-sm font-medium text-slate-700"
					>
						Nilai (0–100)
					</Label>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
						<div className="flex items-center gap-3">
							<Input
								id={`score-${studentId}`}
								type="text"
								inputMode="numeric"
								maxLength={3}
								placeholder="Contoh: 85"
								value={scoreInput}
								className="h-11 w-full text-base sm:w-36"
								onKeyDown={(e) => {
									if (
										e.key === "-" ||
										e.key === "+" ||
										e.key === "e" ||
										e.key === "E" ||
										e.key === "." ||
										e.key === ","
									) {
										e.preventDefault();
										toast.warning(
											"Hanya angka bulat 0 - 100 yang diperbolehkan",
										);
									}
								}}
								onChange={(e) => {
									const raw = e.target.value;
									const digitsOnly = raw.replace(/[^0-9]/g, "");
									if (raw !== digitsOnly && /[^0-9]/.test(raw)) {
										toast.warning("Hanya angka bulat yang diperbolehkan");
									}
									if (digitsOnly === "") {
										setScoreInput("");
										return;
									}
									const num = parseInt(digitsOnly, 10);
									if (num > 100) {
										toast.warning("Nilai assessment maksimal adalah 100");
										setScoreInput("100");
									} else {
										setScoreInput(String(num));
									}
								}}
							/>
							{scoreInput !== "" && (
								<span className="shrink-0 text-sm text-slate-500">
									Huruf:{" "}
									<span className="font-medium text-slate-900">
										{getGradeLetter(Number(scoreInput))}
									</span>
								</span>
							)}
						</div>
						<div className="grid grid-cols-2 gap-2 sm:flex">
							{isEditing && (
								<Button
									variant="outline"
									onClick={() => {
										setIsEditing(false);
										setScoreInput(String(assessment?.score ?? ""));
									}}
									className="h-11"
								>
									Batal
								</Button>
							)}
							<Button
								onClick={handleSave}
								disabled={isSaving || scoreInput === ""}
								className={cn(primaryButton, !isEditing && "col-span-2")}
							>
								{isSaving ? "Menyimpan…" : "Simpan nilai"}
							</Button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

// ── Sub-component: Dokumen hasil ──────────────────────────────────────────────

function PdfCard({
	studentId,
	assessment,
	canEdit,
	token,
	onRefresh,
}: {
	studentId: number;
	assessment: AssessmentRecord | null;
	canEdit: boolean;
	token: string | null;
	onRefresh: () => void;
}) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [isUploading, setIsUploading] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);

	const hasFile = Boolean(assessment?.resultFileUrl);

	const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;
		if (file.type !== "application/pdf") {
			toast.error("Hanya file PDF yang diperbolehkan");
			e.target.value = "";
			return;
		}
		if (file.size > 10 * 1024 * 1024) {
			toast.error("Ukuran file maksimal 10MB");
			e.target.value = "";
			return;
		}
		setIsUploading(true);
		try {
			const formData = new FormData();
			formData.append("file", file);
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/upload`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${getToken()}` },
					body: formData,
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("File berhasil diunggah");
			onRefresh();
		} catch {
			toast.error("Gagal mengunggah file");
		} finally {
			setIsUploading(false);
			e.target.value = "";
		}
	};

	const handleDelete = async () => {
		setIsDeleting(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/file`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("File berhasil dihapus");
			onRefresh();
		} catch {
			toast.error("Gagal menghapus file");
		} finally {
			setIsDeleting(false);
			setShowDeleteDialog(false);
		}
	};

	const handleReview = () => {
		const fileUrl = `/students/${studentId}/departure-assessment/file-view`;
		const fileName =
			assessment?.resultFileName || "Hasil Assessment Pra-keberangkatan.pdf";
		window.open(
			`/dashboard/students/${studentId}/documents/assessment?url=${encodeURIComponent(fileUrl)}&name=${encodeURIComponent(fileName)}&token=${token ?? ""}`,
			"_blank",
		);
	};

	return (
		<>
			<div className={sectionClass}>
				<h3 className={sectionTitle}>Dokumen hasil</h3>

				{hasFile ? (
					<>
						<p className="mt-2 min-w-0 text-sm">
							<span className="block truncate font-medium text-slate-900">
								{assessment!.resultFileName ?? "hasil_assessment.pdf"}
							</span>
							{assessment!.resultFileSize != null && (
								<span className="text-slate-500">
									{formatFileSize(assessment!.resultFileSize)}
								</span>
							)}
						</p>
						<div className="mt-2 flex flex-wrap items-center gap-x-5">
							<button
								type="button"
								onClick={handleReview}
								className={cn(textButton, "text-[#0517B0]")}
							>
								Lihat PDF
							</button>
							{canEdit && (
								<>
									<button
										type="button"
										onClick={() => fileInputRef.current?.click()}
										disabled={isUploading}
										className={cn(textButton, "text-slate-700")}
									>
										{isUploading ? "Mengunggah…" : "Ganti file"}
									</button>
									<button
										type="button"
										onClick={() => setShowDeleteDialog(true)}
										disabled={isDeleting}
										className={cn(textButton, "text-rose-700")}
									>
										Hapus
									</button>
								</>
							)}
						</div>
					</>
				) : (
					<div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-slate-500">
							Belum ada dokumen. Unggah PDF hasil asesmen, maksimal 10 MB.
						</p>
						{canEdit && (
							<Button
								variant="outline"
								onClick={() => fileInputRef.current?.click()}
								disabled={isUploading}
								className="h-11 w-full sm:w-auto"
							>
								{isUploading ? "Mengunggah…" : "Unggah PDF"}
							</Button>
						)}
					</div>
				)}

				<input
					ref={fileInputRef}
					type="file"
					accept=".pdf,application/pdf"
					className="hidden"
					onChange={handleUpload}
					disabled={isUploading}
				/>
			</div>

			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus dokumen hasil?</AlertDialogTitle>
						<AlertDialogDescription>
							File PDF hasil asesmen akan dihapus permanen dan tidak bisa
							dipulihkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isDeleting}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={isDeleting}
							className="bg-rose-600 text-white hover:bg-rose-700"
						>
							{isDeleting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
							Hapus permanen
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

// ── Sub-component: Catatan ────────────────────────────────────────────────────

function NotesSection({
	studentId,
	canEdit,
}: {
	studentId: number;
	canEdit: boolean;
}) {
	const [notes, setNotes] = useState<AssessmentNote[]>([]);
	const [isLoadingNotes, setIsLoadingNotes] = useState(true);

	// Add form state
	const [newContent, setNewContent] = useState("");
	const [isAdding, setIsAdding] = useState(false);
	const [showAddForm, setShowAddForm] = useState(false);

	// Edit state
	const [editingId, setEditingId] = useState<number | null>(null);
	const [editContent, setEditContent] = useState("");
	const [isSavingEdit, setIsSavingEdit] = useState(false);

	// Delete state
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

	const fetchNotes = useCallback(async () => {
		setIsLoadingNotes(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/notes`,
				{ headers: { Authorization: `Bearer ${getToken()}` } },
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			setNotes(json.data ?? []);
		} catch {
			toast.error("Gagal memuat catatan");
		} finally {
			setIsLoadingNotes(false);
		}
	}, [studentId]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		fetchNotes();
	}, [fetchNotes]);

	const handleAdd = async () => {
		if (!newContent.trim()) return;
		setIsAdding(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/notes`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ content: newContent.trim() }),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan berhasil ditambahkan");
			setNewContent("");
			setShowAddForm(false);
			fetchNotes();
		} catch {
			toast.error("Gagal menambahkan catatan");
		} finally {
			setIsAdding(false);
		}
	};

	const handleStartEdit = (note: AssessmentNote) => {
		setEditingId(note.id);
		setEditContent(note.content);
	};

	const handleCancelEdit = () => {
		setEditingId(null);
		setEditContent("");
	};

	const handleSaveEdit = async (noteId: number) => {
		if (!editContent.trim()) return;
		setIsSavingEdit(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/notes/${noteId}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ content: editContent.trim() }),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan berhasil diperbarui");
			setEditingId(null);
			setEditContent("");
			fetchNotes();
		} catch {
			toast.error("Gagal memperbarui catatan");
		} finally {
			setIsSavingEdit(false);
		}
	};

	const handleConfirmDelete = (noteId: number) => {
		setPendingDeleteId(noteId);
		setShowDeleteDialog(true);
	};

	const handleDelete = async () => {
		if (!pendingDeleteId) return;
		setDeletingId(pendingDeleteId);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment/notes/${pendingDeleteId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan berhasil dihapus");
			setShowDeleteDialog(false);
			setPendingDeleteId(null);
			fetchNotes();
		} catch {
			toast.error("Gagal menghapus catatan");
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<>
			<div className={sectionClass}>
				<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<h3 className={sectionTitle}>
						Catatan
						<span className="font-normal text-slate-500">
							{" "}
							(opsional){notes.length > 0 && ` · ${notes.length}`}
						</span>
					</h3>
					{canEdit && !showAddForm && (
						<Button
							variant="outline"
							onClick={() => setShowAddForm(true)}
							className="h-11 w-full sm:w-auto"
						>
							Tambah catatan
						</Button>
					)}
				</div>

				{canEdit && showAddForm && (
					<div className="mt-4 space-y-2">
						<Label
							htmlFor={`assessment-note-${studentId}`}
							className="text-sm font-medium text-slate-700"
						>
							Catatan baru
						</Label>
						<Textarea
							id={`assessment-note-${studentId}`}
							placeholder="Contoh: kondisi khusus atau saran tindak lanjut"
							value={newContent}
							onChange={(e) => setNewContent(e.target.value)}
							rows={3}
							className="resize-none text-sm"
							autoFocus
						/>
						<div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
							<Button
								variant="outline"
								onClick={() => {
									setShowAddForm(false);
									setNewContent("");
								}}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								onClick={handleAdd}
								disabled={isAdding || !newContent.trim()}
								className={primaryButton}
							>
								{isAdding ? "Menyimpan…" : "Simpan catatan"}
							</Button>
						</div>
					</div>
				)}

				{isLoadingNotes ? (
					<p className="mt-4 flex items-center gap-2 text-sm text-slate-500">
						<Loader2 className="size-4 animate-spin" />
						Memuat catatan…
					</p>
				) : notes.length === 0 ? (
					!showAddForm && (
						<p className="mt-2 text-sm text-slate-500">Belum ada catatan.</p>
					)
				) : (
					<ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
						{notes.map((note) => (
							<li key={note.id} className="py-4">
								{editingId === note.id ? (
									<div className="space-y-2">
										<Textarea
											aria-label="Ubah catatan"
											value={editContent}
											onChange={(e) => setEditContent(e.target.value)}
											rows={3}
											className="resize-none text-sm"
											autoFocus
										/>
										<div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
											<Button
												variant="outline"
												onClick={handleCancelEdit}
												className="h-11"
											>
												Batal
											</Button>
											<Button
												onClick={() => handleSaveEdit(note.id)}
												disabled={isSavingEdit || !editContent.trim()}
												className={primaryButton}
											>
												{isSavingEdit ? "Menyimpan…" : "Simpan"}
											</Button>
										</div>
									</div>
								) : (
									<>
										<p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">
											{note.content}
										</p>
										<div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
											<p className="text-sm text-slate-500">
												{note.author?.fullName ??
													note.author?.username ??
													"Pengguna"}{" "}
												·{" "}
												<time
													dateTime={note.createdAt}
													title={formatDateTime(note.createdAt)}
												>
													{getRelativeTime(note.createdAt)}
												</time>
												{note.updatedAt !== note.createdAt && " (diedit)"}
											</p>
											{canEdit && (
												<div className="flex items-center gap-4">
													<button
														type="button"
														onClick={() => handleStartEdit(note)}
														className={cn(textButton, "text-slate-700")}
													>
														Ubah
													</button>
													<button
														type="button"
														onClick={() => handleConfirmDelete(note.id)}
														disabled={deletingId === note.id}
														className={cn(textButton, "text-rose-700")}
													>
														{deletingId === note.id ? "Menghapus…" : "Hapus"}
													</button>
												</div>
											)}
										</div>
									</>
								)}
							</li>
						))}
					</ul>
				)}
			</div>

			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus catatan?</AlertDialogTitle>
						<AlertDialogDescription>
							Catatan ini akan dihapus permanen dan tidak bisa dipulihkan.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={!!deletingId}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={!!deletingId}
							className="bg-rose-600 text-white hover:bg-rose-700"
						>
							{deletingId && <Loader2 className="mr-1.5 size-4 animate-spin" />}
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

// ── Main Component ────────────────────────────────────────────────────────────

export function AssessmentFormCard({
	studentId,
	assessment,
	canEdit,
	token,
	onRefresh,
}: AssessmentFormCardProps) {
	const status = assessment?.status ?? "belum_dimulai";
	const assessor =
		assessment?.assessedByUser?.fullName ??
		assessment?.assessedByUser?.username;

	return (
		<section
			aria-labelledby={`assessment-title-${studentId}`}
			className="rounded-xl border border-slate-200 bg-white"
		>
			<header className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:p-6">
				<div className="min-w-0">
					<h2
						id={`assessment-title-${studentId}`}
						className="text-base font-semibold text-slate-900 sm:text-lg"
					>
						Asesmen pra-keberangkatan
					</h2>
					{(assessor || assessment?.assessedAt) && (
						<p className="mt-0.5 text-sm text-slate-500">
							Dinilai
							{assessor && ` oleh ${assessor}`}
							{assessment?.assessedAt &&
								` · ${formatDateTime(assessment.assessedAt)}`}
						</p>
					)}
				</div>
				<p
					className={cn(
						"shrink-0 text-sm font-medium",
						status === "selesai" ? "text-emerald-700" : "text-slate-500",
					)}
				>
					{STATUS_LABEL[status]}
				</p>
			</header>

			{/* key: form nilai ikut ter-reset saat data dimuat ulang */}
			<ScoreCard
				key={`${assessment?.score ?? "none"}`}
				studentId={studentId}
				assessment={assessment}
				canEdit={canEdit}
				onRefresh={onRefresh}
			/>
			<PdfCard
				studentId={studentId}
				assessment={assessment}
				canEdit={canEdit}
				token={token}
				onRefresh={onRefresh}
			/>
			<NotesSection studentId={studentId} canEdit={canEdit} />
		</section>
	);
}
