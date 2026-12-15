"use client";

import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AbsenStatusDialog } from "@/components/mahasiswa/AbsenStatusDialog";
import {
	JadwalHariIni,
	ScheduleRow,
} from "@/components/mahasiswa/JadwalHariIni";
import { KalenderAkademik } from "@/components/mahasiswa/KalenderAkademik";
import type {
	JadwalData,
	ScheduleItem,
} from "@/components/mahasiswa/portal-types";
import { RekapKehadiran } from "@/components/mahasiswa/RekapKehadiran";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/eden";

// Kuliah dan piket diabsen dengan memilih status; praktikum dicatat dosen.
const canSelfCheckin = (i: ScheduleItem) =>
	i.isToday && !i.attendance && (i.type === "kelas" || i.type === "piket");

const DAY_ORDER = [
	"Senin",
	"Selasa",
	"Rabu",
	"Kamis",
	"Jumat",
	"Sabtu",
	"Minggu",
];

export default function JadwalPage() {
	const [data, setData] = useState<JadwalData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [active, setActive] = useState<ScheduleItem | null>(null);

	const fetchData = useCallback(async () => {
		setError(null);
		try {
			const res = await api.mahasiswa.jadwal.get();
			const body = res.data as { success?: boolean; data?: JadwalData } | null;
			if (body?.success && body.data) setData(body.data);
			else setError("Jadwal belum bisa dimuat. Coba muat ulang.");
		} catch {
			setError("Jadwal belum bisa dimuat. Periksa koneksi lalu coba lagi.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	if (loading) {
		return (
			<div className="flex h-[50vh] items-center justify-center">
				<RefreshCw
					className="h-6 w-6 animate-spin text-[#0517B0]"
					aria-label="Memuat"
				/>
			</div>
		);
	}

	const items = data?.items ?? [];
	const today = items.filter((i) => i.isToday);
	const byDay = DAY_ORDER.map((day) => ({
		day,
		items: items.filter((i) => i.dayOfWeek === day),
	})).filter((g) => g.items.length > 0);

	const absenButton = (item: ScheduleItem) =>
		canSelfCheckin(item) ? (
			<button
				type="button"
				onClick={() => setActive(item)}
				className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-lg bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#0517B0]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 focus-visible:ring-offset-2 sm:w-auto"
			>
				Absen
			</button>
		) : null;

	return (
		<div className="mx-auto max-w-3xl space-y-10 pb-12">
			<header className="space-y-1">
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Jadwal</h1>
				<p className="text-sm text-slate-500">
					Kuliah, praktikum, dan piket Anda. Kuliah dan piket diabsen dengan
					memilih status.
				</p>
			</header>

			{error && (
				<p
					role="alert"
					className="rounded-xl border border-st-bermasalah-line bg-white px-4 py-3 text-sm text-st-bermasalah-fg"
				>
					{error}{" "}
					<button
						type="button"
						onClick={fetchData}
						className="font-semibold underline underline-offset-2"
					>
						Muat ulang
					</button>
				</p>
			)}

			<Tabs defaultValue="hari-ini" className="space-y-4">
				<TabsList>
					<TabsTrigger value="hari-ini" className="min-h-11 px-4">
						Hari ini{data?.todayName ? ` (${data.todayName})` : ""}
					</TabsTrigger>
					<TabsTrigger value="minggu-ini" className="min-h-11 px-4">
						Minggu ini
					</TabsTrigger>
				</TabsList>

				<TabsContent value="hari-ini">
					{today.length === 0 ? (
						<JadwalHariIni items={[]} />
					) : (
						<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
							{today.map((item) => (
								<ScheduleRow
									key={item.key}
									item={item}
									action={absenButton(item)}
								/>
							))}
						</ul>
					)}
				</TabsContent>

				<TabsContent value="minggu-ini" className="space-y-6">
					{byDay.length === 0 ? (
						<p className="border-l-2 border-slate-200 py-2 pl-4 text-sm text-slate-700">
							Belum ada jadwal untuk Anda minggu ini. Jadwal kuliah muncul
							setelah KRS Anda disetujui PA.
						</p>
					) : (
						byDay.map((g) => (
							<section key={g.day} className="space-y-2">
								<h2 className="text-sm font-semibold text-slate-700">
									{g.day}
								</h2>
								<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
									{g.items.map((item) => (
										<ScheduleRow key={item.key} item={item} />
									))}
								</ul>
							</section>
						))
					)}
				</TabsContent>
			</Tabs>

			<section aria-labelledby="absen-lain" className="space-y-3">
				<h2 id="absen-lain" className="text-base font-semibold text-slate-900">
					Absen lain
				</h2>
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					<li>
						<Link
							href="/mahasiswa/absen/ods"
							className="flex min-h-11 items-center justify-between py-3 text-sm font-medium text-slate-900 hover:text-[#0517B0]"
						>
							Absen ODS (di tempat penugasan)
							<ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
						</Link>
					</li>
					{data?.hasDuty ? (
						<li>
							<Link
								href="/mahasiswa/absen/piket"
								className="flex min-h-11 items-center justify-between py-3 text-sm font-medium text-slate-900 hover:text-[#0517B0]"
							>
								Absen piket kampus
								<ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
							</Link>
						</li>
					) : null}
				</ul>
			</section>

			<RekapKehadiran />

			<KalenderAkademik />

			{active && (
				<AbsenStatusDialog
					kind={active.type === "piket" ? "piket" : "kuliah"}
					scheduleId={active.scheduleId}
					title={`Absen ${active.type === "piket" ? "" : "Kuliah: "}${active.title}`}
					subtitle={`${active.room} · ${active.startTime ?? ""}–${active.endTime ?? ""} WIB`}
					onClose={() => setActive(null)}
					onSuccess={() => fetchData()}
				/>
			)}
		</div>
	);
}
