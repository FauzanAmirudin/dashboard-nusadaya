"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";

type CourseOption = {
	id: number;
	code: string;
	name: string;
	sks: number;
	rombel: string;
	cohort: number;
	type: "teori" | "praktik";
	dosenId: number;
	dosen: { id: number; fullName: string };
	dosenPendampingId: number | null;
	dosenPendamping: { id: number; fullName: string } | null;
};

type MeetingItem = {
	id: number;
	meetingNumber: number;
	meetingType: string;
	meetingLabel: string;
	sessionType: "teori" | "praktik" | "keduanya" | null;
	meetingDate: string | null;
	description: string | null;
	dosenPengajarId: number | null;
	attendedDosenIds: number[] | null;
	isTeamTeachingAttended: boolean | null;
	teachingStatus: string | null;
	teachingNotes: string | null;
	dosenPengajar?: { id: number; fullName: string } | null;
};

export default function PresensiMengajarDosenPage() {
	const { user, hasHydrated } = useAuthStore();

	const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
	const [isLoadingCourses, setIsLoadingCourses] = useState(false);
	const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);

	const [courseMeetings, setCourseMeetings] = useState<MeetingItem[]>([]);
	const [isLoadingMeetings, setIsLoadingMeetings] = useState(false);

	// Modal Edit / Input Absen Pertemuan
	const [isEditModalOpen, setIsEditModalOpen] = useState(false);
	const [isSavingMeeting, setIsSavingMeeting] = useState(false);
	const [selectedMeetingItem, setSelectedMeetingItem] =
		useState<MeetingItem | null>(null);

	const [meetingForm, setMeetingForm] = useState({
		meetingId: 0,
		meetingNumber: 1,
		meetingLabel: "",
		date: "",
		sessionType: "teori" as "teori" | "praktik" | "keduanya",
		teachingStatus: "terlaksana" as
			| "terlaksana"
			| "jadwal_ulang"
			| "dibatalkan",
		description: "",
		teachingNotes: "",
	});

	const fetchApi = async (url: string, options: RequestInit = {}) => {
		const token = getToken();
		const headers: HeadersInit = { "Content-Type": "application/json" };
		if (token) headers["Authorization"] = `Bearer ${token}`;
		const res = await fetch(`${API_URL}${url}`, {
			...options,
			headers: { ...headers, ...(options.headers || {}) },
		});
		return res;
	};

	// Selected course object
	const selectedCourse = useMemo(() => {
		return coursesList.find((c) => c.id === selectedCourseId) || null;
	}, [coursesList, selectedCourseId]);

	// Fetch courses for Lecturer
	const fetchCourses = async () => {
		setIsLoadingCourses(true);
		try {
			const res = await fetchApi("/courses");
			const json = await res.json();
			if (res.ok && json.success) {
				const list: CourseOption[] = json.data || [];
				setCoursesList(list);
				if (list.length > 0 && !selectedCourseId) {
					setSelectedCourseId(list[0].id);
				}
			} else {
				toast.error(json.message || "Gagal memuat mata kuliah");
			}
		} catch (err: any) {
			toast.error("Gagal memuat daftar mata kuliah");
		} finally {
			setIsLoadingCourses(false);
		}
	};

	// Select meeting and populate form
	const selectMeetingForEdit = (
		meet: MeetingItem,
		courseObj?: CourseOption | null,
	) => {
		const targetCourse = courseObj || selectedCourse;
		setSelectedMeetingItem(meet);

		setMeetingForm({
			meetingId: meet.id,
			meetingNumber: meet.meetingNumber,
			meetingLabel: meet.meetingLabel,
			date: meet.meetingDate ? meet.meetingDate.split("T")[0] : "",
			sessionType: (meet.sessionType || targetCourse?.type || "teori") as any,
			teachingStatus: (meet.teachingStatus as any) || "terlaksana",
			description: meet.description || "",
			teachingNotes: meet.teachingNotes || "",
		});
	};

	// Open modal for editing session attendance
	const handleOpenEditModal = (meet: MeetingItem) => {
		selectMeetingForEdit(meet);
		setIsEditModalOpen(true);
	};

	// Fetch meetings for selected course
	const fetchMeetings = async (courseId: number) => {
		setIsLoadingMeetings(true);
		try {
			const res = await fetchApi(`/courses/${courseId}/meetings`);
			const json = await res.json();
			if (res.ok && json.success) {
				const meets: MeetingItem[] = (json.data || []).filter(
					(m: any) => m.meetingNumber >= 1 && m.meetingNumber <= 60, // batas wajar jumlah pertemuan MK (16, 30, dst.)
				);
				meets.sort((a, b) => a.meetingNumber - b.meetingNumber);
				setCourseMeetings(meets);
			} else {
				toast.error(json.message || "Gagal memuat jadwal pertemuan");
			}
		} catch {
			toast.error("Gagal memuat rincian sesi pertemuan");
		} finally {
			setIsLoadingMeetings(false);
		}
	};

	// When course changes, fetch its meetings
	useEffect(() => {
		if (selectedCourseId) {
			fetchMeetings(selectedCourseId);
		}
	}, [selectedCourseId]);

	// Real-time synchronization listener across tabs/panels
	useEffect(() => {
		const handleAttendanceSync = () => {
			if (selectedCourseId) {
				fetchMeetings(selectedCourseId);
			}
		};

		window.addEventListener("attendance-updated", handleAttendanceSync);
		return () => {
			window.removeEventListener("attendance-updated", handleAttendanceSync);
		};
	}, [selectedCourseId]);

	// Initial data loading
	useEffect(() => {
		if (hasHydrated && user) {
			fetchCourses();
		}
	}, [hasHydrated, user]);

	// Save Absensi Sesi inside Modal (otomatis sesuai akun dosen yang login)
	const handleSaveAttendance = async () => {
		if (!selectedCourse || !meetingForm.meetingId) {
			toast.error("Pilih pertemuan yang akan diabsen terlebih dahulu");
			return;
		}

		setIsSavingMeeting(true);
		try {
			const patchPayload = {
				meetingLabel: meetingForm.meetingLabel,
				sessionType: meetingForm.sessionType || null,
				meetingDate: meetingForm.date || undefined,
				description: meetingForm.description || null,
				teachingStatus: meetingForm.teachingStatus || "terlaksana",
				teachingNotes: meetingForm.teachingNotes || null,
			};

			const res = await fetchApi(
				`/courses/${selectedCourse.id}/meetings/${meetingForm.meetingId}`,
				{
					method: "PATCH",
					body: JSON.stringify(patchPayload),
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal menyimpan absensi dosen");
			}

			toast.success(
				`Presensi mengajar Pertemuan ${meetingForm.meetingNumber} berhasil disimpan!`,
			);

			// Close modal
			setIsEditModalOpen(false);

			// Refresh meetings
			await fetchMeetings(selectedCourse.id);

			// Dispatch real-time event for other panels
			window.dispatchEvent(
				new CustomEvent("attendance-updated", {
					detail: {
						courseId: selectedCourse.id,
						meetingId: meetingForm.meetingId,
					},
				}),
			);
		} catch (err: any) {
			toast.error(err.message || "Gagal menyimpan absensi dosen");
		} finally {
			setIsSavingMeeting(false);
		}
	};

	// Statistics for active selected course
	const courseStats = useMemo(() => {
		if (!courseMeetings.length) {
			return { terlaksana: 0, tunggal: 0, teamTeaching: 0, kehadiranSaya: 0 };
		}
		const currentUserId = user?.id ? Number(user.id) : null;
		const terlaksana = courseMeetings.filter(
			(m) =>
				m.teachingStatus === "terlaksana" ||
				Boolean(m.dosenPengajarId) ||
				(Array.isArray(m.attendedDosenIds) && m.attendedDosenIds.length > 0),
		).length;
		const teamTeaching = courseMeetings.filter(
			(m) =>
				Boolean(m.isTeamTeachingAttended) ||
				(Array.isArray(m.attendedDosenIds) && m.attendedDosenIds.length > 1),
		).length;
		const tunggal = Math.max(0, terlaksana - teamTeaching);

		const kehadiranSaya = courseMeetings.filter((m) => {
			const attended =
				Array.isArray(m.attendedDosenIds) && m.attendedDosenIds.length > 0
					? m.attendedDosenIds
					: m.dosenPengajarId
						? [m.dosenPengajarId]
						: [];
			return currentUserId ? attended.includes(currentUserId) : false;
		}).length;

		return { terlaksana, tunggal, teamTeaching, kehadiranSaya };
	}, [courseMeetings, user]);

	const utsMeeting = Math.floor(courseMeetings.length / 2);

	const getMeetingInfo = (meet: MeetingItem) => {
		const isExam =
			meet.meetingNumber === utsMeeting ||
			meet.meetingNumber === courseMeetings.length;
		const attendedIds: number[] =
			Array.isArray(meet.attendedDosenIds) && meet.attendedDosenIds.length > 0
				? meet.attendedDosenIds
				: meet.dosenPengajarId
					? [meet.dosenPengajarId]
					: [];
		const currentUserId = user?.id ? Number(user.id) : null;
		const isTeamTeaching =
			Boolean(meet.isTeamTeachingAttended) || attendedIds.length > 1;
		const isAttendedByMe = currentUserId
			? attendedIds.includes(currentUserId)
			: false;
		const mainDosenId = selectedCourse?.dosenId || selectedCourse?.dosen?.id;
		const coDosenId =
			selectedCourse?.dosenPendampingId || selectedCourse?.dosenPendamping?.id;
		const isUserMain = currentUserId === mainDosenId;
		const partnerId = isUserMain ? coDosenId : mainDosenId;
		const partnerName = isUserMain
			? selectedCourse?.dosenPendamping?.fullName || "Dosen Pendamping"
			: selectedCourse?.dosen?.fullName || "Dosen Utama";
		const isPartnerAttended = partnerId
			? attendedIds.includes(partnerId)
			: false;
		const fallbackName =
			meet.dosenPengajar?.fullName ||
			(mainDosenId && attendedIds.includes(mainDosenId)
				? selectedCourse?.dosen?.fullName
				: selectedCourse?.dosenPendamping?.fullName) ||
			"Dosen Pengajar";
		const attendanceText = isTeamTeaching
			? "Keduanya hadir (team teaching)"
			: attendedIds.length === 0
				? "Belum ada absensi"
				: isAttendedByMe
					? "Anda (tunggal)"
					: isPartnerAttended
						? `${partnerName} (tunggal)`
						: `${fallbackName} (tunggal)`;
		const status = meet.teachingStatus;
		const statusText =
			status === "terlaksana"
				? "Terlaksana"
				: status === "jadwal_ulang"
					? "Jadwal ulang"
					: status === "dibatalkan"
						? "Dibatalkan"
						: status
							? status.replace("_", " ")
							: "Belum diisi";
		const statusClass =
			status === "terlaksana"
				? "border-emerald-200 bg-emerald-50 text-emerald-700"
				: status === "jadwal_ulang"
					? "border-amber-200 bg-amber-50 text-amber-800"
					: status === "dibatalkan"
						? "border-rose-200 bg-rose-50 text-rose-700"
						: "border-slate-200 bg-slate-100 text-slate-600";
		const dateText = meet.meetingDate
			? new Date(meet.meetingDate).toLocaleDateString("id-ID", {
					day: "numeric",
					month: "short",
					year: "numeric",
				})
			: "Tanggal belum diatur";
		return {
			isExam,
			attendanceText,
			attendanceClass:
				isAttendedByMe || isTeamTeaching
					? "text-emerald-700"
					: attendedIds.length > 0
						? "text-slate-700"
						: "text-slate-400",
			statusText,
			statusClass,
			dateText,
			actionLabel: isAttendedByMe
				? "Edit Absensi"
				: isPartnerAttended
					? "Ikut Hadir"
					: "Isi Absen",
			isAttendedByMe,
			isSoloMe: isAttendedByMe && !isTeamTeaching,
			actionClass: cn(
				"h-11 shrink-0 px-3 text-sm font-medium md:h-9",
				isAttendedByMe
					? "border-slate-200 text-slate-700"
					: "bg-[#0517B0] text-white hover:bg-[#0517B0]/90",
			),
		};
	};

	return (
		<div className="mx-auto max-w-7xl space-y-6 pb-12">
			<header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
					Presensi mengajar
				</h1>
				{(user?.roles?.includes("akademik") ||
					user?.roles?.includes("superadmin")) && (
					<Link href="/dashboard/akademik/absensi-dosen">
						<Button
							variant="outline"
							className="h-11 w-full border-slate-200 text-sm font-medium text-slate-700 sm:h-9 sm:w-auto"
						>
							Rekap Presensi Dosen
						</Button>
					</Link>
				)}
			</header>

			{/* Pemilih mata kuliah + ringkasan */}
			<section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
				<div className="space-y-1.5">
					<Label
						htmlFor="rekap-dosen-course"
						className="text-sm font-medium text-slate-700"
					>
						Mata kuliah
					</Label>
					<Select
						value={selectedCourseId ? selectedCourseId.toString() : ""}
						onValueChange={(val) => setSelectedCourseId(Number(val))}
						disabled={isLoadingCourses || coursesList.length === 0}
					>
						<SelectTrigger
							id="rekap-dosen-course"
							className="h-11 w-full min-w-0 border-slate-200 bg-white text-sm font-medium text-slate-900 sm:h-10 sm:max-w-xl"
						>
							<SelectValue placeholder="Pilih mata kuliah" className="min-w-0">
								<span className="truncate">
									{selectedCourse
										? `${selectedCourse.name} · ${selectedCourse.code}`
										: "Pilih mata kuliah"}
								</span>
							</SelectValue>
						</SelectTrigger>
						<SelectContent className="max-h-80 w-auto min-w-(--anchor-width) max-w-[calc(100vw-2rem)]">
							{coursesList.map((c) => (
								<SelectItem
									key={c.id}
									value={c.id.toString()}
									className="[&>div:first-child]:min-w-0 [&>div:first-child]:shrink [&>div:first-child]:whitespace-normal"
								>
									<span className="flex min-w-0 flex-col text-left">
										<span className="break-words text-sm font-medium text-slate-900">
											{c.name}
										</span>
										<span className="truncate text-xs text-slate-500">
											{c.code} · {c.rombel || "Semua Rombel"} · {c.sks} SKS ·
											Angk. {c.cohort}
											{c.dosenPendamping ? " · Team teaching" : ""}
										</span>
									</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				{selectedCourse && (
					<div className="space-y-1 text-sm text-slate-600">
						{(selectedCourse.dosenPendamping ||
							Number(user?.id) !==
								(selectedCourse.dosenId || selectedCourse.dosen?.id)) && (
							<p>
								Dosen utama:{" "}
								<span className="font-medium text-slate-900">
									{selectedCourse.dosen?.fullName || "-"}
								</span>
								{selectedCourse.dosenPendamping && (
									<>
										{" · "}Pendamping:{" "}
										<span className="font-medium text-slate-900">
											{selectedCourse.dosenPendamping.fullName}
										</span>
									</>
								)}
							</p>
						)}
						<p className="tabular-nums">
							<span>
								<span
									className={cn(
										"font-semibold",
										courseMeetings.length > 0 &&
											courseStats.terlaksana === courseMeetings.length
											? "text-emerald-700"
											: "text-slate-900",
									)}
								>
									{courseStats.terlaksana}
								</span>{" "}
								dari {courseMeetings.length} sesi terlaksana · Anda hadir{" "}
								<span className="font-semibold text-slate-900">
									{courseStats.kehadiranSaya}
								</span>
								{selectedCourse.dosenPendamping && (
									<>
										{" · "}team teaching{" "}
										<span className="font-semibold text-slate-900">
											{courseStats.teamTeaching}
										</span>
									</>
								)}
							</span>
						</p>
					</div>
				)}
			</section>

			{/* Daftar pertemuan & jurnal mengajar */}
			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="p-4 sm:p-6">
					<h2 className="text-base font-semibold text-slate-900">Pertemuan</h2>
					{courseMeetings.length > 0 && (
						<p className="mt-0.5 text-sm text-slate-500 tabular-nums">
							{courseMeetings.length} sesi · UTS P{utsMeeting} · UAS P
							{courseMeetings.length}
						</p>
					)}
				</div>
				{isLoadingMeetings ? (
					<div
						className="flex items-center justify-center gap-2 border-t border-slate-100 py-12 text-sm text-slate-500"
						role="status"
					>
						<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
						Memuat pertemuan…
					</div>
				) : courseMeetings.length === 0 ? (
					<p className="border-t border-slate-100 py-12 text-center text-sm text-slate-500">
						Belum ada pertemuan untuk mata kuliah ini.
					</p>
				) : (
					<>
						<ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden [&>li:nth-child(even)]:bg-(--row-stripe)">
							{courseMeetings.map((meet) => {
								const info = getMeetingInfo(meet);
								return (
									<li
										key={meet.id}
										className="flex items-center justify-between gap-3 px-4 py-3.5"
									>
										<div className="min-w-0 space-y-1">
											<p className="truncate text-sm font-semibold text-slate-900">
												{new RegExp(`\\b${meet.meetingNumber}\\b`).test(
													meet.meetingLabel || "",
												)
													? meet.meetingLabel
													: `P${meet.meetingNumber} · ${meet.meetingLabel}`}
											</p>
											<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
												<span>{info.dateText}</span>
												<Badge
													className={cn(
														"px-2 py-0.5 text-xs font-medium",
														info.statusClass,
													)}
												>
													{info.statusText}
												</Badge>
											</div>
											{!info.isSoloMe && (
												<p
													className={cn(
														"truncate text-xs",
														info.attendanceClass,
													)}
												>
													{info.attendanceText}
												</p>
											)}
										</div>
										<Button
											variant={info.isAttendedByMe ? "outline" : "default"}
											className={info.actionClass}
											onClick={() => handleOpenEditModal(meet)}
											aria-label={`${info.actionLabel} pertemuan ${meet.meetingNumber}`}
										>
											{info.isAttendedByMe ? "Ubah" : info.actionLabel}
										</Button>
									</li>
								);
							})}
						</ul>
						<div className="hidden overflow-x-auto border-t border-slate-100 md:block">
							<Table>
								<TableHeader className="bg-slate-50">
									<TableRow className="hover:bg-transparent">
										<TableHead className="w-16 pl-6 text-xs font-semibold text-slate-600">
											Sesi
										</TableHead>
										<TableHead className="min-w-40 text-xs font-semibold text-slate-600">
											Pertemuan
										</TableHead>
										<TableHead className="min-w-28 text-xs font-semibold text-slate-600">
											Tanggal
										</TableHead>
										<TableHead className="min-w-44 text-xs font-semibold text-slate-600">
											Dosen hadir
										</TableHead>
										<TableHead className="min-w-28 text-xs font-semibold text-slate-600">
											Status
										</TableHead>
										<TableHead className="min-w-56 text-xs font-semibold text-slate-600">
											Jurnal / materi
										</TableHead>
										<TableHead className="sticky right-0 z-10 w-36 bg-slate-50 pr-6">
											<span className="sr-only">Aksi</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{courseMeetings.map((meet) => {
										const info = getMeetingInfo(meet);
										return (
											<TableRow key={meet.id}>
												<TableCell className="pl-6 text-sm font-semibold text-slate-900 tabular-nums">
													P{meet.meetingNumber}
												</TableCell>
												<TableCell className="text-sm text-slate-900">
													{meet.meetingLabel}
													<span className="block text-xs capitalize text-slate-500">
														{info.isExam
															? "Ujian"
															: meet.sessionType || "teori"}
													</span>
												</TableCell>
												<TableCell className="text-sm text-slate-600">
													{info.dateText}
												</TableCell>
												<TableCell
													className={cn("text-sm", info.attendanceClass)}
												>
													{info.attendanceText}
												</TableCell>
												<TableCell>
													<Badge
														className={cn(
															"px-2 py-0.5 text-xs font-medium",
															info.statusClass,
														)}
													>
														{info.statusText}
													</Badge>
												</TableCell>
												<TableCell className="max-w-xs text-sm text-slate-600">
													{meet.description ? (
														<p className="line-clamp-1 text-slate-900">
															{meet.description}
														</p>
													) : null}
													{meet.teachingNotes ? (
														<p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
															{meet.teachingNotes}
														</p>
													) : !meet.description ? (
														<span className="text-slate-400">-</span>
													) : null}
												</TableCell>
												<TableCell className="sticky right-0 bg-white pr-6 text-right">
													<Button
														variant={
															info.isAttendedByMe ? "outline" : "default"
														}
														className={info.actionClass}
														onClick={() => handleOpenEditModal(meet)}
													>
														{info.actionLabel}
													</Button>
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

			{/* Modal Dialog Input/Edit Absensi Pertemuan */}
			<Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
				<DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-2xl">
					<DialogHeader className="border-b border-slate-100 pb-3 pr-8">
						<DialogTitle className="text-base font-semibold text-slate-900">
							{!meetingForm.meetingLabel ||
							new RegExp(`\\b${meetingForm.meetingNumber}\\b`).test(
								meetingForm.meetingLabel,
							)
								? meetingForm.meetingLabel ||
									`Pertemuan ${meetingForm.meetingNumber}`
								: `Pertemuan ${meetingForm.meetingNumber} · ${meetingForm.meetingLabel}`}
						</DialogTitle>
						{selectedCourse && (
							<DialogDescription className="text-sm text-slate-500">
								{[
									selectedCourse.name,
									selectedCourse.rombel,
									selectedCourse.sks ? `${selectedCourse.sks} SKS` : null,
								]
									.filter(Boolean)
									.join(" · ")}
							</DialogDescription>
						)}
					</DialogHeader>

					<div className="space-y-4 py-2">
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
							{/* Tanggal Pelaksanaan */}
							<div className="space-y-1.5">
								<Label
									htmlFor="meeting-date"
									className="text-sm font-medium text-slate-700"
								>
									Tanggal
								</Label>
								<Input
									id="meeting-date"
									type="date"
									className="h-11 border-slate-300 bg-white text-base sm:h-10 sm:text-sm"
									value={meetingForm.date}
									onChange={(e) =>
										setMeetingForm({ ...meetingForm, date: e.target.value })
									}
								/>
							</div>

							{/* Jenis Sesi */}
							<div className="space-y-1.5">
								<Label className="text-sm font-medium text-slate-700">
									Jenis sesi
								</Label>
								<Select
									value={meetingForm.sessionType}
									onValueChange={(val: any) =>
										setMeetingForm({ ...meetingForm, sessionType: val })
									}
								>
									<SelectTrigger
										aria-label="Jenis sesi"
										className="h-11 w-full border-slate-300 bg-white text-base sm:h-10 sm:text-sm"
									>
										<SelectValue placeholder="Pilih jenis sesi">
											{meetingForm.sessionType === "praktik"
												? "Praktik"
												: meetingForm.sessionType === "keduanya"
													? "Teori & Praktik"
													: "Teori"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="teori">Teori</SelectItem>
										<SelectItem value="praktik">Praktik</SelectItem>
										<SelectItem value="keduanya">Teori & Praktik</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						{/* Status Perkuliahan */}
						<div className="space-y-1.5">
							<Label className="text-sm font-medium text-slate-700">
								Status
							</Label>
							<Select
								value={meetingForm.teachingStatus}
								onValueChange={(val: any) =>
									setMeetingForm({ ...meetingForm, teachingStatus: val })
								}
							>
								<SelectTrigger
									aria-label="Status"
									className="h-11 w-full border-slate-300 bg-white text-base sm:h-10 sm:text-sm"
								>
									<SelectValue placeholder="Pilih status">
										{meetingForm.teachingStatus === "terlaksana"
											? "Terlaksana sesuai jadwal"
											: meetingForm.teachingStatus === "jadwal_ulang"
												? "Kuliah pengganti"
												: "Dibatalkan / izin"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="terlaksana">
										Terlaksana sesuai jadwal
									</SelectItem>
									<SelectItem value="jadwal_ulang">Kuliah pengganti</SelectItem>
									<SelectItem value="dibatalkan">Dibatalkan / izin</SelectItem>
								</SelectContent>
							</Select>
						</div>

						{/* Topik / Silabus Materi Kuliah */}
						<div className="space-y-1.5">
							<Label
								htmlFor="meeting-topic"
								className="text-sm font-medium text-slate-700"
							>
								Topik materi
							</Label>
							<Input
								id="meeting-topic"
								className="h-11 border-slate-300 bg-white text-base sm:h-10 sm:text-sm"
								placeholder="Contoh: Penerimaan tamu VIP"
								value={meetingForm.description}
								onChange={(e) =>
									setMeetingForm({
										...meetingForm,
										description: e.target.value,
									})
								}
							/>
						</div>

						{/* Jurnal Perkuliahan & Catatan Dosen */}
						<div className="space-y-1.5">
							<Label
								htmlFor="meeting-notes"
								className="text-sm font-medium text-slate-700"
							>
								Jurnal mengajar
							</Label>
							<Textarea
								id="meeting-notes"
								rows={3}
								className="border-slate-300 bg-white text-base sm:text-sm"
								placeholder="Materi yang dibahas, keaktifan kelas, atau tugas"
								value={meetingForm.teachingNotes}
								onChange={(e) =>
									setMeetingForm({
										...meetingForm,
										teachingNotes: e.target.value,
									})
								}
							/>
						</div>
					</div>

					<DialogFooter className="mx-0 mb-0 flex-col gap-2 rounded-none border-t border-slate-100 bg-transparent p-0 pt-4 sm:flex-row sm:justify-end">
						<Button
							variant="outline"
							onClick={() => setIsEditModalOpen(false)}
							className="h-11 border-slate-200 px-4 text-slate-700 sm:h-10"
						>
							Batal
						</Button>
						<Button
							onClick={handleSaveAttendance}
							disabled={isSavingMeeting || isLoadingMeetings || !selectedCourse}
							className="h-11 gap-2 bg-[#0517B0] px-5 text-sm font-semibold text-white hover:bg-[#0517B0]/90 sm:h-10"
						>
							{isSavingMeeting && (
								<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
							)}
							Simpan absensi
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
