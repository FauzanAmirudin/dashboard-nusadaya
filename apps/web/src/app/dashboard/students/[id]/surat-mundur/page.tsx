"use client";

import { ArrowLeft, Loader2, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KopSurat } from "@/components/common/KopSurat";
import { Button } from "@/components/ui/button";
import { API_URL, getToken } from "@/lib/eden";

/**
 * AKD-196: Surat keterangan mengundurkan diri + transkrip mata kuliah yang sudah
 * ditempuh. Hanya untuk pengajuan mundur yang sudah disetujui Direksi.
 * Kop memakai gambar resmi kampus (components/common/KopSurat).
 */
async function getJson(path: string) {
	const res = await fetch(`${API_URL}${path}`, {
		headers: { Authorization: `Bearer ${getToken()}` },
		cache: "no-store",
	});
	return res.json().catch(() => ({}));
}

const formatDate = (iso?: string | null) =>
	iso
		? new Date(iso).toLocaleDateString("id-ID", {
				day: "numeric",
				month: "long",
				year: "numeric",
			})
		: "-";

export default function SuratMundurPage() {
	const params = useParams();
	const studentId = Number(params.id);
	const [isLoading, setIsLoading] = useState(true);
	const [transcript, setTranscript] = useState<any>(null);
	const [request, setRequest] = useState<any>(null);

	useEffect(() => {
		(async () => {
			try {
				const [tr, rq] = await Promise.all([
					getJson(`/students/${studentId}/academic/transcript`),
					getJson("/student-status/requests?scope=riwayat"),
				]);
				if (tr.success) setTranscript(tr.data);
				const found = (rq.data || []).find(
					(r: any) =>
						r.request.studentId === studentId &&
						r.request.type === "mengundurkan_diri" &&
						r.request.status === "disetujui",
				);
				setRequest(found?.request || null);
			} catch {
				toast.error("Gagal terhubung ke server");
			} finally {
				setIsLoading(false);
			}
		})();
	}, [studentId]);

	const grades = (transcript?.grades || []).filter(
		(g: any) => g.grade && g.grade !== "-",
	);

	return (
		<div className="min-h-screen bg-slate-50 p-4 sm:p-6 print:bg-white print:p-0 text-slate-900">
			<style
				// biome-ignore lint/security/noDangerouslySetInnerHtml: aturan cetak statis
				dangerouslySetInnerHTML={{
					__html:
						"@page{size:A4 portrait;margin:12mm}@media print{html,body{background:#fff!important}tr{page-break-inside:avoid}}",
				}}
			/>
			<div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
				<Link
					href="/dashboard/students/archive"
					className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 hover:text-slate-900"
				>
					<ArrowLeft className="h-4 w-4" /> Kembali ke arsip
				</Link>
				<Button
					onClick={() => window.print()}
					disabled={!request}
					className="h-11 bg-[#0517B0] hover:bg-[#0517B0]/90 text-white"
				>
					<Printer className="mr-2 h-4 w-4" /> Cetak surat
				</Button>
			</div>

			{isLoading ? (
				<div className="mx-auto flex max-w-3xl justify-center p-16">
					<Loader2 className="h-8 w-8 animate-spin text-[#0517B0]" />
				</div>
			) : !request ? (
				<p className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
					Surat hanya tersedia untuk mahasiswa yang pengajuan mengundurkan
					dirinya sudah disetujui Direksi.
				</p>
			) : (
				<div className="overflow-x-auto print:overflow-visible">
					<article className="font-dokumen printable-area lembar-a4 space-y-5">
						<KopSurat />

						<div className="text-center">
							<h2 className="text-base font-black uppercase underline underline-offset-4">
								Surat Keterangan Mengundurkan Diri
							</h2>
							<p className="font-mono text-[11px] text-slate-500">
								Nomor: SKM/NUSADAYA/{new Date().getFullYear()}/{request.id}
							</p>
						</div>

						<p className="text-sm leading-relaxed">
							Bagian Akademik Nusadaya Academy menerangkan bahwa:
						</p>
						<dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
							<dt>Nama</dt>
							<dd>: {transcript?.name || "-"}</dd>
							<dt>NIM</dt>
							<dd>: {transcript?.nim || "-"}</dd>
							<dt>Angkatan</dt>
							<dd>: {transcript?.cohort || "-"}</dd>
							<dt>Program</dt>
							<dd>: {transcript?.program || "-"}</dd>
						</dl>
						<p className="text-sm leading-relaxed">
							telah mengundurkan diri sebagai mahasiswa berdasarkan persetujuan
							Direksi pada {formatDate(request.decidedAt)}. Sesuai ketentuan,
							biaya pendidikan yang telah dibayarkan{" "}
							<strong>tidak dikembalikan</strong>. Mata kuliah yang telah
							ditempuh tercantum di bawah ini.
						</p>

						<div className="overflow-x-auto">
							<table className="table-zebra w-full border-collapse text-xs">
								<thead>
									<tr className="border-y border-black text-left">
										<th className="py-1.5 pr-2">Kode</th>
										<th className="py-1.5 pr-2">Mata Kuliah</th>
										<th className="py-1.5 pr-2 text-center">Sem</th>
										<th className="py-1.5 pr-2 text-center">SKS</th>
										<th className="py-1.5 text-center">Nilai</th>
									</tr>
								</thead>
								<tbody>
									{grades.map((g: any) => (
										<tr
											key={g.courseId ?? g.code}
											className="border-b border-slate-200"
										>
											<td className="py-1 pr-2 font-mono">{g.code}</td>
											<td className="py-1 pr-2">{g.name}</td>
											<td className="py-1 pr-2 text-center">
												{g.semester ?? "-"}
											</td>
											<td className="py-1 pr-2 text-center">{g.sks}</td>
											<td className="py-1 text-center font-semibold">
												{g.grade}
											</td>
										</tr>
									))}
									{grades.length === 0 && (
										<tr>
											<td
												colSpan={5}
												className="py-3 text-center text-slate-500"
											>
												Belum ada mata kuliah yang dinilai.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
						<p className="text-xs">
							Total SKS ditempuh: {transcript?.totalSksTaken ?? 0} · SKS lulus:{" "}
							{transcript?.totalSksPassed ?? 0} · IPK:{" "}
							{transcript?.gpaDisplay ?? "0.00"}
						</p>

						<div className="flex justify-end pt-6">
							<div className="w-56 text-center text-sm">
								<p>Kepala Bagian BAAK Akademik</p>
								<div className="h-16" />
								<p className="border-t border-black pt-1">(………………………)</p>
							</div>
						</div>
					</article>
				</div>
			)}
		</div>
	);
}
