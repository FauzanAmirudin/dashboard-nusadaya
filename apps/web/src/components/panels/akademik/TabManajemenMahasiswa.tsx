"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { api } from "@/lib/eden";
import { FormSection } from "./FormSection";

interface TabManajemenMahasiswaProps {
	studentId: number;
	canEdit: boolean;
	acadState: any;
	onRefresh: () => void;
}

// Rincian UTS/UAS semester 1 dari server (lihat semester-one-exams.ts di API)
type ExamCount = {
	total: number;
	passed: number;
	remedial: number;
	pending: number;
	status: "LULUS" | "REMEDIAL" | "BELUM_LENGKAP";
};
type SemesterOneExams = { uts: ExamCount; uas: ExamCount };

function examText(exam: ExamCount | undefined, fallbackOk: boolean) {
	if (!exam) return fallbackOk ? "Lulus" : "Belum";
	if (exam.total === 0) return "Belum ada MK semester 1";
	const parts = [`${exam.passed}/${exam.total} MK lulus`];
	if (exam.remedial > 0) parts.push(`${exam.remedial} remedial`);
	if (exam.pending > 0) parts.push(`${exam.pending} belum dinilai`);
	return parts.join(" · ");
}

type PddiktiStatus = "belum_diajukan" | "menunggu" | "terdaftar" | "ditolak";

const PDDIKTI_TEXT: Record<
	PddiktiStatus,
	{ label: string; hint: string; className: string; dot: string }
> = {
	belum_diajukan: {
		label: "Belum diajukan",
		hint: "Ajukan data mahasiswa ke PDDIKTI, lalu catat di sini.",
		className: "text-slate-700",
		dot: "bg-slate-400",
	},
	menunggu: {
		label: "Menunggu PDDIKTI",
		hint: "Biasanya nama muncul di PDDIKTI pada pertengahan Semester 1. Kuliah tetap berjalan.",
		className: "text-amber-800",
		dot: "bg-amber-500",
	},
	terdaftar: {
		label: "Terdaftar PDDIKTI",
		hint: "Syarat PDDIKTI untuk ACC Akademik sudah terpenuhi.",
		className: "text-emerald-700",
		dot: "bg-emerald-500",
	},
	ditolak: {
		label: "Ditolak PDDIKTI",
		hint: "Perbaiki data diri mahasiswa, lalu ajukan ulang.",
		className: "text-rose-700",
		dot: "bg-rose-500",
	},
};

const CHECKLIST = [
	{
		id: "utsPassed",
		auto: true,
		label: "Nilai UTS",
		desc: "Otomatis dari nilai UTS tiap mata kuliah (minimal 60).",
		docKey: "uts_passed",
	},
	{
		id: "uasPassed",
		auto: true,
		label: "Nilai UAS",
		desc: "Otomatis dari nilai UAS tiap mata kuliah (minimal 60).",
		docKey: "uas_passed",
	},
	{
		id: "attitudeIndicator",
		label: "Indikator sikap",
		desc: "Penilaian sikap dan etika mahasiswa.",
		docKey: "attitude_indicator",
	},
	{
		id: "assignmentsCompleted",
		label: "Penyelesaian tugas",
		desc: "Tugas utama perkuliahan sudah selesai.",
		docKey: "assignments_completed",
	},
	{
		id: "academicCommunication",
		label: "Komunikasi akademik",
		desc: "Komunikasi mahasiswa dengan dosen/PA layak.",
		docKey: "academic_communication",
	},
	{
		id: "assessmentCompleted",
		label: "Asesmen pra-keberangkatan",
		desc: "Hasil asesmen tatap muka bersama dosen.",
		docKey: "pre_departure_assessment",
	},
] as const;

