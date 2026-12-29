"use client";

import {
	ArrowLeft,
	Calendar as CalendarIcon,
	ChevronRight,
	Download,
	Loader2,
	Search,
	X,
} from "lucide-react";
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
import {
	getDefaultCohortOption,
	getDynamicCohortOptions,
} from "@/lib/cohort-generator";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";

const DEFAULT_18_PERIODS = [
	{ title: "PKKMB", periodType: "pkkmb", orderIndex: 0 },
	{ title: "Beginning Class", periodType: "beginning_class", orderIndex: 1 },
	{ title: "Pertemuan Ke-1", periodType: "pertemuan", orderIndex: 2 },
	{ title: "Pertemuan Ke-2", periodType: "pertemuan", orderIndex: 3 },
	{ title: "Pertemuan Ke-3", periodType: "pertemuan", orderIndex: 4 },
	{ title: "Pertemuan Ke-4", periodType: "pertemuan", orderIndex: 5 },
	{ title: "Pertemuan Ke-5", periodType: "pertemuan", orderIndex: 6 },
	{ title: "Pertemuan Ke-6", periodType: "pertemuan", orderIndex: 7 },
	{ title: "Pertemuan Ke-7", periodType: "pertemuan", orderIndex: 8 },
	{ title: "Pertemuan Ke-8 (UTS)", periodType: "uts", orderIndex: 9 },
	{ title: "Pertemuan Ke-9", periodType: "pertemuan", orderIndex: 10 },
	{ title: "Pertemuan Ke-10", periodType: "pertemuan", orderIndex: 11 },
	{ title: "Pertemuan Ke-11", periodType: "pertemuan", orderIndex: 12 },
	{ title: "Pertemuan Ke-12", periodType: "pertemuan", orderIndex: 13 },
	{ title: "Pertemuan Ke-13", periodType: "pertemuan", orderIndex: 14 },
	{ title: "Pertemuan Ke-14", periodType: "pertemuan", orderIndex: 15 },
	{ title: "Pertemuan Ke-15", periodType: "pertemuan", orderIndex: 16 },
	{ title: "Pertemuan Ke-16 (UAS)", periodType: "uas", orderIndex: 17 },
];

function formatDateIndonesian(dateStr: string | null | undefined): string {
	if (!dateStr) return "-";
	try {
		const parts = dateStr.split("-");
		if (parts.length === 3) {
			const year = parseInt(parts[0], 10);
			const month = parseInt(parts[1], 10) - 1;
			const day = parseInt(parts[2], 10);
			const date = new Date(year, month, day);
			return new Intl.DateTimeFormat("id-ID", {
				day: "numeric",
				month: "long",
				year: "numeric",
			}).format(date);
		}
		const date = new Date(dateStr);
		if (Number.isNaN(date.getTime())) return dateStr;
		return new Intl.DateTimeFormat("id-ID", {
			day: "numeric",
			month: "long",
			year: "numeric",
		}).format(date);
	} catch {
		return dateStr;
	}
}

/** "1 Agu – 1 Des 2026"; satu tanggal ditulis lengkap. */
function formatDateRange(start?: string | null, end?: string | null): string {
	if (!start) return "-";
	if (!end || end === start) return formatDateIndonesian(start);
	const short = (d: string) =>
		new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
	return `${short(start)} – ${short(end)} ${new Date(end).getFullYear()}`;
}

export function KalenderAkademikDashboard() {
	const { user } = useAuthStore();
	const canEdit = user?.role === "superadmin" || user?.role === "akademik";

	const [view, setView] = useState<"list" | "create" | "detail">("list");
	const [selectedId, setSelectedId] = useState<number | null>(null);

	return (
		<div className="space-y-6">
			{view === "list" && (
				<ListCalendarView
					canEdit={canEdit}
					onViewDetail={(id) => {
						setSelectedId(id);
						setView("detail");
					}}
					onCreateNew={() => setView("create")}
				/>
			)}

			{view === "create" && (
				<CreateCalendarView
					onBack={() => setView("list")}
					onSuccess={() => setView("list")}
				/>
			)}

			{view === "detail" && selectedId && (
				<DetailCalendarView
					calendarId={selectedId}
					canEdit={canEdit}
					onBack={() => {
						setSelectedId(null);
						setView("list");
					}}
				/>
			)}
		</div>
	);
}

