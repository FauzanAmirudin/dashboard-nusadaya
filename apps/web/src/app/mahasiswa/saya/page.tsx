"use client";

import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
	DIVISI,
	getPanelProgressInfo,
	statusOf,
} from "@/components/mahasiswa/portal-shared";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";

type Me = {
	name?: string;
	nim?: string | null;
	cohort?: number;
	pa?: { fullName?: string | null } | null;
};

type FinalDecision = {
	evaluatorDecision?: string | null;
	isApprovedByDirector?: boolean | null;
};

const rowClass =
	"flex min-h-11 items-center gap-4 px-4 py-4 hover:bg-[#e8ebfa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30";

function finalLabel(fd: FinalDecision | undefined) {
	if (fd?.isApprovedByDirector) return "SK Direktur terbit, siap berangkat";
	if (fd?.evaluatorDecision === "layak_berangkat")
		return "Layak berangkat, menunggu SK Direktur";
	if (fd?.evaluatorDecision)
		return String(fd.evaluatorDecision).replace(/_/g, " ");
	return "Menunggu semua divisi selesai";
}

export default function SayaPage() {
	const [me, setMe] = useState<Me | null>(null);
	const [progress, setProgress] = useState<Record<string, any> | null>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		Promise.all([api.mahasiswa.me.get(), api.mahasiswa.progress.get()])
			.then(([meRes, progRes]) => {
				if (meRes.data?.success) setMe(meRes.data.data as Me);
				if (progRes.data?.success)
					setProgress(progRes.data.data as Record<string, any>);
			})
			.finally(() => setLoading(false));
	}, []);

	if (loading) {
		return (
			<div className="flex h-[50vh] items-center justify-center">
				<RefreshCw
					className="h-6 w-6 animate-spin text-[#0517B0]"
					aria-label="Memuat"
				/>
			</div>
		);
	}

	const fd = progress?.finalDecision as FinalDecision | undefined;
	const paName = me?.pa?.fullName;
	const paLabel =
		paName && paName.trim().toLowerCase() !== "pembimbing akademik"
			? `PA Anda: ${paName}`
			: "PA Anda";
	const bantuan: {
		topik: string;
		kontak: string;
		catatan?: string;
		href?: string;
		tautan?: string;
	}[] = [
		{
			topik: "KRS, nilai, dan cuti",
			kontak: `${paLabel}, lalu Bagian Akademik.`,
			href: "/mahasiswa/kuliah",
			tautan: "Buka Kuliah",
		},
		{
			topik: "Tagihan & pembayaran",
			kontak: "Bagian Keuangan.",
			href: "/mahasiswa/tagihan",
			tautan: "Buka Tagihan",
		},
		{
			topik: "Berkas ditolak atau perlu revisi",
			kontak: "Divisi yang memeriksa berkas itu (PMB, CRM, atau Magang).",
			catatan: "Baca dulu catatan penolakan di panel divisi tersebut.",
		},
		{
			topik: "Lupa kata sandi",
			kontak: "Bagian Akademik. Kata sandi mahasiswa direset oleh staf.",
		},
		{
			topik: "Ubah tanggal lahir atau data orang tua",
			kontak: "Ajukan di Profil, lalu disetujui Bagian Akademik.",
			href: "/mahasiswa/profil",
			tautan: "Buka Profil",
		},
	];

	return (
		<div className="space-y-8 pb-12">
			<header className="space-y-1">
				<h1 className="text-xl font-bold text-slate-900 break-words sm:text-2xl">
					{me?.name || "Saya"}
				</h1>
				<p className="text-sm text-slate-500">
					{[
						me?.nim ? `NIM ${me.nim}` : null,
						me?.cohort ? `Angkatan ${me.cohort}` : null,
						paName ? `PA ${paName}` : null,
					]
						.filter(Boolean)
						.join(" · ")}
				</p>
			</header>

			<section aria-labelledby="akun-heading" className="space-y-3">
				<h2
					id="akun-heading"
					className="text-base font-semibold text-slate-900"
				>
					Akun
				</h2>
				<ul className="zebra zebra-flush divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
					<li>
						<Link href="/mahasiswa/profil" className={rowClass}>
							<span className="flex-1 font-medium text-slate-900">
								Profil & data pribadi
							</span>
							<ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
						</Link>
					</li>
					<li>
						<Link href="/ganti-sandi" className={rowClass}>
							<span className="flex-1 font-medium text-slate-900">
								Ganti kata sandi
							</span>
							<ChevronRight className="h-4 w-4 text-slate-500" aria-hidden />
						</Link>
					</li>
				</ul>
			</section>

			<section
				id="progres"
				aria-labelledby="progres-heading"
				className="scroll-mt-20 space-y-3"
			>
				<div className="space-y-1">
					<h2
						id="progres-heading"
						className="text-base font-semibold text-slate-900"
					>
						Progres keberangkatan
					</h2>
					<p className="text-sm text-slate-500">
						Setiap divisi memeriksa dan memberi ACC. Setelah semua selesai, Tim
						Evaluasi & Finalisasi memutuskan keberangkatan magang.
					</p>
				</div>
				<ol className="zebra zebra-flush divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
					{DIVISI.map((d) => {
						const data = progress?.[d.key];
						const info = getPanelProgressInfo(d.key, data);
						const st = statusOf(data?.isAcc, data?.status);
						return (
							<li key={d.key}>
								<Link href={d.href} className={rowClass}>
									<div className="min-w-0 flex-1 space-y-2">
										<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
											<span className="font-semibold text-slate-900">
												{d.name}
											</span>
											<StatusBadge kategori={st.kategori}>
												{st.label}
											</StatusBadge>
										</div>
										<Progress value={info.percent} className="h-1.5" />
										<p className="truncate text-xs text-slate-500">
											{info.percent}% · {info.label}
										</p>
									</div>
									<ChevronRight
										className="h-4 w-4 shrink-0 text-slate-500"
										aria-hidden
									/>
								</Link>
							</li>
						);
					})}
					<li>
						<Link href="/mahasiswa/panel/evaluator" className={rowClass}>
							<div className="min-w-0 flex-1">
								<span className="block font-semibold text-slate-900">
									Evaluasi & Finalisasi
								</span>
								<span className="block text-sm text-slate-600">
									{finalLabel(fd)}
								</span>
							</div>
							<ChevronRight
								className="h-4 w-4 shrink-0 text-slate-500"
								aria-hidden
							/>
						</Link>
					</li>
					<li>
						<Link href="/mahasiswa/panel/pasca-magang" className={rowClass}>
							<div className="min-w-0 flex-1">
								<span className="block font-semibold text-slate-900">
									Pasca-magang
								</span>
								<span className="block text-sm text-slate-600">
									Berkas kepulangan setelah magang selesai
								</span>
							</div>
							<ChevronRight
								className="h-4 w-4 shrink-0 text-slate-500"
								aria-hidden
							/>
						</Link>
					</li>
				</ol>
			</section>

			<section
				id="bantuan"
				aria-labelledby="bantuan-heading"
				className="scroll-mt-20 space-y-3"
			>
				<h2
					id="bantuan-heading"
					className="text-base font-semibold text-slate-900"
				>
					Bantuan
				</h2>
				<dl className="zebra zebra-flush divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
					{bantuan.map((b) => (
						<div
							key={b.topik}
							className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-6"
						>
							<div className="min-w-0 flex-1 basis-60">
								<dt className="font-medium text-slate-900">{b.topik}</dt>
								<dd className="text-slate-600">{b.kontak}</dd>
								{b.catatan && (
									<dd className="mt-1 text-slate-500">{b.catatan}</dd>
								)}
							</div>
							{b.href && (
								<dd>
									<Link
										href={b.href}
										className="-mx-3 inline-flex min-h-11 items-center gap-1 rounded-lg px-3 font-medium text-[#0517B0] hover:bg-[#e8ebfa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
									>
										{b.tautan}
										<ChevronRight className="h-4 w-4" aria-hidden />
									</Link>
								</dd>
							)}
						</div>
					))}
				</dl>
			</section>
		</div>
	);
}
