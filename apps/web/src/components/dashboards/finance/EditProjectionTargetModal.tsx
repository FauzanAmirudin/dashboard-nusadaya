"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type StreamItem,
	useUpdateProjectionTargets,
} from "@/hooks/useFinanceProjections";
import { API_URL, getToken } from "@/lib/eden";
import { formatRupiah } from "./FinanceStreamCards";

interface EditProjectionTargetModalProps {
	isOpen: boolean;
	onClose: () => void;
	streams: StreamItem[];
	selectedCohort: string;
	availableCohorts: number[];
	year: number;
	academicYear?: string;
}

const ACADEMIC_YEARS = [
	{ year: 2026, label: "2026/2027 (T.A. Aktif)" },
	{ year: 2025, label: "2025/2026" },
	{ year: 2024, label: "2024/2025" },
	{ year: 2027, label: "2027/2028 (Mendatang)" },
];

export function EditProjectionTargetModal({
	isOpen,
	onClose,
	streams,
	selectedCohort,
	availableCohorts,
	year,
}: EditProjectionTargetModalProps) {
	const [activeCohort, setActiveCohort] = useState<string>(
		selectedCohort === "all" ? "16" : selectedCohort,
	);
	const [selectedYear, setSelectedYear] = useState<number>(year || 2026);
	const [targetPmb, setTargetPmb] = useState<number>(0);
	const [targetTaiwan, setTargetTaiwan] = useState<number>(0);
	const [targetMalaysia, setTargetMalaysia] = useState<number>(0);
	const [targetIndonesia, setTargetIndonesia] = useState<number>(0);
	const [targetTimurTengah, setTargetTimurTengah] = useState<number>(0);
	const [isLoadingTargets, setIsLoadingTargets] = useState<boolean>(false);

	const sanitizedCohorts = useMemo(() => {
		const raw = availableCohorts || [18, 17, 16, 15, 14];
		const set = new Set<number>(raw.filter((c) => c > 0 && c < 100));
		[18, 17, 16, 15, 14].forEach((c) => set.add(c));
		return Array.from(set).sort((a, b) => b - a);
	}, [availableCohorts]);

	const updateMutation = useUpdateProjectionTargets();

	// Fetch target secara dinamis ketika modal buka, angkatan berubah, atau tahun ajaran berubah
	useEffect(() => {
		if (!isOpen) return;

		let isMounted = true;
		const fetchTargets = async () => {
			try {
				setIsLoadingTargets(true);
				const token = getToken();
				const res = await fetch(
					`${API_URL}/finance/projections?cohort=${activeCohort}&year=${selectedYear}&month=0`,
					{
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
					},
				);
				if (res.ok) {
					const json = await res.json();
					if (json.success && json.data?.streams && isMounted) {
						const pmb =
							json.data.streams.find((s: any) => s.category === "pmb")
								?.target || 0;
						const tw =
							json.data.streams.find((s: any) => s.category === "spp_taiwan")
								?.target || 0;
						const my =
							json.data.streams.find((s: any) => s.category === "spp_malaysia")
								?.target || 0;
						const idn =
							json.data.streams.find((s: any) => s.category === "spp_indonesia")
								?.target || 0;
						const me =
							json.data.streams.find(
								(s: any) => s.category === "spp_timur_tengah",
							)?.target || 0;

						setTargetPmb(pmb);
						setTargetTaiwan(tw);
						setTargetMalaysia(my);
						setTargetIndonesia(idn);
						setTargetTimurTengah(me);
						return;
					}
				}
			} catch {
				// Fallback to prop
			} finally {
				if (isMounted) setIsLoadingTargets(false);
			}

			if (isMounted) {
				const pmb = streams.find((s) => s.category === "pmb")?.target || 0;
				const tw =
					streams.find((s) => s.category === "spp_taiwan")?.target || 0;
				const my =
					streams.find((s) => s.category === "spp_malaysia")?.target || 0;
				const idn =
					streams.find((s) => s.category === "spp_indonesia")?.target || 0;
				const me =
					streams.find((s) => s.category === "spp_timur_tengah")?.target || 0;

				setTargetPmb(pmb);
				setTargetTaiwan(tw);
				setTargetMalaysia(my);
				setTargetIndonesia(idn);
				setTargetTimurTengah(me);
			}
		};

		fetchTargets();

		return () => {
			isMounted = false;
		};
	}, [isOpen, activeCohort, selectedYear]);

	const totalTarget =
		targetPmb +
		targetTaiwan +
		targetMalaysia +
		targetIndonesia +
		targetTimurTengah;

	const handleSave = async () => {
		const cohortNum = activeCohort === "all" ? 0 : Number(activeCohort) || 0;
		await updateMutation.mutateAsync({
			cohort: cohortNum,
			year: selectedYear,
			academicYear: `${selectedYear}/${selectedYear + 1}`,
			targets: [
				{ category: "pmb", targetNominal: targetPmb },
				{ category: "spp_taiwan", targetNominal: targetTaiwan },
				{ category: "spp_malaysia", targetNominal: targetMalaysia },
				{ category: "spp_indonesia", targetNominal: targetIndonesia },
				{ category: "spp_timur_tengah", targetNominal: targetTimurTengah },
			],
		});
		onClose();
	};

	// Lima pos pendapatan: satu daftar, satu komponen baris (nilai preset sama seperti sebelumnya)
	const rows = [
		{
			key: "pmb",
			label: "1. Pendaftaran Mahasiswa Baru (PMB)",
			value: targetPmb,
			set: setTargetPmb,
			presets: [25_000_000, 50_000_000, 75_000_000, 100_000_000, 125_000_000],
		},
		{
			key: "spp_taiwan",
			label: "2. SPP Persiapan Taiwan",
			value: targetTaiwan,
			set: setTargetTaiwan,
			presets: [50_000_000, 100_000_000, 150_000_000, 200_000_000, 250_000_000],
		},
		{
			key: "spp_malaysia",
			label: "3. SPP D3 Malaysia",
			value: targetMalaysia,
			set: setTargetMalaysia,
			presets: [30_000_000, 60_000_000, 90_000_000, 120_000_000, 150_000_000],
		},
		{
			key: "spp_indonesia",
			label: "4. SPP D3 Indonesia",
			value: targetIndonesia,
			set: setTargetIndonesia,
			presets: [30_000_000, 60_000_000, 90_000_000, 120_000_000, 150_000_000],
		},
		{
			key: "spp_timur_tengah",
			label: "5. SPP Timur Tengah",
			value: targetTimurTengah,
			set: setTargetTimurTengah,
			presets: [20_000_000, 40_000_000, 60_000_000, 80_000_000, 100_000_000],
		},
	];

	const selectClass =
		"h-11 w-full border-slate-300 bg-white text-base font-medium sm:h-9 sm:text-xs";

	return (
		<Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="flex max-h-[90dvh] w-full max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 sm:max-w-[580px]">
				<DialogHeader className="shrink-0 border-b border-slate-100 p-4 sm:p-6">
					<DialogTitle className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
						Target Pendapatan
					</DialogTitle>
					<DialogDescription className="mt-1 text-sm text-slate-500 sm:text-xs">
						Isi target setahun. Dibagi otomatis ke semester dan bulan.
					</DialogDescription>
				</DialogHeader>

				<div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1">
							<label
								htmlFor="target-cohort"
								className="block text-sm font-medium text-slate-700 sm:text-xs"
							>
								Pilih Angkatan Target:
							</label>
							<Select
								value={activeCohort}
								onValueChange={(val) => {
									if (val) setActiveCohort(val);
								}}
							>
								<SelectTrigger id="target-cohort" className={selectClass}>
									<SelectValue placeholder="Pilih Angkatan">
										{activeCohort === "all"
											? "Semua Angkatan"
											: `Angkatan ${activeCohort}`}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua Angkatan</SelectItem>
									{sanitizedCohorts.map((c) => (
										<SelectItem key={c} value={c.toString()}>
											Angkatan {c}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1">
							<label
								htmlFor="target-year"
								className="block text-sm font-medium text-slate-700 sm:text-xs"
							>
								Tahun Ajaran (Target Utama):
							</label>
							<Select
								value={selectedYear.toString()}
								onValueChange={(val) => {
									if (val) setSelectedYear(Number(val));
								}}
							>
								<SelectTrigger id="target-year" className={selectClass}>
									<SelectValue placeholder="Pilih Tahun Ajaran">
										{`${selectedYear}/${selectedYear + 1}`}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{ACADEMIC_YEARS.map((ay) => (
										<SelectItem key={ay.year} value={ay.year.toString()}>
											{ay.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>

					{isLoadingTargets && (
						<div className="flex items-center gap-2 text-sm text-slate-500 sm:text-xs">
							<Loader2 className="h-3.5 w-3.5 animate-spin" />
							<span>Memuat target tersimpan...</span>
						</div>
					)}

					<div className="divide-y divide-slate-100">
						{rows.map((r) => (
							<div key={r.key} className="space-y-3 py-4 first:pt-0">
								<label
									htmlFor={`target-${r.key}`}
									className="block text-sm font-semibold text-slate-900"
								>
									{r.label}
								</label>
								<div className="relative">
									<span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400">
										Rp
									</span>
									<Input
										id={`target-${r.key}`}
										type="number"
										min={0}
										step={1000000}
										value={r.value || ""}
										onChange={(e) =>
											r.set(Math.max(0, Number(e.target.value) || 0))
										}
										placeholder="0"
										className="h-11 rounded-lg border-slate-300 bg-white pl-10 text-base font-semibold sm:h-9 sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [appearance:textfield]"
									/>
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<span className="text-xs text-slate-500">Preset:</span>
									{r.presets.map((preset) => (
										<button
											key={preset}
											type="button"
											onClick={() => r.set(preset)}
											aria-pressed={r.value === preset}
											className={`min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors sm:min-h-7 sm:px-2.5 sm:text-xs ${
												r.value === preset
													? "border-[#0517B0] bg-[#0517B0] text-white"
													: "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
											}`}
										>
											{preset / 1_000_000} Jt
										</button>
									))}
								</div>
								<p className="text-xs text-slate-500">
									Per semester{" "}
									<span className="font-mono font-medium text-slate-700">
										{formatRupiah(Math.round(r.value / 2))}
									</span>{" "}
									· per bulan{" "}
									<span className="font-mono font-medium text-slate-700">
										{formatRupiah(Math.round(r.value / 12))}
									</span>
								</p>
							</div>
						))}
					</div>

					<div className="rounded-xl border border-[#0517B0]/30 p-4">
						<div className="text-xs font-medium text-slate-500">
							Total Target 1 Tahun Ajaran
						</div>
						<div className="mt-1 break-words font-mono text-xl font-bold text-[#0517B0] sm:text-2xl">
							{formatRupiah(totalTarget)}
						</div>
						<div className="mt-1 text-xs text-slate-500">
							{activeCohort === "all"
								? "Semua Angkatan"
								: `Angkatan ${activeCohort}`}{" "}
							• T.A. {selectedYear}/{selectedYear + 1}
						</div>
						<p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
							Per semester{" "}
							<span className="font-mono font-medium text-slate-700">
								{formatRupiah(Math.round(totalTarget / 2))}
							</span>{" "}
							· per bulan{" "}
							<span className="font-mono font-medium text-slate-700">
								{formatRupiah(Math.round(totalTarget / 12))}
							</span>
						</p>
					</div>
				</div>

				<DialogFooter className="m-0 flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200/80 bg-white p-4 sm:flex-row sm:justify-end sm:gap-3 sm:px-6">
					<Button
						variant="outline"
						type="button"
						onClick={onClose}
						disabled={updateMutation.isPending}
						className="h-11 rounded-xl border-slate-300 px-5 text-sm font-semibold text-slate-700 sm:h-10"
					>
						Batal
					</Button>
					<Button
						type="button"
						onClick={handleSave}
						disabled={updateMutation.isPending}
						className="h-11 gap-2 rounded-xl bg-[#0517B0] px-6 text-sm font-bold text-white hover:bg-blue-800 sm:h-10"
					>
						{updateMutation.isPending ? (
							<>
								<Loader2 className="h-4 w-4 animate-spin" />
								Menyimpan...
							</>
						) : (
							"Simpan Target"
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
