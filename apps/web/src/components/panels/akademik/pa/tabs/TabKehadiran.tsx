"use client";

import { useState } from "react";
import { TabMataKuliah } from "@/components/panels/kehadiran/detail/TabMataKuliah";
import { TabODS } from "@/components/panels/kehadiran/detail/TabODS";
import { TabPiket } from "@/components/panels/kehadiran/detail/TabPiket";
import { TabPramagang } from "@/components/panels/kehadiran/detail/TabPramagang";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
	studentId: number;
	/** Sembunyikan peta & GPS di bukti presensi (panel PA). */
	hideLocation?: boolean;
}

type SubTab = "mata-kuliah" | "piket" | "ods" | "pramagang";

const SUB_TABS: { id: SubTab; label: string; title?: string }[] = [
	{ id: "mata-kuliah", label: "Mata Kuliah" },
	{ id: "piket", label: "Piket" },
	{ id: "ods", label: "ODS", title: "One Day Service" },
	{ id: "pramagang", label: "Pra-Magang" },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function TabKehadiran({ studentId, hideLocation = false }: Props) {
	const [subTab, setSubTab] = useState<SubTab>("mata-kuliah");

	return (
		<section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
			<div className="overflow-x-auto border-b border-slate-100 px-4 py-3 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
				<fieldset className="m-0 flex w-max min-w-0 gap-1 rounded-lg border-0 bg-slate-100 p-1">
					<legend className="sr-only">Jenis kehadiran</legend>
					{SUB_TABS.map((t) => {
						const isActive = subTab === t.id;
						return (
							<button
								key={t.id}
								type="button"
								title={t.title}
								aria-pressed={isActive}
								onClick={() => setSubTab(t.id)}
								className={cn(
									"min-h-11 shrink-0 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-8",
									isActive
										? "bg-white text-slate-900 shadow-xs"
										: "text-slate-600 hover:text-slate-900",
								)}
							>
								{t.label}
							</button>
						);
					})}
				</fieldset>
			</div>

			{/* Sub-tab content */}
			<div>
				{subTab === "mata-kuliah" && (
					<TabMataKuliah studentId={studentId} hideLocation={hideLocation} />
				)}
				{subTab === "piket" && (
					<TabPiket studentId={studentId} hideLocation={hideLocation} />
				)}
				{subTab === "ods" && (
					<TabODS studentId={studentId} hideLocation={hideLocation} />
				)}
				{subTab === "pramagang" && <TabPramagang studentId={studentId} />}
			</div>
		</section>
	);
}
