"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/eden";

const OPTIONS = [
	{ value: "hadir", label: "Hadir", hint: "Langsung tercatat." },
	{ value: "terlambat", label: "Terlambat", hint: "Langsung tercatat." },
	{ value: "sakit", label: "Sakit", hint: "Menunggu verifikasi." },
	{ value: "izin", label: "Izin", hint: "Menunggu verifikasi." },
	{
		value: "alpha",
		label: "Tanpa Keterangan",
		hint: "Menunggu verifikasi.",
	},
] as const;
type Status = (typeof OPTIONS)[number]["value"];

/** Presensi kuliah atau piket: pilih status saja, tanpa foto dan GPS. */
export function AbsenStatusDialog({
	kind = "kuliah",
	scheduleId,
	title,
	subtitle,
	onClose,
	onSuccess,
}: {
	kind?: "kuliah" | "piket";
	scheduleId: number;
	title: string;
	subtitle: string;
	onClose: () => void;
	onSuccess: () => void;
}) {
	const [status, setStatus] = useState<Status>("hadir");
	const [notes, setNotes] = useState("");
	const [saving, setSaving] = useState(false);

	const submit = async () => {
		setSaving(true);
		try {
			const res = await authFetch(`/attendance/${kind}/status-checkin`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					[kind === "piket" ? "dutyScheduleId" : "scheduleId"]: scheduleId,
					status,
					notes: notes.trim() || undefined,
				}),
			});
			const body = (await res.json().catch(() => ({}))) as {
				success?: boolean;
				message?: string;
			};
			if (!res.ok || !body.success) {
				toast.error(body.message || "Gagal mengirim presensi.");
				return;
			}
			toast.success(body.message || "Presensi tercatat.");
			onSuccess();
			onClose();
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-md rounded-2xl border-slate-200 bg-white p-4 sm:p-6">
				<DialogTitle className="text-base font-bold text-slate-900">
					{title}
				</DialogTitle>
				<DialogDescription className="text-sm text-slate-500 [overflow-wrap:anywhere]">
					{subtitle}
				</DialogDescription>
				<fieldset className="mt-2 space-y-1">
					<legend className="sr-only">Status kehadiran</legend>
					{OPTIONS.map((o) => (
						<label
							key={o.value}
							htmlFor={`status-${o.value}`}
							className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50"
						>
							<input
								id={`status-${o.value}`}
								type="radio"
								name={`status-${kind}`}
								value={o.value}
								checked={status === o.value}
								onChange={() => setStatus(o.value)}
								className="size-4 accent-[#0517B0]"
							/>
							<span className="text-sm font-medium text-slate-900">
								{o.label}
							</span>
							<span className="text-sm text-slate-500">{o.hint}</span>
						</label>
					))}
				</fieldset>
				<label htmlFor="status-catatan" className="sr-only">
					Catatan
				</label>
				<Textarea
					id="status-catatan"
					value={notes}
					maxLength={300}
					onChange={(e) => setNotes(e.target.value)}
					placeholder={
						status === "hadir"
							? "Catatan (opsional)"
							: "Alasan singkat (opsional)"
					}
				/>
				<Button
					type="button"
					onClick={submit}
					disabled={saving}
					className="h-12 w-full rounded-xl bg-[#0517B0] text-base font-semibold text-white hover:bg-[#0517B0]/90"
				>
					{saving ? "Mengirim..." : "Kirim presensi"}
				</Button>
			</DialogContent>
		</Dialog>
	);
}
