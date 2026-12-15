"use client";

import { TabMataKuliah } from "@/components/panels/kehadiran/detail/TabMataKuliah";
import { TabODS } from "@/components/panels/kehadiran/detail/TabODS";
import { TabPiket } from "@/components/panels/kehadiran/detail/TabPiket";
import { TabPramagang } from "@/components/panels/kehadiran/detail/TabPramagang";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface KehadiranPanelProps {
	studentId: number;
	hideHeader?: boolean;
}

// Baris Pagi sudah tidak dipakai dan disembunyikan (AKD-048); datanya tetap tersimpan.
const TABS = [
	{ key: "mata-kuliah", label: "Mata kuliah" },
	{ key: "piket", label: "Piket" },
	{ key: "ods", label: "One Day Service" },
	{ key: "pramagang", label: "Pra-magang" },
];

export function KehadiranPanel({
	studentId,
	hideHeader = false,
}: KehadiranPanelProps) {
	return (
		<div className="space-y-6">
			{!hideHeader && (
				<div className="min-w-0">
					<h2 className="text-base sm:text-lg font-semibold text-slate-900">
						Kehadiran
					</h2>
					<p className="text-xs sm:text-sm text-slate-500 mt-0.5">
						Presensi perkuliahan, piket, ODS, dan pra-magang.
					</p>
				</div>
			)}

			<Tabs
				defaultValue="mata-kuliah"
				className="w-full gap-0 overflow-hidden rounded-xl border border-slate-200 bg-white"
			>
				<div className="overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					<TabsList
						variant="line"
						className="h-auto w-max gap-6 p-0 px-4 sm:px-6"
					>
						{TABS.map((t) => (
							<TabsTrigger
								key={t.key}
								value={t.key}
								className="h-12 flex-none rounded-none px-0 text-slate-500 hover:text-slate-900 after:bg-[#0517B0] data-active:text-[#0517B0] group-data-horizontal/tabs:after:bottom-0"
							>
								{t.label}
							</TabsTrigger>
						))}
					</TabsList>
				</div>

				<TabsContent value="mata-kuliah">
					<TabMataKuliah studentId={studentId} />
				</TabsContent>
				<TabsContent value="piket">
					<TabPiket studentId={studentId} />
				</TabsContent>
				<TabsContent value="ods">
					<TabODS studentId={studentId} />
				</TabsContent>
				<TabsContent value="pramagang">
					<TabPramagang studentId={studentId} />
				</TabsContent>
			</Tabs>
		</div>
	);
}
