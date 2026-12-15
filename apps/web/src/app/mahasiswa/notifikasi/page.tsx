"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getJson } from "@/components/mahasiswa/portal-shared";
import { authFetch } from "@/lib/eden";

type Notif = {
	id: number;
	title: string;
	body: string | null;
	link: string | null;
	readAt: string | null;
	createdAt: string;
};

const waktu = (iso: string) =>
	new Date(iso).toLocaleString("id-ID", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

const markRead = (id?: number) =>
	authFetch("/mahasiswa/notifikasi/baca", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(id ? { id } : {}),
	});

/** Notifikasi di aplikasi (P3): keputusan divisi atas pengajuan mahasiswa. */
export default function NotifikasiPage() {
	const router = useRouter();
	const [data, setData] = useState<{ items: Notif[]; unread: number } | null>(
		null,
	);

	const load = useCallback(async () => {
		setData(
			(await getJson<{ items: Notif[]; unread: number }>(
				"/mahasiswa/notifikasi",
			)) ?? { items: [], unread: 0 },
		);
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	const open = async (n: Notif) => {
		if (!n.readAt) await markRead(n.id);
		if (n.link) router.push(n.link);
		else load();
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-end justify-between gap-2">
				<div>
					<h1 className="text-xl font-bold text-slate-900">Notifikasi</h1>
					<p className="text-sm text-slate-600">
						Kabar keputusan dari divisi atas pengajuan dan tugas Anda.
					</p>
				</div>
				{data && data.unread > 0 && (
					<button
						type="button"
						onClick={async () => {
							await markRead();
							load();
						}}
						className="min-h-11 rounded-lg px-3 text-sm font-medium text-[#0517B0] hover:bg-[#e8ebfa]"
					>
						Tandai semua sudah dibaca
					</button>
				)}
			</div>

			{data === null ? null : data.items.length === 0 ? (
				<p className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-600">
					Belum ada notifikasi.
				</p>
			) : (
				<ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
					{data.items.map((n) => (
						<li key={n.id}>
							<button
								type="button"
								onClick={() => open(n)}
								className="flex min-h-11 w-full flex-col items-start gap-0.5 px-4 py-3 text-left hover:bg-[#e8ebfa]"
							>
								<span className="flex w-full items-baseline justify-between gap-3">
									<span
										className={`text-sm ${n.readAt ? "text-slate-700" : "font-semibold text-slate-900"}`}
									>
										{n.title}
									</span>
									<span className="shrink-0 text-xs text-slate-500">
										{waktu(n.createdAt)}
									</span>
								</span>
								{n.body && (
									<span className="text-sm text-slate-600">{n.body}</span>
								)}
								{!n.readAt && (
									<span className="text-xs font-medium text-[#0517B0]">
										Baru
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
