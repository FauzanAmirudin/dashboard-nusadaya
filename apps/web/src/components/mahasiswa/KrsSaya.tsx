"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { KopSurat } from "@/components/common/KopSurat";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { API_URL, getToken } from "@/lib/eden";
import { statusKategori } from "@/utils/status-kategori";

/**
 * KRS Saya (AKD-062 s.d. AKD-072, AKD-094 s.d. AKD-096, UI-017).
 * Mengikuti prototipe alur akademik Bab 05–07.
 */

type KrsStatus = "draf" | "diajukan" | "ditolak" | "disetujui_pa" | "final";

type KrsItem = {
	id: number;
	courseId: number | null;
	status: string;
	isRepeat: boolean;
	code: string | null;
	name: string | null;
	sks: number;
	type: string | null;
	dosen: string | null;
};

type KrsView = {
	student: {
		id: number;
		name: string;
		nim: string | null;
		cohort: number;
		rombel: string | null;
		program: string | null;
		subProgram: string | null;
		semester: number;
		paName: string | null;
	};
	term: {
		id: number;
		name: string;
		krsStartDate: string | null;
		krsEndDate: string | null;
		krsReviewEndDate: string | null;
		krsRevisionEndDate: string | null;
	} | null;
	phase: string;
	mode: "paket" | "per_mk";
	maxSks: number;
	status: KrsStatus;
	rejectionNote: string | null;
	registrationId: number | null;
	items: KrsItem[];
	releasedRepeats?: { code: string | null; name: string | null }[];
	totalSks: number;
	conflicts?: { a: string; b: string; day: string; time: string }[];
	available: {
		courseId: number;
		code: string;
		name: string;
		sks: number;
		type: string;
		semester: number | null;
	}[];
	gate: {
		canEdit: boolean;
		canSubmit: boolean;
		canRevise: boolean;
		reason: string | null;
	};
	canPrint: boolean;
};

const STATUS_LABEL: Record<KrsStatus, string> = {
	draf: "Draf",
	diajukan: "Diajukan · menunggu PA",
	ditolak: "Ditolak · perlu perbaikan",
	disetujui_pa: "Disetujui PA",
	final: "Final",
};

function formatDate(value?: string | null) {
	if (!value) return "-";
	const d = new Date(`${value.slice(0, 10)}T00:00:00`);
	if (Number.isNaN(d.getTime())) return value;
	return d.toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
}