export function TabManajemenMahasiswa({
	studentId,
	canEdit,
	acadState,
	onRefresh,
}: TabManajemenMahasiswaProps) {
	const [loadingItem, setLoadingItem] = useState<string | null>(null);
	const [isSavingNotes, setIsSavingNotes] = useState(false);
	const [notes, setNotes] = useState("");
	const [pddiktiSaving, setPddiktiSaving] = useState(false);
	const [rejectNote, setRejectNote] = useState("");
	const [showReject, setShowReject] = useState(false);
	const [openDoc, setOpenDoc] = useState<string | null>(null);
	const [exams, setExams] = useState<SemesterOneExams | null>(null);

	// Rincian UTS/UAS semester 1 (endpoint KHS yang juga dipakai tab Nilai)
	useEffect(() => {
		let active = true;
		(api.students[studentId.toString()] as any).academic.khs
			.get({ query: { semester: 1 } })
			.then(({ data }: { data: any }) => {
				if (active && data?.data?.semesterOneExams)
					setExams(data.data.semesterOneExams);
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [studentId]);

	const [localChecks, setLocalChecks] = useState({
		utsPassed: false,
		uasPassed: false,
		attitudeIndicator: false,
		assignmentsCompleted: false,
		academicCommunication: false,
		assessmentCompleted: false,
	});

	useEffect(() => {
		if (acadState) {
			setLocalChecks({
				utsPassed: !!acadState.utsPassed,
				uasPassed: !!acadState.uasPassed,
				attitudeIndicator: !!acadState.attitudeIndicator,
				assignmentsCompleted: !!acadState.assignmentsCompleted,
				academicCommunication: !!acadState.academicCommunication,
				assessmentCompleted: !!acadState.assessmentCompleted,
			});
			setNotes(acadState.notes || "");
		}
	}, [acadState]);

	const pddiktiStatus: PddiktiStatus =
		(acadState?.pddiktiStatus as PddiktiStatus) ||
		(acadState?.pddiktiInput ? "terdaftar" : "belum_diajukan");
	const pddikti = PDDIKTI_TEXT[pddiktiStatus] ?? PDDIKTI_TEXT.belum_diajukan;

	const updatePddikti = async (status: PddiktiStatus, note?: string) => {
		if (!canEdit) return;
		setPddiktiSaving(true);
		try {
			const { error } = await (
				api.students[studentId.toString()] as any
			).academic["pddikti-status"].post({ status, note });
			if (error) {
				toast.error(
					(error as any)?.value?.message || "Status PDDIKTI gagal diperbarui",
				);
				return;
			}
			toast.success("Status PDDIKTI diperbarui");
			setShowReject(false);
			setRejectNote("");
			onRefresh();
		} catch {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setPddiktiSaving(false);
		}
	};

	const handleCheckboxChange = async (id: string, checked: boolean) => {
		if (!canEdit) return;
		const prevState = { ...localChecks };
		setLocalChecks((prev) => ({ ...prev, [id]: checked }));
		setLoadingItem(id);

		try {
			const { error } = await api.students[studentId.toString()].academic.patch(
				{
					[id]: checked,
				},
			);

			if (error) {
				setLocalChecks(prevState);
				toast.error("Gagal memperbarui status checklist");
			} else {
				toast.success("Status checklist berhasil diperbarui");
				onRefresh();
			}
		} catch {
			setLocalChecks(prevState);
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setLoadingItem(null);
		}
	};

	const handleSaveNotes = async () => {
		if (!canEdit) return;
		setIsSavingNotes(true);
		try {
			const { error } = await api.students[studentId.toString()].academic.patch(
				{
					notes,
				},
			);

			if (!error) {
				toast.success("Catatan akademik disimpan");
				onRefresh();
			} else {
				toast.error("Gagal menyimpan catatan");
			}
		} catch {
			toast.error("Gagal menyimpan catatan");
		} finally {
			setIsSavingNotes(false);
		}
	};

	const isMet = (id: string) =>
		id === "utsPassed" && exams
			? exams.uts.status === "LULUS"
			: id === "uasPassed" && exams
				? exams.uas.status === "LULUS"
				: (localChecks as Record<string, boolean>)[id];
	const checkedCount = CHECKLIST.filter((item) => isMet(item.id)).length;

	// Bagian yang bisa dilipat: teks + panah yang berputar saat dibuka
	const foldSummary = (label: string) => (
		<summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-[#0517B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 [&::-webkit-details-marker]:hidden">
			{label}
			<ChevronDown
				aria-hidden="true"
				className="size-4 transition-transform duration-200 group-open/pddikti:rotate-180 motion-reduce:transition-none"
			/>
		</summary>
	);

	return (
		<div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
			{/* PDDIKTI (AKD-035/036) */}
			<FormSection
				id="pddikti-heading"
				title="Pendataan PDDIKTI"
				hint={
					<span
						className={`inline-flex items-center gap-2 font-medium ${pddikti.className}`}
					>
						<span
							className={`size-2 rounded-full ${pddikti.dot}`}
							aria-hidden
						/>
						{pddikti.label}
					</span>
				}
			>
				<p className="text-sm text-slate-600">{pddikti.hint}</p>
				{pddiktiStatus === "ditolak" && acadState?.pddiktiRejectionNote && (
					<p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 break-words">
						Alasan: {acadState.pddiktiRejectionNote}
					</p>
				)}

				{canEdit && (
					<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
						{(pddiktiStatus === "belum_diajukan" ||
							pddiktiStatus === "ditolak") && (
							<Button
								onClick={() => updatePddikti("menunggu")}
								disabled={pddiktiSaving}
								className="h-11 bg-[#0517B0] px-6 font-semibold text-white hover:bg-[#0517B0]/90"
							>
								{pddiktiStatus === "ditolak"
									? "Ajukan ulang ke PDDIKTI"
									: "Catat sudah diajukan"}
							</Button>
						)}
						{pddiktiStatus === "menunggu" && (
							<>
								<Button
									onClick={() => updatePddikti("terdaftar")}
									disabled={pddiktiSaving}
									className="h-11 bg-[#0517B0] px-6 font-semibold text-white hover:bg-[#0517B0]/90"
								>
									Tandai terdaftar
								</Button>
								<Button
									variant="outline"
									onClick={() => setShowReject((v) => !v)}
									disabled={pddiktiSaving}
									className="h-11 border-slate-200 px-6 text-slate-700"
								>
									Ditolak PDDIKTI
								</Button>
							</>
						)}
						{pddiktiStatus === "terdaftar" && (
							<Button
								variant="outline"
								onClick={() => updatePddikti("menunggu")}
								disabled={pddiktiSaving}
								className="h-11 border-slate-200 px-6 text-slate-700"
							>
								Batalkan status terdaftar
							</Button>
						)}
					</div>
				)}

				{canEdit && showReject && pddiktiStatus === "menunggu" && (
					<div className="space-y-2">
						<label
							htmlFor="pddiktiRejectNote"
							className="text-sm font-medium text-slate-700"
						>
							Alasan penolakan
						</label>
						<Textarea
							id="pddiktiRejectNote"
							value={rejectNote}
							onChange={(e) => setRejectNote(e.target.value)}
							placeholder="Contoh: tanggal lahir tidak sama dengan data Dukcapil"
							className="min-h-20 bg-white text-base sm:text-sm"
						/>
						<Button
							onClick={() => updatePddikti("ditolak", rejectNote)}
							disabled={pddiktiSaving || !rejectNote.trim()}
							className="h-11 w-full bg-rose-600 px-6 text-white hover:bg-rose-700 sm:w-auto"
						>
							Simpan penolakan
						</Button>
					</div>
				)}

				<details className="group/pddikti">
					{foldSummary("Bukti PDDIKTI (PDF)")}
					<div className="pt-2">
						<DocumentUpload
							studentId={studentId}
							panel="akademik"
							documentKey="pddikti_input"
							canEdit={canEdit}
							onUploadSuccess={onRefresh}
							onDeleteSuccess={onRefresh}
							onUpdate={onRefresh}
						/>
					</div>
				</details>
			</FormSection>

			{/* Syarat akademik (checklist) */}
			<FormSection
				id="checklist-heading"
				title="Syarat akademik"
				hint={
					<span className="tabular-nums">
						{checkedCount}/{CHECKLIST.length} terpenuhi
					</span>
				}
			>
				<TooltipProvider>
					<ul className="-mt-2 divide-y divide-slate-100">
						{/* UTS/UAS: otomatis dari nilai MK semester 1, tampil sebagai status */}
						{CHECKLIST.filter((item) => "auto" in item).map((item) => {
							const ok = isMet(item.id);
							const exam = item.id === "utsPassed" ? exams?.uts : exams?.uas;
							return (
								<li
									key={item.id}
									className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2"
								>
									<span
										aria-hidden="true"
										className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "border border-slate-300"}`}
									>
										{ok ? "✓" : ""}
									</span>
									<span className="flex-1 text-sm font-medium text-slate-900">
										{item.label}
										<span className="sr-only">
											{ok ? " (lulus)" : " (belum lulus)"}
										</span>
									</span>
									<Tooltip>
										<TooltipTrigger className="text-left text-sm text-slate-500 underline decoration-slate-300 decoration-dotted underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40">
											Otomatis · {examText(exam, ok)}
										</TooltipTrigger>
										<TooltipContent className="max-w-64 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">
											Dihitung dari nilai {item.label.replace("Nilai ", "")}{" "}
											semua mata kuliah semester 1. Lulus bila semua sudah
											dinilai dan minimal 60.
										</TooltipContent>
									</Tooltip>
								</li>
							);
						})}

						{/* Syarat manual: centang + dokumen pendukung di baris yang sama */}
						{CHECKLIST.filter((item) => !("auto" in item)).map((item) => {
							const isChecked = (localChecks as Record<string, boolean>)[
								item.id
							];
							const docOpen = openDoc === item.id;
							return (
								<li key={item.id} className="py-2">
									<div className="flex min-h-11 items-center gap-3">
										<Checkbox
											id={item.id}
											checked={isChecked}
											onCheckedChange={(c) =>
												handleCheckboxChange(item.id, c as boolean)
											}
											disabled={!canEdit || loadingItem === item.id}
											className="h-5 w-5"
										/>
										<label
											htmlFor={item.id}
											className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm font-medium text-slate-900"
										>
											{item.label}
											{loadingItem === item.id && (
												<Loader2 className="h-4 w-4 animate-spin text-slate-400" />
											)}
										</label>
										<button
											type="button"
											aria-expanded={docOpen}
											aria-controls={`doc-${item.id}`}
											onClick={() => setOpenDoc(docOpen ? null : item.id)}
											className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-slate-500 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
										>
											Dokumen
											<ChevronDown
												aria-hidden="true"
												className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${docOpen ? "rotate-180" : ""}`}
											/>
										</button>
									</div>
									{docOpen && (
										<div id={`doc-${item.id}`} className="pb-2 pl-8">
											<DocumentUpload
												studentId={studentId}
												panel="akademik"
												documentKey={item.docKey}
												canEdit={canEdit}
												onUploadSuccess={onRefresh}
												onDeleteSuccess={onRefresh}
												onUpdate={onRefresh}
											/>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				</TooltipProvider>
			</FormSection>

			<FormSection id="berkas-mahasiswa-heading" title="Berkas dari mahasiswa">
				<ul className="divide-y divide-slate-200">
					{[
						["tugas_perbaikan", "Tugas perbaikan"],
						["cuti_pendukung", "Berkas pendukung cuti"],
						[
							"mundur_persetujuan_ortu",
							"Persetujuan orang tua (pengunduran diri)",
						],
					].map(([key, label]) => (
						<li key={key} className="py-3">
							<p className="mb-1 text-sm font-medium text-slate-900">{label}</p>
							<DocumentUpload
								studentId={studentId}
								panel="akademik"
								documentKey={key}
								canEdit={canEdit}
								onUploadSuccess={onRefresh}
								onDeleteSuccess={onRefresh}
								onUpdate={onRefresh}
							/>
						</li>
					))}
				</ul>
			</FormSection>

			{/* Catatan */}
			<FormSection id="catatan-heading" title="Catatan akademik">
				<Textarea
					placeholder="Catatan khusus terkait akademik mahasiswa ini..."
					value={notes}
					onChange={(e) => setNotes(e.target.value)}
					disabled={!canEdit}
					className="min-h-24 resize-y bg-white text-base sm:text-sm"
				/>
				{canEdit && (
					<div className="flex sm:justify-end">
						<Button
							onClick={handleSaveNotes}
							disabled={isSavingNotes}
							className="h-11 w-full bg-[#0517B0] px-6 font-semibold text-white hover:bg-[#0517B0]/90 sm:w-auto"
						>
							{isSavingNotes ? "Menyimpan..." : "Simpan catatan"}
						</Button>
					</div>
				)}
			</FormSection>
		</div>
	);
}
