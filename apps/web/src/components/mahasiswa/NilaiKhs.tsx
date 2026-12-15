"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { formatTanggal, getJson } from "./portal-shared";

type KhsGrade = {
	courseId: number;
	code: string;
	name: string;
	sks: number;
	grade: string | null;
	finalScore: number | null;
	utsScore: number | null;
	uasScore: number | null;
	theoryScore: number | null;
	practicalScore: number | null;
	attendanceRate: number | null;
	isPassed: boolean;
	mustRepeat: boolean | null;
	lecturerSemesterNote: string | null;
	semester: number | null;
};

type Khs = {
	semester: number;
	ipsDisplay: string;
	gpaDisplay: string;
	totalSksTaken: number;
	khsPublished: boolean;
	khsPublishedAt: string | null;
	grades: KhsGrade[];
};

const score = (v: number | null) => (v == null ? "-" : String(v));

/**
 * Nilai & KHS per semester milik sendiri. Sumber sama dengan KHS resmi
 * (GET /students/:id/academic/khs, mahasiswa hanya boleh id sendiri — AKD-020).
 * Cetak KHS hanya setelah diterbitkan Akademik (AKD-133/134).
 */
export function NilaiKhs({ studentId }: { studentId: number }) {
	const [semesters, setSemesters] = useState<number[]>([]);
	const [selected, setSelected] = useState<number | null>(null);
	const [khs, setKhs] = useState<Khs | null>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		getJson<number[]>(`/students/${studentId}/academic/semesters`).then(
			(list) => {
				const sorted = [...(list ?? [])].sort((a, b) => b - a);
				setSemesters(sorted);
				setSelected(sorted[0] ?? null);
				if (sorted.length === 0) setLoading(false);
			},
		);
	}, [studentId]);

	useEffect(() => {
		if (selected == null) return;
		setLoading(true);
		getJson<Khs>(`/students/${studentId}/academic/khs?semester=${selected}`)
			.then(setKhs)
			.finally(() => setLoading(false));
	}, [studentId, selected]);

	const grades = (khs?.grades ?? []).filter(
		(g) => (g.semester ?? selected) === selected,
	);

	return (
		<section id="nilai" aria-labelledby="nilai-heading" className="space-y-3">
			<div className="flex flex-wrap items-baseline justify-between gap-3">
				<h2
					id="nilai-heading"
					className="text-base font-semibold text-slate-900"
				>
					Nilai & KHS
				</h2>
				<Link
					href={`/mahasiswa/kuliah/${studentId}/transkrip`}
					className="inline-flex min-h-11 items-center text-sm font-medium text-[#0517B0] hover:underline"
				>
					Lihat transkrip
				</Link>
			</div>

			{semesters.length === 0 && !loading ? (
				<p className="text-sm text-slate-600">
					Belum ada nilai. Nilai muncul setelah dosen mengisi nilai semester.
				</p>
			) : (
				<div className="space-y-4">
					<div className="space-y-2 sm:w-48">
						<Label htmlFor="khs-semester">Semester</Label>
						<Select
							value={selected === null ? "" : String(selected)}
							onValueChange={(v) => v && setSelected(Number(v))}
						>
							<SelectTrigger id="khs-semester" className="min-h-11 w-full">
								<SelectValue placeholder="Pilih semester">
									{selected === null ? "" : `Semester ${selected}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{semesters.map((s) => (
									<SelectItem key={s} value={String(s)}>
										Semester {s}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					{loading || !khs ? (
						<p className="text-sm text-slate-500">Memuat nilai…</p>
					) : (
						<>
							<dl className="grid grid-cols-3 gap-4">
								<div>
									<dt className="text-sm text-slate-500">IPS</dt>
									<dd className="text-xl font-bold text-slate-900">
										{khs.ipsDisplay}
									</dd>
								</div>
								<div>
									<dt className="text-sm text-slate-500">IPK</dt>
									<dd className="text-xl font-bold text-slate-900">
										{khs.gpaDisplay}
									</dd>
								</div>
								<div>
									<dt className="text-sm text-slate-500">SKS</dt>
									<dd className="text-xl font-bold text-slate-900">
										{khs.totalSksTaken}
									</dd>
								</div>
							</dl>

							{khs.khsPublished ? (
								<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
									<p className="text-sm text-slate-600">
										KHS diterbitkan {formatTanggal(khs.khsPublishedAt)}.
									</p>
									<Link
										href={`/mahasiswa/kuliah/${studentId}/khs?semester=${selected}`}
										className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
									>
										Cetak KHS
									</Link>
								</div>
							) : (
								<p className="text-sm text-slate-600">
									KHS semester ini belum diterbitkan Bagian Akademik. Nilai di
									bawah masih bisa berubah.
								</p>
							)}

							<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
								{grades.map((g) => (
									<li key={g.courseId} className="py-3">
										<details>
											<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4">
												<span className="min-w-0">
													<span className="block font-medium text-slate-900 break-words">
														{g.name}
													</span>
													<span className="block text-sm text-slate-500">
														{g.code} · {g.sks} SKS
														{g.mustRepeat ? " · wajib mengulang" : ""}
													</span>
												</span>
												<span className="shrink-0 text-lg font-bold text-slate-900">
													{g.grade || "-"}
												</span>
											</summary>
											<dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
												<dt className="text-slate-500">Nilai akhir</dt>
												<dd className="text-slate-900">
													{score(g.finalScore)}
												</dd>
												<dt className="text-slate-500">UTS / UAS</dt>
												<dd className="text-slate-900">
													{score(g.utsScore)} / {score(g.uasScore)}
												</dd>
												<dt className="text-slate-500">Teori / Praktik</dt>
												<dd className="text-slate-900">
													{score(g.theoryScore)} / {score(g.practicalScore)}
												</dd>
												<dt className="text-slate-500">Kehadiran</dt>
												<dd className="text-slate-900">
													{g.attendanceRate ?? 0}%
												</dd>
											</dl>
											{g.lecturerSemesterNote && (
												<p className="mt-2 text-sm text-slate-600 break-words">
													Catatan dosen: {g.lecturerSemesterNote}
												</p>
											)}
										</details>
									</li>
								))}
							</ul>
						</>
					)}
				</div>
			)}
		</section>
	);
}
