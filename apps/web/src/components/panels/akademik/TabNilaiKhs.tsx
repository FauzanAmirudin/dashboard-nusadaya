"use client";

import { ChevronDown, Info, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useRealtime } from "@/hooks/useRealtime";
import { getToken } from "@/lib/eden";

const isGraded = (it: any) =>
	Boolean(it.grade && it.grade !== "-" && it.status !== "BELUM_DINILAI");
const score = (v: number | null | undefined) =>
	v !== null && v !== undefined ? v : "-";

// Satu indikator status yang tenang per mata kuliah
function courseStatus(it: any) {
	if (!isGraded(it)) return { label: "Belum dinilai", cls: "text-slate-500" };
	return it.isPassed
		? { label: "Lulus", cls: "text-emerald-700" }
		: { label: "Tidak lulus", cls: "text-rose-700" };
}

function examLabel(status?: string, evaluated?: number) {
	if (!status || status === "BELUM_ADA_NILAI" || evaluated === 0)
		return "belum ada nilai";
	return status === "LULUS" ? "lulus" : "remedial";
}

interface TabNilaiKhsProps {
	studentId: number;
	canEdit: boolean;
	studentData?: any;
	acadState?: any;
	onRefresh: () => void;
}

export function TabNilaiKhs({
	studentId,
	canEdit,
	studentData,
	acadState,
	onRefresh,
}: TabNilaiKhsProps) {
	const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

	const [isLoading, setIsLoading] = useState(true);

	// Hanya semester yang KRS-nya sudah diambil & nilainya lengkap (dari API,
	// maks. batas lama studi); null = sedang dimuat. Awal = semester terakhir.
	const [semesterOptions, setSemesterOptions] = useState<number[] | null>(null);
	const [selectedSemester, setSelectedSemester] = useState<number | null>(null);
	const [summaryData, setSummaryData] = useState<any>(null);
	const [openRow, setOpenRow] = useState<number | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetch(`${API_URL}/students/${studentId}/academic/semesters`, {
			headers: { Authorization: `Bearer ${getToken()}` },
			cache: "no-store",
		})
			.then((res) => res.json())
			.then((json) => {
				if (cancelled) return;
				const list: number[] = json.success ? json.data : [];
				setSemesterOptions(list);
				setSelectedSemester(list.length ? list[list.length - 1] : null);
				if (!list.length) setIsLoading(false);
			})
			.catch(() => {
				if (cancelled) return;
				setSemesterOptions([]);
				setIsLoading(false);
				toast.error("Gagal mengambil daftar semester");
			});
		return () => {
			cancelled = true;
		};
	}, [API_URL, studentId]);

	const fetchKhsData = useCallback(
		async (isSilent = false) => {
			if (selectedSemester === null) return;
			if (!isSilent) setIsLoading(true);
			try {
				const res = await fetch(
					`${API_URL}/students/${studentId}/academic/khs?semester=${selectedSemester}&_t=${Date.now()}`,
					{
						headers: {
							Authorization: `Bearer ${getToken()}`,
							"Cache-Control": "no-cache",
							Pragma: "no-cache",
						},
						cache: "no-store",
					},
				);
				const json = await res.json();
				if (json.success && json.data) {
					setSummaryData(json.data);
				}
			} catch (err) {
				console.error("Gagal memuat KHS:", err);
				if (!isSilent) toast.error("Gagal mengambil data KHS mahasiswa");
			} finally {
				if (!isSilent) setIsLoading(false);
			}
		},
		[API_URL, studentId, selectedSemester],
	);

	const handleManualRecalculate = async () => {
		if (selectedSemester === null) return;
		setIsLoading(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/academic/calculate-grades`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${getToken()}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ semester: selectedSemester }),
				},
			);
			const json = await res.json();
			if (json.success && json.data) {
				setSummaryData(json.data);
				toast.success("Kalkulasi nilai real-time berhasil diperbarui");
				onRefresh();
			} else {
				await fetchKhsData();
			}
		} catch {
			await fetchKhsData();
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		fetchKhsData();

		const handleSync = (e: any) => {
			const targetId = e?.detail?.studentId;
			const targetIds = e?.detail?.studentIds;
			if (
				(!targetId && !targetIds) ||
				targetId === studentId ||
				(Array.isArray(targetIds) && targetIds.includes(studentId))
			) {
				fetchKhsData(true);
			}
		};
		window.addEventListener("academic-data-updated", handleSync);
		window.addEventListener("student-updated", handleSync);
		window.addEventListener("course-updated", handleSync);
		window.addEventListener("course-attendance-updated", handleSync);

		let bc: BroadcastChannel | null = null;
		try {
			bc = new BroadcastChannel("dashboard-realtime-sync");
			bc.onmessage = (msg) => {
				const type = msg.data?.type;
				const targetStudentId = msg.data?.studentId;
				const targetStudentIds = msg.data?.studentIds;
				if (
					type === "academic-data-updated" ||
					type === "student-updated" ||
					type === "course-updated" ||
					type === "course-attendance-updated"
				) {
					if (
						(!targetStudentId && !targetStudentIds) ||
						targetStudentId === studentId ||
						(Array.isArray(targetStudentIds) &&
							targetStudentIds.includes(studentId))
					) {
						fetchKhsData(true);
					}
				}
			};
		} catch {}

		const handleFocus = () => {
			if (document.visibilityState === "visible") {
				fetchKhsData(true);
			}
		};
		document.addEventListener("visibilitychange", handleFocus);
		window.addEventListener("focus", handleFocus);

		return () => {
			window.removeEventListener("academic-data-updated", handleSync);
			window.removeEventListener("student-updated", handleSync);
			window.removeEventListener("course-updated", handleSync);
			window.removeEventListener("course-attendance-updated", handleSync);
			document.removeEventListener("visibilitychange", handleFocus);
			window.removeEventListener("focus", handleFocus);
			if (bc) bc.close();
		};
	}, [fetchKhsData, studentId]);

	// Pengganti polling 8 detik: muat ulang saat nilai, presensi, atau KRS berubah
	useRealtime(() => fetchKhsData(true), {
		studentId,
		topics: ["academic", "course-grades", "courses", "attendance", "student"],
	});

	if (semesterOptions !== null && semesterOptions.length === 0) {
		return (
			<div className="rounded-xl border border-slate-200 bg-white px-4 py-12 text-center">
				<p className="text-sm font-semibold text-slate-700">
					Belum ada semester dengan KRS dan nilai lengkap.
				</p>
				<p className="mt-1 text-sm text-slate-500">
					Semester tampil di sini setelah KRS disetujui dan semua nilainya
					masuk.
				</p>
			</div>
		);
	}

	// Loader penuh hanya saat pertama kali; ganti semester cukup memudarkan isi lama
	if (selectedSemester === null || (isLoading && !summaryData)) {
		return (
			<div className="flex flex-col items-center justify-center p-12 space-y-3 bg-white rounded-xl border border-slate-200">
				<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
				<p className="text-xs text-slate-500 font-medium">
					Memuat rincian nilai perkuliahan & KHS mahasiswa...
				</p>
			</div>
		);
	}

	const grades = summaryData?.grades || [];
	const gpaDisplay = summaryData?.gpaDisplay || "0.00";
	const ipsDisplay = summaryData?.ipsDisplay || gpaDisplay;
	const totalSksTaken = summaryData?.totalSksTaken || 0;
	const totalSksPassed = summaryData?.totalSksPassed || 0;
	const isKhsPublished = summaryData?.khsPublished ?? false;
	const isSyncedMagang = summaryData?.syncedToMagang ?? false;

	const printLinks = [
		{
			label: "KHS",
			href: `/dashboard/students/${studentId}/khs?semester=${selectedSemester}`,
		},
		{
			label: "KRS",
			href: `/dashboard/students/${studentId}/krs?semester=${selectedSemester}`,
		},
		{
			label: "Transkrip nilai",
			href: `/dashboard/students/${studentId}/transkrip?from=akademik`,
		},
	];

	// Rincian komponen nilai (dibuka per mata kuliah)
	const rowDetail = (item: any) => (
		<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
			<div>
				<dt className="text-slate-500">Teori</dt>
				<dd className="font-medium tabular-nums text-slate-900">
					{score(item.theoryScore)}
				</dd>
			</div>
			<div>
				<dt className="text-slate-500">Praktik</dt>
				<dd className="font-medium tabular-nums text-slate-900">
					{score(item.practicalScore)}
				</dd>
			</div>
			<div>
				<dt className="text-slate-500">Hadir</dt>
				<dd className="font-medium tabular-nums text-slate-900">
					{item.attendancePresent}/{item.totalMeetings || 16}
				</dd>
			</div>
			<div>
				<dt className="text-slate-500">Dosen</dt>
				<dd className="font-medium text-slate-900">
					{item.dosenName || "Dosen Pengampu"}
				</dd>
			</div>
			{item.enrollmentNotes && (
				<div className="col-span-full">
					<dt className="text-slate-500">Catatan</dt>
					<dd className="text-slate-700">{item.enrollmentNotes}</dd>
				</div>
			)}
		</dl>
	);

	const metaLine = (item: any) => (
		<span className="block text-xs text-slate-500">
			<span className="font-mono">{item.code}</span>
			<span className="capitalize"> · {item.type}</span>
			{item.isCustomEnrollment && " · peserta tambahan"}
		</span>
	);

	const toggleButton = (item: any, idx: number, extra = "") => {
		const key = item.courseId || idx;
		const open = openRow === key;
		return (
			<button
				type="button"
				aria-expanded={open}
				aria-controls={`rincian-${key}`}
				onClick={() => setOpenRow(open ? null : key)}
				className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-slate-500 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 ${extra}`}
			>
				Rincian
				<ChevronDown
					aria-hidden="true"
					className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
				/>
			</button>
		);
	};

	return (
		<TooltipProvider>
			<div className="rounded-xl border border-slate-200 bg-white">
				{/* Kepala: semester + satu menu cetak */}
				<div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
					<div className="flex items-center gap-2">
						<span className="text-sm font-medium text-slate-700">Semester</span>
						<Select
							value={selectedSemester.toString()}
							onValueChange={(val) => {
								setSelectedSemester(Number(val));
								setOpenRow(null);
							}}
						>
							<SelectTrigger className="h-11 w-36 border-slate-200 bg-white text-base sm:h-10 sm:text-sm">
								<SelectValue placeholder="Semester" />
							</SelectTrigger>
							<SelectContent>
								{(semesterOptions ?? []).map((n) => (
									<SelectItem key={n} value={String(n)}>
										Semester {n}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{isLoading && (
							<Loader2
								aria-label="Memuat"
								className="size-4 animate-spin text-slate-400"
							/>
						)}
					</div>

					<DropdownMenu>
						<DropdownMenuTrigger className="inline-flex h-11 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/40 sm:h-10">
							Cetak
							<ChevronDown className="size-4 text-slate-400" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-48">
							{printLinks.map((l) => (
								<DropdownMenuItem
									key={l.label}
									className="px-2.5 py-2 text-sm text-slate-700"
									onClick={() =>
										window.open(l.href, "_blank", "noopener,noreferrer")
									}
								>
									{l.label}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				</div>

				<div
					aria-busy={isLoading}
					className={`transition-opacity duration-200 motion-reduce:transition-none ${isLoading ? "pointer-events-none opacity-50" : "opacity-100"}`}
				>
					{/* Ringkasan dalam satu baris */}
					<dl className="flex flex-wrap gap-x-8 gap-y-3 border-t border-slate-100 px-4 py-4 sm:px-6">
						<div>
							<dt className="text-xs text-slate-500">IPK</dt>
							<dd className="text-lg font-semibold tabular-nums text-slate-900">
								{gpaDisplay}
							</dd>
						</div>
						<div>
							<dt className="text-xs text-slate-500">SKS lulus</dt>
							<dd className="text-lg font-semibold tabular-nums text-slate-900">
								{totalSksPassed}
								<span className="text-sm font-normal text-slate-500">
									{" "}
									/ {totalSksTaken}
								</span>
							</dd>
						</div>
						{(["uts", "uas"] as const).map((k) => (
							<div key={k}>
								<dt className="flex items-center gap-1 text-xs text-slate-500">
									{k.toUpperCase()}
									<Tooltip>
										<TooltipTrigger
											aria-label="Standar nilai"
											className="rounded-sm text-slate-400 hover:text-slate-600"
										>
											<Info className="size-3.5" />
										</TooltipTrigger>
										<TooltipContent className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">
											Lulus bila nilai {k.toUpperCase()} semua mata kuliah
											minimal 60.
										</TooltipContent>
									</Tooltip>
								</dt>
								<dd className="text-lg font-semibold text-slate-900">
									{examLabel(
										summaryData?.[`${k}Status`],
										summaryData?.[
											k === "uts" ? "evaluatedUtsCount" : "evaluatedUasCount"
										],
									)}
								</dd>
							</div>
						))}
					</dl>

					{grades.length === 0 ? (
						<div className="border-t border-slate-100 px-4 py-12 text-center">
							<p className="text-sm font-semibold text-slate-700">
								Belum ada mata kuliah untuk semester ini.
							</p>
							<p className="mt-1 text-sm text-slate-500">
								Pastikan kurikulum dan jadwal Angkatan {summaryData?.cohort}{" "}
								sudah dibuka.
							</p>
						</div>
					) : (
						<>
							{/* Desktop & tablet: tabel ringkas */}
							<div className="hidden overflow-x-auto border-t border-slate-100 md:block">
								<Table>
									<TableHeader className="bg-slate-50">
										<TableRow className="hover:bg-transparent">
											<TableHead className="py-3 pl-6 text-xs font-semibold text-slate-600">
												Mata Kuliah
											</TableHead>
											<TableHead className="w-14 text-center text-xs font-semibold text-slate-600">
												SKS
											</TableHead>
											<TableHead className="w-20 text-center text-xs font-semibold text-slate-600">
												Presensi
											</TableHead>
											<TableHead className="w-14 text-center text-xs font-semibold text-slate-600">
												UTS
											</TableHead>
											<TableHead className="w-14 text-center text-xs font-semibold text-slate-600">
												UAS
											</TableHead>
											<TableHead className="w-28 text-center text-xs font-semibold text-slate-600">
												<Tooltip>
													<TooltipTrigger className="inline-flex items-center gap-1 rounded-sm">
														Nilai akhir
														<Info className="size-3.5 text-slate-400" />
													</TooltipTrigger>
													<TooltipContent className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">
														Bobot: presensi 10–15%, teori 20–25%, praktik 40%,
														UTS 15–30%, UAS 15–30%.
													</TooltipContent>
												</Tooltip>
											</TableHead>
											<TableHead className="w-28 text-xs font-semibold text-slate-600">
												Status
											</TableHead>
											<TableHead className="w-28 pr-6">
												<span className="sr-only">Rincian</span>
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{grades.map((item: any, idx: number) => {
											const key = item.courseId || idx;
											const st = courseStatus(item);
											return [
												<TableRow
													key={key}
													className="border-slate-100 hover:bg-slate-50/60"
												>
													<TableCell className="py-3 pl-6 whitespace-normal">
														<span className="block text-sm font-medium text-slate-900">
															{item.name}
														</span>
														{metaLine(item)}
													</TableCell>
													<TableCell className="text-center text-sm tabular-nums text-slate-700">
														{item.sks}
													</TableCell>
													<TableCell
														className={`text-center text-sm tabular-nums ${item.attendanceRate >= 80 ? "text-slate-700" : "text-rose-700"}`}
													>
														{item.attendanceRate}%
													</TableCell>
													<TableCell className="text-center text-sm tabular-nums text-slate-700">
														{score(item.utsScore)}
													</TableCell>
													<TableCell className="text-center text-sm tabular-nums text-slate-700">
														{score(item.uasScore)}
													</TableCell>
													<TableCell className="text-center text-sm tabular-nums text-slate-900">
														{isGraded(item) ? (
															<span className="font-semibold">
																{item.finalScore} · {item.grade}
															</span>
														) : (
															<span className="text-slate-400">-</span>
														)}
													</TableCell>
													<TableCell className={`text-sm ${st.cls}`}>
														{st.label}
													</TableCell>
													<TableCell className="pr-4 text-right">
														{toggleButton(item, idx)}
													</TableCell>
												</TableRow>,
												openRow === key && (
													<TableRow
														key={`${key}-rincian`}
														id={`rincian-${key}`}
														className="border-slate-100 bg-slate-50/60 hover:bg-slate-50/60"
													>
														<TableCell colSpan={8} className="px-6 py-3">
															{rowDetail(item)}
														</TableCell>
													</TableRow>
												),
											];
										})}
									</TableBody>
								</Table>
							</div>

							{/* Ponsel: daftar per mata kuliah, tanpa geser ke samping */}
							<ul className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
								{grades.map((item: any, idx: number) => {
									const key = item.courseId || idx;
									const st = courseStatus(item);
									return (
										<li key={key} className="space-y-1.5 p-4">
											<span className="block text-base font-medium text-slate-900">
												{item.name}
											</span>
											{metaLine(item)}
											<div className="flex flex-wrap items-center justify-between gap-x-3">
												<span className="text-sm text-slate-700">
													{item.sks} SKS · Nilai{" "}
													<span className="font-semibold tabular-nums text-slate-900">
														{isGraded(item)
															? `${item.finalScore} · ${item.grade}`
															: "-"}
													</span>{" "}
													· <span className={st.cls}>{st.label}</span>
												</span>
												{toggleButton(item, idx, "-mr-2")}
											</div>
											{openRow === key && (
												<div id={`rincian-${key}`} className="pt-1">
													<p className="mb-2 text-sm text-slate-600">
														Presensi {item.attendanceRate}% · UTS{" "}
														{score(item.utsScore)} · UAS {score(item.uasScore)}
													</p>
													{rowDetail(item)}
												</div>
											)}
										</li>
									);
								})}
							</ul>

							{/* Total */}
							<p className="flex flex-wrap justify-end gap-x-6 gap-y-1 border-t border-slate-100 px-4 py-4 text-sm text-slate-600 sm:px-6">
								<span>
									Total{" "}
									<span className="font-semibold tabular-nums text-slate-900">
										{totalSksTaken} SKS
									</span>
								</span>
								<span>
									Lulus{" "}
									<span className="font-semibold tabular-nums text-slate-900">
										{totalSksPassed} SKS
									</span>
								</span>
								<span>
									IPS{" "}
									<span className="font-semibold tabular-nums text-slate-900">
										{ipsDisplay}
									</span>
								</span>
							</p>
						</>
					)}
				</div>
			</div>
		</TooltipProvider>
	);
}
