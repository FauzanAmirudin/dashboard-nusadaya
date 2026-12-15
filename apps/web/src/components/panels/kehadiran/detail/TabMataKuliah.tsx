"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	SelfieDetailModal,
	type SelfieRecordDetail,
} from "@/components/panels/kehadiran/SelfieDetailModal";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { ATTENDANCE_STATUS_LABEL } from "@/utils/attendance-status";
import {
	EmptyText,
	formatDate,
	LoadingText,
	listClass,
	StatusText,
	Summary,
	textButtonClass,
} from "./parts";

interface MeetingDetailModalState {
	isOpen: boolean;
	courseId: number;
	meetingId: number;
	meetingNumber: number;
	meetingLabel: string;
	meetingDate: string | null;
	status: "hadir" | "izin" | "sakit" | "alpha";
	notes: string;
}

export function TabMataKuliah({
	studentId,
	hideLocation = false,
}: {
	studentId: number;
	hideLocation?: boolean;
}) {
	const [data, setData] = useState<any>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [expandedCourse, setExpandedCourse] = useState<number | null>(null);
	// Kelompok semester yang disembunyikan; kosong = semua terbuka (bawaan).
	const [hiddenSemesters, setHiddenSemesters] = useState<Set<string>>(
		() => new Set(),
	);
	const { user } = useAuthStore();
	const canEdit = user?.role === "superadmin" || user?.role === "akademik";

	// Edit Agregat Kehadiran Mata Kuliah

	// Modal Edit Detail & Catatan Pertemuan
	const [meetingModal, setMeetingModal] = useState<MeetingDetailModalState>({
		isOpen: false,
		courseId: 0,
		meetingId: 0,
		meetingNumber: 1,
		meetingLabel: "",
		meetingDate: null,
		status: "hadir",
		notes: "",
	});
	const [isSavingMeeting, setIsSavingMeeting] = useState(false);
	const [selectedSelfieRecord, setSelectedSelfieRecord] =
		useState<SelfieRecordDetail | null>(null);

	const broadcastAcademicUpdate = () => {
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("academic-data-updated", { detail: { studentId } }),
			);
			window.dispatchEvent(
				new CustomEvent("student-updated", { detail: { studentId } }),
			);
			try {
				const ch = new BroadcastChannel("dashboard-realtime-sync");
				ch.postMessage({ type: "academic-data-updated", studentId });
				ch.close();
			} catch {}
		}
	};

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			const res = await (api as any).attendance.mahasiswa[studentId][
				"mata-kuliah"
			].get();
			if (res.data?.success) {
				setData(res.data.data);
			} else if (!isSilent) {
				toast.error("Gagal memuat data mata kuliah");
			}
		} catch (error) {
			if (!isSilent) toast.error("Terjadi kesalahan koneksi memuat data");
		} finally {
			if (!isSilent) setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchData();

		// 1. Listen to local custom window events across panels
		const handleLocalSync = (e: any) => {
			if (!e?.detail?.studentId || e.detail.studentId === studentId) {
				fetchData(true);
			}
		};
		window.addEventListener("academic-data-updated", handleLocalSync);
		window.addEventListener("student-updated", handleLocalSync);

		// 2. Listen to BroadcastChannel across browser tabs
		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				const type = msg.data?.type;
				const targetStudentId = msg.data?.studentId;
				if (
					type === "academic-data-updated" ||
					type === "student-updated" ||
					type === "course-updated"
				) {
					if (!targetStudentId || targetStudentId === studentId) {
						fetchData(true);
					}
				}
			};
		} catch {}

		// 3. Tab visibility & focus handler (auto revalidate when switching back)
		const handleVisibilityOrFocus = () => {
			if (document.visibilityState === "visible") {
				fetchData(true);
			}
		};
		document.addEventListener("visibilitychange", handleVisibilityOrFocus);
		window.addEventListener("focus", handleVisibilityOrFocus);

		// 4. Background lightweight auto-polling (every 15s) so updates from other lecturers/devices sync live
		const interval = setInterval(() => {
			if (document.visibilityState === "visible") {
				fetchData(true);
			}
		}, 15000);

		return () => {
			window.removeEventListener("academic-data-updated", handleLocalSync);
			window.removeEventListener("student-updated", handleLocalSync);
			document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
			window.removeEventListener("focus", handleVisibilityOrFocus);
			clearInterval(interval);
			if (bc) bc.close();
		};
	}, [studentId]);

	// 1-Click quick status changer
	const handleQuickMeetingStatusChange = async (
		courseId: number,
		meetingId: number,
		newStatus: "hadir" | "izin" | "sakit" | "alpha",
	) => {
		try {
			const res = await (api as any).attendance.mahasiswa[studentId][
				"mata-kuliah-meeting"
			][courseId][meetingId].patch({
				status: newStatus,
			});
			if (res.data?.success) {
				toast.success("Presensi pertemuan berhasil diperbarui");
				await fetchData(true);
				broadcastAcademicUpdate();
			} else {
				toast.error(res.data?.message || "Gagal memperbarui status");
			}
		} catch {
			toast.error("Terjadi kesalahan sistem");
		}
	};

	// Open dialog to edit meeting attendance & notes
	const handleOpenMeetingModal = (courseId: number, m: any) => {
		const mId = m.id || m.meetingId;
		setMeetingModal({
			isOpen: true,
			courseId,
			meetingId: mId,
			meetingNumber: m.meetingNumber ?? 1,
			meetingLabel: m.meetingLabel || `Pertemuan ${m.meetingNumber || 1}`,
			meetingDate: m.meetingDate || m.session?.sessionDate || null,
			status: m.status || "hadir",
			notes: m.notes || "",
		});
	};

	const handleSaveMeetingModal = async () => {
		setIsSavingMeeting(true);
		try {
			const payload: any = {
				status: meetingModal.status,
				notes: meetingModal.notes || null,
			};

			const res = await (api as any).attendance.mahasiswa[studentId][
				"mata-kuliah-meeting"
			][meetingModal.courseId][meetingModal.meetingId].patch(payload);

			if (res.data?.success) {
				toast.success("Presensi & catatan sesi perkuliahan berhasil disimpan");
				setMeetingModal((prev) => ({ ...prev, isOpen: false }));
				await fetchData();
				broadcastAcademicUpdate();
			} else {
				toast.error(res.data?.message || "Gagal menyimpan rincian sesi");
			}
		} catch {
			toast.error("Terjadi kesalahan sistem saat menyimpan catatan sesi");
		} finally {
			setIsSavingMeeting(false);
		}
	};

	if (isLoading) {
		return <LoadingText>Memuat kehadiran mata kuliah…</LoadingText>;
	}

	const visibleGrades = data?.grades
		? user?.role === "dosen"
			? data.grades.filter((g: any) => g.dosenId === user.id)
			: data.grades
		: [];

	if (!data || visibleGrades.length === 0) {
		return (
			<div>
				<EmptyText>
					{user?.role === "dosen"
						? "Mahasiswa ini belum terdaftar di mata kuliah yang Anda ajar."
						: "Belum ada KRS yang disetujui."}
				</EmptyText>
			</div>
		);
	}

	const editable = (g: any) => canEdit && !g.isAcc;

	// Kelompokkan per semester MK (courses.semester); tanpa semester di akhir.
	const groupMap = new Map<string, any[]>();
	for (const g of visibleGrades as any[]) {
		const key = g.course?.semester ? String(g.course.semester) : "none";
		groupMap.set(key, [...(groupMap.get(key) || []), g]);
	}
	const semesterGroups: {
		key: string;
		label: string;
		items: any[];
		sks: number;
	}[] = [...groupMap.entries()]
		.map(([key, items]) => ({
			key,
			label: key === "none" ? "Semester belum diatur" : `Semester ${key}`,
			items,
			sks: items.reduce((n, g) => n + (g.sks || 2), 0),
		}))
		.sort((a, b) =>
			a.key === "none"
				? 1
				: b.key === "none"
					? -1
					: Number(a.key) - Number(b.key),
		);

	// Ringkasan total memakai rumus yang sama dengan baris per MK.
	const overall = (visibleGrades as any[]).reduce(
		(acc, g) => {
			const list = g.meetings || [];
			acc.present +=
				list.length > 0
					? list.filter(
							(m: any) => m.status === "hadir" || m.status === "susulan",
						).length
					: g.attendancePresent || 0;
			acc.total += g.totalMeetings || 16;
			return acc;
		},
		{ present: 0, total: 0 },
	);
	const overallRate =
		overall.total > 0 ? Math.round((overall.present / overall.total) * 100) : 0;

	const toggleSemester = (key: string) =>
		setHiddenSemesters((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});

	return (
		<div>
			<Summary
				main={`Hadir ${overall.present} dari ${overall.total} pertemuan`}
				aside={
					<p className={overallRate < 80 ? "text-rose-700" : undefined}>
						{overallRate}% kehadiran · {visibleGrades.length} mata kuliah
					</p>
				}
			/>
			<div className="divide-y divide-slate-100 border-t border-slate-100">
				{semesterGroups.map((grp) => {
					const open = !hiddenSemesters.has(grp.key);
					return (
						<section key={grp.key} aria-label={grp.label}>
							<button
								type="button"
								onClick={() => toggleSemester(grp.key)}
								aria-expanded={open}
								className="group flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 sm:px-6"
							>
								<ChevronRight
									aria-hidden
									className={cn(
										"size-4 shrink-0 text-slate-500 transition-transform group-hover:text-slate-900",
										open && "rotate-90",
									)}
								/>
								<span className="text-sm">
									<span className="font-semibold text-slate-900">
										{grp.label}
									</span>
									<span className="text-slate-500">
										{" "}
										· {grp.items.length} MK · {grp.sks} SKS
									</span>
								</span>
							</button>
							{open && (
								<ul className={listClass}>
									{grp.items.map((g: any) => {
										const isExpanded = expandedCourse === g.id;

										const meetingsList = g.meetings || [];
										const realHadir = meetingsList.filter(
											(m: any) =>
												m.status === "hadir" || m.status === "susulan",
										).length;
										const realTotal = g.totalMeetings || 16;
										const presentCount =
											meetingsList.length > 0
												? realHadir
												: g.attendancePresent || 0;
										const rate =
											realTotal > 0
												? Math.round((presentCount / realTotal) * 100)
												: 0;
										const countOf = (st: string) =>
											meetingsList.filter((m: any) => m.status === st).length;

										const courseRecords = (data.records || []).filter(
											(r: any) => r.session?.subject === g.courseName,
										);
										const officialMeetings = (
											meetingsList.length > 0 ? meetingsList : courseRecords
										).filter(
											(m: any) =>
												m.meetingNumber >= 1 && m.meetingNumber <= realTotal,
										);

										const meta = [
											g.courseCode,
											`${g.sks || 2} SKS`,
											g.dosen?.fullName,
											g.isCustomEnrollment && "Peserta tambahan",
											g.isAcc && presentCount > 0 && "Terkunci",
										]
											.filter(Boolean)
											.join(" · ");

										return (
											<li key={g.id}>
												<Collapsible
													open={isExpanded}
													onOpenChange={() =>
														setExpandedCourse(isExpanded ? null : g.id)
													}
												>
													<CollapsibleTrigger className="flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-left outline-none transition-colors hover:bg-slate-50/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30 sm:gap-6 sm:px-6">
														<div className="min-w-0 flex-1">
															<h4 className="break-words font-medium text-slate-900">
																{g.courseName}
															</h4>
															<p className="mt-0.5 text-sm text-slate-500">
																{meta}
															</p>
														</div>
														<div className="shrink-0 text-right">
															<p
																className={cn(
																	"text-sm font-semibold tabular-nums",
																	rate < 80
																		? "text-rose-700"
																		: "text-slate-900",
																)}
															>
																{rate}% hadir
															</p>
															<p className="mt-0.5 text-sm tabular-nums text-slate-500">
																{g.grade && g.grade !== "-"
																	? `Nilai ${g.grade}${g.finalScore != null ? ` (${g.finalScore})` : ""}`
																	: `${presentCount}/${realTotal} sesi`}
															</p>
														</div>
														<ChevronDown
															aria-hidden
															className={cn(
																"mt-0.5 size-4 shrink-0 text-slate-400 transition-transform",
																isExpanded && "rotate-180",
															)}
														/>
													</CollapsibleTrigger>

													<CollapsibleContent className="px-4 pb-5 sm:px-6">
														<p className="text-sm text-slate-600">
															{realHadir} hadir · {countOf("izin")} izin ·{" "}
															{countOf("sakit")} sakit · {countOf("alpha")}{" "}
															alpha
														</p>
														{editable(g) && (
															<p className="mt-1 text-sm text-slate-500">
																Ubah status per sesi. Total hadir dan nilai
																akhir ikut diperbarui.
															</p>
														)}

														{officialMeetings.length === 0 ? (
															<p className="mt-4 rounded-lg border border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
																Jadwal sesi belum dibuat. Buat lewat menu Mata
																Kuliah.
															</p>
														) : (
															<ol className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
																{officialMeetings.map(
																	(m: any, mIdx: number) => {
																		const meetingId = m.id || m.meetingId;
																		const mNumber = m.meetingNumber ?? mIdx + 1;
																		const label =
																			m.meetingLabel ||
																			(mNumber === Math.floor(realTotal / 2)
																				? "UTS"
																				: mNumber === realTotal
																					? "UAS"
																					: `Pertemuan ${mNumber}`);
																		const status = (
																			m.status || ""
																		).toLowerCase();
																		const dateText = formatDate(
																			m.meetingDate || m.session?.sessionDate,
																		);

																		return (
																			<li
																				key={meetingId || mIdx}
																				className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
																			>
																				<div className="min-w-0">
																					<p className="truncate text-sm font-medium text-slate-900">
																						{label}
																					</p>
																					<p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
																						<span>
																							{dateText ||
																								"Tanggal belum diatur"}
																						</span>
																						{!editable(g) && (
																							<>
																								<span aria-hidden>·</span>
																								<StatusText status={status} />
																							</>
																						)}
																						{m.selfieUrl && (
																							<>
																								<span aria-hidden>·</span>
																								<button
																									type="button"
																									onClick={() =>
																										setSelectedSelfieRecord({
																											id:
																												m.id ||
																												m.meetingId ||
																												0,
																											attendanceType: "kuliah",
																											title: `${g.courseName} - ${label}`,
																											student: {
																												id: studentId,
																												name:
																													data?.student?.name ||
																													"Mahasiswa",
																												nim:
																													data?.student?.nim ||
																													"",
																											},
																											status:
																												m.status || "hadir",
																											selfieUrl: m.selfieUrl,
																											latitude: m.latitude,
																											longitude: m.longitude,
																											gpsAccuracy:
																												m.gpsAccuracy,
																											locationName:
																												m.locationName,
																											distanceFromCheckpoint:
																												m.distanceFromCheckpoint,
																											isWithinRadius:
																												m.isWithinRadius ??
																												true,
																											selfieTakenAt:
																												m.selfieTakenAt ||
																												m.meetingDate,
																											verificationStatus:
																												m.verificationStatus ||
																												"auto_approved",
																										})
																									}
																									className={textButtonClass}
																								>
																									Lihat foto
																								</button>
																							</>
																						)}
																					</p>
																					{m.notes && m.notes.trim() !== "" && (
																						<p className="mt-1 line-clamp-2 text-sm text-slate-600">
																							{m.notes}
																						</p>
																					)}
																				</div>

																				{editable(g) && (
																					<div className="flex shrink-0 items-center gap-1.5">
																						<fieldset
																							className="grid flex-1 grid-cols-4 gap-1.5 sm:flex sm:flex-none"
																							aria-label={`Status ${label}`}
																						>
																							{STATUS_OPTIONS.map((opt) => {
																								const active =
																									status === opt.value ||
																									(opt.value === "alpha" &&
																										status === "alpa");
																								return (
																									<button
																										key={opt.value}
																										type="button"
																										title={`Tandai ${opt.label}`}
																										aria-label={`Tandai ${opt.label}`}
																										aria-pressed={active}
																										onClick={() =>
																											handleQuickMeetingStatusChange(
																												g.courseId,
																												meetingId,
																												opt.value,
																											)
																										}
																										className={cn(
																											"h-11 min-w-11 cursor-pointer rounded-lg border text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 sm:h-9 sm:min-w-9",
																											active
																												? "border-slate-900 bg-slate-900 text-white"
																												: "border-slate-200 text-slate-600 hover:bg-slate-50",
																										)}
																									>
																										{opt.short}
																									</button>
																								);
																							})}
																						</fieldset>
																						<Button
																							type="button"
																							variant="ghost"
																							onClick={() =>
																								handleOpenMeetingModal(
																									g.courseId,
																									m,
																								)
																							}
																							className="h-11 px-3 text-slate-600 sm:h-9"
																							title="Ubah status & catatan sesi"
																						>
																							Catatan
																						</Button>
																					</div>
																				)}
																			</li>
																		);
																	},
																)}
															</ol>
														)}
													</CollapsibleContent>
												</Collapsible>
											</li>
										);
									})}
								</ul>
							)}
						</section>
					);
				})}
			</div>

			{/* Ubah status & catatan satu sesi */}
			<Dialog
				open={meetingModal.isOpen}
				onOpenChange={(open) =>
					setMeetingModal((prev) => ({ ...prev, isOpen: open }))
				}
			>
				<DialogContent className="max-w-md">
					<DialogHeader>
						<DialogTitle className="text-base font-semibold text-slate-900">
							Ubah kehadiran sesi
						</DialogTitle>
						<DialogDescription className="text-sm text-slate-500">
							{meetingModal.meetingLabel} · {data?.student?.name || "Mahasiswa"}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 py-2">
						<div className="space-y-1.5">
							<Label
								htmlFor="mk-meeting-status"
								className="text-sm font-medium text-slate-700"
							>
								Status
							</Label>
							<Select
								value={meetingModal.status}
								onValueChange={(val: any) =>
									setMeetingModal((p) => ({ ...p, status: val || "hadir" }))
								}
							>
								<SelectTrigger
									id="mk-meeting-status"
									className="h-11 w-full text-sm"
								>
									<SelectValue placeholder="Pilih status...">
										{STATUS_LABEL[meetingModal.status] ?? "Pilih status..."}
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="w-auto min-w-(--anchor-width)">
									<SelectItem value="hadir">Hadir</SelectItem>
									<SelectItem value="izin">Izin</SelectItem>
									<SelectItem value="sakit">Sakit</SelectItem>
									<SelectItem value="alpha">Tanpa Keterangan</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<Label
								htmlFor="mk-meeting-notes"
								className="text-sm font-medium text-slate-700"
							>
								Catatan
							</Label>
							<Textarea
								id="mk-meeting-notes"
								placeholder="Contoh: izin sakit, ada surat dokter"
								value={meetingModal.notes}
								onChange={(e) =>
									setMeetingModal((p) => ({ ...p, notes: e.target.value }))
								}
								rows={3}
								className="resize-none text-sm"
							/>
						</div>
					</div>

					<DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							variant="outline"
							onClick={() =>
								setMeetingModal((prev) => ({ ...prev, isOpen: false }))
							}
							className="h-11"
						>
							Batal
						</Button>
						<Button
							onClick={handleSaveMeetingModal}
							disabled={isSavingMeeting}
							className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
						>
							{isSavingMeeting ? "Menyimpan…" : "Simpan"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{selectedSelfieRecord && (
				<SelfieDetailModal
					record={selectedSelfieRecord}
					onClose={() => setSelectedSelfieRecord(null)}
					onVerifySuccess={fetchData}
					hideLocation={hideLocation}
				/>
			)}
		</div>
	);
}

const STATUS_LABEL = ATTENDANCE_STATUS_LABEL;

const STATUS_OPTIONS = [
	{ value: "hadir", label: "Hadir", short: "H" },
	{ value: "izin", label: "Izin", short: "I" },
	{ value: "sakit", label: "Sakit", short: "S" },
	{ value: "alpha", label: "Tanpa Keterangan", short: "A" },
] as const;
