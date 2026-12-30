"use client";

import { ChevronDown, Download } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type StreamItem,
	useFinanceProjections,
} from "@/hooks/useFinanceProjections";
import { useAuthStore } from "@/store";
import { EditProjectionTargetModal } from "./EditProjectionTargetModal";
import { FinanceComparisonChart } from "./FinanceComparisonChart";
import { FinanceProjectionTable } from "./FinanceProjectionTable";
import { FinanceStreamCards } from "./FinanceStreamCards";

type DatePreset =
	| "this_month"
	| "last_month"
	| "last_3_months"
	| "this_year"
	| "all"
	| "custom";

const datePresetButtons: { key: DatePreset; label: string }[] = [
	{ key: "this_month", label: "Bulan Ini" },
	{ key: "last_month", label: "Bulan Lalu" },
	{ key: "last_3_months", label: "3 Bulan" },
	{ key: "this_year", label: "Tahun Ini" },
	{ key: "all", label: "Semua Waktu" },
	{ key: "custom", label: "Kustom" },
];

/** YYYY-MM-DD waktu setempat; toISOString (UTC) bergeser ke hari sebelumnya. */
const tanggalLokal = (d: Date) => d.toLocaleDateString("sv-SE");

export function FinanceProjectionsDashboard() {
	const { user } = useAuthStore();
	const canEditTarget = Boolean(
		user && (user.role === "finance" || user.role === "superadmin"),
	);

	const [selectedCohort, setSelectedCohort] = useState<string>("all");
	const [selectedYear, setSelectedYear] = useState<number>(2026);
	const [datePreset, setDatePreset] = useState<DatePreset>("this_year");
	const [customStartDate, setCustomStartDate] = useState<string>(() => {
		const now = new Date();
		return tanggalLokal(new Date(now.getFullYear(), 0, 1));
	});
	const [customEndDate, setCustomEndDate] = useState<string>(() => {
		const now = new Date();
		return tanggalLokal(new Date(now.getFullYear(), 11, 31));
	});

	const [isEditTargetModalOpen, setIsEditTargetModalOpen] = useState(false);

	// Calculate active date range
	const activeDateRange = useMemo(() => {
		const now = new Date();
		if (datePreset === "this_month") {
			const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
			const end = new Date(
				now.getFullYear(),
				now.getMonth() + 1,
				0,
				23,
				59,
				59,
				999,
			);
			const label = start.toLocaleDateString("id-ID", {
				month: "long",
				year: "numeric",
			});
			return { start, end, label: `Bulan Ini (${label})` };
		}
		if (datePreset === "last_month") {
			const start = new Date(
				now.getFullYear(),
				now.getMonth() - 1,
				1,
				0,
				0,
				0,
				0,
			);
			const end = new Date(
				now.getFullYear(),
				now.getMonth(),
				0,
				23,
				59,
				59,
				999,
			);
			const label = start.toLocaleDateString("id-ID", {
				month: "long",
				year: "numeric",
			});
			return { start, end, label: `Bulan Lalu (${label})` };
		}
		if (datePreset === "last_3_months") {
			const start = new Date(
				now.getFullYear(),
				now.getMonth() - 2,
				1,
				0,
				0,
				0,
				0,
			);
			const end = new Date(
				now.getFullYear(),
				now.getMonth() + 1,
				0,
				23,
				59,
				59,
				999,
			);
			return { start, end, label: "3 Bulan Terakhir" };
		}
		if (datePreset === "this_year") {
			const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
			const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
			return { start, end, label: `Tahun Ini (${now.getFullYear()})` };
		}
		if (datePreset === "custom" && customStartDate && customEndDate) {
			const start = new Date(`${customStartDate}T00:00:00`);
			const end = new Date(`${customEndDate}T23:59:59`);
			const startStr = start.toLocaleDateString("id-ID", {
				day: "numeric",
				month: "short",
				year: "numeric",
			});
			const endStr = end.toLocaleDateString("id-ID", {
				day: "numeric",
				month: "short",
				year: "numeric",
			});
			return { start, end, label: `${startStr} - ${endStr}` };
		}
		// All time
		const start = new Date(2020, 0, 1);
		const end = new Date(2035, 11, 31);
		return { start, end, label: "Semua Waktu" };
	}, [datePreset, customStartDate, customEndDate]);

	// Fetch projection data from server API
	const {
		data: projectionsData,
		isLoading,
		isPlaceholderData,
		refetch,
	} = useFinanceProjections({
		cohort: selectedCohort,
		year: selectedYear,
		startDate:
			datePreset === "all" ? undefined : tanggalLokal(activeDateRange.start),
		endDate:
			datePreset === "all" ? undefined : tanggalLokal(activeDateRange.end),
	});

	// Pil biru yang meluncur ke tab terpilih
	const tabsRef = useRef<HTMLDivElement>(null);
	const [pill, setPill] = useState<{
		x: number;
		y: number;
		w: number;
		h: number;
	} | null>(null);
	useLayoutEffect(() => {
		const box = tabsRef.current;
		if (!box) return;
		const measure = () => {
			const el = box.querySelector<HTMLElement>('[aria-pressed="true"]');
			if (!el) return;
			setPill({
				x: el.offsetLeft,
				y: el.offsetTop,
				w: el.offsetWidth,
				h: el.offsetHeight,
			});
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(box);
		return () => ro.disconnect();
	}, [datePreset]);

	// Sinkronisasi Real-Time multi-panel & multi-tab
	useEffect(() => {
		const handleSyncEvent = () => {
			refetch();
		};
		window.addEventListener("student-updated", handleSyncEvent);
		window.addEventListener("pmb-progress-sync", handleSyncEvent);

		let channel: BroadcastChannel | null = null;
		try {
			if (typeof BroadcastChannel !== "undefined") {
				channel = new BroadcastChannel("dashboard-realtime-sync");
				channel.onmessage = () => {
					refetch();
				};
			}
		} catch {}

		return () => {
			window.removeEventListener("student-updated", handleSyncEvent);
			window.removeEventListener("pmb-progress-sync", handleSyncEvent);
			if (channel) channel.close();
		};
	}, [refetch]);

	// Default fallback streams if loading
	const streams: StreamItem[] = useMemo(() => {
		if (projectionsData?.streams && projectionsData.streams.length > 0) {
			return projectionsData.streams;
		}
		return [
			{
				category: "pmb",
				label: "PMB (Registrasi Awal)",
				subLabel: "Biaya masuk / daftar ulang mahasiswa baru",
				target: 75_000_000,
				realisasi: 0,
				percentage: 0,
				sisa: 75_000_000,
				surplus: 0,
			},
			{
				category: "spp_taiwan",
				label: "SPP Taiwan",
				subLabel: "Program persiapan kuliah & vokasi Taiwan",
				target: 150_000_000,
				realisasi: 0,
				percentage: 0,
				sisa: 150_000_000,
				surplus: 0,
			},
			{
				category: "spp_malaysia",
				label: "SPP D3 Malaysia",
				subLabel: "Program diploma 3 Malaysia & praktikum",
				target: 90_000_000,
				realisasi: 0,
				percentage: 0,
				sisa: 90_000_000,
				surplus: 0,
			},
		];
	}, [projectionsData]);

	const totalProjection = useMemo(() => {
		if (projectionsData?.total) {
			return projectionsData.total;
		}
		const tTarget = streams.reduce((acc, s) => acc + s.target, 0);
		const tReal = streams.reduce((acc, s) => acc + s.realisasi, 0);
		const pct = tTarget > 0 ? Number(((tReal / tTarget) * 100).toFixed(1)) : 0;
		return {
			target: tTarget,
			targetSemester: Math.round(tTarget / 2),
			targetBulanan: Math.round(tTarget / 12),
			realisasi: tReal,
			percentage: pct,
			sisa: Math.max(0, tTarget - tReal),
			surplus: Math.max(0, tReal - tTarget),
		};
	}, [projectionsData, streams]);

	const cohortBreakdown = useMemo(() => {
		return projectionsData?.cohortBreakdown || [];
	}, [projectionsData]);

	const availableCohorts = useMemo(() => {
		const raw = projectionsData?.availableCohorts || [18, 17, 16, 15, 14];
		// Filter ketat: Angkatan hanya format nomor urut (1..99), bukan format tahun 4 digit
		const set = new Set<number>(raw.filter((c) => c > 0 && c < 100));
		[18, 17, 16, 15, 14].forEach((c) => set.add(c));
		return Array.from(set).sort((a, b) => b - a);
	}, [projectionsData]);

	const [mengunduh, setMengunduh] = useState(false);
	const unduhPdf = async () => {
		if (!projectionsData) return;
		setMengunduh(true);
		try {
			const { unduhProyeksiPdf } = await import("./proyeksiPdf");
			const angkatan =
				selectedCohort === "all"
					? "Semua Angkatan"
					: `Angkatan ${selectedCohort}`;
			const filter = [
				angkatan,
				`T.A. ${selectedYear}/${selectedYear + 1}`,
				activeDateRange.label,
			];
			await unduhProyeksiPdf({
				data: projectionsData,
				filter,
				namaFile: `${["Proyeksi", ...filter].join(" ").replace(/\W+/g, "_")}.pdf`,
			});
		} catch (err) {
			console.error("Gagal membuat PDF proyeksi:", err);
			toast.error("Gagal membuat PDF. Silakan coba lagi.");
		} finally {
			setMengunduh(false);
		}
	};

	return (
		<div className="mx-auto min-h-screen max-w-[1400px] space-y-8 p-0 sm:p-4 lg:p-8">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
					Proyeksi Target & Realisasi Pendapatan
				</h1>
				<Button
					variant="outline"
					onClick={unduhPdf}
					// Angka filter sebelumnya masih tampil selama memuat: jangan dicetak
					disabled={!projectionsData || isPlaceholderData || mengunduh}
					className="h-11 border-slate-200 text-sm font-semibold text-[#0517B0] hover:bg-blue-50 sm:h-9 sm:text-xs"
				>
					<Download aria-hidden className="h-4 w-4" />
					{mengunduh ? "Menyiapkan..." : "Unduh PDF"}
				</Button>
			</div>

			{/* Filter: Angkatan, Tahun Ajaran, rentang waktu */}
			<div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:items-end">
					<div className="space-y-1">
						<span className="text-xs font-medium text-slate-500">Angkatan</span>
						<Select
							value={selectedCohort}
							onValueChange={(val) => setSelectedCohort(val || "all")}
						>
							<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm font-medium text-slate-800 sm:h-9 sm:text-xs lg:w-[190px]">
								<SelectValue placeholder="Semua Angkatan">
									{selectedCohort === "all"
										? "Semua Angkatan"
										: `Angkatan ${selectedCohort}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">Semua Angkatan</SelectItem>
								{availableCohorts.map((cohort) => (
									<SelectItem key={cohort} value={cohort.toString()}>
										Angkatan {cohort}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-1">
						<span className="text-xs font-medium text-slate-500">T.A.</span>
						<Select
							value={selectedYear.toString()}
							onValueChange={(val) => {
								if (val) setSelectedYear(Number(val));
							}}
						>
							<SelectTrigger className="h-11 w-full border-slate-200 bg-white text-sm font-medium text-slate-800 sm:h-9 sm:text-xs lg:w-[170px]">
								<SelectValue placeholder="Pilih T.A.">
									{`${selectedYear}/${selectedYear + 1}`}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="2026">2026/2027 (Aktif)</SelectItem>
								<SelectItem value="2025">2025/2026</SelectItem>
								<SelectItem value="2024">2024/2025</SelectItem>
								<SelectItem value="2027">2027/2028</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>

				<div className="space-y-2">
					<div
						ref={tabsRef}
						className="relative grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 sm:flex sm:flex-wrap"
					>
						{pill && (
							<span
								aria-hidden="true"
								className="pointer-events-none absolute left-0 top-0 rounded-md bg-[#0517B0] shadow-sm transition-[transform,width,height] duration-200 ease-out motion-reduce:transition-none"
								style={{
									width: pill.w,
									height: pill.h,
									transform: `translate(${pill.x}px, ${pill.y}px)`,
								}}
							/>
						)}
						{datePresetButtons.map((btn) => (
							<button
								key={btn.key}
								type="button"
								onClick={() => setDatePreset(btn.key)}
								aria-pressed={datePreset === btn.key}
								className={`relative z-10 min-h-11 rounded-md px-3 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:min-h-8 sm:text-xs ${
									datePreset === btn.key
										? "font-semibold text-white"
										: "text-slate-600 hover:text-slate-900"
								}`}
							>
								{btn.label}
							</button>
						))}
					</div>

					{datePreset === "custom" && (
						<div className="flex flex-wrap items-center gap-2 text-xs">
							<input
								type="date"
								value={customStartDate}
								onChange={(e) => setCustomStartDate(e.target.value)}
								className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 sm:h-9 sm:text-xs"
							/>
							<span className="text-slate-400">s/d</span>
							<input
								type="date"
								value={customEndDate}
								onChange={(e) => setCustomEndDate(e.target.value)}
								className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 sm:h-9 sm:text-xs"
							/>
						</div>
					)}
				</div>
			</div>

			<div
				className={`space-y-8 transition-opacity duration-200 ${isPlaceholderData ? "opacity-60" : "opacity-100"}`}
				aria-busy={isPlaceholderData}
			>
				<FinanceStreamCards
					streams={streams}
					total={totalProjection}
					selectedCohort={selectedCohort}
					canEdit={canEditTarget}
					onOpenEditModal={() => setIsEditTargetModalOpen(true)}
					isLoading={isLoading}
				/>

				<FinanceComparisonChart
					streams={streams}
					total={totalProjection}
					cohortBreakdown={cohortBreakdown}
					selectedCohort={selectedCohort}
				/>
			</div>

			{/* Rincian per sumber: sama dengan kartu, dibuka bila perlu */}
			<details className="group rounded-xl border border-slate-200/90 bg-white hover:border-slate-300">
				<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0517B0] sm:px-6 [&::-webkit-details-marker]:hidden">
					<span className="whitespace-nowrap">Rincian per sumber</span>
					<span className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#0517B0]">
						<span className="group-open:hidden">Lihat rincian</span>
						<span className="hidden group-open:inline">Sembunyikan</span>
						<ChevronDown
							aria-hidden
							className="h-4 w-4 transition-transform group-open:rotate-180"
						/>
					</span>
				</summary>
				<div className="border-t border-slate-100 px-4 pb-2 sm:px-6">
					<FinanceProjectionTable streams={streams} total={totalProjection} />
				</div>
			</details>

			<EditProjectionTargetModal
				isOpen={isEditTargetModalOpen}
				onClose={() => setIsEditTargetModalOpen(false)}
				streams={streams}
				selectedCohort={selectedCohort}
				availableCohorts={availableCohorts}
				year={selectedYear}
			/>
		</div>
	);
}
