"use client";

import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/eden";
import { formatRupiah } from "@/utils/format";

type Todo = {
	key: string;
	kind: string;
	title: string;
	detail: string | null;
};

/**
 * Bagian atas halaman Tagihan: sisa, total dibayar, dan daftar yang perlu
 * dibayar (cicilan jatuh tempo, biaya tambahan, SPP yang mengunci KRS).
 * Daftar diambil dari GET /mahasiswa/beranda agar sama dengan Beranda.
 */
export function TagihanRingkas({
	sisaTagihan,
	totalTerbayar,
	totalBiaya,
}: {
	sisaTagihan: number;
	totalTerbayar: number;
	totalBiaya: number;
}) {
	const [due, setDue] = useState<Todo[]>([]);

	useEffect(() => {
		api.mahasiswa.beranda
			.get()
			.then((res) => {
				const todos = (res.data as { data?: { todos?: Todo[] } } | null)?.data
					?.todos;
				setDue((todos ?? []).filter((t) => t.kind === "tagihan"));
			})
			.catch(() => setDue([]));
	}, []);

	return (
		<section aria-labelledby="ringkasan-tagihan" className="space-y-6">
			<h2 id="ringkasan-tagihan" className="sr-only">
				Ringkasan tagihan
			</h2>
			<div className="space-y-2">
				<p className="text-sm text-slate-500">Sisa tagihan</p>
				<p className="break-words text-3xl font-bold text-slate-900">
					{formatRupiah(sisaTagihan)}
				</p>
				<Progress
					value={totalBiaya > 0 ? (totalTerbayar / totalBiaya) * 100 : 0}
					aria-label="Persentase biaya yang sudah dibayar"
				/>
				<p className="text-sm text-slate-600">
					{formatRupiah(totalTerbayar)} dari {formatRupiah(totalBiaya)} sudah
					dibayar
				</p>
			</div>

			{due.length > 0 && (
				<ul className="zebra divide-y divide-slate-200 border-y border-slate-200">
					{due.map((t) => (
						<li key={t.key} className="py-3">
							<p className="font-medium text-slate-900 break-words">
								{t.title}
							</p>
							{t.detail && (
								<p className="text-sm text-slate-600 break-words">{t.detail}</p>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
