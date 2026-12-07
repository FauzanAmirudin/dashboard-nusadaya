"use client";

type RecapStatus = "DISETUJUI" | "MENUNGGU_REVIEW" | "PERLU_REVISI" | "BELUM";

export interface MonthlyRecap {
	items: Array<{
		month: string;
		year: number;
		status: RecapStatus;
		notes?: string | null;
	}>;
	summary: {
		total: number;
		disetujui: number;
		menungguReview: number;
		perluRevisi: number;
		belum: number;
	};
}

const STATUS_STYLE: Record<RecapStatus, { label: string; className: string }> =
	{
		DISETUJUI: {
			label: "Disetujui",
			className: "bg-emerald-50 text-emerald-700 border-emerald-200",
		},
		MENUNGGU_REVIEW: {
			label: "Menunggu review",
			className: "bg-amber-50 text-amber-700 border-amber-200",
		},
		PERLU_REVISI: {
			label: "Perlu revisi",
			className: "bg-rose-50 text-rose-700 border-rose-200",
		},
		BELUM: {
			label: "Belum disetor",
			className: "bg-slate-50 text-slate-500 border-slate-200",
		},
	};

/**
 * Rekap video konten per bulan (dari API `monthlyRecap`): bulan mana yang
 * sudah disetujui, menunggu review, perlu revisi, atau belum disetor.
 */
export function MonthlyVideoRecap({ recap }: { recap?: MonthlyRecap | null }) {
	if (!recap || recap.items.length === 0) return null;
	const { summary } = recap;
	return (
		<div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-xs font-bold text-slate-700">
					Rekap per Bulan ({summary.total} bulan)
				</p>
				<p className="text-[11px] text-slate-500">
					{summary.disetujui} disetujui · {summary.menungguReview} menunggu ·{" "}
					{summary.perluRevisi} perlu revisi ·{" "}
					<span
						className={summary.belum > 0 ? "text-rose-600 font-semibold" : ""}
					>
						{summary.belum} belum disetor
					</span>
				</p>
			</div>
			<div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-1.5">
				{recap.items.map((item) => {
					const style = STATUS_STYLE[item.status] ?? STATUS_STYLE.BELUM;
					return (
						<div
							key={`${item.year}-${item.month}`}
							title={item.notes ? `Catatan: ${item.notes}` : style.label}
							className={`rounded-lg border px-2 py-1.5 text-[11px] leading-tight ${style.className}`}
						>
							<div className="font-semibold">
								{item.month.slice(0, 3)} {item.year}
							</div>
							<div>{style.label}</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
