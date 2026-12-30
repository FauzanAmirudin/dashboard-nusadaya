"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store";
import { MonthlyVideoRecap } from "./MonthlyVideoRecap";

interface PraMagangVideoReviewProps {
	studentId: number;
	crmState: any;
	fetchCrmData: () => void;
	canEdit: boolean;
	onUpdate: () => void;
}

export function PraMagangVideoReview({
	studentId,
	crmState,
	fetchCrmData,
	canEdit,
	onUpdate,
}: PraMagangVideoReviewProps) {
	const crm = crmState?.crm;
	const { token } = useAuthStore();
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
	const [isReviewing, setIsReviewing] = useState(false);
	// Revision dialog state
	const [revisionDialogOpen, setRevisionDialogOpen] = useState(false);
	const [revisionTarget, setRevisionTarget] = useState<
		"pramagang" | "monthly" | null
	>(null);
	const [revisionVideoId, setRevisionVideoId] = useState<string | undefined>(
		undefined,
	);
	const [revisionNotes, setRevisionNotes] = useState("");

	const handleReviewPramagangVideo = async (
		status: "DISETUJUI" | "PERLU_REVISI",
		notes?: string,
	) => {
		if (!canEdit) return;
		setIsReviewing(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/review-pramagang-video`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({ status, notes }),
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal mereview video pra-magang");
			}
			toast.success(
				status === "DISETUJUI"
					? "Video Pra-Magang disetujui (ACC Laporan Pra-Magang)!"
					: "Status video pra-magang diubah menjadi Perlu Revisi",
			);
			setRevisionDialogOpen(false);
			fetchCrmData();
			onUpdate();
		} catch (err: any) {
			toast.error(err.message || "Terjadi kesalahan saat mereview video");
		} finally {
			setIsReviewing(false);
		}
	};

	const handleReviewMonthlyVideo = async (
		status: "DISETUJUI" | "PERLU_REVISI",
		notes?: string,
		videoId?: string,
	) => {
		if (!canEdit) return;
		setIsReviewing(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/review-monthly-video`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({ status, notes, videoId }),
				},
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				throw new Error(json.message || "Gagal mereview video konten bulanan");
			}
			toast.success(
				status === "DISETUJUI"
					? "Video Konten Bulanan disetujui (ACC Segmen 10)!"
					: "Status video konten bulanan diubah menjadi Perlu Revisi",
			);
			setRevisionDialogOpen(false);
			setRevisionVideoId(undefined);
			setRevisionNotes("");
			fetchCrmData();
			onUpdate();
		} catch (err: any) {
			toast.error(
				err.message || "Terjadi kesalahan saat mereview video konten",
			);
		} finally {
			setIsReviewing(false);
		}
	};

	const openRevisionDialog = (
		target: "pramagang" | "monthly",
		videoId?: string,
		initialNotes?: string,
	) => {
		setRevisionTarget(target);
		setRevisionVideoId(videoId);
		if (target === "pramagang") {
			setRevisionNotes(
				crm?.pramagangVideoNotes ||
					"Tautan video tidak dapat diakses atau belum memenuhi kriteria laporan pra-magang.",
			);
		} else {
			setRevisionNotes(
				initialNotes ||
					crm?.monthlyVideoNotes ||
					"Konten belum memenuhi ketentuan promosi/kegiatan bulanan kampus Nusadaya.",
			);
		}
		setRevisionDialogOpen(true);
	};

	const handleConfirmRevision = async () => {
		if (!revisionTarget) return;
		if (revisionTarget === "pramagang") {
			await handleReviewPramagangVideo("PERLU_REVISI", revisionNotes);
		} else {
			await handleReviewMonthlyVideo(
				"PERLU_REVISI",
				revisionNotes,
				revisionVideoId,
			);
		}
	};

	const renderVideoBadge = (status?: string | null) => {
		const map: Record<string, [string, string]> = {
			DISETUJUI: ["Disetujui", "text-emerald-700"],
			MENUNGGU_REVIEW: ["Menunggu review", "text-amber-700"],
			PERLU_REVISI: ["Perlu revisi", "text-rose-700"],
		};
		const [label, tone] = map[status || ""] || [
			"Belum diunggah",
			"text-slate-400",
		];
		return <span className={`text-sm font-semibold ${tone}`}>{label}</span>;
	};

	const formatDate = (dateStr?: string | null) => {
		if (!dateStr) return "-";
		return new Date(dateStr).toLocaleString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});
	};

	return (
		<>
			{/* Video laporan pra-magang */}
			<section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<h3 className="text-base font-bold text-slate-900">
							Video Laporan Pra-Magang
						</h3>
					</div>
					<div className="shrink-0">
						{renderVideoBadge(crm?.pramagangVideoStatus)}
					</div>
				</div>

				<div className="space-y-1">
					<div className="min-w-0">
						<p className="text-xs text-slate-500">Tautan video</p>
						{crm?.pramagangVideoLink ? (
							<a
								href={crm.pramagangVideoLink}
								target="_blank"
								rel="noopener noreferrer"
								className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-[#0517B0] hover:underline"
							>
								<span className="truncate">{crm.pramagangVideoLink}</span>
								<ExternalLink className="w-3.5 h-3.5 shrink-0" />
							</a>
						) : (
							<p className="mt-0.5 text-sm text-slate-400">
								Mahasiswa belum menyetorkan tautan video.
							</p>
						)}
					</div>
					{(crm?.pramagangVideoSubmittedAt ||
						crm?.pramagangVideoReviewedAt) && (
						<p className="text-xs text-slate-500">
							Disetor {formatDate(crm?.pramagangVideoSubmittedAt)}
							{crm?.pramagangVideoReviewedAt
								? ` · Direview ${formatDate(crm.pramagangVideoReviewedAt)}`
								: ""}
						</p>
					)}
				</div>

				{crm?.pramagangVideoNotes && (
					<p
						role="status"
						className={`rounded-lg border px-3 py-2 text-sm whitespace-pre-wrap ${
							crm?.pramagangVideoStatus === "PERLU_REVISI"
								? "border-rose-200 bg-rose-50 text-rose-800"
								: "border-slate-200 bg-slate-50 text-slate-700"
						}`}
					>
						<span className="font-semibold">Catatan review admin:</span>{" "}
						{crm.pramagangVideoNotes}
					</p>
				)}

				{canEdit && (
					<div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
						<Button
							type="button"
							variant="outline"
							onClick={() => openRevisionDialog("pramagang")}
							disabled={isReviewing || !crm?.pramagangVideoLink}
							className="h-11 border-slate-200 text-sm font-semibold text-slate-700"
						>
							Minta revisi
						</Button>
						<Button
							type="button"
							onClick={() => handleReviewPramagangVideo("DISETUJUI")}
							disabled={
								isReviewing ||
								!crm?.pramagangVideoLink ||
								crm?.pramagangVideoStatus === "DISETUJUI"
							}
							className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold"
						>
							{isReviewing ? "Memproses..." : "Setujui video"}
						</Button>
					</div>
				)}
			</section>

			{/* Video konten bulanan */}
			{(() => {
				let monthlyVideosList: any[] = [];
				if (crm?.monthlyVideos) {
					try {
						monthlyVideosList =
							typeof crm.monthlyVideos === "string"
								? JSON.parse(crm.monthlyVideos)
								: crm.monthlyVideos;
						if (!Array.isArray(monthlyVideosList)) monthlyVideosList = [];
					} catch {
						monthlyVideosList = [];
					}
				}
				if (monthlyVideosList.length === 0 && crm?.monthlyVideoLink) {
					monthlyVideosList = [
						{
							id: "legacy",
							month: "Januari",
							year: new Date().getFullYear(),
							title: crm?.monthlyVideoTitle || "Video Konten Promosi Bulanan",
							platform: crm?.monthlyVideoPlatform || "Instagram",
							videoLink: crm?.monthlyVideoLink,
							status: crm?.monthlyVideoStatus || "MENUNGGU_REVIEW",
							notes: crm?.monthlyVideoNotes,
							submittedAt: crm?.monthlyVideoSubmittedAt,
							reviewedAt: crm?.monthlyVideoReviewedAt,
						},
					];
				}

				return (
					<section className="rounded-xl border border-slate-200 bg-white">
						<div className="flex items-start justify-between gap-3 p-4 sm:p-6">
							<div className="min-w-0">
								<h3 className="text-base font-bold text-slate-900">
									Video Konten Bulanan
								</h3>
								<p className="mt-0.5 text-sm text-slate-500">
									{monthlyVideosList.length} video disetor
									{crm?.monthlyVideoReviewedAt
										? `, terakhir direview ${formatDate(crm.monthlyVideoReviewedAt)}`
										: ""}
									.
								</p>
							</div>
							<span
								className={`shrink-0 text-sm ${crm?.isMonthlyVideo ? "font-semibold text-emerald-700" : "text-slate-400"}`}
							>
								{crm?.isMonthlyVideo ? "Terpenuhi" : "Belum terpenuhi"}
							</span>
						</div>

						<div className="px-4 pb-4 sm:px-6">
							<MonthlyVideoRecap recap={crmState?.monthlyRecap} />
						</div>

						{monthlyVideosList.length === 0 ? (
							<p className="border-t border-slate-200 p-4 text-center text-sm text-slate-500">
								Mahasiswa belum menyetorkan video konten bulanan.
							</p>
						) : (
							<ul className="divide-y divide-slate-100 border-t border-slate-200">
								{monthlyVideosList.map((item: any, idx: number) => {
									const isApproved = item.status === "DISETUJUI";
									return (
										<li key={item.id || idx} className="space-y-3 p-4 sm:px-6">
											<div className="flex items-start justify-between gap-3">
												<div className="min-w-0">
													<p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
														{item.title || "Video Konten Promosi Bulanan"}
													</p>
													<p className="mt-0.5 text-xs text-slate-500">
														{item.month || "Bulanan"} {item.year || ""} ·{" "}
														{item.platform || "Instagram / TikTok"}
													</p>
												</div>
												<div className="shrink-0">
													{renderVideoBadge(item.status)}
												</div>
											</div>

											<a
												href={item.videoLink}
												target="_blank"
												rel="noopener noreferrer"
												className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-[#0517B0] hover:underline"
											>
												<span className="truncate">{item.videoLink}</span>
												<ExternalLink className="w-3.5 h-3.5 shrink-0" />
											</a>

											<p className="text-xs text-slate-500">
												Disetor {formatDate(item.submittedAt)}
												{item.reviewedAt
													? ` · Direview ${formatDate(item.reviewedAt)}`
													: ""}
											</p>

											{item.notes && (
												<p
													role="status"
													className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 whitespace-pre-wrap"
												>
													<span className="font-semibold">Catatan revisi:</span>{" "}
													{item.notes}
												</p>
											)}

											{canEdit && (
												<div className="flex flex-col gap-2 sm:flex-row">
													<Button
														type="button"
														variant="outline"
														onClick={() =>
															openRevisionDialog("monthly", item.id, item.notes)
														}
														disabled={isReviewing}
														className="h-11 border-slate-200 text-sm font-semibold text-slate-700 sm:h-10"
													>
														Minta revisi
													</Button>
													<Button
														type="button"
														onClick={() =>
															handleReviewMonthlyVideo(
																"DISETUJUI",
																undefined,
																item.id,
															)
														}
														disabled={isReviewing || isApproved}
														className="h-11 bg-[#0517B0] hover:bg-blue-800 text-white text-sm font-semibold sm:h-10"
													>
														{isApproved
															? "Sudah disetujui"
															: "Setujui video ini"}
													</Button>
												</div>
											)}
										</li>
									);
								})}
							</ul>
						)}
					</section>
				);
			})()}

			{/* Modal Dialog: Input Catatan Minta Revisi */}
			<Dialog open={revisionDialogOpen} onOpenChange={setRevisionDialogOpen}>
				<DialogContent className="sm:max-w-md rounded-2xl">
					<DialogHeader>
						<DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
							{revisionTarget === "pramagang"
								? "Minta Revisi Video Laporan Pra-Magang"
								: "Minta Revisi Video Konten Bulanan"}
						</DialogTitle>
						<DialogDescription className="text-xs text-slate-500">
							Berikan catatan perbaikan yang jelas agar mahasiswa dapat
							memperbaiki dan menyetorkan kembali tautan video yang benar.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-3 py-2">
						<Label className="text-xs font-semibold text-slate-700">
							Catatan Perbaikan untuk Mahasiswa:
						</Label>
						<Textarea
							value={revisionNotes}
							onChange={(e) => setRevisionNotes(e.target.value)}
							placeholder="Tuliskan catatan detail revisi di sini..."
							rows={4}
							className="text-base sm:text-sm leading-relaxed"
						/>
					</div>

					<DialogFooter className="flex gap-2 sm:justify-end">
						<DialogClose
							render={
								<Button
									type="button"
									variant="outline"
									disabled={isReviewing}
									className="h-11"
								>
									Batal
								</Button>
							}
						/>
						<Button
							type="button"
							onClick={handleConfirmRevision}
							disabled={isReviewing || !revisionNotes.trim()}
							className="h-11 bg-rose-600 hover:bg-rose-700 text-white font-semibold"
						>
							{isReviewing ? (
								<>
									<Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
									Mengirim...
								</>
							) : (
								"Kirim Catatan Revisi"
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
