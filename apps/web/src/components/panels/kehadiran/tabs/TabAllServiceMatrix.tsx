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
import { type AllServiceStudentItem, rateTextClass } from "../types";

interface TabAllServiceMatrixProps {
	allServiceList: AllServiceStudentItem[];
	isLoading: boolean;
}

const headClass = "text-xs font-semibold text-slate-600";

function RateCell({
	rate,
	present,
	total,
	unit,
}: {
	rate: number;
	present: number;
	total: number;
	unit: string;
}) {
	return (
		<TableCell className="hidden py-3 text-right md:table-cell">
			<p
				className={cn(
					"text-sm font-medium tabular-nums",
					rateTextClass(rate, total),
				)}
			>
				{rate}%
			</p>
			<p className="mt-0.5 text-xs text-slate-500 tabular-nums">
				{present}/{total} {unit}
			</p>
		</TableCell>
	);
}

export function TabAllServiceMatrix({
	allServiceList,
	isLoading,
}: TabAllServiceMatrixProps) {
	const router = useRouter();

	if (isLoading) {
		return (
			<div
				className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500"
				role="status"
			>
				<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
				Memuat rekap kehadiran…
			</div>
		);
	}

	if (allServiceList.length === 0) {
		return (
			<p className="px-4 py-12 text-center text-sm text-slate-500">
				Tidak ada mahasiswa yang cocok. Coba ubah filter atau kata kunci.
			</p>
		);
	}

	return (
		<Table>
			<TableHeader className="hidden bg-slate-50 md:table-header-group">
				<TableRow className="hover:bg-transparent">
					<TableHead className={cn(headClass, "px-4 sm:px-6")}>
						Mahasiswa
					</TableHead>
					<TableHead className={cn(headClass, "hidden xl:table-cell")}>
						Angkatan
					</TableHead>
					<TableHead
						className={cn(headClass, "hidden text-right md:table-cell")}
					>
						Kuliah
					</TableHead>
					<TableHead
						className={cn(headClass, "hidden text-right md:table-cell")}
					>
						Piket
					</TableHead>
					<TableHead className={cn(headClass, "text-right")}>
						Akumulasi
					</TableHead>
					<TableHead className="px-4 sm:px-6">
						<span className="sr-only">Aksi</span>
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{allServiceList.map((item) => {
					const href = `/dashboard/students/${item.id}?context=kehadiran`;
					return (
						<TableRow
							key={item.id}
							onClick={() => router.push(href)}
							className="cursor-pointer"
						>
							<TableCell className="max-w-0 px-4 py-3 whitespace-normal sm:px-6 md:max-w-none">
								<p className="truncate text-sm font-semibold text-slate-900">
									{item.name}
								</p>
								<p className="mt-0.5 truncate text-xs text-slate-500">
									{item.nim || "NIM belum ada"} ·{" "}
									{item.subProgram || item.program}
									<span className="xl:hidden">
										{" "}
										· Angkatan {item.cohort} · {item.rombel}
									</span>
								</p>
								<p className="mt-0.5 truncate text-xs text-slate-500 md:hidden">
									Kuliah{" "}
									<span
										className={rateTextClass(
											item.kuliah.rate,
											item.kuliah.totalMeetings,
										)}
									>
										{item.kuliah.rate}%
									</span>{" "}
									· Piket{" "}
									<span
										className={rateTextClass(
											item.piket.rate,
											item.piket.totalSessions,
										)}
									>
										{item.piket.rate}%
									</span>
								</p>
							</TableCell>
							<TableCell className="hidden py-3 text-sm text-slate-700 xl:table-cell">
								Angkatan {item.cohort}
								<p className="mt-0.5 text-xs text-slate-500">{item.rombel}</p>
							</TableCell>
							<RateCell
								rate={item.kuliah.rate}
								present={item.kuliah.presentCount}
								total={item.kuliah.totalMeetings}
								unit="sesi"
							/>
							<RateCell
								rate={item.piket.rate}
								present={item.piket.presentCount}
								total={item.piket.totalSessions}
								unit="piket"
							/>
							<TableCell className="py-3 text-right text-base font-semibold text-slate-900 tabular-nums">
								{item.allServiceScore}%
							</TableCell>
							<TableCell className="w-px px-4 text-right sm:px-6">
								<Link
									href={href}
									onClick={(e) => e.stopPropagation()}
									aria-label={`Lihat detail ${item.name}`}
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
