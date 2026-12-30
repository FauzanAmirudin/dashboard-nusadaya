"use client";

import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";

interface RumahJuangFieldProps {
	/** "Ya" | "Tidak" | "" (belum dipilih) */
	value: string;
	onChange: (next: string) => void;
}

/** Pilihan ikut Rumah Juang di form PMB, lengkap dengan modal penjelasan. */
export function RumahJuangField({ value, onChange }: RumahJuangFieldProps) {
	return (
		<div className="space-y-2 min-w-0">
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
				<Label>Ikut Rumah Juang?</Label>
				<Dialog>
					<DialogTrigger
						render={
							<button
								type="button"
								className="inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs font-medium text-[#0517B0] hover:underline focus-visible:outline-2 focus-visible:outline-[#0517B0]"
							/>
						}
					>
						<Info className="size-4" aria-hidden="true" />
						Informasi lebih lanjut
					</DialogTrigger>
					<DialogContent className="max-h-[85dvh] overflow-y-auto">
						<DialogHeader>
							<DialogTitle>Apa itu Rumah Juang?</DialogTitle>
							<DialogDescription>
								Penjelasan singkat sebelum Anda memilih.
							</DialogDescription>
						</DialogHeader>
						<ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
							<li>
								Rumah Juang adalah fasilitas tempat tinggal yang bisa dipilih
								mahasiswa selama mengikuti program.
							</li>
							<li>
								Pilihan ikut atau tidak ditentukan oleh mahasiswa di form
								pendaftaran ini.
							</li>
							<li>
								Pembayaran dilakukan per 3 bulan. Setelah 3 bulan, mahasiswa
								boleh lanjut atau berhenti.
							</li>
							<li>
								Penempatan ditentukan oleh tim CRM. Nama dan lokasi Rumah Juang
								tidak diinformasikan saat pendataan.
							</li>
						</ul>
						<div className="flex justify-end">
							<DialogClose
								render={
									<Button
										type="button"
										variant="outline"
										className="h-11 w-full sm:w-auto"
									/>
								}
							>
								Tutup
							</DialogClose>
						</div>
					</DialogContent>
				</Dialog>
			</div>
			<Select value={value} onValueChange={(v) => onChange(v || "")}>
				<SelectTrigger className="w-full bg-white">
					<SelectValue placeholder="Pilih Ya atau Tidak" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="Ya">Ya, ikut Rumah Juang</SelectItem>
					<SelectItem value="Tidak">Tidak ikut</SelectItem>
				</SelectContent>
			</Select>
		</div>
	);
}
