/** Satu baris angka ringkasan tanpa kartu terpisah (Dashboard & Semua Mahasiswa). */
export function RingkasanAngka({
	items,
}: {
	items: Array<{ label: string; value: number }>;
}) {
	return (
		<dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 sm:p-6 xl:grid-cols-6">
			{items.map((it) => (
				<div key={it.label} className="flex min-w-0 flex-col-reverse">
					<dt className="text-xs text-slate-600 sm:text-sm">{it.label}</dt>
					<dd className="text-2xl font-bold tabular-nums text-slate-900">
						{it.value}
					</dd>
				</div>
			))}
		</dl>
	);
}
