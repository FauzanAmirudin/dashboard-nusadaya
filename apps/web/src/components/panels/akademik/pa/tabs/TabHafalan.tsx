"use client";

import { Edit2, Loader2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface HafalanSession {
	id: number;
	language: string;
	languageCustom: string | null;
	vocabCount: number;
	sentenceCount: number;
	vocabList?: string[];
	sentenceList?: string[];
	notes?: string | null;
	date?: string;
	createdAt: string;
	updatedAt: string;
}

interface Props {
	studentId: number;
	canEdit: boolean;
}

interface HafalanForm {
	language: string;
	languageCustom: string;
	vocabCount: number;
	sentenceCount: number;
	vocabList: string[];
	sentenceList: string[];
	notes: string;
	date: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const LANGUAGE_LABELS: Record<string, string> = {
	inggris: "Bahasa Inggris",
	mandarin: "Bahasa Mandarin",
	jepang: "Bahasa Jepang",
	jerman: "Bahasa Jerman",
	arab: "Bahasa Arab",
	korea: "Bahasa Korea",
	lainnya: "Bahasa Lainnya",
};

function getLanguageLabel(session: {
	language: string;
	languageCustom?: string | null;
}): string {
	if (session.language === "lainnya" && session.languageCustom) {
		return session.languageCustom;
	}
	const key = (session.language || "").toLowerCase().trim();
	return LANGUAGE_LABELS[key] ?? session.language;
}

const fieldClass = "h-11 bg-white text-sm sm:h-9";
const labelClass = "text-xs font-medium text-slate-600";
const primaryClass =
	"h-11 gap-2 bg-[#0517B0] px-4 text-white hover:bg-[#0517B0]/90 sm:h-9";

// ── Initial Form State ────────────────────────────────────────────────────────

const INITIAL_FORM: HafalanForm = {
	language: "inggris",
	languageCustom: "",
	vocabCount: 0,
	sentenceCount: 0,
	vocabList: [],
	sentenceList: [],
	notes: "",
	date: new Date().toISOString().split("T")[0],
};

// ── Component ─────────────────────────────────────────────────────────────────

export function TabHafalan({ studentId, canEdit }: Props) {
	const [sessions, setSessions] = useState<HafalanSession[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	// Add form state
	const [showAddForm, setShowAddForm] = useState(false);
	const [addForm, setAddForm] = useState<HafalanForm>(INITIAL_FORM);
	const [inputAddVocab, setInputAddVocab] = useState("");
	const [inputAddSentence, setInputAddSentence] = useState("");
	const [isAdding, setIsAdding] = useState(false);

	// Edit dialog state
	const [editingSession, setEditingSession] = useState<HafalanSession | null>(
		null,
	);
	const [editForm, setEditForm] = useState<HafalanForm>(INITIAL_FORM);
	const [inputEditVocab, setInputEditVocab] = useState("");
	const [inputEditSentence, setInputEditSentence] = useState("");
	const [isSavingEdit, setIsSavingEdit] = useState(false);

	// Delete dialog state
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
	const [isDeleting, setIsDeleting] = useState(false);

	// View full detail dialog
	const [viewSessionDetail, setViewSessionDetail] =
		useState<HafalanSession | null>(null);

	const fetchData = useCallback(async () => {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			setSessions(json.data?.hafalanSessions ?? []);
		} catch {
			toast.error("Gagal memuat data hafalan");
		} finally {
			setIsLoading(false);
		}
	}, [studentId]);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	// ── Tag Helpers (Vocab & Sentence) ─────────────────────────────────────────

	const handleAddVocabTags = (text: string, isEdit: boolean) => {
		if (!text.trim()) return;
		// Split by comma or newline if user pasted comma-separated words
		const rawWords = text
			.split(/[,;\n]+/)
			.map((w) => w.trim())
			.filter(Boolean);

		if (rawWords.length === 0) return;

		if (isEdit) {
			setEditForm((prev) => {
				const merged = [...prev.vocabList, ...rawWords];
				return {
					...prev,
					vocabList: merged,
					vocabCount: merged.length,
				};
			});
			setInputEditVocab("");
		} else {
			setAddForm((prev) => {
				const merged = [...prev.vocabList, ...rawWords];
				return {
					...prev,
					vocabList: merged,
					vocabCount: merged.length,
				};
			});
			setInputAddVocab("");
		}
	};

	const handleRemoveVocabTag = (index: number, isEdit: boolean) => {
		if (isEdit) {
			setEditForm((prev) => {
				const nextList = prev.vocabList.filter((_, i) => i !== index);
				return {
					...prev,
					vocabList: nextList,
					vocabCount: nextList.length,
				};
			});
		} else {
			setAddForm((prev) => {
				const nextList = prev.vocabList.filter((_, i) => i !== index);
				return {
					...prev,
					vocabList: nextList,
					vocabCount: nextList.length,
				};
			});
		}
	};

	const handleAddSentenceTag = (text: string, isEdit: boolean) => {
		const clean = text.trim();
		if (!clean) return;

		if (isEdit) {
			setEditForm((prev) => {
				const merged = [...prev.sentenceList, clean];
				return {
					...prev,
					sentenceList: merged,
					sentenceCount: merged.length,
				};
			});
			setInputEditSentence("");
		} else {
			setAddForm((prev) => {
				const merged = [...prev.sentenceList, clean];
				return {
					...prev,
					sentenceList: merged,
					sentenceCount: merged.length,
				};
			});
			setInputAddSentence("");
		}
	};

	const handleRemoveSentenceTag = (index: number, isEdit: boolean) => {
		if (isEdit) {
			setEditForm((prev) => {
				const nextList = prev.sentenceList.filter((_, i) => i !== index);
				return {
					...prev,
					sentenceList: nextList,
					sentenceCount: nextList.length,
				};
			});
		} else {
			setAddForm((prev) => {
				const nextList = prev.sentenceList.filter((_, i) => i !== index);
				return {
					...prev,
					sentenceList: nextList,
					sentenceCount: nextList.length,
				};
			});
		}
	};

	// ── Add Session ────────────────────────────────────────────────────────────

	const handleAdd = async () => {
		if (addForm.language === "lainnya" && !addForm.languageCustom.trim()) {
			toast.error("Nama bahasa tidak boleh kosong");
			return;
		}

		// Also check if there's text currently in the input that hasn't been submitted with Enter
		const pendingVocab = inputAddVocab.trim();
		const finalVocabList = pendingVocab
			? [
					...addForm.vocabList,
					...pendingVocab
						.split(/[,;\n]+/)
						.map((w) => w.trim())
						.filter(Boolean),
				]
			: addForm.vocabList;

		const pendingSentence = inputAddSentence.trim();
		const finalSentenceList = pendingSentence
			? [...addForm.sentenceList, pendingSentence]
			: addForm.sentenceList;

		const finalVocabCount =
			addForm.vocabCount > 0 ? addForm.vocabCount : finalVocabList.length;
		const finalSentenceCount =
			addForm.sentenceCount > 0
				? addForm.sentenceCount
				: finalSentenceList.length;

		if (finalVocabCount === 0 && finalSentenceCount === 0) {
			toast.error("Silakan masukkan setoran kosakata atau kalimat");
			return;
		}

		setIsAdding(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa/hafalan`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					language: addForm.language,
					languageCustom:
						addForm.language === "lainnya"
							? addForm.languageCustom.trim()
							: null,
					vocabCount: finalVocabCount,
					sentenceCount: finalSentenceCount,
					vocabList: finalVocabList,
					sentenceList: finalSentenceList,
					notes: addForm.notes.trim() || null,
					date: addForm.date
						? new Date(addForm.date).toISOString()
						: new Date().toISOString(),
				}),
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Setoran hafalan berhasil ditambahkan");
			setShowAddForm(false);
			setAddForm(INITIAL_FORM);
			setInputAddVocab("");
			setInputAddSentence("");
			fetchData();
		} catch {
			toast.error("Gagal menambahkan hafalan");
		} finally {
			setIsAdding(false);
		}
	};

	// ── Edit Session ───────────────────────────────────────────────────────────

	const handleStartEdit = (session: HafalanSession) => {
		setEditingSession(session);
		setEditForm({
			language: session.language,
			languageCustom: session.languageCustom ?? "",
			vocabCount: session.vocabCount,
			sentenceCount: session.sentenceCount,
			vocabList: Array.isArray(session.vocabList) ? [...session.vocabList] : [],
			sentenceList: Array.isArray(session.sentenceList)
				? [...session.sentenceList]
				: [],
			notes: session.notes ?? "",
			date: new Date(session.createdAt).toISOString().split("T")[0],
		});
		setInputEditVocab("");
		setInputEditSentence("");
	};

	const handleSaveEdit = async () => {
		if (!editingSession) return;
		if (editForm.language === "lainnya" && !editForm.languageCustom.trim()) {
			toast.error("Nama bahasa tidak boleh kosong");
			return;
		}

		const pendingVocab = inputEditVocab.trim();
		const finalVocabList = pendingVocab
			? [
					...editForm.vocabList,
					...pendingVocab
						.split(/[,;\n]+/)
						.map((w) => w.trim())
						.filter(Boolean),
				]
			: editForm.vocabList;

		const pendingSentence = inputEditSentence.trim();
		const finalSentenceList = pendingSentence
			? [...editForm.sentenceList, pendingSentence]
			: editForm.sentenceList;

		const finalVocabCount =
			editForm.vocabCount > 0 ? editForm.vocabCount : finalVocabList.length;
		const finalSentenceCount =
			editForm.sentenceCount > 0
				? editForm.sentenceCount
				: finalSentenceList.length;

		setIsSavingEdit(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/hafalan/${editingSession.id}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						language: editForm.language,
						languageCustom:
							editForm.language === "lainnya"
								? editForm.languageCustom.trim()
								: null,
						vocabCount: finalVocabCount,
						sentenceCount: finalSentenceCount,
						vocabList: finalVocabList,
						sentenceList: finalSentenceList,
						notes: editForm.notes.trim() || null,
						date: editForm.date
							? new Date(editForm.date).toISOString()
							: undefined,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Setoran hafalan diperbarui");
			setEditingSession(null);
			fetchData();
		} catch {
			toast.error("Gagal memperbarui hafalan");
		} finally {
			setIsSavingEdit(false);
		}
	};

	// ── Delete Session ─────────────────────────────────────────────────────────

	const handleDelete = async () => {
		if (!pendingDeleteId) return;
		setIsDeleting(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/hafalan/${pendingDeleteId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Hafalan dihapus");
			setShowDeleteDialog(false);
			setPendingDeleteId(null);
			fetchData();
		} catch {
			toast.error("Gagal menghapus hafalan");
		} finally {
			setIsDeleting(false);
		}
	};

	// ── Totals ─────────────────────────────────────────────────────────────────

	const totalVocab = sessions.reduce((acc, s) => acc + s.vocabCount, 0);
	const totalSentence = sessions.reduce((acc, s) => acc + s.sentenceCount, 0);

	// ── Render ─────────────────────────────────────────────────────────────────

	const resetAddForm = () => {
		setShowAddForm(false);
		setAddForm(INITIAL_FORM);
		setInputAddVocab("");
		setInputAddSentence("");
	};

	return (
		<>
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
					<div className="min-w-0">
						<h3 className="text-base font-semibold text-slate-900">
							Setoran hafalan
						</h3>
						<p className="mt-0.5 text-sm text-slate-500 tabular-nums">
							{sessions.length} sesi · {totalVocab.toLocaleString("id-ID")} kata
							· {totalSentence.toLocaleString("id-ID")} kalimat
						</p>
					</div>
					{canEdit && !showAddForm && (
						<Button
							onClick={() => setShowAddForm(true)}
							className={cn(primaryClass, "w-full sm:w-auto")}
						>
							Tambah hafalan
						</Button>
					)}
				</div>

				{canEdit && showAddForm && (
					<div className="space-y-4 border-t border-slate-100 p-4 sm:p-6">
						<p className="text-sm font-medium text-slate-900">
							Setoran hafalan baru
						</p>
						<HafalanFields
							idPrefix="add"
							form={addForm}
							setForm={setAddForm}
							vocabInput={inputAddVocab}
							setVocabInput={setInputAddVocab}
							sentenceInput={inputAddSentence}
							setSentenceInput={setInputAddSentence}
							onAddVocab={() => handleAddVocabTags(inputAddVocab, false)}
							onRemoveVocab={(idx) => handleRemoveVocabTag(idx, false)}
							onAddSentence={() =>
								handleAddSentenceTag(inputAddSentence, false)
							}
							onRemoveSentence={(idx) => handleRemoveSentenceTag(idx, false)}
						/>
						<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
							<Button
								variant="outline"
								onClick={resetAddForm}
								className="h-11 px-4 sm:h-9"
							>
								Batal
							</Button>
							<Button
								onClick={handleAdd}
								disabled={isAdding}
								className={primaryClass}
							>
								{isAdding && (
									<Loader2
										className="h-4 w-4 animate-spin"
										aria-hidden="true"
									/>
								)}
								Simpan
							</Button>
						</div>
					</div>
				)}

				{isLoading ? (
					<div
						className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-12 text-sm text-slate-500"
						role="status"
					>
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Memuat setoran hafalan…
					</div>
				) : sessions.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
						Belum ada setoran hafalan.
						{canEdit && " Klik “Tambah hafalan” untuk mencatat yang pertama."}
					</p>
				) : (
					<Table>
						<TableHeader className="hidden bg-slate-50 md:table-header-group">
							<TableRow className="hover:bg-transparent">
								<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
									Sesi
								</TableHead>
								<TableHead className="hidden text-xs font-semibold text-slate-600 md:table-cell">
									Hafalan
								</TableHead>
								<TableHead className="px-4 sm:px-6">
									<span className="sr-only">Aksi</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{sessions.map((session) => {
								const vocabList = Array.isArray(session.vocabList)
									? session.vocabList
									: [];
								const sentenceList = Array.isArray(session.sentenceList)
									? session.sentenceList
									: [];
								const rawDate = session.date || session.createdAt;
								const formattedDate = new Date(rawDate).toLocaleDateString(
									"id-ID",
									{ day: "numeric", month: "short", year: "numeric" },
								);
								const summary = `${session.vocabCount.toLocaleString("id-ID")} kata · ${session.sentenceCount.toLocaleString("id-ID")} kalimat`;
								const preview = vocabList.slice(0, 3).join(", ");

								return (
									<TableRow key={session.id}>
										<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
											<p className="truncate text-sm font-semibold text-slate-900">
												{getLanguageLabel(session)}
											</p>
											<p className="mt-0.5 truncate text-xs text-slate-500">
												{formattedDate}
												<span className="md:hidden"> · {summary}</span>
											</p>
										</TableCell>
										<TableCell className="hidden py-3 whitespace-normal md:table-cell">
											<p className="text-sm text-slate-900 tabular-nums">
												{summary}
											</p>
											{preview && (
												<p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
													{preview}
													{vocabList.length > 3 && ", …"}
												</p>
											)}
										</TableCell>
										<TableCell className="w-px px-4 sm:px-6">
											<div className="flex items-center justify-end gap-1">
												<Button
													variant="outline"
													onClick={() => setViewSessionDetail(session)}
													className="h-11 px-4 sm:h-8"
												>
													Lihat
												</Button>
												{canEdit && (
													<>
														<Button
															variant="ghost"
															size="icon"
															onClick={() => handleStartEdit(session)}
															aria-label={`Ubah setoran ${formattedDate}`}
															title="Ubah"
															className="h-11 w-11 text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
														>
															<Edit2 className="h-4 w-4" aria-hidden="true" />
														</Button>
														<Button
															variant="ghost"
															size="icon"
															onClick={() => {
																setPendingDeleteId(session.id);
																setShowDeleteDialog(true);
															}}
															aria-label={`Hapus setoran ${formattedDate}`}
															title="Hapus"
															className="h-11 w-11 text-slate-400 hover:text-rose-600 sm:h-8 sm:w-8"
														>
															<Trash2 className="h-4 w-4" aria-hidden="true" />
														</Button>
													</>
												)}
											</div>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				)}
			</section>

			{/* Dialog ubah */}
			{editingSession && (
				<Dialog
					open={!!editingSession}
					onOpenChange={(o) => !o && setEditingSession(null)}
				>
					<DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle className="text-base font-semibold text-slate-900">
								Ubah setoran hafalan
							</DialogTitle>
						</DialogHeader>

						<HafalanFields
							idPrefix="edit"
							form={editForm}
							setForm={setEditForm}
							vocabInput={inputEditVocab}
							setVocabInput={setInputEditVocab}
							sentenceInput={inputEditSentence}
							setSentenceInput={setInputEditSentence}
							onAddVocab={() => handleAddVocabTags(inputEditVocab, true)}
							onRemoveVocab={(idx) => handleRemoveVocabTag(idx, true)}
							onAddSentence={() =>
								handleAddSentenceTag(inputEditSentence, true)
							}
							onRemoveSentence={(idx) => handleRemoveSentenceTag(idx, true)}
						/>

						<div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
							<Button
								variant="outline"
								onClick={() => setEditingSession(null)}
								disabled={isSavingEdit}
								className="h-11 px-4 sm:h-9"
							>
								Batal
							</Button>
							<Button
								onClick={handleSaveEdit}
								disabled={isSavingEdit}
								className={primaryClass}
							>
								{isSavingEdit && (
									<Loader2
										className="h-4 w-4 animate-spin"
										aria-hidden="true"
									/>
								)}
								Simpan perubahan
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}

			{/* Dialog rincian */}
			{viewSessionDetail && (
				<Dialog
					open={!!viewSessionDetail}
					onOpenChange={(o) => !o && setViewSessionDetail(null)}
				>
					<DialogContent className="max-h-[85vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-xl">
						<DialogHeader>
							<DialogTitle className="text-base font-semibold text-slate-900">
								{getLanguageLabel(viewSessionDetail)}
							</DialogTitle>
							<DialogDescription className="text-sm text-slate-500">
								{new Date(
									viewSessionDetail.date || viewSessionDetail.createdAt,
								).toLocaleDateString("id-ID", {
									weekday: "long",
									day: "numeric",
									month: "long",
									year: "numeric",
								})}
							</DialogDescription>
						</DialogHeader>

						<div className="space-y-5">
							<div className="space-y-2">
								<p className="text-sm font-medium text-slate-900">
									Kosakata ({viewSessionDetail.vocabCount})
								</p>
								{Array.isArray(viewSessionDetail.vocabList) &&
								viewSessionDetail.vocabList.length > 0 ? (
									<ul className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
										{viewSessionDetail.vocabList.map((w, i) => (
											<li
												key={i}
												className="rounded-md bg-slate-100 px-2.5 py-1 text-sm text-slate-800"
											>
												{w}
											</li>
										))}
									</ul>
								) : (
									<p className="text-sm text-slate-500">
										Tidak ada rincian kata tersimpan.
									</p>
								)}
							</div>

							<div className="space-y-2">
								<p className="text-sm font-medium text-slate-900">
									Kalimat ({viewSessionDetail.sentenceCount})
								</p>
								{Array.isArray(viewSessionDetail.sentenceList) &&
								viewSessionDetail.sentenceList.length > 0 ? (
									<ol className="max-h-60 list-decimal space-y-1.5 overflow-y-auto pl-5 text-sm text-slate-800">
										{viewSessionDetail.sentenceList.map((s, i) => (
											<li key={i}>{s}</li>
										))}
									</ol>
								) : (
									<p className="text-sm text-slate-500">
										Tidak ada rincian kalimat tersimpan.
									</p>
								)}
							</div>

							{viewSessionDetail.notes && (
								<div className="space-y-1">
									<p className="text-sm font-medium text-slate-900">Catatan</p>
									<p className="text-sm text-slate-700">
										{viewSessionDetail.notes}
									</p>
								</div>
							)}
						</div>

						<div className="flex justify-end pt-2">
							<Button
								variant="outline"
								onClick={() => setViewSessionDetail(null)}
								className="h-11 w-full px-4 sm:h-9 sm:w-auto"
							>
								Tutup
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}

			{/* Dialog hapus */}
			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus setoran hafalan?</AlertDialogTitle>
						<AlertDialogDescription>
							Data setoran hafalan beserta seluruh catatan kata dan kalimat ini
							akan dihapus permanen.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isDeleting}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={isDeleting}
							className="bg-rose-600 text-white hover:bg-rose-700"
						>
							{isDeleting && (
								<Loader2
									className="mr-1.5 h-4 w-4 animate-spin"
									aria-hidden="true"
								/>
							)}
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

// ── Form fields (dipakai form tambah & dialog ubah) ──────────────────────────

const LANGUAGE_OPTIONS = [
	["inggris", "Bahasa Inggris"],
	["mandarin", "Bahasa Mandarin"],
	["jepang", "Bahasa Jepang"],
	["jerman", "Bahasa Jerman"],
	["arab", "Bahasa Arab"],
	["korea", "Bahasa Korea"],
	["lainnya", "Bahasa Lainnya..."],
] as const;

function HafalanFields({
	idPrefix,
	form,
	setForm,
	vocabInput,
	setVocabInput,
	sentenceInput,
	setSentenceInput,
	onAddVocab,
	onRemoveVocab,
	onAddSentence,
	onRemoveSentence,
}: {
	idPrefix: string;
	form: HafalanForm;
	setForm: React.Dispatch<React.SetStateAction<HafalanForm>>;
	vocabInput: string;
	setVocabInput: (v: string) => void;
	sentenceInput: string;
	setSentenceInput: (v: string) => void;
	onAddVocab: () => void;
	onRemoveVocab: (idx: number) => void;
	onAddSentence: () => void;
	onRemoveSentence: (idx: number) => void;
}) {
	const id = (name: string) => `hafalan-${idPrefix}-${name}`;

	return (
		<div className="space-y-5">
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="space-y-1.5">
					<Label htmlFor={id("date")} className={labelClass}>
						Tanggal setoran *
					</Label>
					<Input
						id={id("date")}
						type="date"
						value={form.date || new Date().toISOString().split("T")[0]}
						onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
						className={fieldClass}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor={id("language")} className={labelClass}>
						Bahasa
					</Label>
					<Select
						value={form.language}
						onValueChange={(v) =>
							setForm((p) => ({
								...p,
								language: v ?? "inggris",
								languageCustom: "",
							}))
						}
					>
						<SelectTrigger
							id={id("language")}
							className={cn(fieldClass, "w-full")}
						>
							<SelectValue placeholder="Pilih Bahasa">
								{LANGUAGE_LABELS[form.language] || form.language}
							</SelectValue>
						</SelectTrigger>
						<SelectContent className="w-auto min-w-(--anchor-width)">
							{LANGUAGE_OPTIONS.map(([value, label]) => (
								<SelectItem key={value} value={value}>
									{label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				{form.language === "lainnya" && (
					<div className="space-y-1.5 sm:col-span-2">
						<Label htmlFor={id("custom")} className={labelClass}>
							Nama bahasa lainnya *
						</Label>
						<Input
							id={id("custom")}
							placeholder="Contoh: Prancis, Spanyol"
							value={form.languageCustom}
							onChange={(e) =>
								setForm((p) => ({ ...p, languageCustom: e.target.value }))
							}
							className={fieldClass}
						/>
					</div>
				)}
			</div>

			{/* Kosakata */}
			<div className="space-y-2">
				<div className="flex items-baseline justify-between gap-2">
					<Label htmlFor={id("vocab")} className={labelClass}>
						Kosakata yang dihafal
					</Label>
					<span className="text-xs text-slate-500 tabular-nums">
						{form.vocabList.length} kata
					</span>
				</div>
				<div className="flex gap-2">
					<Input
						id={id("vocab")}
						placeholder="Ketik kata, tekan Enter atau koma"
						value={vocabInput}
						onChange={(e) => setVocabInput(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" || e.key === ",") {
								e.preventDefault();
								onAddVocab();
							}
						}}
						className={cn(fieldClass, "min-w-0 flex-1")}
					/>
					<Button
						type="button"
						variant="outline"
						onClick={onAddVocab}
						disabled={!vocabInput.trim()}
						className="h-11 shrink-0 px-4 sm:h-9"
					>
						Tambah
					</Button>
				</div>
				{form.vocabList.length > 0 && (
					<ul className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-1">
						{form.vocabList.map((word, idx) => (
							<li
								key={idx}
								className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 py-0.5 pr-0.5 pl-2.5 text-sm text-slate-800"
							>
								{word}
								<button
									type="button"
									onClick={() => onRemoveVocab(idx)}
									aria-label={`Hapus kata ${word}`}
									className="flex h-11 w-11 items-center sm:h-8 sm:w-8 justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
								>
									<X className="h-3.5 w-3.5" aria-hidden="true" />
								</button>
							</li>
						))}
					</ul>
				)}
			</div>

			{/* Kalimat */}
			<div className="space-y-2">
				<div className="flex items-baseline justify-between gap-2">
					<Label htmlFor={id("sentence")} className={labelClass}>
						Kalimat yang dihafal
					</Label>
					<span className="text-xs text-slate-500 tabular-nums">
						{form.sentenceList.length} kalimat
					</span>
				</div>
				<div className="flex gap-2">
					<Input
						id={id("sentence")}
						placeholder="Ketik kalimat lengkap, tekan Enter"
						value={sentenceInput}
						onChange={(e) => setSentenceInput(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								onAddSentence();
							}
						}}
						className={cn(fieldClass, "min-w-0 flex-1")}
					/>
					<Button
						type="button"
						variant="outline"
						onClick={onAddSentence}
						disabled={!sentenceInput.trim()}
						className="h-11 shrink-0 px-4 sm:h-9"
					>
						Tambah
					</Button>
				</div>
				{form.sentenceList.length > 0 && (
					<ol className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
						{form.sentenceList.map((sentence, idx) => (
							<li
								key={idx}
								className="flex items-start justify-between gap-2 py-1 pr-1 pl-3 text-sm text-slate-800"
							>
								<span className="py-1.5">
									<span className="mr-1.5 text-slate-500 tabular-nums">
										{idx + 1}.
									</span>
									{sentence}
								</span>
								<button
									type="button"
									onClick={() => onRemoveSentence(idx)}
									aria-label={`Hapus kalimat ${idx + 1}`}
									className="flex h-11 w-11 shrink-0 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
								>
									<X className="h-3.5 w-3.5" aria-hidden="true" />
								</button>
							</li>
						))}
					</ol>
				)}
			</div>

			<div className="space-y-1.5">
				<Label htmlFor={id("notes")} className={labelClass}>
					Catatan evaluasi (opsional)
				</Label>
				<Input
					id={id("notes")}
					placeholder="Kelancaran pengucapan atau intonasi"
					value={form.notes}
					onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
					className={fieldClass}
				/>
			</div>
		</div>
	);
}