// -------------------------------------------------------------
// 1. LIST VIEW (Daftar Kalender Akademik)
// -------------------------------------------------------------
function ListCalendarView({
	canEdit,
	onViewDetail,
	onCreateNew,
}: {
	canEdit: boolean;
	onViewDetail: (id: number) => void;
	onCreateNew: () => void;
}) {
	const [calendars, setCalendars] = useState<any[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [deleteCalendarId, setDeleteCalendarId] = useState<number | null>(null);

	// Search & Filters State
	const [searchQuery, setSearchQuery] = useState("");
	const [cohortFilter, setCohortFilter] = useState("all");

	const fetchCalendars = async () => {
		setIsLoading(true);
		try {
			const { data, error } = await api["academic-calendars"].get({
				$query: { limit: "50" },
			});
			if (!error && data?.success && "data" in data) {
				setCalendars(data.data || []);
			}
		} catch (error) {
			toast.error("Gagal memuat daftar kalender");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchCalendars();
	}, []);

	const handleDeleteConfirm = async () => {
		if (!deleteCalendarId) return;
		try {
			const { error } =
				await api["academic-calendars"][deleteCalendarId.toString()].delete();
			if (!error) {
				toast.success("Kalender berhasil dihapus");
				fetchCalendars();
			} else {
				toast.error("Gagal menghapus kalender");
			}
		} catch (error) {
			toast.error("Gagal menghapus kalender");
		} finally {
			setDeleteCalendarId(null);
		}
	};

	// Available Cohort Options for Filter
	const availableCohorts = Array.from(
		new Set(calendars.map((c) => c.cohort?.toString()).filter(Boolean)),
	).sort((a, b) => Number(b) - Number(a));

	// Filtered Calendars List
	const filteredCalendars = calendars.filter((c) => {
		const matchesSearch =
			!searchQuery ||
			c.academicYear?.toLowerCase().includes(searchQuery.toLowerCase()) ||
			c.cohort?.toString().includes(searchQuery);

		const matchesCohort =
			cohortFilter === "all" || c.cohort?.toString() === cohortFilter;

		return matchesSearch && matchesCohort;
	});

	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
				<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
				<span className="text-xs font-medium text-slate-500">
					Memuat daftar kalender akademik...
				</span>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{/* Judul + 1 tombol utama */}
			<header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
						Kalender Akademik
					</h1>
					<p className="mt-0.5 text-sm text-slate-500">
						Jadwal 18 minggu, UTS, UAS, dan agenda tiap angkatan.
						{calendars.length > 0 &&
							` ${calendars.length} tahun ajaran · ${availableCohorts.length} angkatan.`}
					</p>
				</div>
				{canEdit && (
					<Button
						onClick={onCreateNew}
						className="h-11 w-full bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:w-auto"
					>
						Buat kalender baru
					</Button>
				)}
			</header>

			{/* Pencarian & daftar */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:p-6">
					<div className="relative w-full flex-1">
						<Search
							aria-hidden
							className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
						/>
						<Input
							placeholder="Cari tahun ajaran atau angkatan"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							className="h-11 border-slate-200 bg-white pl-10 pr-10 text-base sm:text-sm"
						/>
						{searchQuery && (
							<button
								type="button"
								onClick={() => setSearchQuery("")}
								aria-label="Hapus pencarian"
								className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600"
							>
								<X className="size-4" />
							</button>
						)}
					</div>

					<div className="flex w-full shrink-0 items-center gap-2 sm:w-64">
						<Select
							value={cohortFilter}
							onValueChange={(val) => setCohortFilter(val || "all")}
						>
							<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-base sm:text-sm">
								<SelectValue placeholder="Semua Angkatan">
									{cohortFilter === "all"
										? "Semua Angkatan"
										: `Angkatan ${cohortFilter}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Angkatan</SelectItem>
								{availableCohorts.map((cohort) => (
									<SelectItem key={cohort} value={cohort}>
										Angkatan {cohort}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						{(searchQuery || cohortFilter !== "all") && (
							<Button
								variant="ghost"
								onClick={() => {
									setSearchQuery("");
									setCohortFilter("all");
								}}
								className="h-11 shrink-0 px-3 text-sm text-slate-600 hover:text-slate-900"
							>
								Reset
							</Button>
						)}
					</div>
				</div>

				{filteredCalendars.length === 0 ? (
					<div className="px-4 py-12 text-center sm:px-6">
						<p className="text-sm font-medium text-slate-700">
							{calendars.length === 0
								? "Belum ada kalender akademik."
								: "Tidak ada kalender yang cocok."}
						</p>
						<p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
							{calendars.length === 0
								? "Buat kalender baru untuk mengatur jadwal semester."
								: "Ubah kata kunci atau reset filter angkatan."}
						</p>
					</div>
				) : (
					<ul className="divide-y divide-slate-100">
						{filteredCalendars.map((c) => (
							<li key={c.id} className="flex items-stretch">
								<button
									type="button"
									onClick={() => onViewDetail(c.id)}
									className="group flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-4 px-4 py-3 text-left outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30 sm:px-6"
								>
									<div className="min-w-0 flex-1">
										<p className="text-sm font-semibold text-slate-900">
											TA {c.academicYear}
										</p>
										<p className="mt-0.5 text-sm text-slate-500">
											Angkatan {c.cohort} ·{" "}
											{formatDateRange(c.startDate, c.endDate)}
										</p>
									</div>
									<span className="shrink-0 text-sm font-medium text-[#0517B0] group-hover:underline">
										Buka
									</span>
									<ChevronRight
										aria-hidden
										className="size-4 shrink-0 text-slate-400 group-hover:text-slate-700"
									/>
								</button>
								{canEdit && (
									<button
										type="button"
										onClick={() => setDeleteCalendarId(c.id)}
										aria-label={`Hapus kalender TA ${c.academicYear} angkatan ${c.cohort}`}
										className="shrink-0 border-l border-slate-100 px-4 text-sm font-medium text-rose-700 outline-none hover:bg-rose-50/60 hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-300 sm:px-5"
									>
										Hapus
									</button>
								)}
							</li>
						))}
					</ul>
				)}
			</section>

			{/* Confirm Delete Calendar AlertDialog */}
			<AlertDialog
				open={deleteCalendarId !== null}
				onOpenChange={(open) => !open && setDeleteCalendarId(null)}
			>
				<AlertDialogContent className="bg-white border-slate-200/90 rounded-2xl p-6 text-slate-800">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-bold text-slate-900">
							Hapus kalender?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-sm text-slate-500">
							Jadwal 18 minggu dan kegiatan tambahan di kalender ini ikut
							terhapus permanen.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="gap-2 pt-2">
						<AlertDialogCancel className="h-11 border-slate-200 text-slate-600 hover:bg-slate-50">
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDeleteConfirm}
							className="h-11 bg-rose-600 text-white hover:bg-rose-700"
						>
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

// -------------------------------------------------------------
// 2. CREATE VIEW (Form Tambah Kalender)
// -------------------------------------------------------------
function CreateCalendarView({
	onBack,
	onSuccess,
}: {
	onBack: () => void;
	onSuccess: () => void;
}) {
	// Angkatan & tahun ajaran mengikuti aturan yang sama dengan form pendaftaran.
	const cohortOptions = getDynamicCohortOptions();
	const defaultCohort = getDefaultCohortOption();
	const [form, setForm] = useState({
		academicYear: defaultCohort.academicYear,
		cohort: String(defaultCohort.cohort),
		startDate: "",
		endDate: "",
	});
	const [isSaving, setIsSaving] = useState(false);

	const [existingCalendars, setExistingCalendars] = useState<
		{ academicYear?: string; cohort?: number | string }[]
	>([]);

	useEffect(() => {
		let cancelled = false;
		api["academic-calendars"]
			.get({ $query: { limit: "50" } })
			.then(({ data }) => {
				if (!cancelled && (data as any)?.success) {
					setExistingCalendars((data as any).data ?? []);
				}
			})
			.catch(() => {
				// Hanya untuk peringatan kalender ganda; boleh gagal diam-diam.
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const isDuplicate =
		!!form.academicYear &&
		!!form.cohort &&
		existingCalendars.some(
			(c) =>
				c.academicYear === form.academicYear &&
				String(c.cohort) === form.cohort,
		);

	// Petunjuk rentang saja, tidak memblokir simpan.
	const rangeWeeks =
		form.startDate && form.endDate && form.startDate <= form.endDate
			? Math.floor(
					(new Date(form.endDate).getTime() -
						new Date(form.startDate).getTime()) /
						86400000 /
						7,
				)
			: null;

	const handleSave = async () => {
		if (
			!form.academicYear ||
			!form.cohort ||
			!form.startDate ||
			!form.endDate
		) {
			toast.error("Mohon lengkapi seluruh kolom isian");
			return;
		}

		if (new Date(form.startDate) > new Date(form.endDate)) {
			toast.error("Tanggal selesai harus setelah tanggal mulai");
			return;
		}

		setIsSaving(true);
		try {
			const { error } = await api["academic-calendars"].post(form);
			if (!error) {
				toast.success("Kalender akademik berhasil dibuat!");
				onSuccess();
			} else {
				toast.error("Gagal membuat kalender");
			}
		} catch (error) {
			toast.error("Gagal membuat kalender");
		} finally {
			setIsSaving(false);
		}
	};

	const labelClass = "text-sm font-medium text-slate-700";
	const fieldClass = "h-11 w-full text-base sm:text-sm";
	const legendClass = "mb-3 text-sm font-semibold text-slate-900";

	return (
		<div className="w-full max-w-2xl space-y-6">
			<header>
				<button
					type="button"
					onClick={onBack}
					className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-slate-600 outline-none hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
				>
					<ArrowLeft aria-hidden className="size-4" />
					Kalender akademik
				</button>
				<h1 className="mt-1 text-xl font-semibold text-slate-900 sm:text-2xl">
					Buat kalender akademik
				</h1>
				<p className="mt-1 text-sm text-slate-500">Semua kolom wajib diisi.</p>
			</header>

			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="space-y-8">
					<fieldset>
						<legend className={legendClass}>Kelas</legend>
						<div className="min-w-0 space-y-1.5">
							<Label htmlFor="calendar-cohort" className={labelClass}>
								Angkatan & tahun ajaran
							</Label>
							<Select
								required
								value={
									form.cohort && form.academicYear
										? `${form.cohort}|${form.academicYear}`
										: ""
								}
								onValueChange={(val) => {
									const [cohort, academicYear] = (val || "").split("|");
									setForm({
										...form,
										cohort: cohort || "",
										academicYear: academicYear || "",
									});
								}}
							>
								<SelectTrigger id="calendar-cohort" className={fieldClass}>
									<SelectValue placeholder="Pilih angkatan & tahun ajaran">
										{cohortOptions.find(
											(o) =>
												String(o.cohort) === form.cohort &&
												o.academicYear === form.academicYear,
										)?.label ?? "Pilih angkatan & tahun ajaran"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{cohortOptions.map((opt) => (
										<SelectItem
											key={opt.cohort}
											value={`${opt.cohort}|${opt.academicYear}`}
										>
											{opt.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						{isDuplicate && (
							<p aria-live="polite" className="mt-3 text-sm text-amber-700">
								Kalender untuk pilihan ini sudah ada.
							</p>
						)}
					</fieldset>

					<fieldset>
						<legend className={legendClass}>Rentang semester</legend>
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="min-w-0 space-y-1.5">
								<Label htmlFor="calendar-start" className={labelClass}>
									Tanggal mulai
								</Label>
								<Input
									id="calendar-start"
									type="date"
									required
									value={form.startDate}
									onChange={(e) =>
										setForm({ ...form, startDate: e.target.value })
									}
									className={fieldClass}
								/>
							</div>
							<div className="min-w-0 space-y-1.5">
								<Label htmlFor="calendar-end" className={labelClass}>
									Tanggal selesai
								</Label>
								<Input
									id="calendar-end"
									type="date"
									required
									value={form.endDate}
									onChange={(e) =>
										setForm({ ...form, endDate: e.target.value })
									}
									className={fieldClass}
								/>
							</div>
						</div>
						{rangeWeeks !== null && (
							<p
								aria-live="polite"
								className={cn(
									"mt-3 text-sm",
									rangeWeeks < 18 ? "text-amber-700" : "text-slate-500",
								)}
							>
								Rentang: {rangeWeeks} minggu
								{rangeWeeks < 18 && " · kurang dari 18 minggu"}
							</p>
						)}
					</fieldset>

					<details className="group">
						<summary className="-ml-2 inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm font-medium text-slate-700 outline-none hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 [&::-webkit-details-marker]:hidden">
							<ChevronRight
								aria-hidden
								className="size-4 text-slate-400 transition-transform group-open:rotate-90"
							/>
							Apa yang dibuat otomatis?
						</summary>
						<p className="mt-1 pl-6 text-sm leading-relaxed text-slate-500">
							18 minggu: PKKMB, Beginning Class, 14 pertemuan, UTS, dan UAS.
							Tanggal tiap minggu bisa diatur setelah kalender disimpan.
						</p>
					</details>
				</div>

				<div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<Button
						variant="ghost"
						onClick={onBack}
						className="h-11 text-slate-600 hover:text-slate-900"
					>
						Batal
					</Button>
					<Button
						onClick={handleSave}
						disabled={isSaving}
						className="h-11 w-full bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:w-auto"
					>
						{isSaving ? "Menyimpan…" : "Simpan kalender"}
					</Button>
				</div>
			</section>
		</div>
	);
}

// -------------------------------------------------------------
// 3. DETAIL VIEW (With Export PDF Feature)
// -------------------------------------------------------------
function DetailCalendarView({
	calendarId,
	canEdit,
	onBack,
}: {
	calendarId: number;
	canEdit: boolean;
	onBack: () => void;
}) {
	const [calendar, setCalendar] = useState<any>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isExporting, setIsExporting] = useState(false);

	// AKD-202: muat pustaka PDF di muka agar klik "Unduh PDF" langsung bekerja
	useEffect(() => {
		void import("html-to-image");
		void import("jspdf");
	}, []);

	// Modals State
	const [editPeriod, setEditPeriod] = useState<any>(null);
	const [isEventModalOpen, setIsEventModalOpen] = useState(false);
	const [deleteEventId, setDeleteEventId] = useState<number | null>(null);

	const fetchDetail = async () => {
		setIsLoading(true);
		try {
			const { data, error } =
				await api["academic-calendars"][calendarId.toString()].get();
			if (!error && data?.success && "data" in data) {
				setCalendar(data.data);
			}
		} catch (error) {
			toast.error("Gagal memuat detail kalender");
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchDetail();
	}, [calendarId]);

	const handleDeleteEventConfirm = async () => {
		if (!deleteEventId) return;
		try {
			const { error } =
				await api["academic-calendars"][calendarId.toString()].events[
					deleteEventId.toString()
				].delete();
			if (!error) {
				toast.success("Kegiatan berhasil dihapus");
				fetchDetail();
			} else {
				toast.error("Gagal menghapus kegiatan");
			}
		} catch {
			toast.error("Gagal menghapus kegiatan");
		} finally {
			setDeleteEventId(null);
		}
	};

	const handleExportPDF = async () => {
		if (!calendar) return;
		setIsExporting(true);
		try {
			const { toJpeg } = await import("html-to-image");
			const { default: jsPDF } = await import("jspdf");

			const element = document.getElementById("academic-calendar-pdf-template");
			if (!element) {
				toast.error("Template PDF tidak ditemukan");
				return;
			}

			// Render template temporarily
			element.style.display = "block";
			// AKD-202: JPEG + resolusi 1,5× (lebih cepat & berkas lebih kecil dari PNG 2×)
			const dataUrl = await toJpeg(element, { quality: 0.92, pixelRatio: 1.5 });
			element.style.display = "none";

			const pdf = new jsPDF({
				orientation: "portrait",
				unit: "mm",
				format: "a4",
			});

			const imgProps = pdf.getImageProperties(dataUrl);
			const pdfWidth = pdf.internal.pageSize.getWidth();
			const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
			const pageHeight = pdf.internal.pageSize.getHeight();

			let heightLeft = pdfHeight;
			let position = 0;

			pdf.addImage(
				dataUrl,
				"JPEG",
				0,
				position,
				pdfWidth,
				pdfHeight,
				undefined,
				"FAST",
			);
			heightLeft -= pageHeight;

			while (heightLeft > 0) {
				position = heightLeft - pdfHeight;
				pdf.addPage();
				pdf.addImage(
					dataUrl,
					"JPEG",
					0,
					position,
					pdfWidth,
					pdfHeight,
					undefined,
					"FAST",
				);
				heightLeft -= pageHeight;
			}

			pdf.save(
				`Kalender_Akademik_TA_${calendar.academicYear.replace("/", "-")}_Angkatan_${calendar.cohort}.pdf`,
			);
			toast.success("Kalender Akademik berhasil di-export ke PDF!");
		} catch (err) {
			console.error("Export PDF Error:", err);
			toast.error("Gagal men-generate PDF");
		} finally {
			setIsExporting(false);
		}
	};

	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
				<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
				<span className="text-xs font-medium text-slate-500">
					Memuat rincian kalender akademik...
				</span>
			</div>
		);
	}

	if (!calendar) {
		return (
			<div className="bg-white border border-slate-200/90 rounded-2xl p-12 text-center shadow-2xs">
				<CalendarIcon className="w-10 h-10 mx-auto mb-2 text-slate-300" />
				<h3 className="text-sm font-bold text-slate-700">
					Kalender tidak ditemukan
				</h3>
				<Button
					variant="outline"
					size="sm"
					onClick={onBack}
					className="mt-4 h-8.5 text-xs"
				>
					Kembali ke Daftar
				</Button>
			</div>
		);
	}

	// Build guaranteed 18 periods
	const existingPeriodsMap = new Map();
	(calendar.periods || []).forEach((p: any) => {
		existingPeriodsMap.set(p.title, p);
	});

	const displayedPeriods = DEFAULT_18_PERIODS.map((defItem) => {
		const foundInDb = existingPeriodsMap.get(defItem.title);
		if (foundInDb) return foundInDb;
		return {
			id: null,
			title: defItem.title,
			periodType: defItem.periodType,
			orderIndex: defItem.orderIndex,
			startDate: calendar.startDate,
			endDate: calendar.endDate,
			description: "",
		};
	});

	// Periode dibuat otomatis dengan rentang seluruh kalender; itu berarti
	// tanggal minggu tersebut belum diatur.
	const isUnset = (p: any) =>
		!p.id ||
		(p.startDate === calendar.startDate && p.endDate === calendar.endDate);

	const formatRange = formatDateRange;

	return (
		<div className="space-y-6">
			<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex min-w-0 items-center gap-2">
					<Button
						variant="ghost"
						size="icon"
						onClick={onBack}
						aria-label="Kembali ke daftar kalender"
						className="-ml-2 size-11 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
					>
						<ArrowLeft className="size-4" />
					</Button>
					<div className="min-w-0">
						<h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
							TA {calendar.academicYear} — Angkatan {calendar.cohort}
						</h1>
						<p className="mt-0.5 text-sm text-slate-500">
							{formatRange(calendar.startDate, calendar.endDate)} · 18 minggu
						</p>
					</div>
				</div>
				<Button
					onClick={handleExportPDF}
					disabled={isExporting}
					className="h-11 w-full gap-2 bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:w-auto"
				>
					{isExporting ? (
						<Loader2 aria-hidden className="size-4 animate-spin" />
					) : (
						<Download aria-hidden className="size-4" />
					)}
					{isExporting ? "Menyiapkan PDF…" : "Unduh PDF"}
				</Button>
			</header>

			<div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				{/* Jadwal 18 minggu */}
				<section
					aria-labelledby="kalender-jadwal"
					className="rounded-xl border border-slate-200 bg-white"
				>
					<div className="p-4 sm:p-6">
						<h2
							id="kalender-jadwal"
							className="text-base font-semibold text-slate-900"
						>
							Jadwal 18 minggu
						</h2>
						<p className="mt-0.5 text-sm text-slate-500">
							PKKMB, Beginning Class, 14 pertemuan, UTS, dan UAS. Jumlah
							pertemuan tiap mata kuliah diatur di Kurikulum.
						</p>
					</div>
					<ol className="divide-y divide-slate-100 border-t border-slate-100">
						{displayedPeriods.map((p: any, idx: number) => {
							const isExam = p.periodType === "uts" || p.periodType === "uas";
							const unset = isUnset(p);
							return (
								<li
									key={p.id || `default-${idx}`}
									className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50/60 sm:gap-4 sm:px-6"
								>
									<span className="w-6 shrink-0 pt-0.5 text-right text-sm tabular-nums text-slate-400">
										{idx + 1}
									</span>
									<div className="min-w-0 flex-1">
										<div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
											<p
												className={cn(
													"break-words text-sm text-slate-900",
													isExam ? "font-semibold" : "font-medium",
												)}
											>
												{p.title}
												{isExam && (
													<span className="font-normal text-slate-500">
														{" "}
														· ujian
													</span>
												)}
											</p>
											<p
												className={cn(
													"shrink-0 text-sm tabular-nums",
													unset ? "text-slate-400" : "text-slate-600",
												)}
											>
												{unset
													? "Tanggal belum diatur"
													: formatRange(p.startDate, p.endDate)}
											</p>
										</div>
										{p.description && (
											<p className="mt-1 text-sm text-slate-500">
												{p.description}
											</p>
										)}
									</div>
									{canEdit && (
										<button
											type="button"
											onClick={() => setEditPeriod(p)}
											aria-label={`Ubah ${p.title}`}
											className="-my-2 inline-flex min-h-11 shrink-0 items-center rounded-md px-1 text-sm font-medium text-[#0517B0] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 sm:my-0 sm:min-h-0"
										>
											Ubah
										</button>
									)}
								</li>
							);
						})}
					</ol>
				</section>

				{/* Kegiatan tambahan */}
				<section
					aria-labelledby="kalender-kegiatan"
					className="rounded-xl border border-slate-200 bg-white"
				>
					<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
						<div className="min-w-0">
							<h2
								id="kalender-kegiatan"
								className="text-base font-semibold text-slate-900"
							>
								Kegiatan tambahan
							</h2>
							<p className="mt-0.5 text-sm text-slate-500">
								Agenda di luar jadwal 18 minggu.
							</p>
						</div>
						{canEdit && (
							<Button
								onClick={() => setIsEventModalOpen(true)}
								className="h-11 w-full shrink-0 bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:w-auto"
							>
								Tambah acara
							</Button>
						)}
					</div>

					{!calendar.events?.length ? (
						<p className="border-t border-slate-100 px-4 py-8 text-center text-sm text-slate-500 sm:px-6">
							Belum ada kegiatan tambahan.
						</p>
					) : (
						<ul className="divide-y divide-slate-100 border-t border-slate-100">
							{calendar.events.map((e: any) => (
								<li
									key={e.id}
									className="flex items-start justify-between gap-4 px-4 py-4 sm:px-6"
								>
									<div className="min-w-0">
										<p className="break-words text-sm font-medium text-slate-900">
											{e.title}
										</p>
										<p className="mt-0.5 text-sm tabular-nums text-slate-500">
											{formatRange(e.startDate, e.endDate)}
										</p>
										{e.description && (
											<p className="mt-1 text-sm text-slate-600">
												{e.description}
											</p>
										)}
									</div>
									{canEdit && (
										<button
											type="button"
											onClick={() => setDeleteEventId(e.id)}
											aria-label={`Hapus ${e.title}`}
											className="-my-2 inline-flex min-h-11 shrink-0 items-center rounded-md px-1 text-sm font-medium text-rose-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-rose-300 sm:my-0 sm:min-h-0"
										>
											Hapus
										</button>
									)}
								</li>
							))}
						</ul>
					)}
				</section>
			</div>

			{/* HIDDEN PRINT/EXPORT TEMPLATE FOR PDF */}
			<div
				id="academic-calendar-pdf-template"
				style={{
					display: "none",
					width: "794px",
					background: "#ffffff",
					padding: "32px",
					fontFamily: "sans-serif",
				}}
			>
				{/* PDF Header */}
				<div
					style={{
						textAlign: "center",
						borderBottom: "2px solid #0517B0",
						paddingBottom: "16px",
						marginBottom: "20px",
					}}
				>
					<h2
						style={{
							fontSize: "14px",
							fontWeight: "bold",
							color: "#0517B0",
							textTransform: "uppercase",
							letterSpacing: "1px",
							margin: 0,
						}}
					>
						Nusadaya Academy
					</h2>
					<h1
						style={{
							fontSize: "22px",
							fontWeight: "800",
							color: "#0f172a",
							margin: "6px 0",
						}}
					>
						KALENDER AKADEMIK
					</h1>
					<p
						style={{
							fontSize: "13px",
							color: "#334155",
							margin: 0,
							fontWeight: "600",
						}}
					>
						Tahun Ajaran {calendar.academicYear} — Angkatan {calendar.cohort}
					</p>
					<p style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
						Rentang Waktu: {formatDateIndonesian(calendar.startDate)} s.d.{" "}
						{formatDateIndonesian(calendar.endDate)}
					</p>
				</div>

				{/* Section 1: 18 Weeks Schedule Table */}
				<div style={{ marginBottom: "24px" }}>
					<h3
						style={{
							fontSize: "13px",
							fontWeight: "bold",
							color: "#0f172a",
							marginBottom: "10px",
							borderLeft: "4px solid #0517B0",
							paddingLeft: "8px",
						}}
					>
						JADWAL MINGGU PERTEMUAN & UTS/UAS
					</h3>
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: "11px",
							color: "#1e293b",
						}}
					>
						<thead>
							<tr
								style={{
									background: "#f8fafc",
									textAlign: "left",
									color: "#475569",
								}}
							>
								<th
									style={{
										border: "1px solid #cbd5e1",
										padding: "8px 10px",
										width: "35px",
										textAlign: "center",
									}}
								>
									No
								</th>
								<th
									style={{
										border: "1px solid #cbd5e1",
										padding: "8px 10px",
										width: "180px",
									}}
								>
									Pertemuan / Agenda
								</th>
								<th
									style={{
										border: "1px solid #cbd5e1",
										padding: "8px 10px",
										width: "80px",
										textAlign: "center",
									}}
								>
									Jenis
								</th>
								<th
									style={{
										border: "1px solid #cbd5e1",
										padding: "8px 10px",
										width: "220px",
									}}
								>
									Tanggal / Rentang Tanggal
								</th>
								<th
									style={{ border: "1px solid #cbd5e1", padding: "8px 10px" }}
								>
									Deskripsi Khusus
								</th>
							</tr>
						</thead>
						<tbody>
							{displayedPeriods.map((p: any, idx: number) => {
								const isUtsUas =
									p.periodType === "uts" || p.periodType === "uas";
								return (
									<tr
										key={idx}
										style={{
											background: isUtsUas
												? "#fef3c7"
												: idx % 2 === 0
													? "#ffffff"
													: "#f8fafc",
										}}
									>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												textAlign: "center",
												fontWeight: "bold",
											}}
										>
											{idx + 1}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												fontWeight: isUtsUas ? "bold" : "600",
											}}
										>
											{p.title}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												textAlign: "center",
												textTransform: "uppercase",
												fontSize: "10px",
												fontWeight: "600",
											}}
										>
											{p.periodType}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
											}}
										>
											{p.startDate === p.endDate
												? formatDateIndonesian(p.startDate)
												: `${formatDateIndonesian(p.startDate)} s.d. ${formatDateIndonesian(p.endDate)}`}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												color: p.description ? "#0f172a" : "#94a3b8",
												fontStyle: p.description ? "normal" : "italic",
											}}
										>
											{p.description || "-"}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>

				{/* Section 2: Additional Events */}
				{calendar.events && calendar.events.length > 0 && (
					<div style={{ marginTop: "24px" }}>
						<h3
							style={{
								fontSize: "13px",
								fontWeight: "bold",
								color: "#0f172a",
								marginBottom: "10px",
								borderLeft: "4px solid #16a34a",
								paddingLeft: "8px",
							}}
						>
							KEGIATAN & ACARA TAMBAHAN
						</h3>
						<table
							style={{
								width: "100%",
								borderCollapse: "collapse",
								fontSize: "11px",
								color: "#1e293b",
							}}
						>
							<thead>
								<tr
									style={{
										background: "#f8fafc",
										textAlign: "left",
										color: "#475569",
									}}
								>
									<th
										style={{
											border: "1px solid #cbd5e1",
											padding: "8px 10px",
											width: "35px",
											textAlign: "center",
										}}
									>
										No
									</th>
									<th
										style={{
											border: "1px solid #cbd5e1",
											padding: "8px 10px",
											width: "200px",
										}}
									>
										Nama Kegiatan
									</th>
									<th
										style={{
											border: "1px solid #cbd5e1",
											padding: "8px 10px",
											width: "220px",
										}}
									>
										Tanggal Waktu
									</th>
									<th
										style={{ border: "1px solid #cbd5e1", padding: "8px 10px" }}
									>
										Deskripsi Lengkap
									</th>
								</tr>
							</thead>
							<tbody>
								{calendar.events.map((e: any, idx: number) => (
									<tr
										key={idx}
										style={{
											background: idx % 2 === 0 ? "#ffffff" : "#f8fafc",
										}}
									>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												textAlign: "center",
												fontWeight: "bold",
											}}
										>
											{idx + 1}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												fontWeight: "600",
											}}
										>
											{e.title}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
											}}
										>
											{formatDateIndonesian(e.startDate)}{" "}
											{e.endDate && e.endDate !== e.startDate
												? `s.d. ${formatDateIndonesian(e.endDate)}`
												: ""}
										</td>
										<td
											style={{
												border: "1px solid #cbd5e1",
												padding: "6px 10px",
												color: e.description ? "#0f172a" : "#94a3b8",
											}}
										>
											{e.description || "-"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}

				{/* PDF Footer */}
				<div
					style={{
						marginTop: "32px",
						paddingTop: "16px",
						borderTop: "1px solid #e2e8f0",
						display: "flex",
						justifyContent: "space-between",
						fontSize: "10px",
						color: "#94a3b8",
					}}
				>
					<span>
						Dicetak dari Sistem Dashboard Nusadaya — Kalender Akademik
					</span>
					<span>
						{new Date().toLocaleDateString("id-ID", {
							day: "numeric",
							month: "long",
							year: "numeric",
						})}
					</span>
				</div>
			</div>

			{/* Modal Edit Periode (Custom Deskripsi + Tanggal) */}
			{editPeriod && (
				<EditPeriodDialog
					calendarId={calendarId}
					period={editPeriod}
					onClose={() => setEditPeriod(null)}
					onSuccess={() => {
						setEditPeriod(null);
						fetchDetail();
					}}
				/>
			)}

			{/* Modal Tambah Event */}
			{isEventModalOpen && (
				<CreateEventDialog
					calendarId={calendarId}
					onClose={() => setIsEventModalOpen(false)}
					onSuccess={() => {
						setIsEventModalOpen(false);
						fetchDetail();
					}}
				/>
			)}

			{/* Confirm Delete Event AlertDialog */}
			<AlertDialog
				open={deleteEventId !== null}
				onOpenChange={(open) => !open && setDeleteEventId(null)}
			>
				<AlertDialogContent className="bg-white border-slate-200/90 rounded-2xl p-6 text-slate-800">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-bold text-slate-900">
							Hapus kegiatan?
						</AlertDialogTitle>
						<AlertDialogDescription className="text-sm text-slate-500">
							Kegiatan ini akan dihapus dari kalender.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="gap-2 pt-2">
						<AlertDialogCancel className="h-11 border-slate-200 text-slate-600 hover:bg-slate-50">
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDeleteEventConfirm}
							className="h-11 bg-rose-600 text-white hover:bg-rose-700"
						>
							Hapus
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

// -------------------------------------------------------------
// MODAL: Edit Periode (Custom Deskripsi + Tanggal)
// -------------------------------------------------------------
function EditPeriodDialog({
	calendarId,
	period,
	onClose,
	onSuccess,
}: {
	calendarId: number;
	period: any;
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [form, setForm] = useState({
		startDate: period.startDate,
		endDate: period.endDate,
		description: period.description || "",
	});
	const [isSaving, setIsSaving] = useState(false);

	const handleSave = async () => {
		setIsSaving(true);
		try {
			if (period.id) {
				const { error } = await api["academic-calendars"][
					calendarId.toString()
				].periods[period.id.toString()].patch({
					startDate: form.startDate,
					endDate: form.endDate,
					description: form.description,
				});
				if (!error) {
					toast.success("Periode berhasil diperbarui");
					onSuccess();
				} else {
					toast.error("Gagal memperbarui periode");
				}
			} else {
				const { error } = await api["academic-calendars"][
					calendarId.toString()
				].periods.post({
					title: period.title,
					periodType: period.periodType,
					startDate: form.startDate,
					endDate: form.endDate,
					description: form.description,
					orderIndex: period.orderIndex,
				});
				if (!error) {
					toast.success("Periode berhasil disimpan");
					onSuccess();
				} else {
					toast.error("Gagal menyimpan periode");
				}
			}
		} catch {
			toast.error("Gagal menyimpan periode");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md rounded-2xl p-6">
				<DialogHeader>
					<DialogTitle className="text-base font-semibold text-slate-900">
						Ubah {period.title}
					</DialogTitle>
				</DialogHeader>
				<div className="space-y-3.5 py-2">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Tanggal mulai
							</Label>
							<Input
								type="date"
								className="h-11 text-sm"
								value={form.startDate}
								onChange={(e) =>
									setForm({ ...form, startDate: e.target.value })
								}
							/>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Tanggal selesai
							</Label>
							<Input
								type="date"
								className="h-11 text-sm"
								value={form.endDate}
								onChange={(e) => setForm({ ...form, endDate: e.target.value })}
							/>
						</div>
					</div>
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Catatan (opsional)
						</Label>
						<Textarea
							placeholder="Masukkan detail khusus tentang agenda minggu ini..."
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
							rows={3}
							className="resize-none text-sm"
						/>
					</div>
				</div>
				<DialogFooter className="grid grid-cols-2 gap-2 pt-2 sm:flex">
					<Button
						variant="outline"
						onClick={onClose}
						disabled={isSaving}
						className="h-11"
					>
						Batal
					</Button>
					<Button
						onClick={handleSave}
						disabled={isSaving}
						className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
					>
						{isSaving ? "Menyimpan…" : "Simpan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

// -------------------------------------------------------------
// MODAL: Tambah Kegiatan (Acara Tambahan)
// -------------------------------------------------------------
function CreateEventDialog({
	calendarId,
	onClose,
	onSuccess,
}: {
	calendarId: number;
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [form, setForm] = useState({
		title: "",
		description: "",
		startDate: "",
		endDate: "",
	});
	const [isSaving, setIsSaving] = useState(false);

	const handleSave = async () => {
		if (!form.title || !form.startDate) {
			toast.error("Judul dan Tanggal mulai wajib diisi");
			return;
		}

		setIsSaving(true);
		try {
			const { error } = await api["academic-calendars"][
				calendarId.toString()
			].events.post({
				title: form.title,
				description: form.description,
				startDate: form.startDate,
				endDate: form.endDate || undefined,
			});
			if (!error) {
				toast.success("Kegiatan berhasil ditambahkan");
				onSuccess();
			} else {
				toast.error("Gagal menambah kegiatan");
			}
		} catch {
			toast.error("Gagal menambah kegiatan");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Dialog open={true} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md rounded-2xl p-6">
				<DialogHeader>
					<DialogTitle className="text-base font-semibold text-slate-900">
						Tambah kegiatan
					</DialogTitle>
				</DialogHeader>
				<div className="space-y-3.5 py-2">
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Nama kegiatan <span className="text-rose-600">*</span>
						</Label>
						<Input
							placeholder="Contoh: Seminar Nasional / Workshop Industri"
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
							className="h-11 text-sm"
						/>
					</div>
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Tanggal mulai <span className="text-rose-600">*</span>
							</Label>
							<Input
								type="date"
								value={form.startDate}
								onChange={(e) =>
									setForm({ ...form, startDate: e.target.value })
								}
								className="h-11 text-sm"
							/>
						</div>
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Tanggal selesai (opsional)
							</Label>
							<Input
								type="date"
								value={form.endDate}
								onChange={(e) => setForm({ ...form, endDate: e.target.value })}
								className="h-11 text-sm"
							/>
						</div>
					</div>
					<div className="space-y-1.5">
						<Label className="text-sm font-medium text-slate-700">
							Keterangan & lokasi (opsional)
						</Label>
						<Textarea
							placeholder="Detail acara, tempat pelaksanaan, atau pemateri..."
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
							rows={3}
							className="resize-none text-sm"
						/>
					</div>
				</div>
				<DialogFooter className="grid grid-cols-2 gap-2 pt-2 sm:flex">
					<Button
						variant="outline"
						onClick={onClose}
						disabled={isSaving}
						className="h-11"
					>
						Batal
					</Button>
					<Button
						onClick={handleSave}
						disabled={isSaving}
						className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
					>
						{isSaving ? "Menyimpan…" : "Simpan kegiatan"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
