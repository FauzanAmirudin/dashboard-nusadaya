"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { API_URL, getToken } from "@/lib/eden";

/**
 * Nilai akhir mata kuliah (UI-075): bobot per MK (AKD-122), nilai remedial
 * untuk C-/D/E (AKD-125–127), dan catatan evaluasi akhir semester (AKD-124).
 */

type Weights = {
	attendance: number;
	theory: number;
	practical: number;
	uts: number;
	uas: number;
};

type GradeRow = {
	id: number;
	studentId: number;
	studentName: string | null;
	studentNim: string | null;
	finalScore: number | null;
	grade: string | null;
	remedialScore: number | null;
	mustRepeat: boolean;
	lecturerSemesterNote: string | null;
	isLocked: boolean;
};

const DEFAULT_WEIGHTS: Record<"teori" | "praktik", Weights> = {
	praktik: { attendance: 10, theory: 20, practical: 40, uts: 15, uas: 15 },
	teori: { attendance: 15, theory: 25, practical: 0, uts: 30, uas: 30 },
};

const WEIGHT_FIELDS: { key: keyof Weights; label: string }[] = [
	{ key: "attendance", label: "Kehadiran" },
	{ key: "theory", label: "Tugas / teori" },
	{ key: "practical", label: "Praktik" },
	{ key: "uts", label: "UTS" },
	{ key: "uas", label: "UAS" },
];

const NEEDS_REMEDIAL = ["C-", "D", "E"];

async function call(path: string, init?: RequestInit) {
	const res = await fetch(`${API_URL}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${getToken()}`,
		},
		cache: "no-store",
	});
	const json = await res.json().catch(() => ({}));
	return { ok: res.ok && json?.success !== false, json };
}

