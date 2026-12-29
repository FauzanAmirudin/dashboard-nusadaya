"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AbsenStatusDialog } from "@/components/mahasiswa/AbsenStatusDialog";
import type {
	JadwalData,
	ScheduleItem,
} from "@/components/mahasiswa/portal-types";
import { api } from "@/lib/eden";
import { attendanceStatusLabel } from "@/utils/attendance-status";

/** Presensi piket harian: pilih status pada jadwal piket hari ini, tanpa foto. */
export default function AbsenPiketPage() {
	const [items, setItems] = useState<ScheduleItem[] | null>(null);
	const [active, setActive] = useState<ScheduleItem | null>(null);

	const load = useCallback(async () => {
		try {
			const res = await api.mahasiswa.jadwal.get();
			const body = res.data as { success?: boolean; data?: JadwalData } | null;
			setItems(
				(body?.data?.items ?? []).filter(
					(i) => i.type === "piket" && i.isToday,
				),
			);
		} catch {
			setItems([]);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	return (
		<div className="mx-auto max-w-xl space-y-8 pb-12 pt-2">
			<Link
				href="/mahasiswa/jadwal"
				className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
			>
				<ArrowLeft aria-hidden="true" className="size-4" />
				Kembali ke Jadwal
			</Link>

			<header className="space-y-2">
				<h1 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
					Presensi Piket Harian
				</h1>
				<p className="text-sm leading-relaxed text-slate-600">
					Pilih status kehadiran Anda untuk piket hari ini. Tidak perlu foto.
				</p>
			</header>

			{items === null ? (
				<RefreshCw
					className="h-6 w-6 animate-spin text-[#0517B0]"
					aria-label="Memuat"
				/>
			) : items.length === 0 ? (
				<p className="text-sm text-slate-600">
					Tidak ada jadwal piket untuk Anda hari ini.
				</p>
			) : (
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					{items.map((i) => (
						<li
							key={i.key}
							className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
						>
							<div className="min-w-0">
								<p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
									{i.title}
								</p>
								<p className="text-sm text-slate-500">
									{i.room} · {i.startTime ?? ""}–{i.endTime ?? ""} WIB
								</p>
							</div>
							{i.attendance ? (
								<p className="text-sm font-medium text-slate-700">
									{attendanceStatusLabel(i.attendance.status)}
								</p>
							) : (
								<button
									type="button"
									onClick={() => setActive(i)}
									className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#0517B0]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 focus-visible:ring-offset-2 sm:w-auto"
								>
									Absen
								</button>
							)}
						</li>
					))}
				</ul>
			)}

			{active && (
				<AbsenStatusDialog
					kind="piket"
					scheduleId={active.scheduleId}
					title={`Absen ${active.title}`}
					subtitle={`${active.room} · ${active.startTime ?? ""}–${active.endTime ?? ""} WIB`}
					onClose={() => setActive(null)}
					onSuccess={() => load()}
				/>
			)}
		</div>
	);
}
