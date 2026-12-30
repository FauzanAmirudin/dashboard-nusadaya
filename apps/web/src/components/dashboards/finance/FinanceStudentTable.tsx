"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PanelStatusBadge } from "@/components/ui/PanelStatusBadge";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { TablePagination } from "@/components/ui/TablePagination";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { getAcademicYearFromCohort } from "@/lib/cohort-generator";
import {
	calculateTotalPaidStudent,
	formatRupiah,
	formatWhatsAppUrl,
	getFinanceChecklist,
} from "./financeDashboardUtils";

interface FinanceStudentTableProps {
	rows: any[];
	totalItems: number;
	currentPage: number;
	pageSize: number;
	onPageChange: (page: number) => void;
}

function academicYearOf(s: any) {
	const st = s.student;
	if (st.academicYear) return st.academicYear;
	if (st.cohort && !Number.isNaN(Number(st.cohort))) {
		return getAcademicYearFromCohort(Number(st.cohort));
	}
	return st.period || "";
}

/** Rincian checklist 6 item: <details> bawaan browser, bisa diketuk di layar sentuh. */
function ProgressCell({ checklist }: { checklist: any }) {
	const { items, completed, total, isDone } = checklist;
	const pct = Math.round((completed / total) * 100);
	return (
		<details className="group w-full min-w-28 text-left">
			<summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-[#0517B0] [&::-webkit-details-marker]:hidden">
				<span className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
					<span>
						{completed}/{total}
					</span>
					<span className={isDone ? "text-emerald-600" : "text-slate-500"}>
						{pct}%
					</span>
				</span>
				<span className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
					<span
						className={`block h-full rounded-full ${
							isDone
								? "bg-emerald-500"
								: completed >= 2
									? "bg-blue-500"
									: "bg-amber-500"
						}`}
						style={{ width: `${pct}%` }}
					/>
				</span>
			</summary>
			<ul className="mt-2 space-y-1 whitespace-normal text-[11px]">
				{items.map((it: any) => (
					<li key={it.name} className="flex justify-between gap-3">
						<span className="text-slate-600">{it.name}</span>
						<span
							className={
								it.done ? "font-semibold text-emerald-600" : "text-slate-400"
							}
						>
							{it.done ? "Lunas" : "Belum"}
						</span>
					</li>
				))}
			</ul>
		</details>
	);
}

function WhatsApp({ phone }: { phone?: string | null }) {
	if (!phone) return <span className="text-xs text-slate-400">-</span>;
	const url = formatWhatsAppUrl(phone);
	if (!url) return <span className="font-mono text-xs">{phone}</span>;
	return (
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer"
			className="font-mono text-xs text-emerald-700 hover:underline"
		>
			{phone}
		</a>
	);
}

export function FinanceStudentTable({
	rows,
	totalItems,
	currentPage,
	pageSize,
	onPageChange,
}: FinanceStudentTableProps) {
	const metode = (s: any) =>
		s.finance?.metodePembayaran === "dana_talangan"
			? "Dana Talangan"
			: "Dana Mandiri";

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
							<TableHead className="min-w-[140px] py-3 text-xs font-semibold text-slate-600">
								No. WhatsApp
							</TableHead>
							<TableHead className="w-36 py-3 text-right text-xs font-semibold text-slate-600">
								Total Pembayaran
							</TableHead>
							<TableHead className="w-36 py-3 text-xs font-semibold text-slate-600">
								Progress (6)
							</TableHead>
							<TableHead className="w-36 py-3 text-center text-xs font-semibold text-slate-600">
								Status Finance
							</TableHead>
							<TableHead className="w-24 py-3 pr-6 text-right text-xs font-semibold text-slate-600">
								Aksi
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((s) => {
							const checklist = getFinanceChecklist(
								s.finance,
								s.student?.destinationCountry,
							);
							const ay = academicYearOf(s);
							return (
								<TableRow
									key={s.student.id}
									className="border-slate-100 hover:bg-slate-50/70"
								>
									<TableCell>
										<Link
											href={`/dashboard/students/${s.student.id}/profile`}
											className="text-sm font-semibold text-slate-900 hover:text-[#0517B0] hover:underline"
										>
											{s.student.name}
										</Link>
										<div className="mt-0.5 text-xs text-slate-500">
											<span className="font-mono">
												{s.student.nim || "Belum ada NIM"}
											</span>
											{s.student.nickname && ` (${s.student.nickname})`}
										</div>
										<div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
											<PeminatanBadge
												variant="inline"
												size="xs"
												subProgram={s.student.subProgram}
												program={s.student.program}
												destinationCountry={s.student.destinationCountry}
											/>
											{ay && <span>· {ay}</span>}
										</div>
									</TableCell>
									<TableCell className="text-center text-xs font-medium text-slate-700">
										{s.student.cohort ?? "-"}
									</TableCell>
									<TableCell>
										<WhatsApp phone={s.student?.phone} />
									</TableCell>
									<TableCell className="text-right">
										<div className="font-mono text-xs font-semibold text-slate-900">
											{formatRupiah(calculateTotalPaidStudent(s))}
										</div>
										<div className="mt-0.5 text-[11px] text-slate-500">
											{metode(s)}
										</div>
									</TableCell>
									<TableCell>
										<ProgressCell checklist={checklist} />
									</TableCell>
									<TableCell className="text-center">
										<PanelStatusBadge
											status={s.finance?.status}
											isAcc={s.finance?.isAcc}
											completed={checklist.completed}
											total={checklist.total}
											size="sm"
										/>
									</TableCell>
									<TableCell className="pr-6 text-right">
										<Link
											href={`/dashboard/students/${s.student.id}?tab=finance`}
										>
											<Button
												size="sm"
												variant="outline"
												className="h-8 border-blue-200 text-xs font-semibold text-[#0517B0] hover:bg-blue-50"
											>
												Periksa
											</Button>
										</Link>
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</div>

			{/* Ponsel: daftar satu kolom */}
			<ul className="divide-y divide-slate-100 sm:hidden">
				{rows.map((s) => {
					const checklist = getFinanceChecklist(
						s.finance,
						s.student?.destinationCountry,
					);
					const ay = academicYearOf(s);
					return (
						<li key={s.student.id} className="space-y-3 p-4">
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<Link
										href={`/dashboard/students/${s.student.id}/profile`}
										className="block break-words text-sm font-semibold text-slate-900"
									>
										{s.student.name}
									</Link>
									<div className="mt-0.5 text-xs text-slate-500">
										<span className="font-mono">
											{s.student.nim || "Belum ada NIM"}
										</span>
										{s.student.cohort && ` · Angkatan ${s.student.cohort}`}
									</div>
									<div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
										<PeminatanBadge
											variant="inline"
											size="xs"
											subProgram={s.student.subProgram}
											program={s.student.program}
											destinationCountry={s.student.destinationCountry}
										/>
										{ay && <span>· {ay}</span>}
									</div>
								</div>
								<PanelStatusBadge
									status={s.finance?.status}
									isAcc={s.finance?.isAcc}
									completed={checklist.completed}
									total={checklist.total}
									size="sm"
								/>
							</div>
							<div className="flex items-end justify-between gap-3">
								<div>
									<div className="font-mono text-sm font-semibold text-slate-900">
										{formatRupiah(calculateTotalPaidStudent(s))}
									</div>
									<div className="text-[11px] text-slate-500">{metode(s)}</div>
								</div>
								<WhatsApp phone={s.student?.phone} />
							</div>
							<ProgressCell checklist={checklist} />
							<Link
								href={`/dashboard/students/${s.student.id}?tab=finance`}
								className="block"
							>
								<Button
									variant="outline"
									className="h-11 w-full border-blue-200 text-sm font-semibold text-[#0517B0] hover:bg-blue-50"
								>
									Periksa
								</Button>
							</Link>
						</li>
					);
				})}
			</ul>

			{totalItems === 0 && (
				<p className="py-12 text-center text-sm font-medium text-slate-500">
					Tidak ada data keuangan mahasiswa ditemukan.
				</p>
			)}

			<TablePagination
				currentPage={currentPage}
				totalItems={totalItems}
				pageSize={pageSize}
				onPageChange={onPageChange}
				itemName="Mahasiswa Keuangan"
			/>
		</div>
	);
}
