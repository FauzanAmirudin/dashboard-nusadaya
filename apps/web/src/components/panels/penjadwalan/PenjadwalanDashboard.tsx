"use client";

import { Building2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { KelolaRuanganDialog } from "@/components/panels/penjadwalan/rooms";
import { TabJadwalKelas } from "@/components/panels/penjadwalan/TabJadwalKelas";
import { TabJadwalPiket } from "@/components/panels/penjadwalan/TabJadwalPiket";
import { TabJadwalPraktikum } from "@/components/panels/penjadwalan/TabJadwalPraktikum";
import { TabPengumuman } from "@/components/panels/penjadwalan/TabPengumuman";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/store";

// Jadwal Baris Pagi sudah tidak dipakai dan disembunyikan (AKD-048).
// Data lama di database tetap disimpan.
type PenjadwalanTabKey = "kelas" | "praktikum" | "piket" | "pengumuman";

const TABS: { key: PenjadwalanTabKey; label: string; short: string }[] = [
	{ key: "kelas", label: "Jadwal kelas", short: "Kelas" },
	{ key: "praktikum", label: "Jadwal praktikum", short: "Praktikum" },
	{ key: "piket", label: "Jadwal piket", short: "Piket" },
	{ key: "pengumuman", label: "Pengumuman", short: "Pengumuman" },
];

export function PenjadwalanDashboard() {
	const { user } = useAuthStore();
	const canEdit = user?.role === "superadmin" || user?.role === "akademik";
	const router = useRouter();
	const searchParams = useSearchParams();

	const tabQuery = searchParams.get("tab") as PenjadwalanTabKey | null;
	const allowedTabs = TABS.map((t) => t.key);
	const initialTab: PenjadwalanTabKey =
		tabQuery && allowedTabs.includes(tabQuery) ? tabQuery : "kelas";

	const [activeTab, setActiveTab] = useState<PenjadwalanTabKey>(initialTab);
	const [isRoomsOpen, setIsRoomsOpen] = useState(false);

	useEffect(() => {
		if (tabQuery && allowedTabs.includes(tabQuery)) {
			setActiveTab(tabQuery);
		}
	}, [tabQuery]);

	const handleTabChange = (val: string) => {
		const nextTab = val as PenjadwalanTabKey;
		setActiveTab(nextTab);
		router.replace(`/dashboard/penjadwalan?tab=${nextTab}`, { scroll: false });
	};

	return (
		<div className="space-y-6 pb-12">
			<div className="no-print flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h1 className="text-xl sm:text-2xl font-bold text-slate-900">
						Penjadwalan & Pengumuman
					</h1>
					<p className="text-slate-500 text-xs sm:text-sm mt-0.5">
						Jadwal kelas, praktikum, piket, dan pengumuman untuk mahasiswa.
					</p>
				</div>
				{canEdit && (
					<Button
						variant="outline"
						onClick={() => setIsRoomsOpen(true)}
						aria-label="Kelola ruangan"
						className="h-11 shrink-0 rounded-xl border-slate-200 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:h-10"
					>
						<Building2 className="w-4 h-4 sm:mr-1.5" />
						<span className="hidden sm:inline">Kelola ruangan</span>
					</Button>
				)}
			</div>

			<KelolaRuanganDialog
				open={isRoomsOpen}
				onClose={() => setIsRoomsOpen(false)}
			/>

			<Tabs
				value={activeTab}
				onValueChange={handleTabChange}
				className="w-full space-y-6"
			>
				<div className="no-print">
					{/* Ponsel: grid 2×2 berlabel pendek agar tidak terpotong */}
					<TabsList className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-auto">
						{TABS.map((t) => (
							<TabsTrigger
								key={t.key}
								value={t.key}
								className="min-h-11 px-4 sm:min-h-10"
							>
								<span className="sm:hidden">{t.short}</span>
								<span className="hidden sm:inline">{t.label}</span>
							</TabsTrigger>
						))}
					</TabsList>
				</div>

				<TabsContent value="kelas">
					<TabJadwalKelas canEdit={canEdit} />
				</TabsContent>
				<TabsContent value="praktikum">
					<TabJadwalPraktikum canEdit={canEdit} />
				</TabsContent>
				<TabsContent value="piket">
					<TabJadwalPiket canEdit={canEdit} />
				</TabsContent>
				<TabsContent value="pengumuman">
					<TabPengumuman canEdit={canEdit} user={user} />
				</TabsContent>
			</Tabs>
		</div>
	);
}
