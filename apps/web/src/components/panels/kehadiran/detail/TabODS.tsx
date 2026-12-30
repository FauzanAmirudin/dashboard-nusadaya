"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	SelfieDetailModal,
	type SelfieRecordDetail,
} from "@/components/panels/kehadiran/SelfieDetailModal";
import { API_URL, api, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { openDocumentReview } from "@/utils/document-review";
import { ODS_TOTAL } from "@/utils/panel-logic";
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

export function TabODS({
	studentId,
	hideLocation = false,
}: {
	studentId: number;
	hideLocation?: boolean;
}) {
	const [records, setRecords] = useState<any[]>([]);
	const [crmData, setCrmData] = useState<any | null>(null);
	const [crmDocs, setCrmDocs] = useState<any[]>([]);
	const [studentInfo, setStudentInfo] = useState<{
		name: string;
		nim: string;
		cohort?: number;
		rombel?: string;
	} | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [selectedSelfieRecord, setSelectedSelfieRecord] =
		useState<SelfieRecordDetail | null>(null);

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			const token = getToken();
			const [odsRes, crmRes, studentRes, docsRes] = await Promise.all([
				(api as any).attendance.mahasiswa[studentId].ods.get(),
				api.students[studentId.toString()].crm.get(),
				api.students[studentId.toString()].get().catch(() => null),
				fetch(`${API_URL}/students/${studentId}/crm/documents`, {
					headers: token ? { Authorization: `Bearer ${token}` } : {},
				})
					.then((r) => (r.ok ? r.json() : null))
					.catch(() => null),
			]);

			if (odsRes.data?.success) {
				setRecords(odsRes.data.data);
			}
			if (crmRes.data?.success && (crmRes.data.data as any)?.crm) {
				setCrmData((crmRes.data.data as any).crm);
			}
			if (studentRes?.data?.success && studentRes.data.data) {
				const s = studentRes.data.data as any;
				setStudentInfo({
					name: s.name,
					nim: s.nim,
					cohort: s.cohort,
					rombel: s.rombel,
				});
			}
			if (docsRes?.success && docsRes.data) {
				let list: any[] = [];
				if (Array.isArray(docsRes.data)) {
					list = docsRes.data;
				} else if (typeof docsRes.data === "object") {
					list = Object.values(docsRes.data).flat();
				}
				setCrmDocs(list);
			}
		} catch (error) {
			if (!isSilent) {
				console.error("Failed to fetch ODS data:", error);
				toast.error("Terjadi kesalahan mengambil data ODS");
			}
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

	if (isLoading) {
		return <LoadingText>Memuat data One Day Service…</LoadingText>;
	}

	let odsList: any[] = [];
	try {
		let parsed = crmData?.odsDetails;
		if (typeof parsed === "string") parsed = JSON.parse(parsed);
		if (Array.isArray(parsed)) odsList = parsed;
	} catch (e) {}

	const completedOdsCount = odsList.filter((item) => !!item.isDone).length;
	// Laporan dianggap terverifikasi bila kelima sesi sudah disetujui CRM
	// (kolom lama `isOdsReport` tidak lagi diisi oleh alur CRM)
	const isOdsReportVerified =
		completedOdsCount >= 5 ||
		[1, 2, 3, 4, 5].every((n) => Boolean(crmData?.[`isOds${n}Report`]));

	return (
		<div>
			<Summary
				main={`${completedOdsCount} dari ${ODS_TOTAL} tahap selesai`}
				aside={
					<p className={isOdsReportVerified ? "text-slate-900" : undefined}>
						{isOdsReportVerified
							? "Laporan sudah diverifikasi CRM"
							: "Laporan belum selesai"}
					</p>
				}
			/>

			<Section title="Tahap One Day Service">
				<ol className={listClass}>
					{[1, 2, 3, 4, 5].map((num, idx) => {
						const item = odsList[idx] || {};
						const isDone = !!item.isDone;
						const matchingDoc = crmDocs.find((d: any) => {
							if (
								d.documentKey === `ods_${num}_report` ||
								d.documentKey === `ods_${num}`
							)
								return true;
							if (num === 1 && d.documentKey === "ods_report") return true;
							return false;
						});

						return (
							<li
								key={num}
								className={cn(
									rowClass,
									"flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
								)}
							>
								<div className="min-w-0">
									<p className="font-medium text-slate-900">
										ODS {num}
										<span
											className={cn(
												"ml-2 text-sm font-normal",
												isDone ? "text-slate-600" : "text-slate-400",
											)}
										>
											{isDone ? "Selesai" : "Belum"}
										</span>
									</p>
									<p
										className="mt-0.5 truncate text-sm text-slate-500"
										title={item.industry || undefined}
									>
										{item.industry || "Tempat belum diisi"}
										{item.date && ` · ${item.date}`}
									</p>
								</div>

								{matchingDoc ? (
									<button
										type="button"
										onClick={() =>
											openDocumentReview(
												studentId,
												matchingDoc.fileUrl,
												matchingDoc.fileName || `Laporan ODS Sesi ${num}.pdf`,
												matchingDoc.id || num,
											)
										}
										className={cn(textButtonClass, "shrink-0")}
									>
										Lihat laporan
									</button>
								) : (
									isDone && (
										<span className="shrink-0 text-sm text-slate-400">
											Laporan belum diunggah
										</span>
									)
								)}
							</li>
						);
					})}
				</ol>
			</Section>

			<Disclosure title="Riwayat kehadiran" count={records.length}>
				{records.length === 0 ? (
					<EmptyText>Belum ada kehadiran ODS yang dicatat CRM.</EmptyText>
				) : (
					<LimitedList
						items={records}
						render={(r: any) => (
							<li
								key={r.id}
								className={cn(
									rowClass,
									"flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
								)}
							>
								<div className="min-w-0">
									<p className="font-medium text-slate-900">
										{formatDate(r.date, true)}
									</p>
									<p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
										<StatusText status={r.status} />
										<span aria-hidden>·</span>
										<span>Dicatat {r.recorder?.fullName || "Divisi CRM"}</span>
									</p>
									{r.notes && (
										<p className="mt-1 text-sm text-slate-600">{r.notes}</p>
									)}
								</div>

								{r.selfieUrl ? (
									<button
										type="button"
										onClick={() =>
											setSelectedSelfieRecord({
												id: r.id,
												attendanceType: "ods",
												title: `One Day Service - ${new Date(r.date).toLocaleDateString("id-ID")}`,
												student: {
													id: studentId,
													name: studentInfo?.name || "Mahasiswa",
													nim: studentInfo?.nim || "",
													cohort: studentInfo?.cohort,
													rombel: studentInfo?.rombel,
												},
												status: r.status || "hadir",
												selfieUrl: r.selfieUrl,
												latitude: r.latitude,
												longitude: r.longitude,
												gpsAccuracy: r.gpsAccuracy,
												locationName: r.locationName,
												distanceFromCheckpoint: r.distanceFromCheckpoint,
												isWithinRadius: r.isWithinRadius ?? true,
												selfieTakenAt: r.selfieTakenAt || r.date,
												verificationStatus:
													r.verificationStatus || "auto_approved",
											})
										}
										className={cn(textButtonClass, "shrink-0")}
									>
										Lihat foto
									</button>
								) : (
									<span className="shrink-0 text-sm text-slate-400">
										{r.checkinMethod === "self"
											? "Mandiri, tanpa foto"
											: "Dicatat manual"}
									</span>
								)}
							</li>
						)}
					/>
				)}
			</Disclosure>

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
