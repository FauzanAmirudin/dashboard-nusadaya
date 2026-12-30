"use client";

import { useState } from "react";
import type { PanelStatusType } from "@/utils/status";
import { type getStudentAccDetails, hitungKondisi } from "./accChecklist";

export const KONDISI: ReadonlyArray<{
	key: PanelStatusType;
	label: string;
	bar: string;
}> = [
	{ key: "ACC", label: "ACC", bar: "bg-[#10b981]" },
	{ key: "AMAN", label: "Aman", bar: "bg-[#0ea5e9]" },
	{ key: "PROSES", label: "Berproses", bar: "bg-[#f59e0b]" },
	{ key: "BUTUH_PERHATIAN", label: "Butuh Perhatian", bar: "bg-[#ef4444]" },
];

/** Batang bertumpuk 100%: sebaran 4 kondisi untuk semua mahasiswa dan tiap divisi. */
export function KondisiDivisiChart({
	details,
}: {
	details: Array<ReturnType<typeof getStudentAccDetails>>;
}) {
	const [aktif, setAktif] = useState<string | null>(null);
	const total = details.length;

	if (total === 0) {
		return (
			<p className="py-8 text-sm text-slate-500">
				Belum ada mahasiswa pada angkatan ini.
			</p>
		);
	}

	const baris = [
		{
			key: "semua",
			name: "Semua divisi",
			n: hitungKondisi(details.map((d) => d.overallStatus)),
		},
		...(details[0]?.modules ?? []).map((m, i) => ({
			key: m.key,
			name: m.name,
			n: hitungKondisi(
				details.map((d) => d.modules[i]?.status ?? "BUTUH_PERHATIAN"),
			),
		})),
	];
	const persen = (n: number) => Math.round((n / total) * 100);

	return (
		<div>
			<ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
				{KONDISI.map((k) => (
					<li key={k.key} className="flex items-center gap-1.5">
						<span className={`size-2.5 rounded-sm ${k.bar}`} aria-hidden />
						{k.label}
					</li>
				))}
			</ul>

			<ul className="mt-3">
				{baris.map((b) => (
					<li
						key={b.key}
						className={`relative ${b.key === "semua" ? "mb-2 border-b border-slate-200 pb-2" : ""}`}
					>
						<button
							type="button"
							aria-label={`${b.name}: ${KONDISI.map((k) => `${k.label} ${b.n[k.key]} mahasiswa (${persen(b.n[k.key])}%)`).join(", ")}`}
							onMouseEnter={() => setAktif(b.key)}
							onMouseLeave={() => setAktif(null)}
							onFocus={() => setAktif(b.key)}
							onBlur={() => setAktif(null)}
							onClick={() => setAktif(b.key)}
							className="grid min-h-11 w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-md py-1.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:grid-cols-[7rem_1fr_4rem]"
						>
							<span
								className={`text-sm text-slate-900 ${b.key === "semua" ? "font-semibold" : "font-medium"}`}
							>
								{b.name}
							</span>
							<span className="text-right text-sm tabular-nums text-slate-700 sm:order-last">
								{b.n.ACC} ACC
							</span>
							<span className="col-span-2 flex h-5 gap-0.5 overflow-hidden rounded sm:col-span-1">
								{KONDISI.filter((k) => b.n[k.key] > 0).map((k) => (
									<span
										key={k.key}
										className={k.bar}
										style={{ flex: `${b.n[k.key]} 1 0%` }}
									/>
								))}
							</span>
						</button>

						{aktif === b.key && (
							<dl
								aria-hidden
								className="pointer-events-none absolute left-0 top-full z-20 w-60 max-w-full space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-sm sm:left-28"
							>
								{KONDISI.map((k) => (
									<div key={k.key} className="flex items-center gap-2">
										<dt className="flex flex-1 items-center gap-1.5 text-slate-600">
											<span className={`size-2.5 rounded-sm ${k.bar}`} />
											{k.label}
										</dt>
										<dd className="tabular-nums text-slate-900">
											<strong>{b.n[k.key]}</strong> ({persen(b.n[k.key])}%)
										</dd>
									</div>
								))}
							</dl>
						)}
					</li>
				))}
			</ul>
		</div>
	);
}
