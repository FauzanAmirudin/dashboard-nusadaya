"use client";

import { ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BERKAS_AKADEMIK, BerkasSaya } from "@/components/mahasiswa/BerkasSaya";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";
import { hasLowGpa } from "@/utils/panel-logic";

export default function AcademicPanelMahasiswa() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [loading, setLoading] = useState(true);

	const fetchData = async (isSilent = false) => {
		if (!isSilent) setLoading(true);
		try {
			const res = await api.mahasiswa.panel.akademik.get();
			if (res.data?.success) {
				setData(res.data.data);
			}
		} catch (err) {
			console.error("Gagal memuat data Akademik:", err);
		} finally {
			if (!isSilent) setLoading(false);
		}
	};

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}

		const handleSync = () => {
			if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
				fetchData(true);
			}
		};
		window.addEventListener("academic-data-updated", handleSync);
		window.addEventListener("course-updated", handleSync);

		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				if (
					msg.data?.type === "academic-data-updated" ||
					msg.data?.type === "course-updated"
				) {
					fetchData(true);
				}
			};
		} catch {}

		const handleVisibilityOrFocus = () => {
			if (document.visibilityState === "visible") {
				fetchData(true);
			}
		};
		document.addEventListener("visibilitychange", handleVisibilityOrFocus);
		window.addEventListener("focus", handleVisibilityOrFocus);

		return () => {
			window.removeEventListener("academic-data-updated", handleSync);
			window.removeEventListener("course-updated", handleSync);
			document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
			window.removeEventListener("focus", handleVisibilityOrFocus);
			if (bc) bc.close();
		};
	}, [user, hasHydrated, isAuthenticated]);

	if (!mounted) return null;

	if (loading) {
		return (
			<div className="flex items-center justify-center h-[50vh]">
				<RefreshCw className="w-8 h-8 text-[#0517B0] animate-spin" />
			</div>
		);
	}

	const formatDate = (dateString: string | null | undefined) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		});
	};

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
	const checklist = (rows: [string, boolean | undefined][]) => (
		<ul className="zebra pb-3 text-sm">
			{rows.map(([label, ok]) => (
				<li key={label} className="flex justify-between gap-3 py-2">
					<span className="min-w-0 text-slate-700">{label}</span>
					<span
						className={`shrink-0 ${ok ? "text-st-selesai-fg" : "text-slate-500"}`}
					>
						{ok ? "Selesai" : "Belum"}
					</span>
				</li>
			))}
		</ul>
	);

	const completedCount = [
		data?.pddiktiInput,
		data?.utsPassed,
		data?.uasPassed,
		data?.assignmentsCompleted,
		data?.attitudeIndicator,
		data?.academicCommunication,
	].filter(Boolean).length;
	const checklistPercentage = (completedCount / 6) * 100;

	const present = data?.attendancePresent || 0;
	const total = data?.attendanceTotal || 0;
	const attendancePercent = total > 0 ? (present / total) * 100 : 0;

	// Kehadiran Tambahan
	const piketPresent = data?.attendancePiketPresent || 0;
	const piketTotal = data?.attendancePiketTotal || 0;
	const piketPercent = piketTotal > 0 ? (piketPresent / piketTotal) * 100 : 0;

	const odsPresent = data?.attendanceOdsPresent || 0;
	const odsTotal = data?.attendanceOdsTotal || 0;
	const odsPercent = odsTotal > 0 ? (odsPresent / odsTotal) * 100 : 0;

	const pramagangPresent = data?.attendancePramagangPresent || 0;
	const pramagangTotal = data?.attendancePramagangTotal || 0;
	const pramagangPercent =
		pramagangTotal > 0 ? (pramagangPresent / pramagangTotal) * 100 : 0;

	const baseRows: [string, boolean | undefined][] = [
		["Terdaftar PDDIKTI", data?.pddiktiInput],
		["Lulus Evaluasi UTS", data?.utsPassed],
		["Lulus Evaluasi UAS", data?.uasPassed],
		["Tugas perkuliahan selesai semua", data?.assignmentsCompleted],
		["Indikator sikap & etika baik", data?.attitudeIndicator],
		["Komunikasi akademik lancar", data?.academicCommunication],
	];
	const taiwanRows: [string, boolean | undefined][] = [
		["Pas foto 4x6 (2 lembar)", data?.taiwanPasFotoChecked],
		["Formulir pendaftaran & CV", data?.taiwanCvChecked],
		["Fotokopi KTM", data?.taiwanKtmChecked],
		["Fotokopi KHS", data?.taiwanKhsChecked],
		["Bukti lulus SL21", data?.taiwanSl21Checked],
		["Surat aktif kuliah", data?.taiwanAktifChecked],
		["Screenshot PDDIKTI aktif", data?.taiwanPddiktiChecked],
		["Surat LoL", data?.taiwanLolChecked],
		["Surat LoA resmi", data?.taiwanLoaChecked],
		["Surat kuasa Suhhan", data?.taiwanSuhhanChecked],
	];
	const taiwanDone = taiwanRows.filter(([, ok]) => ok).length;
	const extras = [
		["Piket kampus", piketPresent, piketTotal, piketPercent],
		["Praktik ODS", odsPresent, odsTotal, odsPercent],
		["Pra-magang", pramagangPresent, pramagangTotal, pramagangPercent],
	] as const;
	const docs: any[] = data?.documents ?? [];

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
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Akademik
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Indeks prestasi, kehadiran, syarat kelulusan, dan assessment. KRS,
						nilai, dan KHS ada di menu{" "}
						<Link
							href="/mahasiswa/kuliah"
							className="font-medium text-[#0517B0] underline-offset-2 hover:underline"
						>
							Kuliah
						</Link>
						.
					</p>
				</div>
				<div className="sm:text-right">
					{data?.isAcc ? (
						<StatusBadge kategori="selesai">Sudah di-ACC Akademik</StatusBadge>
					) : (
						<StatusBadge kategori="menunggu">Sedang diproses</StatusBadge>
					)}
					{data?.isAcc && data?.accAt && (
						<p className="mt-1 text-xs text-slate-500">
							Disetujui {formatDate(data.accAt)}
						</p>
					)}
				</div>
			</header>

			<section aria-label="Ringkasan" className="space-y-3">
				<dl className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200">
					<div className="px-4 py-3 first:pl-0">
						<dt className="text-sm text-slate-500">IPK</dt>
						<dd className="text-xl font-bold text-slate-900 sm:text-2xl">
							{(data?.gpa / 100 || 0).toFixed(2)}
						</dd>
						<p className="text-xs text-slate-500">dari 4,00</p>
					</div>
					<div className="px-4 py-3">
						<dt className="text-sm text-slate-500">SKS</dt>
						<dd className="text-xl font-bold text-slate-900 sm:text-2xl">
							{data?.creditsCompleted || 0}
						</dd>
						<p className="text-xs text-slate-500">telah diakui</p>
					</div>
					<div className="px-4 py-3">
						<dt className="text-sm text-slate-500">Kehadiran</dt>
						<dd className="text-xl font-bold text-slate-900 sm:text-2xl">
							{Math.round(attendancePercent)}%
						</dd>
						<p className="text-xs text-slate-500">
							{present} dari {total} pertemuan
						</p>
					</div>
				</dl>
				{hasLowGpa(data?.gpa) && (
					<p className="border-l-2 border-st-bermasalah-line pl-3 text-sm text-st-bermasalah-fg">
						IPK di bawah 2,00. Segera temui Pembimbing Akademik Anda.
					</p>
				)}
				{data?.attendanceAlphaNote && (
					<p className="border-l-2 border-slate-200 pl-3 text-sm text-slate-600">
						<span className="font-medium text-slate-800">
							Catatan ketidakhadiran dari BAAK:
						</span>{" "}
						{data.attendanceAlphaNote}
					</p>
				)}
			</section>

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				<BerkasSaya
					studentId={data?.studentId}
					panel="akademik"
					items={BERKAS_AKADEMIK}
					locked={Boolean(data?.isAcc)}
					onChanged={() => fetchData(true)}
				/>
				{(piketTotal > 0 || odsTotal > 0 || pramagangTotal > 0) && (
					<details className="group" open>
						<summary className={summaryClass}>
							Kehadiran program khusus
							{summaryRight("")}
						</summary>
						<ul className="zebra pb-3 text-sm">
							{extras.map(([label, p, t, pct]) => (
								<li key={label} className="space-y-1.5 py-2">
									<div className="flex justify-between gap-3">
										<span className="text-slate-700">{label}</span>
										<span className="font-medium text-slate-900">
											{p}/{t} ({Math.round(pct)}%)
										</span>
									</div>
									<Progress value={pct} className="h-1 bg-slate-200" />
								</li>
							))}
						</ul>
					</details>
				)}

				<details className="group">
					<summary className={summaryClass}>
						Checklist evaluasi akademik
						{summaryRight(`${completedCount} dari 6`)}
					</summary>
					{checklist(baseRows)}
				</details>

				{data?.assessment && (
					<details className="group">
						<summary className={summaryClass}>
							Assessment pra-keberangkatan
							{summaryRight(
								data.assessment.score != null
									? `${data.assessment.score} / 100`
									: "Dalam penilaian",
							)}
						</summary>
						<div className="space-y-2 pb-3 text-sm">
							<p className="text-slate-700">
								Status: {data.assessment.status || "Belum dimulai"}
							</p>
							{data.assessment.notes && (
								<p className="border-l-2 border-slate-200 pl-3 text-slate-600">
									<span className="font-medium text-slate-800">
										Catatan tim evaluator:
									</span>{" "}
									{data.assessment.notes}
								</p>
							)}
						</div>
					</details>
				)}

				{data?.taiwanCohort && (
					<details className="group">
						<summary className={summaryClass}>
							Persyaratan keberangkatan Taiwan
							{summaryRight(`${taiwanDone} dari ${taiwanRows.length}`)}
						</summary>
						{checklist(taiwanRows)}
					</details>
				)}

				<details className="group">
					<summary className={summaryClass}>
						Berkas akademik
						{summaryRight(docs.length ? `${docs.length} berkas` : "Belum ada")}
					</summary>
					{docs.length > 0 ? (
						<ul className="zebra pb-3 text-sm">
							{docs.map((doc: any, i: number) => (
								<li
									key={doc.id ?? `${doc.documentKey}-${i}`}
									className="flex items-center justify-between gap-3 py-2"
								>
									<div className="min-w-0">
										<p className="truncate font-medium text-slate-900 capitalize">
											{doc.documentKey.replace(/_/g, " ")}
										</p>
										<p className="truncate text-xs text-slate-500">
											{doc.fileName}
										</p>
									</div>
									<div className="flex shrink-0 items-center gap-3">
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
												className="inline-flex min-h-11 items-center font-medium text-[#0517B0] underline-offset-2 hover:underline"
											>
												Buka
											</button>
										)}
									</div>
								</li>
							))}
						</ul>
					) : (
						<p className="pb-3 text-sm text-slate-500">
							Belum ada dokumen akademik yang diunggah.
						</p>
					)}
				</details>
			</div>
		</div>
	);
}
