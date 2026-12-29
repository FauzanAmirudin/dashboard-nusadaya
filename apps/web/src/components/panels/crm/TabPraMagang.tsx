"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import {
	canTakePraMagang,
	ODS_MIN_PRAMAGANG,
	praMagangMaxEnd,
} from "@/utils/panel-logic";
import { PraMagangVideoReview } from "./PraMagangVideoReview";

interface TabPraMagangProps {
	studentId: number;
	crmState: any;
	fetchCrmData: () => void;
	canEdit: boolean;
	onUpdate: () => void;
	onUpdateField?: (field: string, value: any) => void;
}

export function TabPraMagang({
	studentId,
	crmState,
	fetchCrmData,
	canEdit,
	onUpdate,
	onUpdateField,
}: TabPraMagangProps) {
	const crm = crmState?.crm;
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

	const [isLoading, setIsLoading] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [praMagangDocsCount, setPraMagangDocsCount] = useState<number | null>(
		null,
	);

	const isReportActuallyUploaded =
		praMagangDocsCount !== null
			? praMagangDocsCount > 0
			: Boolean(crm?.isPrammagangReport);

	// Syarat pra magang: ODS selesai minimal ODS_MIN_PRAMAGANG sesi
	const odsDone = useMemo(() => {
		let list: any = crm?.odsDetails;
		if (typeof list === "string") {
			try {
				list = JSON.parse(list);
			} catch {
				list = [];
			}
		}
		return Array.isArray(list) ? list.filter((o) => o?.isDone).length : 0;
	}, [crm?.odsDetails]);
	const praMagangOpen = canTakePraMagang(odsDone);

	// Today's date string in YYYY-MM-DD
	const today = useMemo(() => new Date().toISOString().split("T")[0], []);

	// Form state
	const [startDate, setStartDate] = useState(crm?.pramagangStartDate || "");
	const [endDate, setEndDate] = useState(crm?.pramagangEndDate || "");
	const [industry, setIndustry] = useState(crm?.pramagangIndustry || "");
	const [videoLink, setVideoLink] = useState(crm?.pramagangVideoLink || "");

	useEffect(() => {
		if (crm) {
			setStartDate(crm.pramagangStartDate || "");
			setEndDate(crm.pramagangEndDate || "");
			setIndustry(crm.pramagangIndustry || "");
			setVideoLink(crm.pramagangVideoLink || "");
		}
	}, [crm]);

	const handleSave = async () => {
		const cleanStart = startDate ? startDate.split(/[T ]/)[0] : null;
		const cleanEnd = endDate ? endDate.split(/[T ]/)[0] : null;

		if (cleanStart && cleanStart < today) {
			toast.error(
				"Tanggal mulai pra-magang tidak boleh mundur dari hari ini (" +
					new Date().toLocaleDateString("id-ID", {
						day: "numeric",
						month: "long",
						year: "numeric",
					}) +
					")",
			);
			return;
		}

		const startChanged =
			Boolean(cleanStart) &&
			cleanStart !== (crm?.pramagangStartDate || "").split(/[T ]/)[0];
		if (startChanged && !praMagangOpen) {
			toast.error(
				`Pra magang baru bisa diambil setelah ODS selesai minimal ${ODS_MIN_PRAMAGANG} sesi (saat ini ${odsDone}).`,
			);
			return;
		}

		const endChanged =
			Boolean(cleanEnd) &&
			cleanEnd !== (crm?.pramagangEndDate || "").split(/[T ]/)[0];
		if (
			cleanStart &&
			cleanEnd &&
			(startChanged || endChanged) &&
			praMagangMaxEnd(cleanStart) !== "" &&
			cleanEnd > praMagangMaxEnd(cleanStart)
		) {
			toast.error("Masa pra-magang maksimal 1 bulan sejak tanggal mulai");
			return;
		}

		if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
			toast.error(
				"Tanggal selesai pra-magang tidak boleh lebih awal dari tanggal mulai",
			);
			return;
		}

		setIsLoading(true);
		try {
			const { error } = await api.students[studentId.toString()].crm.patch({
				pramagangStartDate: cleanStart || null,
				pramagangEndDate: cleanEnd || null,
				pramagangIndustry: industry ? industry.trim() : null,
				pramagangVideoLink: videoLink ? videoLink.trim() : null,
			});

			if (error) throw new Error("Gagal menyimpan data Pra Magang");

			toast.success("Data Laporan Pra Magang berhasil disimpan");
			setIsEditing(false);
			fetchCrmData();
			onUpdate();
		} catch (error) {
			toast.error("Terjadi kesalahan saat menyimpan data");
		} finally {
			setIsLoading(false);
		}
	};

	const handleToggleReportApproval = async (approved: boolean) => {
		if (!canEdit) return;
		onUpdateField?.("isPrammagangReport", approved);
		try {
			const { error } = await api.students[studentId.toString()].crm.patch({
				isPrammagangReport: approved,
			});
			if (error)
				throw new Error("Gagal mengubah status persetujuan Laporan Pra-Magang");
			toast.success(
				approved
					? "Laporan Pra-Magang berhasil disetujui (ACC Laporan)!"
					: "Persetujuan Laporan Pra-Magang dibatalkan",
			);
			fetchCrmData();
			onUpdate();
		} catch (e) {
			onUpdateField?.("isPrammagangReport", !approved);
			toast.error("Terjadi kesalahan sistem saat mengubah status persetujuan");
		}
	};

	const handleUploadSuccess = async () => {
		fetchCrmData();
		onUpdate();
	};

	const fmt = (d: string) =>
		new Date(d).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});

	return (
		<div className="space-y-6">
			{/* Data utama pra-magang */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
					<h3 className="text-base font-bold text-slate-900">
						Laporan Pra Magang
					</h3>
					{canEdit && !isEditing && (
						<Button
							variant="outline"
							onClick={() => setIsEditing(true)}
							className="h-11 w-full border-slate-200 text-sm font-semibold text-slate-700 sm:h-10 sm:w-auto"
						>
							Edit data
						</Button>
					)}
				</div>

				<div className="grid gap-5 md:grid-cols-2">
					{/* Masa Pra Magang */}
					<div className="space-y-2 min-w-0">
						<div className="flex items-center justify-between gap-2">
							<Label className="text-xs text-slate-500">Masa pra magang</Label>
							{isEditing && (startDate || endDate) && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => {
										setStartDate("");
										setEndDate("");
										toast.info(
											"Tanggal masa pra-magang direset. Klik 'Simpan Perubahan' untuk mengonfirmasi.",
										);
									}}
									className="h-8 px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700"
								>
									Reset tanggal
								</Button>
							)}
						</div>
						{!isEditing ? (
							<p className="text-sm font-medium text-slate-900">
								{startDate || endDate ? (
									`${startDate ? fmt(startDate) : "..."} s/d ${endDate ? fmt(endDate) : "..."}`
								) : (
									<span className="font-normal text-slate-400">
										Belum ditentukan
									</span>
								)}
							</p>
						) : (
							<div className="space-y-1.5">
								{!praMagangOpen && (
									<p className="text-xs font-medium text-amber-700">
										ODS baru {odsDone}/{ODS_MIN_PRAMAGANG}. Pra magang bisa
										diambil setelah ODS selesai minimal {ODS_MIN_PRAMAGANG}{" "}
										sesi.
									</p>
								)}
								<div className="grid gap-3 sm:grid-cols-2">
									<div>
										<span className="mb-1 block text-xs text-slate-500">
											Tanggal mulai
										</span>
										<Input
											type="date"
											min={today}
											value={startDate ? startDate.split(/[T ]/)[0] : ""}
											onChange={(e) => {
												const val = e.target.value;
												if (val && val < today) {
													toast.error(
														"Tanggal mulai tidak boleh mundur dari hari ini",
													);
													return;
												}
												setStartDate(val);
												if (val) setEndDate(praMagangMaxEnd(val));
											}}
											disabled={isLoading || !praMagangOpen}
											className="h-11 w-full bg-white text-base sm:text-sm"
										/>
									</div>
									<div>
										<span className="mb-1 block text-xs text-slate-500">
											Tanggal selesai
										</span>
										<Input
											type="date"
											min={startDate ? startDate.split(/[T ]/)[0] : today}
											max={
												startDate
													? praMagangMaxEnd(startDate) || undefined
													: undefined
											}
											value={endDate ? endDate.split(/[T ]/)[0] : ""}
											onChange={(e) => {
												const val = e.target.value;
												const minVal = startDate
													? startDate.split(/[T ]/)[0]
													: today;
												if (val && val < minVal) {
													toast.error(
														"Tanggal selesai tidak boleh lebih awal dari tanggal mulai",
													);
													return;
												}
												if (
													startDate &&
													praMagangMaxEnd(startDate) !== "" &&
													val > praMagangMaxEnd(startDate)
												) {
													toast.error(
														"Masa pra-magang maksimal 1 bulan sejak tanggal mulai",
													);
													return;
												}
												setEndDate(val);
											}}
											disabled={isLoading || !praMagangOpen}
											className="h-11 w-full bg-white text-base sm:text-sm"
										/>
									</div>
								</div>
							</div>
						)}
					</div>

					{/* Nama Industri */}
					<div className="space-y-2 min-w-0">
						<Label className="text-xs text-slate-500">Nama industri</Label>
						{!isEditing ? (
							<p className="text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
								{industry || (
									<span className="font-normal text-slate-400">
										Belum ditentukan
									</span>
								)}
							</p>
						) : (
							<Input
								placeholder="Masukkan nama industri..."
								value={industry}
								onChange={(e) => setIndustry(e.target.value)}
								disabled={isLoading}
								className="h-11 bg-white text-base sm:text-sm"
							/>
						)}
					</div>

					{/* Tautan Video Dokumentasi */}
					{isEditing && (
						<div className="space-y-2 min-w-0 md:col-span-2">
							<Label className="text-xs text-slate-500">
								Tautan video dokumentasi
							</Label>
							<Input
								type="url"
								placeholder="https://youtube.com/..."
								value={videoLink}
								onChange={(e) => setVideoLink(e.target.value)}
								disabled={isLoading}
								className="h-11 bg-white text-base sm:text-sm"
							/>
						</div>
					)}
				</div>

				{isEditing && (
					<div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
						<Button
							variant="outline"
							onClick={() => {
								setIsEditing(false);
								setStartDate(crm?.pramagangStartDate || "");
								setEndDate(crm?.pramagangEndDate || "");
								setIndustry(crm?.pramagangIndustry || "");
								setVideoLink(crm?.pramagangVideoLink || "");
							}}
							disabled={isLoading}
							className="h-11 border-slate-200 text-sm font-semibold"
						>
							Batal
						</Button>
						<Button
							onClick={handleSave}
							disabled={isLoading}
							className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold px-8"
						>
							{isLoading ? (
								<>
									<Loader2 className="w-4 h-4 mr-2 animate-spin" />
									Menyimpan...
								</>
							) : (
								"Simpan Perubahan"
							)}
						</Button>
					</div>
				)}
			</section>

			<PraMagangVideoReview
				studentId={studentId}
				crmState={crmState}
				fetchCrmData={fetchCrmData}
				canEdit={canEdit}
				onUpdate={onUpdate}
			/>

			{/* Laporan akhir (PDF) + centang persetujuan */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-start gap-3">
						<Checkbox
							id="pramagang-report-check"
							checked={Boolean(crm?.isPrammagangReport)}
							disabled={!canEdit || isLoading}
							onCheckedChange={(checked) => {
								handleToggleReportApproval(!!checked);
							}}
							className="mt-0.5 size-5 data-[state=checked]:bg-[#0517B0] data-[state=checked]:border-[#0517B0] cursor-pointer"
						/>
						<div>
							<label
								htmlFor="pramagang-report-check"
								className="cursor-pointer text-base font-bold text-slate-900"
							>
								Laporan Akhir Pra Magang
							</label>
						</div>
					</div>
				</div>
				<div>
					<Label className="mb-1.5 block text-xs text-slate-500">
						Unggah laporan (PDF, boleh lebih dari satu berkas)
					</Label>
					<DocumentUpload
						studentId={studentId}
						panel="crm"
						documentKey="pramagang_report"
						canEdit={canEdit}
						onDocumentsLoaded={(docs) => {
							setPraMagangDocsCount(docs.length);
						}}
						onUploadSuccess={handleUploadSuccess}
						onDeleteSuccess={() => {
							fetchCrmData();
							onUpdate();
						}}
					/>
				</div>
			</section>
		</div>
	);
}
