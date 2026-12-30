"use client";

import { Loader2 } from "lucide-react";
import type React from "react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { filterNumeric, preventNonNumericKey } from "@/utils/form-validators";
import { formatRupiah } from "@/utils/format";
import { FilePreviewDialog } from "./FilePreviewDialog";

export const linkClass =
	"min-h-11 rounded text-left text-sm font-medium text-[#0517B0] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 disabled:opacity-50 sm:min-h-0 sm:text-xs";
export const inputClass =
	"h-11 rounded-lg border-slate-300 bg-white text-base sm:h-10 sm:text-sm";

interface DialogIsianProps {
	open: boolean;
	onClose: () => void;
	judul: string;
	ket: React.ReactNode;
	/** Keterangan hanya untuk pembaca layar. */
	ketTersembunyi?: boolean;
	saving: boolean;
	/** Alasan belum bisa disimpan. Selama terisi, tombol simpan terkunci. */
	masalah?: string | null;
	status?: string;
	/** Tombol tambahan di sisi kiri bawah. */
	aksiLain?: React.ReactNode;
	labelSimpan: string;
	onSave: () => void;
	children: React.ReactNode;
}

/** Kerangka dialog isian panel Finance: judul, isian, status, dan tombol. */
export function DialogIsian({
	open,
	onClose,
	judul,
	ket,
	ketTersembunyi,
	saving,
	masalah,
	status,
	aksiLain,
	labelSimpan,
	onSave,
	children,
}: DialogIsianProps) {
	return (
		<Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
			<DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
				<DialogHeader className="shrink-0 gap-1 px-4 pb-4 pt-5 pr-12 sm:px-6 sm:pr-12">
					<DialogTitle className="text-lg font-bold tracking-tight text-slate-900">
						{judul}
					</DialogTitle>
					<DialogDescription
						className={ketTersembunyi ? "sr-only" : "text-sm text-slate-500"}
					>
						{ket}
					</DialogDescription>
				</DialogHeader>

				<div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
					{children}
				</div>

				<DialogFooter className="m-0 shrink-0 flex-col gap-3 rounded-none border-t border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<div className="min-w-0 empty:hidden sm:empty:block">
						{(masalah || status) && (
							<p
								role="status"
								className={`text-sm font-medium ${masalah ? "text-rose-700" : "text-emerald-700"}`}
							>
								{masalah || status}
							</p>
						)}
						{aksiLain}
					</div>
					<div className="flex shrink-0 gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={saving}
							className="h-11 px-4 text-sm sm:h-10"
						>
							Batal
						</Button>
						<Button
							type="button"
							onClick={onSave}
							disabled={saving || Boolean(masalah)}
							className="h-11 flex-1 bg-[#0517B0] px-5 text-sm font-semibold text-white hover:bg-blue-800 sm:h-10 sm:flex-none"
						>
							{saving && <Loader2 className="h-4 w-4 animate-spin" />}
							{labelSimpan}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Satu isian: label di kiri, kotak isian di kanan (di HP: atas-bawah). */
export function Baris({
	id,
	label,
	ket,
	penuh,
	children,
}: {
	id: string;
	label: string;
	ket?: string;
	/** Isian selebar dialog, di bawah labelnya. */
	penuh?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div
			className={`grid gap-x-6 gap-y-2 py-4 ${penuh ? "" : "sm:grid-cols-[1fr_13rem]"}`}
		>
			<div className="min-w-0">
				<label
					htmlFor={id}
					className="block text-sm font-semibold text-slate-900"
				>
					{label}
				</label>
				{ket && <p className="mt-0.5 text-xs text-slate-500">{ket}</p>}
			</div>
			<div className="min-w-0">{children}</div>
		</div>
	);
}

export function IsianNominal({
	id,
	value,
	onChange,
	digit = 9,
	children,
}: {
	id: string;
	value: string;
	onChange: (value: string) => void;
	digit?: number;
	children?: React.ReactNode;
}) {
	return (
		<>
			<div className="relative">
				<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
					Rp
				</span>
				<Input
					id={id}
					type="text"
					inputMode="numeric"
					maxLength={digit}
					onKeyDown={preventNonNumericKey}
					onFocus={(e) => e.target.value === "0" && e.target.select()}
					value={value}
					onChange={(e) => onChange(filterNumeric(e.target.value, digit))}
					placeholder="0"
					className={`${inputClass} pl-10 font-semibold`}
				/>
			</div>
			<div className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-500">
				<span>{formatRupiah(Number(value) || 0)}</span>
				{children}
			</div>
		</>
	);
}

/** Bukti pembayaran PDF: pilih, lihat, ganti, atau batalkan pilihan. */
export function IsianBukti({
	id,
	file,
	adaBukti,
	onFile,
	onLihatBukti,
}: {
	id: string;
	file: File | null;
	/** Sudah ada bukti yang tersimpan sebelumnya. */
	adaBukti: boolean;
	onFile: (file: File | null) => void;
	onLihatBukti: () => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [pratinjau, setPratinjau] = useState(false);
	const pilih = () => inputRef.current?.click();

	return (
		<Baris id={id} label="Bukti pembayaran" ket="PDF, maksimal 10 MB">
			<input
				ref={inputRef}
				type="file"
				accept=".pdf,application/pdf"
				className="hidden"
				onChange={(e) => {
					const f = e.target.files?.[0];
					// Dikosongkan supaya berkas yang sama bisa dipilih lagi
					e.target.value = "";
					if (!f) return;
					if (
						f.type !== "application/pdf" &&
						!f.name.toLowerCase().endsWith(".pdf")
					) {
						toast.error("Bukti pembayaran harus berupa berkas PDF.");
						return;
					}
					onFile(f);
				}}
			/>
			{file || adaBukti ? (
				<>
					<p className="truncate text-sm text-slate-900" title={file?.name}>
						{file?.name ?? "Bukti sudah ada"}
					</p>
					<div className="flex gap-5 sm:mt-1">
						<button
							type="button"
							className={linkClass}
							onClick={() => (file ? setPratinjau(true) : onLihatBukti())}
						>
							Lihat
						</button>
						<button id={id} type="button" className={linkClass} onClick={pilih}>
							Ganti
						</button>
						{file && (
							<button
								type="button"
								className={linkClass}
								onClick={() => onFile(null)}
							>
								Batalkan
							</button>
						)}
					</div>
				</>
			) : (
				<Button
					id={id}
					type="button"
					variant="outline"
					onClick={pilih}
					className="h-11 w-full border-slate-300 text-sm font-medium text-slate-800 sm:h-10"
				>
					Pilih PDF
				</Button>
			)}
			<FilePreviewDialog
				open={pratinjau}
				onOpenChange={setPratinjau}
				file={file}
				title={file?.name}
			/>
		</Baris>
	);
}
