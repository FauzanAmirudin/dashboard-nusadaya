"use client";

import {
	CalendarClock,
	ChevronDown,
	Loader2,
	Lock,
	LockOpen,
	Power,
} from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";

const STATUS_TEXT: Record<string, { label: string; className: string }> = {
	draft: { label: "Draf", className: "text-slate-600" },
	krs: { label: "Masa KRS", className: "text-[#0517B0]" },
	berjalan: { label: "Berjalan", className: "text-emerald-700" },
	penilaian: { label: "Penilaian (kunci dibuka)", className: "text-amber-700" },
	ditutup: { label: "Ditutup & terkunci", className: "text-slate-500" },
};

function formatDate(value?: string | null) {
	if (!value) return "-";
	const d = new Date(`${value.slice(0, 10)}T00:00:00`);
	if (Number.isNaN(d.getTime())) return value;
	return d.toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

const SEMESTER_LABEL: Record<string, string> = {
	ganjil: "Ganjil (Sem 1, 3, 5)",
	genap: "Genap (Sem 2, 4, 6)",
};

// Tahun ajaran selalu "YYYY/YYYY+1" (dipilih dari tahun awal, tidak diketik)
const toAcademicYear = (startYear: number) => `${startYear}/${startYear + 1}`;

// Pilihan tahun awal: 3 tahun ke belakang s.d. 2 tahun ke depan
const START_YEAR_OPTIONS = Array.from(
	{ length: 6 },
	(_, i) => new Date().getFullYear() - 3 + i,
);

// Tanggal bawaan: Ganjil 1 Agu–31 Jan, Genap 1 Feb–31 Jul (tetap bisa diubah)
function defaultTermDates(academicYear: string, semesterType: string) {
	const y = Number.parseInt(academicYear.slice(0, 4), 10);
	const startDate = semesterType === "genap" ? `${y + 1}-02-01` : `${y}-08-01`;
	const endDate =
		semesterType === "genap" ? `${y + 1}-07-31` : `${y + 1}-01-31`;
	return {
		startDate,
		endDate,
		krsStartDate: startDate,
		gradeLockDate: endDate,
	};
}

const primaryBtn = "h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white";

export default function AcademicPeriodPage() {
	const { user } = useAuthStore();
	// AKD-160/163: Pergantian Semester & buka kunci untuk pemegang akses Panel Akademik
	const canManage = hasRole(user, "akademik", "superadmin");

	const [terms, setTerms] = useState<any[]>([]);
	const [activeTerm, setActiveTerm] = useState<any>(null);
	const [isLoading, setIsLoading] = useState(true);

	// Create / Edit Term State
	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [formTerm, setFormTerm] = useState({
		academicYear: "2026/2027",
		semesterType: "ganjil",
		startDate: "2026-08-01",
		endDate: "2027-01-31",
		krsStartDate: "2026-08-01",
		krsEndDate: "",
		krsReviewEndDate: "",
		krsRevisionEndDate: "",
		gradeLockDate: "2027-01-31",
		status: "draft",
		isActive: false,
	});

	// Masa KRS (AKD-040)
	const [windowsTerm, setWindowsTerm] = useState<any | null>(null);
	const [windowsForm, setWindowsForm] = useState({
		krsStartDate: "",
		krsEndDate: "",
		krsReviewEndDate: "",
		krsRevisionEndDate: "",
	});
	const [isSavingWindows, setIsSavingWindows] = useState(false);

	// Rollover State
	const [isRolloverOpen, setIsRolloverOpen] = useState(false);
	const [targetTermId, setTargetTermId] = useState<string>("");
	const [rolloverPreview, setRolloverPreview] = useState<any>(null);
	const [isLoadingPreview, setIsLoadingPreview] = useState(false);
	const [isExecutingRollover, setIsExecutingRollover] = useState(false);
	const [isConfirmRolloverOpen, setIsConfirmRolloverOpen] = useState(false);

	// Confirmation Dialog for Activate Term
	const [termToActivate, setTermToActivate] = useState<any | null>(null);
	const [isActivating, setIsActivating] = useState(false);

	// Reopen Term State
	const [reopenTermId, setReopenTermId] = useState<number | null>(null);
	const [reopenReason, setReopenReason] = useState("");
	const [isReopening, setIsReopening] = useState(false);
	const [relockingId, setRelockingId] = useState<number | null>(null);

	const authHeaders = () => ({
		"Content-Type": "application/json",
		Authorization: `Bearer ${getToken()}`,
	});

	const fetchTerms = async () => {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_URL}/academic-terms`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (res.ok) {
				const json = await res.json();
				if (json.success) {
					setTerms(json.data || []);
					const currentActive = json.data?.find((t: any) => t.isActive);
					setActiveTerm(currentActive || null);
				}
			}
		} catch (e) {
			console.error("Gagal memuat periode akademik", e);
			toast.error("Gagal memuat data periode akademik");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchTerms();
	}, []);

	const handleCreateTerm = async (e: React.FormEvent) => {
		e.preventDefault();
		setIsSubmitting(true);
		try {
			// Tanggal masa yang dikosongkan diisi bawaan oleh server (7 hari isi, 3 hari perbaikan)
			const payload = Object.fromEntries(
				Object.entries(formTerm).filter(([, v]) => v !== ""),
			);
			const res = await fetch(`${API_URL}/academic-terms`, {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify(payload),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Periode akademik berhasil dibuat");
				setIsCreateOpen(false);
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal membuat periode");
			}
		} catch (err: any) {
			toast.error(err.message || "Kesalahan jaringan");
		} finally {
			setIsSubmitting(false);
		}
	};

	const openWindowsDialog = (t: any) => {
		setWindowsTerm(t);
		setWindowsForm({
			krsStartDate: t.krsStartDate || "",
			krsEndDate: t.krsEndDate || "",
			krsReviewEndDate: t.krsReviewEndDate || "",
			krsRevisionEndDate: t.krsRevisionEndDate || "",
		});
	};

	const handleSaveWindows = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!windowsTerm) return;
		setIsSavingWindows(true);
		try {
			const payload = Object.fromEntries(
				Object.entries(windowsForm).filter(([, v]) => v !== ""),
			);
			const res = await fetch(
				`${API_URL}/academic-terms/${windowsTerm.id}/krs-windows`,
				{
					method: "PATCH",
					headers: authHeaders(),
					body: JSON.stringify(payload),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Masa KRS disimpan");
				setWindowsTerm(null);
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal menyimpan masa KRS");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		} finally {
			setIsSavingWindows(false);
		}
	};

	const handleConfirmActivateTerm = async () => {
		if (!termToActivate) return;
		setIsActivating(true);
		try {
			const res = await fetch(
				`${API_URL}/academic-terms/${termToActivate.id}/activate`,
				{
					method: "PATCH",
					headers: { Authorization: `Bearer ${getToken()}` },
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Periode akademik berhasil diaktifkan");
				setTermToActivate(null);
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal mengaktifkan periode");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		} finally {
			setIsActivating(false);
		}
	};

	const handleLoadRolloverPreview = async () => {
		if (!activeTerm || !targetTermId) return;
		setIsLoadingPreview(true);
		try {
			const res = await fetch(`${API_URL}/academic-rollover/preview`, {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({
					sourceTermId: activeTerm.id,
					targetTermId: parseInt(targetTermId, 10),
				}),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				setRolloverPreview(json.data);
			} else {
				toast.error(json.message || "Gagal memuat pratinjau");
			}
		} catch {
			toast.error("Gagal terhubung ke server");
		} finally {
			setIsLoadingPreview(false);
		}
	};

	const handleExecuteRollover = async () => {
		if (!activeTerm || !targetTermId) return;
		setIsExecutingRollover(true);
		try {
			const res = await fetch(`${API_URL}/academic-rollover/execute`, {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({
					sourceTermId: activeTerm.id,
					targetTermId: parseInt(targetTermId, 10),
				}),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					`Pergantian semester selesai. ${json.data.promotedStudentsCount} mahasiswa naik semester.`,
				);
				setIsConfirmRolloverOpen(false);
				setIsRolloverOpen(false);
				setRolloverPreview(null);
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal menjalankan pergantian semester");
			}
		} catch {
			toast.error("Kesalahan saat menjalankan pergantian semester");
		} finally {
			setIsExecutingRollover(false);
		}
	};

	const handleReopenTerm = async () => {
		if (!reopenTermId || !reopenReason.trim()) {
			toast.error("Alasan membuka kunci wajib diisi");
			return;
		}
		setIsReopening(true);
		try {
			const res = await fetch(
				`${API_URL}/academic-terms/${reopenTermId}/reopen`,
				{
					method: "POST",
					headers: authHeaders(),
					body: JSON.stringify({ reason: reopenReason }),
				},
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Kunci nilai dibuka sementara");
				setReopenTermId(null);
				setReopenReason("");
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal membuka kunci");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		} finally {
			setIsReopening(false);
		}
	};

	const handleRelock = async (id: number) => {
		setRelockingId(id);
		try {
			const res = await fetch(`${API_URL}/academic-terms/${id}/relock`, {
				method: "POST",
				headers: authHeaders(),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success("Kunci nilai dipasang kembali");
				fetchTerms();
			} else {
				toast.error(json.message || "Gagal memasang kunci");
			}
		} catch {
			toast.error("Kesalahan jaringan");
		} finally {
			setRelockingId(null);
		}
	};

	const selectedTargetTerm = terms.find(
		(t) => t.id.toString() === targetTermId,
	);

	const activeStatus = STATUS_TEXT[activeTerm?.status] ?? STATUS_TEXT.draft;

	const openRollover = () => {
		setIsRolloverOpen(true);
		setRolloverPreview(null);
		setTargetTermId("");
	};

	// Tombol aksi baris: ikon + warna per jenis aksi (warna tema yang sudah ada)
	const rowActionBase =
		"h-11 gap-1.5 rounded-lg px-3 text-sm font-medium focus-visible:ring-2 sm:h-9";
	const rowActionNeutral = `${rowActionBase} border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-slate-300`;
	// HP: selalu oranye. Layar besar: oranye saat baris disorot agar tabel tetap tenang.
	const rowActionUnlock = `${rowActionBase} border-amber-300 text-amber-700 hover:bg-amber-50 hover:text-amber-800 focus-visible:ring-amber-300 sm:border-slate-200 sm:text-slate-700 sm:group-hover:border-amber-300 sm:group-hover:text-amber-700 sm:focus-visible:border-amber-300 sm:focus-visible:text-amber-700`;

	const renderRowActions = (t: any) => (
		<>
			{!t.isActive && t.status !== "ditutup" && (
				<Button
					size="sm"
					variant="outline"
					onClick={() => setTermToActivate(t)}
					className={`${rowActionBase} border-[#0517B0]/30 text-[#0517B0] hover:border-[#0517B0]/50 hover:bg-[#0517B0]/5 hover:text-[#0517B0] focus-visible:ring-[#0517B0]/30`}
				>
					<Power aria-hidden className="size-4" />
					Aktifkan
				</Button>
			)}
			{canManage && t.status !== "ditutup" && (
				<Button
					size="sm"
					variant="outline"
					onClick={() => openWindowsDialog(t)}
					className={rowActionNeutral}
				>
					<CalendarClock aria-hidden className="size-4" />
					Masa KRS
				</Button>
			)}
			{canManage && t.status === "ditutup" && (
				<Button
					size="sm"
					variant="outline"
					onClick={() => {
						setReopenTermId(t.id);
						setReopenReason("");
					}}
					className={rowActionUnlock}
				>
					<LockOpen aria-hidden className="size-4" />
					Buka kunci
				</Button>
			)}
			{canManage && t.status === "penilaian" && !t.isActive && (
				<Button
					size="sm"
					variant="outline"
					disabled={relockingId === t.id}
					onClick={() => handleRelock(t.id)}
					className={rowActionNeutral}
				>
					{relockingId === t.id ? (
						<Loader2 aria-hidden className="size-4 animate-spin" />
					) : (
						<Lock aria-hidden className="size-4" />
					)}
					Kunci kembali
				</Button>
			)}
		</>
	);

	// Warna baris: aktif (biru tema + garis kiri), terkunci (abu arsip), lainnya putih
	const rowTone = (t: any) =>
		t.isActive
			? {
					row: "bg-[#0517B0]/[0.04] hover:bg-[#0517B0]/[0.07]",
					edge: "shadow-[inset_3px_0_0_#0517B0]",
					name: "text-slate-900",
				}
			: t.status === "ditutup"
				? {
						row: "bg-slate-50 hover:bg-slate-100/70",
						edge: "",
						name: "text-slate-500",
					}
				: {
						row: "bg-white hover:bg-slate-50",
						edge: "",
						name: "text-slate-900",
					};

	const activeSrLabel = (t: any) =>
		t.isActive ? <span className="sr-only"> (aktif)</span> : null;

	const krsRange = (t: any) =>
		t.krsStartDate
			? `${formatDate(t.krsStartDate)} – ${formatDate(t.krsEndDate)}`
			: null;

	const activeWindows = activeTerm
		? [
				{ label: "Masa isi KRS", value: krsRange(activeTerm) },
				{
					label: "Pemeriksaan PA s.d.",
					value: activeTerm.krsReviewEndDate
						? formatDate(activeTerm.krsReviewEndDate)
						: null,
				},
				{
					label: "Masa perbaikan s.d.",
					value: activeTerm.krsRevisionEndDate
						? formatDate(activeTerm.krsRevisionEndDate)
						: null,
				},
			]
		: [];

	return (
		<div className="space-y-6 pb-12">
			<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Periode Akademik
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Periode aktif mengatur masa KRS, perkuliahan, dan penguncian nilai.
					</p>
				</div>
				<Button
					onClick={() => setIsCreateOpen(true)}
					className={`${primaryBtn} w-full shrink-0 px-5 sm:w-auto`}
				>
					Tambah periode
				</Button>
			</header>

			{activeTerm && (
				<section
					aria-labelledby="active-term-heading"
					className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
				>
					<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
						<div className="min-w-0">
							<p className="text-sm text-slate-500">Periode aktif</p>
							<h2
								id="active-term-heading"
								className="mt-0.5 text-lg font-semibold text-slate-900 sm:text-xl"
							>
								{activeTerm.name}
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Kuliah {formatDate(activeTerm.startDate)} –{" "}
								{formatDate(activeTerm.endDate)} ·{" "}
								<span className={`font-medium ${activeStatus.className}`}>
									{activeStatus.label}
								</span>
							</p>
						</div>
						{canManage && (
							<div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
								<Button
									variant="outline"
									onClick={() => openWindowsDialog(activeTerm)}
									className="h-11"
								>
									Ubah masa KRS
								</Button>
								<Button
									variant="outline"
									onClick={openRollover}
									className="h-11"
								>
									Ganti semester
								</Button>
							</div>
						)}
					</div>
					<dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 sm:gap-6">
						{activeWindows.map((w) => (
							<div key={w.label} className="min-w-0">
								<dt className="text-sm text-slate-500">{w.label}</dt>
								<dd
									className={`mt-0.5 text-sm ${w.value ? "font-medium text-slate-900" : "text-slate-400"}`}
								>
									{w.value ?? "Belum diatur"}
								</dd>
							</div>
						))}
					</dl>
				</section>
			)}

			<section
				aria-labelledby="all-terms-heading"
				className="rounded-xl border border-slate-200 bg-white"
			>
				<h2
					id="all-terms-heading"
					className="px-4 pt-4 text-base font-semibold text-slate-900 sm:px-6 sm:pt-6"
				>
					Semua periode
				</h2>
				{isLoading ? (
					<div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
						<Loader2 className="size-4 animate-spin" /> Memuat periode...
					</div>
				) : terms.length === 0 ? (
					<p className="p-8 text-center text-sm text-slate-500">
						Belum ada periode akademik. Tambahkan periode baru.
					</p>
				) : (
					<>
						{/* HP: daftar bertumpuk, tanpa geser ke samping */}
						<ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 sm:hidden">
							{terms.map((t) => {
								const st = STATUS_TEXT[t.status] ?? STATUS_TEXT.draft;
								const tone = rowTone(t);
								return (
									<li
										key={t.id}
										className={`px-4 py-4 ${tone.row} ${tone.edge}`}
									>
										<div className="flex items-baseline justify-between gap-3">
											<p
												className={`min-w-0 truncate font-medium ${tone.name}`}
											>
												{t.name}
												{activeSrLabel(t)}
											</p>
											<p
												className={`shrink-0 text-sm font-medium ${st.className}`}
											>
												{st.label}
											</p>
										</div>
										<p className="mt-1 text-sm text-slate-600">
											Kuliah {formatDate(t.startDate)} – {formatDate(t.endDate)}
										</p>
										<p className="text-sm text-slate-500">
											KRS {krsRange(t) ?? "belum diatur"}
										</p>
										<div className="mt-3 flex flex-wrap gap-2 empty:hidden">
											{renderRowActions(t)}
										</div>
									</li>
								);
							})}
						</ul>

						{/* Layar besar: tabel */}
						<div className="mt-3 hidden overflow-x-auto sm:block">
							<Table>
								<TableHeader>
									<TableRow className="text-xs">
										<TableHead className="pl-6">Periode</TableHead>
										<TableHead>Rentang kuliah</TableHead>
										<TableHead>Masa isi KRS</TableHead>
										<TableHead>Status</TableHead>
										<TableHead className="pr-6 text-right">Aksi</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{terms.map((t) => {
										const st = STATUS_TEXT[t.status] ?? STATUS_TEXT.draft;
										const tone = rowTone(t);
										return (
											<TableRow
												key={t.id}
												className={`group text-sm ${tone.row}`}
											>
												<TableCell
													className={`whitespace-nowrap pl-6 font-medium ${tone.name} ${tone.edge}`}
												>
													{t.name}
													{activeSrLabel(t)}
												</TableCell>
												<TableCell className="whitespace-nowrap text-slate-600">
													{formatDate(t.startDate)} – {formatDate(t.endDate)}
												</TableCell>
												<TableCell
													className={`whitespace-nowrap ${krsRange(t) ? "text-slate-600" : "text-slate-400"}`}
												>
													{krsRange(t) ?? "Belum diatur"}
												</TableCell>
												<TableCell className={`font-medium ${st.className}`}>
													{st.label}
												</TableCell>
												<TableCell className="whitespace-nowrap pr-4 text-right">
													<div className="flex justify-end gap-2">
														{renderRowActions(t)}
													</div>
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</div>
					</>
				)}
			</section>

			{/* Tambah periode */}
			<Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
				<DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Tambah periode akademik</DialogTitle>
						<DialogDescription className="sr-only">
							Isi tahun ajaran, jenis semester, dan masa kuliah.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleCreateTerm} className="space-y-6 pt-2">
						<fieldset className="space-y-3">
							<legend className="text-sm font-semibold text-slate-900">
								Periode
							</legend>
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="academicYear">Tahun ajaran</Label>
									<Select
										value={formTerm.academicYear}
										onValueChange={(val) =>
											val &&
											setFormTerm({
												...formTerm,
												academicYear: val,
												...defaultTermDates(val, formTerm.semesterType),
											})
										}
									>
										<SelectTrigger
											id="academicYear"
											className="w-full data-[size=default]:h-11"
										>
											<SelectValue>{formTerm.academicYear}</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{START_YEAR_OPTIONS.map((y) => (
												<SelectItem key={y} value={toAcademicYear(y)}>
													{toAcademicYear(y)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
								<div className="space-y-1.5">
									<Label>Jenis semester</Label>
									<Select
										value={formTerm.semesterType}
										onValueChange={(val) =>
											setFormTerm({
												...formTerm,
												semesterType: val || "ganjil",
												...defaultTermDates(
													formTerm.academicYear,
													val || "ganjil",
												),
											})
										}
									>
										<SelectTrigger className="data-[size=default]:h-11">
											<SelectValue>
												{SEMESTER_LABEL[formTerm.semesterType] ??
													formTerm.semesterType}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="ganjil">
												{SEMESTER_LABEL.ganjil}
											</SelectItem>
											<SelectItem value="genap">
												{SEMESTER_LABEL.genap}
											</SelectItem>
										</SelectContent>
									</Select>
								</div>
							</div>
						</fieldset>

						<fieldset className="space-y-3">
							<legend className="text-sm font-semibold text-slate-900">
								Masa kuliah
							</legend>
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="startDate">Mulai kuliah</Label>
									<Input
										id="startDate"
										type="date"
										value={formTerm.startDate}
										onChange={(e) =>
											setFormTerm({ ...formTerm, startDate: e.target.value })
										}
										required
										className="h-11"
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="endDate">Selesai kuliah</Label>
									<Input
										id="endDate"
										type="date"
										value={formTerm.endDate}
										onChange={(e) =>
											setFormTerm({ ...formTerm, endDate: e.target.value })
										}
										required
										className="h-11"
									/>
								</div>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="gradeLockDate">Batas penguncian nilai</Label>
								<Input
									id="gradeLockDate"
									type="date"
									value={formTerm.gradeLockDate}
									onChange={(e) =>
										setFormTerm({ ...formTerm, gradeLockDate: e.target.value })
									}
									className="h-11"
								/>
							</div>
						</fieldset>

						{/* Opsional: tertutup dari awal, isinya tetap ikut terkirim */}
						<details className="group rounded-lg border border-slate-200">
							<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-sm font-semibold text-slate-900 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 [&::-webkit-details-marker]:hidden">
								<span>
									Masa KRS{" "}
									<span className="font-normal text-slate-500">(opsional)</span>
								</span>
								<ChevronDown
									aria-hidden
									className="size-4 text-slate-400 transition-transform group-open:rotate-180"
								/>
							</summary>
							<div className="space-y-3 px-3 pb-3">
								<p className="text-sm text-slate-500">
									Kosongkan untuk memakai bawaan: isi 7 hari, pemeriksaan PA 3
									hari, perbaikan 3 hari.
								</p>
								<div className="grid gap-3 sm:grid-cols-2">
									<div className="space-y-1.5">
										<Label htmlFor="krsStartDate">Mulai isi KRS</Label>
										<Input
											id="krsStartDate"
											type="date"
											value={formTerm.krsStartDate}
											onChange={(e) =>
												setFormTerm({
													...formTerm,
													krsStartDate: e.target.value,
												})
											}
											className="h-11"
										/>
									</div>
									<div className="space-y-1.5">
										<Label htmlFor="krsEndDate">Akhir isi KRS</Label>
										<Input
											id="krsEndDate"
											type="date"
											value={formTerm.krsEndDate}
											onChange={(e) =>
												setFormTerm({ ...formTerm, krsEndDate: e.target.value })
											}
											className="h-11"
										/>
									</div>
									<div className="space-y-1.5">
										<Label htmlFor="krsReviewEndDate">
											Akhir pemeriksaan PA
										</Label>
										<Input
											id="krsReviewEndDate"
											type="date"
											value={formTerm.krsReviewEndDate}
											onChange={(e) =>
												setFormTerm({
													...formTerm,
													krsReviewEndDate: e.target.value,
												})
											}
											className="h-11"
										/>
									</div>
									<div className="space-y-1.5">
										<Label htmlFor="krsRevisionEndDate">Akhir perbaikan</Label>
										<Input
											id="krsRevisionEndDate"
											type="date"
											value={formTerm.krsRevisionEndDate}
											onChange={(e) =>
												setFormTerm({
													...formTerm,
													krsRevisionEndDate: e.target.value,
												})
											}
											className="h-11"
										/>
									</div>
								</div>
							</div>
						</details>
						<DialogFooter className="flex-col gap-2 pt-2 sm:flex-row">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsCreateOpen(false)}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={isSubmitting}
								className={`${primaryBtn} w-full px-5 sm:w-auto`}
							>
								{isSubmitting ? "Menyimpan..." : "Simpan periode"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* Ubah masa KRS */}
			<Dialog
				open={windowsTerm !== null}
				onOpenChange={(open) => !open && setWindowsTerm(null)}
			>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Masa KRS · {windowsTerm?.name}</DialogTitle>
						<DialogDescription>
							Tanggal yang dikosongkan diisi bawaan: isi 7 hari, pemeriksaan PA
							3 hari, perbaikan 3 hari.
						</DialogDescription>
					</DialogHeader>
					<form onSubmit={handleSaveWindows} className="space-y-4 pt-2">
						<div className="grid gap-3 sm:grid-cols-2">
							{(
								[
									["krsStartDate", "Mulai isi KRS", true],
									["krsEndDate", "Akhir isi KRS", false],
									["krsReviewEndDate", "Akhir pemeriksaan PA", false],
									["krsRevisionEndDate", "Akhir perbaikan", false],
								] as const
							).map(([key, label, required]) => (
								<div key={key} className="space-y-1.5">
									<Label htmlFor={`win-${key}`}>{label}</Label>
									<Input
										id={`win-${key}`}
										type="date"
										value={windowsForm[key]}
										onChange={(e) =>
											setWindowsForm({ ...windowsForm, [key]: e.target.value })
										}
										required={required}
										className="h-11"
									/>
								</div>
							))}
						</div>
						<DialogFooter className="pt-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => setWindowsTerm(null)}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={isSavingWindows}
								className={primaryBtn}
							>
								{isSavingWindows ? "Menyimpan..." : "Simpan masa KRS"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* Pergantian Semester */}
			<Dialog open={isRolloverOpen} onOpenChange={setIsRolloverOpen}>
				<DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Pergantian Semester</DialogTitle>
						<DialogDescription>
							Menutup {activeTerm?.name}, mengunci nilai & KHS-nya, lalu
							menaikkan mahasiswa aktif ke semester berikutnya.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 pt-2">
						<div className="space-y-1.5">
							<Label>Periode tujuan (semester baru)</Label>
							<Select
								value={targetTermId}
								onValueChange={(val) => {
									setTargetTermId(val || "");
									setRolloverPreview(null);
								}}
							>
								<SelectTrigger className="h-11">
									<SelectValue placeholder="Pilih periode tujuan">
										{selectedTargetTerm
											? `${selectedTargetTerm.name} · ${selectedTargetTerm.academicYear} · ${selectedTargetTerm.semesterType}`
											: "Pilih periode tujuan"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{terms
										.filter(
											(t) => t.id !== activeTerm?.id && t.status !== "ditutup",
										)
										.map((t) => (
											<SelectItem key={t.id} value={t.id.toString()}>
												{t.name} · {formatDate(t.startDate)} –{" "}
												{formatDate(t.endDate)}
											</SelectItem>
										))}
								</SelectContent>
							</Select>
							{selectedTargetTerm && (
								<dl className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
									<dt className="font-semibold text-slate-900">
										Detail Periode Tujuan Terpilih:
									</dt>
									<dd className="mt-1 capitalize">
										{selectedTargetTerm.name} ·{" "}
										{selectedTargetTerm.academicYear} ·{" "}
										{selectedTargetTerm.semesterType} ·{" "}
										{formatDate(selectedTargetTerm.startDate)} –{" "}
										{formatDate(selectedTargetTerm.endDate)}
									</dd>
								</dl>
							)}
						</div>

						{targetTermId && !rolloverPreview && (
							<Button
								type="button"
								onClick={handleLoadRolloverPreview}
								disabled={isLoadingPreview}
								variant="outline"
								className="h-11 w-full"
							>
								{isLoadingPreview ? "Memuat pratinjau..." : "Lihat pratinjau"}
							</Button>
						)}

						{rolloverPreview && (
							<div className="space-y-3">
								<p className="text-sm text-slate-700">
									<span className="text-2xl font-bold text-slate-900 tabular-nums">
										{rolloverPreview.totalStudentsToPromote}
									</span>{" "}
									mahasiswa akan naik dari{" "}
									<strong>{rolloverPreview.sourceTerm?.name}</strong> ke{" "}
									<strong>{rolloverPreview.targetTerm?.name}</strong>.
								</p>
								<ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
									{Object.entries(rolloverPreview.promotionSummary || {}).map(
										([key, item]: any) => (
											<li
												key={key}
												className="flex justify-between px-3 py-2 text-sm"
											>
												<span className="text-slate-600">{key}</span>
												<span className="font-medium tabular-nums">
													{item.count} mhs
												</span>
											</li>
										),
									)}
								</ul>
								{rolloverPreview.unassignedGradesCount > 0 && (
									<p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
										Masih ada {rolloverPreview.unassignedGradesCount} nilai
										kosong. Nilai ini ikut terkunci saat semester ditutup.
									</p>
								)}
								<DialogFooter className="gap-2">
									<Button
										type="button"
										variant="outline"
										onClick={() => setRolloverPreview(null)}
										disabled={isExecutingRollover}
										className="h-11"
									>
										Ulangi pilihan
									</Button>
									<Button
										type="button"
										onClick={() => setIsConfirmRolloverOpen(true)}
										disabled={isExecutingRollover}
										className={primaryBtn}
									>
										Jalankan pergantian
									</Button>
								</DialogFooter>
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>

			{/* Buka kunci nilai periode tertutup (AKD-163) */}
			<Dialog
				open={reopenTermId !== null}
				onOpenChange={(open) => !open && setReopenTermId(null)}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Buka kunci nilai sementara</DialogTitle>
						<DialogDescription>
							Untuk nilai susulan dosen. Alasan wajib ditulis dan tercatat di
							sistem. Pasang kunci kembali setelah selesai.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3 pt-2">
						<Label htmlFor="reopenReason">Alasan *</Label>
						<Textarea
							id="reopenReason"
							placeholder="Contoh: dosen X terlambat mengisi nilai UAS mata kuliah Y"
							value={reopenReason}
							onChange={(e) => setReopenReason(e.target.value)}
							rows={3}
						/>
						<DialogFooter className="pt-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={() => setReopenTermId(null)}
								className="h-11"
							>
								Batal
							</Button>
							<Button
								type="button"
								disabled={isReopening || !reopenReason.trim()}
								onClick={handleReopenTerm}
								className={primaryBtn}
							>
								{isReopening ? "Membuka..." : "Buka kunci"}
							</Button>
						</DialogFooter>
					</div>
				</DialogContent>
			</Dialog>

			{/* Konfirmasi aktivasi periode */}
			<AlertDialog
				open={termToActivate !== null}
				onOpenChange={(open) => !open && setTermToActivate(null)}
			>
				<AlertDialogContent className="max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle>Aktifkan Periode Akademik?</AlertDialogTitle>
						<AlertDialogDescription>
							{termToActivate?.name} akan diaktifkan. Periode yang sedang aktif
							dinonaktifkan otomatis.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isActivating}>Batal</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleConfirmActivateTerm}
							disabled={isActivating}
							className="bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
						>
							{isActivating ? "Mengaktifkan..." : "Ya, aktifkan"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Konfirmasi pergantian semester */}
			<AlertDialog
				open={isConfirmRolloverOpen}
				onOpenChange={setIsConfirmRolloverOpen}
			>
				<AlertDialogContent className="max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle>Konfirmasi Pergantian Semester</AlertDialogTitle>
						<AlertDialogDescription>
							{activeTerm?.name} akan ditutup dan nilainya terkunci permanen.
							Mahasiswa aktif naik ke semester berikutnya di{" "}
							{selectedTargetTerm?.name}.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isExecutingRollover}>
							Kembali
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleExecuteRollover}
							disabled={isExecutingRollover}
							className="bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
						>
							{isExecutingRollover ? "Menjalankan..." : "Ya, jalankan"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
