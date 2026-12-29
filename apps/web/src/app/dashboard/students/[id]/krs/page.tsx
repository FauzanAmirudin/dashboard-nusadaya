"use client";

import { ArrowLeft, FileText, Loader2, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { KrsDocument } from "@/components/common/KrsDocument";
import { Button } from "@/components/ui/button";
import { API_URL, getToken } from "@/lib/eden";

function StudentKrsPrintContent() {
	const params = useParams();
	const studentId = Number(params.id);
	const [isLoading, setIsLoading] = useState(true);
	// AKD-093: isi KRS diambil dari data KRS (bukan KHS)
	const [krsData, setKrsData] = useState<any>(null);

	const fetchKrsData = useCallback(async () => {
		setIsLoading(true);
		try {
			const krsRes = await fetch(
				`${API_URL}/krs/student/${studentId}?_t=${Date.now()}`,
				{
					headers: { Authorization: `Bearer ${getToken()}` },
					cache: "no-store",
				},
			);
			const krsJson = await krsRes.json().catch(() => null);
			setKrsData(krsJson?.success ? krsJson.data : null);
			if (!krsJson?.success) {
				toast.error(krsJson?.message || "Gagal memuat data KRS");
			}
		} catch {
			toast.error("Gagal terhubung ke server");
		} finally {
			setIsLoading(false);
		}
	}, [studentId]);

	useEffect(() => {
		if (studentId) {
			fetchKrsData();
		}

		const handleSync = (e: any) => {
			const targetId = e?.detail?.studentId;
			const targetIds = e?.detail?.studentIds;
			if (
				(!targetId && !targetIds) ||
				targetId === studentId ||
				(Array.isArray(targetIds) && targetIds.includes(studentId))
			) {
				fetchKrsData();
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
						fetchKrsData();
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
	}, [studentId, fetchKrsData]);

	const semester: number = krsData?.semester || 1;
	// AKD-094: cetak KRS hanya setelah disetujui PA (atau Final)
	const krsStatus: string = krsData?.krsStatus || "draf";
	const canPrintKrs = krsStatus === "disetujui_pa" || krsStatus === "final";

	return (
		<div className="min-h-screen bg-slate-100/70 p-4 sm:p-6 lg:p-8 print:p-0 print:bg-white text-slate-900">
			{/* Aturan Cetak Scoped A4 Portrait & Paginasi Bersih */}
			<style
				dangerouslySetInnerHTML={{
					__html: `
						@page {
							size: A4 portrait;
							margin: 8mm 10mm;
						}
						@media print {
							@page {
								size: A4 portrait;
								margin: 8mm 10mm;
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
					<Link
						href={`/dashboard/students/${studentId}?tab=akademik&subtab=nilai-khs`}
					>
						<Button
							variant="outline"
							size="sm"
							className="gap-1.5 text-xs text-slate-600 hover:text-slate-900 border-slate-200"
						>
							<ArrowLeft className="w-3.5 h-3.5" />
							Kembali ke Panel Akademik
						</Button>
					</Link>
				</div>

				<div className="flex flex-wrap items-center gap-2.5 justify-end">
					<Link
						href={`/dashboard/students/${studentId}/khs?semester=${semester}`}
					>
						<Button
							variant="outline"
							size="sm"
							className="h-8 text-xs gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
						>
							<FileText className="w-3.5 h-3.5 text-blue-600" />
							<span>Lihat KHS</span>
						</Button>
					</Link>

					<Button
						size="sm"
						onClick={() => window.print()}
						disabled={!canPrintKrs}
						title={
							canPrintKrs
								? undefined
								: "KRS belum disetujui PA, belum bisa dicetak"
						}
						className="bg-[#0517B0] hover:bg-blue-800 text-white font-bold text-xs gap-1.5 h-8 shadow-xs"
					>
						<Printer className="w-3.5 h-3.5" />
						<span>Cetak / Simpan PDF</span>
					</Button>
				</div>
			</div>

			{!isLoading && !canPrintKrs && (
				<p className="max-w-4xl mx-auto rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 print:hidden">
					KRS periode ini berstatus{" "}
					<strong>{krsStatus.replace("_", " ")}</strong>. Cetak KRS resmi
					terbuka setelah disetujui PA.
				</p>
			)}

			{isLoading ? (
				<div className="max-w-4xl mx-auto bg-white p-16 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center space-y-3">
					<Loader2 className="w-8 h-8 animate-spin text-[#0517B0]" />
					<p className="text-xs text-slate-500 font-medium">
						Memuat dokumen Kartu Rencana Studi (KRS)...
					</p>
				</div>
			) : (
				<div className="overflow-x-auto print:overflow-visible">
					<div className="printable-area lembar-a4 [--tepi:8mm_10mm]">
						<KrsDocument
							name={krsData?.student?.name}
							nim={krsData?.student?.nim}
							program={krsData?.student?.program}
							semester={semester}
							termName={krsData?.term?.name}
							courses={(krsData?.courses || []).map((c: any) => ({
								code: c.code,
								name: c.name,
								sks: c.sks,
								dosen: c.dosenName,
							}))}
							totalSks={krsData?.totalSks || 0}
						/>
					</div>
				</div>
			)}
		</div>
	);
}

export default function StudentKrsPrintPage() {
	return (
		<Suspense
			fallback={
				<div className="min-h-screen bg-slate-50 flex items-center justify-center p-8 text-slate-500">
					Memuat Kartu Rencana Studi (KRS)...
				</div>
			}
		>
			<StudentKrsPrintContent />
		</Suspense>
	);
}
