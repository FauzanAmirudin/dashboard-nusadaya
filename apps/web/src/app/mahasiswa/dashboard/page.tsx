"use client";

import { ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { JadwalHariIni } from "@/components/mahasiswa/JadwalHariIni";
import {
	formatTanggal,
	htmlToText,
	kesiapanOf,
} from "@/components/mahasiswa/portal-shared";
import type {
	BerandaData,
	TodoItem,
} from "@/components/mahasiswa/portal-types";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";

type Announcement = {
	id: number;
	title: string;
	description: string;
	publishedAt: string;
};

type Me = {
	name?: string;
	nim?: string | null;
	cohort?: number;
	currentSemester?: number | null;
	program?: string | null;
};

function TodoList({ todos }: { todos: TodoItem[] }) {
	if (todos.length === 0) {
		return (
			<p className="border-l-2 border-st-selesai-line py-2 pl-4 text-sm text-slate-700">
				Semua beres untuk hari ini.
			</p>
		);
	}
	return (
		<ul className="space-y-3">
			{todos.map((t) => (
				<li
					key={t.key}
					className="flex flex-col gap-3 border-l-2 border-st-perlu-line py-1 pl-4 sm:flex-row sm:items-center sm:justify-between"
				>
					<div className="min-w-0">
						<p className="font-semibold text-slate-900 break-words">
							{t.title}
						</p>
						{t.detail && (
							<p className="mt-0.5 text-sm text-slate-600 break-words">
								{t.detail}
							</p>
						)}
					</div>
					<Link
						href={t.href}
						className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#0517B0] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
					>
						{t.actionLabel}
					</Link>
				</li>
			))}
		</ul>
	);
}

/** Satu pengumuman: tanggal di kiri, judul + cuplikan; isi penuh saat dibuka. */
function AnnouncementItem({
	a,
	baru,
	utama = false,
}: {
	a: Announcement;
	baru: boolean;
	utama?: boolean;
}) {
	const d = new Date(a.publishedAt);
	const valid = !Number.isNaN(d.getTime());
	const hari = valid ? d.getDate() : "-";
	const bulan = valid ? d.toLocaleDateString("id-ID", { month: "short" }) : "";
	const isi = htmlToText(a.description);
	return (
		<AccordionItem
			value={String(a.id)}
			className={`border-b border-slate-200 border-l-2 pl-3 ${utama ? "border-l-[#0517B0]/50" : "border-l-transparent"}`}
		>
			<AccordionTrigger className="group items-start gap-3 py-4 text-left hover:no-underline">
				<span className="flex min-w-0 flex-1 gap-4">
					<span className="w-10 shrink-0 text-center">
						<span className="block text-2xl font-bold leading-none text-slate-900">
							{hari}
						</span>
						<span className="mt-1 block text-xs font-normal text-slate-500">
							{bulan}
						</span>
					</span>
					<span className="min-w-0">
						<span className="block break-words text-base font-semibold text-slate-900">
							{a.title}
							{baru && (
								<span className="ml-2 text-xs font-semibold text-st-info-fg">
									Baru
								</span>
							)}
						</span>
						<span className="mt-1 line-clamp-2 break-words text-sm font-normal text-slate-600 group-data-[state=open]:hidden">
							{isi}
						</span>
					</span>
				</span>
			</AccordionTrigger>
			<AccordionContent className="pb-4 pl-14">
				<p className="whitespace-pre-line text-sm leading-relaxed text-slate-700 break-words">
					{isi}
				</p>
			</AccordionContent>
		</AccordionItem>
	);
}

export default function MahasiswaDashboard() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [me, setMe] = useState<Me | null>(null);
	const [progress, setProgress] = useState<Record<string, any> | null>(null);
	const [home, setHome] = useState<BerandaData | null>(null);
	const [announcements, setAnnouncements] = useState<Announcement[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const fetchData = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const [meRes, homeRes, progRes] = await Promise.all([
				api.mahasiswa.me.get(),
				api.mahasiswa.beranda.get(),
				api.mahasiswa.progress.get(),
			]);
			const meData = meRes.data?.success ? (meRes.data.data as Me) : null;
			setMe(meData);
			if (progRes.data?.success)
				setProgress(progRes.data.data as Record<string, any>);
			const homeBody = homeRes.data as {
				success?: boolean;
				data?: BerandaData;
			} | null;
			if (homeBody?.success && homeBody.data) setHome(homeBody.data);
			else setError("Daftar tugas belum bisa dimuat. Coba muat ulang.");

			// Pengumuman dari Bagian Akademik untuk angkatan ini + semua angkatan (AKD-024)
			const annRes = await api.scheduling.announcements.get({
				$query: meData?.cohort ? { targetCohort: String(meData.cohort) } : {},
			});
			const annBody = annRes.data as { success?: boolean; data?: unknown };
			if (annBody?.success && Array.isArray(annBody.data)) {
				setAnnouncements(annBody.data as Announcement[]);
			}
		} catch (err) {
			console.error("Gagal memuat beranda:", err);
			setError("Beranda belum bisa dimuat. Periksa koneksi lalu coba lagi.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}
	}, [user, hasHydrated, isAuthenticated, fetchData]);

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

	const kesiapan = kesiapanOf(progress);
	const meta = [
		me?.nim ? `NIM ${me.nim}` : null,
		me?.currentSemester ? `Semester ${me.currentSemester}` : null,
		me?.program,
	].filter(Boolean);
	const latest = announcements.slice(0, 3);
	const older = announcements.slice(3);
	const isBaru = (d: string) =>
		Date.now() - new Date(d).getTime() < 7 * 24 * 60 * 60 * 1000;
	const baruCount = announcements.filter((a) => isBaru(a.publishedAt)).length;
	const todoCount = home?.todos.length ?? 0;
	const todayCount = home?.today.length ?? 0;
	const ringkas = [
		{ n: todoCount, label: "tugas", href: "#todo-heading" },
		{ n: todayCount, label: "jadwal", href: "#hari-ini-heading" },
		{ n: baruCount, label: "pengumuman", href: "#pengumuman-heading" },
	];

	return (
		<div className="space-y-8 pb-12">
			<header className="space-y-2">
				<h1 className="text-xl font-bold text-slate-900 break-words sm:text-2xl">
					Halo, {me?.name || user?.fullName || "Mahasiswa"}
				</h1>
				{meta.length > 0 && (
					<p className="text-sm text-slate-500">{meta.join(" · ")}</p>
				)}
				{kesiapan && (
					<p className="inline-flex flex-wrap items-center gap-2 text-sm text-slate-700">
						Status kesiapan:{" "}
						<Link
							href="/mahasiswa/saya#progres"
							className="font-semibold underline-offset-2 hover:underline"
						>
							<StatusBadge kategori={kesiapan.kategori}>
								{kesiapan.label}
							</StatusBadge>
						</Link>
					</p>
				)}
				{home?.studentStatus === "cuti" && (
					<p className="text-sm text-slate-600">
						Anda sedang cuti. Akun hanya bisa dipakai untuk melihat data.
					</p>
				)}
			</header>

			<dl className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200">
				{ringkas.map((x) => (
					<a
						key={x.label}
						href={x.href}
						className="flex min-h-14 flex-col justify-center px-4 py-3 first:pl-0 hover:bg-slate-50"
					>
						<dt className="order-2 text-xs text-slate-600">{x.label}</dt>
						<dd className="text-2xl font-bold text-slate-900">{x.n}</dd>
					</a>
				))}
			</dl>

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

			<section aria-labelledby="todo-heading" className="space-y-3">
				<h2
					id="todo-heading"
					className="text-base font-semibold text-slate-900"
				>
					Perlu dilakukan ({todoCount})
				</h2>
				<TodoList todos={home?.todos ?? []} />
			</section>

			<section aria-labelledby="hari-ini-heading" className="space-y-3">
				<div className="flex items-baseline justify-between gap-3">
					<h2
						id="hari-ini-heading"
						className="text-base font-semibold text-slate-900"
					>
						Jadwal hari ini ({todayCount})
					</h2>
					<Link
						href="/mahasiswa/jadwal"
						className="inline-flex min-h-11 items-center text-sm font-medium text-[#0517B0] hover:underline"
					>
						Lihat semua
					</Link>
				</div>
				<JadwalHariIni items={(home?.today ?? []).slice(0, 3)} />
			</section>

			<section aria-labelledby="pengumuman-heading" className="space-y-3">
				<h2
					id="pengumuman-heading"
					className="text-base font-semibold text-slate-900"
				>
					Pengumuman ({announcements.length})
				</h2>
				{announcements.length === 0 ? (
					<p className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-500">
						Belum ada pengumuman dari Bagian Akademik.
					</p>
				) : (
					<div className="space-y-2">
						<Accordion
							type="multiple"
							defaultValue={latest[0] ? [String(latest[0].id)] : []}
							className="border-t border-slate-200"
						>
							{latest.map((a, i) => (
								<AnnouncementItem
									key={a.id}
									a={a}
									baru={isBaru(a.publishedAt)}
									utama={i === 0}
								/>
							))}
						</Accordion>
						{older.length > 0 && (
							<details className="group">
								<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between py-3 text-sm font-medium text-[#0517B0]">
									Lihat {older.length} pengumuman sebelumnya
									<ChevronDown
										className="h-4 w-4 transition-transform group-open:rotate-180"
										aria-hidden
									/>
								</summary>
								<Accordion
									type="multiple"
									className="border-t border-slate-200"
								>
									{older.map((a) => (
										<AnnouncementItem
											key={a.id}
											a={a}
											baru={isBaru(a.publishedAt)}
										/>
									))}
								</Accordion>
							</details>
						)}
					</div>
				)}
			</section>
		</div>
	);
}
