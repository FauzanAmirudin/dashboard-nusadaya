"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TablePagination } from "@/components/ui/TablePagination";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { MoreMenu, StudentCell } from "./shared";

interface FinalisasiTableProps {
	rows: any[];
	totalItems: number;
	currentPage: number;
	pageSize: number;
	onPageChange: (page: number) => void;
	onDeparture: (s: any) => void;
}

function formatDeparture(date?: string | null) {
	if (!date) return null;
	return new Date(date).toLocaleDateString("id-ID", {
		day: "2-digit",
		month: "short",
		year: "numeric",
	});
}

function Approval({ s }: { s: any }) {
	return s.decision?.isApprovedByDirector === true ? (
		<span className="text-xs font-semibold text-emerald-700">Disetujui</span>
	) : (
		<span className="text-xs font-semibold text-amber-700">Menunggu</span>
	);
}

function Actions({
	s,
	onDeparture,
}: {
	s: any;
	onDeparture: (s: any) => void;
}) {
	const router = useRouter();
	const hasDeparture = Boolean(s.decision?.departureDate);
	const go = (path: string) => router.push(path);
	return (
		<div className="flex items-center justify-end gap-1.5">
			{hasDeparture ? (
				<Button
					size="sm"
					onClick={() => go(`/dashboard/finalisasi/${s.student.id}/sk`)}
					className="h-11 bg-[#0517B0] px-3 text-xs font-semibold text-white hover:bg-blue-800 sm:h-8"
				>
					Cetak SK
				</Button>
			) : (
				<Button
					size="sm"
					variant="outline"
					onClick={() => onDeparture(s)}
					className="h-11 border-blue-200 px-3 text-xs font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-8"
				>
					Atur Jadwal
				</Button>
			)}
			<MoreMenu
				items={[
					...(hasDeparture
						? [{ label: "Atur Jadwal", onClick: () => onDeparture(s) }]
						: []),
					{
						label: "Periksa",
						onClick: () =>
							go(`/dashboard/students/${s.student.id}?tab=final-decision`),
					},
					{
						label: "Data PDF",
						onClick: () => go(`/dashboard/finalisasi/${s.student.id}/data`),
					},
				]}
			/>
		</div>
	);
}

function DirectorNote({ s }: { s: any }) {
	if (!s.decision?.notes) return null;
	return (
		<p className="mt-1 max-w-xs truncate text-[11px] italic text-slate-500">
			&ldquo;{s.decision.notes}&rdquo;
		</p>
	);
}

export function FinalisasiTable({
	rows,
	totalItems,
	currentPage,
	pageSize,
	onPageChange,
	onDeparture,
}: FinalisasiTableProps) {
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
							<TableHead className="w-36 py-3 text-center text-xs font-semibold text-slate-600">
								Tgl Keberangkatan
							</TableHead>
							<TableHead className="w-32 py-3 text-center text-xs font-semibold text-slate-600">
								Persetujuan
							</TableHead>
							<TableHead className="w-40 py-3 pr-6 text-right text-xs font-semibold text-slate-600">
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
									<DirectorNote s={s} />
								</TableCell>
								<TableCell className="text-center text-xs font-medium text-slate-700">
									{s.student.cohort ?? "-"}
								</TableCell>
								<TableCell className="text-center text-xs">
									{formatDeparture(s.decision?.departureDate) ?? (
										<span className="text-slate-400">Belum Diatur</span>
									)}
								</TableCell>
								<TableCell className="text-center">
									<Approval s={s} />
								</TableCell>
								<TableCell className="pr-6">
									<Actions s={s} onDeparture={onDeparture} />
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
							<Approval s={s} />
						</div>
						<DirectorNote s={s} />
						<p className="text-xs text-slate-600">
							Berangkat:{" "}
							{formatDeparture(s.decision?.departureDate) ?? (
								<span className="text-slate-400">Belum Diatur</span>
							)}
						</p>
						<Actions s={s} onDeparture={onDeparture} />
					</li>
				))}
			</ul>

			{rows.length === 0 && (
				<div className="px-4 py-12 text-center">
					<p className="text-sm font-semibold text-slate-700">
						Belum ada kandidat keberangkatan.
					</p>
					<p className="mt-0.5 text-xs text-slate-500">
						Tetapkan keputusan <strong>Layak Berangkat</strong> pada tab
						Evaluasi untuk memasukkan mahasiswa ke dalam daftar ini.
					</p>
				</div>
			)}

			<TablePagination
				currentPage={currentPage}
				pageSize={pageSize}
				totalItems={totalItems}
				onPageChange={onPageChange}
				itemName="Kandidat"
			/>
		</div>
	);
}