export function TabNilaiAkhir({
	courseId,
	courseType,
	gradeWeights,
	canEdit,
	onSaved,
}: {
	courseId: number;
	courseType: string;
	gradeWeights: Weights | null | undefined;
	canEdit: boolean;
	onSaved?: () => void;
}) {
	const base =
		gradeWeights ??
		DEFAULT_WEIGHTS[courseType === "praktik" ? "praktik" : "teori"];
	const [weights, setWeights] = useState<Weights>(base);
	const [rows, setRows] = useState<GradeRow[]>([]);
	const [drafts, setDrafts] = useState<
		Record<number, { remedial: string; note: string }>
	>({});
	const [saving, setSaving] = useState<number | "weights" | null>(null);

	const total = Object.values(weights).reduce((a, b) => a + (b || 0), 0);

	const load = async () => {
		const { ok, json } = await call(`/courses/${courseId}/grades`);
		if (!ok) return;
		const list = (json.data || []) as GradeRow[];
		list.sort((a, b) =>
			(a.studentName || "").localeCompare(b.studentName || ""),
		);
		setRows(list);
		setDrafts(
			Object.fromEntries(
				list.map((r) => [
					r.id,
					{
						remedial: r.remedialScore?.toString() ?? "",
						note: r.lecturerSemesterNote ?? "",
					},
				]),
			),
		);
	};

	useEffect(() => {
		load();
	}, [courseId]);

	const saveWeights = async () => {
		setSaving("weights");
		const { ok, json } = await call(`/courses/${courseId}/grade-weights`, {
			method: "PUT",
			body: JSON.stringify(weights),
		});
		setSaving(null);
		if (!ok) {
			toast.error(json?.message || "Bobot belum tersimpan");
			return;
		}
		toast.success("Bobot nilai disimpan, nilai peserta dihitung ulang");
		await load();
		onSaved?.();
	};

	const saveRow = async (row: GradeRow) => {
		const draft = drafts[row.id];
		const payload: Record<string, unknown> = {
			lecturerSemesterNote: draft.note.trim() || null,
		};
		if (
			NEEDS_REMEDIAL.includes(row.grade || "") ||
			row.remedialScore !== null
		) {
			payload.remedialScore =
				draft.remedial === ""
					? null
					: Math.max(0, Math.min(100, Number(draft.remedial)));
		}
		setSaving(row.id);
		const { ok, json } = await call(
			`/students/${row.studentId}/course-grades/${row.id}`,
			{ method: "PATCH", body: JSON.stringify(payload) },
		);
		setSaving(null);
		if (!ok) {
			toast.error(json?.message || "Belum tersimpan");
			return;
		}
		toast.success(`Nilai ${row.studentName} disimpan`);
		await load();
	};

	return (
		<div className="space-y-6">
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
				<div>
					<h3 className="text-base font-semibold text-slate-900">
						Bobot nilai mata kuliah
					</h3>
					<p className="text-sm text-slate-500">
						Diatur Bagian Akademik atau dosen pengampu. Total wajib 100%.
					</p>
				</div>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
					{WEIGHT_FIELDS.map((f) => (
						<div key={f.key} className="space-y-1.5">
							<Label htmlFor={`w-${f.key}`}>{f.label} (%)</Label>
							<Input
								id={`w-${f.key}`}
								type="number"
								min={0}
								max={100}
								value={weights[f.key]}
								onChange={(e) =>
									setWeights({
										...weights,
										[f.key]: Number(e.target.value) || 0,
									})
								}
								disabled={!canEdit}
								className="h-11"
							/>
						</div>
					))}
				</div>
				<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
					<p
						className={`text-sm font-medium tabular-nums ${
							total === 100 ? "text-emerald-700" : "text-rose-700"
						}`}
					>
						Total {total}%
					</p>
					{canEdit && (
						<Button
							onClick={saveWeights}
							disabled={total !== 100 || saving === "weights"}
							className="h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
						>
							{saving === "weights" ? "Menyimpan..." : "Simpan bobot"}
						</Button>
					)}
				</div>
			</section>

			<section className="rounded-xl border border-slate-200 bg-white">
				<div className="p-4 sm:px-6">
					<h3 className="text-base font-semibold text-slate-900">
						Nilai akhir, remedial & catatan
					</h3>
					<p className="text-sm text-slate-500">
						Nilai C-, D, atau E bisa diberi tugas perbaikan. Lulus remedial naik
						paling tinggi ke C; tetap di bawah C berarti wajib mengulang.
					</p>
				</div>
				{rows.length === 0 ? (
					<p className="border-t border-slate-100 px-4 py-5 text-sm text-slate-500 sm:px-6">
						Belum ada nilai peserta.
					</p>
				) : (
					<ul className="divide-y divide-slate-100 border-t border-slate-100">
						{rows.map((r) => {
							const needsRemedial =
								NEEDS_REMEDIAL.includes(r.grade || "") ||
								r.remedialScore !== null;
							const draft = drafts[r.id] || { remedial: "", note: "" };
							return (
								<li key={r.id} className="space-y-3 px-4 py-4 sm:px-6">
									<div className="flex flex-wrap items-baseline justify-between gap-2">
										<div className="min-w-0">
											<p className="font-medium text-slate-900 break-words">
												{r.studentName}
											</p>
											<p className="text-xs text-slate-500">
												{r.studentNim || "-"}
											</p>
										</div>
										<p className="text-sm tabular-nums">
											<span className="text-slate-500">Skor </span>
											{r.finalScore ?? "-"}
											<span className="ml-2 font-semibold text-slate-900">
												{r.grade || "-"}
											</span>
											{r.mustRepeat && (
												<span className="ml-2 font-medium text-rose-700">
													· wajib mengulang
												</span>
											)}
											{r.isLocked && (
												<span className="ml-2 text-slate-500">· terkunci</span>
											)}
										</p>
									</div>
									<div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
										{needsRemedial ? (
											<div className="space-y-1.5">
												<Label htmlFor={`rem-${r.id}`}>Nilai remedial</Label>
												<Input
													id={`rem-${r.id}`}
													type="number"
													min={0}
													max={100}
													value={draft.remedial}
													onChange={(e) =>
														setDrafts({
															...drafts,
															[r.id]: { ...draft, remedial: e.target.value },
														})
													}
													disabled={!canEdit || r.isLocked}
													className="h-11"
												/>
											</div>
										) : (
											<div className="hidden sm:block" />
										)}
										<div className="space-y-1.5">
											<Label htmlFor={`note-${r.id}`}>
												Catatan akhir semester (tampil di KHS)
											</Label>
											<Textarea
												id={`note-${r.id}`}
												value={draft.note}
												onChange={(e) =>
													setDrafts({
														...drafts,
														[r.id]: { ...draft, note: e.target.value },
													})
												}
												disabled={!canEdit || r.isLocked}
												className="min-h-11"
												rows={1}
											/>
										</div>
										{canEdit && !r.isLocked && (
											<Button
												variant="outline"
												onClick={() => saveRow(r)}
												disabled={saving === r.id}
												className="h-11"
											>
												Simpan
											</Button>
										)}
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}
