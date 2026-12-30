"use client";

import { ArrowLeft, Loader2, Printer } from "lucide-react";
import Link from "next/link";
import {
	useParams,
	usePathname,
	useRouter,
	useSearchParams,
} from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	DokumenAkademik,
	semesterTeks,
	TabelNilai,
} from "@/components/common/DokumenAkademik";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { API_URL, getToken } from "@/lib/eden";

function StudentKhsPrintContent() {
	const params = useParams();
	const searchParams = useSearchParams();
	const router = useRouter();

	const studentId = Number(params.id);
	// Halaman ini juga dipakai portal mahasiswa (/mahasiswa/kuliah/[id]/...).
	const isPortal = usePathname().startsWith("/mahasiswa");
	const backHref = isPortal
		? "/mahasiswa/kuliah"
		: `/dashboard/students/${studentId}?tab=akademik&subtab=nilai-khs`;
	const initialSemester = Number(searchParams.get("semester")) || 1;

	const [selectedSemester, setSelectedSemester] =
		useState<number>(initialSemester);
	const [isLoading, setIsLoading] = useState(true);
	const [summaryData, setSummaryData] = useState<any>(null);
	const [years, setYears] = useState<
		{ semester: number; academicYear: string }[]
	>([]);

	useEffect(() => {
		if (!studentId) return;
		fetch(`${API_URL}/students/${studentId}/academic/years`, {
			headers: { Authorization: `Bearer ${getToken()}` },
		})
			.then((res) => res.json())
			.then((json) => setYears(json.success ? json.data : []))
			.catch(() => setYears([])); // tahun akademik tampil "-"
	}, [studentId]);

	const fetchKhsData = useCallback(async () => {
		setIsLoading(true);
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
			} else {
				toast.error(json.message || "Gagal memuat data KHS");
			}
		} catch {
			toast.error("Gagal terhubung ke server");
		} finally {
			setIsLoading(false);
		}
	}, [studentId, selectedSemester]);

	useEffect(() => {
		if (studentId) {
			fetchKhsData();
		}

		const handleSync = (e: any) => {
			const targetId = e?.detail?.studentId;
			const targetIds = e?.detail?.studentIds;
			if (
				(!targetId && !targetIds) ||
				targetId === studentId ||
				(Array.isArray(targetIds) && targetIds.includes(studentId))
			) {
				fetchKhsData();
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
						fetchKhsData();
					}
				}
			};
		} catch {}

		return () => {
			window.removeEventListener("academic-data-updated", handleSync);
			window.removeEventListener("student-updated", handleSync);
			window.removeEventListener("course-updated", handleSync);
			window.removeEventListener("course-attendance-updated", handleSync);
			if (bc) bc.close();
		};
	}, [studentId, selectedSemester, fetchKhsData]);

	// AKD-131: KHS hanya memuat mata kuliah semester yang dipilih
	const grades = (summaryData?.grades || []).filter(
		(g: any) => (g.semester ?? selectedSemester) === selectedSemester,
	);
	// AKD-130/132: IPS (semester ini) terpisah dari IPK (seluruh semester)
	const gpaDisplay = summaryData?.gpaDisplay || "0.00";
	const ipsDisplay = summaryData?.ipsDisplay || gpaDisplay;
	const totalSksTaken = grades.reduce(
		(sum: number, g: any) => sum + (g.sks || 0),
		0,
	);
	const totalSksPassed = grades
		.filter((g: any) => g.isPassed)
		.reduce((sum: number, g: any) => sum + (g.sks || 0), 0);
	// Registrasi terakhir dipakai bila satu semester pernah diulang
	const academicYear = years.findLast(
		(y) => y.semester === selectedSemester,
	)?.academicYear;
	// Mahasiswa hanya boleh mencetak KHS yang sudah diterbitkan Akademik
	const belumTerbit = !isLoading && !summaryData?.khsPublished;
	const terkunci = isPortal && belumTerbit;
	const lecturerNotes = grades.filter((g: any) => g.lecturerSemesterNote);

	return (
		<div className="min-h-screen bg-slate-100/70 p-4 sm:p-6 lg:p-8 print:p-0 print:bg-white text-slate-900">
			{/* Aturan Cetak Scoped A4 Portrait & Paginasi Bersih */}
			<style
				dangerouslySetInnerHTML={{
					__html: `
						@page {
							size: A4 portrait;
							margin: 10mm 12mm;
						}
						@media print {
							@page {
								size: A4 portrait;
								margin: 10mm 12mm;
							}
							html, body {
								width: 210mm !important;
								height: auto !important;
								min-height: 100% !important;
								background: #ffffff !important;
								color: #000000 !important;
								-webkit-print-color-adjust: exact !important;
								print-color-adjust: exact !important;
							}
							.printable-area {
								position: relative !important;
								left: auto !important;
								top: auto !important;
								width: 100% !important;
								max-width: 100% !important;
								margin: 0 !important;
								padding: 0 !important;
								box-shadow: none !important;
								border: none !important;
								display: block !important;
								visibility: visible !important;
							}
							.printable-area * {
								visibility: visible !important;
							}
							table {
								page-break-inside: auto;
							}
							tr {
								page-break-inside: avoid;
								page-break-after: auto;
							}
							thead {
								display: table-header-group;
							}
						}
					`,
				}}
			/>

			{/* Top Control Bar - Hidden in Print */}
			<div className="max-w-4xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-xs print:hidden">
				<div className="flex items-center gap-3">
					<Link href={backHref}>
						<Button
							variant="outline"
							size="sm"
							className="gap-1.5 text-xs text-slate-600 hover:text-slate-900 border-slate-200"
						>
							<ArrowLeft className="w-3.5 h-3.5" />
							{isPortal ? "Kembali ke Kuliah" : "Kembali ke Panel Akademik"}
						</Button>
					</Link>
				</div>

				<div className="flex flex-wrap items-center gap-2.5 justify-end">
					<div className="flex items-center gap-1.5">
						<span className="text-xs font-semibold text-slate-600">
							Semester:
						</span>
						<Select
							value={selectedSemester.toString()}
							onValueChange={(val) => {
								const sem = Number(val);
								setSelectedSemester(sem);
								router.replace(
									`${isPortal ? `/mahasiswa/kuliah/${studentId}` : `/dashboard/students/${studentId}`}/khs?semester=${sem}`,
								);
							}}
						>
							<SelectTrigger className="w-28 h-8 text-xs bg-slate-50 border-slate-200 font-medium">
								<SelectValue placeholder="Semester" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="1">Semester 1</SelectItem>
								<SelectItem value="2">Semester 2</SelectItem>
								<SelectItem value="3">Semester 3</SelectItem>
								<SelectItem value="4">Semester 4</SelectItem>
								<SelectItem value="5">Semester 5</SelectItem>
								<SelectItem value="6">Semester 6</SelectItem>
							</SelectContent>
						</Select>
					</div>

					<Button
						size="sm"
						onClick={() => window.print()}
						disabled={isLoading || terkunci}
						className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold text-xs gap-1.5 h-8 shadow-xs"
					>
						<Printer className="w-3.5 h-3.5" />
						Cetak / Simpan PDF
					</Button>
				</div>
			</div>

			{belumTerbit && (
				<p className="max-w-4xl mx-auto mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 print:hidden">
					{isPortal
						? "KHS semester ini belum diterbitkan Bagian Akademik, jadi belum bisa dicetak. Nilai sementara bisa dilihat di menu Kuliah."
						: "Belum diterbitkan. Mahasiswa belum bisa mencetak KHS semester ini."}
				</p>
			)}

			{/* Main Document Paper Sheet */}
			{isLoading ? (
				<div className="max-w-4xl mx-auto bg-white p-16 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center space-y-3">
					<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
					<p className="text-xs text-slate-500 font-medium">
						Memuat dokumen KHS resmi...
					</p>
				</div>
			) : terkunci ? null : (
				<div className="overflow-x-auto print:overflow-visible">
					<div className="printable-area lembar-a4 [--tepi:10mm_12mm]">
						<DokumenAkademik
							judul={
								<>
									KARTU HASIL STUDI
									<br />
									(K H S)
								</>
							}
							nomor={summaryData?.documentNo}
							identitas={[
								["Nama", summaryData?.name],
								["NIM", summaryData?.nim],
								["Program Studi", summaryData?.program],
								["Semester", semesterTeks(selectedSemester)],
								["Tahun Akademik", academicYear],
							]}
						>
							<TabelNilai grades={grades} />

							<div className="mt-6 grid grid-cols-[14rem_1fr]">
								<span>Total SKS Semester Ini</span>
								<span>: {totalSksTaken} SKS</span>
								<span>Total SKS Lulus</span>
								<span>: {totalSksPassed} SKS</span>
								<span>Indeks Prestasi Semester (IPS)</span>
								<span>: {ipsDisplay}</span>
								<span>Indeks Prestasi Kumulatif (IPK)</span>
								<span>: {gpaDisplay}</span>
							</div>

							{/* AKD-124: catatan evaluasi akhir semester dari dosen */}
							{lecturerNotes.length > 0 && (
								<div className="mt-4 text-[10pt]">
									<p className="font-bold">Catatan dosen</p>
									<ul>
										{lecturerNotes.map((g: any) => (
											<li key={g.courseId}>
												{g.name}: {g.lecturerSemesterNote}
											</li>
										))}
									</ul>
								</div>
							)}
						</DokumenAkademik>
					</div>
				</div>
			)}
		</div>
	);
}

export default function StudentKhsPrintPage() {
	return (
		<Suspense
			fallback={
				<div className="min-h-screen bg-slate-50 flex items-center justify-center p-8 text-slate-500">
					Memuat Kartu Hasil Studi (KHS)...
				</div>
			}
		>
			<StudentKhsPrintContent />
		</Suspense>
	);
}
