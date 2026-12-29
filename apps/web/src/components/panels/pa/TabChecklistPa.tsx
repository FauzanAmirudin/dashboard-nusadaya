"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
	DISCIPLINE_CATEGORIES,
	getDisciplineCategoryConfig,
	type PaData,
	type StudentNote,
} from "./types";

interface TabChecklistPaProps {
	studentId: number;
	paData: PaData | null;
	disciplineNotes: StudentNote[];
	counselingLogsCount: number;
	isPa: boolean;
	canEdit: boolean;
	isSaving: boolean;
	loadingItem: string | null;
	onChecklistChange: (field: string, value: boolean) => Promise<void>;
	onSaveNotes: (notes: string) => Promise<void>;
	onAddDisciplineNote: (data: {
		content: string;
		date: string;
		category: string;
	}) => Promise<void>;
	onDeleteDisciplineNote: (noteId: number) => Promise<void>;
	onAcc: () => Promise<void>;
	onCancelAcc: () => Promise<void>;
	/** Catatan kedisiplinan juga ada di tab Konseling; PaPanel menyembunyikannya di sini */
	showDisciplineNotes?: boolean;
}

function formatNoteDate(dateStr?: string | null): string {
	if (!dateStr) return "-";
	try {
		return new Intl.DateTimeFormat("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		}).format(new Date(dateStr));
	} catch {
		return dateStr;
	}
}

export function TabChecklistPa({
	studentId,
	paData,
	disciplineNotes,
	counselingLogsCount,
	isPa,
	canEdit,
	isSaving,
	loadingItem,
	onChecklistChange,
	onAddDisciplineNote,
	onDeleteDisciplineNote,
	showDisciplineNotes = true,
}: TabChecklistPaProps) {
	// Form state for adding new discipline note
	const [isAddingNote, setIsAddingNote] = useState(false);
	const [noteDate, setNoteDate] = useState(
		() => new Date().toISOString().split("T")[0],
	);
	const [noteCategory, setNoteCategory] = useState("umum");
	const [noteContent, setNoteContent] = useState("");

	// Bukti PDF per checklist: tampil bila diminta atau sudah ada berkas
	const [openDocs, setOpenDocs] = useState<Record<string, boolean>>({});
	const [docCounts, setDocCounts] = useState<Record<string, number>>({});

	// Delete state
	const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);

	const checklistItems = [
		{
			id: "counselingDone",
			label: "Sesi Konseling",
			desc: `${counselingLogsCount} sesi telah terlaksana`,
			checked: !!paData?.counselingDone,
			docKey: "counseling_done",
			showBadge: counselingLogsCount >= 3 && !paData?.counselingDone,
		},
		{
			id: "mentalStable",
			label: "Kondisi Mental Stabil",
			desc: "Tidak ada indikasi masalah psikologis",
			checked: !!paData?.mentalStable,
			docKey: "mental_stable",
			showBadge: false,
		},
		{
			id: "disciplineGood",
			label: "Kedisiplinan Baik",
			desc: "Berdasarkan pemantauan asrama/harian",
			checked: !!paData?.disciplineGood,
			docKey: "discipline_good",
			showBadge: false,
		},
	];

	const completedCount = checklistItems.filter((i) => i.checked).length;

	const handleCreateNote = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!noteContent.trim()) {
			toast.error("Catatan kedisiplinan tidak boleh kosong");
			return;
		}

		await onAddDisciplineNote({
			content: noteContent.trim(),
			date: noteDate,
			category: noteCategory,
		});

		setNoteContent("");
		setNoteCategory("umum");
		setIsAddingNote(false);
	};

	const handleDeleteNote = async () => {
		if (!pendingDeleteId) return;
		await onDeleteDisciplineNote(pendingDeleteId);
		setShowDeleteDialog(false);
		setPendingDeleteId(null);
	};

	const sectionTitle = "text-base font-semibold text-slate-900";
	const labelClass = "text-sm font-medium text-slate-700";

	return (
		<div className="space-y-6">
			<div className="space-y-6">
				{/* CHECKLIST PA */}
				<section className="rounded-xl border border-slate-200 bg-white">
					<div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
						<h3 className={sectionTitle}>Checklist PA</h3>
						<span className="text-sm text-slate-500 tabular-nums">
							{completedCount}/3 selesai
						</span>
					</div>
					<ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
						{checklistItems.map((item) => (
							<li key={item.id} className="space-y-3 px-4 py-4 sm:px-6">
								<div className="flex items-start gap-3">
									<Checkbox
										id={item.id}
										checked={item.checked}
										onCheckedChange={(checked) =>
											onChecklistChange(item.id, checked === true)
										}
										disabled={!canEdit || loadingItem === item.id}
										className="mt-0.5 size-5 border-slate-300"
									/>
									<label
										htmlFor={item.id}
										className="min-w-0 flex-1 cursor-pointer"
									>
										<span className="flex items-center gap-2 text-sm font-medium text-slate-900">
											{item.label}
											{loadingItem === item.id && (
												<Loader2
													aria-hidden
													className="size-3.5 animate-spin text-slate-400"
												/>
											)}
										</span>
										<span className="mt-0.5 block text-sm text-slate-500">
											{item.desc}
											{item.checked &&
												paData?.updatedAt &&
												` · diperbarui ${new Date(paData.updatedAt).toLocaleDateString("id-ID")}`}
										</span>
									</label>
								</div>
								{/* Bukti PDF opsional: tidak memengaruhi ACC, jadi dilipat */}
								{(() => {
									const visible =
										openDocs[item.docKey] || (docCounts[item.docKey] ?? 0) > 0;
									return (
										<div className="pl-8">
											{!visible && canEdit && (
												<button
													type="button"
													onClick={() =>
														setOpenDocs((p) => ({ ...p, [item.docKey]: true }))
													}
													className="-my-2 inline-flex min-h-11 items-center text-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 sm:min-h-9"
												>
													Lampirkan bukti (opsional)
												</button>
											)}
											<div className={visible ? undefined : "hidden"}>
												<DocumentUpload
													studentId={studentId}
													panel="pa"
													documentKey={item.docKey}
													canEdit={canEdit}
													onDocumentsLoaded={(docs) =>
														setDocCounts((p) => ({
															...p,
															[item.docKey]: docs.length,
														}))
													}
												/>
											</div>
										</div>
									);
								})()}
							</li>
						))}
					</ul>
				</section>

				{/* CATATAN KEDISIPLINAN */}
				{showDisciplineNotes && (
					<section className="rounded-xl border border-slate-200 bg-white">
						<div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
							<h3 className={sectionTitle}>
								Catatan kedisiplinan{" "}
								<span className="font-normal text-slate-400 tabular-nums">
									{disciplineNotes.length}
								</span>
							</h3>
							{canEdit && !isAddingNote && (
								<Button
									variant="outline"
									onClick={() => setIsAddingNote(true)}
									className="h-11 px-3 text-sm sm:h-9"
								>
									Tambah catatan
								</Button>
							)}
						</div>

						<div className="space-y-4 p-4 sm:p-6">
							{canEdit && isAddingNote && (
								<form
									onSubmit={handleCreateNote}
									className="space-y-4 pb-2 sm:rounded-lg sm:border sm:border-slate-200 sm:p-4"
								>
									<p className="text-sm font-semibold text-slate-900">
										Catatan baru
									</p>
									<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
										<div className="space-y-1.5">
											<Label htmlFor="pa-note-date" className={labelClass}>
												Tanggal
											</Label>
											<Input
												id="pa-note-date"
												type="date"
												value={noteDate}
												onChange={(e) => setNoteDate(e.target.value)}
												className="h-11 border-slate-200 bg-white text-base sm:h-10 sm:text-sm"
												required
											/>
										</div>
										<div className="space-y-1.5">
											<Label htmlFor="pa-note-category" className={labelClass}>
												Kategori
											</Label>
											<Select
												value={noteCategory}
												onValueChange={(val) => setNoteCategory(val || "umum")}
											>
												<SelectTrigger
													id="pa-note-category"
													className="h-11 w-full border-slate-200 bg-white text-base sm:h-10 sm:text-sm"
												>
													<SelectValue placeholder="Pilih kategori">
														{getDisciplineCategoryConfig(noteCategory).label}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													{Object.entries(DISCIPLINE_CATEGORIES).map(
														([key, cfg]) => (
															<SelectItem key={key} value={key}>
																{cfg.label}
															</SelectItem>
														),
													)}
												</SelectContent>
											</Select>
										</div>
									</div>

									<div className="space-y-1.5">
										<div className="flex items-baseline justify-between">
											<Label htmlFor="pa-note-content" className={labelClass}>
												Isi catatan
											</Label>
											<span className="text-xs text-slate-400 tabular-nums">
												{noteContent.length} karakter
											</span>
										</div>
										<Textarea
											id="pa-note-content"
											value={noteContent}
											onChange={(e) => setNoteContent(e.target.value)}
											placeholder="Kejadian, pelanggaran, pembinaan, atau apresiasi."
											rows={3}
											className="resize-none border-slate-200 bg-white text-base sm:text-sm"
											required
											autoFocus
										/>
									</div>

									<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
										<Button
											type="button"
											variant="ghost"
											onClick={() => {
												setIsAddingNote(false);
												setNoteContent("");
											}}
											className="h-11 sm:h-9"
										>
											Batal
										</Button>
										<Button
											type="submit"
											disabled={isSaving || !noteContent.trim()}
											className="h-11 gap-1.5 bg-[#0517B0] font-semibold text-white hover:bg-[#0517B0]/90 sm:h-9 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
										>
											{isSaving && (
												<Loader2 aria-hidden className="size-4 animate-spin" />
											)}
											Simpan catatan
										</Button>
									</div>
								</form>
							)}

							{disciplineNotes.length === 0 ? (
								<p className="py-8 text-center text-sm text-slate-500">
									Belum ada catatan. Catatan di sini juga tampil di panel
									Akademik.
								</p>
							) : (
								<>
									<ul className="md:hidden -mx-4 max-h-[460px] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 sm:-mx-6 [&>li:nth-child(even)]:bg-(--row-stripe)">
										{disciplineNotes.map((note) => (
											<li key={note.id} className="px-4 py-4 sm:px-6">
												<div className="flex items-baseline justify-between gap-3">
													<p className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
														{getDisciplineCategoryConfig(note.category).label}
													</p>
													<p className="shrink-0 text-xs text-slate-500">
														{formatNoteDate(note.date || note.createdAt)}
													</p>
												</div>
												<p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]">
													{note.content}
												</p>

												<div className="mt-2 flex items-center justify-between gap-3">
													<p className="min-w-0 text-xs text-slate-500 [overflow-wrap:anywhere]">
														{note.createdByUser?.fullName || "-"}
													</p>
													{canEdit && (
														<button
															type="button"
															onClick={() => {
																setPendingDeleteId(note.id);
																setShowDeleteDialog(true);
															}}
															aria-label="Hapus catatan kedisiplinan"
															className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
														>
															Hapus
														</button>
													)}
												</div>
											</li>
										))}
									</ul>
									<div className="-mx-4 hidden overflow-x-auto border-t border-slate-100 sm:-mx-6 md:block">
										<Table>
											<TableHeader>
												<TableRow className="border-slate-200">
													<TableHead className="pl-4 text-xs font-semibold text-slate-600 sm:pl-6">
														Tanggal
													</TableHead>
													<TableHead className="text-xs font-semibold text-slate-600">
														Kategori
													</TableHead>
													<TableHead className="text-xs font-semibold text-slate-600">
														Catatan
													</TableHead>
													<TableHead className="text-xs font-semibold text-slate-600">
														Pencatat
													</TableHead>
													<TableHead className="pr-4 text-right text-xs font-semibold text-slate-600 sm:pr-6">
														Aksi
													</TableHead>
												</TableRow>
											</TableHeader>
											<TableBody>
												{disciplineNotes.map((note) => (
													<TableRow key={note.id} className="border-slate-100">
														<TableCell className="pl-4 align-top text-sm whitespace-nowrap text-slate-700 sm:pl-6">
															{formatNoteDate(note.date || note.createdAt)}
														</TableCell>
														<TableCell className="align-top text-sm font-medium whitespace-nowrap text-slate-900">
															{getDisciplineCategoryConfig(note.category).label}
														</TableCell>
														<TableCell className="align-top">
															<p
																className="line-clamp-2 max-w-md text-sm whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]"
																title={note.content}
															>
																{note.content}
															</p>
														</TableCell>
														<TableCell className="align-top text-sm text-slate-600">
															{note.createdByUser?.fullName || "-"}
														</TableCell>
														<TableCell className="pr-4 text-right align-top sm:pr-6">
															{canEdit && (
																<button
																	type="button"
																	onClick={() => {
																		setPendingDeleteId(note.id);
																		setShowDeleteDialog(true);
																	}}
																	aria-label="Hapus catatan kedisiplinan"
																	className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 md:h-9 text-rose-700 hover:bg-rose-50"
																>
																	Hapus
																</button>
															)}
														</TableCell>
													</TableRow>
												))}
											</TableBody>
										</Table>
									</div>
								</>
							)}
						</div>
					</section>
				)}
			</div>
			{/* Dialog Konfirmasi Hapus */}
			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Hapus Catatan Kedisiplinan?</AlertDialogTitle>
						<AlertDialogDescription>
							Catatan ini akan dihapus dari riwayat kedisiplinan mahasiswa di
							panel PA dan panel Akademik secara permanen.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isSaving}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDeleteNote}
							disabled={isSaving}
							className="bg-rose-600 hover:bg-rose-700 text-white"
						>
							{isSaving && (
								<Loader2 aria-hidden className="mr-1.5 size-3.5 animate-spin" />
							)}
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
