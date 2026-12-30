"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AvatarPersonFallback } from "@/components/ui/AvatarPersonFallback";
import { Avatar } from "@/components/ui/avatar";
import { PeminatanBadge } from "@/components/ui/PeminatanBadge";

export function getStudentStatusBadgeConfig(val: string | null | undefined) {
	if (!val) {
		return {
			label: "Aktif",
			color: "bg-emerald-50 text-emerald-700 border-emerald-200",
			dot: "bg-emerald-500",
		};
	}
	const normalized = val.toLowerCase().trim();
	if (normalized === "aktif") {
		return {
			label: "Aktif",
			color: "bg-emerald-50 text-emerald-700 border-emerald-200",
			dot: "bg-emerald-500",
		};
	}
	if (normalized === "cuti") {
		return {
			label: "Cuti",
			color: "bg-amber-50 text-amber-700 border-amber-200",
			dot: "bg-amber-500",
		};
	}
	if (
		normalized === "dropout" ||
		normalized === "drop_out" ||
		normalized === "drop out"
	) {
		return {
			label: "Drop Out",
			color: "bg-rose-50 text-rose-700 border-rose-200",
			dot: "bg-rose-500",
		};
	}
	if (
		normalized === "mengundurkan_diri" ||
		normalized === "mengundurkan diri"
	) {
		return {
			label: "Mengundurkan Diri",
			color: "bg-orange-50 text-orange-700 border-orange-200",
			dot: "bg-orange-500",
		};
	}
	if (normalized === "menunggu_pembayaran") {
		return {
			label: "Menunggu Pembayaran",
			color: "bg-slate-50 text-slate-700 border-slate-200",
			dot: "bg-slate-500",
		};
	}
	if (normalized === "lulus") {
		return {
			label: "Lulus",
			color: "bg-blue-50 text-blue-700 border-blue-200",
			dot: "bg-blue-500",
		};
	}

	const label = val
		.replace(/_/g, " ")
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(" ");

	return {
		label,
		color: "bg-slate-100 text-slate-700 border-slate-200",
		dot: "bg-slate-500",
	};
}

const formatAddress = (s: any) => {
	const parts = [];
	if (s.addressStreet) parts.push(s.addressStreet);
	if (s.addressRt || s.addressRw) {
		parts.push(`RT ${s.addressRt || "-"}/RW ${s.addressRw || "-"}`);
	}
	if (s.addressNo) parts.push(`No. ${s.addressNo}`);
	if (s.addressVillage) parts.push(s.addressVillage);
	if (s.addressDistrict) parts.push(s.addressDistrict);
	if (s.addressCity) parts.push(s.addressCity);
	if (s.addressProvince) parts.push(s.addressProvince);
	return parts.length > 0 ? parts.join(", ") : "-";
};

function Field({
	label,
	children,
	wide,
}: {
	label: string;
	children: ReactNode;
	wide?: boolean;
}) {
	return (
		<div className={wide ? "sm:col-span-2 md:col-span-4" : undefined}>
			<span className="block text-xs text-slate-500">{label}</span>
			<span className="mt-0.5 block text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
				{children}
			</span>
		</div>
	);
}

/** Header ringkas: identitas inti; info sekunder di "biodata lengkap". */
export function StudentHeader({
	student: s,
	primaryParent,
	progress,
}: {
	student: any;
	primaryParent?: any;
	/** Kotak progres divisi; dikosongkan bila ringkasannya sudah ada di panel. */
	progress?: ReactNode;
}) {
	const [showBiodata, setShowBiodata] = useState(false);
	const status = s.studentStatus
		? getStudentStatusBadgeConfig(s.studentStatus)
		: null;
	const statusText =
		status?.color.split(" ").find((c) => c.startsWith("text-")) ||
		"text-slate-700";

	return (
		<section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
			<div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
				<div className="flex min-w-0 items-start gap-3 sm:gap-4">
					<Avatar className="size-12 shrink-0 rounded-full">
						{s.profilePhotoUrl ? (
							<img
								src={
									s.profilePhotoUrl.startsWith("http")
										? s.profilePhotoUrl
										: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${s.profilePhotoUrl}`
								}
								alt={s.name}
								className="size-full rounded-full object-cover"
							/>
						) : (
							<AvatarPersonFallback />
						)}
					</Avatar>

					<div className="min-w-0 space-y-1">
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
							<h1 className="text-xl font-bold text-slate-900 [overflow-wrap:anywhere] sm:text-2xl">
								{s.name}
							</h1>
							{status && (
								<span
									className={`inline-flex items-center gap-1.5 text-sm font-medium ${statusText}`}
								>
									<span
										aria-hidden
										className={`size-1.5 rounded-full ${status.dot}`}
									/>
									{status.label}
								</span>
							)}
						</div>
						<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
							<span className="font-mono">{s.nim || "Belum ada NIM"}</span>
							<span aria-hidden>·</span>
							<span>Angkatan {s.cohort || "-"}</span>
							<span aria-hidden>·</span>
							<PeminatanBadge
								subProgram={s.subProgram}
								destinationCountry={s.destinationCountry}
								program={s.program}
								variant="inline"
								className="text-sm"
							/>
						</p>
					</div>
				</div>

				{progress && (
					<div className="w-full shrink-0 lg:w-auto">{progress}</div>
				)}
			</div>

			<div className="mt-3 border-t border-slate-100 pt-1">
				<button
					type="button"
					onClick={() => setShowBiodata(!showBiodata)}
					aria-expanded={showBiodata}
					className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-semibold text-[#0517B0] hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
				>
					{showBiodata ? "Sembunyikan biodata" : "Lihat biodata lengkap"}
					{showBiodata ? (
						<ChevronUp className="size-4" />
					) : (
						<ChevronDown className="size-4" />
					)}
				</button>

				{showBiodata && (
					<div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2 md:grid-cols-4">
						<Field label="WhatsApp">
							{s.phone ? (
								<a
									href={`https://wa.me/${s.phone.replace(/[^0-9]/g, "")}`}
									target="_blank"
									rel="noreferrer"
									className="font-mono text-emerald-700 hover:underline"
								>
									{s.phone}
								</a>
							) : (
								"-"
							)}
						</Field>
						<Field label="NIK / NISN">
							{s.nik || "-"} / {s.nisn || "-"}
						</Field>
						<Field label="Tempat, Tanggal Lahir">
							{s.birthPlace || "-"},{" "}
							{s.birthDate
								? new Date(s.birthDate).toLocaleDateString("id-ID")
								: "-"}
						</Field>
						<Field label="Jenis Kelamin">{s.gender || "-"}</Field>
						<Field label="Asal Sekolah">{s.schoolOrigin || "-"}</Field>
						<Field label="Negara Tujuan">{s.destinationCountry || "-"}</Field>
						<Field label="Periode Pendaftaran">{s.period || "-"}</Field>
						<Field label="Alamat Lengkap" wide>
							{formatAddress(s)}
						</Field>
						<Field label="Nama Orang Tua / Wali">
							{primaryParent?.name || "-"}
						</Field>
						<Field label="Pekerjaan / Penghasilan">
							{primaryParent?.job || "-"} / {primaryParent?.income || "-"}
						</Field>
						<Field label="No. HP Orang Tua">
							{primaryParent?.phone || "-"}
						</Field>
						<Field label="Dosen Pembimbing Akademik (PA)" wide>
							{s.pa?.fullName || "Belum Ditentukan"}
						</Field>
					</div>
				)}
			</div>
		</section>
	);
}
