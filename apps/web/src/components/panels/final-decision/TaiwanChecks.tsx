"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { openDocumentReview } from "@/utils/document-review";
import type { FinalDecisionData } from "./config";

const TAIWAN_DOCS = [
	{ id: "taiwanPasFotoChecked", label: "Pas Foto" },
	{ id: "taiwanCvChecked", label: "CV Akademik" },
	{ id: "taiwanKtmChecked", label: "KTM Aktif" },
	{ id: "taiwanKhsChecked", label: "KHS Semester Berjalan" },
	{ id: "taiwanSl21Checked", label: "Statement Letter SL21" },
	{ id: "taiwanAktifChecked", label: "Surat Mahasiswa Aktif" },
	{ id: "taiwanGapYearChecked", label: "Dokumen Gap Year" },
	{ id: "taiwanPddiktiChecked", label: "NIM PD Dikti" },
	{ id: "taiwanPribadiChecked", label: "Dokumen Pribadi (KTP/KK)" },
];

// Dokumen resmi Taiwan: LOA & Suhan (izin magang). Kunci lama "taiwan_suhhan"
// tetap dibaca agar unggahan sebelumnya tidak hilang.
const CONTRACT_DOCS: { key: string; legacyKey?: string; label: string }[] = [
	{ key: "taiwan_loa", label: "Letter of Acceptance (LOA)" },
	{
		key: "taiwan_suhan",
		legacyKey: "taiwan_suhhan",
		label: "Suhan (Izin Magang Taiwan)",
	},
];

/** Bagian buka-tutup bawaan browser; bisa diketuk di layar sentuh. */
export function Collapsible({
	title,
	summary,
	children,
}: {
	title: string;
	summary?: string;
	children: ReactNode;
}) {
	return (
		<details className="group rounded-xl border border-slate-200 bg-white">
			<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-[#0517B0] sm:px-6 [&::-webkit-details-marker]:hidden">
				<span className="text-base font-semibold text-slate-900">
					{title}
					{summary && (
						<span className="ml-2 text-sm font-normal text-slate-500">
							{summary}
						</span>
					)}
				</span>
				<ChevronDown
					aria-hidden="true"
					className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none"
				/>
			</summary>
			<div className="border-t border-slate-100 px-4 py-4 sm:px-6">
				{children}
			</div>
		</details>
	);
}

export function TaiwanChecks({
	data,
	studentId,
}: {
	data: FinalDecisionData;
	studentId: number;
}) {
	const checkedCount = TAIWAN_DOCS.filter(
		(d) => data.academicData?.[d.id],
	).length;
	const contracts = CONTRACT_DOCS.map((t) => ({
		...t,
		doc: data.academicDocs?.find(
			(d) =>
				d.documentKey === t.key ||
				(t.legacyKey !== undefined && d.documentKey === t.legacyKey),
		),
	}));
	const uploaded = contracts.filter((c) => c.doc).length;

	return (
		<>
			<Collapsible
				title="Verifikasi 9 Berkas Kelayakan (Taiwan)"
				summary={`${checkedCount}/${TAIWAN_DOCS.length}`}
			>
				<ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
					{TAIWAN_DOCS.map((doc) => {
						const isChecked = Boolean(data.academicData?.[doc.id]);
						return (
							<li
								key={doc.id}
								className="flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 text-sm"
							>
								<span className="text-slate-700">{doc.label}</span>
								<span
									className={
										isChecked
											? "font-semibold text-emerald-700"
											: "text-slate-400"
									}
								>
									{isChecked ? "Lengkap" : "Belum"}
								</span>
							</li>
						);
					})}
				</ul>
				{/* shortcut: tombol "Cetak Surat Rekomendasi Sidik Paspor" disembunyikan karena
				    belum mencetak apa pun (hanya toast). Munculkan lagi saat PDF-nya dibuat. */}
			</Collapsible>

			<Collapsible
				title="Cross-check Dokumen Resmi Taiwan (LOA & Suhan)"
				summary={`${uploaded}/${CONTRACT_DOCS.length}`}
			>
				<ul className="divide-y divide-slate-100">
					{contracts.map(({ key, label, doc }) => (
						<li
							key={key}
							className="flex items-center justify-between gap-3 py-2.5"
						>
							<div className="min-w-0">
								<p className="text-sm font-medium text-slate-800">{label}</p>
								<p className="truncate text-xs text-slate-500">
									{doc ? doc.fileName : "Belum Diunggah"}
								</p>
							</div>
							{doc && (
								<Button
									variant="outline"
									size="sm"
									className="h-11 shrink-0 border-blue-200 px-3 text-xs font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-8"
									onClick={() =>
										openDocumentReview(
											studentId,
											doc.fileUrl,
											doc.fileName || "Dokumen_Keputusan.pdf",
											doc.documentKey || "decision",
										)
									}
								>
									Review Dokumen
								</Button>
							)}
						</li>
					))}
				</ul>
			</Collapsible>
		</>
	);
}
