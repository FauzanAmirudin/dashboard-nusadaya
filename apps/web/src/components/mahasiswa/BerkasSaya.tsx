"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

export type BerkasItem = { key: string; label: string; hint?: string };

type Doc = {
	id: number;
	documentKey: string;
	fileName: string;
	fileUrl: string;
	uploadedAt: string;
	isVerified?: boolean | null;
	rejectNote?: string | null;
	rejectedAt?: string | null;
};

const isFoto = (key: string) => key.startsWith("pas_foto");

/** Aturan format sama dengan server: foto JPG/JPEG/PNG, dokumen PDF, maks. 5 MB. */
function validate(file: File, key: string) {
	const name = file.name.toLowerCase();
	const ok = isFoto(key)
		? /\.(jpe?g|png)$/.test(name) &&
			(!file.type || ["image/jpeg", "image/png"].includes(file.type))
		: file.type === "application/pdf" || name.endsWith(".pdf");
	if (!ok)
		return isFoto(key)
			? "Foto harus berformat JPG, JPEG, atau PNG."
			: "Dokumen harus berformat PDF.";
	if (file.size > 5 * 1024 * 1024) return "Ukuran file maksimal 5 MB.";
	return null;
}

function statusOf(doc: Doc | undefined) {
	if (!doc) return { text: "Belum diunggah", tone: "text-slate-500" };
	if (doc.rejectedAt)
		return {
			text: `Ditolak${doc.rejectNote ? `: ${doc.rejectNote}` : ""}`,
			tone: "text-st-bermasalah-fg",
		};
	if (doc.isVerified) return { text: "Disetujui", tone: "text-st-selesai-fg" };
	return { text: "Menunggu diperiksa", tone: "text-slate-600" };
}

/**
 * Unggah berkas oleh mahasiswa sendiri, satu baris per berkas. Petugas
 * memeriksa; penanda "selesai" baru terpasang setelah disetujui.
 */
