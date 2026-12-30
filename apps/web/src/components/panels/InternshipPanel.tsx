"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
import { useRealtime } from "@/hooks/useRealtime";
import { useStudentDetail } from "@/hooks/useStudentsList";
import { api } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { formatDeviceDateTime } from "@/utils/format";
import {
	getAgencyPaymentReminders,
	getInternshipAccRequirements,
} from "@/utils/panel-logic";
import { TabDanaTalangan } from "./magang/TabDanaTalangan";
import { TabDokumen } from "./magang/TabDokumen";
import { TabKhsTranskrip } from "./magang/TabKhsTranskrip";
import { TabPenempatan } from "./magang/TabPenempatan";
import { TabPraPaspor } from "./magang/TabPraPaspor";
import { TabSyaratAkhir } from "./magang/TabSyaratAkhir";

interface InternshipData {
	// Pra-Paspor
	praPasporPasFoto?: boolean;
	praPasporKtm?: boolean;
	praPasporKtp?: boolean;
	praPasporKk?: boolean;
	praPasporAktaKelahiran?: boolean;
	praPasporSuratIzinOrtu?: boolean;
	praPasporSl21?: boolean;
	praPasporSkma?: boolean;
	praPasporLos?: boolean;
	praPasporRekomendasiDisdik?: boolean;
	praPasporKhs?: boolean;
	praPasporKrs?: boolean;
	praPasporTranskrip?: boolean;
	praPasporIjazah?: boolean;
	praPasporGapYear?: boolean;
	praPasporPddikti?: boolean;
	praPasporCv?: boolean;

	passportReady: boolean;
	passportNo: string | null;
	passportExp: string | null;
	interviewReady: boolean;
	interviewDate: string | null;
	interviewResult: string | null;
	mouReady?: boolean;
	mouDate?: string | null;
	mouNotes?: string | null;
	loaReady?: boolean;
	loaConfirmed: boolean;
	loaDate: string | null;
	contractReady: boolean;
	contractDate: string | null;
	suhanReady?: boolean;
	suhanNo?: string | null;
	suhanDate?: string | null;
	suhanNotes?: string | null;
	moaReady?: boolean;
	moaDate?: string | null;
	moaNotes?: string | null;
	mcuReady: boolean;
	mcuPlace: string | null;
	mcuDate: string | null;
	mcuResult: string | null;
	visaReady: boolean;
	visaType: string | null;
	visaStatus: string | null;
	visaNo: string | null;
	ticketReady: boolean;
	ticketAirline: string | null;
	ticketDate: string | null;
	ticketFlight: string | null;
	pdtReady?: boolean;
	pdtDate?: string | null;
	pdtEndDate?: string | null;
	pdtPlace?: string | null;
	asesmenReady?: boolean;
	asesmenDate?: string | null;
	asesmenResult?: string | null;
	asesmenNotes?: string | null;
	asesmenPernyataanReady?: boolean;
	asuransiBtnBpjsReady?: boolean;
	asuransiBtnBpjsNo?: string | null;
	asuransiBtnBpjsDate?: string | null;
	asuransiPenempatanReady?: boolean;
	asuransiPenempatanProvider?: string | null;
	asuransiPenempatanNo?: string | null;
	asuransiPenempatanDate?: string | null;
	ahliWarisNotes?: string | null;
	destinationCity: string | null;
	internshipDuration: string | null;
	internshipCompany: string | null;
	dokumentasiReady?: boolean;
	dokumentasiKeberangkatanLink: string | null;
	agenReady?: boolean;
	agenNegaraTujuan: string | null;
	agenPeminatan: string | null;
	mitraPenempatanNama?: string | null;

	// Ahli waris untuk santunan musibah (diisi di Tab Dokumen)
	ahliWarisNama?: string | null;
	ahliWarisHubungan?: string | null;
	ahliWarisNik?: string | null;
	ahliWarisPhone?: string | null;
	ahliWarisAlamat?: string | null;
	ahliWarisBank?: string | null;
	ahliWarisRekening?: string | null;
	ahliWarisAtasNama?: string | null;
	ahliWarisReady?: boolean;

