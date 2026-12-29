"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";
import { getAcademicYear } from "./accChecklist";

/** Nama (tautan ke profil), NIM, lalu peminatan · tahun ajaran — sama dengan tabel Finance. */
export function StudentCell({
	s,
	withCohort = false,
}: {
	s: any;
	withCohort?: boolean;
}) {
	const ay = getAcademicYear(s.student);
	return (
		<div className="min-w-0">
			<Link
				href={`/dashboard/students/${s.student.id}/profile`}
				className="block break-words text-sm font-semibold text-slate-900 hover:text-[#0517B0] hover:underline"
			>
				{s.student.name}
			</Link>
			<div className="mt-0.5 text-xs text-slate-500">
				<span className="font-mono">{s.student.nim || "Belum ada NIM"}</span>
				{s.student.nickname && ` (${s.student.nickname})`}
				{withCohort && s.student.cohort && ` · Angkatan ${s.student.cohort}`}
			</div>
			<div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
				<PeminatanBadge
					variant="inline"
					size="xs"
					subProgram={s.student.subProgram}
					program={s.student.program}
					destinationCountry={s.student.destinationCountry}
				/>
				{ay && ay !== "-" && <span>· {ay}</span>}
			</div>
		</div>
	);
}

const DECISION: Record<string, { label: string; className: string }> = {
	layak_berangkat: { label: "Layak", className: "text-emerald-700" },
	ttd_kontrak: { label: "Kontrak", className: "text-blue-700" },
	lanjut_interview: { label: "Interview", className: "text-amber-700" },
	remedial: { label: "Belum Layak", className: "text-rose-700" },
};

export function DecisionText({ value }: { value?: string | null }) {
	const d = value ? DECISION[value] : undefined;
	if (!d) return <span className="text-xs text-slate-400">Menunggu</span>;
	return (
		<span className={`text-xs font-semibold ${d.className}`}>{d.label}</span>
	);
}

/** Menu "Lainnya" (⋯) untuk aksi yang jarang dipakai. */
export function MoreMenu({
	items,
}: {
	items: Array<{ label: string; onClick: () => void }>;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label="Aksi lainnya"
				className="inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:size-8"
			>
				<MoreHorizontal className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-48">
				{items.map((it) => (
					<DropdownMenuItem
						key={it.label}
						className="px-2.5 py-2 text-sm text-slate-700"
						onClick={it.onClick}
					>
						{it.label}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
