"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";
import { cn } from "@/lib/utils";

/**
 * Persetujuan KRS (AKD-080 s.d. AKD-086, UI-082, UI-048).
 * - Akun PA: hanya pengajuan mahasiswa bimbingannya (dibatasi server).
 * - Akun Akademik: semua pengajuan; yang lewat masa pemeriksaan diberi tanda
 *   dan bisa diputuskan menggantikan PA.
 */

type PendingItem = {
	registrationId: number;
	student: {
		id: number;
		name: string;
		nim: string | null;
		cohort: number;
		rombel: string | null;
	};
	semester: number;
	submittedAt: string | null;
	totalSks: number;
	releasedRepeats?: { code: string | null; name: string | null }[];
	overdue: boolean;
	items: {
		id: number;
		name: string | null;
		code: string | null;
		sks: number;
		isRepeat: boolean;
		status: string;
	}[];
};

async function call(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}/krs-review${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${getToken()}`,
		},
		cache: "no-store",
	});
	const json = await res.json().catch(() => ({}));
	return { ok: res.ok && json?.success, json };
}

export function KrsApprovalList({
	variant = "pa",
	onChanged,
	defaultOpen = variant === "pa",
}: {
	variant?: "pa" | "akademik";
	onChanged?: () => void;
	defaultOpen?: boolean;
}) {
	const [open, setOpen] = useState(defaultOpen);
	const [items, setItems] = useState<PendingItem[]>([]);
	const [reviewEnd, setReviewEnd] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [busyId, setBusyId] = useState<number | null>(null);
	const [rejectingId, setRejectingId] = useState<number | null>(null);
	const [note, setNote] = useState("");

	const load = async () => {
		setLoading(true);
		const { ok, json } = await call("/pending");
		if (ok) {
			setItems(json.data.items || []);
			setReviewEnd(json.data.term?.krsReviewEndDate || null);
		}
		setLoading(false);
	};

	useEffect(() => {
		load();
	}, []);

	const decide = async (id: number, decision: "approve" | "reject") => {
		setBusyId(id);
		const { ok, json } = await call(`/${id}/${decision}`, {
			method: "POST",
			body: decision === "reject" ? JSON.stringify({ note }) : undefined,
		});
		setBusyId(null);
		if (!ok) {
			toast.error(json?.message || "Keputusan belum tersimpan");
			return;
		}
		toast.success(decision === "approve" ? "KRS disetujui" : "KRS ditolak");
		setRejectingId(null);
		setNote("");
		await load();
		onChanged?.();
	};

	const visible =
		variant === "akademik" ? items.filter((i) => i.overdue) : items;
	const overdueCount = items.filter((i) => i.overdue).length;

	if (loading) return null;
	if (variant === "akademik" && overdueCount === 0) return null;

	return (
		<section
			aria-labelledby={`krs-approval-${variant}`}
			className="rounded-xl border border-slate-200 bg-white"
		>
			<header>
				<button
					type="button"
					onClick={() => setOpen((v) => !v)}
					aria-expanded={open}
					aria-controls={`krs-approval-body-${variant}`}
					className="group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl p-4 text-left outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 sm:px-6"
				>
					<ChevronRight
						aria-hidden
						className={cn(
							"size-4 shrink-0 text-slate-500 transition-transform group-hover:text-slate-900",
							open && "rotate-90",
						)}
					/>
					<h2
						id={`krs-approval-${variant}`}
						className="text-base font-semibold text-slate-900 sm:text-lg"
					>
						{variant === "akademik" ? "KRS lewat batas PA" : "Persetujuan KRS"}
						<span className="ml-2 font-normal tabular-nums text-slate-400">
							{variant === "akademik" ? overdueCount : items.length}
						</span>
					</h2>
				</button>
			</header>

			<div id={`krs-approval-body-${variant}`} hidden={!open}>
				<p className="-mt-2 px-4 pb-4 text-sm text-slate-500 sm:px-6">
					{variant === "akademik"
						? "Anda bisa memutuskan menggantikan PA."
						: reviewEnd
							? `Periksa sebelum ${new Date(`${reviewEnd}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}.`
							: "KRS mahasiswa bimbingan Anda."}
				</p>

				{visible.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-6 text-sm text-slate-500 sm:px-6">
						Tidak ada KRS yang menunggu.
					</p>
				) : (
					<ul className="divide-y divide-slate-100 border-t border-slate-100">
						{visible.map((row) => {
							const busy = busyId === row.registrationId;
							const rejecting = rejectingId === row.registrationId;
							return (
								<li key={row.registrationId} className="px-4 py-4 sm:px-6">
									<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
										<div className="min-w-0 flex-1">
											<div className="flex items-baseline justify-between gap-3">
												<p className="truncate font-medium text-slate-900">
													{row.student.name}
												</p>
												<p className="shrink-0 text-sm font-medium tabular-nums text-slate-900 sm:hidden">
													{row.totalSks} SKS
												</p>
											</div>

											<details className="group">
												<summary className="-mx-1 inline-flex min-h-11 cursor-pointer list-none items-center rounded-md px-1 text-sm text-slate-500 outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 sm:min-h-8 [&::-webkit-details-marker]:hidden">
													<span>
														Semester {row.semester}
														<span className="hidden sm:inline">
															{" "}
															· {row.totalSks} SKS
														</span>
														{variant === "pa" && row.overdue && (
															<span className="text-amber-700">
																{" "}
																· Lewat batas
															</span>
														)}
													</span>
													<span className="ml-2 text-[#0517B0] hover:underline">
														<span className="group-open:hidden">Rincian</span>
														<span className="hidden group-open:inline">
															Tutup
														</span>
													</span>
												</summary>

												<div className="mt-2 space-y-3 text-sm">
													<p className="text-slate-500">
														NIM {row.student.nim || "belum ada"} · Angkatan{" "}
														{row.student.cohort} {row.student.rombel}
													</p>
													<ul className="space-y-1.5">
														{row.items.map((i) => (
															<li
																key={i.id}
																className="flex justify-between gap-4"
															>
																<span className="min-w-0 break-words text-slate-700">
																	{i.name || "Menunggu kelas dibuka"}
																	{i.isRepeat && (
																		<span className="text-slate-400">
																			{" "}
																			· ulang
																		</span>
																	)}
																</span>
																<span className="shrink-0 tabular-nums text-slate-500">
																	{i.sks}
																</span>
															</li>
														))}
													</ul>
													{(row.releasedRepeats?.length ?? 0) > 0 && (
														<p className="text-amber-800">
															MK ulang yang dilepas:{" "}
															{row.releasedRepeats
																?.map((r) => r.name || r.code)
																.join(", ")}
														</p>
													)}
												</div>
											</details>
										</div>

										{!rejecting && (
											<div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:self-start">
												<Button
													variant="outline"
													onClick={() => setRejectingId(row.registrationId)}
													disabled={busy}
													className="h-11 px-5"
												>
													Tolak
												</Button>
												<Button
													onClick={() => decide(row.registrationId, "approve")}
													disabled={busy}
													className="h-11 px-5 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
												>
													{busy ? "Menyimpan…" : "Setujui"}
												</Button>
											</div>
										)}
									</div>

									{rejecting && (
										<div className="mt-3 space-y-2 sm:max-w-xl">
											<label
												htmlFor={`note-${row.registrationId}`}
												className="text-sm font-medium text-slate-700"
											>
												Alasan penolakan
											</label>
											<Textarea
												id={`note-${row.registrationId}`}
												value={note}
												onChange={(e) => setNote(e.target.value)}
												placeholder="Contoh: tambahkan MK praktik Housekeeping"
												className="min-h-20"
											/>
											<div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
												<Button
													variant="outline"
													onClick={() => {
														setRejectingId(null);
														setNote("");
													}}
													className="h-11"
												>
													Batal
												</Button>
												<Button
													onClick={() => decide(row.registrationId, "reject")}
													disabled={!note.trim() || busy}
													className="h-11 bg-rose-600 text-white hover:bg-rose-700"
												>
													Tolak KRS
												</Button>
											</div>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</section>
	);
}