	// Syarat Akhir
	logbookReady?: boolean;
	laporanAkhirReady?: boolean;
	videoDokumentasiReady?: boolean;
	videoDokumentasiLink?: string | null;

	danaTahap1Amount: number | null;
	danaTahap1Date: string | null;
	danaTahap1Notes: string | null;
	isDanaTahap1Disbursed: boolean;
	danaTahap2Amount: number | null;
	danaTahap2Date: string | null;
	danaTahap2Notes: string | null;
	isDanaTahap2Disbursed: boolean;
	notes: string | null;
	status: "AMAN" | "PERLU_PERHATIAN" | "TIDAK_AMAN";
	isAcc: boolean;
	accAt: string | null;
	accBy: { fullName: string } | null;
}

interface InternshipPanelProps {
	studentId: number;
	destinationCountry?: string | null;
	onUpdate: () => void;
}

export function InternshipPanel({
	studentId,
	destinationCountry,
	onUpdate,
}: InternshipPanelProps) {
	const { user } = useAuthStore();
	const isMagang = hasRole(
		user,
		"magang",
		"internship",
		"akademik",
		"superadmin",
	);
	// Hak ubah dan ACC sama dengan server: Akademik hanya melihat
	const canAcc = hasRole(user, "magang", "internship", "superadmin");
	const { data: studentDetail } = useStudentDetail(studentId);
	const [data, setData] = useState<InternshipData | null>(null);

	const studentRecord = studentDetail?.student as
		| {
				emergencyContactName?: string | null;
				emergencyContactRelation?: string | null;
				emergencyContactPhone?: string | null;
		  }
		| undefined;
	const firstParent = Array.isArray(studentDetail?.parents)
		? (
				studentDetail.parents as Array<{
					type?: string | null;
					name?: string | null;
					phone?: string | null;
				}>
			).find((p) => Boolean(p?.name))
		: undefined;
	const emergencyContact = studentRecord?.emergencyContactName
		? {
				name: studentRecord.emergencyContactName,
				relation: studentRecord.emergencyContactRelation || "Keluarga",
				phone: studentRecord.emergencyContactPhone || "",
			}
		: firstParent?.name
			? {
					name: firstParent.name,
					relation:
						firstParent.type === "ayah"
							? "Ayah"
							: firstParent.type === "ibu"
								? "Ibu"
								: "Wali",
					phone: firstParent.phone || "",
				}
			: null;

	const canEdit = canAcc;
	const canEditPostInternship = canAcc;

	const [isSaving, setIsSaving] = useState(false);
	const [loadingItem, setLoadingItem] = useState<string | null>(null);
	const [pmbPaymentData, setPmbPaymentData] = useState<any>(null);
	const [postInternshipDocs, setPostInternshipDocs] = useState<any[]>([]);

	const [passportClearance, setPassportClearance] = useState<any>(null);
	const [uploadedDocs, setUploadedDocs] = useState<any[]>([]);

	const [notes, setNotes] = useState(data?.notes || "");
	const [isLoaded, setIsLoaded] = useState(false);
	const [activeTab, setActiveTab] = useState<string | null>(null);
	const [prereq, setPrereq] = useState<{
		items: { key: string; label: string; ok: boolean }[];
		ok: boolean;
		missing: string[];
	} | null>(null);

	const searchParams = useSearchParams();
	const urlSubtab = searchParams?.get("subtab");
	const validSubtabs = [
		"pra-paspor",
		"khs-transkrip",
		"penempatan",
		"dokumen",
		"dana-talangan",
		"syarat-akhir",
	];
	const initialSubtab = validSubtabs.includes(urlSubtab || "")
		? urlSubtab!
		: "pra-paspor";
	const [activeSubtab, setActiveSubtab] = useState(initialSubtab);

	useEffect(() => {
		if (
			urlSubtab &&
			validSubtabs.includes(urlSubtab) &&
			urlSubtab !== activeSubtab
		) {
			setActiveSubtab(urlSubtab);
		}
	}, [urlSubtab]);

	const handleSubtabChange = (newVal: string) => {
		setActiveTab(newVal);
		setActiveSubtab(newVal);
		if (typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.searchParams.set("subtab", newVal);
			window.history.replaceState(null, "", url.toString());
		}
	};

	// Isian yang belum disimpan dan permintaan yang sedang berjalan: pemuatan
	// ulang tidak boleh menimpanya (lihat useRealtime di bawah)
	const hasLocalDraft = useRef(false);
	const notesDraft = useRef(false);
	const pendingSaves = useRef(0);
	const fetchSeq = useRef(0);
	const writeSeq = useRef(0);

	const trackSave = async <T,>(save: () => Promise<T>): Promise<T> => {
		pendingSaves.current++;
		writeSeq.current++;
		try {
			return await save();
		} finally {
			pendingSaves.current--;
		}
	};

	const fetchInternshipData = async () => {
		const seq = ++fetchSeq.current;
		const writesAtStart = writeSeq.current;
		const res = await api.students[studentId.toString()].internship.get();
		// Respons lama (ada pemuatan lebih baru atau simpan sesudah permintaan
		// ini dikirim) diabaikan agar centang tidak berbalik di layar
		const isStale =
			seq !== fetchSeq.current ||
			writesAtStart !== writeSeq.current ||
			pendingSaves.current > 0;
		if (res.data?.success && res.data.data && !isStale) {
			const fetchedData = res.data.data as unknown as InternshipData;
			if (!hasLocalDraft.current) setData(fetchedData);
			if (!notesDraft.current) setNotes(fetchedData.notes || "");
		}

		// Prasyarat Magang (sumber: server, aturan yang sama dengan validasi ACC)
		try {
			const preRes =
				await api.students[studentId.toString()].internship.prerequisites.get();
			if (preRes.data?.success) setPrereq(preRes.data.data);
		} catch (e) {
			console.error("Failed to fetch magang prerequisites", e);
		}

		const pcRes =
			await api.students[studentId.toString()]["passport-clearance"].get();
		if (pcRes.data?.success) {
			setPassportClearance(pcRes.data);
		}

		// Fetch PMB context for Dana Talangan
		try {
			const pmbRes = await api.students[studentId.toString()].pmb.get();
			if (pmbRes.data?.success) {
				setPmbPaymentData((pmbRes.data.data as any)?.paymentPlan || null);
			}
		} catch (e) {
			console.error("Failed to fetch PMB data in Internship Panel", e);
		}

		// Fetch magang documents
		try {
			const docsRes =
				await api.students[studentId.toString()].magang.documents.get();
			if (docsRes.data?.success) {
				setUploadedDocs(docsRes.data.data as any[]);
			}
		} catch (e) {
			console.error("Failed to fetch magang documents", e);
		}

		// Fetch Post Internship Docs
		try {
			const postRes =
				await api.students[studentId.toString()][
					"post-internship"
				].documents.get();
			if (postRes.data?.success) {
				setPostInternshipDocs(postRes.data.data as any[]);
			}
		} catch (e) {
			console.error("Failed to fetch post internship docs", e);
		}
		setIsLoaded(true);
	};

	useEffect(() => {
		fetchInternshipData();
	}, [studentId]);

	// Prasyarat membaca ACC PMB, CRM, Akademik dan pembayaran Finance; Magang
	// sendiri bisa diubah staf lain
	useRealtime(fetchInternshipData, {
		studentId,
		topics: ["pmb", "crm", "academic", "finance", "internship", "student"],
	});

	const handleLocalChange = (field: any, value: any) => {
		if (!canEdit) return;
		hasLocalDraft.current = true;
		setData((prev) =>
			prev ? ({ ...prev, [field]: value } as InternshipData) : null,
		);
	};

	/**
	 * Simpan satu field. `value` diisi pemanggil agar nilainya diambil dari event
	 * (bukan dari state closure yang bisa tertinggal satu ketukan).
	 */
	const handleBlurField = async (field: any, value?: unknown) => {
		if (!canEdit || !data) return;
		setIsSaving(true);
		const payload = value !== undefined ? value : (data as any)[field];
		const { error } = await trackSave(() =>
			api.students[studentId.toString()].internship.patch({
				[field]: payload,
			}),
		);
		if (!error) hasLocalDraft.current = false;
		if (error) {
			toast.error("Gagal menyimpan perubahan");
		} else {
			toast.success("Perubahan data berhasil disimpan");
			onUpdate();
		}
		setIsSaving(false);
	};

	/** Simpan beberapa field sekaligus dalam satu permintaan (form Detail Penempatan). */
	const handleSaveFields = async (patch: Record<string, unknown>) => {
		if (!canEdit || !data) return false;
		setIsSaving(true);
		const { error } = await trackSave(() =>
			api.students[studentId.toString()].internship.patch(patch as any),
		);
		if (!error) hasLocalDraft.current = false;
		setIsSaving(false);
		if (error) {
			toast.error("Gagal menyimpan perubahan");
			return false;
		}
		toast.success("Detail penempatan berhasil disimpan");
		onUpdate();
		return true;
	};

	const handleToggleField = async (field: any, value: any) => {
		if (!canEdit) return;
		setLoadingItem(field);
		const prevVal = data ? (data as any)[field] : undefined;

		// Optimistic update (cerminkan pasangan legacy lokal tanpa kirim PATCH ganda)
		setData((prev) => {
			if (!prev) return null;
			const next = { ...prev, [field]: value } as InternshipData;
			if (field === "praPasporSkma") next.praPasporLos = Boolean(value);
			if (field === "mouReady") next.moaReady = Boolean(value);
			if (field === "asesmenReady") next.pdtReady = Boolean(value);
			return next;
		});

		const { error } = await trackSave(() =>
			api.students[studentId.toString()].internship.patch({
				[field]: value,
			}),
		);

		if (error) {
			setData((prev) =>
				prev ? ({ ...prev, [field]: prevVal } as InternshipData) : null,
			);
			toast.error("Gagal memperbarui status checklist");
		} else {
			toast.success("Status checklist berhasil disimpan");
			onUpdate();
		}
		setLoadingItem(null);
	};

	const handleSaveNotes = async () => {
		if (!canEdit) return;
		setIsSaving(true);
		const { error } = await trackSave(() =>
			api.students[studentId.toString()].internship.patch({ notes }),
		);
		if (error) {
			toast.error("Gagal menyimpan catatan");
		} else {
			notesDraft.current = false;
			toast.success("Catatan internal magang berhasil disimpan");
			await fetchInternshipData();
			onUpdate();
		}
		setIsSaving(false);
	};

	const handleAcc = async () => {
		setIsSaving(true);
		try {
			const res =
				await api.students[studentId.toString()].internship.acc.post();
			if (res.error || !res.data?.success) {
				toast.error(
					(res.data as any)?.message ||
						(res.error as any)?.value?.message ||
						"Gagal memberikan ACC Magang",
				);
			} else {
				toast.success("Status ACC Magang berhasil disetujui");
				await fetchInternshipData();
				onUpdate();
			}
		} catch (err: any) {
			toast.error(err.message || "Gagal memberikan ACC Magang");
		}
		setIsSaving(false);
	};

	const handleCancelAcc = async () => {
		setIsSaving(true);
		try {
			const res =
				await api.students[studentId.toString()].internship.acc.delete();
			if (res.error || !res.data?.success) {
				toast.error(
					(res.data as any)?.message ||
						(res.error as any)?.value?.message ||
						"Gagal membatalkan ACC Magang",
				);
			} else {
				toast.success("Status ACC Magang berhasil dibatalkan");
				await fetchInternshipData();
				onUpdate();
			}
		} catch (err: any) {
			toast.error(err.message || "Gagal membatalkan ACC Magang");
		}
		setIsSaving(false);
	};

	// Syarat ACC per grup (aturan sama dengan getInternshipChecks di server)
	const req = getInternshipAccRequirements(
		data as unknown as Record<string, unknown>,
		Boolean(passportClearance?.isGapYear),
		destinationCountry,
	);
	const isAcc = Boolean(data?.isAcc);
	const agencyReminders = getAgencyPaymentReminders(
		data as unknown as Record<string, unknown>,
		destinationCountry,
	);
	const accByName = data?.accBy?.fullName || "Tim Magang";

	const prereqOk = Boolean(prereq?.ok);
	const nextStep = !isLoaded
		? "Memuat syarat ACC..."
		: !prereqOk
			? "Prasyarat belum terpenuhi"
			: !req.praPaspor.ok
				? "Lengkapi Pra-Paspor"
				: "Lengkapi Dokumen Keberangkatan";

	// Tab pertama yang belum lengkap dibuka otomatis (pra-keberangkatan)
	const defaultTab = !req.praPaspor.ok
		? "pra-paspor"
		: !req.dokumen.ok
			? "dokumen"
			: "pra-paspor";

	const accButton = (extraClass = "") => (
		<Button
			onClick={handleAcc}
			disabled={!req.ok || !prereqOk || isSaving || !isLoaded}
			className={`h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold ${extraClass}`}
		>
			{isSaving
				? "Memproses..."
				: req.ok && prereqOk
					? "Beri ACC Magang"
					: nextStep}
		</Button>
	);

	const requirementRows: Array<{
		key: string;
		label: string;
		ok: boolean;
		optional?: boolean;
		detail: string;
	}> = [
		{
			key: "pra-paspor",
			label: "Pra-Paspor",
			ok: req.praPaspor.ok,
			detail: `${req.praPaspor.done}/${req.praPaspor.total} berkas wajib`,
		},
		{
			key: "dokumen",
			label: "Dokumen Keberangkatan",
			ok: req.dokumen.ok,
			detail: `${req.dokumen.done}/${req.dokumen.total} dokumen`,
		},
	];
	// Berkas kepulangan = penanda magang selesai, bukan syarat ACC (siap berangkat)
	const isInternshipFinished = req.syaratAkhir.ok;

	// Ponsel: titik status (hemat ruang); tablet/desktop: badge teks
	const tabBadge = (ok: boolean, text: string) => (
		<>
			<span
				aria-hidden="true"
				className={`size-2 shrink-0 rounded-full sm:hidden ${ok ? "bg-emerald-500" : "bg-amber-500"}`}
			/>
			<span
				aria-hidden="true"
				className={`hidden sm:inline-flex ml-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}
			>
				{text}
			</span>
			<span className="sr-only">
				{ok ? "(lengkap)" : `(belum lengkap: ${text})`}
			</span>
		</>
	);

	const tabClass =
		"min-h-11 h-auto min-w-0 2xl:flex-none gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-1.5 sm:px-4 py-2 text-center text-[13px] sm:text-sm font-semibold text-slate-600 hover:bg-white/70 hover:text-slate-900 data-active:border-slate-200 data-active:bg-white data-active:text-[#0517B0] data-active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40";

	// Label pendek di bawah lg agar 6 tab muat dalam grid 3 kolom
	const tabLabel = (short: string, full: string) => (
		<>
			<span className="lg:hidden">{short}</span>
			<span className="hidden lg:inline">{full}</span>
		</>
	);

	return (
		<div className="space-y-6">
			{/* Prasyarat Magang belum terpenuhi: data tetap bisa diisi, ACC dikunci */}
			{prereq && !prereq.ok && !isAcc && (
				<section
					role="status"
					className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:px-6"
				>
					<h2 className="text-sm font-bold text-amber-900">
						Mahasiswa belum memenuhi prasyarat Magang
					</h2>
					<p className="mt-0.5 text-sm text-amber-900">
						Berkas tetap bisa dilengkapi, tetapi ACC Magang baru bisa diberikan
						setelah semua prasyarat terpenuhi.
					</p>
					<ul className="mt-2 flex flex-wrap gap-2">
						{prereq.items.map((it) => (
							<li
								key={it.key}
								className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
									it.ok
										? "border-emerald-200 bg-white text-emerald-800"
										: "border-amber-300 bg-white text-amber-900"
								}`}
							>
								<span aria-hidden="true">{it.ok ? "✓" : "✗"}</span>
								{it.label}
								<span className="sr-only">
									{it.ok ? "terpenuhi" : "belum terpenuhi"}
								</span>
							</li>
						))}
					</ul>
				</section>
			)}

			{/* Ringkasan: syarat ACC per grup + satu aksi utama */}
			<section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 sm:p-6">
				<div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
					<div className="min-w-0 flex-1">
						<h2 className="text-base font-bold text-slate-900">
							Syarat ACC Magang
						</h2>
						<p className="mt-0.5 text-sm text-slate-700">
							{isAcc ? (
								<>
									<span className="font-semibold text-emerald-700">
										Sudah ACC
									</span>{" "}
									oleh {accByName}
									{data?.accAt ? ` · ${formatDeviceDateTime(data.accAt)}` : ""}
								</>
							) : req.ok ? (
								"Semua syarat terpenuhi. Siap diberi ACC."
							) : (
								"ACC (siap berangkat) bisa diberikan setelah kedua kelompok di bawah lengkap."
							)}
						</p>
						<ul className="mt-3 grid gap-2 sm:grid-cols-2">
							{requirementRows.map((r) => (
								<li
									key={r.key}
									className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
										r.ok
											? "border-emerald-200 bg-emerald-50"
											: r.optional
												? "border-slate-200 bg-white/80"
												: "border-amber-200 bg-white"
									}`}
								>
									<span
										aria-hidden="true"
										className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
											r.ok
												? "bg-emerald-500 text-white"
												: r.optional
													? "bg-slate-100 text-slate-600"
													: "bg-amber-100 text-amber-700"
										}`}
									>
										{r.ok ? "✓" : r.optional ? "•" : "!"}
									</span>
									<span className="min-w-0">
										<span className="block text-sm font-semibold text-slate-900">
											{r.label}
											<span className="sr-only">
												{r.ok ? " (lengkap)" : " (belum lengkap)"}
											</span>
										</span>
										<span className="block text-xs text-slate-600">
											{r.detail}
										</span>
									</span>
								</li>
							))}
						</ul>
						<p className="mt-2 text-xs text-slate-600">
							Berkas kepulangan {req.syaratAkhir.done}/{req.syaratAkhir.total}
							{isInternshipFinished ? " — magang selesai" : ""}. Diisi setelah
							mahasiswa pulang dan tidak memengaruhi ACC keberangkatan.
						</p>
						{/* Pengingat termin pembayaran kampus ke agensi (tidak mengunci ACC) */}
						{agencyReminders.length > 0 && (
							<ul role="status" className="mt-3 space-y-1.5">
								{agencyReminders.map((r) => (
									<li
										key={r.key}
										className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
									>
										<span className="font-semibold">Pengingat agensi:</span>{" "}
										{r.text}
									</li>
								))}
							</ul>
						)}
					</div>

					{canAcc &&
						(isAcc ? (
							<AlertDialog>
								<AlertDialogTrigger
									render={
										<Button
											variant="outline"
											disabled={isSaving}
											className="h-11 border-slate-200 text-slate-700 text-sm font-semibold"
										/>
									}
								>
									Batalkan ACC
								</AlertDialogTrigger>
								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>
											Konfirmasi Pembatalan ACC Magang
										</AlertDialogTitle>
										<AlertDialogDescription>
											Apakah Anda yakin ingin membatalkan status ACC untuk panel
											Magang mahasiswa ini? Status mahasiswa akan kembali ke
											tahap evaluasi berkas.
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
						) : (
							<div className="hidden sm:block shrink-0">{accButton()}</div>
						))}
				</div>
			</section>

			{/* Sub-tab bergaya tombol segmen, urut sesuai alur magang */}
			<Tabs
				value={activeSubtab ?? activeTab ?? defaultTab}
				onValueChange={handleSubtabChange}
				className="w-full space-y-6"
			>
				<TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 2xl:inline-flex 2xl:w-auto">
					<TabsTrigger value="pra-paspor" className={tabClass}>
						Pra-Paspor
						{tabBadge(
							req.praPaspor.ok,
							`${req.praPaspor.done}/${req.praPaspor.total}`,
						)}
					</TabsTrigger>
					<TabsTrigger value="khs-transkrip" className={tabClass}>
						{tabLabel("Nilai", "Nilai Akademik")}
					</TabsTrigger>
					<TabsTrigger value="penempatan" className={tabClass}>
						Penempatan
					</TabsTrigger>
					<TabsTrigger value="dokumen" className={tabClass}>
						{tabLabel("Dokumen", "Dokumen Keberangkatan")}
						{tabBadge(
							req.dokumen.ok,
							`${req.dokumen.done}/${req.dokumen.total}`,
						)}
					</TabsTrigger>
					<TabsTrigger value="dana-talangan" className={tabClass}>
						{tabLabel("Pembayaran", "Pembayaran Lanjutan")}
						{agencyReminders.length > 0 &&
							tabBadge(false, `${agencyReminders.length} pengingat`)}
					</TabsTrigger>
					<TabsTrigger value="syarat-akhir" className={tabClass}>
						{tabLabel("Akhir", "Syarat Akhir")}
						{tabBadge(
							req.syaratAkhir.ok,
							`${req.syaratAkhir.done}/${req.syaratAkhir.total}`,
						)}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="pra-paspor">
					<TabPraPaspor
						studentId={studentId}
						data={data as unknown as Record<string, unknown>}
						passportClearance={passportClearance}
						canEdit={canEdit}
						loadingItem={loadingItem}
						handleToggleField={handleToggleField}
						fetchInternshipData={fetchInternshipData}
					/>
				</TabsContent>

				<TabsContent value="khs-transkrip">
					<TabKhsTranskrip studentId={studentId} />
				</TabsContent>

				<TabsContent value="penempatan">
					<TabPenempatan
						studentId={studentId}
						data={data as unknown as Record<string, unknown>}
						canEdit={canEdit}
						loadingItem={loadingItem}
						handleToggleField={handleToggleField}
						handleLocalChange={handleLocalChange}
						handleSaveFields={handleSaveFields}
						isSaving={isSaving}
						fetchInternshipData={fetchInternshipData}
					/>
				</TabsContent>

				<TabsContent value="dokumen">
					<TabDokumen
						studentId={studentId}
						data={data}
						destinationCountry={destinationCountry}
						canEdit={canEdit}
						loadingItem={loadingItem}
						handleToggleField={handleToggleField}
						handleLocalChange={handleLocalChange}
						handleBlurField={handleBlurField}
						handleSaveFields={handleSaveFields}
						onOpenPenempatan={() => setActiveTab("penempatan")}
						emergencyContact={emergencyContact}
						fetchInternshipData={fetchInternshipData}
						notes={notes}
						setNotes={(value: string) => {
							notesDraft.current = true;
							setNotes(value);
						}}
						handleSaveNotes={handleSaveNotes}
						isSaving={isSaving}
						interviewBlockedReason={
							prereq && !prereq.ok
								? `Wawancara baru bisa dicatat setelah prasyarat lengkap: ${prereq.missing.join(", ")}.`
								: null
						}
					/>
				</TabsContent>

				<TabsContent value="dana-talangan">
					<TabDanaTalangan
						studentId={studentId}
						data={data}
						pmbPaymentData={pmbPaymentData}
						canEdit={canEdit}
						handleToggleField={handleToggleField}
						handleLocalChange={handleLocalChange}
						handleBlurField={handleBlurField}
					/>
				</TabsContent>

				<TabsContent value="syarat-akhir">
					<TabSyaratAkhir
						studentId={studentId}
						data={data}
						postInternshipDocs={postInternshipDocs}
						canEditPostInternship={canEditPostInternship}
						loadingItem={loadingItem}
						setPostInternshipDocs={setPostInternshipDocs}
						handleToggleField={handleToggleField}
						handleLocalChange={handleLocalChange}
						handleBlurField={handleBlurField}
						fetchInternshipData={fetchInternshipData}
					/>
				</TabsContent>
			</Tabs>

			{/* Ponsel: aksi utama menempel di bawah, dalam jangkauan ibu jari */}
			{canAcc && !isAcc && (
				<div className="sm:hidden sticky bottom-0 z-20 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm">
					{accButton("w-full")}
				</div>
			)}
		</div>
	);
}
