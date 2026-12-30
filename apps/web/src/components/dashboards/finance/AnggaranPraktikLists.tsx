"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { openDocumentReview } from "@/utils/document-review";
import { formatDate, formatRupiah } from "@/utils/format";
import type { BudgetRequest, MaterialReport } from "./anggaranPraktikTypes";

const TH = "px-4 py-3 text-xs font-semibold text-slate-500 whitespace-normal";

function EmptyState({
	title,
	hint,
	onReset,
}: {
	title: string;
	hint: string;
	onReset?: () => void;
}) {
	return (
		<div className="px-4 py-16 text-center">
			<h3 className="text-base font-semibold text-slate-800">{title}</h3>
			<p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{hint}</p>
			{onReset && (
				<Button
					variant="outline"
					onClick={onReset}
					className="mt-4 h-11 sm:h-9"
				>
					Reset Filter
				</Button>
			)}
		</div>
	);
}

function Loading({ text }: { text: string }) {
	return (
		<div className="flex flex-col items-center justify-center gap-3 py-16">
			<Loader2 className="h-6 w-6 animate-spin text-[#0517B0]" />
			<p className="text-sm text-slate-500">{text}</p>
		</div>
	);
}

function StatusText({ r }: { r: BudgetRequest }) {
	const pending = r.status === "menunggu" || !r.status;
	const approved = r.status === "disetujui";
	const tone = pending
		? "text-amber-700"
		: approved
			? "text-emerald-700"
			: "text-rose-700";
	const label = pending ? "Menunggu" : approved ? "Disetujui" : "Ditolak";
	return (
		<div>
			<span className={`text-sm font-semibold ${tone}`}>{label}</span>
			{approved && !r.buktiPencairanUrl && (
				<div className="text-xs text-amber-700">Bukti belum ada</div>
			)}
		</div>
	);
}

function courseMeta(r: BudgetRequest) {
	return [
		r.course?.cohort ? `Angkatan ${r.course.cohort}` : null,
		r.course?.code || null,
		`${(r.daftarKebutuhan || []).length} item bahan`,
	]
		.filter(Boolean)
		.join(" · ");
}

interface PengajuanListProps {
	loading: boolean;
	items: BudgetRequest[];
	totalFiltered: number;
	canManage: boolean;
	hasFilter: boolean;
	onReset: () => void;
	onOpen: (r: BudgetRequest) => void;
}

