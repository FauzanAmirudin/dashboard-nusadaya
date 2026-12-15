import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { API_URL, getToken } from "@/lib/eden";

type Flags = {
	pasFoto?: boolean | null;
	pasFotoMerah?: boolean | null;
	pasFotoPutih?: boolean | null;
	pasFotoBadan?: boolean | null;
	pasFotoSenyum?: boolean | null;
};

export const PAS_FOTO_CONTOH = [
	{
		key: "pas_foto_merah",
		field: "pasFotoMerah",
		label: "Setengah badan, latar merah",
		img: "setengah-merah.svg",
	},
	{
		key: "pas_foto_putih",
		field: "pasFotoPutih",
		label: "Setengah badan, latar putih",
		img: "setengah-putih.svg",
	},
	{
		key: "pas_foto_badan",
		field: "pasFotoBadan",
		label: "Seluruh badan",
		img: "seluruh-badan.svg",
	},
	{
		key: "pas_foto_senyum",
		field: "pasFotoSenyum",
		label: "Tersenyum, gigi terlihat",
		img: "tersenyum.svg",
	},
] as const;

/**
 * Standar 4 jenis pas foto + gambar contoh. Tanpa `flags` hanya menampilkan contoh.
 * Gambar di /public/contoh-pasfoto/ bisa diganti foto asli dengan nama file yang sama.
 */
/** Gambar contoh kustom dari Akademik (kunci -> alamat); kosong = pakai gambar bawaan. */
export function useContohKustom() {
	const [custom, setCustom] = useState<Record<string, string>>({});
	useEffect(() => {
		fetch(`${API_URL}/pas-foto-contoh`, {
			headers: { Authorization: `Bearer ${getToken()}` },
		})
			.then((r) => r.json())
			.then((j) => {
				const map: Record<string, string> = {};
				for (const x of j?.data ?? [])
					if (x.customUrl) map[x.key] = `${API_URL}${x.customUrl}`;
				setCustom(map);
			})
			.catch(() => {});
	}, []);
	return custom;
}

export function PasFotoStandar({ flags }: { flags?: Flags }) {
	const custom = useContohKustom();
	const done = flags ? PAS_FOTO_CONTOH.filter((t) => flags[t.field]).length : 0;
	// Data lama: 1 pas foto sudah diterima sebelum standar 4 jenis berlaku.
	const legacy = Boolean(flags?.pasFoto) && done === 0;
	const summaryRight = flags
		? legacy
			? "Diterima"
			: `${done} dari ${PAS_FOTO_CONTOH.length}`
		: "";

	return (
		<details className="group">
			<summary className="zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0517B0]/30">
				Contoh pas foto
				<span className="flex shrink-0 items-center gap-2 text-sm font-normal text-slate-500">
					{summaryRight}
					<ChevronDown
						className="h-4 w-4 transition-transform group-open:rotate-180"
						aria-hidden
					/>
				</span>
			</summary>
			<div className="space-y-4 pb-4 pt-3">
				<p className="text-sm text-slate-600">
					Wajib 4 jenis pas foto. Gunakan foto terbaru yang jelas dan tanpa
					filter.
				</p>
				<ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
					{PAS_FOTO_CONTOH.map((t) => {
						const ok = flags ? Boolean(flags[t.field]) : null;
						return (
							<li key={t.field} className="space-y-2">
								<img
									src={custom[t.key] ?? `/contoh-pasfoto/${t.img}`}
									alt={`Contoh pas foto ${t.label.toLowerCase()}`}
									className="aspect-[3/4] w-full rounded-md border border-slate-200 bg-white object-cover"
								/>
								<p className="text-sm font-medium text-slate-900">{t.label}</p>
								{ok !== null && !legacy && (
									<p
										className={`text-xs ${ok ? "text-st-selesai-fg" : "text-slate-500"}`}
									>
										{ok ? "Sudah ada" : "Belum ada"}
									</p>
								)}
							</li>
						);
					})}
				</ul>
				{legacy && (
					<p className="border-l-2 border-slate-200 pl-3 text-sm text-slate-600">
						Pas foto Anda sudah diterima. Bagian Pendaftaran bisa meminta foto
						tambahan sesuai 4 jenis di atas.
					</p>
				)}
			</div>
		</details>
	);
}
