import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ringkasan angka berbasis teks (pengganti NeumorphicStatCard, UI-003).
 * Angka besar + label; tanpa ikon hias, gradien, atau bayangan.
 * Lihat docs/panduan-desain-ui.md bagian 2.
 */
export function StatItem({
	label,
	value,
	className,
}: {
	label: string;
	value: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"min-w-0 rounded-xl border border-slate-200 bg-white p-4",
				className,
			)}
		>
			<span className="block text-2xl font-bold tabular-nums text-slate-900">
				{value}
			</span>
			<span className="mt-1.5 block text-xs sm:text-sm text-slate-700">
				{label}
			</span>
		</div>
	);
}
