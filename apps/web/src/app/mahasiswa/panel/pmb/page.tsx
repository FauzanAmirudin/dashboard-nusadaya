"use client";

import { AlertCircle, ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BERKAS_PMB, BerkasSaya } from "@/components/mahasiswa/BerkasSaya";
import { PasFotoStandar } from "@/components/mahasiswa/PasFotoStandar";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useRealtime } from "@/hooks/useRealtime";
import { api } from "@/lib/eden";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store";
import { formatRupiah } from "@/utils/format";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

export default function PmbPanelMahasiswa() {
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

	useRealtime(() => fetchData(true), {
		enabled: mounted && user?.role === "mahasiswa",
	});

	const fetchData = async (silent = false) => {
		if (!silent) setLoading(true);
		try {
			const res = await api.mahasiswa.panel.pmb.get();
			if (res.data?.success) {
				setData(res.data.data);
			}
		} catch (err) {
			console.error("Gagal mengambil data PMB:", err);
		} finally {
			setLoading(false);
		}
	};

	if (!mounted) return null;

	// Spinner hanya saat pertama dimuat; muat ulang setelah unggah tidak menggeser layar.
	if (loading && !data) {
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

	const mainChecklist = [
		{ label: "Penerimaan Formulir", checked: Boolean(data?.formReceived) },
		{ label: "Input Data Sistem", checked: Boolean(data?.dataInputted) },
		{ label: "Follow Up Awal", checked: Boolean(data?.initialFollowUp) },
		{
			label: "Pas foto (4 jenis)",
			checked: Boolean(data?.pasFoto),
		},
	];

	const docChecklist = [
		{ label: "Kartu Tanda Penduduk (KTP)", checked: Boolean(data?.docKtp) },
		{ label: "Kartu Keluarga (KK)", checked: Boolean(data?.docKk) },
		{ label: "Curriculum Vitae (CV)", checked: Boolean(data?.docCv) },
		{ label: "Ijazah Terakhir", checked: Boolean(data?.docIjazah) },
		{ label: "Transkrip Nilai", checked: Boolean(data?.docTranskrip) },
		{ label: "Paspor Halaman Depan", checked: Boolean(data?.docPassportDepan) },
		{ label: "Paspor Halaman Visa", checked: Boolean(data?.docPassportVisa) },
		{
			label: "Surat Keterangan Bebas Narkoba (SKBM)",
			checked: Boolean(data?.docSkbm),
		},
		{
			label: "Pre-Medical Check Up (Pre-MCU)",
			checked: Boolean(data?.docPreMcu),
		},
		{
			label: "Service Level Agreement (SLA)",
			checked: Boolean(data?.docSla),
		},
		{
			label: "Sertifikasi Bahasa (TOEIC/JLPT/TOCFL)",
			checked: Boolean(data?.docSertifikasiBahasa),
		},
	];

	const allItems = [...mainChecklist, ...docChecklist];
	const missing = allItems.filter((c) => !c.checked);
	const done = allItems.filter((c) => c.checked);
	const progressPercentage = (done.length / allItems.length) * 100;
	const plan = data?.paymentPlan;
	const dpUnpaid = Boolean(plan && !plan.statusDp);
	const documents: any[] = data?.documents ?? [];

	const summaryClass =
		"zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30";
	const chevron = (
		<ChevronDown
			className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
			aria-hidden
		/>
	);
	const termin = (
		label: string,
		nominal?: number,
		due?: string | null,
		notes?: string | null,
	) => (
		<div>
			<dt className="text-xs text-slate-500">{label}</dt>
			<dd className="text-sm font-medium text-slate-900">
				{formatRupiah(nominal || 0)}
				{due ? ` · jatuh tempo ${formatDate(due)}` : ""}
			</dd>
			{notes && <dd className="text-xs text-slate-600 break-words">{notes}</dd>}
		</div>
	);

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<Link
				href="/mahasiswa/saya"
				className="inline-flex min-h-11 items-center text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors"
			>
				<ArrowLeft className="w-4 h-4 mr-1" /> Kembali ke Saya
			</Link>

			<header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div className="min-w-0">
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">PMB</h1>
					<p className="mt-1 text-sm text-slate-500">
						Kelengkapan berkas pendaftaran dan pembayaran awal.
					</p>
				</div>
				<div className="text-right">
					{data?.isAcc ? (
						<StatusBadge kategori="selesai">Sudah di-ACC PMB</StatusBadge>
					) : data?.status === "TIDAK_AMAN" ? (
						<StatusBadge kategori="bermasalah">Perlu perhatian</StatusBadge>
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

			{data?.status === "TIDAK_AMAN" && !data?.isAcc && (
				<div
					role="alert"
					className="flex items-start gap-3 rounded-xl border border-st-bermasalah-line bg-st-bermasalah p-4 text-sm text-st-bermasalah-fg"
				>
					<AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
					<p>
						Data pendaftaran Anda perlu perhatian. Lengkapi berkas yang kurang.
					</p>
				</div>
			)}

			{data?.notes && (
				<section aria-labelledby="catatan-pmb" className="space-y-1">
					<h2
						id="catatan-pmb"
						className="text-base font-semibold text-slate-900"
					>
						Catatan dari Tim PMB
					</h2>
					<p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
						{data.notes}
					</p>
				</section>
			)}

			<section aria-labelledby="kelengkapan" className="space-y-4">
				<div className="flex items-baseline justify-between gap-3">
					<h2
						id="kelengkapan"
						className="text-base font-semibold text-slate-900"
					>
						Kelengkapan berkas
					</h2>
					<span className="text-sm text-slate-600">
						{done.length} dari {allItems.length}
					</span>
				</div>
				<Progress
					value={progressPercentage}
					className="h-2 bg-slate-100 rounded-full"
					aria-label="Kelengkapan berkas"
				/>
				{missing.length > 0 ? (
					<div>
						<h3 className="text-sm font-medium text-slate-900">
							Belum lengkap ({missing.length})
						</h3>
						<ul className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
							{missing.map((item) => (
								<li
									key={item.label}
									className="border-b border-slate-100 py-2.5 text-sm text-slate-700 break-words"
								>
									{item.label}
								</li>
							))}
						</ul>
					</div>
				) : (
					<p className="text-sm text-slate-700">Semua berkas sudah lengkap.</p>
				)}
			</section>

			<section aria-labelledby="pembayaran-dp" className="space-y-4">
				<h2
					id="pembayaran-dp"
					className="text-base font-semibold text-slate-900"
				>
					Pembayaran DP
				</h2>
				{plan ? (
					<>
						<dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
							<div>
								<dt className="text-xs text-slate-500">DP disepakati</dt>
								<dd className="text-base font-semibold text-slate-900">
									{formatRupiah(plan.totalDp || plan.pendaftaranDp || 0)}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-slate-500">Sudah dibayar</dt>
								<dd className="text-base font-semibold text-slate-900">
									{formatRupiah(plan.pembayaranAwalDp || 0)}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-slate-500">Status</dt>
								<dd className="text-base font-semibold text-slate-900">
									{plan.statusDp ? "Lunas" : "Belum lunas"}
								</dd>
							</div>
						</dl>
						{dpUnpaid &&
							(plan.billingNumber || plan.billingType === "tunai") && (
								<div className="text-sm text-slate-700">
									<p className="text-xs text-slate-500">Bayar ke</p>
									<p className="font-mono font-semibold text-slate-900 break-all">
										{plan.billingType === "tunai"
											? "Tunai di Bagian Keuangan"
											: plan.billingType === "rekening"
												? "Rekening"
												: "Virtual Account"}{" "}
										{plan.billingBankName ? `${plan.billingBankName} ` : ""}
										{plan.billingNumber}
									</p>
									{plan.billingAccountHolder && (
										<p>a.n. {plan.billingAccountHolder}</p>
									)}
									{plan.billingDueDate && (
										<p>Batas bayar {formatDate(plan.billingDueDate)}</p>
									)}
								</div>
							)}
						{dpUnpaid && (
							<Link
								href="/mahasiswa/tagihan"
								className={cn(
									buttonVariants(),
									"h-11 w-full bg-[#0517B0] px-6 font-semibold text-white hover:bg-[#04128A] sm:w-auto",
								)}
							>
								Lihat tagihan
							</Link>
						)}
					</>
				) : (
					<p className="text-sm text-slate-500">
						Skema pembayaran awal belum diatur oleh PMB.
					</p>
				)}
			</section>

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				<PasFotoStandar flags={data} />
				<BerkasSaya
					studentId={data?.studentId}
					panel="pmb"
					items={BERKAS_PMB}
					locked={Boolean(data?.isAcc)}
					onChanged={fetchData}
				/>
				{done.length > 0 && (
					<details className="group">
						<summary className={summaryClass}>
							Sudah lengkap ({done.length}){chevron}
						</summary>
						<ul className="grid grid-cols-1 gap-x-8 pb-4 sm:grid-cols-2">
							{done.map((item) => (
								<li
									key={item.label}
									className="py-2 text-sm text-slate-700 break-words"
								>
									{item.label}
								</li>
							))}
						</ul>
					</details>
				)}

				{plan && (
					<details className="group">
						<summary className={summaryClass}>
							Rincian biaya & janji bayar
							{chevron}
						</summary>
						<dl className="grid grid-cols-1 gap-4 pb-4 sm:grid-cols-2">
							<div>
								<dt className="text-xs text-slate-500">
									Total biaya pendidikan
								</dt>
								<dd className="text-sm font-medium text-slate-900">
									{formatRupiah(plan.totalBiaya || 0)}
								</dd>
							</div>
							{termin(
								"Janji bayar termin 2",
								plan.janjiTahap2Nominal,
								plan.janjiTahap2,
								plan.janjiTahap2Notes,
							)}
							{termin(
								"Janji bayar termin 3",
								plan.janjiTahap3Nominal,
								plan.janjiTahap3,
								plan.janjiTahap3Notes,
							)}
							{plan.pengajuanDanaTalangan && (
								<div className="sm:col-span-2">
									<dt className="text-xs text-slate-500">
										Pengajuan dana talangan
									</dt>
									<dd className="text-sm text-slate-700 whitespace-pre-wrap break-words">
										{plan.pengajuanDanaTalangan}
									</dd>
								</div>
							)}
						</dl>
					</details>
				)}

				<details className="group">
					<summary className={summaryClass}>
						Berkas yang diunggah ({documents.length}){chevron}
					</summary>
					{documents.length > 0 ? (
						<ul className="zebra pb-4">
							{documents.map((doc, i) => (
								<li
									key={doc.id ?? i}
									className="flex items-center justify-between gap-3 py-2"
								>
									<div className="min-w-0">
										<p className="truncate text-sm font-medium text-slate-900">
											{doc.documentKey.replace(/_/g, " ").toUpperCase()}
										</p>
										<p className="truncate text-xs text-slate-500">
											{doc.fileName}
											{" · "}
											<span
												className={
													doc.isVerified
														? "text-st-selesai-fg"
														: "text-st-menunggu-fg"
												}
											>
												{doc.isVerified
													? "Terverifikasi"
													: "Menunggu diperiksa"}
											</span>
										</p>
									</div>
									{doc.fileUrl && (
										<button
											type="button"
											onClick={() =>
												openMahasiswaPreview(doc.fileUrl, doc.fileName)
											}
											className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700"
										>
											Buka
										</button>
									)}
								</li>
							))}
						</ul>
					) : (
						<p className="pb-4 text-sm text-slate-500">
							Belum ada berkas PMB yang diunggah.
						</p>
					)}
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Info lain
						{chevron}
					</summary>
					<dl className="pb-4">
						<dt className="text-xs text-slate-500">
							Asrama Rumah Juang (dikelola CRM)
						</dt>
						<dd className="text-sm font-medium text-slate-900">
							{data?.rumahJuang ? "Terdaftar" : "Tidak terdaftar"}
						</dd>
					</dl>
				</details>
			</div>
		</div>
	);
}
