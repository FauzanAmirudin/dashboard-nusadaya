"use client";

import { Calculator, Download, MoreHorizontal, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { API_URL, getToken } from "@/lib/eden";

/**
 * Alat admin Dashboard Akademik (dipulihkan 1 Des 2026; tombol pemicunya hilang
 * sejak refactor e6d3736): hitung nilai massal, sinkron KHS ke Magang, dan ekspor
 * CSV Feeder PDDIKTI. Hanya untuk Akademik/Superadmin (server juga memeriksa).
 */
export function AkademikAdminTools({
	cohorts,
	rombels,
	onUpdate,
}: {
	cohorts: string[];
	rombels: string[];
	onUpdate?: () => void;
}) {
	const [open, setOpen] = useState<"calc" | "sync" | "pddikti" | null>(null);
	const [busy, setBusy] = useState(false);
	const [calcCohort, setCalcCohort] = useState("");
	const [calcRombel, setCalcRombel] = useState("all");
	const [syncCohort, setSyncCohort] = useState("");
	const [pddiktiType, setPddiktiType] = useState<"krs" | "khs" | "kelulusan">(
		"khs",
	);
	const [pddiktiCohort, setPddiktiCohort] = useState("all");

	const defaultCohort = cohorts[0] ?? "";
	const calcValue = calcCohort || defaultCohort;
	const syncValue = syncCohort || defaultCohort;

	const post = async (path: string, body: unknown, fallbackOk: string) => {
		setBusy(true);
		try {
			const res = await fetch(`${API_URL}${path}`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${getToken()}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
			});
			const json = await res.json().catch(() => ({}));
			if (json.success) {
				toast.success(json.message || fallbackOk);
				setOpen(null);
				onUpdate?.();
			} else {
				toast.error(json.message || "Proses gagal");
			}
		} catch {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setBusy(false);
		}
	};

	// Unduh lewat fetch + header Authorization (bukan token di URL)
	const downloadPddikti = async () => {
		setBusy(true);
		try {
			const cohortParam =
				pddiktiCohort === "all" ? "" : `&cohort=${pddiktiCohort}`;
			const res = await fetch(
				`${API_URL}/academic/pddikti/export?type=${pddiktiType}${cohortParam}`,
				{ headers: { Authorization: `Bearer ${getToken()}` } },
			);
			if (!res.ok) {
				const json = await res.json().catch(() => ({}));
				toast.error(json.message || "Gagal mengunduh data PDDIKTI");
				return;
			}
			const blob = await res.blob();
			const filename =
				res.headers
					.get("Content-Disposition")
					?.match(/filename="?([^"]+)"?/)?.[1] || `pddikti-${pddiktiType}.csv`;
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = filename;
			a.click();
			URL.revokeObjectURL(url);
			toast.success("File CSV Feeder PDDIKTI berhasil diunduh");
			setOpen(null);
		} catch {
			toast.error("Terjadi kesalahan jaringan");
		} finally {
			setBusy(false);
		}
	};

	const cohortSelect = (
		value: string,
		onChange: (v: string) => void,
		withAll?: boolean,
	) => (
		<Select value={value} onValueChange={(v) => onChange(v || "")}>
			<SelectTrigger className="h-11 w-full text-base sm:text-sm">
				<SelectValue placeholder="Pilih angkatan">
					{value === "all"
						? "Semua Angkatan"
						: value
							? `Angkatan ${value}`
							: "Pilih angkatan"}
				</SelectValue>
			</SelectTrigger>
			<SelectContent>
				{withAll && <SelectItem value="all">Semua Angkatan</SelectItem>}
				{cohorts.map((c) => (
					<SelectItem key={c} value={c}>
						Angkatan {c}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label="Menu lainnya"
					className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40"
				>
					<MoreHorizontal className="size-4" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-60">
					<DropdownMenuItem
						className="gap-2 px-2.5 py-2 text-sm text-slate-700"
						onClick={() => setOpen("calc")}
					>
						<Calculator className="text-slate-400" />
						Hitung nilai massal
					</DropdownMenuItem>
					<DropdownMenuItem
						className="gap-2 px-2.5 py-2 text-sm text-slate-700"
						onClick={() => setOpen("sync")}
					>
						<RefreshCw className="text-slate-400" />
						Sinkron KHS ke Magang
					</DropdownMenuItem>
					<DropdownMenuItem
						className="gap-2 px-2.5 py-2 text-sm text-slate-700"
						onClick={() => setOpen("pddikti")}
					>
						<Download className="text-slate-400" />
						Ekspor data PDDIKTI
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>

			{/* Hitung nilai massal */}
			<Dialog open={open === "calc"} onOpenChange={(o) => !o && setOpen(null)}>
				<DialogContent className="max-w-md">
					<DialogHeader>
						<DialogTitle>Hitung nilai massal</DialogTitle>
						<DialogDescription>
							Menghitung ulang nilai akhir, huruf mutu, SKS lulus, serta IPS dan
							IPK seluruh mahasiswa pada angkatan/rombel yang dipilih, memakai
							bobot yang diatur per mata kuliah. Nilai terkunci tidak diubah.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-2">
						<div className="space-y-1.5">
							<Label>Angkatan</Label>
							{cohortSelect(calcValue, setCalcCohort)}
						</div>
						<div className="space-y-1.5">
							<Label>Rombel / kelas</Label>
							<Select
								value={calcRombel}
								onValueChange={(v) => setCalcRombel(v || "all")}
							>
								<SelectTrigger className="h-11 w-full text-base sm:text-sm">
									<SelectValue placeholder="Pilih rombel">
										{calcRombel === "all" ? "Semua rombel" : calcRombel}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">Semua rombel</SelectItem>
									{rombels.map((r) => (
										<SelectItem key={r} value={r}>
											{r}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
					<DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
						<Button
							variant="outline"
							className="h-11"
							disabled={busy}
							onClick={() => setOpen(null)}
						>
							Batal
						</Button>
						<Button
							className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
							disabled={busy || !calcValue}
							onClick={() =>
								post(
									"/academic/calculate-all-grades",
									{
										cohort: Number(calcValue),
										rombel: calcRombel === "all" ? undefined : calcRombel,
									},
									"Kalkulasi nilai massal selesai",
								)
							}
						>
							{busy ? "Menghitung..." : "Mulai hitung"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Sinkron KHS ke Magang */}
			<Dialog open={open === "sync"} onOpenChange={(o) => !o && setOpen(null)}>
				<DialogContent className="max-w-md">
					<DialogHeader>
						<DialogTitle>Sinkron KHS ke Magang</DialogTitle>
						<DialogDescription>
							Menghubungkan KHS, KRS, dan transkrip mahasiswa yang sudah
							tervalidasi ke checklist Pra-Paspor modul Magang, sehingga
							mahasiswa tidak perlu mengunggah ulang dokumen.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-1.5 py-2">
						<Label>Angkatan</Label>
						{cohortSelect(syncValue, setSyncCohort)}
					</div>
					<DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
						<Button
							variant="outline"
							className="h-11"
							disabled={busy}
							onClick={() => setOpen(null)}
						>
							Batal
						</Button>
						<Button
							className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
							disabled={busy || !syncValue}
							onClick={() =>
								post(
									"/academic/sync-all-to-magang",
									{ cohort: Number(syncValue) },
									"Sinkronisasi KHS ke modul Magang berhasil",
								)
							}
						>
							{busy ? "Menyinkronkan..." : "Sinkronkan semua mahasiswa"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Ekspor PDDIKTI */}
			<Dialog
				open={open === "pddikti"}
				onOpenChange={(o) => !o && setOpen(null)}
			>
				<DialogContent className="max-w-md">
					<DialogHeader>
						<DialogTitle>Ekspor data PDDIKTI</DialogTitle>
						<DialogDescription>
							Unduh berkas CSV format Neo Feeder PDDIKTI untuk pelaporan
							aktivitas perkuliahan mahasiswa.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-2">
						<div className="space-y-1.5">
							<Label>Jenis data</Label>
							<Select
								value={pddiktiType}
								onValueChange={(v) =>
									setPddiktiType((v as "krs" | "khs" | "kelulusan") || "khs")
								}
							>
								<SelectTrigger className="h-11 w-full text-base sm:text-sm">
									<SelectValue placeholder="Pilih jenis data">
										{pddiktiType === "krs"
											? "KRS & aktivitas perkuliahan"
											: pddiktiType === "kelulusan"
												? "Rekap kelulusan & IPK akhir"
												: "KHS & nilai akhir perkuliahan"}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="khs">
										KHS & nilai akhir perkuliahan
									</SelectItem>
									<SelectItem value="krs">
										KRS & aktivitas perkuliahan
									</SelectItem>
									<SelectItem value="kelulusan">
										Rekap kelulusan & IPK akhir
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
						<div className="space-y-1.5">
							<Label>Angkatan</Label>
							{cohortSelect(pddiktiCohort, setPddiktiCohort, true)}
						</div>
					</div>
					<DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
						<Button
							variant="outline"
							className="h-11"
							disabled={busy}
							onClick={() => setOpen(null)}
						>
							Batal
						</Button>
						<Button
							className="h-11 bg-[#0517B0] text-white hover:bg-[#0517B0]/90"
							disabled={busy}
							onClick={downloadPddikti}
						>
							{busy ? "Menyiapkan..." : "Unduh CSV"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
