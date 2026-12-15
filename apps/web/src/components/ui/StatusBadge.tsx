import {
	AlertTriangle,
	CheckCircle2,
	Clock,
	Info,
	Lock,
	type LucideIcon,
	XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { KATEGORI, type Kategori } from "@/utils/status-kategori";

/** Ikon per kategori: arti status tetap terbaca tanpa melihat warna. */
export const KATEGORI_IKON: Record<Kategori, LucideIcon> = {
	selesai: CheckCircle2,
	menunggu: Clock,
	perlu: AlertTriangle,
	bermasalah: XCircle,
	info: Info,
	terkunci: Lock,
};

/** Penanda status: ikon + teks berwarna kategori. `filled` memberi latar. */
export function StatusBadge({
	kategori,
	children,
	filled = false,
	className,
}: {
	kategori: Kategori;
	children: React.ReactNode;
	filled?: boolean;
	className?: string;
}) {
	const k = KATEGORI[kategori];
	const Ikon = KATEGORI_IKON[kategori];
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1.5 text-sm font-medium",
				k.text,
				filled &&
					cn("rounded-full border px-2.5 py-0.5 text-xs", k.bg, k.border),
				className,
			)}
		>
			<Ikon className="size-4 shrink-0" aria-hidden />
			{children}
		</span>
	);
}
