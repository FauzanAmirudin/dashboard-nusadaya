"use client";

import { Camera } from "lucide-react";
import type { ChangeEvent, RefObject } from "react";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";

const linkClass =
	"inline-flex min-h-11 items-center text-sm text-slate-600 underline-offset-2 hover:text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 rounded-sm [overflow-wrap:anywhere] sm:min-h-0";

/** Identitas ringkas: nama, satu baris meta, status, kontak. */
export function ProfileHeader({
	student,
	previewUrl,
	isEditMode,
	fileInputRef,
	onFileChange,
	waUrl,
}: {
	student: any;
	previewUrl: string | null;
	isEditMode: boolean;
	fileInputRef: RefObject<HTMLInputElement | null>;
	onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
	waUrl: string | null;
}) {
	const aktif = String(student.studentStatus || "").toLowerCase() === "aktif";
	return (
		<header className="flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:gap-6">
			<div className="relative shrink-0">
				<Avatar className="size-20 overflow-hidden rounded-2xl sm:size-24">
					<AvatarImage
						src={previewUrl || ""}
						alt={student.name}
						className="object-cover"
					/>
					<AvatarPersonFallback className="rounded-2xl" />
				</Avatar>
				{isEditMode && (
					<>
						<button
							type="button"
							onClick={() => fileInputRef.current?.click()}
							className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center rounded-2xl bg-black/50 p-2 text-center text-[10px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]"
							title="Ubah Foto Profil"
						>
							<Camera className="mb-1 size-5" />
							<span>Ganti Foto</span>
						</button>
						<input
							ref={fileInputRef}
							type="file"
							accept="image/*"
							className="hidden"
							onChange={onFileChange}
						/>
					</>
				)}
			</div>

			<div className="min-w-0 flex-1 space-y-2">
				<h2 className="text-2xl font-bold tracking-tight text-slate-900 [overflow-wrap:anywhere]">
					{student.name}
				</h2>
				<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
					<span className="font-mono">NIM {student.nim || "belum ada"}</span>
					<span aria-hidden>·</span>
					<span>Angkatan {student.cohort || "-"}</span>
					<span aria-hidden>·</span>
					<PeminatanBadge
						subProgram={student.subProgram}
						destinationCountry={student.destinationCountry}
						program={student.program}
						variant="inline"
						className="text-sm"
					/>
				</p>
				{student.studentStatus && (
					<p
						className={`inline-flex items-center gap-1.5 text-sm font-medium ${aktif ? "text-emerald-700" : "text-slate-600"}`}
					>
						<span
							aria-hidden
							className={`size-1.5 rounded-full ${aktif ? "bg-emerald-500" : "bg-slate-400"}`}
						/>
						{student.studentStatus}
					</p>
				)}
				<div className="flex flex-wrap items-center gap-x-5 gap-y-0">
					{student.phone && (
						<a
							href={waUrl || "#"}
							target="_blank"
							rel="noreferrer"
							className={`${linkClass} font-mono`}
							title="Chat WhatsApp"
						>
							{student.phone}
						</a>
					)}
					{student.email && (
						<a href={`mailto:${student.email}`} className={linkClass}>
							{student.email}
						</a>
					)}
				</div>
			</div>
		</header>
	);
}
