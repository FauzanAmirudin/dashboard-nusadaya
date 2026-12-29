"use client";

import { ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

export default function PaPanelMahasiswa() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}
	}, [user, hasHydrated, isAuthenticated]);

	const fetchData = async () => {
		setLoading(true);
		try {
			const res = await api.mahasiswa.panel.pa.get();
			if (res.data?.success) {
				setData(res.data.data);
			}
		} catch (err) {
			console.error("Gagal memuat data PA:", err);
		} finally {
			setLoading(false);
		}
	};

	if (!mounted) return null;

	if (loading) {
		return (
			<div className="flex items-center justify-center h-[50vh]">
				<RefreshCw className="w-8 h-8 text-[#0517B0] animate-spin" />
			</div>
		);
	}

	const completedCount = [
		data?.counselingDone,
		data?.mentalStable,
		data?.disciplineGood,
	].filter(Boolean).length;

	// Total hafalan kata dari sessions / vocabLogs
	const totalVocabFromSessions =
		data?.hafalanSessions?.reduce(
			(sum: number, s: any) => sum + (s.vocabCount || 0),
			0,
		) || 0;
	const totalVocabFromLogs =
		data?.vocabLogs?.reduce(
			(sum: number, log: any) => sum + (log.addedWords || 0),
			0,
		) || 0;
	const totalVocab = Math.max(totalVocabFromSessions, totalVocabFromLogs);
	const vocabTarget = data?.vocabTarget || 500;
	const vocabPercent = Math.min((totalVocab / vocabTarget) * 100, 100);

	const formatDate = (dateString: string | null | undefined) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		});
	};

	const totalInterviews = data?.interviews?.length || 0;
	const passedInterviews =
		data?.interviews?.filter((i: any) => i.result === "Lulus")?.length || 0;

	const checklist = [
		{ label: "Sesi konseling awal", done: data?.counselingDone },
		{ label: "Kondisi mental stabil", done: data?.mentalStable },
		{ label: "Kedisiplinan & sikap baik", done: data?.disciplineGood },
	];
	const vocabRows: {
		key: string;
		date: string;
		lang: string;
		count: string;
	}[] =
		data?.hafalanSessions?.length > 0
			? data.hafalanSessions.map((s: any) => ({
					key: String(s.id),
					date: formatDate(s.createdAt),
					lang: s.language === "lainnya" ? s.languageCustom : s.language,
					count: `+${s.vocabCount} kata${s.sentenceCount ? ` (${s.sentenceCount} kalimat)` : ""}`,
				}))
			: (data?.vocabLogs ?? []).map((log: any, idx: number) => ({
					key: String(idx),
					date: formatDate(log.date),
					lang: "Bahasa target",
					count: `+${log.addedWords} kata`,
				}));
	const counseling: any[] = data?.counselingLogs ?? [];
	const tripartite: any[] = data?.tripartiteLogs ?? [];
	const interviews: any[] = data?.interviews ?? [];
	const documents: any[] = data?.documents ?? [];
	const notes: any[] = data?.studentNotes ?? [];
	const hasNotes = Boolean(data?.disciplineNotes) || notes.length > 0;

	const summaryClass =
		"zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30";
	const summaryRight = (text: string) => (
		<span className="flex shrink-0 items-center gap-2 text-sm font-normal text-slate-500">
			{text}
			<ChevronDown
				className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
				aria-hidden
			/>
		</span>
	);
	const empty = (text: string) => (
		<p className="pb-3 text-sm text-slate-500">{text}</p>
	);
	const interviewResult = (r: string | null | undefined) =>
		r === "Lulus" ? (
			<span className="text-st-selesai-fg">Lulus</span>
		) : r === "Tidak Lulus" ? (
			<span className="text-slate-600">Tidak lulus</span>
		) : (
			<span className="text-st-menunggu-fg">Menunggu hasil</span>
		);

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<Link
				href="/mahasiswa/saya"
				className="inline-flex min-h-11 items-center text-sm font-medium text-slate-500 hover:text-slate-900"
			>
				<ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Kembali ke Saya
			</Link>

			<header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div>
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">PA</h1>
					<p className="mt-1 text-sm text-slate-500">
						Pendampingan, hafalan kosakata, dan interview magang.
					</p>
				</div>
				<div className="text-right">
					{data?.isAcc ? (
						<StatusBadge kategori="selesai">Sudah di-ACC PA</StatusBadge>
					) : (
						<StatusBadge kategori="menunggu">Sedang diproses</StatusBadge>
					)}
					{data?.isAcc && data?.accAt && (
						<p className="text-xs text-slate-500">
							Disetujui {formatDate(data.accAt)}
						</p>
					)}
				</div>
			</header>

			{hasNotes && (
				<section aria-labelledby="catatan-pa" className="space-y-3">
					<h2
						id="catatan-pa"
						className="text-base font-semibold text-slate-900"
					>
						Catatan dari PA
					</h2>
					<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
						{data?.disciplineNotes && (
							<li className="space-y-1 py-3">
								<p className="text-sm font-medium text-st-perlu-fg">
									Kedisiplinan
								</p>
								<p className="whitespace-pre-wrap text-sm text-slate-700">
									{data.disciplineNotes}
								</p>
							</li>
						)}
						{notes.map((note) => (
							<li key={note.id} className="space-y-1 py-3">
								<p className="text-sm text-slate-500">
									<span className="font-medium text-slate-900">
										{note.type
											? note.type.charAt(0).toUpperCase() + note.type.slice(1)
											: "Arahan bimbingan"}
									</span>{" "}
									· {formatDate(note.createdAt)}
								</p>
								<p className="whitespace-pre-wrap text-sm text-slate-700">
									{note.content}
								</p>
							</li>
						))}
					</ul>
				</section>
			)}

			<section aria-labelledby="penilaian-pa" className="space-y-3">
				<div className="flex flex-wrap items-baseline justify-between gap-x-3">
					<h2
						id="penilaian-pa"
						className="text-base font-semibold text-slate-900"
					>
						Penilaian PA
					</h2>
					<span className="text-sm text-slate-500">
						{completedCount} dari 3 selesai
					</span>
				</div>
				<dl className="zebra divide-y divide-slate-200 border-y border-slate-200 text-sm">
					{checklist.map((c) => (
						<div key={c.label} className="flex justify-between gap-3 py-3">
							<dt className="text-slate-700">{c.label}</dt>
							<dd className={c.done ? "text-st-selesai-fg" : "text-slate-500"}>
								{c.done ? "Selesai" : "Belum"}
							</dd>
						</div>
					))}
				</dl>
			</section>

			<section aria-labelledby="hafalan-pa" className="space-y-3">
				<div className="flex flex-wrap items-baseline justify-between gap-x-3">
					<h2
						id="hafalan-pa"
						className="text-base font-semibold text-slate-900"
					>
						Hafalan kosakata
					</h2>
					<span className="text-sm text-slate-500">
						{totalVocab} dari {vocabTarget} kata
					</span>
				</div>
				<Progress
					value={vocabPercent}
					aria-label={`Hafalan ${Math.round(vocabPercent)} persen`}
				/>
			</section>

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				<details className="group">
					<summary className={summaryClass}>
						Riwayat setoran hafalan
						{summaryRight(
							vocabRows.length ? `${vocabRows.length} setoran` : "Belum ada",
						)}
					</summary>
					{vocabRows.length ? (
						<ul className="zebra pb-3 text-sm">
							{vocabRows.map((r) => (
								<li
									key={r.key}
									className="flex flex-wrap justify-between gap-x-3 py-2"
								>
									<span className="text-slate-700">
										{r.date} · <span className="capitalize">{r.lang}</span>
									</span>
									<span className="font-medium text-slate-900">{r.count}</span>
								</li>
							))}
						</ul>
					) : (
						empty("Belum ada setoran hafalan.")
					)}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Konseling
						{summaryRight(
							counseling.length ? `${counseling.length} sesi` : "Belum ada",
						)}
					</summary>
					{counseling.length ? (
						<ul className="zebra pb-3 text-sm">
							{counseling.map((c) => (
								<li key={c.id} className="space-y-1 py-2">
									<p className="text-slate-500">
										<span className="font-medium text-slate-900">
											{formatDate(c.date)}
										</span>{" "}
										· {c.condition || "Selesai"}
									</p>
									<p className="text-slate-700">
										{c.notes || "Sesi konseling telah dilaksanakan."}
									</p>
								</li>
							))}
						</ul>
					) : (
						empty("Belum ada sesi konseling.")
					)}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Pertemuan tripartit
						{summaryRight(
							tripartite.length
								? `${tripartite.length} pertemuan`
								: "Belum ada",
						)}
					</summary>
					{tripartite.length ? (
						<ul className="zebra pb-3 text-sm">
							{tripartite.map((t) => (
								<li key={t.id} className="space-y-1 py-2">
									<p className="text-slate-500">
										<span className="font-medium text-slate-900">
											{t.contactType}: {t.contactName || "-"}
										</span>{" "}
										· {formatDate(t.contactDate)}
									</p>
									<p className="text-slate-700">
										{t.summary || "Pertemuan tripartit telah dilaksanakan."}
									</p>
								</li>
							))}
						</ul>
					) : (
						empty("Belum ada pertemuan tripartit.")
					)}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Interview magang
						{summaryRight(
							interviews.length
								? `${passedInterviews} lulus dari ${totalInterviews}`
								: "Belum ada",
						)}
					</summary>
					{interviews.length ? (
						<ul className="zebra pb-3 text-sm">
							{interviews.map((iv, index) => (
								<li
									key={iv.id || index}
									className="flex flex-wrap items-start justify-between gap-x-3 py-2"
								>
									<div className="min-w-0">
										<p className="font-medium text-slate-900">
											{iv.companyName}
										</p>
										<p className="text-slate-500">
											{formatDate(iv.date)} · {iv.country || "Tujuan magang"}
										</p>
										{iv.notes && <p className="text-slate-600">{iv.notes}</p>}
									</div>
									{interviewResult(iv.result)}
								</li>
							))}
						</ul>
					) : (
						empty("Belum ada interview magang.")
					)}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Berkas pendampingan
						{summaryRight(
							documents.length ? `${documents.length} berkas` : "Belum ada",
						)}
					</summary>
					{documents.length ? (
						<ul className="zebra pb-3 text-sm">
							{documents.map((doc, i) => (
								<li
									key={doc.id ?? i}
									className="flex flex-wrap items-center justify-between gap-x-3"
								>
									<span className="min-w-0 py-2">
										<span className="block font-medium capitalize text-slate-900">
											{doc.documentKey.replace(/_/g, " ")}
										</span>
										<span className="block truncate text-slate-500">
											{doc.fileName}
										</span>
									</span>
									<span className="flex items-center gap-3">
										<span
											className={
												doc.isVerified ? "text-st-selesai-fg" : "text-slate-500"
											}
										>
											{doc.isVerified ? "Terverifikasi" : "Menunggu"}
										</span>
										{doc.fileUrl && (
											<button
												type="button"
												onClick={() =>
													openMahasiswaPreview(doc.fileUrl, doc.fileName)
												}
												className="min-h-11 font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
											>
												Lihat
											</button>
										)}
									</span>
								</li>
							))}
						</ul>
					) : (
						empty("Belum ada berkas PA.")
					)}
				</details>
			</div>
		</div>
	);
}
