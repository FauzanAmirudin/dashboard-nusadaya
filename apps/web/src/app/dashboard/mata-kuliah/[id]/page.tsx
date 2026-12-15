"use client";

import {
	ArrowLeft,
	Calendar,
	Camera,
	Check,
	Info,
	Loader2,
	Save,
	Search,
	Trash2,
	UserCheck,
	UserPlus,
	Users,
	X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
	SelfieDetailModal,
	type SelfieRecordDetail,
} from "@/components/panels/kehadiran/SelfieDetailModal";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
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
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { StatItem } from "@/components/ui/StatItem";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, api, getToken } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";
import { TabAnggaranPraktik } from "./TabAnggaranPraktik";
import { TabNilaiAkhir } from "./TabNilaiAkhir";

type CourseDetail = {
	id: number;
	code: string;
	name: string;
	sks?: number;
	meetingCount?: number;
	gradeWeights?: {
		attendance: number;
		theory: number;
		practical: number;
		uts: number;
		uas: number;
	} | null;
	rombel?: string;
	peminatan: string | null;
	cohort: number;
	type: string;
	dosenId?: number;
	dosen: { id: number; fullName: string };
	dosenPendampingId?: number | null;
	dosenPendamping?: { id: number; fullName: string } | null;
};

type MeetingData = {
	id: number;
	meetingNumber: number;
	meetingType: "pkkmb" | "beginning" | "regular" | "uts" | "uas";
	sessionType: "teori" | "praktik" | "keduanya" | null;
	meetingLabel: string;
	description: string | null;
	meetingDate: string | null;
	dosenPengajarId?: number | null;
	attendedDosenIds?: number[] | null;
	isTeamTeachingAttended?: boolean | null;
	teachingStatus?: string | null;
	teachingNotes?: string | null;
	dosenPengajar?: { id: number; fullName: string; username: string } | null;
	activities: any[];
	attendances: {
		id?: number;
		studentId: number;
		status: string | null;
		theoryScore?: number | null;
		practicalScore?: number | null;
		notes: string | null;
		student: { name: string; nim: string };
		selfieUrl?: string | null;
		latitude?: number | null;
		longitude?: number | null;
		gpsAccuracy?: number | null;
		locationName?: string | null;
		distanceFromCheckpoint?: number | null;
		isWithinRadius?: boolean | null;
		selfieTakenAt?: string | null;
		verificationStatus?: string | null;
	}[];
};

type StudentRecord = {
	id: number;
	nim: string;
	name: string;
	cohort?: number;
	rombel?: string | null;
	program?: string;
	subProgram?: string | null;
	studentStatus?: string;
};

type CustomEnrollment = {
	id: number;
	courseId: number;
	studentId: number;
	notes: string | null;
	source?: string;
	createdAt: string;
	student: {
		id: number;
		nim: string;
		name: string;
		cohort: number;
		program: string;
		subProgram: string | null;
		studentStatus: string;
	};
	addedBy: {
		id: number;
		fullName: string;
		username: string;
	} | null;
};

interface StudentAttendanceInput {
	status: string | null;
	theoryScore: string | number;
	practicalScore: string | number;
	notes: string;
}

