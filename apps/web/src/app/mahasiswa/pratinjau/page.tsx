"use client";

import { ArrowLeft, Download } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { getFileUrl } from "@/lib/eden";

const IMAGE_RE = /\.(jpg|jpeg|png|webp|gif|svg)($|\?)/i;

function PratinjauContent() {
	const router = useRouter();
	const params = useSearchParams();
	const url = params.get("url");
	const name = params.get("name") || "Dokumen";
	const fullUrl = getFileUrl(url);
	const isImage = IMAGE_RE.test(name) || (url ? IMAGE_RE.test(url) : false);

	const close = () => {
		if (window.opener) window.close();
		else if (window.history.length > 1) router.back();
		else router.push("/mahasiswa/saya");
	};

	return (
		<div className="space-y-4 pb-4">
			<div className="flex items-center gap-3">
				<Button
					variant="outline"
					onClick={close}
					className="h-11 shrink-0 px-3 sm:px-4"
				>
					<ArrowLeft aria-hidden className="size-4" />
					Tutup
				</Button>
				<h1
					className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900"
					title={name}
				>
					{name}
				</h1>
				{fullUrl && (
					<Button
						onClick={() => {
							const a = document.createElement("a");
							a.href = fullUrl;
							a.download = name;
							a.target = "_blank";
							a.click();
						}}
						className="h-11 shrink-0 bg-[#0517B0] px-4 text-white hover:bg-[#04128A]"
					>
						<Download aria-hidden className="size-4" />
						Unduh
					</Button>
				)}
			</div>

			{fullUrl ? (
				<div className="h-[calc(100dvh-16rem)] min-h-96 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
					{isImage ? (
						<div className="flex h-full w-full items-center justify-center overflow-auto p-4">
							<img
								src={fullUrl}
								alt={name}
								className="max-h-full max-w-full rounded-md bg-white object-contain"
							/>
						</div>
					) : (
						<iframe
							src={fullUrl}
							title={name}
							className="h-full w-full border-0"
						/>
					)}
				</div>
			) : (
				<p className="border-l-2 border-slate-200 py-2 pl-4 text-sm text-slate-700">
					Dokumen tidak ditemukan. Tutup halaman ini lalu buka dokumen lagi dari
					portal.
				</p>
			)}
		</div>
	);
}

export default function PratinjauMahasiswaPage() {
	return (
		<Suspense
			fallback={<p className="text-sm text-slate-500">Memuat dokumen…</p>}
		>
			<PratinjauContent />
		</Suspense>
	);
}
