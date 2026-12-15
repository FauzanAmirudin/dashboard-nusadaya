"use client";

import {
	AlertTriangle,
	CheckCircle,
	ChevronDown,
	Clock,
	Eye,
	Loader2,
	Trash2,
	XCircle,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { KehadiranPanel } from "@/components/panels/KehadiranPanel";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { api, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { openDocumentReview } from "@/utils/document-review";
import { formatDeviceDateTime } from "@/utils/format";
import type { AssessmentRecord } from "./akademik/assessment/AssessmentFormCard";
import { AssessmentFormCard } from "./akademik/assessment/AssessmentFormCard";
import { TabDataMahasiswa } from "./akademik/TabDataMahasiswa";
import { TabManajemenMahasiswa } from "./akademik/TabManajemenMahasiswa";
import { TabNilaiKhs } from "./akademik/TabNilaiKhs";

interface DocFile {
	id: number;
	name: string;
	url: string;
	type: string;
	isVerified: boolean;
	verifiedAt?: string | null;
	verifiedBy?: number | null;
	verifierName?: string | null;
}

interface AkademikPanelProps {
	studentId: number;
	studentData?: {
		nim?: string | null;
		studentStatus?: string | null;
		paId?: number | null;
		rombel?: string | null;
	};
	onUpdate: () => void;
	onProgressChange?: (completed: number, total: number) => void;
}

export function AkademikPanel({
	studentId,
	studentData,
	onUpdate,
	onProgressChange,
}: AkademikPanelProps) {
	const searchParams = useSearchParams();
	const subtabParam = searchParams.get("subtab");
	const tabParam = searchParams.get("tab");

	const { user, token } = useAuthStore();
	const isAkademikAdmin = hasRole(user, "akademik");
	const isSuperadmin = hasRole(user, "superadmin");
	const canEdit = isAkademikAdmin || isSuperadmin;

	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

	const [acadState, setAcadState] = useState<any>(null);
	const [showRequirements, setShowRequirements] = useState(false);
	const [accReq, setAccReq] = useState<{
		items: {
			key: string;
			label: string;
			auto: boolean;
			applicable: boolean;
			met: boolean;
			detail: string | null;
		}[];
		metCount: number;
		totalCount: number;
		allMet: boolean;
	} | null>(null);
	const [paState, setPaState] = useState<any>(null);
	const [documents, setDocuments] = useState<Record<string, DocFile[]>>({});
	const [isLoading, setIsLoading] = useState(true);
	const [activeTab, setActiveTab] = useState(() => {
		if (
			subtabParam === "nilai-khs" ||
			tabParam === "nilai-khs" ||
			subtabParam === "khs"
		)
			return "nilai-khs";
		if (subtabParam === "kehadiran" || tabParam === "kehadiran")
			return "kehadiran";
		if (subtabParam === "dokumen") return "dokumen";
		if (subtabParam === "assessment") return "assessment";
		return "data-mahasiswa";
	});
	const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
	const tabsListRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (subtabParam === "nilai-khs" || subtabParam === "khs") {
			setActiveTab("nilai-khs");
		} else if (subtabParam === "kehadiran") {
			setActiveTab("kehadiran");
		} else if (subtabParam === "dokumen") {
			setActiveTab("dokumen");
		} else if (subtabParam === "assessment") {
			setActiveTab("assessment");
		}
	}, [subtabParam]);

	// Ponsel/tablet: geser bar tab agar tab aktif terlihat (tanpa menggulir halaman)
	useEffect(() => {
		const list = tabsListRef.current;
		const active = list?.querySelector<HTMLElement>("[data-active]");
		if (!list || !active) return;
		list.scrollTo({
			left: active.offsetLeft - (list.clientWidth - active.clientWidth) / 2,
			behavior: "smooth",
		});
	}, [activeTab, isLoading]);

	const [isDeleteDocOpen, setIsDeleteDocOpen] = useState(false);
	const [selectedDocToDelete, setSelectedDocToDelete] = useState<number | null>(
		null,
	);
	const [isSavingNotes, setIsSavingNotes] = useState(false);

	const fetchAssessment = async () => {
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment`,
				{ headers: { Authorization: `Bearer ${getToken()}` } },
			);
			if (res.ok) {
				const json = await res.json();
				setAssessment(json.data?.assessment ?? null);
			}
		} catch (_) {}
	};

	const fetchAcademicData = async () => {
		try {
			const { data, error } =
				await api.students[studentId.toString()].academic.get();
			if (!error && data?.success) {
				setAcadState(data.data);
			}
			// AKD-143/146: 8 syarat ACC Akademik dari satu aturan di server
			const reqRes = await fetch(
				`${API_URL}/students/${studentId}/academic/acc-requirements`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
					cache: "no-store",
				},
			);
			const reqJson = await reqRes.json().catch(() => null);
			setAccReq(reqJson?.success ? reqJson.data : null);
		} catch (err) {
			console.error("Failed to fetch academic data", err);
		} finally {
			setIsLoading(false);
		}
	};

	// PA berada di bawah Akademik: dipakai untuk butir "Pendampingan Akademik (PA)"
	const fetchPaData = async () => {
		try {
			const res = await fetch(`${API_URL}/students/${studentId}/pa`, {
				headers: { Authorization: `Bearer ${getToken()}` },
			});
			if (res.ok) {
				const json = await res.json();
				// Respons GET /:id/pa bersarang: { data: { data: paData, ...logs } }
				setPaState(json.data?.data ?? null);
			}
		} catch (_) {}
	};

	const fetchDocuments = useCallback(async () => {
		try {
			const { data, error } =
				await api.students[studentId.toString()].academic.documents.get();
			if (!error && data?.success) {
				setDocuments(data.data as Record<string, DocFile[]>);
			}
		} catch (err) {
			console.error("Failed to fetch documents", err);
		}
	}, [studentId]);

	useEffect(() => {
		fetchAcademicData();
		fetchDocuments();
		fetchAssessment();
		fetchPaData();

		const handleAcademicSync = (e: any) => {
			if (!e?.detail?.studentId || e.detail.studentId === studentId) {
				fetchAcademicData();
			}
		};
		window.addEventListener("academic-data-updated", handleAcademicSync);

		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				if (
					msg.data?.type === "academic-data-updated" ||
					msg.data?.type === "course-updated"
				) {
					if (!msg.data?.studentId || msg.data?.studentId === studentId) {
						fetchAcademicData();
					}
				}
			};
		} catch {}

		return () => {
			window.removeEventListener("academic-data-updated", handleAcademicSync);
			if (bc) bc.close();
		};
	}, [studentId, fetchDocuments]);

	// Status perhitungan sekarang berdasarkan acadState langsung

	// PA tuntas = ketiga indikatornya terpenuhi; menyalakan satu butir progres Akademik
	const isPaAllDone = Boolean(
		paState?.counselingDone && paState?.mentalStable && paState?.disciplineGood,
	);

	const baseChecklist = [
		{
			id: "pddiktiInput",
			label: "Validasi Input PDDIKTI",
			desc: "Data akademik terdaftar di sistem PDDIKTI",
			checked: !!acadState?.pddiktiInput,
			auto: false,
			documentKey: "pddikti_input",
		},
		{
			id: "utsPassed",
			label: "Nilai UTS Lulus",
			desc: "Otomatis dari nilai UTS tiap mata kuliah (standar minimal 60)",
			checked: !!acadState?.utsPassed,
			auto: true,
			documentKey: "uts_passed",
		},
		{
			id: "uasPassed",
			label: "Nilai UAS Lulus",
			desc: "Otomatis dari nilai UAS tiap mata kuliah (standar minimal 60)",
			checked: !!acadState?.uasPassed,
			auto: true,
			documentKey: "uas_passed",
		},
		{
			id: "attitudeIndicator",
			label: "Indikator Sikap",
			desc: "Sikap dan etika dinilai baik oleh Dosen & PA",
			checked: !!acadState?.attitudeIndicator,
			auto: false,
			documentKey: "attitude_indicator",
		},
		{
			id: "assignmentsCompleted",
			label: "Penyelesaian Tugas",
			desc: "Tugas perkuliahan utama telah diselesaikan",
			checked: !!acadState?.assignmentsCompleted,
			auto: false,
			documentKey: "assignments_completed",
		},
		{
			id: "academicCommunication",
			label: "Komunikasi Akademik",
			desc: "Komunikasi mahasiswa dengan dosen/PA aktif",
			checked: !!acadState?.academicCommunication,
			auto: false,
			documentKey: "academic_communication",
		},
		{
			id: "assessmentCompleted",
			label: "Asesmen Pra-keberangkatan",
			desc: "Hasil asesmen kesiapan keberangkatan",
			checked: !!acadState?.assessmentCompleted,
			auto: false,
			documentKey: "pre_departure_assessment",
		},
		{
			id: "paCompleted",
			label: "Pendampingan Akademik (PA)",
			desc: "Otomatis saat Konseling, Mental Stabil & Disiplin Baik tuntas di Panel PA",
			checked: isPaAllDone,
			auto: true,
			documentKey: "pa_completed",
		},
	];

	const taiwanDocs = [
		{ id: "taiwanPasFotoChecked", label: "Pas Foto", key: "taiwan_pas_foto" },
		{ id: "taiwanCvChecked", label: "CV Akademik", key: "taiwan_cv" },
		{ id: "taiwanKtmChecked", label: "KTM", key: "taiwan_ktm" },
		{ id: "taiwanKhsChecked", label: "KHS", key: "taiwan_khs" },
		{
			id: "taiwanSl21Checked",
			label: "Statement Letter SL21",
			key: "taiwan_sl21",
		},
		{
			id: "taiwanAktifChecked",
			label: "Surat Mahasiswa Aktif",
			key: "taiwan_aktif",
		},
		{
			id: "taiwanGapYearChecked",
			label: "Surat Gap Year",
			key: "taiwan_gap_year",
		},
		{
			id: "taiwanPddiktiChecked",
			label: "NIM PD Dikti",
			key: "taiwan_pddikti",
		},
		{
			id: "taiwanPribadiChecked",
			label: "Dokumen Pribadi (KTP/KK)",
			key: "taiwan_pribadi",
		},
		{
			id: "taiwanLolChecked",
			label: "Letter of Offer (LoL)",
			key: "taiwan_lol",
		},
		{
			id: "taiwanLoaChecked",
			label: "Letter of Acceptance (LoA)",
			key: "taiwan_loa",
		},
		{
			id: "taiwanSuhhanChecked",
			label: "Dokumen Suhhan",
			key: "taiwan_suhhan",
		},
	];

	const checklist = [...baseChecklist];
	if (acadState?.taiwanCohort) {
		taiwanDocs.forEach((doc) => {
			let forceDisabled = false;
			if (doc.id === "taiwanLoaChecked")
				forceDisabled = !acadState?.taiwanLolChecked;
			if (doc.id === "taiwanSuhhanChecked")
				forceDisabled = !acadState?.taiwanLoaChecked;

			checklist.push({
				id: doc.id,
				label: `[Taiwan] ${doc.label}`,
				desc:
					"Syarat wajib dokumen kohort Taiwan" +
					(forceDisabled
						? ` (Terkunci: centang ${doc.id === "taiwanLoaChecked" ? "Letter of Offer (LoL)" : "Letter of Acceptance (LoA)"} dulu)`
						: ""),
				checked: acadState?.[doc.id] || false,
				auto: false,
				documentKey: doc.key,
				forceDisabled,
			} as any);
		});
	}

	// Progres & kesiapan ACC memakai 8 syarat ACC Akademik dari server (AKD-146),
	// sama dengan halaman Semua Mahasiswa & Dashboard Akademik.
	const completedCount = accReq
		? accReq.metCount
		: checklist.filter((item) => item.checked).length;
	const totalCount = accReq ? accReq.totalCount : checklist.length;
	const isReadyForProcess = accReq
		? accReq.allMet
		: completedCount === checklist.length;

	let statusBadge = (
		<Badge className="bg-rose-50 text-rose-600 border-rose-200">
			TIDAK AMAN
		</Badge>
	);
	if (isReadyForProcess) {
		statusBadge = (
			<Badge className="bg-emerald-50 text-emerald-600 border-emerald-200">
				AMAN
			</Badge>
		);
	} else if (completedCount >= Math.floor(totalCount / 2)) {
		statusBadge = (
			<Badge className="bg-amber-50 text-amber-600 border-amber-200">
				PERLU PERHATIAN
			</Badge>
		);
	}

	useEffect(() => {
		onProgressChange?.(completedCount, totalCount);
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("akademik-progress-sync", {
					detail: {
						studentId,
						completed: completedCount,
						total: totalCount,
					},
				}),
			);
			try {
				const ch = new BroadcastChannel("dashboard-realtime-sync");
				ch.postMessage({
					type: "akademik-progress-sync",
					studentId,
					completed: completedCount,
					total: totalCount,
				});
				ch.close();
			} catch {}
		}
	}, [studentId, completedCount, totalCount, onProgressChange]);

	const handleRefreshAcademic = async () => {
		await fetchAcademicData();
		await fetchDocuments();
		onUpdate();
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("student-updated", { detail: { studentId } }),
			);
			try {
				const ch = new BroadcastChannel("dashboard-realtime-sync");
				ch.postMessage({ type: "student-updated", studentId });
				ch.close();
			} catch {}
		}
	};

	const handleAcc = async () => {
		if (!isAkademikAdmin && !isSuperadmin) return;
		setIsSavingNotes(true);
		try {
			const { error } = await api.students[
				studentId.toString()
			].academic.acc.post({});
			if (!error) {
				toast.success("ACC Akademik berhasil dicatat");
				fetchAcademicData();
				onUpdate();
			} else {
				toast.error("Gagal memberikan ACC");
			}
		} catch {
			toast.error("Gagal memberikan ACC");
		} finally {
			setIsSavingNotes(false);
		}
	};

	const handleCancelAcc = async () => {
		if (!isAkademikAdmin && !isSuperadmin) return;
		setIsSavingNotes(true);
		try {
			const { error } =
				await api.students[studentId.toString()].academic.acc.delete();
			if (error) throw new Error("Gagal membatalkan ACC");
			toast.success("ACC Akademik berhasil dibatalkan");
			fetchAcademicData();
			onUpdate();
		} catch {
			toast.error("Gagal membatalkan ACC");
		} finally {
			setIsSavingNotes(false);
		}
	};

	const handleViewDocument = (docId: number) => {
		openDocumentReview(
			studentId,
			`/students/${studentId}/academic/documents/${docId}/download`,
			`Dokumen_Akademik_${docId}.pdf`,
			docId,
		);
	};

	const handleVerifyDocument = async (docId: number) => {
		if (!canEdit) return;
		try {
			const { error } = await api.students[
				studentId.toString()
			].academic.documents[docId.toString()].verify.patch({});
			if (!error) {
				toast.success("Dokumen ditandai terverifikasi");
				fetchDocuments();
			} else {
				toast.error("Gagal memverifikasi dokumen");
			}
		} catch {
			toast.error("Gagal memverifikasi dokumen");
		}
	};

	const confirmDeleteDocument = (docId: number) => {
		if (!canEdit) return;
		setSelectedDocToDelete(docId);
		setIsDeleteDocOpen(true);
	};

	const handleDeleteDocument = async () => {
		if (!canEdit || !selectedDocToDelete) return;
		try {
			const { error } =
				await api.students[studentId.toString()].academic.documents[
					selectedDocToDelete.toString()
				].delete();
			if (!error) {
				toast.success("Dokumen dihapus");
				setIsDeleteDocOpen(false);
				setSelectedDocToDelete(null);
				fetchDocuments();
			} else {
				toast.error("Gagal menghapus dokumen");
			}
		} catch {
			toast.error("Gagal menghapus dokumen");
		}
	};

	const getGpaGrade = (gpaScaled: number) => {
		const gpa = gpaScaled / 100;
		if (gpa >= 3.7) return "A";
		if (gpa >= 3.3) return "B+";
		if (gpa >= 3.0) return "B";
		if (gpa >= 2.7) return "C+";
		if (gpa >= 2.0) return "C";
		return "D";
	};

	if (isLoading) {
		return (
			<div className="flex justify-center items-center p-12">
				<Loader2 className="w-8 h-8 animate-spin text-slate-400" />
			</div>
		);
	}

	const pddiktiOk = !!acadState?.pddiktiInput;
	const gpa = acadState?.gpa || 0;
	const gpaDisplay = (gpa / 100).toFixed(2);
	const gpaGrade = getGpaGrade(gpa);

	// Syarat ACC dikelompokkan agar ringkas (8-20 butir -> 5-6 kelompok)
	const checkedById = new Map(checklist.map((c) => [c.id, c]));
	const requirementGroups = [
		{ key: "pddikti", label: "PDDIKTI", ids: ["pddiktiInput"] },
		{
			key: "nilai",
			label: "Nilai UTS & UAS",
			ids: ["utsPassed", "uasPassed"],
		},
		{
			key: "sikap",
			label: "Sikap, Tugas & Komunikasi",
			ids: [
				"attitudeIndicator",
				"assignmentsCompleted",
				"academicCommunication",
			],
		},
		{
			key: "asesmen",
			label: "Asesmen Pra-keberangkatan",
			ids: ["assessmentCompleted"],
		},
		{ key: "pa", label: "Pendampingan Akademik (PA)", ids: ["paCompleted"] },
		...(acadState?.taiwanCohort
			? [
					{
						key: "taiwan",
						label: "Dokumen Taiwan",
						ids: taiwanDocs.map((d) => d.id),
					},
				]
			: []),
	].map((g) => {
		const rows = g.ids
			.map((id) => checkedById.get(id))
			.filter((r): r is NonNullable<typeof r> => Boolean(r));
		const done = rows.filter((r) => r.checked).length;
		const missing = rows.filter((r) => !r.checked).map((r) => r.label);
		return {
			key: g.key,
			label: g.label,
			ok: rows.length > 0 && done === rows.length,
			detail:
				rows.length === 1
					? rows[0].checked
						? "Terpenuhi"
						: "Belum terpenuhi"
					: missing.length === 0
						? `${done}/${rows.length} terpenuhi`
						: `${done}/${rows.length} terpenuhi · belum: ${missing.slice(0, 2).join(", ")}${missing.length > 2 ? ` +${missing.length - 2}` : ""}`,
		};
	});

	const requirementList = accReq
		? accReq.items.map((i) => ({
				key: i.key,
				label: i.auto ? i.label : `${i.label} (dicek Akademik)`,
				ok: i.met,
				detail: i.detail ?? (i.met ? "Terpenuhi" : "Belum terpenuhi"),
			}))
		: requirementGroups;

	const isAcc = Boolean(acadState?.isAcc);
	const accByName = acadState?.accBy?.fullName || "Admin Akademik";
	const accButton = (extraClass = "") => (
		<Button
			onClick={handleAcc}
			disabled={!isReadyForProcess || isSavingNotes}
			className={`h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold ${extraClass}`}
		>
			{isSavingNotes
				? "Memproses..."
				: isReadyForProcess
					? "Beri ACC Akademik"
					: `${totalCount - completedCount} syarat belum selesai`}
		</Button>
	);

	// Ponsel: titik status (hemat ruang); tablet/desktop: lencana teks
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
		"min-h-11 h-auto shrink-0 xl:flex-1 xl:min-w-fit gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-3.5 sm:px-4 py-2 text-center text-[13px] sm:text-sm font-semibold text-slate-600 hover:bg-white/70 hover:text-slate-900 data-active:border-slate-200 data-active:bg-white data-active:text-[#0517B0] data-active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40";

	const refreshAssessment = async () => {
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/departure-assessment`,
				{ headers: { Authorization: `Bearer ${getToken()}` } },
			);
			if (res.ok) {
				const json = await res.json();
				setAssessment(json.data?.assessment ?? null);
			}
		} catch (_) {}
	};

	return (
		<div className="space-y-6">
			{/* Ringkasan: syarat ACC (rincian bisa dilipat) + satu aksi utama */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
					<div className="min-w-0 flex-1">
						<h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
							Syarat ACC Akademik
							<span className="text-sm font-semibold tabular-nums text-slate-500">
								{completedCount}/{totalCount}
							</span>
							{isSuperadmin && !isAkademikAdmin && (
								<Badge
									variant="outline"
									className="text-slate-500 border-slate-300"
								>
									Mode Lihat Saja
								</Badge>
							)}
						</h2>
						<p className="mt-0.5 text-sm text-slate-700">
							{isAcc ? (
								<>
									<span className="font-semibold text-emerald-700">
										Sudah ACC
									</span>{" "}
									oleh {accByName}
									{acadState?.accAt
										? ` · ${formatDeviceDateTime(acadState.accAt)}`
										: ""}
								</>
							) : isReadyForProcess ? (
								"Semua syarat terpenuhi. Siap diberi ACC."
							) : (
								`ACC bisa diberikan setelah semua syarat akademik terpenuhi (${totalCount - completedCount} butir belum selesai).`
							)}
						</p>
						<div
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={totalCount}
							aria-valuenow={completedCount}
							aria-label={`${completedCount} dari ${totalCount} syarat terpenuhi`}
							className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100"
						>
							<div
								className="h-full rounded-full bg-emerald-500 transition-all duration-300"
								style={{
									width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%`,
								}}
							/>
						</div>
						<button
							type="button"
							aria-expanded={showRequirements}
							aria-controls="syarat-acc-list"
							onClick={() => setShowRequirements((v) => !v)}
							className="-ml-2 mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-[#0517B0] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
						>
							{showRequirements ? "Sembunyikan rincian" : "Lihat rincian"}
							<ChevronDown
								aria-hidden="true"
								className={`size-4 transition-transform ${showRequirements ? "rotate-180" : ""}`}
							/>
						</button>
					</div>

					{canEdit &&
						(isAcc ? (
							<AlertDialog>
								<AlertDialogTrigger
									render={
										<Button
											variant="outline"
											disabled={isSavingNotes}
											className="h-11 border-slate-200 text-slate-700 text-sm font-semibold"
										/>
									}
								>
									Batalkan ACC
								</AlertDialogTrigger>
								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>
											Konfirmasi Pembatalan ACC Akademik
										</AlertDialogTitle>
										<AlertDialogDescription>
											Apakah Anda yakin ingin membatalkan status ACC untuk panel
											Akademik ini? Status mahasiswa akan kembali ke tahap
											proses.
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

				{showRequirements && (
					<ul
						id="syarat-acc-list"
						className="mt-3 divide-y divide-slate-100 border-t border-slate-100"
					>
						{requirementList.map((r) => (
							<li key={r.key} className="flex items-start gap-3 py-3">
								<span
									aria-hidden="true"
									className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${r.ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
								>
									{r.ok ? "✓" : "!"}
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
				)}
			</section>

			{/* Sub-tab bergaya tombol segmen */}
			<Tabs
				value={activeTab}
				onValueChange={setActiveTab}
				className="w-full space-y-6"
			>
				<TabsList
					ref={tabsListRef}
					className="relative flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
				>
					<TabsTrigger value="data-mahasiswa" className={tabClass}>
						<span className="lg:hidden">Data</span>
						<span className="hidden lg:inline">Data Mahasiswa</span>
					</TabsTrigger>
					<TabsTrigger value="dokumen" className={tabClass}>
						<span className="lg:hidden">Manajemen</span>
						<span className="hidden lg:inline">Manajemen Mahasiswa</span>
					</TabsTrigger>
					<TabsTrigger value="nilai-khs" className={tabClass}>
						<span className="lg:hidden">Nilai</span>
						<span className="hidden lg:inline">Nilai Mahasiswa</span>
						{tabBadge(
							Boolean(acadState?.utsPassed && acadState?.uasPassed),
							acadState?.utsPassed && acadState?.uasPassed ? "✓" : "Belum",
						)}
					</TabsTrigger>
					<TabsTrigger value="kehadiran" className={tabClass}>
						<span className="lg:hidden">Kehadiran</span>
						<span className="hidden lg:inline">Manajemen Kehadiran</span>
					</TabsTrigger>
					<TabsTrigger value="assessment" className={tabClass}>
						<span className="lg:hidden">Asesmen</span>
						<span className="hidden lg:inline">Asesmen Pra-keberangkatan</span>
						{tabBadge(
							Boolean(acadState?.assessmentCompleted),
							acadState?.assessmentCompleted ? "✓" : "Belum",
						)}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="data-mahasiswa">
					<TabDataMahasiswa
						studentId={studentId}
						studentData={studentData}
						canEdit={canEdit}
						onUpdate={onUpdate}
					/>
				</TabsContent>

				<TabsContent value="dokumen">
					<TabManajemenMahasiswa
						studentId={studentId}
						canEdit={canEdit}
						acadState={acadState}
						onRefresh={handleRefreshAcademic}
					/>
				</TabsContent>

				<TabsContent value="nilai-khs">
					<TabNilaiKhs
						studentId={studentId}
						canEdit={canEdit}
						studentData={studentData}
						acadState={acadState}
						onRefresh={handleRefreshAcademic}
					/>
				</TabsContent>

				<TabsContent value="kehadiran">
					<KehadiranPanel studentId={studentId} hideHeader={true} />
				</TabsContent>

				<TabsContent value="assessment">
					<AssessmentFormCard
						studentId={studentId}
						assessment={assessment}
						canEdit={canEdit}
						token={token}
						onRefresh={refreshAssessment}
					/>
				</TabsContent>
			</Tabs>

			{/* Ponsel: aksi utama menempel di bawah, dalam jangkauan ibu jari */}
			{canEdit && !isAcc && (
				<div className="sm:hidden sticky bottom-0 z-20 -mx-4 border-t border-slate-200 bg-white px-4 py-3">
					{accButton("w-full")}
				</div>
			)}

			<Dialog open={isDeleteDocOpen} onOpenChange={setIsDeleteDocOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Konfirmasi Hapus</DialogTitle>
					</DialogHeader>
					<div className="space-y-4 pt-4">
						<p className="text-slate-600">
							Apakah Anda yakin ingin menghapus dokumen ini?
						</p>
						<div className="flex justify-end gap-3 pt-4">
							<Button
								variant="outline"
								onClick={() => setIsDeleteDocOpen(false)}
							>
								Batal
							</Button>
							<Button variant="destructive" onClick={handleDeleteDocument}>
								Hapus Dokumen
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
