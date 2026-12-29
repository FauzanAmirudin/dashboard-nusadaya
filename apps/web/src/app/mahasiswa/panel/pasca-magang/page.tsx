"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { API_URL, api } from "@/lib/eden";
import { useAuthStore } from "@/store";

const BERKAS = [
	{
		key: "logbookReady",
		docKey: "logbook",
		title: "Logbook harian magang",
		desc: "Ditandatangani supervisor industri. PDF.",
	},
	{
		key: "laporanAkhirReady",
		docKey: "laporan_akhir",
		title: "Laporan akhir magang",
		desc: "Sesuai format kampus. PDF.",
	},
	{
		key: "videoDokumentasiReady",
		docKey: "video_portofolio",
		title: "Video portofolio / luaran",
		desc: "Tautan video dan ringkasan luaran magang. PDF.",
	},
] as const;

/** Berkas kepulangan (pasca-magang), dipisah dari halaman Magang. */
export default function PascaMagangMahasiswa() {
	const { user, token, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [loading, setLoading] = useState(true);
	const [videoLink, setVideoLink] = useState("");
	const [savingLink, setSavingLink] = useState(false);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}
	}, [user, hasHydrated, isAuthenticated]);

	const fetchData = async (showLoading = true) => {
		if (showLoading) setLoading(true);
		try {
			const res = await api.mahasiswa.panel.magang.get();
			if (res.data?.success) {
				const d = res.data.data as any;
				setData(d);
				setVideoLink(d?.videoDokumentasiLink || "");
			}
		} catch (err) {
			console.error("Gagal memuat data pasca-magang:", err);
		} finally {
			if (showLoading) setLoading(false);
		}
	};

	const handleSaveVideoLink = async () => {
		setSavingLink(true);
		try {
			const res = await fetch(`${API_URL}/mahasiswa/magang/post-internship`, {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				},
				body: JSON.stringify({
					videoDokumentasiLink: videoLink.trim() || null,
				}),
			});
			const json = await res.json();
			if (!res.ok || !json?.success) {
				toast.error(json?.message || "Gagal menyimpan tautan video");
				return;
			}
			toast.success("Tautan video portofolio tersimpan");
			await fetchData(false);
		} catch {
			toast.error("Gagal menyimpan tautan video");
		} finally {
			setSavingLink(false);
		}
	};

	if (!mounted) return null;

	if (loading) {
		return (
			<div className="flex h-[50vh] items-center justify-center">
				<RefreshCw className="h-8 w-8 animate-spin text-[#0517B0]" />
			</div>
		);
	}

	const doneCount = BERKAS.filter((b) => Boolean(data?.[b.key])).length;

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
						Pasca-magang
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						Berkas kepulangan, diisi saat atau setelah magang selesai.
					</p>
				</div>
				{doneCount === BERKAS.length ? (
					<StatusBadge kategori="selesai">Lengkap</StatusBadge>
				) : (
					<StatusBadge kategori="perlu">
						{doneCount} dari {BERKAS.length} siap
					</StatusBadge>
				)}
			</header>

			{data?.studentId ? (
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					{BERKAS.map((item) => {
						const ready = Boolean(data?.[item.key]);
						return (
							<li key={item.key} className="space-y-3 py-5">
								<div className="flex flex-wrap items-baseline justify-between gap-x-3">
									<h2 className="text-sm font-medium text-slate-900">
										{item.title}
									</h2>
									<span
										className={`text-sm ${ready ? "text-st-selesai-fg" : "text-slate-500"}`}
									>
										{ready ? "Siap" : "Belum"}
									</span>
								</div>
								<p className="text-sm text-slate-500">{item.desc}</p>
								{item.key === "videoDokumentasiReady" && (
									<div className="space-y-1.5">
										<label
											htmlFor="mhs-videoDokumentasiLink"
											className="block text-sm font-medium text-slate-700"
										>
											Link Video Portofolio
										</label>
										<div className="flex flex-col gap-2 sm:flex-row">
											<Input
												id="mhs-videoDokumentasiLink"
												placeholder="https://youtube.com/... atau Drive"
												value={videoLink}
												onChange={(e) => setVideoLink(e.target.value)}
												className="h-11 bg-white text-sm"
											/>
											<Button
												type="button"
												variant="outline"
												disabled={savingLink}
												onClick={handleSaveVideoLink}
												className="h-11 shrink-0 text-sm font-medium"
											>
												{savingLink ? "Menyimpan..." : "Simpan Tautan"}
											</Button>
										</div>
									</div>
								)}
								<DocumentUpload
									studentId={data.studentId}
									panel="post-internship"
									documentKey={item.docKey}
									canEdit={true}
									onUploadSuccess={() => fetchData(false)}
								/>
							</li>
						);
					})}
				</ul>
			) : (
				<p className="text-sm text-slate-500">Data magang belum tersedia.</p>
			)}
		</div>
	);
}
