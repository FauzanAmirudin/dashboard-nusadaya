"use client";

import { ArrowLeft, Download, Minus, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { API_URL, getToken } from "@/lib/eden";

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const PAD = 32;

/** Gambar: ukuran awal muat dalam area tampil, bisa diperbesar/diperkecil. */
function ImagePreview({ src, alt }: { src: string; alt: string }) {
	const boxRef = useRef<HTMLDivElement>(null);
	const imgRef = useRef<HTMLImageElement>(null);
	const [box, setBox] = useState({ w: 0, h: 0 });
	const [nat, setNat] = useState({ w: 0, h: 0 });
	const [zoom, setZoom] = useState(1);

	useEffect(() => {
		const el = boxRef.current;
		if (!el) return;
		const ro = new ResizeObserver(() =>
			setBox({ w: el.clientWidth, h: el.clientHeight }),
		);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	// Gambar yang sudah termuat sebelum React aktif tidak memicu onLoad.
	useEffect(() => {
		const img = imgRef.current;
		if (img?.complete && img.naturalWidth)
			setNat({ w: img.naturalWidth, h: img.naturalHeight });
	}, [src]);

	const fit =
		nat.w && box.w
			? Math.min((box.w - PAD) / nat.w, (box.h - PAD) / nat.h, 1)
			: 0;
	const width = nat.w * fit * zoom;
	const step = (f: number) =>
		setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * f)));
	const btn =
		"inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 disabled:opacity-40 sm:h-9 sm:w-9";

	return (
		<div className="absolute inset-0 flex flex-col">
			<div className="flex items-center justify-center gap-1 border-b border-slate-200 bg-white px-2 py-1">
				<button
					type="button"
					aria-label="Perkecil"
					className={btn}
					disabled={zoom <= ZOOM_MIN}
					onClick={() => step(1 / 1.25)}
				>
					<Minus aria-hidden className="size-4" />
				</button>
				<span className="w-14 text-center text-sm tabular-nums text-slate-700">
					{Math.round(zoom * 100)}%
				</span>
				<button
					type="button"
					aria-label="Perbesar"
					className={btn}
					disabled={zoom >= ZOOM_MAX}
					onClick={() => step(1.25)}
				>
					<Plus aria-hidden className="size-4" />
				</button>
				<button
					type="button"
					className="ml-2 inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-[#0517B0] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30 sm:h-9"
					onClick={() => setZoom(1)}
				>
					Muat layar
				</button>
			</div>
			<div ref={boxRef} className="min-h-0 flex-1 overflow-auto">
				<div className="flex min-h-full min-w-full w-max items-center justify-center p-4">
					<img
						ref={imgRef}
						src={src}
						alt={alt}
						onLoad={(e) =>
							setNat({
								w: e.currentTarget.naturalWidth,
								h: e.currentTarget.naturalHeight,
							})
						}
						style={width ? { width, maxWidth: "none" } : { maxWidth: "100%" }}
						className="h-auto rounded-lg border border-slate-200 bg-white"
					/>
				</div>
			</div>
		</div>
	);
}

function DocumentReviewContent() {
	const searchParams = useSearchParams();
	const fileUrl = searchParams.get("url");
	const fileName = searchParams.get("name") || "Dokumen Tanpa Nama";
	const token = searchParams.get("token") || getToken();

	const cleanFileUrl = fileUrl?.startsWith("./") ? fileUrl.slice(1) : fileUrl;
	const isImage = Boolean(
		(fileName && /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(fileName)) ||
			(cleanFileUrl &&
				/\.(jpg|jpeg|png|webp|gif|svg)($|\?)/i.test(cleanFileUrl)),
	);
	let fullUrl = "";
	if (cleanFileUrl) {
		if (
			cleanFileUrl.startsWith("http://") ||
			cleanFileUrl.startsWith("https://")
		) {
			fullUrl = cleanFileUrl;
		} else {
			const normalizedPath = cleanFileUrl.startsWith("/")
				? cleanFileUrl
				: `/${cleanFileUrl}`;
			fullUrl = `${API_URL}${normalizedPath}`;
		}
		if (token && !fullUrl.includes("token=")) {
			const separator = fullUrl.includes("?") ? "&" : "?";
			fullUrl += `${separator}token=${token}`;
		}
	}

	const handleClose = () => {
		if (window.opener) {
			window.close();
		} else if (window.history.length > 1) {
			window.history.back();
		} else {
			window.close();
		}
	};

	const handleDownload = () => {
		const a = document.createElement("a");
		a.href = fullUrl;
		a.download = fileName;
		a.target = "_blank";
		a.click();
	};

	return (
		<section className="flex h-[calc(100dvh-8rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
			<header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:gap-4 sm:px-6">
				<Button
					variant="outline"
					className="h-11 shrink-0 cursor-pointer px-3 sm:h-9"
					onClick={handleClose}
				>
					<ArrowLeft aria-hidden className="size-4" />
					Tutup
				</Button>

				<div className="min-w-0 flex-1">
					<h1
						className="truncate text-sm font-semibold text-slate-900 sm:text-base"
						title={fileName}
					>
						{fileName}
					</h1>
					<p className="mt-0.5 text-sm text-slate-500">Pratinjau dokumen</p>
				</div>

				{fullUrl && (
					<Button
						aria-label="Unduh file"
						className="h-11 w-11 shrink-0 cursor-pointer bg-[#0517B0] p-0 text-white hover:bg-[#0517B0]/90 sm:h-9 sm:w-auto sm:px-4"
						onClick={handleDownload}
					>
						<Download aria-hidden className="size-4" />
						<span className="hidden sm:inline">Unduh file</span>
					</Button>
				)}
			</header>

			<div className="relative min-h-0 flex-1 bg-slate-100">
				{fullUrl ? (
					isImage ? (
						<ImagePreview src={fullUrl} alt={fileName} />
					) : (
						<iframe
							src={fullUrl}
							className="absolute inset-0 h-full w-full border-0"
							title={fileName}
						/>
					)
				) : (
					<div className="absolute inset-0 flex flex-col items-center justify-center bg-white px-6 text-center">
						<p className="font-semibold text-slate-900">
							Dokumen tidak ditemukan
						</p>
						<p className="mt-1 max-w-sm text-sm text-slate-500">
							Tautan ini tidak membawa alamat dokumen yang valid. Tutup halaman
							lalu buka dokumen lagi dari panel.
						</p>
					</div>
				)}
			</div>
		</section>
	);
}

export default function DocumentReviewPage() {
	return (
		<Suspense
			fallback={
				<div className="p-10 flex items-center justify-center">
					Memuat dokumen...
				</div>
			}
		>
			<DocumentReviewContent />
		</Suspense>
	);
}