export function PengajuanList({
	loading,
	items,
	totalFiltered,
	canManage,
	hasFilter,
	onReset,
	onOpen,
}: PengajuanListProps) {
	if (loading) return <Loading text="Memuat data pengajuan anggaran..." />;
	if (totalFiltered === 0) {
		return (
			<EmptyState
				title="Tidak ada pengajuan"
				hint={
					hasFilter
						? "Tidak ada pengajuan yang cocok dengan filter."
						: "Belum ada pengajuan anggaran bahan praktik dari dosen."
				}
				onReset={hasFilter ? onReset : undefined}
			/>
		);
	}

	const action = (r: BudgetRequest) => {
		const review = (r.status === "menunggu" || !r.status) && canManage;
		return (
			<Button
				variant={review ? "default" : "outline"}
				onClick={() => onOpen(r)}
				className={`h-11 w-full sm:h-9 sm:w-auto ${
					review ? "bg-[#0517B0] text-white hover:bg-[#04128f]" : ""
				}`}
			>
				{review ? "Tinjau" : "Detail"}
			</Button>
		);
	};
	const dosen = (r: BudgetRequest) =>
		r.dosen?.fullName || r.dosen?.username || `Dosen ID ${r.dosenId}`;
	const course = (r: BudgetRequest) =>
		r.course?.name || `Mata Kuliah ID ${r.courseId}`;

	return (
		<>
			<div className="hidden lg:block">
				<Table className="table-fixed">
					<TableHeader>
						<TableRow className="hover:bg-transparent">
							<TableHead className={`${TH} w-[20%]`}>Dosen</TableHead>
							<TableHead className={`${TH} w-[30%]`}>Mata Kuliah</TableHead>
							<TableHead className={`${TH} w-[12%]`}>Diajukan</TableHead>
							<TableHead className={`${TH} w-[13%] text-right`}>
								Total
							</TableHead>
							<TableHead className={`${TH} w-[13%]`}>Status</TableHead>
							<TableHead className={`${TH} w-[12%]`}>
								<span className="sr-only">Aksi</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{items.map((r) => (
							<TableRow key={r.id}>
								<TableCell className="px-4 py-4 text-sm font-semibold text-slate-900 whitespace-normal break-words">
									{dosen(r)}
								</TableCell>
								<TableCell className="px-4 py-4 whitespace-normal">
									<div className="text-sm font-semibold text-slate-900 break-words">
										{course(r)}
									</div>
									<div className="mt-0.5 text-xs text-slate-500">
										{courseMeta(r)}
									</div>
								</TableCell>
								<TableCell className="px-4 py-4 text-sm text-slate-700">
									{formatDate(r.createdAt)}
								</TableCell>
								<TableCell className="px-4 py-4 text-right font-mono text-sm font-bold text-slate-900">
									{formatRupiah(r.totalNominal || 0)}
								</TableCell>
								<TableCell className="px-4 py-4 whitespace-normal">
									<StatusText r={r} />
								</TableCell>
								<TableCell className="px-4 py-4 text-right">
									{action(r)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			<ul className="divide-y divide-slate-100 lg:hidden">
				{items.map((r) => (
					<li key={r.id} className="space-y-3 p-4">
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="break-words text-base font-semibold text-slate-900">
									{course(r)}
								</div>
								<div className="mt-0.5 break-words text-sm text-slate-500">
									{dosen(r)}
								</div>
								<div className="text-sm text-slate-500">
									Diajukan {formatDate(r.createdAt)}
								</div>
								<div className="mt-0.5 text-xs text-slate-500">
									{courseMeta(r)}
								</div>
							</div>
							<StatusText r={r} />
						</div>
						<div className="font-mono text-lg font-bold text-slate-900">
							{formatRupiah(r.totalNominal || 0)}
						</div>
						{action(r)}
					</li>
				))}
			</ul>
		</>
	);
}

interface SisaBahanListProps {
	loading: boolean;
	items: MaterialReport[];
	totalFiltered: number;
	hasFilter: boolean;
	onReset: () => void;
	onOpen: (r: MaterialReport) => void;
}

export function SisaBahanList({
	loading,
	items,
	totalFiltered,
	hasFilter,
	onReset,
	onOpen,
}: SisaBahanListProps) {
	if (loading) return <Loading text="Memuat data laporan sisa bahan..." />;
	if (totalFiltered === 0) {
		return (
			<EmptyState
				title="Tidak ada laporan sisa bahan"
				hint={
					hasFilter
						? "Tidak ada laporan yang cocok dengan kata kunci."
						: "Belum ada laporan sisa bahan dari dosen."
				}
				onReset={hasFilter ? onReset : undefined}
			/>
		);
	}

	const dosen = (r: MaterialReport) =>
		r.dosen?.fullName || r.dosen?.username || `Dosen ID ${r.dosenId}`;
	const course = (r: MaterialReport) =>
		r.budgetRequest?.course?.name || `Pengajuan ID #${r.budgetRequestId}`;
	const berkas = (r: MaterialReport) =>
		r.fileUrl ? (
			<Button
				variant="ghost"
				onClick={() =>
					openDocumentReview(
						"laporan-sisa-bahan",
						r.fileUrl,
						r.fileName || `Lampiran_Laporan_${r.id}.pdf`,
						r.id,
					)
				}
				className="h-11 w-full text-[#0517B0] sm:h-9 sm:w-auto"
			>
				Lihat Berkas
			</Button>
		) : null;
	const detail = (r: MaterialReport) => (
		<Button
			variant="outline"
			onClick={() => onOpen(r)}
			className="h-11 w-full sm:h-9 sm:w-auto"
		>
			Detail
		</Button>
	);

	return (
		<>
			<div className="hidden lg:block">
				<Table className="table-fixed">
					<TableHeader>
						<TableRow className="hover:bg-transparent">
							<TableHead className={`${TH} w-[18%]`}>Dosen</TableHead>
							<TableHead className={`${TH} w-[24%]`}>Mata Kuliah</TableHead>
							<TableHead className={`${TH} w-[12%]`}>Dilaporkan</TableHead>
							<TableHead className={`${TH} w-[10%]`}>Sisa</TableHead>
							<TableHead className={`${TH} w-[16%]`}>Catatan</TableHead>
							<TableHead className={`${TH} w-[20%]`}>
								<span className="sr-only">Aksi</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{items.map((r) => (
							<TableRow key={r.id}>
								<TableCell className="px-4 py-4 text-sm font-semibold text-slate-900 whitespace-normal break-words">
									{dosen(r)}
								</TableCell>
								<TableCell className="px-4 py-4 text-sm text-slate-800 whitespace-normal break-words">
									{course(r)}
								</TableCell>
								<TableCell className="px-4 py-4 text-sm text-slate-700">
									{formatDate(r.createdAt)}
								</TableCell>
								<TableCell className="px-4 py-4 text-sm text-slate-700">
									{(r.daftarSisaBahan || []).length} item
								</TableCell>
								<TableCell className="px-4 py-4 text-sm text-slate-600 whitespace-normal">
									<span className="line-clamp-2">{r.catatanDosen || "-"}</span>
								</TableCell>
								<TableCell className="px-4 py-4 text-right">
									<div className="flex justify-end gap-1">
										{berkas(r)}
										{detail(r)}
									</div>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			<ul className="divide-y divide-slate-100 lg:hidden">
				{items.map((r) => (
					<li key={r.id} className="space-y-3 p-4">
						<div className="min-w-0">
							<div className="break-words text-base font-semibold text-slate-900">
								{course(r)}
							</div>
							<div className="mt-0.5 break-words text-sm text-slate-500">
								{dosen(r)}
							</div>
							<div className="text-sm text-slate-500">
								{formatDate(r.createdAt)} · {(r.daftarSisaBahan || []).length}{" "}
								item sisa
							</div>
						</div>
						{r.catatanDosen && (
							<p className="line-clamp-2 text-sm text-slate-600">
								{r.catatanDosen}
							</p>
						)}
						{detail(r)}
						{berkas(r)}
					</li>
				))}
			</ul>
		</>
	);
}
