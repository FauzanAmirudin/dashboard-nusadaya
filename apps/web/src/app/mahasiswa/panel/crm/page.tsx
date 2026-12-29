"use client";

import { AlertCircle, ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CrmTriDharma } from "@/components/mahasiswa/crm/CrmTriDharma";
import { CrmUnggahVideo } from "@/components/mahasiswa/crm/CrmUnggahVideo";
import {
	formatDate,
	parseMonthlyVideos,
} from "@/components/mahasiswa/crm/crm-shared";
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
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

export default function CrmPanelMahasiswa() {
	const { user, token, isAuthenticated, hasHydrated } = useAuthStore();

	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [studentId, setStudentId] = useState<number | null>(null);
	const [loading, setLoading] = useState(true);

	// Mode Edit States
	const [isEditingOds, setIsEditingOds] = useState(false);

	const fetchData = useCallback(async () => {
		setLoading(true);
		try {
			const res = await (api.mahasiswa.panel as any).crm.get();
			if (res.data?.success) {
				const crmData = res.data.data;
				setData(crmData);
				if (crmData.studentId) {
					setStudentId(crmData.studentId);
				} else if ((user as any)?.studentId) {
					setStudentId((user as any).studentId);
				}
			}
		} catch (err) {
			console.error("Gagal memuat data CRM:", err);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}
	}, [user, hasHydrated, isAuthenticated, fetchData]);

	if (!mounted) return null;

	if (loading && !data) {
		return (
			<div className="flex items-center justify-center h-[50vh]">
				<RefreshCw className="w-8 h-8 text-[#0517B0] animate-spin" />
			</div>
		);
	}

	const monthlyVideosList = parseMonthlyVideos(data);

	const present = data?.practiceDaysPresent || 0;
	const total = data?.practiceDaysTotal || 0;
	const attendancePercent =
		total > 0 ? Math.min((present / total) * 100, 100) : 0;

	// Parse odsDetails
	let odsList: any[] = [];
	if (data?.odsDetails) {
		try {
			odsList =
				typeof data.odsDetails === "string"
					? JSON.parse(data.odsDetails)
					: data.odsDetails;
			if (!Array.isArray(odsList)) odsList = [];
		} catch {
			odsList = [];
		}
	}

	const odsFlags = [
		Boolean(data?.isOds1Report || odsList[0]?.isDone),
		Boolean(data?.isOds2Report || odsList[1]?.isDone),
		Boolean(data?.isOds3Report || odsList[2]?.isDone),
		Boolean(data?.isOds4Report || odsList[3]?.isDone),
		Boolean(data?.isOds5Report || odsList[4]?.isDone),
	];

	const isPramagangDone = Boolean(
		data?.isPrammagangReport || data?.pramagangVideoStatus === "DISETUJUI",
	);
	const isMonthlyDone = Boolean(
		data?.isMonthlyVideo ||
			data?.monthlyVideoStatus === "DISETUJUI" ||
			monthlyVideosList.some((v: any) => v.status === "DISETUJUI"),
	);

	const triDharmaList: any[] = Array.isArray(data?.triDharmaDetails)
		? data.triDharmaDetails
		: [];
	const isTriDharmaDone = Boolean(
		data?.isTriDharma ||
			triDharmaList.some(
				(act: any) => act.status === "DISETUJUI" || Boolean(act.isDone),
			),
	);

	const completedCount = [
		data?.isMonitoringParent,
		data?.isMonitoringIndustry,
		data?.isVocabComplete,
		data?.practiceAttendance,
		...odsFlags,
		isPramagangDone,
		isMonthlyDone,
		isTriDharmaDone,
	].filter(Boolean).length;
	const totalCrmChecks = 12;
	const checklistPercentage = (completedCount / totalCrmChecks) * 100;

	const odsDocKeys = [
		"ods_1_report",
		"ods_2_report",
		"ods_3_report",
		"ods_4_report",
		"ods_5_report",
	];

	const isCrmAcc = Boolean(data?.isAcc);

	const reviewText = (status?: string | null) =>
		status === "MENUNGGU_REVIEW"
			? "Menunggu review"
			: status === "PERLU_REVISI"
				? "Perlu revisi"
				: "Belum disetor";
	const triDharmaStatus = isTriDharmaDone
		? "Selesai"
		: reviewText(triDharmaList[0]?.status);
	const videoStatus =
		isPramagangDone && isMonthlyDone
			? "Selesai"
			: !isPramagangDone
				? reviewText(data?.pramagangVideoStatus)
				: reviewText(data?.monthlyVideoStatus);

	// Penilaian oleh tim CRM (bukan tugas unggah mahasiswa).
	const crmChecks = [
		{
			label: "Monitoring orang tua",
			done: Boolean(data?.isMonitoringParent),
		},
		{
			label: "Monitoring kunjungan industri",
			done: Boolean(data?.isMonitoringIndustry),
		},
		{ label: "Hafalan vocab standar", done: Boolean(data?.isVocabComplete) },
	];

	const reports = [
		...odsDocKeys.map((docKey, i) => ({
			docKey,
			label: `Laporan ODS ${i + 1}`,
			done: odsFlags[i],
			// Hasil review tim CRM atas laporan ODS (Perlu revisi + catatannya)
			review: odsList[i]?.reviewStatus as string | undefined,
			reviewNotes: odsList[i]?.reviewNotes as string | undefined,
		})),
		{
			docKey: "pramagang_report",
			label: "Laporan pra-magang",
			done: Boolean(data?.isPrammagangReport),
			review: undefined as string | undefined,
			reviewNotes: undefined as string | undefined,
		},
	];
	const pendingReports = reports.filter((r) => !r.done);
	// Berkas terbaru per laporan (dari GET /mahasiswa/panel/crm).
	const docByKey = new Map<string, any>();
	for (const d of (data?.documents ?? []) as any[]) {
		const prev = docByKey.get(d.documentKey);
		if (!prev || String(d.uploadedAt) > String(prev.uploadedAt))
			docByKey.set(d.documentKey, d);
	}
	const canEditReports = !isCrmAcc && pendingReports.length > 0;

	const summaryClass =
		"zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30";
	const summaryRight = (text?: string) => (
		<span className="flex shrink-0 items-center gap-2 text-sm font-normal text-slate-500">
			{text}
			<ChevronDown
				className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
				aria-hidden
			/>
		</span>
	);
	// Laporan yang masih menunggu diperiksa boleh dihapus mahasiswa
	const deleteReport = async (docId: number) => {
		const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/crm/documents/${docId}`,
				{ method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
			);
			const json = await res.json();
			if (!res.ok || !json.success) throw new Error(json.message);
			toast.success("Laporan dihapus");
			fetchData();
		} catch (err: any) {
			toast.error(err?.message || "Gagal menghapus laporan");
		}
	};
	const uploadProps = (docKey: string) => ({
		studentId: studentId as number,
		panel: "crm" as const,
		documentKey: docKey,
		layout: "stacked" as const,
		canEdit: true,
		canDelete: true,
		onUploadSuccess: fetchData,
		onDeleteSuccess: fetchData,
		viewUrlBase: "/mahasiswa/dokumen",
	});

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<Link
				href="/mahasiswa/saya"
				className="inline-flex min-h-11 items-center text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors"
			>
				<ArrowLeft className="w-4 h-4 mr-1" /> Kembali ke Saya
			</Link>

			<header className="space-y-3">
				<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">CRM</h1>
					<div className="text-right">
						{isCrmAcc ? (
							<StatusBadge kategori="selesai">Sudah di-ACC CRM</StatusBadge>
						) : (
							<StatusBadge kategori="menunggu">Sedang diproses</StatusBadge>
						)}
						{isCrmAcc && data?.accAt && (
							<p className="text-xs text-slate-500">
								Disetujui {formatDate(data.accAt)}
							</p>
						)}
					</div>
				</div>
				<p className="text-sm text-slate-600">
					{completedCount} dari {totalCrmChecks} selesai
				</p>
				<Progress
					value={checklistPercentage}
					className="h-2 bg-slate-100 rounded-full"
					aria-label="Kelengkapan CRM"
				/>
			</header>

			{data?.hasActiveCase && (
				<div
					role="alert"
					className="flex items-start gap-3 rounded-xl border border-st-perlu-line bg-st-perlu p-4 text-sm text-st-perlu-fg"
				>
					<AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
					<div className="min-w-0">
						<p className="font-semibold">Ada catatan kasus dari CRM</p>
						{data?.caseNotes && (
							<p className="mt-1 whitespace-pre-wrap break-words">
								{data.caseNotes}
							</p>
						)}
					</div>
				</div>
			)}

			{studentId ? (
				<section aria-labelledby="tugas-crm" className="space-y-4">
					<h2 id="tugas-crm" className="text-base font-semibold text-slate-900">
						Yang perlu Anda kerjakan
					</h2>
					{pendingReports.length > 0 ? (
						<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
							{pendingReports.map((r) => (
								<li key={r.docKey} className="space-y-3 py-3">
									<div className="flex flex-wrap items-baseline justify-between gap-x-3">
										<h3 className="text-sm font-medium text-slate-900">
											{r.label}
										</h3>
										{r.review === "PERLU_REVISI" ? (
											<span className="text-sm text-st-perlu-fg">
												Perlu revisi
											</span>
										) : docByKey.has(r.docKey) ? (
											<span className="text-sm text-st-menunggu-fg">
												Menunggu diperiksa
											</span>
										) : (
											<span className="text-sm text-st-perlu-fg">
												Belum diunggah
											</span>
										)}
									</div>
									{r.review === "PERLU_REVISI" && r.reviewNotes && (
										<p className="text-sm text-slate-700">
											<span className="font-medium">
												Catatan revisi dari CRM:
											</span>{" "}
											{r.reviewNotes}
										</p>
									)}
									{isEditingOds && !isCrmAcc ? (
										<DocumentUpload {...uploadProps(r.docKey)} />
									) : (
										(() => {
											const doc = docByKey.get(r.docKey);
											if (!doc?.fileUrl || isCrmAcc) return null;
											return (
												<div className="flex flex-wrap items-center justify-between gap-2">
													<span className="min-w-0 truncate text-sm text-slate-600">
														{doc.fileName}
													</span>
													<span className="flex gap-1">
														<Button
															type="button"
															variant="ghost"
															className="h-11 px-3 text-sm sm:h-9"
															onClick={() =>
																openMahasiswaPreview(doc.fileUrl, doc.fileName)
															}
														>
															Lihat
														</Button>
														{!doc.isVerified && (
															<AlertDialog>
																<AlertDialogTrigger
																	render={
																		<Button
																			type="button"
																			variant="ghost"
																			className="h-11 px-3 text-sm text-slate-600 hover:bg-st-bermasalah hover:text-st-bermasalah-fg sm:h-9"
																		>
																			Hapus
																		</Button>
																	}
																/>
																<AlertDialogContent className="rounded-xl border-slate-200 bg-white text-slate-800">
																	<AlertDialogTitle>
																		Hapus {r.label}?
																	</AlertDialogTitle>
																	<AlertDialogDescription className="text-sm text-slate-500">
																		Berkas yang menunggu diperiksa akan dihapus.
																		Anda bisa mengunggah ulang setelahnya.
																	</AlertDialogDescription>
																	<div className="mt-4 flex justify-end gap-3">
																		<AlertDialogCancel className="h-11 sm:h-9">
																			Batal
																		</AlertDialogCancel>
																		<AlertDialogAction
																			onClick={() => deleteReport(doc.id)}
																			className="h-11 bg-st-bermasalah-solid text-white hover:bg-st-bermasalah-solid/90 sm:h-9"
																		>
																			Ya, hapus
																		</AlertDialogAction>
																	</div>
																</AlertDialogContent>
															</AlertDialog>
														)}
													</span>
												</div>
											);
										})()
									)}
								</li>
							))}
						</ul>
					) : (
						<p className="text-sm text-slate-700">
							Semua laporan sudah diverifikasi CRM.
						</p>
					)}
					{canEditReports && (
						<div className="space-y-2">
							{!isEditingOds ? (
								<Button
									type="button"
									onClick={() => setIsEditingOds(true)}
									className="h-11 w-full bg-[#0517B0] px-6 font-semibold text-white hover:bg-[#04128A] sm:w-auto"
								>
									Unggah laporan
								</Button>
							) : (
								<Button
									type="button"
									variant="outline"
									onClick={() => setIsEditingOds(false)}
									className="h-11 w-full px-6 font-semibold sm:w-auto"
								>
									Selesai
								</Button>
							)}
							<p className="text-xs text-slate-500">PDF, maks. 5 MB.</p>
						</div>
					)}
				</section>
			) : null}

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				{studentId ? (
					<details className="group">
						<summary className={summaryClass}>
							Tri Dharma
							{summaryRight(triDharmaStatus)}
						</summary>
						<div className="pb-6">
							<CrmTriDharma
								studentId={studentId}
								isCrmAcc={isCrmAcc}
								triDharmaList={triDharmaList}
								onChanged={fetchData}
								embedded
							/>
						</div>
					</details>
				) : null}

				<details className="group">
					<summary className={summaryClass}>
						Video
						{summaryRight(videoStatus)}
					</summary>
					<div className="pb-6">
						<CrmUnggahVideo
							data={data}
							isCrmAcc={isCrmAcc}
							isMonthlyDone={isMonthlyDone}
							onChanged={fetchData}
							embedded
						/>
					</div>
				</details>

				{studentId ? (
					<details className="group">
						<summary className={summaryClass}>
							Berkas laporan
							{summaryRight(
								`${reports.filter((r) => r.done).length} dari ${reports.length} diverifikasi`,
							)}
						</summary>
						<ul className="zebra pb-2">
							{reports.map((r) => {
								const doc = docByKey.get(r.docKey);
								return (
									<li
										key={r.docKey}
										className="flex flex-wrap items-center justify-between gap-x-3 text-sm"
									>
										<span className="py-2 font-medium text-slate-900">
											{r.label}
										</span>
										<span className="flex items-center gap-3">
											<span
												className={
													r.done
														? "text-st-selesai-fg"
														: doc
															? "text-st-menunggu-fg"
															: "text-slate-500"
												}
											>
												{r.done
													? "Diverifikasi"
													: doc
														? "Menunggu diperiksa"
														: "Belum diunggah"}
											</span>
											{doc?.fileUrl && (
												<button
													type="button"
													onClick={() =>
														openMahasiswaPreview(doc.fileUrl, doc.fileName)
													}
													className="inline-flex min-h-11 items-center font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700"
												>
													Lihat
												</button>
											)}
										</span>
									</li>
								);
							})}
						</ul>
					</details>
				) : null}

				<details className="group">
					<summary className={summaryClass}>
						Dinilai CRM
						{summaryRight(`Kehadiran ${Math.round(attendancePercent)}%`)}
					</summary>
					<dl className="zebra space-y-3 pb-4 text-sm">
						<div className="flex flex-wrap justify-between gap-x-3">
							<dt className="text-slate-600">Kehadiran praktik</dt>
							<dd className="text-slate-900">
								{present} dari {total} hari ·{" "}
								{data?.practiceAttendance
									? "Memenuhi target"
									: "Belum memenuhi"}
							</dd>
						</div>
						{crmChecks.map((c) => (
							<div
								key={c.label}
								className="flex flex-wrap justify-between gap-x-3"
							>
								<dt className="text-slate-600">{c.label}</dt>
								<dd className="text-slate-900">
									{c.done ? "Selesai" : "Belum"}
								</dd>
							</div>
						))}
					</dl>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Penempatan pra-magang
						{summaryRight()}
					</summary>
					<dl className="zebra space-y-3 pb-4 text-sm">
						<div className="flex flex-wrap justify-between gap-x-3">
							<dt className="text-slate-600">Industri / mitra</dt>
							<dd className="text-slate-900 break-words">
								{data?.pramagangIndustry || "Belum ditentukan"}
							</dd>
						</div>
						<div className="flex flex-wrap justify-between gap-x-3">
							<dt className="text-slate-600">Periode</dt>
							<dd className="text-slate-900">
								{data?.pramagangStartDate
									? formatDate(data.pramagangStartDate)
									: "-"}{" "}
								s/d{" "}
								{data?.pramagangEndDate
									? formatDate(data.pramagangEndDate)
									: "-"}
							</dd>
						</div>
						<div className="flex flex-wrap justify-between gap-x-3">
							<dt className="text-slate-600">Izin belajar</dt>
							<dd className="text-slate-900">
								{data?.hasStudyPermit ? "Sudah terbit" : "Belum ada"}
							</dd>
						</div>
					</dl>
				</details>

				{data?.logs && data.logs.length > 0 && (
					<details className="group">
						<summary className={summaryClass}>
							Riwayat sesi komunikasi
							{summaryRight(String(data.logs.length))}
						</summary>
						<ul className="zebra pb-4">
							{data.logs.map((log: any) => (
								<li
									key={log.id}
									className="flex items-start justify-between gap-3 py-2 text-sm"
								>
									<div className="min-w-0">
										<p className="font-medium text-slate-900 break-words">
											{log.topic || "Sesi komunikasi monitoring"}
										</p>
										<p className="text-xs text-slate-500 break-words">
											{log.media || "Tatap muka"} ·{" "}
											{log.location || "Kampus / online"}
										</p>
									</div>
									<span className="shrink-0 text-xs text-slate-500">
										{formatDate(log.createdAt)}
									</span>
								</li>
							))}
						</ul>
					</details>
				)}
			</div>
		</div>
	);
}