export function BerkasSaya({
	studentId,
	panel,
	items,
	locked = false,
	onChanged,
}: {
	studentId: number | undefined;
	panel: "pmb" | "magang" | "akademik";
	items: BerkasItem[];
	locked?: boolean;
	onChanged?: () => void;
}) {
	const token = useAuthStore((s) => s.token);
	const [docs, setDocs] = useState<Doc[]>([]);
	const [busyKey, setBusyKey] = useState<string | null>(null);

	const load = useCallback(async () => {
		if (!studentId) return;
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/${panel}/documents?_t=${Date.now()}`,
				{ headers: { Authorization: `Bearer ${token}` } },
			);
			const json = await res.json();
			if (json?.success && json.data)
				// API mengirim larik, atau objek per kunci dokumen
				setDocs(
					Array.isArray(json.data)
						? json.data
						: (Object.values(json.data).flat() as Doc[]),
				);
		} catch {
			/* daftar tetap tampil kosong; unggah masih bisa dicoba */
		}
	}, [studentId, panel, token]);

	useEffect(() => {
		load();
	}, [load]);

	if (!studentId) return null;

	const latest = (key: string) =>
		docs
			.filter((d) => d.documentKey === key)
			.sort(
				(a, b) =>
					new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime(),
			)[0];

	const upload = async (key: string, file: File | undefined) => {
		if (!file || locked) return;
		const err = validate(file, key);
		if (err) {
			toast.error(err);
			return;
		}
		setBusyKey(key);
		try {
			const form = new FormData();
			form.append("file", file);
			form.append("documentKey", key);
			const res = await fetch(
				`${API_URL}/students/${studentId}/${panel}/documents`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${token}` },
					body: form,
				},
			);
			const json = await res.json().catch(() => ({}));
			if (json?.success) {
				toast.success("Berkas terkirim, menunggu diperiksa petugas.");
				await load();
				onChanged?.();
			} else {
				toast.error(json?.message || "Gagal mengunggah berkas.");
			}
		} catch {
			toast.error("Terjadi kesalahan jaringan.");
		} finally {
			setBusyKey(null);
		}
	};

	return (
		<section className="py-4" aria-labelledby={`berkas-saya-${panel}`}>
			<h2
				id={`berkas-saya-${panel}`}
				className="text-base font-semibold text-slate-900"
			>
				Berkas Saya
			</h2>
			<ul className="zebra mt-2">
				{items.map((item) => {
					const doc = latest(item.key);
					const st = statusOf(doc);
					const inputId = `berkas-${panel}-${item.key}`;
					return (
						<li
							key={item.key}
							className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
						>
							<div className="min-w-0">
								<p className="text-sm font-medium text-slate-900">
									{item.label}
								</p>
								<p className={`text-sm [overflow-wrap:anywhere] ${st.tone}`}>
									{busyKey === item.key ? "Mengunggah..." : st.text}
								</p>
							</div>
							<div className="flex shrink-0 items-center gap-2">
								{doc && (
									<Button
										type="button"
										variant="outline"
										onClick={() =>
											openMahasiswaPreview(doc.fileUrl, doc.fileName)
										}
										className="h-11 border-[#0517B0]/30 bg-white px-4 text-sm font-medium text-[#0517B0] hover:bg-[#0517B0]/5"
									>
										Lihat
									</Button>
								)}
								{!locked && !doc?.isVerified && (
									<>
										<label
											htmlFor={inputId}
											className={`inline-flex h-11 cursor-pointer items-center rounded-md border border-[#0517B0]/30 bg-white px-4 text-sm font-medium text-[#0517B0] hover:bg-[#0517B0]/5 focus-within:ring-2 focus-within:ring-[#0517B0]/40 ${busyKey === item.key ? "pointer-events-none opacity-50" : ""}`}
										>
											{doc ? "Ganti" : "Unggah"}
										</label>
										<input
											id={inputId}
											type="file"
											accept={
												isFoto(item.key)
													? ".jpg,.jpeg,.png,image/jpeg,image/png"
													: ".pdf,application/pdf"
											}
											className="sr-only"
											disabled={busyKey === item.key}
											onChange={(e) => {
												const f = e.target.files?.[0];
												e.target.value = "";
												upload(item.key, f);
											}}
										/>
									</>
								)}
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

export const BERKAS_PMB: BerkasItem[] = [
	{ key: "pas_foto_merah", label: "Pas foto setengah badan, latar merah" },
	{ key: "pas_foto_putih", label: "Pas foto setengah badan, latar putih" },
	{ key: "pas_foto_badan", label: "Pas foto seluruh badan" },
	{ key: "pas_foto_senyum", label: "Pas foto tersenyum, gigi terlihat" },
	{ key: "ktp", label: "Kartu Tanda Penduduk (KTP)" },
	{ key: "kk", label: "Kartu Keluarga (KK)" },
	{ key: "ijazah", label: "Ijazah terakhir" },
	{ key: "transkrip", label: "Transkrip nilai" },
	{ key: "cv", label: "Curriculum Vitae (CV)" },
	{ key: "passport_depan", label: "Paspor (halaman depan)" },
	{ key: "passport_visa", label: "Paspor (halaman visa)" },
	{ key: "bpjs", label: "BPJS" },
	{ key: "sertifikasi_bahasa", label: "Sertifikat bahasa" },
	{ key: "skbm", label: "SKBM" },
	{ key: "pre_mcu", label: "Hasil pre-MCU" },
];

export const BERKAS_MAGANG: BerkasItem[] = [
	{ key: "ktm", label: "Kartu Tanda Mahasiswa (KTM)" },
	{ key: "akta_kelahiran", label: "Akta kelahiran" },
	{ key: "surat_izin_ortu", label: "Surat izin orang tua" },
	{ key: "gap_year", label: "Surat keterangan gap year" },
];

export const BERKAS_AKADEMIK: BerkasItem[] = [
	{ key: "assignments_completed", label: "Bukti penyelesaian tugas" },
	{ key: "tugas_perbaikan", label: "Tugas perbaikan" },
	{ key: "cuti_pendukung", label: "Berkas pendukung cuti" },
	{
		key: "mundur_persetujuan_ortu",
		label: "Persetujuan orang tua (pengunduran diri)",
	},
];
