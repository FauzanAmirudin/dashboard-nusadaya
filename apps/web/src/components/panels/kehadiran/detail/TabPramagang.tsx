"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/eden";
import {
	EmptyText,
	formatCrmDate,
	formatDate,
	LimitedList,
	LoadingText,
	rowClass,
	Section,
	StatusText,
	Summary,
	textButtonClass,
} from "./parts";

export function TabPramagang({ studentId }: { studentId: number }) {
	const [records, setRecords] = useState<any[]>([]);
	const [crmData, setCrmData] = useState<any | null>(null);
	const [isLoading, setIsLoading] = useState(true);

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setIsLoading(true);
		try {
			const [pramagangRes, crmRes] = await Promise.all([
				(api as any).attendance.mahasiswa[studentId].pramagang.get(),
				api.students[studentId.toString()].crm.get(),
			]);

			if (pramagangRes.data?.success) {
				setRecords(pramagangRes.data.data);
			}
			if (crmRes.data?.success && (crmRes.data.data as any)?.crm) {
				setCrmData((crmRes.data.data as any).crm);
			}
		} catch (error) {
			if (!isSilent) {
				console.error("Failed to fetch Pra-Magang data:", error);
				toast.error("Terjadi kesalahan mengambil data Pra-Magang");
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
		return <LoadingText>Memuat data pra-magang…</LoadingText>;
	}

	const hadirCount = records.filter((r: any) => r.status === "hadir").length;
	const start = formatCrmDate(crmData?.pramagangStartDate);
	const end = formatCrmDate(crmData?.pramagangEndDate);

	return (
		<div>
			<Summary
				main={
					records.length > 0
						? `${hadirCount} dari ${records.length} hari hadir`
						: "Belum ada catatan pra-magang"
				}
				aside={
					<>
						<p className="break-words font-medium text-slate-700">
							{crmData?.pramagangIndustry || "Mitra belum ditentukan"}
						</p>
						{start && end && (
							<p>
								{start} – {end}
							</p>
						)}
						<p className="flex flex-wrap items-center gap-x-2 sm:justify-end">
							<span
								className={
									crmData?.isPrammagangReport ? "text-emerald-700" : undefined
								}
							>
								{crmData?.isPrammagangReport
									? "Laporan sudah diverifikasi CRM"
									: "Laporan belum selesai"}
							</span>
							{crmData?.pramagangVideoLink && (
								<>
									<span aria-hidden>·</span>
									<a
										href={crmData.pramagangVideoLink}
										target="_blank"
										rel="noreferrer"
										className={textButtonClass}
									>
										Tonton video
									</a>
								</>
							)}
						</p>
					</>
				}
			/>

			<Section title="Riwayat kehadiran">
				{records.length === 0 ? (
					<EmptyText>
						Belum ada kehadiran pra-magang yang dicatat CRM.
					</EmptyText>
				) : (
					<LimitedList
						items={records}
						render={(r: any) => (
							<li key={r.id} className={rowClass}>
								<div className="flex items-baseline justify-between gap-4">
									<p className="font-medium text-slate-900">
										{formatDate(r.date, true)}
									</p>
									<span className="shrink-0 text-sm">
										<StatusText status={r.status} />
									</span>
								</div>
								<p className="mt-0.5 text-sm text-slate-500">
									Dicatat {r.recorder?.fullName || "Divisi CRM"}
								</p>
								{r.notes && (
									<p className="mt-1 text-sm text-slate-600">{r.notes}</p>
								)}
							</li>
						)}
					/>
				)}
			</Section>
		</div>
	);
}
