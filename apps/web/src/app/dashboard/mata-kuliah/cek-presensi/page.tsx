"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/eden";
import { attendanceStatusLabel } from "@/utils/attendance-status";

type Rec = {
	id: number;
	name: string;
	nim: string;
	status: string;
	method: string | null;
	verification: string | null;
};
type Sesi = {
	sessionId: number;
	subject: string;
	room: string;
	startTime: string;
	endTime: string;
	records: Rec[];
};

const today = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
		new Date(),
	);

/** Dosen memeriksa presensi kuliah: Sesuai / Tidak sesuai (jadi Tanpa Keterangan). */
export default function CekPresensiPage() {
	const [date, setDate] = useState(today());
	const [sessions, setSessions] = useState<Sesi[]>([]);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState<number | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const res = await authFetch(`/attendance/kuliah/cek?date=${date}`);
			const json = await res.json();
			setSessions(json?.success ? json.data : []);
		} finally {
			setLoading(false);
		}
	}, [date]);

	useEffect(() => {
		load();
	}, [load]);

	const check = async (id: number, sesuai: boolean) => {
		setBusy(id);
		try {
			const res = await authFetch(`/attendance/kuliah/records/${id}/cek`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ sesuai }),
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok || !json.success) {
				toast.error(json.message || "Gagal menyimpan.");
				return;
			}
			toast.success(
				sesuai ? "Ditandai sesuai." : "Diubah menjadi Tanpa Keterangan.",
			);
			await load();
		} finally {
			setBusy(null);
		}
	};

	return (
		<div className="mx-auto max-w-3xl space-y-6 pb-12">
			<header className="space-y-1">
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
					Cek Presensi Kuliah
				</h1>
				<p className="text-sm text-slate-500">
					Periksa presensi mahasiswa di kelas Anda. Yang tidak sesuai berubah
					menjadi Tanpa Keterangan. Yang belum mengisi sampai kuliah selesai
					otomatis Tanpa Keterangan.
				</p>
			</header>

			<div className="max-w-xs space-y-1">
				<label
					htmlFor="cek-tanggal"
					className="text-sm font-medium text-slate-700"
				>
					Tanggal
				</label>
				<Input
					id="cek-tanggal"
					type="date"
					value={date}
					onChange={(e) => setDate(e.target.value)}
					className="h-11 bg-white"
				/>
			</div>

			{loading ? (
				<p className="text-sm text-slate-500">Memuat...</p>
			) : sessions.length === 0 ? (
				<p className="text-sm text-slate-500">
					Belum ada sesi kuliah yang tercatat pada tanggal ini.
				</p>
			) : (
				sessions.map((s) => (
					<section key={s.sessionId} className="space-y-1">
						<h2 className="text-base font-semibold text-slate-900">
							{s.subject}
						</h2>
						<p className="text-sm text-slate-500">
							{s.room} · {s.startTime}–{s.endTime} WIB
						</p>
						<ul className="zebra mt-2">
							{s.records.map((r) => (
								<li
									key={r.id}
									className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
								>
									<div className="min-w-0">
										<p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
											{r.name} ({r.nim})
										</p>
										<p className="text-sm text-slate-600">
											{attendanceStatusLabel(r.status)}
											{r.method === "auto_absent"
												? " · otomatis"
												: r.verification === "approved"
													? " · sudah diperiksa"
													: ""}
										</p>
									</div>
									{r.method !== "auto_absent" &&
										r.verification !== "approved" && (
											<div className="flex shrink-0 gap-2">
												<Button
													type="button"
													variant="outline"
													disabled={busy === r.id}
													onClick={() => check(r.id, true)}
													className="h-11 border-[#0517B0]/30 bg-white px-4 text-sm font-medium text-[#0517B0] hover:bg-[#0517B0]/5"
												>
													Sesuai
												</Button>
												<Button
													type="button"
													variant="outline"
													disabled={busy === r.id}
													onClick={() => check(r.id, false)}
													className="h-11 px-4 text-sm font-medium"
												>
													Tidak sesuai
												</Button>
											</div>
										)}
								</li>
							))}
						</ul>
					</section>
				))
			)}
		</div>
	);
}
