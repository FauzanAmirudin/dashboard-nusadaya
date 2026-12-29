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
import type { TripartiteFormState, TripartiteLog } from "./types";

interface TabTripartitProps {
	studentId: number;
	tripartiteLogs: TripartiteLog[];
	canEdit: boolean;
	isSaving: boolean;
	onAddTripartite: (form: TripartiteFormState) => Promise<void>;
	onDeleteTripartite: (id: number) => Promise<void>;
}

export function TabTripartit({
	studentId,
	tripartiteLogs,
	canEdit,
	isSaving,
	onAddTripartite,
	onDeleteTripartite,
}: TabTripartitProps) {
	const [form, setForm] = useState<TripartiteFormState>({
		contactType: "Orang Tua",
		contactName: "",
		contactDate: new Date().toISOString().split("T")[0],
		summary: "",
		result: "",
	});

	const handleAdd = async () => {
		if (!form.summary.trim()) {
			toast.error("Ringkasan pembicaraan harus diisi");
			return;
		}
		await onAddTripartite(form);
		setForm({
			contactType: "Orang Tua",
			contactName: "",
			contactDate: new Date().toISOString().split("T")[0],
			summary: "",
			result: "",
		});
	};

	return (
		<section className="rounded-xl border border-slate-200 bg-white">
			<div className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
				<h3 className="text-base font-semibold text-slate-900">
					Komunikasi tripartit
				</h3>
				<p className="shrink-0 text-sm text-slate-500 tabular-nums">
					{tripartiteLogs.length} Catatan
				</p>
			</div>
			<div className="space-y-6 p-4 sm:p-6">
				{/* Form Tambah */}
				{canEdit && (
					<div className="space-y-4 pb-2 sm:rounded-lg sm:border sm:border-slate-200 sm:p-4">
						<h4 className="text-sm font-semibold text-slate-900">
							Catatan baru
						</h4>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
							<div>
								<label
									htmlFor="pa-tripartit-1"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Pihak Dihubungi *
								</label>
								<Select
									value={form.contactType}
									onValueChange={(val) =>
										setForm({ ...form, contactType: val as string })
									}
								>
									<SelectTrigger
										id="pa-tripartit-1"
										className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									>
										<SelectValue placeholder="Pihak Dihubungi" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="Orang Tua">Orang Tua / Wali</SelectItem>
										<SelectItem value="Mitra PJTKI">Mitra PJTKI</SelectItem>
										<SelectItem value="Koordinator Lapangan">
											Koordinator Lapangan
										</SelectItem>
										<SelectItem value="Instansi / Sponsor">
											Instansi / Sponsor
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
							<div>
								<label
									htmlFor="pa-tripartit-2"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Tanggal Kontak *
								</label>
								<Input
									id="pa-tripartit-2"
									type="date"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.contactDate}
									onChange={(e) =>
										setForm({ ...form, contactDate: e.target.value })
									}
								/>
							</div>
							<div>
								<label
									htmlFor="pa-tripartit-3"
									className="mb-1.5 block text-sm font-medium text-slate-700"
								>
									Nama Kontak (Opsional)
								</label>
								<Input
									id="pa-tripartit-3"
									placeholder="Contoh: Bpk. Sugeng (Ayah)"
									className="h-11 bg-white text-base sm:h-10 sm:text-sm"
									value={form.contactName}
									onChange={(e) =>
										setForm({ ...form, contactName: e.target.value })
									}
								/>
							</div>
						</div>

						<div>
							<label
								htmlFor="pa-tripartit-4"
								className="mb-1.5 block text-sm font-medium text-slate-700"
							>
								Ringkasan Pembicaraan *
							</label>
							<Textarea
								id="pa-tripartit-4"
								placeholder="Tulis ringkasan hasil komunikasi atau diskusi tripartit..."
								className="min-h-24 bg-white text-base sm:text-sm"
								value={form.summary}
								onChange={(e) => setForm({ ...form, summary: e.target.value })}
							/>
						</div>

						<div>
							<label
								htmlFor="pa-tripartit-5"
								className="mb-1.5 block text-sm font-medium text-slate-700"
							>
								Tindak Lanjut / Kesepakatan Hasil
							</label>
							<Input
								id="pa-tripartit-5"
								placeholder="Contoh: Orang tua menyetujui jadwal tambahan bimbingan"
								className="h-11 bg-white text-base sm:h-10 sm:text-sm"
								value={form.result}
								onChange={(e) => setForm({ ...form, result: e.target.value })}
							/>
						</div>

						<div className="flex justify-end">
							<Button
								onClick={handleAdd}
								disabled={isSaving}
								className="h-11 w-full bg-[#0517B0] text-white hover:bg-[#0517B0]/90 sm:w-auto disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
							>
								Simpan Catatan Tripartit
							</Button>
						</div>
					</div>
				)}

				{/* Riwayat Tripartit */}
				{tripartiteLogs.length === 0 ? (
					<p className="py-8 text-center text-sm text-slate-500">
						Belum ada catatan tripartit.
					</p>
				) : (
					<>
						<ul className="md:hidden -mx-4 divide-y divide-slate-100 border-t border-slate-100 sm:-mx-6 [&>li:nth-child(even)]:bg-(--row-stripe)">
							{tripartiteLogs.map((log) => (
								<li key={log.id} className="px-4 py-4 sm:px-6">
									<div className="flex items-baseline justify-between gap-3">
										<p className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
											{log.contactType}
										</p>
										<p className="shrink-0 text-xs text-slate-500">
											{new Date(log.contactDate).toLocaleDateString("id-ID", {
												day: "2-digit",
												month: "short",
												year: "numeric",
											})}
										</p>
									</div>
									<p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]">
										{log.summary}
									</p>
									{log.result && (
										<p className="mt-1.5 text-sm text-slate-700">
											<span className="font-medium text-slate-900">Hasil:</span>{" "}
											{log.result}
										</p>
									)}
									<div className="mt-2 flex items-center justify-between gap-3">
										<p className="min-w-0 text-xs text-slate-500 [overflow-wrap:anywhere]">
											{log.contactName || "-"}
										</p>
										{canEdit && (
											<button
												type="button"
												onClick={() => onDeleteTripartite(log.id)}
												aria-label="Hapus log ini"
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
											Pihak
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Ringkasan
										</TableHead>
										<TableHead className="text-xs font-semibold text-slate-600">
											Hasil
										</TableHead>
										<TableHead className="pr-4 text-right text-xs font-semibold text-slate-600 sm:pr-6">
											Aksi
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{tripartiteLogs.map((log) => (
										<TableRow key={log.id} className="border-slate-100">
											<TableCell className="pl-4 align-top text-sm whitespace-nowrap text-slate-700 sm:pl-6">
												{new Date(log.contactDate).toLocaleDateString("id-ID", {
													day: "2-digit",
													month: "short",
													year: "numeric",
												})}
											</TableCell>
											<TableCell className="align-top">
												<span className="text-sm font-semibold text-slate-900">
													{log.contactType}
												</span>
												{log.contactName && (
													<span className="block text-xs text-slate-500">
														{log.contactName}
													</span>
												)}
											</TableCell>
											<TableCell className="align-top">
												<p
													className="line-clamp-2 max-w-md text-sm whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]"
													title={log.summary}
												>
													{log.summary}
												</p>
											</TableCell>
											<TableCell className="align-top">
												<p
													className="line-clamp-2 max-w-md text-sm whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]"
													title={log.result || undefined}
												>
													{log.result || "-"}
												</p>
											</TableCell>
											<TableCell className="pr-4 text-right align-top sm:pr-6">
												{canEdit && (
													<button
														type="button"
														onClick={() => onDeleteTripartite(log.id)}
														aria-label="Hapus log ini"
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
