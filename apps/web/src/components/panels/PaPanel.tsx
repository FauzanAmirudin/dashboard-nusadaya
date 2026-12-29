"use client";

import { Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API_URL, api, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { formatDeviceDateTime } from "@/utils/format";
import { calculatePaChecklist, canEditPa } from "@/utils/panel-logic";

import { TabKehadiran } from "./akademik/pa/tabs/TabKehadiran";
import { TabKonseling as AkademikTabKonseling } from "./akademik/pa/tabs/TabKonseling";
import { TabChecklistPa } from "./pa/TabChecklistPa";
import { TabHafalan } from "./pa/TabHafalan";
import type {
	CounselingFormState,
	CounselingLog,
	HafalanFormState,
	HafalanSession,
	InterviewFormState,
	InterviewLog,
	PaData,
	StudentNote,
	TripartiteFormState,
	TripartiteLog,
} from "./pa/types";

interface PaPanelProps {
	studentId: number;
	onUpdate: () => void;
}

export function PaPanel({ studentId, onUpdate }: PaPanelProps) {
	const { user } = useAuthStore();
	const isPa = hasRole(user, "pa", "akademik", "superadmin");
	const isSuperadmin = hasRole(user, "superadmin");

	const [paData, setPaData] = useState<PaData | null>(null);
	const [hafalanSessions, setHafalanSessions] = useState<HafalanSession[]>([]);
	const [counselingLogs, setCounselingLogs] = useState<CounselingLog[]>([]);
	const [tripartiteLogs, setTripartiteLogs] = useState<TripartiteLog[]>([]);
	const [interviewLogs, setInterviewLogs] = useState<InterviewLog[]>([]);
	const searchParams = useSearchParams();
	const subtabParam = searchParams.get("subtab");
	const [studentNotes, setStudentNotes] = useState<StudentNote[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [loadingItem, setLoadingItem] = useState<string | null>(null);
	const [activeTab, setActiveTab] = useState(
		subtabParam &&
			["checklist", "kehadiran", "konseling", "hafalan"].includes(subtabParam)
			? subtabParam
			: "checklist",
	);

	useEffect(() => {
		if (
			subtabParam &&
			["checklist", "kehadiran", "konseling", "hafalan"].includes(subtabParam)
		) {
			setActiveTab(subtabParam);
		}
	}, [subtabParam]);

	const handleTabChange = (val: string) => {
		setActiveTab(val);
		// Tab Kehadiran/Konseling memuat datanya sendiri; segarkan ringkasan ACC
		fetchPaData();
		if (typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.searchParams.set("subtab", val);
			window.history.replaceState(null, "", url.toString());
		}
	};

	const { completedCount, isAllChecksDone } = calculatePaChecklist(paData);
	const canEdit = canEditPa(user);

	const fetchPaData = async () => {
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			const d = json.data;
			if (d) {
				setPaData(d.data as unknown as PaData);
				setHafalanSessions(d.hafalanSessions || []);
				setCounselingLogs(d.counselingLogs || []);
				setTripartiteLogs(d.tripartiteLogs || []);
				setInterviewLogs(d.interviewLogs || []);
				setStudentNotes(d.studentNotes || []);
			}
		} catch (err) {
			console.error("Gagal memuat data PA:", err);
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchPaData();
	}, [studentId]);

	// Checklist Change Handler
	const handleChecklistChange = async (field: string, value: boolean) => {
		if (!canEdit) return;
		setLoadingItem(field);
		await api.students[studentId.toString()].pa.patch({ [field]: value });
		await fetchPaData();
		onUpdate();
		setLoadingItem(null);
	};

	// Update Vocab Target Handler
	const handleUpdateVocabTarget = async (newTarget: number) => {
		if (!canEdit) return;
		setIsSaving(true);
		try {
			await api.students[studentId.toString()].pa.patch({
				vocabTarget: newTarget,
			});
			toast.success(`Target kosakata berhasil diperbarui ke ${newTarget} kata`);
			await fetchPaData();
			onUpdate();
			if (typeof window !== "undefined") {
				window.dispatchEvent(
					new CustomEvent("student-pa-hafalan-synced", {
						detail: { studentId },
					}),
				);
			}
		} catch {
			toast.error("Gagal memperbarui target kosakata");
		} finally {
			setIsSaving(false);
		}
	};

	// Save Discipline Notes (Legacy compatibility)
	const handleSaveNotes = async (notes: string) => {
		setIsSaving(true);
		await api.students[studentId.toString()].pa.patch({
			disciplineNotes: notes,
		});
		await fetchPaData();
		onUpdate();
		setIsSaving(false);
	};

	// Student Discipline Notes Handlers (Single Source of Truth)
	const handleAddDisciplineNote = async (data: {
		content: string;
		date: string;
		category: string;
	}) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/student-notes`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						type: "kedisiplinan",
						content: data.content,
						date: data.date
							? new Date(data.date).toISOString()
							: new Date().toISOString(),
						category: data.category || "umum",
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan kedisiplinan berhasil ditambahkan");
			await fetchPaData();
			onUpdate();
		} catch {
			toast.error("Gagal menambahkan catatan kedisiplinan");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDeleteDisciplineNote = async (noteId: number) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/student-notes/${noteId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Catatan kedisiplinan berhasil dihapus");
			await fetchPaData();
			onUpdate();
		} catch {
			toast.error("Gagal menghapus catatan kedisiplinan");
		} finally {
			setIsSaving(false);
		}
	};

	// Hafalan Handlers (Kosakata & Kalimat)
	const handleAddHafalan = async (form: HafalanFormState) => {
		setIsSaving(true);
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa/hafalan`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					language: form.language,
					languageCustom:
						form.language === "lainnya" ? form.languageCustom.trim() : null,
					vocabCount: Number(form.vocabCount) || 0,
					sentenceCount: Number(form.sentenceCount) || 0,
					vocabList: form.vocabList || [],
					sentenceList: form.sentenceList || [],
					notes: form.notes ? form.notes.trim() : null,
					date: form.date
						? new Date(form.date).toISOString()
						: new Date().toISOString(),
				}),
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Setoran hafalan berhasil disimpan");
			await fetchPaData();
			onUpdate();
			if (typeof window !== "undefined") {
				window.dispatchEvent(
					new CustomEvent("student-pa-hafalan-synced", {
						detail: { studentId },
					}),
				);
			}
		} catch {
			toast.error("Gagal menyimpan setoran hafalan");
		} finally {
			setIsSaving(false);
		}
	};

	const handleEditHafalan = async (logId: number, form: HafalanFormState) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/hafalan/${logId}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						language: form.language,
						languageCustom:
							form.language === "lainnya" ? form.languageCustom.trim() : null,
						vocabCount: Number(form.vocabCount) || 0,
						sentenceCount: Number(form.sentenceCount) || 0,
						vocabList: form.vocabList || [],
						sentenceList: form.sentenceList || [],
						notes: form.notes ? form.notes.trim() : null,
						date: form.date ? new Date(form.date).toISOString() : undefined,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Setoran hafalan berhasil diperbarui");
			await fetchPaData();
			onUpdate();
			if (typeof window !== "undefined") {
				window.dispatchEvent(
					new CustomEvent("student-pa-hafalan-synced", {
						detail: { studentId },
					}),
				);
			}
		} catch {
			toast.error("Gagal memperbarui setoran hafalan");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDeleteHafalan = async (logId: number) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/hafalan/${logId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Setoran hafalan berhasil dihapus");
			await fetchPaData();
			onUpdate();
			if (typeof window !== "undefined") {
				window.dispatchEvent(
					new CustomEvent("student-pa-hafalan-synced", {
						detail: { studentId },
					}),
				);
			}
		} catch {
			toast.error("Gagal menghapus setoran hafalan");
		} finally {
			setIsSaving(false);
		}
	};

	// Counseling Handlers
	const handleAddCounseling = async (form: CounselingFormState) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/counseling`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						type: form.type || "konseling",
						date: new Date(form.date).toISOString(),
						condition: form.condition,
						notes: form.notes,
					}),
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log konseling berhasil disimpan");
			await fetchPaData();
			onUpdate();
		} catch {
			toast.error("Gagal menyimpan log konseling");
		} finally {
			setIsSaving(false);
		}
	};

	const handleDeleteCounseling = async (logId: number) => {
		setIsSaving(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/pa/counseling/${logId}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			toast.success("Log konseling berhasil dihapus");
			await fetchPaData();
			onUpdate();
		} catch {
			toast.error("Gagal menghapus log konseling");
		} finally {
			setIsSaving(false);
		}
	};

	// Tripartite Handlers
	const handleAddTripartite = async (form: TripartiteFormState) => {
		setIsSaving(true);
		const { error } = await (
			api.students[studentId.toString()].pa as any
		).tripartite.post(form);

		if (error) {
			toast.error(error.value?.message || "Gagal menyimpan log tripartit");
		} else {
			toast.success("Log tripartit berhasil disimpan");
			await fetchPaData();
			onUpdate();
		}
		setIsSaving(false);
	};

	const handleDeleteTripartite = async (logId: number) => {
		setIsSaving(true);
		const { error } = await (
			api.students[studentId.toString()].pa as any
		).tripartite[logId.toString()].delete();
		if (error) {
			toast.error(error.value?.message || "Gagal menghapus log tripartit");
		} else {
			toast.success("Log tripartit berhasil dihapus");
			await fetchPaData();
			onUpdate();
		}
		setIsSaving(false);
	};

	// Interview Handlers
	const handleAddInterview = async (form: InterviewFormState) => {
		setIsSaving(true);
		const { error } = await (
			api.students[studentId.toString()].pa as any
		).interview.post(form);

		if (error) {
			toast.error(error.value?.message || "Gagal menyimpan log interview");
		} else {
			toast.success("Log interview berhasil disimpan");
			await fetchPaData();
			onUpdate();
		}
		setIsSaving(false);
	};

	const handleDeleteInterview = async (logId: number) => {
		setIsSaving(true);
		const { error } = await (
			api.students[studentId.toString()].pa as any
		).interview[logId.toString()].delete();
		if (error) {
			toast.error(error.value?.message || "Gagal menghapus log interview");
		} else {
			toast.success("Log interview berhasil dihapus");
			await fetchPaData();
			onUpdate();
		}
		setIsSaving(false);
	};

	// ACC Handlers
	const handleAcc = async () => {
		setIsSaving(true);
		await api.students[studentId.toString()].pa.acc.post();
		await fetchPaData();
		onUpdate();
		setIsSaving(false);
	};

	const handleCancelAcc = async () => {
		setIsSaving(true);
		await api.students[studentId.toString()].pa.acc.delete();
		await fetchPaData();
		onUpdate();
		setIsSaving(false);
	};

	// Progress Calculations (Standard 3 PA Checklist Indicators)
	const totalVocab = hafalanSessions.reduce((acc, s) => acc + s.vocabCount, 0);
	const totalSentence = hafalanSessions.reduce(
		(acc, s) => acc + s.sentenceCount,
		0,
	);

	const completedChecklistCount = completedCount;

	const isAcc = Boolean(paData?.isAcc);
	const requirementRows = [
		{
			key: "counselingDone",
			label: "Konseling",
			ok: Boolean(paData?.counselingDone),
			detail: `${counselingLogs.length} sesi tercatat`,
		},
		{
			key: "mentalStable",
			label: "Mental stabil",
			ok: Boolean(paData?.mentalStable),
			detail: "Tidak ada indikasi masalah psikologis",
		},
		{
			key: "disciplineGood",
			label: "Kedisiplinan baik",
			ok: Boolean(paData?.disciplineGood),
			detail: `${studentNotes.filter((n) => n.type === "kedisiplinan").length} catatan kedisiplinan`,
		},
	];

	const tabTriggerClass =
		"h-11 flex-none gap-1.5 rounded-none px-0 text-sm font-medium text-slate-500 after:bg-slate-900 hover:text-slate-900 data-active:text-slate-900 group-data-horizontal/tabs:after:bottom-0";

	if (isLoading) {
		return (
			<div className="flex justify-center items-center py-20 text-slate-500">
				<Loader2 className="w-6 h-6 animate-spin mr-2" />
				Memuat data PA...
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{/* Ringkasan: syarat ACC + satu aksi utama (pola PMB/Akademik/Magang) */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
					<div className="min-w-0 flex-1">
						<h2 className="text-base font-bold text-slate-900">
							Syarat ACC PA
						</h2>
						<p className="mt-0.5 text-sm text-slate-700">
							{isAcc ? (
								<>
									<span className="font-semibold text-emerald-700">
										Sudah ACC
									</span>{" "}
									oleh {paData?.accBy?.fullName || "PA"}
									{paData?.accAt
										? ` · ${formatDeviceDateTime(paData.accAt)}`
										: ""}
								</>
							) : isAllChecksDone ? (
								"Semua syarat terpenuhi. Siap diberi ACC."
							) : (
								`ACC bisa diberikan setelah 3 checklist selesai (${3 - completedCount} belum).`
							)}
						</p>
						<p className="mt-1 text-xs text-slate-500">
							{totalVocab} kosakata · {totalSentence} kalimat ·{" "}
							{counselingLogs.length} konseling
							{isSuperadmin && !isPa && " · Mode lihat saja"}
						</p>
						<ul className="mt-3 grid gap-2 sm:grid-cols-3">
							{requirementRows.map((r) => (
								<li
									key={r.key}
									className={`flex items-start gap-2.5 sm:rounded-lg sm:border sm:px-3 sm:py-2.5 ${r.ok ? "sm:border-emerald-200 sm:bg-emerald-50" : "sm:border-amber-200 sm:bg-white"}`}
								>
									<span
										aria-hidden="true"
										className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${r.ok ? "bg-emerald-500 text-white" : "bg-amber-100 text-amber-700"}`}
									>
										{r.ok ? "✓" : "!"}
									</span>
									<span className="min-w-0">
										<span className="block text-sm font-semibold text-slate-900">
											{r.label}
											<span className="sr-only">
												{r.ok ? " (selesai)" : " (belum selesai)"}
											</span>
										</span>
										<span className="block text-xs text-slate-600">
											{r.detail}
										</span>
									</span>
								</li>
							))}
						</ul>
					</div>

					{isPa &&
						(isAcc ? (
							<AlertDialog>
								<AlertDialogTrigger
									render={
										<Button
											variant="outline"
											disabled={isSaving}
											className="h-11 w-full border-slate-200 text-sm font-semibold text-slate-700 sm:w-auto"
										/>
									}
								>
									Batalkan ACC
								</AlertDialogTrigger>
								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>
											Konfirmasi Pembatalan ACC PA
										</AlertDialogTitle>
										<AlertDialogDescription>
											Apakah Anda yakin ingin membatalkan status ACC untuk panel
											PA mahasiswa ini? Status PA akan kembali ke tahap
											berproses.
										</AlertDialogDescription>
									</AlertDialogHeader>
									<div className="flex justify-end gap-2">
										<AlertDialogCancel>Batal</AlertDialogCancel>
										<AlertDialogAction onClick={handleCancelAcc}>
											Ya, batalkan ACC
										</AlertDialogAction>
									</div>
								</AlertDialogContent>
							</AlertDialog>
						) : isAllChecksDone ? (
							<Button
								onClick={handleAcc}
								disabled={isSaving}
								className="h-11 w-full shrink-0 bg-[#0517B0] text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:w-auto"
							>
								{isSaving ? "Memproses..." : "Beri ACC PA"}
							</Button>
						) : (
							<Button
								variant="outline"
								onClick={() => handleTabChange("checklist")}
								className="h-11 w-full shrink-0 border-slate-200 text-sm font-semibold text-slate-700 sm:w-auto"
							>
								Lengkapi checklist
							</Button>
						))}
				</div>
			</section>

			{/* Tabs Container */}
			<Tabs
				value={activeTab}
				onValueChange={handleTabChange}
				className="w-full space-y-4"
			>
				<div className="-mx-4 overflow-x-auto border-b border-slate-200 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
					<TabsList variant="line" className="h-auto w-max gap-6 p-0">
						<TabsTrigger value="checklist" className={tabTriggerClass}>
							Checklist
							<span className="font-normal text-slate-400 tabular-nums">
								{`${completedChecklistCount}/3`}
							</span>
						</TabsTrigger>
						<TabsTrigger value="kehadiran" className={tabTriggerClass}>
							Kehadiran
						</TabsTrigger>
						<TabsTrigger value="konseling" className={tabTriggerClass}>
							Konseling
							<span className="font-normal text-slate-400 tabular-nums">
								{counselingLogs.length}
							</span>
						</TabsTrigger>
						<TabsTrigger value="hafalan" className={tabTriggerClass}>
							Hafalan
							<span className="font-normal text-slate-400 tabular-nums">
								{totalVocab}
							</span>
						</TabsTrigger>
					</TabsList>
				</div>

				<TabsContent value="checklist" className="mt-4">
					<TabChecklistPa
						studentId={studentId}
						paData={paData}
						disciplineNotes={studentNotes.filter(
							(n) => n.type === "kedisiplinan",
						)}
						counselingLogsCount={counselingLogs.length}
						isPa={isPa}
						canEdit={canEdit}
						isSaving={isSaving}
						loadingItem={loadingItem}
						onChecklistChange={handleChecklistChange}
						onSaveNotes={handleSaveNotes}
						onAddDisciplineNote={handleAddDisciplineNote}
						onDeleteDisciplineNote={handleDeleteDisciplineNote}
						onAcc={handleAcc}
						onCancelAcc={handleCancelAcc}
						showDisciplineNotes={false}
					/>
				</TabsContent>

				<TabsContent value="hafalan" className="mt-4">
					<TabHafalan
						studentId={studentId}
						hafalanSessions={hafalanSessions}
						targetVocab={paData?.vocabTarget || 500}
						canEdit={canEdit}
						isSaving={isSaving}
						onAddHafalan={handleAddHafalan}
						onEditHafalan={handleEditHafalan}
						onDeleteHafalan={handleDeleteHafalan}
						onUpdateTargetVocab={handleUpdateVocabTarget}
					/>
				</TabsContent>

				{/* Sama dengan Akademik › Manajemen PA (komponen yang sama) */}
				<TabsContent value="kehadiran" className="mt-4">
					<TabKehadiran studentId={studentId} hideLocation />
				</TabsContent>

				<TabsContent value="konseling" className="mt-4">
					<AkademikTabKonseling studentId={studentId} canEdit={canEdit} />
				</TabsContent>
			</Tabs>
		</div>
	);
}
