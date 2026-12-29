"use client";

import { ChevronDown } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";

/**
 * Daftar pengajuan cuti / aktif kembali / mengundurkan diri / DO (AKD-182–197).
 * - variant "pa": pertimbangan cuti mahasiswa bimbingan
 * - variant "akademik": keputusan Akademik, biaya cuti, bebas tanggungan,
 *   tandai sudah dilapor ke PDDIKTI
 * - variant "direksi": keputusan DO & pengunduran diri
 */

type Row = {
	request: {
		id: number;
		type: "cuti" | "aktif_kembali" | "mengundurkan_diri" | "dropout";
		status: string;
		reason: string;
		semesters: number | null;
		parentConsent: string | null;
		evidence: string | null;
		paRecommendation: string | null;
		paNote: string | null;
		fee: number | null;
		pddiktiReported: boolean;
		createdAt: string;
	};
	student: {
		id: number;
		name: string;
		nim: string | null;
		cohort: number;
		currentSemester: number | null;
	};
};

const TYPE_LABEL: Record<string, string> = {
	cuti: "Cuti",
	aktif_kembali: "Aktif kembali",
	mengundurkan_diri: "Mengundurkan diri",
	dropout: "Usulan DO",
};

async function call(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}/student-status${path}`, {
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

export function StatusRequestList({
	variant,
}: {
	variant: "pa" | "akademik" | "direksi";
}) {
	const [rows, setRows] = useState<Row[]>([]);
	const [loading, setLoading] = useState(true);
	const [openId, setOpenId] = useState<number | null>(null);
	const [detailId, setDetailId] = useState<number | null>(null); // baris rincian terbuka
	const [note, setNote] = useState("");
	const [fee, setFee] = useState("");
	const [clearFin, setClearFin] = useState(false);
	const [clearItems, setClearItems] = useState(false);
	const [busy, setBusy] = useState(false);

	const load = async () => {
		setLoading(true);
		const { ok, json } = await call("/requests");
		if (ok) {
			const all = (json.data || []) as Row[];
			setRows(
				all.filter((r) =>
					variant === "pa"
						? r.request.status === "menunggu_pa"
						: variant === "direksi"
							? r.request.status === "menunggu_direksi"
							: r.request.status === "menunggu_akademik" ||
								r.request.status === "menunggu_pa" ||
								r.request.status === "disetujui",
				),
			);
		}
		setLoading(false);
	};

	useEffect(() => {
		load();
	}, []);

	const reset = () => {
		setOpenId(null);
		setNote("");
		setFee("");
		setClearFin(false);
		setClearItems(false);
	};

	const act = async (path: string, body: object, success: string) => {
		setBusy(true);
		const { ok, json } = await call(path, {
			method: "POST",
			body: JSON.stringify(body),
		});
		setBusy(false);
		if (!ok) {
			toast.error(json?.message || "Belum tersimpan");
			return;
		}
		toast.success(success);
		reset();
		load();
	};

	if (loading) return null;
	if (variant !== "akademik" && rows.length === 0) return null;

	const title =
		variant === "pa"
			? `Pertimbangan cuti (${rows.length})`
			: variant === "direksi"
				? `Keputusan DO & pengunduran diri (${rows.length})`
				: `Pengajuan status mahasiswa (${rows.length})`;

	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<div className="p-4 sm:px-6">
				<h2 className="text-base font-semibold text-slate-900">{title}</h2>
				<p className="hidden text-sm text-slate-500 sm:block">
					{variant === "pa"
						? "Beri pertimbangan; keputusan akhir ada di Bagian Akademik."
						: variant === "direksi"
							? "Keputusan akhir Direksi atas usulan Bagian Akademik."
							: "Cuti & aktif kembali diputuskan Akademik. Pengunduran diri & DO diteruskan ke Direksi."}
				</p>
			</div>
			{rows.length === 0 ? (
				<p className="border-t border-slate-100 px-4 py-5 text-sm text-slate-500 sm:px-6">
					Tidak ada pengajuan yang perlu diproses.
				</p>
			) : (
				<Table>
					<TableHeader className="hidden bg-slate-50 md:table-header-group">
						<TableRow className="hover:bg-transparent">
							<TableHead className="px-4 text-xs font-semibold text-slate-600 sm:px-6">
								Mahasiswa
							</TableHead>
							<TableHead className="hidden text-xs font-semibold text-slate-600 md:table-cell">
								Jenis
							</TableHead>
							<TableHead className="hidden text-xs font-semibold text-slate-600 md:table-cell">
								Status
							</TableHead>
							<TableHead className="px-4 text-right text-xs font-semibold text-slate-600 sm:px-6">
								Aksi
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map(({ request: r, student: s }) => {
							const isOpen = openId === r.id;
							const showDetail = detailId === r.id;
							const waitingPa = r.status === "menunggu_pa";
							const done = r.status === "disetujui";
							const typeText = `${TYPE_LABEL[r.type]}${r.semesters ? ` · ${r.semesters} semester` : ""}`;
							const status =
								waitingPa && variant === "akademik" ? (
									<span className="text-amber-700">Menunggu PA</span>
								) : done ? (
									<span className="text-emerald-700">
										Belum dilapor PDDIKTI
									</span>
								) : (
									<span className="text-slate-500">Perlu diproses</span>
								);
							return (
								<Fragment key={r.id}>
									<TableRow>
										<TableCell className="whitespace-normal px-4 py-3 align-top sm:px-6">
											<button
												type="button"
												onClick={() => setDetailId(showDetail ? null : r.id)}
												aria-expanded={showDetail}
												className="flex min-h-11 items-center gap-1 text-left font-medium text-slate-900 break-words hover:text-[#0517B0] md:min-h-0"
											>
												{s.name}
												<ChevronDown
													aria-hidden
													className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${showDetail ? "rotate-180" : ""}`}
												/>
											</button>
											<p className="text-xs font-medium md:hidden">
												<span className="text-slate-700">{typeText}</span> ·{" "}
												{status}
											</p>
										</TableCell>
										<TableCell className="hidden whitespace-normal py-3 align-top text-sm font-medium text-slate-700 md:table-cell">
											{typeText}
										</TableCell>
										<TableCell className="hidden whitespace-normal py-3 align-top text-xs font-medium md:table-cell">
											{status}
										</TableCell>
										<TableCell className="px-4 py-3 text-right align-top sm:px-6">
											{done ? (
												<Button
													variant="outline"
													disabled={busy}
													onClick={() =>
														act(
															`/requests/${r.id}/pddikti-reported`,
															{},
															"Ditandai sudah dilapor ke PDDIKTI",
														)
													}
													title="Tandai sudah dilapor ke PDDIKTI"
													className="h-11 px-3 text-xs font-semibold sm:h-9"
												>
													Tandai dilapor
												</Button>
											) : (waitingPa && variant === "akademik") ||
												isOpen ? null : (
												<Button
													onClick={() => {
														reset();
														setOpenId(r.id);
													}}
													className="h-11 bg-[#0517B0] px-4 text-xs font-semibold text-white hover:bg-[#0517B0]/90 sm:h-9"
												>
													Proses
												</Button>
											)}
										</TableCell>
									</TableRow>
									{showDetail && (
										<TableRow className="bg-slate-50 hover:bg-slate-50">
											<TableCell
												colSpan={4}
												className="whitespace-normal px-4 py-3 sm:px-6"
											>
												<dl className="max-w-3xl space-y-1 text-sm text-slate-700">
													<div>
														<dt className="inline text-slate-500">
															Mahasiswa:{" "}
														</dt>
														<dd className="inline">
															{s.nim || "NIM belum ada"} · Angkatan {s.cohort} ·
															Semester {s.currentSemester ?? "-"}
														</dd>
													</div>
													<div>
														<dt className="inline text-slate-500">Alasan: </dt>
														<dd className="inline break-words">{r.reason}</dd>
													</div>
													{r.parentConsent && (
														<div>
															<dt className="inline text-slate-500">
																Persetujuan ortu/wali:{" "}
															</dt>
															<dd className="inline">{r.parentConsent}</dd>
														</div>
													)}
													{r.evidence && (
														<div>
															<dt className="inline text-slate-500">Bukti: </dt>
															<dd className="inline break-words">
																{r.evidence}
															</dd>
														</div>
													)}
													{r.paRecommendation && (
														<div>
															<dt className="inline text-slate-500">
																Pertimbangan PA:{" "}
															</dt>
															<dd className="inline">
																{r.paRecommendation === "setuju"
																	? "Setuju"
																	: "Tidak setuju"}
																{r.paNote ? ` — ${r.paNote}` : ""}
															</dd>
														</div>
													)}
												</dl>
											</TableCell>
										</TableRow>
									)}
									{isOpen &&
										!done &&
										!(waitingPa && variant === "akademik") && (
											<TableRow className="bg-slate-50 hover:bg-slate-50">
												<TableCell
													colSpan={4}
													className="whitespace-normal px-4 py-4 sm:px-6"
												>
													<div className="mx-auto max-w-2xl space-y-3">
														{variant === "akademik" && r.type === "cuti" && (
															<div className="space-y-1.5">
																<Label htmlFor={`fee-${r.id}`}>
																	Biaya cuti (ditentukan bersama Keuangan)
																</Label>
																<Input
																	id={`fee-${r.id}`}
																	type="number"
																	min={0}
																	value={fee}
																	onChange={(e) => setFee(e.target.value)}
																	className="h-11 sm:w-56"
																/>
															</div>
														)}
														{variant === "akademik" &&
															r.type === "mengundurkan_diri" && (
																<div className="space-y-2">
																	<label className="flex min-h-11 items-center gap-3 text-sm">
																		<Checkbox
																			checked={clearFin}
																			onCheckedChange={(v) =>
																				setClearFin(Boolean(v))
																			}
																		/>
																		Tidak ada tunggakan biaya (sudah dicek ke
																		Keuangan)
																	</label>
																	<label className="flex min-h-11 items-center gap-3 text-sm">
																		<Checkbox
																			checked={clearItems}
																			onCheckedChange={(v) =>
																				setClearItems(Boolean(v))
																			}
																		/>
																		Barang/buku pinjaman sudah dikembalikan
																	</label>
																</div>
															)}
														<div className="space-y-1.5">
															<Label htmlFor={`note-${r.id}`}>Catatan</Label>
															<Textarea
																id={`note-${r.id}`}
																value={note}
																onChange={(e) => setNote(e.target.value)}
																className="min-h-16"
															/>
														</div>
														<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
															<Button
																variant="outline"
																onClick={reset}
																className="h-11"
															>
																Batal
															</Button>
															{variant === "pa" ? (
																<>
																	<Button
																		variant="outline"
																		disabled={busy}
																		onClick={() =>
																			act(
																				`/requests/${r.id}/pa-review`,
																				{
																					recommendation: "tidak_setuju",
																					note,
																				},
																				"Pertimbangan terkirim",
																			)
																		}
																		className="h-11"
																	>
																		Tidak setuju
																	</Button>
																	<Button
																		disabled={busy}
																		onClick={() =>
																			act(
																				`/requests/${r.id}/pa-review`,
																				{ recommendation: "setuju", note },
																				"Pertimbangan terkirim",
																			)
																		}
																		className="h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
																	>
																		Setuju
																	</Button>
																</>
															) : (
																<>
																	<Button
																		variant="outline"
																		disabled={busy || !note.trim()}
																		onClick={() =>
																			act(
																				`/requests/${r.id}/${variant === "direksi" ? "direksi" : "akademik"}-decision`,
																				{ decision: "reject", note },
																				"Pengajuan ditolak",
																			)
																		}
																		className="h-11"
																	>
																		Tolak
																	</Button>
																	<Button
																		disabled={busy}
																		onClick={() =>
																			act(
																				`/requests/${r.id}/${variant === "direksi" ? "direksi" : "akademik"}-decision`,
																				{
																					decision: "approve",
																					note,
																					fee: fee ? Number(fee) : undefined,
																					clearanceFinance: clearFin,
																					clearanceItems: clearItems,
																				},
																				r.type === "mengundurkan_diri" &&
																					variant === "akademik"
																					? "Diteruskan ke Direksi"
																					: "Pengajuan disetujui",
																			)
																		}
																		className="h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
																	>
																		{r.type === "mengundurkan_diri" &&
																		variant === "akademik"
																			? "Teruskan ke Direksi"
																			: "Setujui"}
																	</Button>
																</>
															)}
														</div>
													</div>
												</TableCell>
											</TableRow>
										)}
								</Fragment>
							);
						})}
					</TableBody>
				</Table>
			)}
		</section>
	);
}
