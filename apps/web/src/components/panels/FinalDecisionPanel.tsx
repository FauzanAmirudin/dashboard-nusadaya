"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useRealtime } from "@/hooks/useRealtime";
import { api, authFetch } from "@/lib/eden";
import {
	type FinalDecisionData,
	formatTanggal,
	type KeputusanKey,
	keputusanConfig,
} from "./final-decision/config";
import { DecisionHistory } from "./final-decision/DecisionHistory";
import { TaiwanChecks } from "./final-decision/TaiwanChecks";

export function FinalDecisionPanel({
	studentId,
	onUpdate,
	userRole,
}: {
	studentId: number;
	onUpdate: () => void;
	userRole: string;
}) {
	const [data, setData] = useState<FinalDecisionData | null>(null);
	const [isLoading, setIsLoading] = useState(true);

	const [selectedDecision, setSelectedDecision] = useState<string>("menunggu");
	const [notes, setNotes] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);

	const [isUploadingSK, setIsUploadingSK] = useState(false);

	// Dosen & PA berada di bawah Akademik: keduanya tidak lagi memberi ACC terpisah.
	const isAllPanelsAcc = data
		? Boolean(
				data.pmbAcc?.isAcc &&
					data.crmAcc?.isAcc &&
					data.financeAcc?.isAcc &&
					data.academicAcc?.isAcc &&
					data.internshipAcc?.isAcc,
			)
		: false;

	// Direksi (evaluator) & superadmin boleh menetapkan keputusan, persetujuan Direktur & SK — sama dengan izin server.
	const canDecide = userRole === "superadmin" || userRole === "evaluator";
	const canEdit = canDecide && isAllPanelsAcc;

	// Nilai terakhir dari server: pilihan yang belum disimpan tidak ditimpa
	const savedForm = useRef<{ decision: string; notes: string } | null>(null);
	const formRef = useRef({ decision: selectedDecision, notes });
	formRef.current = { decision: selectedDecision, notes };

	const fetchData = async (silent = false) => {
		if (!silent) setIsLoading(true);
		const res =
			await api.students[studentId.toString()]["final-decision"].get();
		if (res.data?.success && res.data.data) {
			const fetched = res.data.data as FinalDecisionData;
			const next = {
				decision: fetched.decision?.evaluatorDecision || "menunggu",
				notes: fetched.decision?.evaluatorNotes || "",
			};
			const current = formRef.current;
			const dirty =
				silent &&
				savedForm.current !== null &&
				(current.decision !== savedForm.current.decision ||
					current.notes !== savedForm.current.notes);
			setData(fetched);
			if (!dirty) {
				setSelectedDecision(next.decision);
				setNotes(next.notes);
			}
			savedForm.current = next;
		}
		if (!silent) setIsLoading(false);
	};

	useEffect(() => {
		fetchData();
	}, [studentId]);

	// Status ACC panel lain bisa berubah kapan saja
	useRealtime(() => fetchData(true), { studentId });

	const handleSave = async () => {
		setIsSubmitting(true);
		const res = await api.students[studentId.toString()][
			"final-decision"
		].patch({
			evaluatorDecision: selectedDecision as "layak_berangkat" | "remedial",
			evaluatorNotes: notes,
		});

		if (res.data?.success) {
			toast.success("Keputusan final berhasil disimpan");
			fetchData();
			onUpdate();
		} else {
			toast.error(
				(res.error?.value as any)?.message ||
					res.data?.message ||
					"Gagal menyimpan keputusan",
			);
		}
		setIsSubmitting(false);
	};

	const handleUploadSK = async (file: File) => {
		setIsUploadingSK(true);
		try {
			const formData = new FormData();
			formData.append("file", file);
			const res = await authFetch(
				`/students/${studentId}/final-decision/sk-upload`,
				{ method: "POST", body: formData },
			);
			const result = await res.json();
			if (result.success) {
				toast.success("SK bertanda tangan berhasil diunggah");
				fetchData();
				onUpdate();
			} else {
				toast.error(
					`Gagal mengunggah SK: ${result.message || "Unknown error"}`,
				);
			}
		} catch {
			toast.error("Terjadi kesalahan saat mengunggah SK");
		}
		setIsUploadingSK(false);
	};

	const handleDeleteSK = async () => {
		setIsSubmitting(true);
		const res =
			await api.students[studentId.toString()]["final-decision"][
				"sk-document"
			].delete();

		if (res.data?.success) {
			toast.success("Dokumen SK berhasil dihapus");
			fetchData();
			onUpdate();
		} else {
			toast.error(
				(res.error?.value as any)?.message ||
					res.data?.message ||
					"Gagal menghapus dokumen SK",
			);
		}
		setIsSubmitting(false);
	};

	if (isLoading || !data) {
		return (
			<div className="p-8 text-center text-slate-500">
				Memuat data evaluasi...
			</div>
		);
	}

	const activeConf =
		keputusanConfig[data.decision.evaluatorDecision as KeputusanKey] ||
		keputusanConfig.menunggu;
	const isApproved = Boolean(data.decision.isApprovedByDirector);
	const isRemedial = selectedDecision === "remedial";
	const canSubmit =
		(selectedDecision === "layak_berangkat" || isRemedial) &&
		!(isRemedial && !notes.trim()) &&
		// Data lama bisa Layak Berangkat tanpa persetujuan Direktur: tetap boleh ditetapkan ulang.
		(selectedDecision !== data.decision.evaluatorDecision ||
			notes !== (data.decision.evaluatorNotes || "") ||
			(selectedDecision === "layak_berangkat" && !isApproved));
	const isTaiwan = Boolean(
		data.academicData?.taiwanCohort ||
			data.student.destinationCountry?.toLowerCase().includes("taiwan"),
	);
	const divisions = [
		{ id: "PMB", acc: data.pmbAcc },
		{ id: "CRM", acc: data.crmAcc },
		{ id: "Finance", acc: data.financeAcc },
		{ id: "Akademik", acc: data.academicAcc },
		{ id: "Magang", acc: data.internshipAcc },
	];
	const belumAcc = divisions.filter((d) => !d.acc?.isAcc).map((d) => d.id);
	// ACC divisi bisa dicabut setelah keputusan dibuat: keputusannya perlu ditinjau
	const needsReview =
		belumAcc.length > 0 &&
		(isApproved || data.decision.evaluatorDecision === "layak_berangkat");
	const accByName = (acc: any) =>
		typeof acc?.accBy === "object" && acc?.accBy?.fullName
			? acc.accBy.fullName.split(" ")[0]
			: typeof acc?.accBy === "string"
				? acc.accBy.split(" ")[0]
				: "Admin";
	const section = "rounded-xl border border-slate-200 bg-white p-4 sm:p-6";
	const btnH = "h-11 px-4 text-sm font-semibold sm:h-9";

	return (
		<div className="space-y-6">
			{needsReview && (
				<div
					role="alert"
					className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
				>
					<span className="font-semibold">Keputusan perlu ditinjau ulang.</span>{" "}
					Divisi berikut tidak lagi ACC setelah keputusan dibuat:{" "}
					{belumAcc.join(", ")}.
				</div>
			)}

			{/* KEPUTUSAN AKTIF */}
			<section
				className={`${section} flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between`}
			>
				<div className="min-w-0">
					<p className="text-sm text-slate-500">Keputusan Aktif</p>
					<h2 className={`mt-0.5 text-xl font-bold ${activeConf.text}`}>
						{activeConf.label}
					</h2>
					{isApproved && (
						<p className="mt-1 text-sm font-semibold text-[#0517B0]">
							Disetujui Direktur
						</p>
					)}
					<p className="mt-1 text-xs text-slate-500">
						{data.decision.decidedAt
							? `Ditetapkan ${formatTanggal(data.decision.decidedAt)} oleh ${
									data.decision.decidedBy?.fullName || "-"
								}`
							: "Belum ada penetapan"}
					</p>
				</div>

				{isApproved && (
					<div className="flex flex-col gap-2 sm:items-end">
						<Link
							href={`/dashboard/finalisasi/${studentId}/sk`}
							className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#0517B0] px-4 text-sm font-semibold text-white hover:bg-[#04128A] sm:h-9 sm:w-auto"
						>
							Unduh SK
						</Link>
						{canEdit && (
							<div className="space-y-1">
								<Label htmlFor="sk-file" className="text-xs text-slate-600">
									{isUploadingSK
										? "Mengunggah..."
										: "Unggah SK bertanda tangan (opsional, PDF maks. 5MB)"}
								</Label>
								<Input
									id="sk-file"
									type="file"
									accept="application/pdf"
									disabled={isUploadingSK}
									className="h-11 sm:h-9"
									onChange={(e) => {
										const file = e.target.files?.[0];
										e.target.value = "";
										if (file) handleUploadSK(file);
									}}
								/>
							</div>
						)}
					</div>
				)}
			</section>

			{/* PERSETUJUAN DIVISI */}
			<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
				<div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-6">
					<h3 className="text-base font-semibold text-slate-900">
						Persetujuan Divisi
					</h3>
					{data.decision.skDocumentUrl && (
						<div className="flex items-center gap-1">
							<a
								href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}${data.decision.skDocumentUrl}`}
								target="_blank"
								rel="noreferrer"
								className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-[#0517B0] hover:bg-blue-50 sm:min-h-9"
							>
								Lihat SK Direktur
							</a>
							{canEdit && (
								<AlertDialog>
									<AlertDialogTrigger
										render={(props: any) => (
											<Button
												{...props}
												variant="outline"
												className="size-11 border-rose-200 p-0 text-rose-600 hover:bg-rose-50 sm:size-9"
												disabled={isSubmitting}
												aria-label="Hapus SK Direktur"
												title="Hapus SK Direktur"
											>
												<Trash2 className="size-4" />
											</Button>
										)}
									/>
									<AlertDialogContent>
										<AlertDialogHeader>
											<AlertDialogTitle>Hapus SK Direktur?</AlertDialogTitle>
											<AlertDialogDescription>
												Tindakan ini akan menghapus dokumen SK secara permanen
												dari sistem. Anda bisa mengunggah SK baru nantinya.
											</AlertDialogDescription>
										</AlertDialogHeader>
										<AlertDialogFooter>
											<AlertDialogCancel disabled={isSubmitting}>
												Batal
											</AlertDialogCancel>
											<AlertDialogAction
												onClick={handleDeleteSK}
												className="bg-rose-600 text-white hover:bg-rose-700"
												disabled={isSubmitting}
											>
												{isSubmitting ? "Menghapus..." : "Ya, Hapus SK"}
											</AlertDialogAction>
										</AlertDialogFooter>
									</AlertDialogContent>
								</AlertDialog>
							)}
						</div>
					)}
				</div>
				<ul className="mt-2 divide-y divide-slate-100">
					{divisions.map((mod) => (
						<li
							key={mod.id}
							className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6"
						>
							<span className="font-medium text-slate-800">{mod.id}</span>
							{mod.acc?.isAcc ? (
								<span className="text-right">
									<span className="font-semibold text-emerald-700">ACC</span>
									<span className="text-slate-500">
										{" "}
										· oleh {accByName(mod.acc)}
									</span>
								</span>
							) : (
								<span className="text-slate-400">Menunggu</span>
							)}
						</li>
					))}
				</ul>
			</section>

			{/* UBAH KEPUTUSAN */}
			<section className={section}>
				<h3 className="text-base font-semibold text-slate-900">
					Ubah Keputusan
				</h3>
				{!canEdit && (
					<p className="mt-1 text-sm text-amber-700">
						{canDecide
							? `Keputusan belum bisa ditetapkan. Divisi yang belum ACC: ${belumAcc.join(", ")}.`
							: "Akses ditolak. Hanya Direksi atau Super Admin yang dapat mengubah form ini."}
					</p>
				)}

				<div
					aria-disabled={!canEdit}
					className={`mt-4 space-y-5 ${!canEdit ? "pointer-events-none opacity-60" : ""}`}
				>
					<RadioGroup
						value={selectedDecision}
						onValueChange={setSelectedDecision}
						className="space-y-2"
					>
						{(["layak_berangkat", "remedial"] as const).map((key) => {
							const conf = keputusanConfig[key];
							return (
								<Label
									key={key}
									htmlFor={key}
									className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-4 py-3 hover:bg-slate-50 has-data-checked:border-[#0517B0] has-data-checked:bg-[#0517B0]/5"
								>
									<RadioGroupItem value={key} id={key} className="mt-0.5" />
									<span className="flex-1">
										<span className="block text-sm font-semibold text-slate-900">
											{conf.label}
										</span>
										<span className="block text-sm font-normal text-slate-500">
											{conf.description}
										</span>
									</span>
								</Label>
							);
						})}
					</RadioGroup>

					<div className="space-y-1.5">
						<Label
							htmlFor="decision-notes"
							className="text-sm font-semibold text-slate-900"
						>
							Alasan / Catatan Evaluasi {isRemedial ? "(wajib)" : "(opsional)"}
						</Label>
						<Textarea
							id="decision-notes"
							placeholder="Tuliskan catatan atau alasan mendetail mengenai keputusan ini..."
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							className="min-h-[120px] resize-none"
						/>
					</div>

					{canEdit && (
						<div className="flex justify-end">
							<AlertDialog>
								<AlertDialogTrigger
									render={(props: any) => (
										<Button
											{...props}
											disabled={isSubmitting || !canSubmit}
											className={`${btnH} w-full bg-[#0517B0] text-white hover:bg-[#04128A] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto`}
										>
											Tetapkan Keputusan
										</Button>
									)}
								/>
								<AlertDialogContent>
									<AlertDialogHeader>
										<AlertDialogTitle>
											Konfirmasi Keputusan Final
										</AlertDialogTitle>
										<AlertDialogDescription>
											Anda akan menetapkan keputusan menjadi{" "}
											<strong>
												{
													keputusanConfig[selectedDecision as KeputusanKey]
														?.label
												}
											</strong>
											.{" "}
											{isRemedial
												? isApproved
													? "Persetujuan Direktur akan dicabut dan SK yang diunggah akan dihapus."
													: ""
												: "Ini sekaligus menjadi persetujuan Direktur."}{" "}
											Tindakan ini akan tercatat permanen di audit log.
										</AlertDialogDescription>
									</AlertDialogHeader>
									<AlertDialogFooter>
										<AlertDialogCancel>Batal</AlertDialogCancel>
										<AlertDialogAction
											onClick={handleSave}
											className="bg-[#0517B0] text-white hover:bg-[#04128A]"
										>
											Ya, Tetapkan
										</AlertDialogAction>
									</AlertDialogFooter>
								</AlertDialogContent>
							</AlertDialog>
						</div>
					)}
				</div>
			</section>

			{isTaiwan && <TaiwanChecks data={data} studentId={studentId} />}

			<DecisionHistory logs={data.logs} />
		</div>
	);
}
