"use client";

import { ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BERKAS_MAGANG, BerkasSaya } from "@/components/mahasiswa/BerkasSaya";
import { PasFotoStandar } from "@/components/mahasiswa/PasFotoStandar";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";
import { isTaiwanDestination } from "@/utils/panel-logic";

export default function MagangPanelMahasiswa() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}

		const handleFocus = () => {
			if (isAuthenticated && user?.role === "mahasiswa") {
				fetchData(false);
			}
		};
		window.addEventListener("focus", handleFocus);
		return () => window.removeEventListener("focus", handleFocus);
	}, [user, hasHydrated, isAuthenticated]);

	const fetchData = async (showLoading = true) => {
		if (showLoading) setLoading(true);
		try {
			const res = await api.mahasiswa.panel.magang.get();
			if (res.data?.success) {
				const d = res.data.data as any;
				setData(d);
			}
		} catch (err) {
			console.error("Gagal memuat data Magang:", err);
		} finally {
			if (showLoading) setLoading(false);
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

	// Checklist Pra-Paspor
	const localPraPasporItems = [
		{
			label: "Pas foto (4 jenis, lihat contoh)",
			checked: Boolean(data?.praPasporPasFoto),
		},
		{
			label: "Kartu Tanda Mahasiswa (KTM)",
			checked: Boolean(data?.praPasporKtm),
		},
		{
			label: "Kartu Tanda Penduduk (KTP)",
			checked: Boolean(data?.praPasporKtp),
		},
		{ label: "Kartu Keluarga (KK)", checked: Boolean(data?.praPasporKk) },
		{ label: "Akta Kelahiran", checked: Boolean(data?.praPasporAktaKelahiran) },
		{
			label: "Surat Izin Orang Tua / Wali",
			checked: Boolean(data?.praPasporSuratIzinOrtu),
		},
		{
			label: "Statement Letter SL21",
			checked: Boolean(data?.praPasporSl21),
		},
		{
			label: "Surat Keterangan Mahasiswa Aktif (SKMA)",
			checked: Boolean(data?.praPasporSkma),
		},
		{
			label: "Surat Rekomendasi Disdik",
			checked: Boolean(data?.praPasporRekomendasiDisdik),
		},
		{
			label: "Kartu Hasil Studi (KHS)",
			checked: Boolean(data?.praPasporKhs),
		},
		{
			label: "Kartu Rencana Studi (KRS)",
			checked: Boolean(data?.praPasporKrs),
		},
		{
			label: "Transkrip Nilai",
			checked: Boolean(data?.praPasporTranskrip),
		},
		{
			label: "Ijazah Pendidikan Terakhir",
			checked: Boolean(data?.praPasporIjazah),
		},
		...(data?.praPasporGapYear
			? [
					{
						label: "Surat Pernyataan Gap Year",
						checked: Boolean(data?.praPasporGapYear),
					},
				]
			: []),
	];

	// Daftar syarat dari server (sama dengan syarat ACC di panel staf): gap
	// year hanya bila ditandai PMB, Suhan hanya untuk tujuan Taiwan
	const serverChecklist: Array<{
		key: string;
		name: string;
		group: string;
		done: boolean;
	}> | null = Array.isArray(data?.accChecklist) ? data.accChecklist : null;
	const praPasporItems = serverChecklist
		? serverChecklist
				.filter((i) => i.group === "praPaspor")
				.map((i) => ({ label: i.name, checked: i.done }))
		: localPraPasporItems;
	const praPasporCompleted = praPasporItems.filter((i) => i.checked).length;
	const praPasporPercent = (praPasporCompleted / praPasporItems.length) * 100;

	// Checklist Dokumen & Tahapan Magang (Standarisasi 6 Dokumen Taiwan & Dokumen Keberangkatan)
	const localMainMagangItems = [
		{ key: "passportReady", label: "Paspor Fisik Valid" },
		{ key: "interviewReady", label: "Interview Perusahaan / User" },
		{ key: "mouReady", label: "MOU Kampus & Hotel Mitra" },
		{ key: "loaConfirmed", label: "Surat Penerimaan (LoA)" },
		{ key: "contractReady", label: "Kontrak Magang Resmi" },
		// Suhan hanya berlaku untuk penempatan Taiwan
		...(isTaiwanDestination(data?.destinationCountry)
			? [{ key: "suhanReady", label: "Suhan Izin Magang Taiwan" }]
			: []),
		{ key: "mcuReady", label: "Medical Check-Up (MCU) Full" },
		{ key: "visaReady", label: "Penerbitan Visa Magang" },
		{ key: "ticketReady", label: "Tiket Penerbangan" },
		{ key: "asesmenReady", label: "Asesmen & Pengarahan Keberangkatan" },
		{ key: "dokumentasiReady", label: "Dokumentasi Keberangkatan" },
		{ key: "agenReady", label: "Verifikasi Mitra Penempatan" },
		{
			key: "asuransiBtnBpjsReady",
			label: "Asuransi BPJS TK (Bank BTN / Indonesia)",
		},
		{
			key: "asuransiPenempatanReady",
			label: "Asuransi Kecelakaan Kerja Penempatan",
		},
		{ key: "ahliWarisReady", label: "Verifikasi Ahli Waris Keluarga" },
	];

	const mainMagangItems = serverChecklist
		? serverChecklist
				.filter((i) => i.group === "dokumen")
				.map((i) => ({ key: i.key, label: i.name }))
		: localMainMagangItems;

	const isMainItemChecked = (item: { key: string }) => {
		const fromServer = serverChecklist?.find((i) => i.key === item.key);
		if (fromServer) return fromServer.done;
		if (item.key === "mouReady")
			return Boolean(data?.mouReady ?? data?.moaReady);
		if (item.key === "asesmenReady")
			return Boolean(data?.asesmenReady ?? data?.pdtReady);
		if (item.key === "loaConfirmed")
			return Boolean(data?.loaConfirmed ?? data?.loaReady);
		return Boolean(data?.[item.key]);
	};

	const completedCount = mainMagangItems.filter((item) =>
		isMainItemChecked(item),
	).length;
	const checklistPercentage = (completedCount / mainMagangItems.length) * 100;
	const formatDate = (dateString: string | null | undefined) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		});
	};

	const done = (ok: boolean, yes = "Siap", no = "Belum") => (
		<span className={ok ? "text-st-selesai-fg" : "text-slate-500"}>
			{ok ? yes : no}
		</span>
	);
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
	const row = "flex flex-wrap items-baseline justify-between gap-x-3 py-2";
	const facts = (items: [string, React.ReactNode][]) => (
		<dl className="zebra pb-3 text-sm">
			{items.map(([k, v]) => (
				<div key={k} className={row}>
					<dt className="text-slate-500">{k}</dt>
					<dd className="text-right text-slate-900">{v}</dd>
				</div>
			))}
		</dl>
	);
	const group = (title: string, status: React.ReactNode) => (
		<div className={`${row} zebra-head text-sm font-medium`}>
			<span className="text-slate-900">{title}</span>
			{status}
		</div>
	);

	const asesmenDone = Boolean(data?.asesmenReady || data?.pdtReady);
	const asesmenDate =
		data?.asesmenDate || data?.pdtDate
			? `${formatDate(data?.asesmenDate || data?.pdtDate)}${data?.pdtEndDate ? ` s/d ${formatDate(data.pdtEndDate)}` : ""}`
			: "-";
	const documents: any[] = data?.documents ?? [];
	const praPasporLeft = praPasporItems.length - praPasporCompleted;
	const tahapLeft = mainMagangItems.length - completedCount;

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
						Magang
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Berkas pra-paspor, keberangkatan, dan penempatan.
					</p>
				</div>
				<div className="text-right">
					{data?.isAcc ? (
						<StatusBadge kategori="selesai">Sudah di-ACC Magang</StatusBadge>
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

			<section aria-labelledby="penempatan" className="space-y-3">
				<h2 id="penempatan" className="text-base font-semibold text-slate-900">
					Penempatan
				</h2>
				<dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
					{(
						[
							["Tujuan", data?.destinationCity || "-"],
							["Perusahaan", data?.internshipCompany || "-"],
							["Perkiraan terbang", formatDate(data?.estDepartureDate)],
							["Durasi kontrak", data?.internshipDuration || "1 Tahun"],
						] as [string, string][]
					).map(([k, v]) => (
						<div key={k} className="min-w-0">
							<dt className="text-slate-500">{k}</dt>
							<dd className="break-words font-medium text-slate-900">{v}</dd>
						</div>
					))}
				</dl>
			</section>

			<section aria-label="Progres magang" className="space-y-6">
				<div className="space-y-2">
					<div className="flex flex-wrap items-baseline justify-between gap-x-3">
						<h2 className="text-base font-semibold text-slate-900">
							Berkas pra-paspor
						</h2>
						<span className="text-sm text-slate-500">
							{praPasporCompleted} dari {praPasporItems.length} siap
						</span>
					</div>
					<Progress
						value={praPasporPercent}
						aria-label="Progres berkas pra-paspor"
					/>
				</div>
				<div className="space-y-2">
					<div className="flex flex-wrap items-baseline justify-between gap-x-3">
						<h2 className="text-base font-semibold text-slate-900">
							Tahapan keberangkatan
						</h2>
						<span className="text-sm text-slate-500">
							{completedCount} dari {mainMagangItems.length} siap
						</span>
					</div>
					<Progress
						value={checklistPercentage}
						aria-label="Progres tahapan keberangkatan"
					/>
				</div>
			</section>

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				<PasFotoStandar />
				<BerkasSaya
					studentId={data?.studentId}
					panel="magang"
					items={BERKAS_MAGANG}
					locked={Boolean(data?.isAcc)}
					onChanged={() => fetchData(false)}
				/>
				<details className="group">
					<summary className={summaryClass}>
						Daftar berkas pra-paspor
						{summaryRight(praPasporLeft ? `${praPasporLeft} belum` : "Lengkap")}
					</summary>
					<ul className="zebra pb-3 text-sm">
						{praPasporItems.map((item) => (
							<li key={item.label} className={row}>
								<span className="text-slate-900">{item.label}</span>
								{done(item.checked)}
							</li>
						))}
					</ul>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Daftar tahapan keberangkatan
						{summaryRight(tahapLeft ? `${tahapLeft} belum` : "Lengkap")}
					</summary>
					<ul className="zebra pb-3 text-sm">
						{mainMagangItems.map((item) => (
							<li key={item.key} className={row}>
								<span className="text-slate-900">{item.label}</span>
								{done(isMainItemChecked(item))}
							</li>
						))}
					</ul>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Paspor & visa
						{summaryRight(
							data?.passportReady && data?.visaReady ? "Siap" : "Belum siap",
						)}
					</summary>
					{group("Paspor", done(Boolean(data?.passportReady)))}
					{facts([
						["Nomor", data?.passportNo || "-"],
						["Berlaku sampai", formatDate(data?.passportExp)],
					])}
					{group(
						"Visa magang",
						done(Boolean(data?.visaReady), "Terbit", "Proses"),
					)}
					{facts([
						["Nomor", data?.visaNo || "-"],
						[
							"Tipe / status",
							[data?.visaType, data?.visaStatus].filter(Boolean).join(" · ") ||
								"-",
						],
					])}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						MCU, tiket & asesmen
						{summaryRight(
							`${[data?.mcuReady, data?.ticketReady, asesmenDone].filter(Boolean).length} dari 3 siap`,
						)}
					</summary>
					{group(
						"Medical check-up",
						done(Boolean(data?.mcuReady), "Fit / lulus", "Menunggu"),
					)}
					{facts([
						["RS / klinik", data?.mcuPlace || "-"],
						["Tanggal", formatDate(data?.mcuDate)],
						["Hasil", data?.mcuResult || "-"],
					])}
					{group("Tiket pesawat", done(Boolean(data?.ticketReady), "Terbit"))}
					{facts([
						[
							"Maskapai & penerbangan",
							[data?.ticketAirline, data?.ticketFlight]
								.filter(Boolean)
								.join(" · ") || "-",
						],
						["Tanggal terbang", formatDate(data?.ticketDate)],
					])}
					{group(
						"Asesmen & pengarahan",
						done(asesmenDone, "Selesai", "Menunggu jadwal"),
					)}
					{facts([
						["Tempat", data?.pdtPlace || "Kampus / Daring"],
						["Jadwal", asesmenDate],
					])}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Mitra penempatan
						{summaryRight(data?.agenReady ? "Terverifikasi" : "Proses")}
					</summary>
					{facts([
						[
							"Mitra",
							data?.mitraPenempatanNama || data?.internshipCompany || "-",
						],
						["Negara tujuan", data?.agenNegaraTujuan || "-"],
						["Departemen peminatan", data?.agenPeminatan || "-"],
					])}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Berkas magang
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
										{done(Boolean(doc.isVerified), "Terverifikasi", "Menunggu")}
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
						<p className="pb-3 text-sm text-slate-500">
							Belum ada berkas magang.
						</p>
					)}
				</details>
			</div>
		</div>
	);
}