export default function MataKuliahDetailPage() {
	const params = useParams();
	const router = useRouter();
	const courseId = params.id as string;
	const { user, hasHydrated } = useAuthStore();

	const [course, setCourse] = useState<CourseDetail | null>(null);
	const [meetings, setMeetings] = useState<MeetingData[]>([]);
	const [students, setStudents] = useState<StudentRecord[]>([]);
	const [enrollments, setEnrollments] = useState<CustomEnrollment[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	// Controlled Tab state (stay on active tab when updating/adding students)
	const [activeTab, setActiveTab] = useState<string>("jadwal");

	// Participant Search in Peserta Tab
	const [pesertaQuery, setPesertaQuery] = useState("");

	// Enrollment Modal State (Multi-Select)
	const [isAddEnrollOpen, setIsAddEnrollOpen] = useState(false);
	const [enrollSearchQuery, setEnrollSearchQuery] = useState("");
	const [candidateStudents, setCandidateStudents] = useState<any[]>([]);
	const [selectedCandidates, setSelectedCandidates] = useState<any[]>([]);
	const [enrollNotes, setEnrollNotes] = useState("");
	const [isSearchingCandidates, setIsSearchingCandidates] = useState(false);
	const [isSubmittingEnroll, setIsSubmittingEnroll] = useState(false);

	// Delete Enrollment State
	const [deleteEnrollConfirmOpen, setDeleteEnrollConfirmOpen] = useState(false);
	const [enrollToDelete, setEnrollToDelete] = useState<CustomEnrollment | null>(
		null,
	);
	const [isDeletingEnroll, setIsDeletingEnroll] = useState(false);

	// Inline editing state for Meetings
	const [editingMeeting, setEditingMeeting] = useState<number | null>(null);
	const [meetingForm, setMeetingForm] = useState({
		label: "",
		sessionType: "" as "teori" | "praktik" | "keduanya" | "",
		date: "",
		desc: "",
		teachingLecturerOption: "utama" as "utama" | "pendamping" | "keduanya",
		teachingStatus: "terlaksana",
		teachingNotes: "",
	});

	// Attendance State: Record<meetingId, Record<studentId, StudentAttendanceInput>>
	const [attendanceData, setAttendanceData] = useState<
		Record<number, Record<number, StudentAttendanceInput>>
	>({});
	const [isSavingAttendance, setIsSavingAttendance] = useState<number | null>(
		null,
	);
	const [isSavingInfo, setIsSavingInfo] = useState<number | null>(null);
	const [selectedSelfieRecord, setSelectedSelfieRecord] =
		useState<SelfieRecordDetail | null>(null);

	// Generate Dates Modal State
	const [isGenerateDatesOpen, setIsGenerateDatesOpen] = useState(false);
	const [generateStartDate, setGenerateStartDate] = useState("");
	const [isGeneratingDates, setIsGeneratingDates] = useState(false);

	// AKD-044/106: jumlah pertemuan mengikuti pengaturan mata kuliah (16, 30, dst.)
	const totalMeetings = course?.meetingCount ?? 16;
	const utsMeeting = Math.floor(totalMeetings / 2);

	// Hitung berapa sesi yang sudah bertanggal
	const sessionsWithDateCount = useMemo(() => {
		return meetings.filter(
			(m) => m.meetingNumber >= 1 && Boolean(m.meetingDate),
		).length;
	}, [meetings]);

	// Pratinjau kalkulasi tanggal untuk dialog
	const previewDates = useMemo(() => {
		if (!generateStartDate) return [];
		const items: { label: string; date: string }[] = [];

		for (let i = 1; i <= totalMeetings; i++) {
			const d = new Date(generateStartDate + "T00:00:00Z");
			d.setUTCDate(d.getUTCDate() + (i - 1) * 7);
			const tag =
				i === utsMeeting ? " (UTS)" : i === totalMeetings ? " (UAS)" : "";
			items.push({
				label: `Pertemuan ${i}${tag}`,
				date: d.toISOString().split("T")[0],
			});
		}
		return items;
	}, [generateStartDate, totalMeetings, utsMeeting]);

	const fetchApi = (endpoint: string, options: RequestInit = {}) => {
		const token = getToken();
		const headers = new Headers(options.headers || {});
		if (token) headers.set("Authorization", `Bearer ${token}`);
		if (
			options.body &&
			!(options.body instanceof FormData) &&
			!headers.has("Content-Type")
		) {
			headers.set("Content-Type", "application/json");
		}
		return fetch(`${API_URL}${endpoint}`, { ...options, headers });
	};

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			// 1. Get course info
			const { data: cData, error: cErr } = await api.courses[courseId].get();
			if (cErr) {
				toast.error("Gagal memuat mata kuliah");
				if ((cErr as any).status === 403) router.push("/dashboard/mata-kuliah");
				return;
			}
			const courseInfo = cData?.data as any;
			setCourse(courseInfo);

			// 2. Get meetings
			let meets: any[] = [];
			const { data: mData, error: mErr } =
				await api.courses[courseId].meetings.get();
			if (!mErr && mData?.success) {
				meets = ((mData.data as any[]) || []).filter(
					(m: any) => m.meetingNumber >= 1,
				);
				meets.sort((a, b) => (a.meetingNumber ?? 0) - (b.meetingNumber ?? 0));
				setMeetings(meets);

				const attState: Record<
					number,
					Record<number, StudentAttendanceInput>
				> = {};
				meets.forEach((m) => {
					attState[m.id] = {};
					if (m.attendances && Array.isArray(m.attendances)) {
						m.attendances.forEach((a: any) => {
							attState[m.id][a.studentId] = {
								status: a.status || null,
								theoryScore:
									a.theoryScore !== null && a.theoryScore !== undefined
										? a.theoryScore
										: "",
								practicalScore:
									a.practicalScore !== null && a.practicalScore !== undefined
										? a.practicalScore
										: "",
								notes: a.notes || "",
							};
						});
					}
				});
				setAttendanceData((prev) => ({
					...prev,
					...attState,
				}));
			}

			// 4. Get custom enrollments (peserta tambahan lintas angkatan/rombel)
			let customList: CustomEnrollment[] = [];
			const res = await fetchApi(`/courses/${courseId}/enrollments`);
			if (res.ok) {
				const json = await res.json();
				if (json.success && Array.isArray(json.data)) {
					customList = json.data;
					setEnrollments(customList);
				}
			}

			// 5. AKD-091: peserta kelas = mahasiswa yang KRS-nya disetujui
			//    (course_enrollments aktif). Tidak lagi ditebak dari angkatan/rombel.
			const studentMap = new Map<number, StudentRecord>();
			for (const e of customList) {
				if (e.student) {
					studentMap.set(e.student.id, {
						id: e.student.id,
						nim: e.student.nim || "-",
						name: e.student.name,
						cohort: e.student.cohort,
						rombel: (e.student as any).rombel || null,
						program: e.student.program,
						subProgram: e.student.subProgram,
						studentStatus: e.student.studentStatus,
					});
				}
			}

			// Daftar peserta kelas = semua pendaftaran aktif (hasil KRS + tambahan manual)
			const combined = Array.from(studentMap.values()).sort((a, b) =>
				a.name.localeCompare(b.name),
			);
			setStudents(combined);
		} catch (err) {
			console.error(err);
		} finally {
			if (!isSilent) setIsLoading(false);
		}
	};

	useEffect(() => {
		if (hasHydrated && user) {
			fetchData();
		}

		// Realtime sync via BroadcastChannel and window events
		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (event) => {
				const data = event.data;
				if (
					data &&
					(data.type === "academic-data-updated" ||
						data.type === "course-attendance-updated" ||
						data.type === "course-enrollment-updated" ||
						data.type === "course-updated")
				) {
					if (
						!data.courseId ||
						data.courseId.toString() === courseId.toString()
					) {
						fetchData(true);
					}
				}
			};
		} catch {}

		const handleRealtimeEvent = (e: any) => {
			const detail = e?.detail;
			if (
				!detail?.courseId ||
				detail.courseId.toString() === courseId.toString()
			) {
				fetchData(true);
			}
		};

		window.addEventListener("academic-data-updated", handleRealtimeEvent);
		window.addEventListener("course-attendance-updated", handleRealtimeEvent);
		window.addEventListener("course-enrollment-updated", handleRealtimeEvent);

		const handleFocus = () => {
			fetchData(true);
		};
		window.addEventListener("focus", handleFocus);

		return () => {
			if (bc) bc.close();
			window.removeEventListener("academic-data-updated", handleRealtimeEvent);
			window.removeEventListener(
				"course-attendance-updated",
				handleRealtimeEvent,
			);
			window.removeEventListener(
				"course-enrollment-updated",
				handleRealtimeEvent,
			);
			window.removeEventListener("focus", handleFocus);
		};
	}, [hasHydrated, user, courseId]);

	// Search candidate students for manual enrollment
	const searchCandidates = async (query: string) => {
		setIsSearchingCandidates(true);
		try {
			const res = await fetchApi(
				`/courses/${courseId}/enrollments/search?q=${encodeURIComponent(query)}`,
			);
			if (res.ok) {
				const json = await res.json();
				if (json.success && Array.isArray(json.data)) {
					const existingIds = new Set(students.map((s) => s.id));
					const eligible = json.data.filter(
						(cand: any) => !existingIds.has(cand.id),
					);
					setCandidateStudents(eligible);
				}
			}
		} catch (err) {
			console.error("Gagal mencari mahasiswa:", err);
		} finally {
			setIsSearchingCandidates(false);
		}
	};

	// Toggle individual student candidate selection
	const toggleCandidate = (cand: any) => {
		setSelectedCandidates((prev) => {
			const exists = prev.some((c) => c.id === cand.id);
			if (exists) {
				return prev.filter((c) => c.id !== cand.id);
			} else {
				return [...prev, cand];
			}
		});
	};

	// Toggle Select All / Unselect All
	const toggleSelectAllCandidates = () => {
		if (candidateStudents.length === 0) return;
		const allSelected = candidateStudents.every((c) =>
			selectedCandidates.some((sc) => sc.id === c.id),
		);
		if (allSelected) {
			const candidateIds = new Set(candidateStudents.map((c) => c.id));
			setSelectedCandidates((prev) =>
				prev.filter((sc) => !candidateIds.has(sc.id)),
			);
		} else {
			const newMap = new Map<number, any>();
			for (const sc of selectedCandidates) newMap.set(sc.id, sc);
			for (const c of candidateStudents) newMap.set(c.id, c);
			setSelectedCandidates(Array.from(newMap.values()));
		}
	};

	const broadcastAcademicSync = (studentIds?: number[]) => {
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("academic-data-updated", {
					detail: { studentIds, courseId },
				}),
			);
			window.dispatchEvent(
				new CustomEvent("course-attendance-updated", {
					detail: { studentIds, courseId },
				}),
			);
			window.dispatchEvent(
				new CustomEvent("course-enrollment-updated", {
					detail: { studentIds, courseId },
				}),
			);
			try {
				const ch = new BroadcastChannel("dashboard-realtime-sync");
				ch.postMessage({ type: "academic-data-updated", studentIds, courseId });
				ch.postMessage({ type: "course-attendance-updated", courseId });
				ch.postMessage({
					type: "course-enrollment-updated",
					studentIds,
					courseId,
				});
				ch.close();
			} catch {}
		}
	};

	// Add manual enrollment (batch multi-student)
	const handleAddEnrollment = async (e: React.FormEvent) => {
		e.preventDefault();
		if (selectedCandidates.length === 0) {
			toast.error("Silakan pilih minimal satu mahasiswa");
			return;
		}

		setIsSubmittingEnroll(true);
		try {
			const res = await fetchApi(`/courses/${courseId}/enrollments`, {
				method: "POST",
				body: JSON.stringify({
					studentIds: selectedCandidates.map((c) => c.id),
					notes: enrollNotes.trim() || undefined,
				}),
			});
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					`${selectedCandidates.length} mahasiswa berhasil ditambahkan ke mata kuliah!`,
				);
				const candidateIds = selectedCandidates.map((c) => c.id);
				setIsAddEnrollOpen(false);
				setSelectedCandidates([]);
				setEnrollNotes("");
				setEnrollSearchQuery("");
				setCandidateStudents([]);
				fetchData();
				broadcastAcademicSync(candidateIds);
			} else {
				toast.error(json.message || "Gagal menambahkan mahasiswa");
			}
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan sistem");
		} finally {
			setIsSubmittingEnroll(false);
		}
	};

	// Delete manual enrollment
	const handleDeleteEnrollment = async () => {
		if (!enrollToDelete) return;
		const targetStudentId = enrollToDelete.studentId;
		setIsDeletingEnroll(true);
		try {
			const res = await fetchApi(
				`/courses/${courseId}/enrollments/${enrollToDelete.id}`,
				{ method: "DELETE" },
			);
			const json = await res.json();
			if (res.ok && json.success) {
				toast.success(
					"Pendaftaran mahasiswa berhasil dihapus dari mata kuliah",
				);
				setDeleteEnrollConfirmOpen(false);
				setEnrollToDelete(null);
				fetchData();
				broadcastAcademicSync(targetStudentId ? [targetStudentId] : undefined);
			} else {
				toast.error(json.message || "Gagal menghapus pendaftaran");
			}
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan sistem");
		} finally {
			setIsDeletingEnroll(false);
		}
	};

	// Save Meeting Info & Session Type
	const saveMeetingInfo = async (meetingId: number) => {
		setIsSavingInfo(meetingId);
		try {
			const patchPayload = {
				meetingLabel: meetingForm.label,
				sessionType: meetingForm.sessionType || null,
				meetingDate: meetingForm.date || undefined,
				description: meetingForm.desc,
			};

			const res = await fetchApi(`/courses/${courseId}/meetings/${meetingId}`, {
				method: "PATCH",
				body: JSON.stringify(patchPayload),
			});
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal menyimpan info pertemuan");
			}

			toast.success("Informasi sesi perkuliahan berhasil disimpan");
			setEditingMeeting(null);

			// Update local state
			setMeetings((prev) =>
				prev.map((m) =>
					m.id === meetingId
						? {
								...m,
								meetingLabel: meetingForm.label,
								sessionType: (meetingForm.sessionType as any) || null,
								meetingDate: meetingForm.date || null,
								description: meetingForm.desc,
							}
						: m,
				),
			);
		} catch (err: any) {
			toast.error(err.message || "Gagal menyimpan info pertemuan");
		} finally {
			setIsSavingInfo(null);
		}
	};

	// Save Attendances & Scores
	const saveAttendances = async (meetingId: number) => {
		setIsSavingAttendance(meetingId);
		try {
			const targetMeet = meetings.find((m) => m.id === meetingId);
			const isExamMeet =
				targetMeet?.meetingType === "uts" || targetMeet?.meetingType === "uas";

			const meetingAtt = attendanceData[meetingId] || {};
			const payload = students.map((s) => {
				const entry = meetingAtt[s.id];
				return {
					studentId: s.id,
					status: entry?.status || null,
					theoryScore:
						entry?.theoryScore !== undefined &&
						entry?.theoryScore !== null &&
						entry?.theoryScore !== ""
							? Math.max(0, Math.min(100, Number(entry.theoryScore) || 0))
							: null,
					practicalScore: isExamMeet
						? null
						: entry?.practicalScore !== undefined &&
								entry?.practicalScore !== null &&
								entry?.practicalScore !== ""
							? Math.max(0, Math.min(100, Number(entry.practicalScore) || 0))
							: null,
					notes: entry?.notes || null,
				};
			});

			const { error } = await api.courses[courseId].meetings[
				meetingId.toString()
			].attendances.post({
				attendances: payload,
			});
			if (error) throw error;
			toast.success(
				"Presensi dan nilai harian berhasil disimpan & disinkronisasi!",
			);
			fetchData();
			broadcastAcademicSync();
		} catch (err) {
			toast.error("Gagal menyimpan presensi");
		} finally {
			setIsSavingAttendance(null);
		}
	};

	const handleGenerateDatesSubmit = async () => {
		if (!generateStartDate) {
			toast.error("Silakan tentukan tanggal sesi pertama perkuliahan");
			return;
		}
		setIsGeneratingDates(true);
		try {
			const res = await fetchApi(
				`/courses/${courseId}/meetings/generate-dates`,
				{
					method: "POST",
					body: JSON.stringify({
						startDate: generateStartDate,
					}),
				},
			);
			const result = await res.json();
			if (res.ok && result.success) {
				toast.success(
					result.message || "Tanggal 16 sesi perkuliahan berhasil digenerate!",
				);
				setIsGenerateDatesOpen(false);
				await fetchData();
			} else {
				toast.error(
					result.message || "Gagal generate tanggal sesi perkuliahan",
				);
			}
		} catch {
			toast.error("Terjadi kesalahan saat memproses tanggal sesi");
		} finally {
			setIsGeneratingDates(false);
		}
	};

	const sessionTypeLabel = (type: string | null | undefined) => {
		if (type === "teori") return "Teori";
		if (type === "praktik") return "Praktik";
		if (type === "keduanya") return "Teori & Praktik";
		return "Jenis sesi belum diatur";
	};

	const manualParticipants = enrollments.filter((e) => e.source === "manual");
	const krsParticipants = enrollments.filter((e) => e.source !== "manual");

	if (!hasHydrated || isLoading) {
		return (
			<div className="flex justify-center py-20">
				<Loader2 className="h-8 w-8 animate-spin text-blue-600" />
			</div>
		);
	}

	if (!course)
		return (
			<div className="p-6 text-center text-red-500 font-medium">
				Mata kuliah tidak ditemukan
			</div>
		);

	return (
		<div className="mx-auto max-w-7xl space-y-6 py-6 sm:px-6">
			{/* Judul + 1 tombol utama */}
			<header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div className="flex min-w-0 items-start gap-3">
					<Button
						variant="outline"
						size="icon"
						aria-label="Kembali ke daftar mata kuliah"
						onClick={() => router.push("/dashboard/mata-kuliah")}
						className="h-11 w-11 shrink-0 border-slate-200 text-slate-600 hover:bg-slate-50"
					>
						<ArrowLeft className="h-5 w-5" />
					</Button>
					<div className="min-w-0">
						<h1 className="break-words text-xl font-bold text-slate-900 sm:text-2xl">
							{course.name}
						</h1>
						<p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
							{course.code} · {course.sks || 2} SKS ·{" "}
							{course.rombel || "Kelas A"} · Angkatan {course.cohort} ·{" "}
							<span className="capitalize">{course.type}</span>
							{course.peminatan ? ` · ${course.peminatan}` : ""}
						</p>
						<p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
							Dosen pengampu:{" "}
							<span className="font-semibold text-slate-700">
								{course.dosen.fullName}
							</span>
							{course.dosenPendamping && (
								<>
									{" · "}Pendamping:{" "}
									<span className="font-semibold text-slate-700">
										{course.dosenPendamping.fullName}
									</span>
								</>
							)}
						</p>
					</div>
				</div>
				<Button
					onClick={() => setIsGenerateDatesOpen(true)}
					className="h-11 w-full bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:w-auto"
				>
					<Calendar className="mr-2 h-4 w-4" />
					Generate Tanggal Sesi
				</Button>
			</header>

			{/* Ringkasan angka */}
			<div className="grid grid-cols-2 gap-3">
				<StatItem label="Peserta aktif" value={students.length} />
				<StatItem
					label={`Sesi bertanggal dari ${totalMeetings}`}
					value={sessionsWithDateCount}
				/>
			</div>

			{/* Main Content Tabs */}
			<Tabs
				value={activeTab}
				onValueChange={(val) => {
					setActiveTab(val);
					if (val === "jadwal" || val === "peserta") {
						fetchData(true);
					}
				}}
				className="w-full"
			>
				<TabsList className="mb-4 flex h-auto w-full flex-nowrap justify-start gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1">
					<TabsTrigger
						value="jadwal"
						className="min-h-11 shrink-0 whitespace-nowrap px-4 text-sm font-semibold data-[state=active]:bg-white"
					>
						Jadwal & Input Nilai
					</TabsTrigger>
					<TabsTrigger
						value="peserta"
						className="min-h-11 shrink-0 whitespace-nowrap px-4 text-sm font-semibold data-[state=active]:bg-white"
					>
						Daftar Peserta Kelas ({students.length}
						{manualParticipants.length > 0
							? `, +${manualParticipants.length} tambahan`
							: ""}
						)
					</TabsTrigger>
					<TabsTrigger
						value="nilai-akhir"
						className="min-h-11 shrink-0 whitespace-nowrap px-4 text-sm font-semibold data-[state=active]:bg-white"
					>
						Nilai akhir & remedial
					</TabsTrigger>
					{course.type === "praktik" && (
						<TabsTrigger
							value="anggaran"
							className="min-h-11 shrink-0 whitespace-nowrap px-4 text-sm font-semibold data-[state=active]:bg-white"
						>
							Anggaran Praktik
						</TabsTrigger>
					)}
				</TabsList>

				{/* TAB 1: JADWAL & PRESENSI */}
				<TabsContent value="jadwal">
					<Card className="border-slate-200 shadow-sm">
						<CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
							<div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
								<div>
									<CardTitle className="text-base font-semibold text-slate-900">
										Manajemen Perkuliahan & Penilaian Per Pertemuan
									</CardTitle>
									<CardDescription className="text-slate-500">
										Tentukan jenis sesi (Teori/Praktik/Keduanya), input presensi
										kehadiran, dan nilai harian mahasiswa. Nilai agregat akan
										dihitung secara otomatis.
									</CardDescription>
								</div>
								<p className="self-start text-xs text-slate-500 md:self-auto">
									{totalMeetings} pertemuan · UTS pertemuan {utsMeeting} · UAS
									pertemuan {totalMeetings}
								</p>
							</div>
						</CardHeader>
						<CardContent className="p-2 sm:p-4">
							<Accordion type="single" collapsible className="w-full space-y-3">
								{meetings.map((meet) => {
									const isEditingInfo = editingMeeting === meet.id;
									const isUts = meet.meetingNumber === utsMeeting;
									const isUas = meet.meetingNumber === totalMeetings;
									const isExam = isUts || isUas;
									const teachingNote = meet.isTeamTeachingAttended
										? "Team teaching"
										: course?.dosenPendampingId &&
												meet.dosenPengajarId === course.dosenPendampingId
											? `Diajar ${course.dosenPendamping?.fullName?.split(" ")[0] || "pendamping"}`
											: course?.dosenPendampingId &&
													meet.dosenPengajarId === course.dosenId
												? `Diajar ${course.dosen?.fullName?.split(" ")[0] || "pengampu"}`
												: null;

									// Only count 'hadir' / 'mengikuti ujian' for students currently enrolled in the course
									const presentCount = students.filter((s) => {
										const st = attendanceData[meet.id]?.[s.id]?.status;
										return st === "hadir" || st === "susulan";
									}).length;

									const examScoreCount = students.filter((s) => {
										const att = attendanceData[meet.id]?.[s.id];
										return (
											att?.theoryScore !== undefined &&
											att?.theoryScore !== null &&
											att?.theoryScore !== ""
										);
									}).length;

									return (
										<AccordionItem
											value={`meet-${meet.id}`}
											key={meet.id}
											className={`rounded-xl border px-3 py-1 sm:px-4 data-[state=open]:border-[#0517B0]/40 ${
												isExam
													? "border-slate-300 bg-slate-50"
													: "border-slate-200 bg-white"
											}`}
										>
											<AccordionTrigger className="min-h-11 min-w-0 py-2.5 hover:no-underline">
												<div className="flex min-w-0 flex-1 flex-col items-start gap-1 pr-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
													<div className="min-w-0 text-left">
														<p className="truncate text-sm font-semibold text-slate-900 sm:text-base">
															{meet.meetingLabel}
														</p>
														<p className="mt-0.5 text-xs font-normal text-slate-500">
															{meet.meetingDate
																? new Date(meet.meetingDate).toLocaleDateString(
																		"id-ID",
																		{
																			weekday: "long",
																			day: "numeric",
																			month: "long",
																			year: "numeric",
																		},
																	)
																: "Tanggal belum diatur"}
															{" · "}
															{isExam
																? "Ujian"
																: sessionTypeLabel(meet.sessionType)}
															{teachingNote ? ` · ${teachingNote}` : ""}
														</p>
													</div>
													<span
														className={`shrink-0 text-xs font-semibold ${
															(isExam ? examScoreCount : presentCount) ===
																students.length && students.length > 0
																? "text-emerald-700"
																: (isExam ? examScoreCount : presentCount) > 0
																	? "text-amber-700"
																	: "text-slate-500"
														}`}
													>
														{isExam
															? `${examScoreCount}/${students.length} nilai`
															: `${presentCount}/${students.length} hadir`}
													</span>
												</div>
											</AccordionTrigger>

											<AccordionContent className="pt-3 pb-4 space-y-6">
												{/* Info Pertemuan & Jenis Sesi */}
												<section
													aria-label="Sesi pertemuan"
													className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
												>
													<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
														<div className="min-w-0">
															<h4 className="font-semibold text-slate-900">
																Sesi pertemuan
															</h4>
															{(meet.sessionType || meet.meetingDate) && (
																<p className="mt-0.5 text-sm text-slate-500">
																	{[
																		meet.sessionType &&
																			sessionTypeLabel(meet.sessionType),
																		meet.meetingDate &&
																			new Date(
																				meet.meetingDate,
																			).toLocaleDateString("id-ID", {
																				day: "numeric",
																				month: "short",
																				year: "numeric",
																			}),
																	]
																		.filter(Boolean)
																		.join(" · ")}
																</p>
															)}
														</div>
														{!isEditingInfo ? (
															<Button
																variant="outline"
																className="h-11 w-full shrink-0 cursor-pointer px-4 sm:h-9 sm:w-auto"
																onClick={() => {
																	setMeetingForm({
																		label: meet.meetingLabel,
																		sessionType: meet.sessionType || "",
																		date: meet.meetingDate
																			? meet.meetingDate.split("T")[0]
																			: "",
																		desc: meet.description || "",
																		teachingLecturerOption: "utama",
																		teachingStatus: "terlaksana",
																		teachingNotes: "",
																	});
																	setEditingMeeting(meet.id);
																}}
															>
																Ubah sesi
															</Button>
														) : null}
													</div>

													{isEditingInfo ? (
														<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
															<div className="space-y-1.5">
																<Label
																	htmlFor={`meet-${meet.id}-label`}
																	className="text-sm font-medium text-slate-700"
																>
																	Judul pertemuan
																</Label>
																<Input
																	id={`meet-${meet.id}-label`}
																	className="h-11 text-sm sm:h-9"
																	value={meetingForm.label}
																	onChange={(e) =>
																		setMeetingForm({
																			...meetingForm,
																			label: e.target.value,
																		})
																	}
																/>
															</div>
															<div className="space-y-1.5">
																<Label
																	htmlFor={`meet-${meet.id}-type`}
																	className="text-sm font-medium text-slate-700"
																>
																	Jenis sesi
																</Label>
																<Select
																	value={meetingForm.sessionType || "teori"}
																	onValueChange={(val: any) =>
																		setMeetingForm({
																			...meetingForm,
																			sessionType: val,
																		})
																	}
																>
																	<SelectTrigger
																		id={`meet-${meet.id}-type`}
																		className="h-11 w-full text-sm sm:h-9"
																	>
																		<SelectValue placeholder="Pilih jenis sesi">
																			{sessionTypeLabel(
																				meetingForm.sessionType || "teori",
																			)}
																		</SelectValue>
																	</SelectTrigger>
																	<SelectContent className="w-auto min-w-(--anchor-width)">
																		<SelectItem value="teori">Teori</SelectItem>
																		<SelectItem value="praktik">
																			Praktik
																		</SelectItem>
																		<SelectItem value="keduanya">
																			Teori & Praktik
																		</SelectItem>
																	</SelectContent>
																</Select>
															</div>
															<div className="space-y-1.5">
																<Label
																	htmlFor={`meet-${meet.id}-date`}
																	className="text-sm font-medium text-slate-700"
																>
																	Tanggal
																</Label>
																<Input
																	id={`meet-${meet.id}-date`}
																	type="date"
																	className="h-11 text-sm sm:h-9"
																	value={meetingForm.date}
																	onChange={(e) =>
																		setMeetingForm({
																			...meetingForm,
																			date: e.target.value,
																		})
																	}
																/>
															</div>

															<div className="space-y-1.5 sm:col-span-3">
																<Label
																	htmlFor={`meet-${meet.id}-desc`}
																	className="text-sm font-medium text-slate-700"
																>
																	Topik silabus
																</Label>
																<Input
																	id={`meet-${meet.id}-desc`}
																	className="h-11 text-sm sm:h-9"
																	placeholder="Topik materi, capaian pembelajaran, atau silabus"
																	value={meetingForm.desc}
																	onChange={(e) =>
																		setMeetingForm({
																			...meetingForm,
																			desc: e.target.value,
																		})
																	}
																/>
															</div>

															{/* AKD-101/G7: tombol simpan di bawah form; G9: keterangan presensi mengajar */}
															<div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:col-span-3 sm:flex-row sm:items-center sm:justify-between">
																<p className="text-sm text-slate-500">
																	Kehadiran mengajar Anda tercatat otomatis saat
																	menyimpan sesi atau absen mahasiswa. Rekap ada
																	di{" "}
																	<Link
																		href={
																			user?.role === "dosen"
																				? "/dashboard/mata-kuliah/rekap-dosen"
																				: "/dashboard/akademik/absensi-dosen"
																		}
																		className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
																	>
																		{user?.role === "dosen"
																			? "Presensi"
																			: "Rekap Presensi Dosen"}
																	</Link>
																	.
																</p>
																<div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
																	<Button
																		variant="outline"
																		className="h-11 cursor-pointer sm:h-9"
																		onClick={() => setEditingMeeting(null)}
																	>
																		Batal
																	</Button>
																	<Button
																		className="h-11 cursor-pointer bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:h-9"
																		disabled={isSavingInfo === meet.id}
																		onClick={() => saveMeetingInfo(meet.id)}
																	>
																		{isSavingInfo === meet.id ? (
																			<Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
																		) : null}
																		Simpan sesi
																	</Button>
																</div>
															</div>
														</div>
													) : (
														<div className="mt-3 space-y-2">
															<p
																className={
																	meet.description
																		? "text-sm text-slate-700"
																		: "text-sm text-slate-400"
																}
															>
																{meet.description || "Belum ada topik silabus."}
															</p>
															<p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
																<span>
																	Mengajar:{" "}
																	<span className="font-medium text-slate-700 capitalize">
																		{meet.isTeamTeachingAttended
																			? "Team Teaching"
																			: meet.teachingStatus || "Belum diisi"}
																	</span>
																</span>
																<span aria-hidden>·</span>
																<Link
																	href={
																		user?.role === "dosen"
																			? "/dashboard/mata-kuliah/rekap-dosen"
																			: "/dashboard/akademik/absensi-dosen"
																	}
																	className="inline-flex min-h-11 items-center font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-0"
																>
																	{user?.role === "dosen"
																		? "Buka presensi mengajar"
																		: "Lihat absensi dosen"}
																</Link>
															</p>
														</div>
													)}
												</section>

												{/* Presensi & Input Nilai Card */}
												<div className="space-y-3">
													<div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
														<div>
															<h4 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
																Presensi Kehadiran & Nilai Mahasiswa Sesi Ini
															</h4>
															<p className="text-xs text-slate-500">
																{isUts
																	? "Fokus input Nilai Ujian Tengah Semester (0-100)"
																	: isUas
																		? "Fokus input Nilai Ujian Akhir Semester (0-100)"
																		: meet.sessionType === "praktik"
																			? "Fokus input Nilai Praktik (0-100)"
																			: meet.sessionType === "keduanya"
																				? "Input Nilai Teori & Praktik (0-100)"
																				: "Fokus input Nilai Teori (0-100)"}
															</p>
														</div>
													</div>

													{isExam && (
														<p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
															Sesi evaluasi {isUts ? "UTS" : "UAS"}: isi nilai
															ujian (0–100) dan verifikasi kehadiran ujian.
															Mahasiswa yang berhalangan ditandai{" "}
															<strong>Ujian Susulan</strong>.
														</p>
													)}

													{students.length === 0 ? (
														<div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200">
															<Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
															<p className="text-sm font-semibold text-slate-600">
																Belum ada mahasiswa terdaftar
															</p>
															<p className="text-xs text-slate-400 mt-0.5">
																Mahasiswa angkatan {course.cohort} atau
																mahasiswa tambahan akan tampil di sini.
															</p>
														</div>
													) : (
														<>
															<p className="text-[11px] text-slate-500 sm:hidden">
																Geser tabel ke samping untuk mengisi kehadiran
																dan nilai →
															</p>
															<div className="overflow-x-auto rounded-xl border border-slate-200">
																<Table>
																	<TableHeader className="bg-slate-50">
																		<TableRow>
																			<TableHead className="hidden w-12 text-center text-xs font-bold text-slate-700 sm:table-cell">
																				No
																			</TableHead>
																			<TableHead className="hidden w-28 text-xs font-bold text-slate-700 sm:table-cell">
																				NIM
																			</TableHead>
																			<TableHead className="text-xs font-bold text-slate-700">
																				Nama Mahasiswa
																			</TableHead>
																			<TableHead className="w-44 text-xs font-bold text-slate-700">
																				{isExam
																					? "Kehadiran Ujian"
																					: "Kehadiran"}
																			</TableHead>
																			<TableHead className="w-36 text-center text-xs font-bold text-slate-700">
																				Bukti Kehadiran
																			</TableHead>
																			{isExam ? (
																				<TableHead className="w-32 text-xs font-bold text-slate-700">
																					{isUts ? "Nilai UTS" : "Nilai UAS"}
																				</TableHead>
																			) : (
																				<>
																					{(!meet.sessionType ||
																						meet.sessionType === "teori" ||
																						meet.sessionType ===
																							"keduanya") && (
																						<TableHead className="w-28 text-xs font-bold text-slate-700">
																							Nilai Teori
																						</TableHead>
																					)}
																					{(!meet.sessionType ||
																						meet.sessionType === "praktik" ||
																						meet.sessionType ===
																							"keduanya") && (
																						<TableHead className="w-28 text-xs font-bold text-slate-700">
																							Nilai Praktik
																						</TableHead>
																					)}
																				</>
																			)}
																			<TableHead className="text-xs font-bold text-slate-700">
																				Catatan
																			</TableHead>
																		</TableRow>
																	</TableHeader>
																	<TableBody className="divide-y divide-slate-100">
																		{students.map((s, idx) => {
																			const currentEntry = attendanceData[
																				meet.id
																			]?.[s.id] || {
																				status: null,
																				theoryScore: "",
																				practicalScore: "",
																				notes: "",
																			};

																			return (
																				<TableRow
																					key={s.id}
																					className="hover:bg-slate-50/70"
																				>
																					<TableCell className="hidden text-center text-xs font-medium text-slate-500 sm:table-cell">
																						{idx + 1}
																					</TableCell>
																					<TableCell className="hidden text-xs font-mono font-medium text-slate-600 sm:table-cell">
																						{s.nim || "-"}
																					</TableCell>
																					<TableCell className="text-xs font-bold text-slate-900">
																						<div className="flex items-center gap-2">
																							<span>
																								{s.name}
																								<span className="block font-mono text-[11px] font-normal text-slate-500 sm:hidden">
																									{s.nim || "-"}
																								</span>
																							</span>
																							{manualParticipants.some(
																								(e) => e.studentId === s.id,
																							) ? (
																								<span className="text-[11px] font-medium text-slate-500">
																									{" "}
																									Peserta tambahan
																									{s.cohort &&
																									s.cohort !== course.cohort
																										? ` • Angkatan ${s.cohort}`
																										: ""}
																								</span>
																							) : s.cohort &&
																								s.cohort !== course.cohort ? (
																								<span className="text-[11px] font-medium text-slate-500">
																									{" "}
																									Angkatan {s.cohort}{" "}
																								</span>
																							) : null}
																						</div>
																					</TableCell>
																					<TableCell>
																						<Select
																							value={
																								currentEntry.status ||
																								"unselected"
																							}
																							onValueChange={(val) => {
																								const realVal =
																									val === "unselected"
																										? null
																										: val;
																								setAttendanceData((prev) => {
																									const meetMap =
																										prev[meet.id] || {};
																									return {
																										...prev,
																										[meet.id]: {
																											...meetMap,
																											[s.id]: {
																												...currentEntry,
																												status: realVal,
																											},
																										},
																									};
																								});
																							}}
																						>
																							<SelectTrigger
																								className={`h-11 sm:h-9 border-slate-300 bg-white text-base sm:text-sm ${
																									currentEntry.status
																										? "font-semibold text-slate-900"
																										: "text-slate-400"
																								}`}
																							>
																								<SelectValue placeholder="Pilih status">
																									{currentEntry.status
																										? (
																												{
																													hadir: isExam
																														? "Mengikuti Ujian"
																														: "Hadir",
																													susulan:
																														"Ujian Susulan",
																													izin: "Izin",
																													sakit: "Sakit",
																													alpha:
																														"Tanpa Keterangan",
																												} as Record<
																													string,
																													string
																												>
																											)[currentEntry.status] ||
																											currentEntry.status
																										: "Belum diisi"}
																								</SelectValue>
																							</SelectTrigger>
																							<SelectContent>
																								<SelectItem
																									value="unselected"
																									className="text-slate-400 text-xs"
																								>
																									- Belum Diisi -
																								</SelectItem>
																								{isExam ? (
																									<>
																										<SelectItem
																											value="hadir"
																											className="text-emerald-700 font-bold text-xs"
																										>
																											✓ Mengikuti Ujian
																										</SelectItem>
																										<SelectItem
																											value="susulan"
																											className="text-amber-700 font-bold text-xs"
																										>
																											⏳ Ujian Susulan
																										</SelectItem>
																										<SelectItem
																											value="izin"
																											className="text-blue-700 font-bold text-xs"
																										>
																											ℹ Izin
																										</SelectItem>
																										<SelectItem
																											value="sakit"
																											className="text-purple-700 font-bold text-xs"
																										>
																											✚ Sakit
																										</SelectItem>
																										<SelectItem
																											value="alpha"
																											className="text-red-700 font-bold text-xs"
																										>
																											✕ Tidak Hadir
																										</SelectItem>
																									</>
																								) : (
																									<>
																										<SelectItem
																											value="hadir"
																											className="text-emerald-700 font-bold text-xs"
																										>
																											✓ Hadir
																										</SelectItem>
																										<SelectItem
																											value="izin"
																											className="text-blue-700 font-bold text-xs"
																										>
																											ℹ Izin
																										</SelectItem>
																										<SelectItem
																											value="sakit"
																											className="text-amber-700 font-bold text-xs"
																										>
																											✚ Sakit
																										</SelectItem>
																										<SelectItem
																											value="alpha"
																											className="text-red-700 font-bold text-xs"
																										>
																											✕ Tanpa Keterangan
																										</SelectItem>
																									</>
																								)}
																							</SelectContent>
																						</Select>
																					</TableCell>

																					{/* Kolom Bukti Kehadiran (Selfie GPS) */}
																					<TableCell className="text-center">
																						{(() => {
																							const att = (
																								meet.attendances || []
																							).find(
																								(a: any) =>
																									a.studentId === s.id,
																							);
																							if (!att?.selfieUrl) {
																								return (
																									<span className="text-[11px] text-slate-400 italic">
																										Tanpa Bukti
																									</span>
																								);
																							}
																							return (
																								<Button
																									type="button"
																									variant="outline"
																									size="sm"
																									onClick={() =>
																										setSelectedSelfieRecord({
																											id: att.id || 0,
																											attendanceType: "kuliah",
																											title: `${course.name} - ${meet.meetingLabel}`,
																											student: {
																												id: s.id,
																												name: s.name,
																												nim: s.nim,
																												cohort: s.cohort,
																											},
																											status:
																												currentEntry.status ||
																												att.status ||
																												"hadir",
																											selfieUrl:
																												att.selfieUrl ||
																												undefined,
																											latitude:
																												att.latitude ||
																												undefined,
																											longitude:
																												att.longitude ||
																												undefined,
																											gpsAccuracy:
																												att.gpsAccuracy ||
																												undefined,
																											locationName:
																												att.locationName ||
																												undefined,
																											distanceFromCheckpoint:
																												att.distanceFromCheckpoint ||
																												undefined,
																											isWithinRadius:
																												att.isWithinRadius ??
																												true,
																											selfieTakenAt:
																												att.selfieTakenAt ||
																												undefined,
																											verificationStatus:
																												att.verificationStatus ||
																												"auto_approved",
																										})
																									}
																									className="h-9 gap-1.5 rounded-lg border-slate-200 px-2.5 text-xs font-semibold text-[#0517B0] hover:bg-slate-50 inline-flex items-center cursor-pointer"
																									title="Lihat foto selfie & peta lokasi GPS mahasiswa"
																								>
																									<Camera className="w-3.5 h-3.5" />
																									<span>Lihat Bukti</span>
																								</Button>
																							);
																						})()}
																					</TableCell>

																					{isExam ? (
																						<TableCell>
																							<Input
																								type="number"
																								min={0}
																								max={100}
																								placeholder="0 - 100"
																								className="h-11 sm:h-9 w-28 border-slate-300 bg-white font-mono text-base sm:text-sm font-semibold text-slate-900"
																								value={
																									currentEntry.theoryScore !==
																										undefined &&
																									currentEntry.theoryScore !==
																										null
																										? currentEntry.theoryScore
																										: ""
																								}
																								onKeyDown={(e) => {
																									if (
																										e.key === "-" ||
																										e.key === "e" ||
																										e.key === "E"
																									)
																										e.preventDefault();
																								}}
																								onChange={(e) => {
																									const val =
																										e.target.value === ""
																											? ""
																											: Math.max(
																													0,
																													Math.min(
																														100,
																														Number(
																															e.target.value,
																														) || 0,
																													),
																												);
																									setAttendanceData((prev) => {
																										const meetMap =
																											prev[meet.id] || {};
																										return {
																											...prev,
																											[meet.id]: {
																												...meetMap,
																												[s.id]: {
																													...currentEntry,
																													theoryScore: val,
																													practicalScore: "",
																												},
																											},
																										};
																									});
																								}}
																							/>
																						</TableCell>
																					) : (
																						<>
																							{(!meet.sessionType ||
																								meet.sessionType === "teori" ||
																								meet.sessionType ===
																									"keduanya") && (
																								<TableCell>
																									<Input
																										type="number"
																										min={0}
																										max={100}
																										placeholder="0 - 100"
																										className="h-11 sm:h-9 w-24 border-slate-300 bg-white font-mono text-base sm:text-sm font-semibold text-slate-900"
																										value={
																											currentEntry.theoryScore !==
																												undefined &&
																											currentEntry.theoryScore !==
																												null
																												? currentEntry.theoryScore
																												: ""
																										}
																										onKeyDown={(e) => {
																											if (
																												e.key === "-" ||
																												e.key === "e" ||
																												e.key === "E"
																											)
																												e.preventDefault();
																										}}
																										onChange={(e) => {
																											const val =
																												e.target.value === ""
																													? ""
																													: Math.max(
																															0,
																															Math.min(
																																100,
																																Number(
																																	e.target
																																		.value,
																																) || 0,
																															),
																														);
																											setAttendanceData(
																												(prev) => {
																													const meetMap =
																														prev[meet.id] || {};
																													return {
																														...prev,
																														[meet.id]: {
																															...meetMap,
																															[s.id]: {
																																...currentEntry,
																																theoryScore:
																																	val,
																															},
																														},
																													};
																												},
																											);
																										}}
																									/>
																								</TableCell>
																							)}

																							{(!meet.sessionType ||
																								meet.sessionType ===
																									"praktik" ||
																								meet.sessionType ===
																									"keduanya") && (
																								<TableCell>
																									<Input
																										type="number"
																										min={0}
																										max={100}
																										placeholder="0 - 100"
																										className="h-11 sm:h-9 w-24 border-slate-300 bg-white font-mono text-base sm:text-sm font-semibold text-slate-900"
																										value={
																											currentEntry.practicalScore !==
																												undefined &&
																											currentEntry.practicalScore !==
																												null
																												? currentEntry.practicalScore
																												: ""
																										}
																										onKeyDown={(e) => {
																											if (
																												e.key === "-" ||
																												e.key === "e" ||
																												e.key === "E"
																											)
																												e.preventDefault();
																										}}
																										onChange={(e) => {
																											const val =
																												e.target.value === ""
																													? ""
																													: Math.max(
																															0,
																															Math.min(
																																100,
																																Number(
																																	e.target
																																		.value,
																																) || 0,
																															),
																														);
																											setAttendanceData(
																												(prev) => {
																													const meetMap =
																														prev[meet.id] || {};
																													return {
																														...prev,
																														[meet.id]: {
																															...meetMap,
																															[s.id]: {
																																...currentEntry,
																																practicalScore:
																																	val,
																															},
																														},
																													};
																												},
																											);
																										}}
																									/>
																								</TableCell>
																							)}
																						</>
																					)}

																					<TableCell>
																						<Input
																							placeholder="Catatan keaktifan/kinerja..."
																							className="h-11 sm:h-9 border-slate-300 bg-white text-base sm:text-sm"
																							value={currentEntry.notes || ""}
																							onChange={(e) => {
																								const noteVal = e.target.value;
																								setAttendanceData((prev) => {
																									const meetMap =
																										prev[meet.id] || {};
																									return {
																										...prev,
																										[meet.id]: {
																											...meetMap,
																											[s.id]: {
																												...currentEntry,
																												notes: noteVal,
																											},
																										},
																									};
																								});
																							}}
																						/>
																					</TableCell>
																				</TableRow>
																			);
																		})}
																	</TableBody>
																</Table>
															</div>
															<div className="flex justify-end pt-1">
																<Button
																	className="h-11 w-full bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:w-auto"
																	disabled={isSavingAttendance === meet.id}
																	onClick={() => saveAttendances(meet.id)}
																>
																	{isSavingAttendance === meet.id ? (
																		<Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
																	) : (
																		<Save className="mr-1.5 h-4 w-4" />
																	)}
																	Simpan Presensi & Nilai
																</Button>
															</div>
														</>
													)}
												</div>
											</AccordionContent>
										</AccordionItem>
									);
								})}
							</Accordion>
						</CardContent>
					</Card>
				</TabsContent>

				{/* TAB 2: DAFTAR PESERTA KELAS */}
				{/* AKD-122/124/125: bobot, remedial & catatan akhir semester */}
				<TabsContent value="nilai-akhir">
					<TabNilaiAkhir
						courseId={course.id}
						courseType={course.type}
						gradeWeights={course.gradeWeights}
						canEdit={
							hasRole(user, "akademik", "superadmin") ||
							course.dosenId === user?.id ||
							course.dosenPendampingId === user?.id
						}
						onSaved={() => fetchData(true)}
					/>
				</TabsContent>

				<TabsContent value="peserta" className="space-y-6">
					{/* Peserta kelas diambil dari KRS yang disetujui PA (AKD-091); tambahan manual terpisah */}
					<section className="rounded-xl border border-slate-200 bg-white">
						<div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
							<div className="min-w-0">
								<h2 className="text-base font-semibold text-slate-900">
									Peserta {course.name}
								</h2>
								<p className="text-xs text-slate-500 sm:text-sm">
									{krsParticipants.length} dari KRS yang disetujui
									{manualParticipants.length > 0
										? `, ${manualParticipants.length} tambahan manual`
										: ""}
									.
								</p>
							</div>
							{(user?.role === "superadmin" ||
								user?.role === "akademik" ||
								user?.role === "dosen") && (
								<Button
									onClick={() => {
										setSelectedCandidates([]);
										setEnrollNotes("");
										setEnrollSearchQuery("");
										setCandidateStudents([]);
										setIsAddEnrollOpen(true);
										searchCandidates("");
									}}
									className="h-11 w-full gap-1.5 bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:w-auto"
								>
									<UserPlus className="h-4 w-4" />
									Tambah Mahasiswa
								</Button>
							)}
						</div>

						<div className="space-y-3 border-t border-slate-200 p-4 sm:p-5">
							<div className="relative w-full sm:max-w-xs">
								<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
								<Input
									placeholder="Cari nama atau NIM..."
									value={pesertaQuery}
									onChange={(e) => setPesertaQuery(e.target.value)}
									className="h-11 border-slate-200 bg-white pl-9 text-base sm:h-10 sm:text-sm"
								/>
							</div>

							<div className="overflow-x-auto rounded-xl border border-slate-200">
								<Table>
									<TableHeader className="bg-slate-50">
										<TableRow>
											<TableHead className="w-12 text-center text-xs font-bold text-slate-700">
												No
											</TableHead>
											<TableHead className="w-32 text-xs font-bold text-slate-700">
												NIM
											</TableHead>
											<TableHead className="text-xs font-bold text-slate-700">
												Nama Mahasiswa
											</TableHead>
											<TableHead className="w-24 text-xs font-bold text-slate-700">
												Angkatan
											</TableHead>
											<TableHead className="w-36 text-xs font-bold text-slate-700">
												Peminatan
											</TableHead>
											<TableHead className="w-28 text-xs font-bold text-slate-700">
												Keikutsertaan
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody className="divide-y divide-slate-100">
										{krsParticipants
											.filter((e) => {
												if (!pesertaQuery) return true;
												const q = pesertaQuery.toLowerCase();
												return (
													(e.student?.name || "").toLowerCase().includes(q) ||
													(e.student?.nim || "").toLowerCase().includes(q)
												);
											})
											.map((e, idx) => (
												<TableRow key={e.id} className="hover:bg-slate-50/70">
													<TableCell className="text-center text-xs font-medium text-slate-500">
														{idx + 1}
													</TableCell>
													<TableCell className="font-mono text-xs font-medium text-slate-700">
														{e.student?.nim || "-"}
													</TableCell>
													<TableCell className="text-xs font-semibold text-slate-900">
														{e.student?.name}
													</TableCell>
													<TableCell className="text-xs text-slate-700">
														{e.student?.cohort}
													</TableCell>
													<TableCell>
														{e.student?.subProgram ? (
															<PeminatanBadge
																subProgram={e.student.subProgram}
																size="xs"
															/>
														) : (
															<span className="text-xs text-slate-400">-</span>
														)}
													</TableCell>
													<TableCell className="text-xs text-slate-600">
														{e.source === "mengulang" ? "Mengulang" : "Paket"}
													</TableCell>
												</TableRow>
											))}
										{krsParticipants.length === 0 && (
											<TableRow>
												<TableCell
													colSpan={6}
													className="py-8 text-center text-sm text-slate-500"
												>
													Belum ada mahasiswa dengan KRS disetujui untuk kelas
													ini.
												</TableCell>
											</TableRow>
										)}
									</TableBody>
								</Table>
							</div>
						</div>
					</section>

					<section className="rounded-xl border border-slate-200 bg-white">
						<div className="p-4 sm:p-5">
							<h2 className="text-base font-semibold text-slate-900">
								Peserta tambahan ({manualParticipants.length})
							</h2>
							<p className="text-xs text-slate-500 sm:text-sm">
								Mahasiswa yang ditambahkan manual di luar KRS (mis. lintas
								angkatan).
							</p>
						</div>
						{manualParticipants.length === 0 ? (
							<p className="border-t border-slate-200 px-4 py-6 text-center text-sm text-slate-500 sm:px-5">
								Belum ada peserta tambahan.
							</p>
						) : (
							<div className="overflow-x-auto border-t border-slate-200">
								<Table>
									<TableHeader className="bg-slate-50">
										<TableRow>
											<TableHead className="w-12 text-center text-xs font-bold text-slate-700">
												No
											</TableHead>
											<TableHead className="w-32 text-xs font-bold text-slate-700">
												NIM
											</TableHead>
											<TableHead className="text-xs font-bold text-slate-700">
												Nama Mahasiswa
											</TableHead>
											<TableHead className="w-24 text-xs font-bold text-slate-700">
												Angkatan
											</TableHead>
											<TableHead className="text-xs font-bold text-slate-700">
												Catatan
											</TableHead>
											<TableHead className="w-40 text-xs font-bold text-slate-700">
												Didaftarkan oleh
											</TableHead>
											<TableHead className="w-16 text-right text-xs font-bold text-slate-700">
												Aksi
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody className="divide-y divide-slate-100">
										{manualParticipants.map((enr, idx) => (
											<TableRow key={enr.id} className="hover:bg-slate-50/70">
												<TableCell className="text-center text-xs font-medium text-slate-500">
													{idx + 1}
												</TableCell>
												<TableCell className="font-mono text-xs font-medium text-slate-700">
													{enr.student?.nim || "-"}
												</TableCell>
												<TableCell className="text-xs font-semibold text-slate-900">
													{enr.student?.name}
												</TableCell>
												<TableCell className="text-xs text-slate-700">
													{enr.student?.cohort}
												</TableCell>
												<TableCell className="text-xs text-slate-600">
													{enr.notes || "-"}
												</TableCell>
												<TableCell className="text-xs text-slate-600">
													<span className="font-medium text-slate-800">
														{enr.addedBy?.fullName ||
															enr.addedBy?.username ||
															"Admin"}
													</span>
													<span className="block text-[11px] text-slate-400">
														{new Date(enr.createdAt).toLocaleDateString(
															"id-ID",
															{
																day: "numeric",
																month: "short",
																year: "numeric",
															},
														)}
													</span>
												</TableCell>
												<TableCell className="text-right">
													{(user?.role === "superadmin" ||
														user?.role === "akademik" ||
														user?.role === "dosen") && (
														<Button
															variant="ghost"
															size="icon"
															onClick={() => {
																setEnrollToDelete(enr);
																setDeleteEnrollConfirmOpen(true);
															}}
															aria-label="Hapus mahasiswa dari mata kuliah ini"
															className="h-11 w-11 text-red-600 hover:bg-red-50 hover:text-red-700"
															title="Hapus Mahasiswa dari Mata Kuliah Ini"
														>
															<Trash2 className="h-4 w-4" />
														</Button>
													)}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</div>
						)}
					</section>
				</TabsContent>

				{/* TAB 3: ANGGARAN PRAKTIK */}
				{course.type === "praktik" && (
					<TabsContent value="anggaran">
						<TabAnggaranPraktik
							courseId={courseId}
							currentCourse={course}
							canEdit={
								user?.role === "dosen" ||
								user?.role === "akademik" ||
								user?.role === "superadmin"
							}
						/>
					</TabsContent>
				)}
			</Tabs>

			{/* Modal Dialog: Tambah Mahasiswa (Multi-Select) */}
			<Dialog open={isAddEnrollOpen} onOpenChange={setIsAddEnrollOpen}>
				<DialogContent className="sm:max-w-[650px]">
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-lg text-slate-900">
							<UserPlus className="w-5 h-5 text-[#0517B0]" />
							Tambah Mahasiswa ke Kelas
						</DialogTitle>
						<DialogDescription className="text-xs text-slate-500">
							Mata kuliah: {course.name} ({course.code})
						</DialogDescription>
					</DialogHeader>

					<form onSubmit={handleAddEnrollment} className="space-y-4 pt-2">
						{/* Search Input */}
						<div className="space-y-1.5">
							<Label className="text-xs font-semibold text-slate-700">
								Cari Mahasiswa (Nama, NIM, atau Angkatan)
							</Label>
							<div className="relative">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
								<Input
									placeholder="Ketik nama mahasiswa atau NIM..."
									className="pl-9 h-9 text-xs border-slate-200 bg-white"
									value={enrollSearchQuery}
									onChange={(e) => {
										const val = e.target.value;
										setEnrollSearchQuery(val);
										searchCandidates(val);
									}}
								/>
							</div>
						</div>

						{/* Candidate List Box with Select All Header */}
						<div className="space-y-1.5">
							<div className="flex items-center justify-between">
								<Label className="text-xs font-semibold text-slate-700">
									Daftar Mahasiswa ({candidateStudents.length} Ditemukan)
								</Label>
								{candidateStudents.length > 0 && (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={toggleSelectAllCandidates}
										className="h-6 px-2 text-[11px] font-bold text-[#0517B0] hover:bg-blue-50"
									>
										{candidateStudents.every((c) =>
											selectedCandidates.some((sc) => sc.id === c.id),
										)
											? "Batalkan Semua"
											: "Pilih Semua Hasil"}
									</Button>
								)}
							</div>
							<div className="border border-slate-200 rounded-xl max-h-52 overflow-y-auto divide-y divide-slate-100 bg-slate-50/40">
								{isSearchingCandidates ? (
									<div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
										<Loader2 className="w-4 h-4 animate-spin text-[#0517B0]" />
										Mencari data mahasiswa...
									</div>
								) : candidateStudents.length === 0 ? (
									<div className="p-6 text-center text-xs text-slate-400">
										{enrollSearchQuery
											? "Tidak ada mahasiswa ditemukan yang cocok."
											: "Ketik kata kunci pencarian untuk menampilkan mahasiswa."}
									</div>
								) : (
									candidateStudents.map((cand) => {
										const isSelected = selectedCandidates.some(
											(c) => c.id === cand.id,
										);
										return (
											<div
												key={cand.id}
												onClick={() => toggleCandidate(cand)}
												className={`p-3 flex items-center justify-between cursor-pointer transition-colors ${
													isSelected
														? "bg-blue-50/90 border-l-4 border-[#0517B0]"
														: "hover:bg-white"
												}`}
											>
												<div className="flex items-center gap-2.5">
													<div
														className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
															isSelected
																? "border-[#0517B0] bg-[#0517B0] text-white"
																: "border-slate-300 bg-white"
														}`}
													>
														{isSelected && (
															<Check className="w-3 h-3 stroke-[3]" />
														)}
													</div>
													<div>
														<p className="text-xs font-bold text-slate-900">
															{cand.name}
														</p>
														<p className="text-[11px] text-slate-500 font-mono">
															{cand.nim || "Tanpa NIM"}
														</p>
													</div>
												</div>
												<div className="flex items-center gap-2">
													<Badge
														variant="outline"
														className="text-[10px] font-bold border-slate-200 bg-white text-slate-700"
													>
														Angkatan {cand.cohort}
													</Badge>
													{cand.subProgram && (
														<PeminatanBadge
															subProgram={cand.subProgram}
															size="xs"
														/>
													)}
												</div>
											</div>
										);
									})
								)}
							</div>
						</div>

						{/* Selected Candidates Tags & Clear button */}
						{selectedCandidates.length > 0 && (
							<div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl space-y-2">
								<div className="flex items-center justify-between text-xs">
									<span className="font-bold text-blue-900 flex items-center gap-1.5">
										<UserCheck className="w-4 h-4 text-[#0517B0]" />
										{selectedCandidates.length} Mahasiswa Terpilih:
									</span>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => setSelectedCandidates([])}
										className="h-5 px-1.5 text-[11px] text-slate-500 hover:text-red-600"
									>
										Hapus Semua
									</Button>
								</div>
								<div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
									{selectedCandidates.map((cand) => (
										<span
											key={cand.id}
											className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-blue-200 text-blue-900 rounded-md text-[11px] font-medium shadow-2xs"
										>
											{cand.name} (A-{cand.cohort})
											<button
												type="button"
												onClick={(e) => {
													e.stopPropagation();
													toggleCandidate(cand);
												}}
												className="text-slate-400 hover:text-red-600 ml-0.5"
											>
												<X className="w-3 h-3" />
											</button>
										</span>
									))}
								</div>
							</div>
						)}

						{/* Notes Input */}
						<div className="space-y-1.5">
							<Label className="text-xs font-semibold text-slate-700">
								Catatan / Keterangan (Opsional)
							</Label>
							<Input
								placeholder="Cth: Mengulang mata kuliah, transfer kredit, dll."
								className="border-slate-200 bg-white h-9 text-xs"
								value={enrollNotes}
								onChange={(e) => setEnrollNotes(e.target.value)}
							/>
						</div>

						{/* Footer Actions */}
						<DialogFooter className="pt-3">
							<Button
								type="button"
								variant="outline"
								onClick={() => setIsAddEnrollOpen(false)}
							>
								Batal
							</Button>
							<Button
								type="submit"
								disabled={selectedCandidates.length === 0 || isSubmittingEnroll}
								className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold"
							>
								{isSubmittingEnroll ? (
									<Loader2 className="w-4 h-4 mr-2 animate-spin" />
								) : (
									<UserPlus className="w-4 h-4 mr-2" />
								)}
								Daftarkan{" "}
								{selectedCandidates.length > 0
									? `${selectedCandidates.length} `
									: ""}
								Mahasiswa
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			{/* AlertDialog: Hapus Mahasiswa dari Mata Kuliah */}
			<AlertDialog
				open={deleteEnrollConfirmOpen}
				onOpenChange={setDeleteEnrollConfirmOpen}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							Hapus Mahasiswa dari Mata Kuliah?
						</AlertDialogTitle>
						<AlertDialogDescription>
							Apakah Anda yakin ingin menghapus{" "}
							<strong className="text-slate-800 font-bold">
								{enrollToDelete?.student?.name}
							</strong>{" "}
							(Angkatan {enrollToDelete?.student?.cohort}) dari peserta mata
							kuliah <strong>{course.name}</strong>?
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isDeletingEnroll}>
							Batal
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDeleteEnrollment}
							disabled={isDeletingEnroll}
							className="bg-red-600 hover:bg-red-700 text-white"
						>
							{isDeletingEnroll ? (
								<Loader2 className="h-4 w-4 animate-spin mr-2" />
							) : null}
							Ya, Hapus Mahasiswa
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Dialog Modal: Generate Tanggal Perkuliahan Otomatis */}
			<Dialog open={isGenerateDatesOpen} onOpenChange={setIsGenerateDatesOpen}>
				<DialogContent className="max-w-md rounded-2xl">
					<DialogHeader>
						<DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
							<Calendar className="w-5 h-5 text-blue-600" />
							Generate Tanggal Perkuliahan Otomatis
						</DialogTitle>
					</DialogHeader>

					<div className="space-y-4 py-2">
						<div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1">
							<p>
								<strong>Mata Kuliah:</strong> {course.name} ({course.code})
							</p>
							<p>
								<strong>Angkatan / Rombel:</strong> Angkatan {course.cohort} •{" "}
								{course.rombel || "Kelas A"}
							</p>
						</div>

						<div className="space-y-1.5">
							<Label className="text-xs font-semibold text-slate-700">
								Tanggal Pertemuan Pertama (Sesi 1){" "}
								<span className="text-red-500">*</span>
							</Label>
							<Input
								type="date"
								value={generateStartDate}
								onChange={(e) => setGenerateStartDate(e.target.value)}
								className="h-9 text-xs rounded-xl border-slate-300"
							/>
							<p className="text-[11px] text-slate-500">
								Pilih tanggal perkuliahan pertama dimulai pada kalender
								akademik.
							</p>
						</div>

						{generateStartDate && (
							<div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 text-xs space-y-2">
								<p className="font-semibold text-slate-700 flex items-center justify-between">
									<span>Pratinjau Jadwal Perkuliahan:</span>
									<span className="text-[10px] text-blue-600 font-mono font-normal">
										16 Pertemuan
									</span>
								</p>
								<div className="max-h-44 overflow-y-auto space-y-1 pr-1 font-mono text-[11px]">
									{previewDates.map((p, i) => (
										<div
											key={i}
											className={`flex justify-between py-1 px-1.5 rounded border-b border-slate-100 last:border-none ${
												p.label.includes("UTS")
													? "bg-amber-100/60 font-bold text-amber-900"
													: p.label.includes("UAS")
														? "bg-rose-100/60 font-bold text-rose-900"
														: ""
											}`}
										>
											<span className="text-slate-600">{p.label}:</span>
											<span className="font-semibold text-slate-800">
												{p.date}
											</span>
										</div>
									))}
								</div>
							</div>
						)}
					</div>

					<DialogFooter className="gap-2 pt-2 border-t border-slate-100">
						<Button
							variant="outline"
							onClick={() => setIsGenerateDatesOpen(false)}
							disabled={isGeneratingDates}
							className="rounded-xl text-xs"
						>
							Batal
						</Button>
						<Button
							onClick={handleGenerateDatesSubmit}
							disabled={isGeneratingDates || !generateStartDate}
							className="bg-[#0517B0] hover:bg-blue-900 text-white rounded-xl text-xs font-semibold"
						>
							{isGeneratingDates && (
								<Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
							)}
							Terapkan Tanggal Sesi
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Modal Detail & Verifikasi Foto Selfie GPS Mahasiswa */}
			{selectedSelfieRecord && (
				<SelfieDetailModal
					record={selectedSelfieRecord}
					onClose={() => setSelectedSelfieRecord(null)}
					onVerifySuccess={() => {
						fetchData();
					}}
				/>
			)}
		</div>
	);
}
