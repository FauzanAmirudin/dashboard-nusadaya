"use client";

import { ArrowLeft, Download, Loader2, Printer } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	DokumenAkademik,
	TabelNilai,
} from "@/components/common/DokumenAkademik";
import { Button } from "@/components/ui/button";
import { API_URL, getToken } from "@/lib/eden";
import { exportToCSV } from "@/lib/export";

const AUTO_PRINT_DELAY_MS = 600;

/** Hanya mata kuliah yang sudah dinilai resmi yang masuk transkrip. */
const isGraded = (item: any) => {
	const grade = String(item?.grade ?? "").trim();
	return (
		grade !== "" &&
		grade !== "-" &&
		grade.toUpperCase() !== "BELUM_DINILAI" &&
		grade.toUpperCase() !== "PROSES"
	);
};

function StudentTranscriptPrintContent() {
	const params = useParams();
	const searchParams = useSearchParams();

	const studentId = Number(params.id);
	const from = searchParams.get("from"); // "magang" | "akademik"
	const autoPrint = searchParams.get("autoPrint") === "true";
	// Halaman ini juga dipakai portal mahasiswa (/mahasiswa/kuliah/[id]/...).
	const isPortal = usePathname().startsWith("/mahasiswa");
	const backHref = isPortal
		? "/mahasiswa/kuliah"
		: from === "magang"
			? `/dashboard/students/${studentId}?tab=magang&subtab=khs-transkrip&from=/dashboard/magang`
			: `/dashboard/students/${studentId}?tab=akademik&subtab=nilai-khs`;
	const backLabel = isPortal
		? "Kembali ke Kuliah"
		: from === "magang"
			? "Kembali ke Panel Magang"
			: "Kembali ke Panel Akademik";

	const [isLoading, setIsLoading] = useState(true);
	const [summaryData, setSummaryData] = useState<any>(null);

	const fetchTranscriptData = useCallback(async () => {
		setIsLoading(true);
		try {
			const res = await fetch(
				`${API_URL}/students/${studentId}/academic/transcript?_t=${Date.now()}`,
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
				toast.error(json.message || "Gagal memuat transkrip nilai");
			}
		} catch {
			toast.error("Gagal terhubung ke server");
		} finally {
			setIsLoading(false);
		}
	}, [studentId]);

	useEffect(() => {
		if (studentId) {
			fetchTranscriptData();
		}
	}, [studentId, fetchTranscriptData]);

	// Cetak otomatis bila diminta lewat ?autoPrint=true
	useEffect(() => {
		if (isLoading || !summaryData || !autoPrint) return;
		const timer = setTimeout(() => window.print(), AUTO_PRINT_DELAY_MS);
		return () => clearTimeout(timer);
	}, [isLoading, summaryData, autoPrint]);

	const grades: any[] = (summaryData?.grades || []).filter(isGraded);
	const gpaDisplay = summaryData?.gpaDisplay || "0.00";
	const totalSksTaken = summaryData?.totalSksTaken || 0;
	const totalSksPassed = summaryData?.totalSksPassed || 0;
	// Lebih dari 10 MK tidak muat satu lembar dengan ukuran biasa.
	const rapat = grades.length > 10;

	const handleExportCsv = () => {
		if (grades.length === 0) {
			toast.error("Tidak ada data transkrip untuk diexport");
			return;
		}
		const exportRows = grades.map((item, idx) => ({
			No: idx + 1,
			Kode: item.code || "-",
			"Nama Mata Kuliah": item.name || "-",
			"Kredit (SKS)": item.sks || 0,
			"Huruf Mutu (HM)": item.grade || "-",
		}));
		const studentNameSlug = (
			summaryData?.name || `Mahasiswa_${studentId}`
		).replace(/[^a-zA-Z0-9]/g, "_");
		exportToCSV(exportRows, `Transkrip_${studentNameSlug}`);
		toast.success("Dokumen Transkrip berhasil diexport ke CSV");
	};

	return (
		<div className="min-h-screen bg-slate-100/70 p-4 sm:p-6 lg:p-8 print:p-0 print:bg-white text-slate-900">
			{/* Aturan Cetak Scoped A4 Portrait & Paginasi Bersih */}
			<style
				dangerouslySetInnerHTML={{
					__html: `
						@page {
							size: A4 portrait;
							margin: 8mm 12mm;
						}
						@media print {
							@page {
								size: A4 portrait;
								margin: 8mm 12mm;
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
							{backLabel}
						</Button>
					</Link>
				</div>

				<div className="flex items-center gap-2.5">
					<Button
						variant="outline"
						size="sm"
						onClick={handleExportCsv}
						disabled={isLoading || grades.length === 0}
						className="h-8 text-xs gap-1.5 text-slate-700 hover:bg-slate-50 border-slate-200 font-semibold"
					>
						<Download className="w-3.5 h-3.5" />
						Export CSV
					</Button>
					<Button
						size="sm"
						onClick={() => window.print()}
						className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold text-xs gap-1.5 h-8 shadow-xs"
					>
						<Printer className="w-3.5 h-3.5" />
						Cetak / Simpan PDF
					</Button>
				</div>
			</div>

			{/* Main Document Paper Sheet */}
			{isLoading ? (
				<div className="max-w-4xl mx-auto bg-white p-16 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center space-y-3">
					<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
					<p className="text-xs text-slate-500 font-medium">
						Memuat transkrip nilai akademik resmi...
					</p>
				</div>
			) : (
				<div className="overflow-x-auto print:overflow-visible">
					<div className="printable-area lembar-a4 [--tepi:8mm_12mm]">
						<DokumenAkademik
							judul="TRANSKRIP AKADEMIK SEMENTARA"
							nomor={summaryData?.documentNo}
							identitas={[
								["Nama", summaryData?.name],
								["NIM", summaryData?.nim],
								["Program Studi", summaryData?.program],
								["Angkatan", summaryData?.cohort],
							]}
							rapat={rapat}
							ringkasan={
								<div className="grid grid-cols-[11rem_1fr]">
									<span>Total SKS Kumulatif</span>
									<span>: {totalSksTaken} SKS</span>
									<span>Total SKS Lulus</span>
									<span>: {totalSksPassed} SKS</span>
									<span>IPK</span>
									<span>: {gpaDisplay}</span>
									<span>Predikat</span>
									<span>: {summaryData?.predikatKelulusan || "-"}</span>
								</div>
							}
						>
							<TabelNilai grades={grades} denganSemester rapat={rapat} />
						</DokumenAkademik>
					</div>
				</div>
			)}
		</div>
	);
}

// useSearchParams di halaman klien perlu dibungkus Suspense
export default function StudentTranscriptPrintPage() {
	return (
		<Suspense
			fallback={
				<div className="flex min-h-screen items-center justify-center">
					<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
				</div>
			}
		>
			<StudentTranscriptPrintContent />
		</Suspense>
	);
}
