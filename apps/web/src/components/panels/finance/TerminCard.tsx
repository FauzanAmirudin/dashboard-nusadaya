"use client";

import { ChevronDown, MoreHorizontal } from "lucide-react";
import type React from "react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRupiah } from "@/utils/format";
import { useCollapse } from "./CollapseToggle";

export const formatTanggal = (tanggal: string | Date) =>
	new Date(tanggal).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

interface TerminCardProps {
	/** Dipakai untuk id isi card: `<id>-isi`. */
	id: string;
	nomor?: string;
	judul: string;
	ket?: string;
	nominal: number;
	lunas: boolean;
	/** Pengganti teks "Lunas" / "Belum lunas". */
	status?: string;
	/** Tahan tetap terbuka, mis. saat mode edit. */
	forceOpen: boolean;
	centang?: {
		id: string;
		disabled: boolean;
		onChange: (checked: boolean) => void;
	};
	children: React.ReactNode;
}

/** Satu termin = satu card. Tertutup bila sudah lunas. */
export function TerminCard({
	id,
	nomor,
	judul,
	ket,
	nominal,
	lunas,
	status,
	forceOpen,
	centang,
	children,
}: TerminCardProps) {
	const { open, toggle } = useCollapse(!lunas, forceOpen);
	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<div className="flex items-center p-3 sm:p-4">
				{centang ? (
					<Checkbox
						id={centang.id}
						aria-label={`Tandai lunas: ${nomor ? `${nomor} ` : ""}${judul}`}
						checked={lunas}
						disabled={centang.disabled}
						onCheckedChange={(checked) => centang.onChange(Boolean(checked))}
						className="ml-1 mr-3 cursor-pointer after:-inset-3.5"
					/>
				) : (
					// Judul tetap sejajar dengan card yang punya centang
					<span aria-hidden className="ml-1 mr-3 size-4 shrink-0" />
				)}
				<h4 className="min-w-0 flex-1">
					<button
						type="button"
						onClick={toggle}
						aria-expanded={open}
						aria-controls={`${id}-isi`}
						className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
					>
						<span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
							<span className="min-w-0">
								{nomor && (
									<span className="block text-xs text-slate-500">{nomor}</span>
								)}
								<span className="block text-sm font-semibold text-slate-900 sm:text-base">
									{judul}
								</span>
								{ket && (
									<span className="block text-xs text-slate-500">{ket}</span>
								)}
							</span>
							<span className="flex flex-wrap items-baseline justify-between gap-x-3 sm:block sm:shrink-0 sm:text-right">
								<span className="block whitespace-nowrap text-sm font-semibold text-slate-900 sm:text-base">
									{formatRupiah(nominal)}
								</span>
								<span
									className={`block whitespace-nowrap text-xs font-medium ${lunas ? "text-emerald-700" : "text-amber-700"}`}
								>
									{status ?? (lunas ? "Lunas" : "Belum lunas")}
								</span>
							</span>
						</span>
						<ChevronDown
							aria-hidden
							className={`size-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
						/>
					</button>
				</h4>
			</div>
			<div
				id={`${id}-isi`}
				hidden={!open}
				className="space-y-5 border-t border-slate-100 p-4 sm:p-5"
			>
				{children}
			</div>
		</section>
	);
}

/** Tanggal bayar: isian saat mode edit, teks saat hanya dilihat. */
export function TanggalBayar({
	label,
	nilai,
	isEditing,
	onChange,
}: {
	label: string;
	nilai?: string | null;
	isEditing: boolean;
	onChange: (tanggal: string) => void;
}) {
	const id = useId();
	if (!isEditing) {
		return nilai ? (
			<p className="text-sm text-slate-600">
				Dibayar{" "}
				<span className="font-medium text-slate-900">
					{formatTanggal(nilai)}
				</span>
			</p>
		) : null;
	}
	return (
		<div>
			<label htmlFor={id} className="mb-1 block text-sm text-slate-600">
				{label}
			</label>
			<input
				id={id}
				type="date"
				value={nilai ? String(nilai).split("T")[0] : ""}
				onChange={(e) => onChange(e.target.value)}
				className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:h-10 sm:w-64 sm:text-sm"
			/>
		</div>
	);
}

/** "Dibayar … · Sisa …" beserta satu garis kemajuan. */
export function RingkasanBayar({
	dibayar,
	total,
	ket,
}: {
	dibayar: number;
	total: number;
	ket?: string;
}) {
	const persen =
		total > 0 ? Math.min(100, Math.round((dibayar / total) * 100)) : 0;
	return (
		<div className="space-y-2">
			<p className="text-sm text-slate-600">
				Dibayar{" "}
				<span className="whitespace-nowrap font-semibold text-slate-900">
					{formatRupiah(dibayar)}
				</span>{" "}
				· Sisa{" "}
				<span className="whitespace-nowrap font-semibold text-slate-900">
					{formatRupiah(Math.max(0, total - dibayar))}
				</span>
			</p>
			<div
				role="progressbar"
				aria-label="Kemajuan pembayaran"
				aria-valuenow={persen}
				aria-valuemin={0}
				aria-valuemax={100}
				className="h-1.5 overflow-hidden rounded-full bg-slate-100"
			>
				<div
					className="h-full rounded-full bg-[#0517B0]"
					style={{ width: `${persen}%` }}
				/>
			</div>
			{ket && <p className="text-xs text-slate-500">{ket}</p>}
		</div>
	);
}

/** Satu baris pembayaran atau jadwal cicilan. */
export function BarisPembayaran({
	judul,
	nominal,
	ket,
	catatan,
	onLihatBukti,
	aksi,
	menu,
}: {
	judul: string;
	nominal: number;
	ket?: string;
	catatan?: string | null;
	onLihatBukti?: () => void;
	aksi?: React.ReactNode;
	menu?: { label: string; onClick: () => void; bahaya?: boolean }[];
}) {
	return (
		<li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
			<div className="min-w-0">
				<p className="text-sm text-slate-900">
					<span className="font-medium">{judul}</span>{" "}
					<span className="whitespace-nowrap font-semibold">
						{formatRupiah(nominal)}
					</span>
				</p>
				{ket && <p className="text-xs text-slate-500">{ket}</p>}
				{catatan && (
					<p className="break-words text-xs text-slate-500">
						Catatan: {catatan}
					</p>
				)}
			</div>
			<div className="ml-auto flex shrink-0 items-center gap-1">
				{onLihatBukti && (
					<Button
						type="button"
						variant="ghost"
						onClick={onLihatBukti}
						className="h-11 px-3 text-sm font-medium text-[#0517B0] sm:h-9"
					>
						Lihat bukti
					</Button>
				)}
				{aksi}
				{menu && (
					<DropdownMenu>
						<DropdownMenuTrigger
							aria-label={`Pilihan lain: ${judul}`}
							className="flex size-11 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:size-9"
						>
							<MoreHorizontal aria-hidden className="size-4" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-44">
							{menu.map((m) => (
								<DropdownMenuItem
									key={m.label}
									onClick={m.onClick}
									className={`min-h-11 cursor-pointer sm:min-h-9 ${m.bahaya ? "text-rose-700" : ""}`}
								>
									{m.label}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>
		</li>
	);
}

/** Tombol tambah di bawah daftar pembayaran. */
export function TombolTambah({
	onClick,
	children,
}: {
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<Button
			type="button"
			variant="outline"
			onClick={onClick}
			className="h-11 w-full border-slate-300 text-sm font-medium text-slate-800 sm:h-10 sm:w-auto"
		>
			{children}
		</Button>
	);
}
