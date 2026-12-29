"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { CounselingFormState, CounselingLog } from "./types";

interface TabKonselingProps {
	studentId: number;
	counselingLogs: CounselingLog[];
	canEdit: boolean;
	isSaving: boolean;
	onAddCounseling: (form: CounselingFormState) => Promise<void>;
	onDeleteCounseling: (id: number) => Promise<void>;
}

export function TabKonseling({
	studentId,
	counselingLogs,
	canEdit,
	isSaving,
	onAddCounseling,
	onDeleteCounseling,
}: TabKonselingProps) {
	const [form, setForm] = useState<CounselingFormState>({
		type: "konseling",
		date: new Date().toISOString().split("T")[0],
		condition: "Stabil",
		notes: "",
	});

	const handleAdd = async () => {
		if (!form.notes.trim()) {
			toast.error("Catatan konseling harus diisi");
			return;
		}

		await onAddCounseling(form);
		setForm({
			type: "konseling",
			date: new Date().toISOString().split("T")[0],
			condition: "Stabil",
			notes: "",
		});
	};

	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
				<h3 className="text-base font-semibold text-slate-900">
					Log konseling
				</h3>
				<p className="shrink-0 text-sm text-slate-500 tabular-nums">
					{counselingLogs.length} sesi
				</p>
			</div>

			<div className="space-y-6 p-4 sm:p-6">
				{/* Form tambah */}
				{canEdit && (
					<div className="space-y-4 pb-2 sm:rounded-lg sm:border sm:border-slate-200 sm:p-4">
						<h4 className="text-sm font-semibold text-slate-900">Sesi baru</h4>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
							<div>
								<label
									htmlFor="pa-konseling-1"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Tipe Konseling
								</label>
								<Select
									value={form.type ?? "konseling"}
									onValueChange={(val) =>
										setForm({ ...form, type: val as string })
									}
								>
									<SelectTrigger
										id="pa-konseling-1"
										className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									>
										<SelectValue placeholder="Tipe Sesi">
											{form.type === "konseling_mental"
												? "Konseling Mental / Psikologis"
												: "Sesi Konseling Akademik"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="konseling">
											Sesi Konseling Akademik
										</SelectItem>
										<SelectItem value="konseling_mental">
											Konseling Mental / Psikologis
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div>
								<label
									htmlFor="pa-konseling-2"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Tanggal Sesi *
								</label>
								<Input
									id="pa-konseling-2"
									type="date"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.date}
									onChange={(e) => setForm({ ...form, date: e.target.value })}
								/>
							</div>
							<div>
								<label
									htmlFor="pa-konseling-3"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Status Kondisi Mahasiswa *
								</label>
								<Select
									value={form.condition}
									onValueChange={(val) =>
										setForm({ ...form, condition: val as string })
									}
								>
									<SelectTrigger
										id="pa-konseling-3"
										className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									>
										<SelectValue placeholder="Kondisi">
											{form.condition}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Stabil">Stabil</SelectItem>
										<SelectItem value="Perlu Perhatian">
											Perlu Perhatian
										</SelectItem>
										<SelectItem value="Kritis">Kritis</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div>
							<label
								htmlFor="pa-konseling-4"
								className="mb-1.5 block text-sm font-medium text-slate-700"
							>
								Catatan Hasil Konseling *
							</label>
							<Textarea
								id="pa-konseling-4"
								placeholder="Tuliskan catatan hasil konseling, respon bimbingan, komitmen perubahan, serta tindak lanjut yang disepakati..."
								className="min-h-28 bg-white text-base sm:text-sm"
								value={form.notes}
								onChange={(e) => setForm({ ...form, notes: e.target.value })}
							/>
						</div>

						<div className="flex justify-end">
							<Button
								onClick={handleAdd}
								disabled={isSaving}
								className="h-11 w-full bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:w-auto disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
							>
								Simpan Sesi Konseling
							</Button>
						</div>
					</div>
				)}

				{/* Riwayat konseling */}
				{counselingLogs.length === 0 ? (
					<p className="py-8 text-center text-sm text-slate-500">
						Belum ada riwayat konseling.
					</p>
				) : (
					<>
						<ul className="md:hidden -mx-4 divide-y divide-slate-100 border-t border-slate-100 sm:-mx-6 [&>li:nth-child(even)]:bg-(--row-stripe)">
							{counselingLogs.map((log, idx) => (
								<li key={log.id} className="px-4 py-4 sm:px-6">
									<div className="flex items-baseline justify-between gap-3">
										<p className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{`Sesi #${counselingLogs.length - idx}${log.type === "konseling_mental" ? " · Mental" : ""}`}</p>
										<p className="shrink-0 text-xs text-slate-500">
											{new Date(log.date).toLocaleDateString("id-ID", {
												day: "2-digit",
												month: "short",
												year: "numeric",
											})}
										</p>
									</div>
									<p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]">
										{log.notes}
									</p>

									<div className="mt-2 flex items-center justify-between gap-3">
										<p className="min-w-0 text-xs text-slate-500 [overflow-wrap:anywhere]">
											Kondisi:{" "}
											<span
												className={
													log.condition === "Stabil"
														? "text-slate-700"
														: "font-medium text-rose-700"
												}
											>
												{log.condition}
											</span>
										</p>
										{canEdit && (
											<button
												type="button"
												onClick={() => onDeleteCounseling(log.id)}
												aria-label="Hapus sesi ini"
												className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
											>
												Hapus
											</button>
										)}
									</div>
								</li>
							))}
						</ul>
						<div className="-mx-4 hidden overflow-x-auto border-t border-slate-100 sm:-mx-6 md:block">
							<Table>
								<TableHeader>
									<TableRow className="border-slate-200">
										<TableHead className="pl-4 text-xs font-semibold text-slate-600 sm:pl-6">
											Sesi
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Tanggal
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Kondisi
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Catatan
										</TableHead>
										<TableHead className="pr-4 text-right text-xs font-semibold text-slate-600 sm:pr-6">
											Aksi
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{counselingLogs.map((log, idx) => (
										<TableRow key={log.id} className="border-slate-100">
											<TableCell className="pl-4 align-top sm:pl-6">
												<span className="font-semibold text-slate-900">
													#{counselingLogs.length - idx}
												</span>
												{log.type === "konseling_mental" && (
													<span className="block text-xs text-slate-500">
														Mental
													</span>
												)}
											</TableCell>
											<TableCell className="align-top whitespace-nowrap text-sm text-slate-700">
												{new Date(log.date).toLocaleDateString("id-ID", {
													day: "2-digit",
													month: "short",
													year: "numeric",
												})}
											</TableCell>
											<TableCell
												className={`align-top text-sm whitespace-nowrap ${log.condition === "Stabil" ? "text-slate-700" : "font-medium text-rose-700"}`}
											>
												{log.condition}
											</TableCell>
											<TableCell className="align-top">
												<p
													className="line-clamp-2 max-w-md text-sm whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]"
													title={log.notes}
												>
													{log.notes}
												</p>
											</TableCell>
											<TableCell className="pr-4 text-right align-top sm:pr-6">
												{canEdit && (
													<button
														type="button"
														onClick={() => onDeleteCounseling(log.id)}
														aria-label={`Hapus sesi #${counselingLogs.length - idx}`}
														className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 md:h-9 text-rose-700 hover:bg-rose-50"
													>
														Hapus
													</button>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</>
				)}
			</div>
		</section>
	);
}
