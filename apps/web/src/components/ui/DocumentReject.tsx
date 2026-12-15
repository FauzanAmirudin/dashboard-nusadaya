"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/eden";
import { hasRole, useAuthStore } from "@/store";

/** Sama dengan isStudentUploadKey di api/modules/documents/document-reject.service.ts */
const PMB_KEYS = [
	"pas_foto_merah",
	"pas_foto_putih",
	"pas_foto_badan",
	"pas_foto_senyum",
	"ktp",
	"kk",
	"ijazah",
	"transkrip",
	"cv",
	"passport_depan",
	"passport_visa",
	"bpjs",
	"sertifikasi_bahasa",
	"skbm",
	"pre_mcu",
];
const MAGANG_KEYS = ["ktm", "akta_kelahiran", "surat_izin_ortu", "gap_year"];
const AKADEMIK_KEYS = [
	"assignments_completed",
	"tugas_perbaikan",
	"cuti_pendukung",
	"mundur_persetujuan_ortu",
];
/** Panel yang berkasnya wajib disetujui staf sebelum penanda "selesai" terpasang. */
const REVIEW_PANELS = ["pmb", "magang", "akademik"];

const STUDENT_KEYS: Record<string, (key: string) => boolean> = {
	pmb: (key) => PMB_KEYS.includes(key),
	magang: (key) => MAGANG_KEYS.includes(key),
	akademik: (key) => AKADEMIK_KEYS.includes(key),
	crm: (key) => /^(ods|pramagang|tri_dharma)/.test(key),
	"post-internship": (key) =>
		["logbook", "laporan_akhir", "video_portofolio"].includes(key),
};
const PANEL_ROLE: Record<string, string> = {
	crm: "crm",
	"post-internship": "magang",
	pmb: "pmb",
	magang: "magang",
	akademik: "akademik",
};

type Doc = {
	id: number;
	documentKey: string;
	fileName: string;
	rejectNote?: string | null;
	rejectedAt?: string | null;
	isVerified?: boolean | null;
};

/**
 * Catatan "ditolak" pada berkas unggahan mahasiswa, dan tombol Tolak untuk
 * staf CRM (laporan) / Magang (berkas kepulangan).
 */
export function DocumentReject({
	doc,
	panel,
	studentId,
	onRejected,
	actions,
	trailing,
}: {
	doc: Doc;
	panel: string;
	studentId: number;
	onRejected: () => void;
	/** Tombol milik kartu (Lihat, Hapus) agar semua tombol satu baris. */
	actions?: React.ReactNode;
	/** Tombol di ujung kanan baris (Hapus). */
	trailing?: React.ReactNode;
}) {
	const user = useAuthStore((s) => s.user);
	const [note, setNote] = useState("");
	const [saving, setSaving] = useState(false);
	const [open, setOpen] = useState(false);

	const canReject =
		STUDENT_KEYS[panel]?.(doc.documentKey) &&
		hasRole(user, PANEL_ROLE[panel]) &&
		!hasRole(user, "mahasiswa");
	const isReviewDoc =
		REVIEW_PANELS.includes(panel) && STUDENT_KEYS[panel]?.(doc.documentKey);

	const approve = async () => {
		setSaving(true);
		try {
			const res = await authFetch(
				`/students/${studentId}/${panel}/documents/${doc.id}/approve`,
				{ method: "POST" },
			);
			const body = (await res.json().catch(() => ({}))) as {
				success?: boolean;
				message?: string;
			};
			if (!res.ok || !body.success) {
				toast.error(body.message || "Gagal menyetujui berkas");
				return;
			}
			toast.success("Berkas disetujui.");
			onRejected();
		} finally {
			setSaving(false);
		}
	};

	const submit = async () => {
		setSaving(true);
		try {
			const res = await authFetch(
				`/students/${studentId}/${panel}/documents/${doc.id}/reject`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ note: note.trim() }),
				},
			);
			const body = (await res.json().catch(() => ({}))) as {
				success?: boolean;
				message?: string;
			};
			if (!res.ok || !body.success) {
				toast.error(body.message || "Gagal menolak berkas");
				return;
			}
			toast.success("Berkas ditolak. Mahasiswa mendapat notifikasi.");
			setOpen(false);
			setNote("");
			onRejected();
		} finally {
			setSaving(false);
		}
	};

	// Satu penanda status yang tenang di atas, satu baris tombol di bawah.
	const status = doc.rejectedAt
		? `Ditolak${doc.rejectNote ? `: ${doc.rejectNote}` : ""}`
		: isReviewDoc
			? doc.isVerified
				? "Disetujui"
				: "Menunggu diperiksa"
			: null;
	const statusClass = doc.rejectedAt
		? "text-st-bermasalah-fg"
		: doc.isVerified
			? "text-st-selesai-fg"
			: "text-slate-600";
	const showButtons = canReject && !doc.rejectedAt;

	return (
		<div className="w-full space-y-2">
			{status && (
				<p className={`text-xs [overflow-wrap:anywhere] ${statusClass}`}>
					{status}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				{actions}
				{showButtons && isReviewDoc && !doc.isVerified && (
					<Button
						type="button"
						size="sm"
						disabled={saving}
						onClick={approve}
						className="h-11 sm:h-8 bg-[#0517B0] px-4 text-xs font-semibold text-white hover:bg-[#0517B0]/90"
					>
						{saving ? "Menyimpan..." : "Setujui"}
					</Button>
				)}
				{showButtons && (
					<AlertDialog open={open} onOpenChange={setOpen}>
						<AlertDialogTrigger
							render={
								<Button
									type="button"
									variant="outline"
									size="sm"
									className="h-11 sm:h-8 border-st-bermasalah-line px-4 text-xs font-semibold text-st-bermasalah-fg hover:bg-st-bermasalah"
								>
									Tolak
								</Button>
							}
						/>
						<AlertDialogContent className="bg-white border-slate-200 text-slate-800 rounded-xl">
							<AlertDialogTitle>Tolak berkas</AlertDialogTitle>
							<AlertDialogDescription className="text-slate-500 text-xs [overflow-wrap:anywhere]">
								{doc.fileName}. Tulis alasannya agar mahasiswa bisa memperbaiki
								dan mengunggah ulang.
							</AlertDialogDescription>
							<label htmlFor={`reject-note-${doc.id}`} className="sr-only">
								Alasan penolakan
							</label>
							<Textarea
								id={`reject-note-${doc.id}`}
								value={note}
								maxLength={500}
								onChange={(e) => setNote(e.target.value)}
								placeholder="Contoh: Halaman tanda tangan pembimbing belum ada."
							/>
							<div className="flex justify-end gap-3 mt-2">
								<AlertDialogCancel className="h-11 sm:h-8 text-xs">
									Batal
								</AlertDialogCancel>
								<Button
									type="button"
									onClick={submit}
									disabled={saving || !note.trim()}
									className="h-11 sm:h-8 text-xs bg-st-bermasalah-solid hover:bg-st-bermasalah-solid/90 text-white"
								>
									{saving ? "Menyimpan..." : "Tolak berkas"}
								</Button>
							</div>
						</AlertDialogContent>
					</AlertDialog>
				)}
				{trailing && <span className="ml-auto">{trailing}</span>}
			</div>
		</div>
	);
}