async function krsFetch(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}/mahasiswa${path}`, {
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

export function KrsSaya() {
	const [view, setView] = useState<KrsView | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [reviewOpen, setReviewOpen] = useState(false);
	const [selected, setSelected] = useState<number[]>([]);
	const [revising, setRevising] = useState(false);

	const load = async () => {
		setLoading(true);
		const { ok, json } = await krsFetch("/krs");
		if (ok) {
			setView(json.data);
			setSelected(
				(json.data.items as KrsItem[])
					.filter((i) => i.status === "dipilih" && i.courseId)
					.map((i) => i.courseId as number),
			);
		} else {
			toast.error(json?.message || "Gagal memuat KRS");
		}
		setLoading(false);
	};

	useEffect(() => {
		load();
	}, []);

	const availableById = useMemo(
		() => new Map((view?.available || []).map((c) => [c.courseId, c])),
		[view],
	);
	const selectedSks = selected.reduce(
		(sum, id) => sum + (availableById.get(id)?.sks || 0),
		0,
	);

	if (loading) {
		return <section className="text-sm text-slate-500">Memuat KRS...</section>;
	}
	if (!view) return null;

	const statusKrs = STATUS_LABEL[view.status] ? view.status : "draf";
	const isPerMk = view.mode === "per_mk";
	const editing =
		(view.gate.canEdit || (revising && view.gate.canRevise)) && isPerMk;
	const repeatItems = view.items.filter((i) => i.isRepeat);

	const toggleCourse = (courseId: number, checked: boolean) => {
		if (!checked) {
			setSelected((prev) => prev.filter((id) => id !== courseId));
			return;
		}
		const sks = availableById.get(courseId)?.sks || 0;
		if (selectedSks + sks > view.maxSks) {
			toast.error(
				`Batas ${view.maxSks} SKS tercapai. Lepas mata kuliah lain dulu.`,
			);
			return;
		}
		setSelected((prev) => [...prev, courseId]);
	};

	const saveSelection = async () => {
		setSaving(true);
		const { ok, json } = await krsFetch("/krs", {
			method: "PUT",
			body: JSON.stringify({ courseIds: selected }),
		});
		setSaving(false);
		if (!ok) {
			toast.error(json?.message || "Pilihan belum tersimpan");
			return false;
		}
		setView(json.data);
		return true;
	};

	// Klik "Ajukan": simpan pilihan (per mata kuliah) lalu tampilkan tinjauan dulu.
	const openReview = async () => {
		if (isPerMk && editing) {
			const saved = await saveSelection();
			if (!saved) return;
		}
		setReviewOpen(true);
	};

	const submit = async () => {
		setSaving(true);
		const { ok, json } = await krsFetch("/krs/submit", { method: "POST" });
		setSaving(false);
		if (!ok) {
			toast.error(json?.message || "KRS belum bisa diajukan");
			setReviewOpen(false);
			return;
		}
		toast.success("KRS diajukan ke PA");
		setReviewOpen(false);
		setRevising(false);
		setView(json.data);
	};

	const printKrs = () => {
		document.body.classList.add("printing-krs");
		const done = () => {
			document.body.classList.remove("printing-krs");
			window.removeEventListener("afterprint", done);
		};
		window.addEventListener("afterprint", done);
		window.print();
	};

	const primaryLabel =
		view.status === "ditolak"
			? "Ajukan kembali"
			: view.status === "disetujui_pa"
				? "Ajukan revisi"
				: "Ajukan KRS";
	const showPrimary =
		view.gate.canSubmit || (view.gate.canRevise && (revising || !isPerMk));

	return (
		<section aria-labelledby="krs-heading">
			<style>{`
				@media print {
					body.printing-krs * { visibility: hidden !important; }
					body.printing-krs .krs-print-area,
					body.printing-krs .krs-print-area * { visibility: visible !important; }
					body.printing-krs .krs-print-area {
						position: absolute; left: 0; top: 0; width: 100%; display: block !important;
					}
				}
			`}</style>

			<div className="space-y-4">
				<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
					<div className="min-w-0">
						<h2
							id="krs-heading"
							className="text-base font-semibold text-slate-900"
						>
							KRS
						</h2>
						<p className="text-sm text-slate-500">
							{view.term?.name || "Belum ada periode aktif"} · Semester{" "}
							{view.student.semester} ·{" "}
							{isPerMk ? "Pilih mata kuliah sendiri" : "Paketan"}
						</p>
					</div>
					<StatusBadge kategori={statusKategori("krs", statusKrs)}>
						{STATUS_LABEL[statusKrs]}
					</StatusBadge>
				</div>

				{view.status === "ditolak" && view.rejectionNote && (
					<div className="text-sm text-st-bermasalah-fg">
						<p className="font-medium">Catatan PA</p>
						<p className="break-words">{view.rejectionNote}</p>
					</div>
				)}

				{view.gate.reason && (
					<p className="text-sm text-st-perlu-fg">{view.gate.reason}</p>
				)}

				{editing ? (
					<div className="space-y-2">
						<div className="flex items-baseline justify-between text-sm">
							<span className="text-slate-600">Pilih mata kuliah</span>
							<span
								className={`tabular-nums font-medium ${
									selectedSks > view.maxSks
										? "text-st-bermasalah-fg"
										: "text-slate-900"
								}`}
							>
								{selectedSks} / {view.maxSks} SKS
							</span>
						</div>
						{view.available.length === 0 ? (
							<p className="text-sm text-slate-500">
								Belum ada kelas yang dibuka untuk Anda.
							</p>
						) : (
							<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
								{view.available.map((c) => {
									const checked = selected.includes(c.courseId);
									return (
										<li key={c.courseId}>
											<label
												htmlFor={`krs-${c.courseId}`}
												className="flex min-h-12 cursor-pointer items-center gap-3 py-2"
											>
												<Checkbox
													id={`krs-${c.courseId}`}
													checked={checked}
													onCheckedChange={(v) =>
														toggleCourse(c.courseId, Boolean(v))
													}
													className="h-5 w-5"
												/>
												<span className="min-w-0 flex-1">
													<span className="block text-sm font-medium text-slate-900 break-words">
														{c.name}
													</span>
													<span className="block text-xs text-slate-500">
														{c.code} · {c.sks} SKS
													</span>
												</span>
											</label>
										</li>
									);
								})}
							</ul>
						)}
					</div>
				) : view.items.length === 0 ? (
					<p className="text-sm text-slate-500">
						Belum ada mata kuliah di KRS.
					</p>
				) : (
					<div className="overflow-x-auto">
						<table className="table-zebra w-full text-sm">
							<thead>
								<tr className="text-left text-xs text-slate-500">
									<th className="py-2 pr-3 font-medium">Mata kuliah</th>
									<th className="py-2 pr-3 font-medium">Dosen</th>
									<th className="py-2 text-right font-medium">SKS</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{view.items.map((i) => (
									<tr key={i.id}>
										<td className="py-2 pr-3">
											<span className="block font-medium text-slate-900 break-words">
												{i.name || "Menunggu kelas dibuka"}
											</span>
											<span className="text-xs text-slate-500">
												{i.code}
												{i.isRepeat && " · Mengulang"}
												{i.status === "menunggu_dibuka" && " · Menunggu dibuka"}
											</span>
										</td>
										<td className="py-2 pr-3 text-slate-600">
											{i.dosen || "-"}
										</td>
										<td className="py-2 text-right tabular-nums">{i.sks}</td>
									</tr>
								))}
							</tbody>
							<tfoot>
								<tr>
									<td colSpan={2} className="pt-2 text-right text-slate-500">
										Total
									</td>
									<td className="pt-2 text-right font-semibold tabular-nums">
										{view.totalSks}
									</td>
								</tr>
							</tfoot>
						</table>
					</div>
				)}

				{(view.releasedRepeats?.length ?? 0) > 0 && (
					<p className="text-xs text-st-perlu-fg">
						Mata kuliah ulang yang Anda lepas:{" "}
						{view.releasedRepeats?.map((r) => r.name || r.code).join(", ")}.
						Pembimbing Akademik akan melihat perubahan ini.
					</p>
				)}

				{repeatItems.length > 0 && !editing && (
					<p className="text-xs text-slate-500">
						Mata kuliah bertanda “Mengulang” otomatis masuk dari nilai semester
						lalu.
					</p>
				)}

				<details className="group border-y border-slate-200 text-sm">
					<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30">
						Jadwal masa KRS
						<span className="flex shrink-0 items-center gap-2 font-normal text-slate-500">
							<span className="hidden sm:inline">
								{formatDate(view.term?.krsStartDate)} –{" "}
								{formatDate(view.term?.krsEndDate)}
							</span>
							<ChevronDown
								className="h-4 w-4 transition-transform group-open:rotate-180"
								aria-hidden
							/>
						</span>
					</summary>
					<dl className="grid gap-2 pb-3 sm:grid-cols-3">
						<div>
							<dt className="text-xs text-slate-500">Isi KRS</dt>
							<dd>
								{formatDate(view.term?.krsStartDate)} –{" "}
								{formatDate(view.term?.krsEndDate)}
							</dd>
						</div>
						<div>
							<dt className="text-xs text-slate-500">Pemeriksaan PA s.d.</dt>
							<dd>{formatDate(view.term?.krsReviewEndDate)}</dd>
						</div>
						<div>
							<dt className="text-xs text-slate-500">Perbaikan s.d.</dt>
							<dd>{formatDate(view.term?.krsRevisionEndDate)}</dd>
						</div>
					</dl>
				</details>

				<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					{view.canPrint && (
						<Button variant="outline" onClick={printKrs} className="h-11">
							Cetak KRS
						</Button>
					)}
					{view.status === "disetujui_pa" &&
						view.gate.canRevise &&
						isPerMk &&
						!revising && (
							<Button
								variant="outline"
								onClick={() => setRevising(true)}
								className="h-11"
							>
								Ubah KRS
							</Button>
						)}
					{showPrimary && (
						<Button
							onClick={openReview}
							disabled={saving || (editing && selected.length === 0)}
							className="h-11 bg-[#0517B0] text-white hover:bg-[#04128A]"
						>
							{saving ? "Menyimpan..." : primaryLabel}
						</Button>
					)}
				</div>
			</div>

			<Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
				<DialogContent className="max-w-lg rounded-2xl border-slate-200 bg-white p-4 sm:p-6">
					<DialogTitle className="text-base font-bold text-slate-900">
						Tinjau KRS sebelum diajukan
					</DialogTitle>
					<DialogDescription className="text-sm text-slate-500">
						{view.term?.name} · Semester {view.student.semester}. Periksa mata
						kuliah di bawah, lalu kirim ke PA
						{view.student.paName ? ` (${view.student.paName})` : ""}.
					</DialogDescription>
					<ul className="zebra max-h-72 divide-y divide-slate-200 overflow-y-auto border-y border-slate-200">
						{view.items
							.filter((i) => i.status === "dipilih")
							.map((i) => (
								<li
									key={i.id}
									className="flex items-start justify-between gap-3 py-2 text-sm"
								>
									<span className="min-w-0">
										<span className="block font-medium text-slate-900 [overflow-wrap:anywhere]">
											{i.name}
										</span>
										<span className="block text-xs text-slate-500">
											{i.code}
											{i.isRepeat && " · Mengulang"}
											{i.dosen ? ` · ${i.dosen}` : ""}
										</span>
									</span>
									<span className="shrink-0 tabular-nums text-slate-700">
										{i.sks} SKS
									</span>
								</li>
							))}
					</ul>
					<p
						className={`text-sm font-medium tabular-nums ${
							view.totalSks > view.maxSks
								? "text-st-bermasalah-fg"
								: "text-slate-900"
						}`}
					>
						Total {view.totalSks} / {view.maxSks} SKS
					</p>
					{(view.conflicts?.length ?? 0) > 0 && (
						<p className="text-sm text-st-bermasalah-fg">
							Jadwal bentrok:{" "}
							{view.conflicts
								?.map((c) => `${c.a} dan ${c.b} (${c.day})`)
								.join("; ")}
							. Perbaiki dulu sebelum mengajukan.
						</p>
					)}
					<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						<Button
							variant="outline"
							onClick={() => setReviewOpen(false)}
							className="h-11"
						>
							Kembali
						</Button>
						<Button
							onClick={submit}
							disabled={
								saving ||
								view.totalSks > view.maxSks ||
								(view.conflicts?.length ?? 0) > 0
							}
							className="h-11 bg-[#0517B0] text-white hover:bg-[#04128A]"
						>
							{saving ? "Mengirim..." : "Kirim ke PA"}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			{/* Lembar KRS resmi — hanya tampil saat dicetak (AKD-095) */}
			<div className="font-dokumen krs-print-area hidden bg-white p-8 text-black">
				<KopSurat />
				<h3 className="text-center text-base font-bold uppercase underline">
					Kartu Rencana Studi
				</h3>
				<div className="my-3 grid grid-cols-2 gap-x-6 text-xs">
					<p>Nama: {view.student.name}</p>
					<p>Periode: {view.term?.name}</p>
					<p>NIM: {view.student.nim || "-"}</p>
					<p>Semester: {view.student.semester}</p>
					<p>
						Program: {view.student.program}
						{view.student.subProgram ? ` · ${view.student.subProgram}` : ""}
					</p>
					<p>
						Angkatan / Rombel: {view.student.cohort} / {view.student.rombel}
					</p>
				</div>
				<table className="table-zebra w-full border-collapse text-xs">
					<thead>
						<tr>
							<th className="border border-black px-2 py-1">No</th>
							<th className="border border-black px-2 py-1">Kode</th>
							<th className="border border-black px-2 py-1 text-left">
								Mata Kuliah
							</th>
							<th className="border border-black px-2 py-1">SKS</th>
							<th className="border border-black px-2 py-1 text-left">Dosen</th>
						</tr>
					</thead>
					<tbody>
						{view.items.map((i, idx) => (
							<tr key={i.id}>
								<td className="border border-black px-2 py-1 text-center">
									{idx + 1}
								</td>
								<td className="border border-black px-2 py-1">{i.code}</td>
								<td className="border border-black px-2 py-1">
									{i.name}
									{i.isRepeat ? " (Mengulang)" : ""}
								</td>
								<td className="border border-black px-2 py-1 text-center">
									{i.sks}
								</td>
								<td className="border border-black px-2 py-1">{i.dosen}</td>
							</tr>
						))}
						<tr>
							<td
								colSpan={3}
								className="border border-black px-2 py-1 text-right font-bold"
							>
								Total SKS
							</td>
							<td className="border border-black px-2 py-1 text-center font-bold">
								{view.totalSks}
							</td>
							<td className="border border-black" />
						</tr>
					</tbody>
				</table>
				<div className="mt-10 grid grid-cols-3 gap-4 text-center text-xs">
					<div>
						<p>Mahasiswa,</p>
						<div className="h-16" />
						<p className="font-bold underline">{view.student.name}</p>
						<p>NIM {view.student.nim || "-"}</p>
					</div>
					<div>
						<p>Pembimbing Akademik,</p>
						<div className="h-16" />
						<p className="font-bold underline">
							{view.student.paName || "........................"}
						</p>
					</div>
					<div>
						<p>Kepala Bagian Akademik,</p>
						<div className="h-16" />
						<p className="font-bold underline">........................</p>
					</div>
				</div>
			</div>
		</section>
	);
}
