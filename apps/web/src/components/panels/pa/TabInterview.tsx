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
import type { InterviewFormState, InterviewLog } from "./types";

interface TabInterviewProps {
	studentId: number;
	interviewLogs: InterviewLog[];
	canEdit: boolean;
	isSaving: boolean;
	onAddInterview: (form: InterviewFormState) => Promise<void>;
	onDeleteInterview: (id: number) => Promise<void>;
}

export function TabInterview({
	studentId,
	interviewLogs,
	canEdit,
	isSaving,
	onAddInterview,
	onDeleteInterview,
}: TabInterviewProps) {
	const [form, setForm] = useState<InterviewFormState>({
		interviewDate: new Date().toISOString().split("T")[0],
		companyName: "",
		country: "",
		result: "Menunggu",
		notes: "",
	});

	const handleAdd = async () => {
		if (!form.companyName.trim()) {
			toast.error("Nama perusahaan harus diisi");
			return;
		}
		await onAddInterview(form);
		setForm({
			interviewDate: new Date().toISOString().split("T")[0],
			companyName: "",
			country: "",
			result: "Menunggu",
			notes: "",
		});
	};

	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
				<h3 className="text-base font-semibold text-slate-900">
					Pendampingan interview
				</h3>
				<p className="shrink-0 text-sm text-slate-500 tabular-nums">
					{interviewLogs.length} Sesi Interview
				</p>
			</div>
			<div className="space-y-6 p-4 sm:p-6">
				{/* Form Tambah */}
				{canEdit && (
					<div className="space-y-4 pb-2 sm:rounded-lg sm:border sm:border-slate-200 sm:p-4">
						<h4 className="text-sm font-semibold text-slate-900">
							Interview baru
						</h4>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
							<div>
								<label
									htmlFor="pa-interview-1"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Tanggal Interview *
								</label>
								<Input
									id="pa-interview-1"
									type="date"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.interviewDate}
									onChange={(e) =>
										setForm({ ...form, interviewDate: e.target.value })
									}
								/>
							</div>
							<div>
								<label
									htmlFor="pa-interview-2"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Nama Perusahaan *
								</label>
								<Input
									id="pa-interview-2"
									placeholder="Contoh: Hilton Tokyo"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.companyName}
									onChange={(e) =>
										setForm({ ...form, companyName: e.target.value })
									}
								/>
							</div>
							<div>
								<label
									htmlFor="pa-interview-3"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Negara Tujuan
								</label>
								<Input
									id="pa-interview-3"
									placeholder="Contoh: Jepang / Jerman"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.country}
									onChange={(e) =>
										setForm({ ...form, country: e.target.value })
									}
								/>
							</div>
							<div>
								<label
									htmlFor="pa-interview-4"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Hasil Interview *
								</label>
								<Select
									value={form.result}
									onValueChange={(val) =>
										setForm({ ...form, result: val as string })
									}
								>
									<SelectTrigger
										id="pa-interview-4"
										className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									>
										<SelectValue placeholder="Hasil" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Menunggu">Menunggu</SelectItem>
										<SelectItem value="Lulus">Lulus</SelectItem>
										<SelectItem value="Tidak Lulus">Tidak Lulus</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						<div>
							<label
								htmlFor="pa-interview-5"
								className="mb-1.5 block text-sm font-medium text-slate-700"
							>
								Catatan Hasil Interview / Masukan Penguji
							</label>
							<Textarea
								id="pa-interview-5"
								placeholder="Catatan pertanyaan yang diajukan, performa bahasa, dan evaluasi hasil interview..."
								className="min-h-24 bg-white text-base sm:text-sm"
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
								Simpan Log Interview
							</Button>
						</div>
					</div>
				)}

				{/* Riwayat Interview */}
				{interviewLogs.length === 0 ? (
					<p className="py-8 text-center text-sm text-slate-500">
						Belum ada riwayat interview.
					</p>
				) : (
					<>
						<ul className="md:hidden -mx-4 divide-y divide-slate-100 border-t border-slate-100 sm:-mx-6 [&>li:nth-child(even)]:bg-(--row-stripe)">
							{interviewLogs.map((log) => (
								<li key={log.id} className="px-4 py-4 sm:px-6">
									<div className="flex items-baseline justify-between gap-3">
										<p className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
											{log.companyName}
										</p>
										<p className="shrink-0 text-xs text-slate-500">
											{new Date(log.interviewDate).toLocaleDateString("id-ID", {
												day: "2-digit",
												month: "short",
												year: "numeric",
											})}
										</p>
									</div>
									{log.notes && (
										<p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]">
											{log.notes}
										</p>
									)}

									<div className="mt-2 flex items-center justify-between gap-3">
										<p className="min-w-0 text-xs text-slate-500 [overflow-wrap:anywhere]">
											{log.country ? `${log.country} · ` : ""}
											<span
												className={
													log.result === "Tidak Lulus"
														? "font-medium text-rose-700"
														: log.result === "Lulus"
															? "font-medium text-slate-900"
															: "text-slate-600"
												}
											>
												{log.result}
											</span>
										</p>
										{canEdit && (
											<button
												type="button"
												onClick={() => onDeleteInterview(log.id)}
												aria-label="Hapus log interview ini"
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
											Tanggal
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Perusahaan
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Hasil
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
									{interviewLogs.map((log) => (
										<TableRow key={log.id} className="border-slate-100">
											<TableCell className="pl-4 align-top text-sm whitespace-nowrap text-slate-700 sm:pl-6">
												{new Date(log.interviewDate).toLocaleDateString(
													"id-ID",
													{ day: "2-digit", month: "short", year: "numeric" },
												)}
											</TableCell>
											<TableCell className="align-top">
												<span className="text-sm font-semibold text-slate-900">
													{log.companyName}
												</span>
												{log.country && (
													<span className="block text-xs text-slate-500">
														{log.country}
													</span>
												)}
											</TableCell>
											<TableCell
												className={`align-top text-sm whitespace-nowrap ${log.result === "Tidak Lulus" ? "font-medium text-rose-700" : log.result === "Lulus" ? "font-medium text-slate-900" : "text-slate-600"}`}
											>
												{log.result}
											</TableCell>
											<TableCell className="align-top">
												<p
													className="line-clamp-2 max-w-md text-sm whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]"
													title={log.notes || undefined}
												>
													{log.notes || "-"}
												</p>
											</TableCell>
											<TableCell className="pr-4 text-right align-top sm:pr-6">
												{canEdit && (
													<button
														type="button"
														onClick={() => onDeleteInterview(log.id)}
														aria-label="Hapus log interview ini"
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
