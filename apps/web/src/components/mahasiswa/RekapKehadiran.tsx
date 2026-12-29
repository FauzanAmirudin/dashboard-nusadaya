"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/eden";
import type { KehadiranRow } from "./portal-types";

function Rows({ rows }: { rows: KehadiranRow[] }) {
	return (
		<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
			{rows.map((r) => (
				<li key={r.id} className="flex items-start justify-between gap-4 py-3">
					<div className="min-w-0">
						<p className="font-medium text-slate-900 break-words">
							{r.courseName}
						</p>
						<p className="text-sm text-slate-500">
							Hadir {r.attendancePresent ?? 0} dari {r.totalMeetings ?? 0}{" "}
							pertemuan{r.berjalan && " yang sudah berjalan"}
						</p>
					</div>
					<p
						className={`shrink-0 text-base font-semibold ${r.isLow ? "text-st-bermasalah-fg" : "text-slate-900"}`}
					>
						{r.attendanceRate ?? 0}%
					</p>
				</li>
			))}
		</ul>
	);
}

/** Rekap hadir per MK milik sendiri; di bawah 80% ditandai merah (AKD-105). */
export function RekapKehadiran() {
	const [rows, setRows] = useState<KehadiranRow[] | null>(null);

	useEffect(() => {
		api.mahasiswa.kehadiran
			.get()
			.then((res) => {
				const body = res.data as { data?: KehadiranRow[] } | null;
				setRows(body?.data ?? []);
			})
			.catch(() => setRows([]));
	}, []);

	if (rows === null) return null;
	const semesters = [...new Set(rows.map((r) => r.semester ?? 0))].sort(
		(a, b) => b - a,
	);
	const [current, ...older] = semesters;

	return (
		<section
			id="kehadiran"
			aria-labelledby="kehadiran-heading"
			className="space-y-4"
		>
			<h2
				id="kehadiran-heading"
				className="text-base font-semibold text-slate-900"
			>
				Rekap kehadiran
			</h2>
			{rows.length === 0 ? (
				<p className="border-l-2 border-slate-200 py-2 pl-4 text-sm text-slate-700">
					Belum ada data kehadiran.
				</p>
			) : (
				<>
					<p className="text-sm text-slate-500">
						Semester {current}. Kehadiran minimal 80% per mata kuliah.
					</p>
					<Rows rows={rows.filter((r) => (r.semester ?? 0) === current)} />
					{older.map((sem) => (
						<details key={sem} className="group border-b border-slate-200">
							<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between py-3 text-sm font-medium text-slate-900">
								Semester {sem}
								<ChevronDown
									className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
									aria-hidden
								/>
							</summary>
							<div className="pb-2">
								<Rows rows={rows.filter((r) => (r.semester ?? 0) === sem)} />
							</div>
						</details>
					))}
				</>
			)}
		</section>
	);
}
