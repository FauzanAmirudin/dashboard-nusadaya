"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

/**
 * Buka/tutup bagian. Awalnya mengikuti `defaultOpen` (terbuka bila masih ada
 * yang belum lunas). Setelah pengguna menekan tombol, pilihannya yang dipakai.
 * `forceOpen` menahan bagian tetap terbuka (mis. saat mode edit).
 */
export function useCollapse(defaultOpen: boolean, forceOpen = false) {
	const [userOpen, setUserOpen] = useState<boolean | null>(null);
	const open = forceOpen || (userOpen ?? defaultOpen);
	return { open, toggle: () => setUserOpen(!open) };
}

interface CollapseToggleProps {
	open: boolean;
	onToggle: () => void;
	summary: string;
	controls: string;
	label?: string;
	closedLabel?: string;
	summaryClass?: string;
}

/** Satu baris ringkasan + tombol buka/tutup (target sentuh 44px). */
export function CollapseToggle({
	open,
	onToggle,
	summary,
	controls,
	label,
	closedLabel = "Tampilkan",
	summaryClass = "text-slate-700",
}: CollapseToggleProps) {
	return (
		<button
			type="button"
			onClick={onToggle}
			aria-expanded={open}
			aria-controls={controls}
			className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
		>
			<span className={`font-semibold ${summaryClass}`}>
				{label ? `${label} · ` : ""}
				{summary}
			</span>
			<span className="flex shrink-0 items-center gap-1 font-semibold text-[#0517B0]">
				<span className="sr-only sm:not-sr-only">
					{open ? "Sembunyikan" : closedLabel}
				</span>
				<ChevronDown
					aria-hidden="true"
					className={`size-4 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
				/>
			</span>
		</button>
	);
}
