"use client";

import { ArrowLeft, ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";
import type { Kategori } from "@/utils/status-kategori";

export default function EvaluatorPanelMahasiswa() {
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
			const res = await api.mahasiswa.panel.evaluator.get();
			if (res.data?.success) {
				setData(res.data.data);
			}
		} catch (err) {
			console.error("Gagal memuat data Evaluator:", err);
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

	const formatDate = (dateString: string | null | undefined) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		});
	};

	const decisionMap: Record<
		string,
		{ label: string; kategori: Kategori; desc: string }
	> = {
		layak_berangkat: {
			label: "Layak berangkat",
			kategori: "selesai",
			desc: "Semua syarat dari 6 divisi sudah terpenuhi. Anda siap diberangkatkan ke negara penempatan magang.",
		},
		lanjut_interview: {
			label: "Lanjut interview user",
			kategori: "menunggu",
			desc: "Anda direkomendasikan mengikuti wawancara langsung dengan perusahaan.",
		},
		ttd_kontrak: {
			label: "Tanda tangan kontrak",
			kategori: "menunggu",
			desc: "Tahap penandatanganan perjanjian magang dan surat persetujuan resmi.",
		},
		remedial: {
			label: "Perlu pembinaan",
			kategori: "bermasalah",
			desc: "Ada aspek bahasa, sikap, atau nilai yang perlu diperbaiki sebelum dievaluasi kembali.",
		},
		menunggu: {
			label: "Menunggu evaluasi",
			kategori: "menunggu",
			desc: "Data Anda sedang ditinjau Tim Evaluasi.",
		},
	};

	const currentDecision =
		decisionMap[data?.evaluatorDecision || "menunggu"] || decisionMap.menunggu;

	const panelList = [
		{ key: "pmb", name: "PMB", path: "pmb" },
		{ key: "crm", name: "CRM", path: "crm" },
		{ key: "finance", name: "Keuangan", path: "finance" },
		{ key: "academic", name: "Akademik", path: "akademik" },
		{ key: "pa", name: "PA", path: "pa" },
		{ key: "internship", name: "Magang", path: "magang" },
	];
	const accCount = panelList.filter(
		(p) => data?.panels?.[p.key]?.isAcc === true,
	).length;

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<Link
				href="/mahasiswa/saya"
				className="inline-flex min-h-11 items-center text-sm font-medium text-slate-500 hover:text-slate-900"
			>
				<ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Kembali ke Saya
			</Link>

			<header className="space-y-4">
				<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
					<div>
						<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
							Evaluasi &amp; finalisasi
						</h1>
						<p className="mt-1 text-sm text-slate-500">
							Keputusan akhir, pengesahan direktur, dan SK keberangkatan.
						</p>
					</div>
					<StatusBadge kategori={currentDecision.kategori}>
						{currentDecision.label}
					</StatusBadge>
				</div>
				<p className="text-sm text-slate-700">{currentDecision.desc}</p>
				{data?.evaluatorNotes && (
					<div className="space-y-1">
						<p className="text-sm font-medium text-slate-900">
							Catatan tim evaluasi
						</p>
						<p className="whitespace-pre-wrap text-sm text-slate-700">
							{data.evaluatorNotes}
						</p>
					</div>
				)}
				{data?.decidedAt && (
					<p className="text-sm text-slate-500">
						Ditetapkan {formatDate(data.decidedAt)}
					</p>
				)}
			</header>

			<section aria-labelledby="persetujuan-sk" className="space-y-3">
				<h2
					id="persetujuan-sk"
					className="text-base font-semibold text-slate-900"
				>
					Persetujuan &amp; SK
				</h2>
				<dl className="zebra divide-y divide-slate-200 border-y border-slate-200 text-sm">
					<div className="flex flex-wrap justify-between gap-x-3 py-3">
						<dt className="text-slate-700">Persetujuan direktur</dt>
						<dd
							className={
								data?.isApprovedByDirector
									? "text-st-selesai-fg"
									: "text-st-menunggu-fg"
							}
						>
							{data?.isApprovedByDirector ? "Disetujui" : "Menunggu"}
						</dd>
					</div>
					<div className="flex flex-wrap justify-between gap-x-3 py-3">
						<dt className="text-slate-700">SK keberangkatan</dt>
						<dd
							className={
								data?.skDocumentUrl ? "text-st-selesai-fg" : "text-slate-500"
							}
						>
							{data?.skDocumentUrl ? "Tersedia" : "Belum diunggah"}
						</dd>
					</div>
				</dl>
				{data?.skDocumentUrl && (
					<Button
						type="button"
						onClick={() =>
							openMahasiswaPreview(data.skDocumentUrl, "SK Keberangkatan")
						}
						className="h-11 w-full bg-[#0517B0] px-6 text-white hover:bg-[#04128A] sm:w-auto"
					>
						Lihat SK
					</Button>
				)}
			</section>

			<section aria-labelledby="divisi-acc" className="space-y-3">
				<div className="flex flex-wrap items-baseline justify-between gap-x-3">
					<h2
						id="divisi-acc"
						className="text-base font-semibold text-slate-900"
					>
						Divisi
					</h2>
					<span className="text-sm text-slate-500">
						{accCount} dari {panelList.length} ACC
					</span>
				</div>
				<Progress
					value={(accCount / panelList.length) * 100}
					aria-label="Divisi yang sudah ACC"
				/>
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					{panelList.map((p) => {
						const panelData = data?.panels?.[p.key];
						const isAcc = Boolean(panelData?.isAcc);
						return (
							<li key={p.key}>
								<Link
									href={`/mahasiswa/panel/${p.path}`}
									className="flex min-h-12 items-center gap-3 py-3 text-sm hover:bg-[#e8ebfa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30"
								>
									<span className="min-w-0 flex-1 font-medium text-slate-900">
										{p.name}
									</span>
									<span
										className={
											isAcc ? "text-st-selesai-fg" : "text-st-perlu-fg"
										}
									>
										{isAcc
											? `ACC${panelData?.accAt ? ` · ${formatDate(panelData.accAt)}` : ""}`
											: "Proses"}
									</span>
									<ChevronRight
										className="h-4 w-4 shrink-0 text-slate-500"
										aria-hidden
									/>
								</Link>
							</li>
						);
					})}
				</ul>
			</section>
		</div>
	);
}
