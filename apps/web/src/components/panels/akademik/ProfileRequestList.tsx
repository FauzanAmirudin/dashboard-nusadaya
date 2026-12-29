"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/eden";

type Row = {
	id: number;
	field: "birthDate" | "parentName";
	label: string;
	oldValue: string | null;
	newValue: string;
	createdAt: string;
	student: { id: number; name: string; nim: string | null } | null;
};

const show = (field: Row["field"], v: string | null) => {
	if (!v) return "(kosong)";
	if (field !== "birthDate") return v;
	return new Date(v).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
};

/**
 * Pengajuan ubah tanggal lahir & nama orang tua dari mahasiswa (P4).
 * Disetujui → data mahasiswa diperbarui; ditolak → wajib beri alasan.
 */
export function ProfileRequestList() {
	const [rows, setRows] = useState<Row[]>([]);
	const [rejecting, setRejecting] = useState<number | null>(null);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState<number | null>(null);

	const load = useCallback(async () => {
		const res = await authFetch("/profile-change-requests?status=menunggu");
		const body = await res.json().catch(() => null);
		if (res.ok && body?.success) setRows(body.data);
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	const review = async (row: Row, approve: boolean) => {
		setBusy(row.id);
		try {
			const res = await authFetch(`/profile-change-requests/${row.id}/review`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(approve ? { approve } : { approve, note }),
			});
			const body = await res.json().catch(() => null);
			if (!res.ok || !body?.success) {
				toast.error(body?.message || "Belum tersimpan");
				return;
			}
			toast.success(
				approve
					? `${row.label} ${row.student?.name ?? ""} diperbarui`
					: "Pengajuan ditolak",
			);
			setRejecting(null);
			setNote("");
			load();
		} finally {
			setBusy(null);
		}
	};

	return (
		<section
			aria-labelledby="pengajuan-profil"
			className="rounded-xl border border-slate-200 bg-white"
		>
			<div className="p-4 sm:px-6">
				<h2
					id="pengajuan-profil"
					className="text-base font-semibold text-slate-900"
				>
					Pengajuan ubah data profil ({rows.length})
				</h2>
				<p className="mt-0.5 text-sm text-slate-500">
					Tanggal lahir dipakai untuk sandi awal dan PDDIKTI. Cocokkan dengan
					akta atau KK sebelum menyetujui.
				</p>
			</div>
			{rows.length === 0 ? (
				<p className="border-t border-slate-100 px-4 py-4 text-sm text-slate-600 sm:px-6">
					Tidak ada pengajuan yang menunggu.
				</p>
			) : (
				<ul className="divide-y divide-slate-100 border-t border-slate-100">
					{rows.map((row) => (
						<li key={row.id} className="space-y-3 px-4 py-4 sm:px-6">
							<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
								<div className="min-w-0 text-sm">
									<p className="font-medium text-slate-900">
										{row.student?.name ?? "Mahasiswa"}
										{row.student?.nim ? ` · ${row.student.nim}` : ""}
									</p>
									<p className="text-slate-600">
										{row.label}: {show(row.field, row.oldValue)} →{" "}
										<span className="font-medium text-slate-900">
											{show(row.field, row.newValue)}
										</span>
									</p>
								</div>
								<div className="flex shrink-0 gap-2">
									<Button
										variant="outline"
										className="min-h-11 sm:min-h-9"
										disabled={busy === row.id}
										onClick={() => {
											setRejecting(rejecting === row.id ? null : row.id);
											setNote("");
										}}
									>
										Tolak
									</Button>
									<Button
										className="min-h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:min-h-9"
										disabled={busy === row.id}
										onClick={() => review(row, true)}
									>
										Setujui
									</Button>
								</div>
							</div>
							{rejecting === row.id && (
								<div className="space-y-2">
									<label
										htmlFor={`alasan-${row.id}`}
										className="text-sm font-medium text-slate-700"
									>
										Alasan penolakan (dibaca mahasiswa)
									</label>
									<Textarea
										id={`alasan-${row.id}`}
										value={note}
										maxLength={500}
										onChange={(e) => setNote(e.target.value)}
									/>
									<Button
										variant="outline"
										className="min-h-11 sm:min-h-9"
										disabled={!note.trim() || busy === row.id}
										onClick={() => review(row, false)}
									>
										Kirim penolakan
									</Button>
								</div>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
