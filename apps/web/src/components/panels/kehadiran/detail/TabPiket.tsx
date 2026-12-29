"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	SelfieDetailModal,
	type SelfieRecordDetail,
} from "@/components/panels/kehadiran/SelfieDetailModal";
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
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { ATTENDANCE_STATUS_LABEL } from "@/utils/attendance-status";
import {
	Disclosure,
	EmptyText,
	formatDate,
	LimitedList,
	LoadingText,
	listClass,
	rowClass,
	Section,
	StatusText,
	Summary,
	textButtonClass,
} from "./parts";

const PIKET_STATUS_LABEL = ATTENDANCE_STATUS_LABEL;

export function TabPiket({
	studentId,
	hideLocation = false,
}: {
	studentId: number;
	hideLocation?: boolean;
}) {
	const [records, setRecords] = useState<any[]>([]);
	const [schedules, setSchedules] = useState<any[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [selectedSelfieRecord, setSelectedSelfieRecord] =
		useState<SelfieRecordDetail | null>(null);
	const { user } = useAuthStore();
	const canEdit = user?.role === "superadmin" || user?.role === "akademik";

	const [editingRecord, setEditingRecord] = useState<number | null>(null);
	const [editForm, setEditForm] = useState({ status: "", notes: "" });
	const [isSaving, setIsSaving] = useState(false);

	// Add Form State
	const [isAddOpen, setIsAddOpen] = useState(false);
	const [addForm, setAddForm] = useState({
		date: new Date().toISOString().split("T")[0],
		status: "hadir",
		notes: "",
		scheduleId: "",
	});
	const [isAdding, setIsAdding] = useState(false);

	const broadcastAttendanceUpdate = () => {
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("academic-data-updated", { detail: { studentId } }),
			);
			window.dispatchEvent(
				new CustomEvent("attendance-updated", { detail: { studentId } }),
			);
			window.dispatchEvent(
				new CustomEvent("student-updated", { detail: { studentId } }),
			);
			try {
				const ch = new BroadcastChannel("dashboard-realtime-sync");
				ch.postMessage({ type: "attendance-updated", studentId });
				ch.postMessage({ type: "academic-data-updated", studentId });
				ch.close();
			} catch {}
		}
	};

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			const res = await (api as any).attendance.mahasiswa[
				studentId
			].piket.get();
			if (res.data?.success) {
				setRecords(res.data.data.records || []);
				const scheds = res.data.data.schedules || [];
				setSchedules(scheds);
				if (scheds.length > 0 && !addForm.scheduleId) {
					setAddForm((prev) => ({
						...prev,
						scheduleId: scheds[0].id.toString(),
					}));
				}
			}
		} catch (error) {
			if (!isSilent) toast.error("Terjadi kesalahan koneksi");
		} finally {
			if (!isSilent) setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchData();

		const handleRealtimeSync = (e: any) => {
			if (!e?.detail?.studentId || e.detail.studentId === studentId) {
				fetchData(true);
			}
		};

		window.addEventListener("attendance-updated", handleRealtimeSync);
		window.addEventListener("academic-data-updated", handleRealtimeSync);
		window.addEventListener("student-updated", handleRealtimeSync);

		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				const type = msg.data?.type;
				const targetId = msg.data?.studentId;
				if (
					type === "attendance-updated" ||
					type === "academic-data-updated" ||
					type === "student-updated"
				) {
					if (!targetId || targetId === studentId) {
						fetchData(true);
					}
				}
			};
		} catch {}

		const handleVisibilityOrFocus = () => {
			if (document.visibilityState === "visible") {
				fetchData(true);
			}
		};
		document.addEventListener("visibilitychange", handleVisibilityOrFocus);
		window.addEventListener("focus", handleVisibilityOrFocus);

		return () => {
			window.removeEventListener("attendance-updated", handleRealtimeSync);
			window.removeEventListener("academic-data-updated", handleRealtimeSync);
			window.removeEventListener("student-updated", handleRealtimeSync);
			document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
			window.removeEventListener("focus", handleVisibilityOrFocus);
			if (bc) bc.close();
		};
	}, [studentId]);

	const handleEditClick = (record: any) => {
		setEditingRecord(record.id);
		setEditForm({
			status: record.status,
			notes: record.notes || "",
		});
	};

	const handleSaveEdit = async (recordId: number) => {
		setIsSaving(true);
		try {
			const res = await (api as any).attendance.mahasiswa[studentId].piket[
				recordId
			].patch(editForm);
			if (res.data?.success) {
				toast.success("Status piket berhasil diperbarui");
				setEditingRecord(null);
				fetchData();
				broadcastAttendanceUpdate();
			} else {
				toast.error("Gagal menyimpan perubahan");
			}
		} catch (error) {
			toast.error("Terjadi kesalahan sistem");
		} finally {
			setIsSaving(false);
		}
	};

	const handleAddSubmit = async () => {
		if (!addForm.date || !addForm.status) {
			toast.error("Lengkapi tanggal dan status");
			return;
		}
		if (schedules.length > 0 && !addForm.scheduleId) {
			toast.error("Pilih kelompok piket terlebih dahulu");
			return;
		}

		setIsAdding(true);
		try {
			const res = await (api as any).attendance.mahasiswa[studentId].piket.post(
				addForm,
			);
			if (res.data?.success) {
				toast.success("Catatan kehadiran piket ditambahkan");
				setIsAddOpen(false);
				setAddForm((prev) => ({
					...prev,
					date: new Date().toISOString().split("T")[0],
					status: "hadir",
					notes: "",
				}));
				fetchData();
				broadcastAttendanceUpdate();
			} else {
				toast.error(res.data?.error || "Gagal menambah catatan piket");
			}
		} catch (error: any) {
			toast.error(`Terjadi kesalahan sistem: ${error?.message || ""}`);
		} finally {
			setIsAdding(false);
		}
	};

	if (isLoading) {
		return <LoadingText>Memuat data piket…</LoadingText>;
	}

	// Calculate summary
	const totalPiket = records.length;
	const hadirPiket = records.filter((r) => r.status === "hadir").length;
	const complianceRate =
		totalPiket > 0 ? Math.round((hadirPiket / totalPiket) * 100) : 100;
	const mainSchedule = schedules[0];
	// Terbaru di atas (urut tanggal sesi, bukan urutan input)
	const sortedRecords = [...records].sort((a, b) =>
		String(b.session?.sessionDate || "").localeCompare(
			String(a.session?.sessionDate || ""),
		),
	);

	return (
		<div>
			<Summary
				main={
					totalPiket > 0 ? (
						<>
							{hadirPiket} dari {totalPiket} hadir
							<span className="font-normal text-slate-500">
								{" "}
								· {complianceRate}%
							</span>
						</>
					) : (
						"Belum ada catatan piket"
					)
				}
				aside={
					mainSchedule ? (
						<>
							<p className="font-medium text-slate-700">
								{mainSchedule.groupName}
							</p>
							<p>
								{mainSchedule.dayOfWeek}
								{mainSchedule.startTime && ` · ${mainSchedule.startTime}`}
							</p>
						</>
					) : (
						<p>Belum masuk kelompok piket</p>
					)
				}
			/>

			{schedules.length > 0 && (
				<Disclosure title="Rincian kelompok" count={schedules.length}>
					<ul className={listClass}>
						{schedules.map((s: any) => (
							<li key={s.id} className={rowClass}>
								<p className="font-medium text-slate-900">{s.groupName}</p>
								<p className="mt-0.5 text-sm text-slate-500">
									{[
										s.dayOfWeek,
										s.startTime && s.endTime
											? `${s.startTime}–${s.endTime}`
											: "Waktu fleksibel",
										s.room || "Area kampus",
									].join(" · ")}
								</p>
								{s.notes && (
									<p className="mt-1 text-sm text-slate-600">{s.notes}</p>
								)}
								{(s.members?.length ?? 0) > 0 && (
									<p className="mt-2 text-sm leading-relaxed text-slate-600">
										<span className="text-slate-500">Anggota: </span>
										{s.members.map((m: any, i: number) => (
											<span key={i}>
												{i > 0 && ", "}
												<span
													className={cn(
														m.id === studentId && "font-medium text-slate-900",
													)}
												>
													{m.name}
												</span>
											</span>
										))}
									</p>
								)}
							</li>
						))}
					</ul>
				</Disclosure>
			)}

			<Section
				title="Riwayat piket"
				action={
					canEdit && (
						<Button
							onClick={() => setIsAddOpen(true)}
							className="h-11 w-full bg-[#0517B0] px-5 text-white hover:bg-[#0517B0]/90 sm:w-auto"
						>
							Catat kehadiran
						</Button>
					)
				}
			>
				{records.length === 0 ? (
					<EmptyText>Belum ada catatan kehadiran piket.</EmptyText>
				) : (
					<LimitedList
						items={sortedRecords}
						render={(r: any) => {
							const isEditing = editingRecord === r.id;

							return (
								<li
									key={r.id}
									className={cn(
										rowClass,
										"flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
									)}
								>
									<div className="min-w-0">
										<p className="font-medium text-slate-900">
											{formatDate(r.session?.sessionDate, true) || "-"}
										</p>
										<p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
											<span>
												{r.session?.startTime
													? `${r.session.startTime}–${r.session.endTime}`
													: "Waktu fleksibel"}{" "}
												· {r.session?.room || "Area kampus"}
											</span>
											{!isEditing && (
												<>
													<span aria-hidden>·</span>
													<StatusText status={r.status} />
												</>
											)}
										</p>
										{!isEditing && r.notes && (
											<p className="mt-1 text-sm text-slate-600">{r.notes}</p>
										)}
									</div>

									{isEditing ? (
										<div className="grid w-full gap-2 sm:flex sm:w-auto sm:items-center">
											<Select
												value={editForm.status || ""}
												onValueChange={(v) =>
													setEditForm({ ...editForm, status: v || "" })
												}
											>
												<SelectTrigger
													aria-label="Status"
													className="h-11 w-full text-sm sm:w-auto sm:min-w-36"
												>
													<SelectValue placeholder="Status">
														{PIKET_STATUS_LABEL[editForm.status || ""] ??
															"Status"}
													</SelectValue>
												</SelectTrigger>
												<SelectContent className="w-auto min-w-(--anchor-width)">
													<SelectItem value="hadir">Hadir</SelectItem>
													<SelectItem value="terlambat">Terlambat</SelectItem>
													<SelectItem value="izin">Izin</SelectItem>
													<SelectItem value="sakit">Sakit</SelectItem>
													<SelectItem value="alpha">
														Tanpa Keterangan
													</SelectItem>
												</SelectContent>
											</Select>
											<Input
												placeholder="Catatan"
												value={editForm.notes || ""}
												onChange={(e) =>
													setEditForm({ ...editForm, notes: e.target.value })
												}
												className="h-11 text-sm sm:w-48"
											/>
											<div className="grid grid-cols-2 gap-2 sm:flex">
												<Button
													variant="outline"
													onClick={() => setEditingRecord(null)}
													className="h-11"
												>
													Batal
												</Button>
												<Button
													onClick={() => handleSaveEdit(r.id)}
													disabled={isSaving}
													className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
												>
													{isSaving ? "Menyimpan…" : "Simpan"}
												</Button>
											</div>
										</div>
									) : (
										<div className="flex shrink-0 items-center gap-4">
											{r.selfieUrl && (
												<button
													type="button"
													onClick={() =>
														setSelectedSelfieRecord({
															id: r.id,
															attendanceType: "piket",
															title: `Piket - ${r.session?.sessionDate || ""}`,
															student: {
																id: studentId,
																name: "Mahasiswa",
																nim: "",
															},
															status: r.status || "hadir",
															selfieUrl: r.selfieUrl,
															latitude: r.latitude,
															longitude: r.longitude,
															gpsAccuracy: r.gpsAccuracy,
															locationName: r.locationName,
															distanceFromCheckpoint: r.distanceFromCheckpoint,
															isWithinRadius: r.isWithinRadius ?? true,
															selfieTakenAt: r.selfieTakenAt,
															verificationStatus:
																r.verificationStatus || "auto_approved",
														})
													}
													className={textButtonClass}
												>
													Lihat foto
												</button>
											)}
											{canEdit && (
												<Button
													variant="ghost"
													onClick={() => handleEditClick(r)}
													className="h-11 px-3 text-slate-600 sm:h-9"
												>
													Ubah
												</Button>
											)}
										</div>
									)}
								</li>
							);
						}}
					/>
				)}
			</Section>

			{/* Catat kehadiran piket */}
			<Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle className="text-base font-semibold text-slate-900">
							Catat kehadiran piket
						</DialogTitle>
					</DialogHeader>
					<div className="space-y-4 py-2">
						{schedules.length > 0 && (
							<div className="space-y-1.5">
								<Label
									htmlFor="piket-add-group"
									className="text-sm font-medium text-slate-700"
								>
									Kelompok <span className="text-rose-600">*</span>
								</Label>
								<Select
									value={addForm.scheduleId}
									onValueChange={(v) =>
										setAddForm({ ...addForm, scheduleId: v || "" })
									}
								>
									<SelectTrigger
										id="piket-add-group"
										className="h-11 w-full text-sm"
									>
										<SelectValue placeholder="Pilih kelompok">
											{(() => {
												const s = schedules.find(
													(x) => x.id.toString() === addForm.scheduleId,
												);
												return s
													? `${s.groupName} - ${s.dayOfWeek} (${s.startTime || "-"} s/d ${s.endTime || "-"})`
													: "Pilih kelompok";
											})()}
										</SelectValue>
									</SelectTrigger>
									<SelectContent className="w-auto min-w-(--anchor-width)">
										{schedules.map((s) => (
											<SelectItem key={s.id} value={s.id.toString()}>
												{s.groupName} - {s.dayOfWeek} ({s.startTime || "-"} s/d{" "}
												{s.endTime || "-"})
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						)}
						<div className="space-y-1.5">
							<Label
								htmlFor="piket-add-date"
								className="text-sm font-medium text-slate-700"
							>
								Tanggal <span className="text-rose-600">*</span>
							</Label>
							<Input
								id="piket-add-date"
								type="date"
								className="h-11 text-sm"
								value={addForm.date}
								onChange={(e) =>
									setAddForm({ ...addForm, date: e.target.value })
								}
							/>
						</div>
						<div className="space-y-1.5">
							<Label
								htmlFor="piket-add-status"
								className="text-sm font-medium text-slate-700"
							>
								Status <span className="text-rose-600">*</span>
							</Label>
							<Select
								value={addForm.status}
								onValueChange={(v) =>
									setAddForm({ ...addForm, status: v || "hadir" })
								}
							>
								<SelectTrigger
									id="piket-add-status"
									className="h-11 w-full text-sm"
								>
									<SelectValue placeholder="Pilih status">
										{PIKET_STATUS_LABEL[addForm.status] ?? "Pilih status"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent className="w-auto min-w-(--anchor-width)">
									<SelectItem value="hadir">Hadir</SelectItem>
									<SelectItem value="terlambat">Terlambat</SelectItem>
									<SelectItem value="izin">Izin</SelectItem>
									<SelectItem value="sakit">Sakit</SelectItem>
									<SelectItem value="alpha">Tanpa Keterangan</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label
								htmlFor="piket-add-notes"
								className="text-sm font-medium text-slate-700"
							>
								Catatan (opsional)
							</Label>
							<Input
								id="piket-add-notes"
								placeholder="Tulis alasan jika berhalangan"
								className="h-11 text-sm"
								value={addForm.notes}
								onChange={(e) =>
									setAddForm({ ...addForm, notes: e.target.value })
								}
							/>
						</div>
					</div>
					<DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							variant="outline"
							onClick={() => setIsAddOpen(false)}
							disabled={isAdding}
							className="h-11"
						>
							Batal
						</Button>
						<Button
							onClick={handleAddSubmit}
							disabled={isAdding}
							className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
						>
							{isAdding ? "Menyimpan…" : "Simpan"}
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
