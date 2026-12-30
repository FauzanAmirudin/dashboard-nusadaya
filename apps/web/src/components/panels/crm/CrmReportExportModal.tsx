"use client";

import { Loader2 } from "lucide-react";
import React, { useRef, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	StudentProgressReportSheet,
	type StudentProgressReportSheetProps,
} from "./StudentProgressReportSheet";

interface CrmReportExportModalProps extends StudentProgressReportSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	studentId: number;
}

export function CrmReportExportModal({
	open,
	onOpenChange,
	studentId,
	student,
	crm,
	summary,
	courses,
	pa,
	hafalanSessions,
	vocabLogs,
	counselingLogs,
}: CrmReportExportModalProps) {
	const [customNotes, setCustomNotes] = useState("");
	const [isExporting, setIsExporting] = useState(false);
	const printSheetRef = useRef<HTMLDivElement>(null);

	const studentName = student?.name || `Mahasiswa_${studentId}`;
	const nim = student?.nim || "";
	const studentSlug = studentName.replace(/[^a-zA-Z0-9]/g, "_");
	const filename = `Rekap_Perkembangan_${studentSlug}_${nim || studentId}.pdf`;

	const handleDownloadPdf = async () => {
		const page1El = document.getElementById("crm-report-page-1");
		const page2El = document.getElementById("crm-report-page-2");

		if (!page1El) {
			toast.error("Gagal mendeteksi lembar dokumen laporan");
			return;
		}

		setIsExporting(true);
		const toastId = toast.loading("Memproses dan mengekspor dokumen PDF...");

		try {
			const { toPng } = await import("html-to-image");
			const { jsPDF } = await import("jspdf");

			const pdf = new jsPDF({
				orientation: "p",
				unit: "mm",
				format: "a4",
				compress: true,
			});

			const pdfWidth = 210;
			const pdfHeight = 297;

			// Lembar 1: Presensi Perkuliahan & Data Identitas
			const imgPage1 = await toPng(page1El, {
				quality: 0.98,
				pixelRatio: 2,
				backgroundColor: "#ffffff",
				style: { margin: "0", border: "none", boxShadow: "none" },
			});
			pdf.addImage(
				imgPage1,
				"PNG",
				0,
				0,
				pdfWidth,
				pdfHeight,
				undefined,
				"FAST",
			);

			// Lembar 2: Hafalan, Kedisiplinan, Catatan CRM & Pengesahan
			if (page2El) {
				pdf.addPage();
				const imgPage2 = await toPng(page2El, {
					quality: 0.98,
					pixelRatio: 2,
					backgroundColor: "#ffffff",
					style: { margin: "0", border: "none", boxShadow: "none" },
				});
				pdf.addImage(
					imgPage2,
					"PNG",
					0,
					0,
					pdfWidth,
					pdfHeight,
					undefined,
					"FAST",
				);
			}

			pdf.save(filename);
			toast.success("Dokumen PDF berhasil diunduh!", { id: toastId });
		} catch (error) {
			console.error("Failed to generate PDF", error);
			toast.error(
				"Gagal membuat file PDF. Silakan gunakan tombol 'Buka Halaman Cetak' untuk mencetak via browser.",
				{ id: toastId },
			);
		} finally {
			setIsExporting(false);
		}
	};

	const handleOpenStandalonePrint = () => {
		const printUrl = `/dashboard/students/${studentId}/crm/rekap-pdf${
			customNotes ? `?notes=${encodeURIComponent(customNotes)}` : ""
		}`;
		window.open(printUrl, "_blank");
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="w-[96vw] sm:max-w-4xl max-h-[94vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl border-slate-200 bg-white z-[60]">
				{/* Modal Header */}
				<DialogHeader className="shrink-0 border-b border-slate-200 bg-white p-4 pr-14 sm:p-6 sm:pr-14">
					<DialogTitle className="text-base font-bold text-slate-900 sm:text-lg">
						Ekspor Rekap Perkembangan
					</DialogTitle>
					<DialogDescription className="sr-only">
						Laporan berkala kehadiran, hafalan, dan kedisiplinan untuk orang tua
						atau wali: {studentName} ({nim})
					</DialogDescription>
				</DialogHeader>

				{/* Modal Body: Catatan & pratinjau lembar */}
				<div className="flex-1 space-y-4 overflow-y-auto bg-slate-100/80 p-4 sm:p-6">
					<div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
						<Label
							htmlFor="crm-report-notes"
							className="text-sm font-semibold leading-snug text-slate-800"
						>
							Catatan untuk orang tua (opsional, tercantum di Bagian IV)
						</Label>
						<Textarea
							id="crm-report-notes"
							placeholder="Contoh: Ananda menunjukkan peningkatan pada setoran hafalan kosakata bahasa asing. Dimohon bantuan orang tua untuk terus mengingatkan kehadiran perkuliahan tepat waktu..."
							value={customNotes}
							onChange={(e) => setCustomNotes(e.target.value)}
							rows={2}
							className="resize-none border-slate-200 bg-slate-50/50 text-base focus:bg-white sm:text-sm"
						/>
					</div>

					<p className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
						Pratinjau (A4)
					</p>

					<div className="flex flex-col items-center gap-6 overflow-x-auto py-2">
						<StudentProgressReportSheet
							student={student}
							crm={crm}
							summary={summary}
							courses={courses}
							pa={pa}
							hafalanSessions={hafalanSessions}
							vocabLogs={vocabLogs}
							counselingLogs={counselingLogs}
							customNotes={customNotes}
						/>
					</div>
				</div>

				{/* Modal Footer */}
				<DialogFooter className="m-0 shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-white p-4 sm:flex-row sm:justify-end sm:p-4">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						className="h-11 cursor-pointer border-slate-200 text-sm font-semibold"
					>
						Tutup
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={handleOpenStandalonePrint}
						title="Buka tampilan cetak penuh di tab baru"
						className="h-11 cursor-pointer border-slate-200 text-sm font-semibold text-slate-700"
					>
						Buka Halaman Cetak
					</Button>
					<Button
						type="button"
						onClick={handleDownloadPdf}
						disabled={isExporting}
						className="h-11 cursor-pointer bg-[#0517B0] text-sm font-semibold text-white hover:bg-blue-800"
					>
						{isExporting ? (
							<>
								<Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
								Mengekspor Rekap...
							</>
						) : (
							"Eksport Rekap"
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
