"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { TablePagination } from "@/components/ui/TablePagination";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { getStudentAccDetails } from "./accChecklist";
import { DecisionText, StudentCell } from "./shared";

interface EvaluasiTableProps {
	rows: any[];
	totalItems: number;
	currentPage: number;
	pageSize: number;
	onPageChange: (page: number) => void;
	/** Tab yang dibuka tombol Periksa; kosong = tab bawaan. */
	detailQuery?: string;
}

const CODE_STYLE: Record<string, string> = {
	ACC: "bg-emerald-100 text-emerald-800",
	AMAN: "bg-emerald-50 text-emerald-700",
	PROSES: "bg-amber-50 text-amber-800",
};

/** Progres ACC 5 divisi; rinciannya dibuka dengan ketuk/klik (<details> bawaan). */
export function AccCell({ s }: { s: any }) {
	const { modules, accCount, isAllAcc } = getStudentAccDetails(s);
	return (
		<details className="group w-full min-w-40 text-left">
			<summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center gap-1.5 rounded-md focus-visible:outline-2 focus-visible:outline-[#0517B0] [&::-webkit-details-marker]:hidden">
				<span
					className={`text-[11px] font-semibold ${isAllAcc ? "text-emerald-700" : "text-slate-700"}`}
				>
					{accCount}/{modules.length} ACC
				</span>
				<span className="flex gap-1">
					{modules.map((m) => (
						<span
							key={m.key}
							title={m.name}
							className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-bold ${
								CODE_STYLE[m.status] ?? "bg-rose-50 text-rose-800"
							}`}
						>
							{m.shortCode}
						</span>
					))}
				</span>
			</summary>
			<ul className="mt-2 space-y-1 whitespace-normal text-[11px]">
				{modules.map((m) => (
					<li key={m.key} className="flex items-center justify-between gap-3">
						<span className="text-slate-600">{m.name}</span>
						<span className="text-slate-500">
							{m.isAcc ? "ACC" : `${m.completed}/${m.total} selesai`}
						</span>
					</li>
				))}
			</ul>
		</details>
	);
}

function Actions({ s, detailQuery }: { s: any; detailQuery: string }) {
	return (
		<div className="flex justify-end">
			<Button
				size="sm"
				variant="outline"
				nativeButton={false}
				render={
					<Link href={`/dashboard/students/${s.student.id}${detailQuery}`} />
				}
				className="h-11 border-blue-200 px-3 text-xs font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-8"
			>
				Periksa
			</Button>
		</div>
	);
}

export function EvaluasiTable({
	rows,
	totalItems,
	currentPage,
	pageSize,
	onPageChange,
	detailQuery = "?tab=final-decision",
}: EvaluasiTableProps) {
	return (
		<div>
			{/* Desktop & tablet */}
			<div className="hidden overflow-x-auto sm:block">
				<Table>
					<TableHeader className="bg-slate-50">
						<TableRow className="border-slate-200">
							<TableHead className="min-w-[220px] py-3 text-xs font-semibold text-slate-600">
								Nama Mahasiswa & NIM
							</TableHead>
							<TableHead className="w-24 py-3 text-center text-xs font-semibold text-slate-600">
								Angkatan
							</TableHead>
							<TableHead className="w-44 py-3 text-xs font-semibold text-slate-600">
								Progres ACC
							</TableHead>
							<TableHead className="w-36 py-3 text-center text-xs font-semibold text-slate-600">
								Kondisi
							</TableHead>
							<TableHead className="w-28 py-3 text-center text-xs font-semibold text-slate-600">
								Keputusan
							</TableHead>
							<TableHead className="w-28 py-3 pr-6 text-right text-xs font-semibold text-slate-600">
								Aksi
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((s) => (
							<TableRow
								key={s.student.id}
								className="border-slate-100 align-top hover:bg-slate-50/70"
							>
								<TableCell>
									<StudentCell s={s} />
								</TableCell>
								<TableCell className="text-center text-xs font-medium text-slate-700">
									{s.student.cohort ?? "-"}
								</TableCell>
								<TableCell>
									<AccCell s={s} />
								</TableCell>
								<TableCell className="text-center">
									<PanelStatusBadge
										status={getStudentAccDetails(s).overallStatus}
										size="sm"
									/>
								</TableCell>
								<TableCell className="text-center">
									<DecisionText value={s.decision?.evaluatorDecision} />
								</TableCell>
								<TableCell className="pr-6">
									<Actions s={s} detailQuery={detailQuery} />
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			{/* Ponsel: daftar satu kolom */}
			<ul className="divide-y divide-slate-100 sm:hidden">
				{rows.map((s) => (
					<li key={s.student.id} className="space-y-3 p-4">
						<div className="flex items-start justify-between gap-3">
							<StudentCell s={s} withCohort />
							<DecisionText value={s.decision?.evaluatorDecision} />
						</div>
						<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
							<div className="flex-1">
								<AccCell s={s} />
							</div>
							<PanelStatusBadge
								status={getStudentAccDetails(s).overallStatus}
								size="sm"
							/>
						</div>
						<Actions s={s} detailQuery={detailQuery} />
					</li>
				))}
			</ul>

			{rows.length === 0 && (
				<div className="px-4 py-12 text-center">
					<p className="text-sm font-semibold text-slate-700">
						Tidak ada data mahasiswa ditemukan.
					</p>
					<p className="mt-0.5 text-xs text-slate-500">
						Coba ubah kata kunci pencarian atau filter yang digunakan.
					</p>
				</div>
			)}

			<TablePagination
				currentPage={currentPage}
				pageSize={pageSize}
				totalItems={totalItems}
				onPageChange={onPageChange}
				itemName="Mahasiswa"
			/>
		</div>
	);
}
