"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";
import { ATTENDANCE_STATUS_LABEL } from "@/utils/attendance-status";

/** Bagian tampilan bersama untuk sub-tab Kehadiran (Mata kuliah, Piket, ODS, Pra-magang). */

const STATUS: Record<string, { label: string; tone: string }> = {
	hadir: { label: "Hadir", tone: "text-slate-700" },
	susulan: { label: "Susulan", tone: "text-slate-700" },
	terlambat: {
		label: ATTENDANCE_STATUS_LABEL.terlambat,
		tone: "text-slate-700",
	},
	izin: { label: ATTENDANCE_STATUS_LABEL.izin, tone: "text-slate-600" },
	sakit: { label: ATTENDANCE_STATUS_LABEL.sakit, tone: "text-slate-600" },
	alpha: { label: ATTENDANCE_STATUS_LABEL.alpha, tone: "text-rose-700" },
	alpa: { label: ATTENDANCE_STATUS_LABEL.alpha, tone: "text-rose-700" },
};

/** Satu-satunya penanda status: teks berwarna tenang, tanpa kotak. */
export function StatusText({ status }: { status?: string | null }) {
	const s = STATUS[(status || "").toLowerCase()];
	return (
		<span className={cn("font-medium", s?.tone ?? "text-slate-400")}>
			{s?.label ?? "Belum diisi"}
		</span>
	);
}

export function Section({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description?: ReactNode;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="border-t border-slate-100 first:border-t-0">
			<header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
				<div className="min-w-0">
					<h3 className="text-base font-semibold text-slate-900">{title}</h3>
					{description && (
						<p className="mt-0.5 text-sm text-slate-500">{description}</p>
					)}
				</div>
				{action}
			</header>
			{children}
		</section>
	);
}

/** Daftar baris dengan garis pemisah tipis. */
export const listClass =
	"divide-y divide-slate-100 border-t border-slate-100 [&>li:nth-child(even)]:bg-(--row-stripe)";
export const rowClass = "px-4 py-4 sm:px-6";

/** Tombol teks (mis. "Lihat foto"): tetap 44px di layar sentuh. */
export const textButtonClass =
	"inline-flex min-h-11 items-center rounded-md text-sm font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 outline-none hover:decoration-slate-900 focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-0";

export function EmptyText({ children }: { children: ReactNode }) {
	return (
		<p className="border-t border-slate-100 px-4 py-8 text-center text-sm text-slate-500 sm:px-6">
			{children}
		</p>
	);
}

export function LoadingText({ children }: { children: ReactNode }) {
	return (
		<div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
			<Loader2 className="size-4 animate-spin" />
			{children}
		</div>
	);
}

export function formatDate(
	value: string | Date | null | undefined,
	withWeekday = false,
) {
	if (!value) return null;
	return new Date(value).toLocaleDateString("id-ID", {
		...(withWeekday ? { weekday: "long" } : {}),
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

/** Ringkasan di atas sub-tab: angka utama besar di kiri, keterangan di kanan. */
export function Summary({
	main,
	aside,
}: {
	main: ReactNode;
	aside?: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1 p-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 sm:p-6">
			<p className="text-lg font-semibold tabular-nums text-slate-900 sm:text-xl">
				{main}
			</p>
			{aside && (
				<div className="min-w-0 space-y-0.5 text-sm text-slate-500 sm:text-right">
					{aside}
				</div>
			)}
		</div>
	);
}

/** Daftar yang hanya menampilkan `limit` baris pertama; sisanya lewat "Lihat semua". */
export function LimitedList<T>({
	items,
	render,
	limit = 5,
}: {
	items: T[];
	render: (item: T) => ReactNode;
	limit?: number;
}) {
	const [showAll, setShowAll] = useState(false);
	const shown = showAll ? items : items.slice(0, limit);
	return (
		<>
			<ul className={listClass}>{shown.map(render)}</ul>
			{items.length > limit && (
				<div className="border-t border-slate-100 px-4 py-2 sm:px-6">
					<button
						type="button"
						onClick={() => setShowAll((v) => !v)}
						className={textButtonClass}
					>
						{showAll
							? "Tampilkan lebih sedikit"
							: `Lihat semua (${items.length})`}
					</button>
				</div>
			)}
		</>
	);
}

/** Bagian lipat untuk info pelengkap; panah di kiri judul (sama seperti kelompok semester). */
export function Disclosure({
	title,
	count,
	defaultOpen = false,
	children,
}: {
	title: string;
	count?: number;
	defaultOpen?: boolean;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<section className="border-t border-slate-100">
			<button
				type="button"
				onClick={() => setOpen((v) => !v)}
				aria-expanded={open}
				className="group flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30 sm:px-6"
			>
				<ChevronRight
					aria-hidden
					className={cn(
						"size-4 shrink-0 text-slate-500 transition-transform group-hover:text-slate-900",
						open && "rotate-90",
					)}
				/>
				<span className="text-sm font-semibold text-slate-900">{title}</span>
				{count != null && (
					<span className="text-sm tabular-nums text-slate-500">{count}</span>
				)}
			</button>
			{open && children}
		</section>
	);
}

/** Tanggal CRM bisa "2026-11-20 00:00:00"; ambil bagian tanggalnya saja. */
export const formatCrmDate = (value: string | null | undefined) =>
	value ? formatDate(value.slice(0, 10)) : null;
