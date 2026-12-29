"use client";

import {
	AlertCircle,
	ExternalLink,
	Pencil,
	RefreshCw,
	Send,
	Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { MonthlyVideoRecap } from "@/components/panels/crm/MonthlyVideoRecap";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/store";

import { MONTH_NAMES, parseMonthlyVideos } from "./crm-shared";

/** Unggah mandiri: video pra-magang (Segmen 9) & konten bulanan (Segmen 10). */
export function CrmUnggahVideo({
	data,
	isCrmAcc,
	isMonthlyDone,
	onChanged,
	embedded = false,
}: {
	data: any;
	isCrmAcc: boolean;
	isMonthlyDone: boolean;
	onChanged: () => void;
	/** Di dalam lipatan halaman: judul sudah ada di ringkasan. */
	embedded?: boolean;
}) {
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
	const fetchData = onChanged;
	const [isEditingPramagang, setIsEditingPramagang] = useState(false);
	const [isEditingMonthly, setIsEditingMonthly] = useState(false);
	// Unggah Mandiri Inputs - Segmen 9 (Pra-Magang)
	const [pramagangVideoLink, setPramagangVideoLink] = useState("");
	const [isSubmittingPramagang, setIsSubmittingPramagang] = useState(false);

	// Unggah Mandiri Inputs - Segmen 10 (Konten Bulanan)
	const [editingMonthlyVideoId, setEditingMonthlyVideoId] = useState<
		string | null
	>(null);
	const [monthlyVideoMonth, setMonthlyVideoMonth] = useState<string>(
		MONTH_NAMES[new Date().getMonth()],
	);
	const [monthlyVideoYear, setMonthlyVideoYear] = useState<number>(
		new Date().getFullYear(),
	);
	const [monthlyVideoPlatform, setMonthlyVideoPlatform] =
		useState("Instagram Reel");
	const [monthlyVideoTitle, setMonthlyVideoTitle] = useState("");
	const [monthlyVideoLink, setMonthlyVideoLink] = useState("");
	const [isSubmittingMonthly, setIsSubmittingMonthly] = useState(false);
	const [isDeletingMonthlyId, setIsDeletingMonthlyId] = useState<string | null>(
		null,
	);

	const resetMonthlyForm = useCallback(() => {
		setEditingMonthlyVideoId(null);
		setMonthlyVideoMonth(MONTH_NAMES[new Date().getMonth()]);
		setMonthlyVideoYear(new Date().getFullYear());
		setMonthlyVideoPlatform("Instagram Reel");
		setMonthlyVideoTitle("");
		setMonthlyVideoLink("");
	}, []);

	useEffect(() => {
		if (data?.pramagangVideoLink)
			setPramagangVideoLink(data.pramagangVideoLink);
	}, [data?.pramagangVideoLink]);

	const monthlyVideosList = parseMonthlyVideos(data);

	const handleSubmitPramagangVideo = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!pramagangVideoLink.trim()) {
			toast.error("Tautan video laporan pra-magang wajib diisi");
			return;
		}

		setIsSubmittingPramagang(true);
		try {
			const res = await fetch(
				`${API_URL}/mahasiswa/panel/crm/pramagang-video`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({ videoLink: pramagangVideoLink.trim() }),
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(
					json.message || "Gagal menyetor video laporan pra-magang",
				);
			}
			toast.success(
				"Tautan video pra-magang berhasil disetor dan menunggu review admin CRM!",
			);
			setIsEditingPramagang(false);
			fetchData();
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan saat menyetor video");
		} finally {
			setIsSubmittingPramagang(false);
		}
	};

	const handleSubmitMonthlyVideo = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!monthlyVideoLink.trim()) {
			toast.error("Tautan video konten bulanan wajib diisi");
			return;
		}

		// Validasi tautan tidak boleh sama dengan yang sudah pernah disetor
		const cleanLink = monthlyVideoLink.trim().toLowerCase();
		const isDuplicate = monthlyVideosList.some(
			(v: any) =>
				v.videoLink?.trim()?.toLowerCase() === cleanLink &&
				(!editingMonthlyVideoId || v.id !== editingMonthlyVideoId),
		);
		if (isDuplicate) {
			toast.error(
				"Tautan video ini sudah pernah disetorkan! Silakan gunakan tautan video konten yang berbeda.",
			);
			return;
		}

		setIsSubmittingMonthly(true);
		try {
			const res = await fetch(`${API_URL}/mahasiswa/panel/crm/monthly-video`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					videoLink: monthlyVideoLink.trim(),
					month: monthlyVideoMonth,
					year: Number(monthlyVideoYear) || new Date().getFullYear(),
					title:
						monthlyVideoTitle.trim() ||
						`Video Konten Promosi ${monthlyVideoMonth} ${monthlyVideoYear}`,
					platform: monthlyVideoPlatform || "Instagram Reel",
					editId: editingMonthlyVideoId || undefined,
				}),
			});
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal menyetor video konten bulanan");
			}
			toast.success(
				editingMonthlyVideoId
					? `Tautan video konten (${monthlyVideoMonth} ${monthlyVideoYear}) berhasil diperbarui!`
					: `Tautan video konten bulanan (${monthlyVideoMonth} ${monthlyVideoYear}) berhasil disetor dan menunggu review admin CRM!`,
			);
			resetMonthlyForm();
			setIsEditingMonthly(false);
			fetchData();
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan saat menyetor video");
		} finally {
			setIsSubmittingMonthly(false);
		}
	};

	const handleDeleteMonthlyVideo = async (videoId: string) => {
		try {
			setIsDeletingMonthlyId(videoId);
			const res = await fetch(
				`${API_URL}/mahasiswa/panel/crm/monthly-video/${videoId}`,
				{
					method: "DELETE",
					headers: {
						Authorization: `Bearer ${token}`,
					},
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal menghapus video konten bulanan");
			}
			toast.success("Video konten bulanan berhasil dihapus");
			if (editingMonthlyVideoId === videoId) {
				resetMonthlyForm();
				setIsEditingMonthly(false);
			}
			fetchData();
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan saat menghapus video");
		} finally {
			setIsDeletingMonthlyId(null);
		}
	};

	const [isDeletingPramagang, setIsDeletingPramagang] = useState(false);
	const handleDeletePramagang = async () => {
		try {
			setIsDeletingPramagang(true);
			const res = await fetch(
				`${API_URL}/mahasiswa/panel/crm/pramagang-video`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal menghapus video pra-magang");
			}
			toast.success("Video pra-magang dihapus");
			setPramagangVideoLink("");
			fetchData();
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan saat menghapus video");
		} finally {
			setIsDeletingPramagang(false);
		}
	};

	const handleStartEditMonthlyVideo = (item: any) => {
		setEditingMonthlyVideoId(item.id);
		setMonthlyVideoMonth(item.month || MONTH_NAMES[new Date().getMonth()]);
		setMonthlyVideoYear(item.year || new Date().getFullYear());
		setMonthlyVideoPlatform(item.platform || "Instagram Reel");
		setMonthlyVideoTitle(item.title || "");
		setMonthlyVideoLink(item.videoLink || "");
		setIsEditingMonthly(true);
	};

	return (
		<div>
			{!embedded && (
				<div className="mb-4">
					<h2 className="text-base font-semibold text-slate-900">Video</h2>
					<p className="mt-1 text-sm text-slate-500">
						Setor tautan video pra-magang dan video konten bulanan untuk
						ditinjau CRM.
					</p>
				</div>
			)}

			<div className="divide-y divide-slate-200">
				{/* Card Segmen 9: Tautan Video Laporan Pra-Magang */}
				<div className="space-y-3 py-4 first:pt-0">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex items-center gap-2">
							<h4 className="text-sm font-semibold text-slate-900">
								Video pra-magang
							</h4>
						</div>
						<div className="flex items-center gap-2">
							{data?.pramagangVideoStatus === "DISETUJUI" ? (
								<span className="inline-flex items-center gap-1 text-sm font-semibold text-st-selesai-fg">
									Disetujui
								</span>
							) : data?.pramagangVideoStatus === "MENUNGGU_REVIEW" ? (
								<span className="inline-flex items-center gap-1 text-sm font-semibold text-st-menunggu-fg">
									Menunggu review
								</span>
							) : data?.pramagangVideoStatus === "PERLU_REVISI" ? (
								<span className="inline-flex items-center gap-1 text-sm font-semibold text-st-bermasalah-fg">
									Perlu revisi
								</span>
							) : (
								<span className="inline-flex items-center gap-1 text-sm font-medium text-slate-500">
									Belum disetor
								</span>
							)}

							{!isCrmAcc &&
								data?.pramagangVideoStatus !== "DISETUJUI" &&
								data?.pramagangVideoLink &&
								!isEditingPramagang && (
									<AlertDialog>
										<AlertDialogTrigger
											render={
												<Button
													type="button"
													variant="ghost"
													size="sm"
													disabled={isDeletingPramagang}
													className="h-11 px-3 text-sm font-medium text-slate-600 hover:bg-st-bermasalah hover:text-st-bermasalah-fg sm:h-9"
												>
													Hapus
												</Button>
											}
										/>
										<AlertDialogContent className="rounded-xl border-slate-200 bg-white text-slate-800">
											<AlertDialogTitle>
												Hapus video pra-magang?
											</AlertDialogTitle>
											<AlertDialogDescription className="text-sm text-slate-500">
												Tautan yang sudah disetor akan dihapus. Anda bisa
												menyetor tautan baru setelahnya.
											</AlertDialogDescription>
											<div className="mt-4 flex justify-end gap-3">
												<AlertDialogCancel className="h-11 sm:h-9">
													Batal
												</AlertDialogCancel>
												<AlertDialogAction
													onClick={handleDeletePramagang}
													className="h-11 bg-st-bermasalah-solid text-white hover:bg-st-bermasalah-solid/90 sm:h-9"
												>
													Ya, hapus
												</AlertDialogAction>
											</div>
										</AlertDialogContent>
									</AlertDialog>
								)}

							{/* Toggle Edit Button */}
							{!isCrmAcc && data?.pramagangVideoStatus !== "DISETUJUI" && (
								<div>
									{!isEditingPramagang ? (
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => setIsEditingPramagang(true)}
											className="h-11 px-4 text-sm font-medium sm:h-9"
										>
											{data?.pramagangVideoLink ? "Ubah" : "Setor"}
										</Button>
									) : (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => {
												setIsEditingPramagang(false);
												setPramagangVideoLink(data?.pramagangVideoLink || "");
											}}
											className="h-11 sm:h-7 text-xs text-slate-500 hover:text-slate-700 px-2"
										>
											Batal
										</Button>
									)}
								</div>
							)}
						</div>
					</div>

					{/* Revision Alert Box */}
					{data?.pramagangVideoStatus === "PERLU_REVISI" && (
						<div className="mb-4 p-3 bg-st-bermasalah border border-st-bermasalah-line rounded-xl text-xs text-st-bermasalah-fg space-y-1">
							<span className="font-bold flex items-center gap-1.5">
								<AlertCircle className="w-4 h-4 text-st-bermasalah-solid shrink-0" />
								Catatan Revisi dari Admin CRM:
							</span>
							<p className="whitespace-pre-wrap pl-5 text-st-bermasalah-fg">
								{data?.pramagangVideoNotes ||
									"Tautan video tidak dapat diakses atau belum memenuhi kriteria."}
							</p>
						</div>
					)}

					{/* Existing Video Link Preview */}
					{data?.pramagangVideoLink && (
						<div className="mb-3 p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
							<div className="min-w-0 flex-1">
								<span className="text-[11px] text-slate-500 block font-medium">
									Tautan Disetor:
								</span>
								<span className="text-slate-700 truncate block font-mono font-medium">
									{data.pramagangVideoLink}
								</span>
							</div>
							<a
								href={data.pramagangVideoLink}
								target="_blank"
								rel="noopener noreferrer"
								className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-st-info text-st-info-fg hover:bg-st-info rounded-lg text-xs font-bold shrink-0 transition-colors"
							>
								<ExternalLink className="w-3.5 h-3.5" /> Buka
							</a>
						</div>
					)}

					{/* Form Input - Hanya muncul saat mode edit */}
					{isEditingPramagang && (
						<form
							onSubmit={handleSubmitPramagangVideo}
							className="space-y-3 pt-2 border-t border-slate-200/60 mt-3"
						>
							<div>
								<Label className="text-xs font-semibold text-slate-700 block mb-1">
									{data?.pramagangVideoLink
										? "Perbarui Tautan Video (URL):"
										: "Masukkan Tautan Video (URL):"}
								</Label>
								<Input
									type="url"
									placeholder="https://youtube.com/... atau https://drive.google.com/..."
									value={pramagangVideoLink}
									onChange={(e) => setPramagangVideoLink(e.target.value)}
									disabled={isSubmittingPramagang}
									className="text-xs bg-white"
									required
								/>
							</div>
							<div className="flex gap-2">
								<Button
									type="submit"
									size="sm"
									disabled={isSubmittingPramagang || !pramagangVideoLink.trim()}
									className="flex-1 bg-[#0517B0] hover:bg-[#04128A] text-white font-bold text-xs shadow-xs"
								>
									{isSubmittingPramagang ? (
										<>
											<RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
											Menyimpan...
										</>
									) : (
										<>
											<Send className="w-3.5 h-3.5 mr-1.5" />
											{data?.pramagangVideoLink
												? "Kirim Ulang Tautan"
												: "Setor Video Pra-Magang"}
										</>
									)}
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => {
										setIsEditingPramagang(false);
										setPramagangVideoLink(data?.pramagangVideoLink || "");
									}}
									className="text-xs text-slate-600"
								>
									Batal
								</Button>
							</div>
						</form>
					)}
				</div>

				{/* Card Segmen 10: Kewajiban 1 Video Konten Promosi / Kegiatan Bulanan */}
				<div className="space-y-3 py-4 first:pt-0">
					<MonthlyVideoRecap recap={data?.monthlyRecap} />
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex items-center gap-2">
							<h4 className="text-sm font-semibold text-slate-900">
								Video konten bulanan
							</h4>
							<span className="text-sm text-slate-500">
								{monthlyVideosList.length} video
							</span>
						</div>

						{isCrmAcc ? (
							<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-selesai-fg">
								Terkunci (ACC)
							</span>
						) : (
							<div>
								{!isEditingMonthly ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => {
											resetMonthlyForm();
											setIsEditingMonthly(true);
										}}
										className="h-11 px-4 text-sm font-medium sm:h-9"
									>
										Setor
									</Button>
								) : (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => {
											setIsEditingMonthly(false);
											resetMonthlyForm();
										}}
										className="h-11 sm:h-7 text-xs text-slate-500 hover:text-slate-700 px-2"
									>
										Tutup Form
									</Button>
								)}
							</div>
						)}
					</div>

					{/* Form Input - Hanya muncul saat mode edit */}
					{isEditingMonthly && (
						<form
							onSubmit={handleSubmitMonthlyVideo}
							className="space-y-3 p-4 bg-white border border-st-info-line rounded-xl mb-4 shadow-2xs"
						>
							<div className="flex items-center justify-between pb-2 border-b border-slate-100">
								<span className="text-xs font-bold text-st-info-fg flex items-center gap-1.5">
									<Pencil className="w-3.5 h-3.5 text-st-info-solid" />
									{editingMonthlyVideoId
										? "Perbarui Tautan Video Bulanan"
										: "Setor Video Konten Bulanan Baru"}
								</span>
								{editingMonthlyVideoId && (
									<span className="inline-flex items-center gap-1 text-[11px] font-medium text-st-info-fg">
										Mode Edit
									</span>
								)}
							</div>

							<div className="grid grid-cols-2 gap-2">
								<div>
									<Label className="text-xs font-semibold text-slate-700 block mb-1">
										Pilih Bulan:
									</Label>
									<select
										value={monthlyVideoMonth}
										onChange={(e) => setMonthlyVideoMonth(e.target.value)}
										disabled={isSubmittingMonthly}
										className="w-full text-xs bg-white border border-input rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
									>
										{MONTH_NAMES.map((m) => (
											<option key={m} value={m}>
												{m}
											</option>
										))}
									</select>
								</div>
								<div>
									<Label className="text-xs font-semibold text-slate-700 block mb-1">
										Tahun:
									</Label>
									<Input
										type="number"
										min="2024"
										max="2035"
										value={monthlyVideoYear}
										onChange={(e) =>
											setMonthlyVideoYear(Number(e.target.value))
										}
										disabled={isSubmittingMonthly}
										className="text-xs bg-white"
									/>
								</div>
							</div>

							<div className="grid grid-cols-2 gap-2">
								<div>
									<Label className="text-xs font-semibold text-slate-700 block mb-1">
										Platform Medsos:
									</Label>
									<select
										value={monthlyVideoPlatform}
										onChange={(e) => setMonthlyVideoPlatform(e.target.value)}
										disabled={isSubmittingMonthly}
										className="w-full text-xs bg-white border border-input rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
									>
										<option value="Instagram Reel">Instagram Reel</option>
										<option value="TikTok">TikTok</option>
										<option value="YouTube Shorts">YouTube Shorts</option>
										<option value="Facebook">Facebook</option>
										<option value="Lainnya">Lainnya</option>
									</select>
								</div>
								<div>
									<Label className="text-xs font-semibold text-slate-700 block mb-1">
										Judul / Tema Video:
									</Label>
									<Input
										type="text"
										placeholder="Misal: Praktik Table Manner"
										value={monthlyVideoTitle}
										onChange={(e) => setMonthlyVideoTitle(e.target.value)}
										disabled={isSubmittingMonthly}
										className="text-xs bg-white"
									/>
								</div>
							</div>

							<div>
								<Label className="text-xs font-semibold text-slate-700 block mb-1">
									Tautan Video Konten (URL):
								</Label>
								<Input
									type="url"
									placeholder="https://www.instagram.com/reel/... atau https://vt.tiktok.com/..."
									value={monthlyVideoLink}
									onChange={(e) => setMonthlyVideoLink(e.target.value)}
									disabled={isSubmittingMonthly}
									className="text-xs bg-white"
									required
								/>
								<span className="text-[10px] text-slate-500 mt-1 block">
									*Pastikan tautan bersifat publik dan belum pernah disetorkan
									sebelumnya.
								</span>
							</div>

							<div className="flex gap-2 pt-1">
								<Button
									type="submit"
									size="sm"
									disabled={isSubmittingMonthly || !monthlyVideoLink.trim()}
									className="flex-1 bg-primary hover:bg-primary/90 text-white font-bold text-xs shadow-xs"
								>
									{isSubmittingMonthly ? (
										<>
											<RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
											Menyimpan...
										</>
									) : (
										<>
											<Send className="w-3.5 h-3.5 mr-1.5" />
											{editingMonthlyVideoId
												? "Simpan Pembaruan"
												: "Kirim Video Bulanan"}
										</>
									)}
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => {
										setIsEditingMonthly(false);
										resetMonthlyForm();
									}}
									className="text-xs text-slate-600"
								>
									Batal
								</Button>
							</div>
						</form>
					)}

					{/* Daftar Video Konten Bulanan Tersimpan */}
					<div className="space-y-3">
						{monthlyVideosList.length === 0
							? null
							: monthlyVideosList.map((item: any, idx: number) => {
									const isApproved = item.status === "DISETUJUI";
									const isPending = item.status === "MENUNGGU_REVIEW";
									const isRevision = item.status === "PERLU_REVISI";
									const canEditItem = !isApproved && !isCrmAcc;

									return (
										<div
											key={item.id || idx}
											className={`p-3.5 bg-white border rounded-xl text-xs space-y-2 transition-all ${
												isApproved
													? "border-st-selesai-line shadow-2xs"
													: isRevision
														? "border-st-bermasalah-line"
														: "border-slate-200"
											}`}
										>
											<div className="flex items-start justify-between gap-2">
												<div>
													<div className="flex items-center gap-1.5 flex-wrap">
														<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-info-fg">
															{item.month || "Bulanan"} {item.year || ""}
														</span>
														<span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
															{item.platform || "Medsos"}
														</span>
													</div>
													<p className="font-bold text-slate-800 text-xs mt-1.5 line-clamp-1">
														{item.title || "Video Konten Bulanan"}
													</p>
												</div>

												<div className="flex items-center gap-1.5 shrink-0">
													{isApproved ? (
														<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-selesai-fg">
															{" "}
															Disetujui
														</span>
													) : isPending ? (
														<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-menunggu-fg">
															Menunggu
														</span>
													) : (
														<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-st-bermasalah-fg">
															{" "}
															Revisi
														</span>
													)}

													{/* Edit & Delete Action for this item */}
													{canEditItem && (
														<div className="flex items-center gap-1 ml-1">
															<Button
																type="button"
																variant="ghost"
																size="sm"
																onClick={() =>
																	handleStartEditMonthlyVideo(item)
																}
																className="h-6.5 px-2 text-[11px] text-st-info-fg hover:bg-st-info font-semibold"
																title="Edit data video ini"
															>
																<Pencil className="w-3 h-3 mr-0.5" /> Edit
															</Button>

															<AlertDialog>
																<AlertDialogTrigger
																	render={
																		<Button
																			type="button"
																			variant="ghost"
																			size="sm"
																			disabled={isDeletingMonthlyId === item.id}
																			className="h-6.5 px-1.5 text-[11px] text-slate-500 hover:text-st-bermasalah-solid hover:bg-st-bermasalah"
																			title="Hapus video ini"
																		>
																			{isDeletingMonthlyId === item.id ? (
																				<RefreshCw className="w-3 h-3 animate-spin text-st-bermasalah-solid" />
																			) : (
																				<Trash2 className="w-3 h-3" />
																			)}
																		</Button>
																	}
																/>
																<AlertDialogContent className="bg-white border-slate-200 text-slate-800 rounded-2xl">
																	<AlertDialogTitle>
																		Hapus Video Konten Bulanan
																	</AlertDialogTitle>
																	<AlertDialogDescription className="text-slate-500 text-xs">
																		Apakah Anda yakin ingin menghapus video
																		konten bulan{" "}
																		<b>
																			{item.month} {item.year}
																		</b>
																		? Tindakan ini tidak dapat dibatalkan.
																	</AlertDialogDescription>
																	<div className="flex justify-end gap-3 mt-4">
																		<AlertDialogCancel className="bg-transparent border-slate-200 hover:bg-slate-50 text-slate-600 h-8 text-xs">
																			Batal
																		</AlertDialogCancel>
																		<AlertDialogAction
																			onClick={() =>
																				handleDeleteMonthlyVideo(item.id)
																			}
																			className="bg-st-bermasalah-solid hover:bg-st-bermasalah-solid/90 text-white h-8 text-xs font-bold"
																		>
																			Ya, Hapus
																		</AlertDialogAction>
																	</div>
																</AlertDialogContent>
															</AlertDialog>
														</div>
													)}
												</div>
											</div>

											<div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
												<span className="text-slate-500 font-mono text-[11px] truncate flex-1">
													{item.videoLink}
												</span>
												<a
													href={item.videoLink}
													target="_blank"
													rel="noopener noreferrer"
													className="inline-flex items-center gap-1 text-st-info-fg hover:text-st-info-fg font-bold shrink-0 underline text-xs"
												>
													<ExternalLink className="w-3.5 h-3.5" /> Buka
												</a>
											</div>

											{item.notes && (
												<div className="p-2 bg-st-bermasalah border border-st-bermasalah-line rounded-lg text-[11px] text-st-bermasalah-fg">
													<span className="font-bold block">
														Catatan Review:
													</span>
													{item.notes}
												</div>
											)}
										</div>
									);
								})}
					</div>
				</div>
			</div>
			<p className="pt-3 text-xs text-slate-500">
				Tautan YouTube, Google Drive, atau media sosial publik.
			</p>
		</div>
	);
}
