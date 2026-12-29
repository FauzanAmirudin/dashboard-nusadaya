"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PAS_FOTO_CONTOH } from "@/components/mahasiswa/PasFotoStandar";
import { Button } from "@/components/ui/button";
import { API_URL, getToken } from "@/lib/eden";

const MAX_BYTES = 2 * 1024 * 1024;
const TIPE = ["image/jpeg", "image/png", "image/webp"];

type Contoh = { key: string; customUrl: string | null };

/** Master gambar contoh pas foto yang tampil di portal mahasiswa (PMB/superadmin). */
export default function MasterPasFotoPage() {
	const [rows, setRows] = useState<Record<string, string | null>>({});
	const [busy, setBusy] = useState<string | null>(null);
	const inputs = useRef<Record<string, HTMLInputElement | null>>({});

	const load = useCallback(async () => {
		const res = await fetch(`${API_URL}/pas-foto-contoh`, {
			headers: { Authorization: `Bearer ${getToken()}` },
			cache: "no-store",
		});
		const json = await res.json().catch(() => null);
		const map: Record<string, string | null> = {};
		for (const x of (json?.data ?? []) as Contoh[]) map[x.key] = x.customUrl;
		setRows(map);
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	const send = async (key: string, method: "PUT" | "DELETE", file?: File) => {
		setBusy(key);
		try {
			const body = new FormData();
			if (file) body.append("file", file);
			const res = await fetch(`${API_URL}/pas-foto-contoh/${key}`, {
				method,
				headers: { Authorization: `Bearer ${getToken()}` },
				body: file ? body : undefined,
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok || json?.success === false) {
				toast.error(json?.message || "Gagal menyimpan gambar");
			} else {
				toast.success(
					method === "PUT" ? "Gambar contoh diganti" : "Dikembalikan ke bawaan",
				);
				await load();
			}
		} finally {
			setBusy(null);
		}
	};

	const pick = (key: string, file?: File) => {
		if (!file) return;
		if (!TIPE.includes(file.type)) {
			toast.error("Format harus JPG, PNG, atau WebP");
		} else if (file.size > MAX_BYTES) {
			toast.error("Ukuran gambar maksimal 2 MB");
		} else {
			send(key, "PUT", file);
		}
		const el = inputs.current[key];
		if (el) el.value = "";
	};

	return (
		<div className="max-w-5xl space-y-8 pb-12">
			<header>
				<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
					Master Contoh Pas Foto
				</h1>
				<p className="mt-1 text-sm text-slate-500">
					Gambar contoh yang dilihat mahasiswa di panel PMB dan Magang. Format
					JPG, PNG, atau WebP, maksimal 2 MB, rasio 3:4.
				</p>
			</header>

			<ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
				{PAS_FOTO_CONTOH.map((t) => {
					const custom = rows[t.key];
					return (
						<li
							key={t.key}
							className="mx-auto w-full max-w-xs space-y-3 sm:mx-0 sm:max-w-none"
						>
							<img
								src={
									custom ? `${API_URL}${custom}` : `/contoh-pasfoto/${t.img}`
								}
								alt={`Contoh pas foto ${t.label.toLowerCase()}`}
								className="aspect-[3/4] w-full rounded-md border border-slate-200 bg-white object-cover"
							/>
							<div>
								<p className="text-sm font-medium text-slate-900">{t.label}</p>
								<p className="text-xs text-slate-500">
									{custom ? "Gambar kustom" : "Gambar bawaan"}
								</p>
							</div>
							<div className="flex flex-col gap-2">
								<input
									ref={(el) => {
										inputs.current[t.key] = el;
									}}
									id={`file-${t.key}`}
									type="file"
									accept={TIPE.join(",")}
									className="sr-only"
									onChange={(e) => pick(t.key, e.target.files?.[0])}
								/>
								<Button
									type="button"
									disabled={busy === t.key}
									onClick={() => inputs.current[t.key]?.click()}
									className="h-11 bg-[#0517B0] text-white hover:bg-[#04128A]"
								>
									{busy === t.key ? "Menyimpan..." : "Ganti gambar"}
								</Button>
								{custom && (
									<Button
										type="button"
										variant="outline"
										disabled={busy === t.key}
										onClick={() => send(t.key, "DELETE")}
										className="h-11"
									>
										Kembalikan bawaan
									</Button>
								)}
							</div>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
