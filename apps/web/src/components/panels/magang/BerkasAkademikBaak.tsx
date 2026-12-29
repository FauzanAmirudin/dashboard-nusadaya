"use client";

import { DocumentUpload } from "@/components/ui/DocumentUpload";
import { ChecklistGroup } from "./ChecklistRow";

const BAAK_ITEMS = [
	{
		key: "praPasporKhs",
		docKey: "khs",
		label: "KHS (Kartu Hasil Studi)",
	},
	{
		key: "praPasporKrs",
		docKey: "krs",
		label: "KRS (Kartu Rencana Studi)",
	},
	{
		key: "praPasporTranskrip",
		docKey: "transkrip",
		label: "Transkrip Akademik Kumulatif",
	},
];

/**
 * Tiga berkas akademik (KHS, KRS, Transkrip) — bagian dari 13 syarat Pra-Paspor.
 * Status ketiganya tidak dicentang manual: diisi otomatis oleh sinkronisasi
 * BAAK Akademik (`syncKhsToMagang`). Nilai perkuliahannya sendiri ada di tab
 * Nilai Akademik.
 */
export function BerkasAkademikBaak({
	studentId,
	data,
	canEdit,
	fetchInternshipData,
}: {
	studentId: number;
	data: Record<string, unknown> | null;
	canEdit: boolean;
	fetchInternshipData: () => Promise<void>;
}) {
	const items = BAAK_ITEMS.map((it) => ({
		...it,
		done: Boolean(data?.[it.key]),
	}));
	const doneCount = items.filter((it) => it.done).length;

	return (
		<ChecklistGroup
			title="Berkas Akademik (dari BAAK)"
			done={doneCount}
			total={items.length}
		>
			<li className="space-y-4 px-4 py-4 sm:px-6">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<p className="text-xs text-slate-500">
							Tercentang otomatis saat BAAK Akademik melakukan sinkronisasi,
							bukan dicentang manual.
						</p>
						<ul className="mt-2 flex flex-wrap gap-2">
							{items.map((it) => (
								<li
									key={it.key}
									className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
										it.done
											? "border-emerald-200 bg-emerald-50 text-emerald-800"
											: "border-amber-200 bg-amber-50 text-amber-800"
									}`}
								>
									<span aria-hidden="true">{it.done ? "✓" : "!"}</span>
									{it.label.split(" (")[0]}
									<span className="sr-only">
										{it.done ? "sudah tersinkron" : "belum tersinkron"}
									</span>
								</li>
							))}
						</ul>
					</div>
				</div>

				<ul className="divide-y divide-slate-100 border-t border-slate-100">
					{items.map((it) => (
						<li key={it.docKey} className="py-3">
							<div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] md:items-start md:gap-6">
								<div className="min-w-0">
									<p className="text-sm font-semibold text-slate-900">
										{it.label}
									</p>
								</div>
								<DocumentUpload
									studentId={studentId}
									panel="magang"
									documentKey={it.docKey}
									canEdit={canEdit}
									onUploadSuccess={fetchInternshipData}
									onUpdate={fetchInternshipData}
								/>
							</div>
						</li>
					))}
				</ul>
			</li>
		</ChecklistGroup>
	);
}
