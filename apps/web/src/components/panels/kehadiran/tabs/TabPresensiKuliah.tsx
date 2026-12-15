"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { rateTextClass } from "../types";

interface TabPresensiKuliahProps {
	students: any[];
	isLoading: boolean;
}

const headClass = "text-xs font-semibold text-slate-600";

export function TabPresensiKuliah({
	students,
	isLoading,
}: TabPresensiKuliahProps) {
	const router = useRouter();

	if (isLoading) {
		return (
			<div
				className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500"
				role="status"
			>
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Memuat presensi kuliah…
			</div>
		);
	}

	if (students.length === 0) {
		return (
			<p className="px-4 py-12 text-center text-sm text-slate-500">
				Tidak ada mahasiswa yang cocok. Coba ubah filter atau kata kunci.
			</p>
		);
	}

	const currentYear = new Date().getFullYear();
	const ta = `${currentYear}/${currentYear + 1}`;

	return (
		<Table>
			<TableHeader className="hidden bg-slate-50 md:table-header-group">
				<TableRow className="hover:bg-transparent">
					<TableHead className={cn(headClass, "px-4 sm:px-6")}>
						Mahasiswa
					</TableHead>
					<TableHead className={cn(headClass, "hidden lg:table-cell")}>
						Dosen PA
					</TableHead>
					<TableHead className={cn(headClass, "hidden xl:table-cell")}>
						Angkatan
					</TableHead>
					<TableHead className={cn(headClass, "text-right")}>
						Presensi kuliah
					</TableHead>
					<TableHead className="px-4 sm:px-6">
						<span className="sr-only">Aksi</span>
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{students.map((item: any) => {
					const s = item.student;
					const href = `/dashboard/students/${s.id}?context=kehadiran`;

					// Hitung presensi mahasiswa dari sesi silabus
					const courses = item.courseGrades || [];
					let studentMeetings = 0;
					let studentPresent = 0;
					courses.forEach((c: any) => {
						studentMeetings += c.totalMeetings || 16;
						studentPresent += c.attendancePresent || 0;
					});
					const studentRate =
						studentMeetings > 0
							? Math.round((studentPresent / studentMeetings) * 100)
							: 0;
					const hasSelfie =
						item.hasSelfie ||
						courses.some(
							(c: any) =>
								c.hasSelfie || c.meetings?.some((m: any) => m.selfieUrl),
						);

					return (
						<TableRow
							key={s.id}
							onClick={() => router.push(href)}
							className="cursor-pointer"
						>
							<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
								<p className="truncate text-sm font-semibold text-slate-900">
									{s.name}
								</p>
								<p className="mt-0.5 truncate text-xs text-slate-500">
									{s.nim || "NIM belum ada"}
									{(s.subProgram || s.program) &&
										` · ${s.subProgram || s.program}`}
									{hasSelfie && " · ada selfie"}
									<span className="xl:hidden"> · Angkatan {s.cohort}</span>
								</p>
								<p className="mt-0.5 truncate text-xs text-slate-500 lg:hidden">
									PA: {s.paName || "belum ditentukan"}
								</p>
							</TableCell>
							<TableCell className="hidden py-3 text-sm whitespace-normal text-slate-700 lg:table-cell">
								<span className="line-clamp-2 max-w-48" title={s.paName}>
									{s.paName || (
										<span className="text-slate-500">Belum ditentukan</span>
									)}
								</span>
							</TableCell>
							<TableCell className="hidden py-3 text-sm text-slate-700 xl:table-cell">
								Angkatan {s.cohort}
								<p className="mt-0.5 text-xs text-slate-500">T.A. {ta}</p>
							</TableCell>
							<TableCell
								className="py-3 text-right"
								title={
									courses.length > 0
										? `${courses.length} mata kuliah (${studentMeetings} sesi)`
										: undefined
								}
							>
								<p
									className={cn(
										"text-base font-semibold tabular-nums",
										rateTextClass(studentRate, studentMeetings),
									)}
								>
									{studentRate}%
								</p>
								<p className="mt-0.5 text-xs text-slate-500 tabular-nums">
									{studentPresent}/{studentMeetings} sesi
								</p>
							</TableCell>
							<TableCell className="w-px px-4 text-right sm:px-6">
								<Link
									href={href}
									onClick={(e) => e.stopPropagation()}
									aria-label={`Lihat detail ${s.name}`}
									className={cn(
										buttonVariants({ variant: "outline", size: "sm" }),
										"h-11 px-4 sm:h-8",
									)}
								>
									Detail
								</Link>
							</TableCell>
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	);
}
