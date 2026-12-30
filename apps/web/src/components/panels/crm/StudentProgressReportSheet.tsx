"use client";

import { KopSurat } from "@/components/common/KopSurat";
import { ODS_TOTAL } from "@/utils/panel-logic";

export interface StudentProgressReportSheetProps {
	student: any;
	crm?: any;
	summary?: any;
	courses?: any[];
	pa?: any;
	hafalanSessions?: any[];
	vocabLogs?: any[];
	counselingLogs?: any[];
	customNotes?: string;
	reportDate?: string;
}

export function StudentProgressReportSheet({
	student,
	crm,
	summary,
	courses = [],
	pa,
	hafalanSessions = [],
	vocabLogs = [],
	counselingLogs = [],
	customNotes,
	reportDate,
}: StudentProgressReportSheetProps) {
	const todayFormatted =
		reportDate ||
		new Date().toLocaleDateString("id-ID", {
			day: "numeric",
			month: "long",
			year: "numeric",
		});

	// Identitas Mahasiswa
	const studentName = student?.name || "Nama Mahasiswa";
	const nim = student?.nim || "-";
	const cohort = student?.cohort || 15;
	const program = student?.program || "Perhotelan & Kapal Pesiar";
	const subProgram = student?.subProgram || "";
	const rombel = student?.rombel || "Kelas A";
	const paName =
		student?.pa?.fullName ||
		pa?.paName ||
		pa?.createdByUser?.fullName ||
		"Dr. Maya Indah Permata, M.Pd.";
	const realParentName = student?.parentName || student?.parents?.[0]?.name;
	const parentName = realParentName || "-";

	// Data Kehadiran
	const lectureTotal = summary?.lectureTotal ?? 160;
	const lecturePresent = summary?.lecturePresent ?? 0;
	const lectureRate =
		summary?.lectureRate ??
		(lectureTotal > 0 ? Math.round((lecturePresent / lectureTotal) * 100) : 0);
	const isLectureEligible = lectureRate >= 90;

	const piketTotal = summary?.piketTotal ?? 0;
	const piketPresent = summary?.piketPresent ?? 0;
	const piketRate = summary?.piketRate ?? 100;

	// ODS Data
	let odsCount = 0;
	if (Array.isArray(crm?.odsDetails)) {
		odsCount = crm.odsDetails.filter((o: any) => Boolean(o?.isDone)).length;
	} else if (summary?.odsPresent) {
		odsCount = summary.odsPresent;
	}

	// Data Hafalan
	const vocabTarget = pa?.vocabTarget || 400;
	const totalVocabCount = hafalanSessions.reduce(
		(acc: number, s: any) => acc + (Number(s.vocabCount) || 0),
		0,
	);
	const totalSentenceCount = hafalanSessions.reduce(
		(acc: number, s: any) => acc + (Number(s.sentenceCount) || 0),
		0,
	);
	const vocabPercent = Math.min(
		100,
		Math.round((totalVocabCount / vocabTarget) * 100),
	);
	const isVocabComplete = Boolean(crm?.isVocabComplete || vocabPercent >= 100);

	// Data Kedisiplinan
	const isDisciplineGood = pa?.disciplineGood !== false;
	const disciplineNotes =
		pa?.disciplineNotes?.trim() ||
		"Mahasiswa beretika sopan, mematuhi tata tertib kampus, dan menunjukkan sikap kooperatif.";

	// Kesimpulan keseluruhan
	const isOverallGood = !(
		lectureRate < 80 ||
		odsCount < 2 ||
		vocabPercent < 30
	);
	const overallLabel = isOverallGood ? "Baik" : "Perlu perhatian";

	return (
		<div className="font-dokumen printable-report w-full space-y-6 print:space-y-0 text-slate-900 leading-normal select-text">
			{/* Aturan Cetak Scoped A4 Portrait & Paginasi Bersih */}
			<style
				dangerouslySetInnerHTML={{
					__html: `
						@page {
							size: A4 portrait;
							margin: 0;
						}
						@media print {
							html, body {
								width: 210mm !important;
								margin: 0 !important;
								padding: 0 !important;
								background: #ffffff !important;
								color: #000000 !important;
								-webkit-print-color-adjust: exact !important;
								print-color-adjust: exact !important;
							}
							.printable-report {
								width: 210mm !important;
								margin: 0 !important;
								padding: 0 !important;
								border: none !important;
								box-shadow: none !important;
							}
							.report-page {
								width: 210mm !important;
								min-height: 297mm !important;
								height: 297mm !important;
								max-height: 297mm !important;
								padding: 16mm 16mm 20mm 16mm !important;
								margin: 0 !important;
								border: none !important;
								box-shadow: none !important;
								page-break-after: always !important;
								break-after: page !important;
								box-sizing: border-box !important;
								display: flex !important;
								flex-direction: column !important;
								justify-content: space-between !important;
							}
							.report-page:last-child {
								page-break-after: avoid !important;
								break-after: avoid !important;
							}
							thead {
								display: table-header-group !important;
							}
						}
					`,
				}}
			/>

			{/* Lembar 1: identitas dan kehadiran */}
			<div
				id="crm-report-page-1"
				className="report-page report-page-1 relative bg-white border border-slate-300 shadow-md print:border-none print:shadow-none mx-auto flex flex-col justify-between"
				style={{
					width: "210mm",
					minWidth: "210mm",
					maxWidth: "210mm",
					minHeight: "297mm",
					height: "297mm",
					padding: "16mm 16mm 20mm 16mm",
					boxSizing: "border-box",
				}}
			>
				<div className="space-y-4">
					<KopSurat />

					<div className="space-y-0.5 text-center">
						<h3 className="text-base font-black uppercase tracking-wider text-slate-900 underline underline-offset-4">
							Laporan Perkembangan Mahasiswa
						</h3>
						<p className="text-[10.5px] text-slate-600">
							Kehadiran kuliah, hafalan, dan kedisiplinan untuk orang tua / wali
						</p>
					</div>

					<dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-y border-slate-300 py-3 text-[10.5px]">
						<div>
							<dt className="text-slate-500">Nama mahasiswa</dt>
							<dd className="font-bold text-slate-900">{studentName}</dd>
						</div>
						<div>
							<dt className="text-slate-500">NIM / Angkatan</dt>
							<dd className="font-semibold text-slate-900">
								{nim} / Angkatan {cohort}
							</dd>
						</div>
						<div>
							<dt className="text-slate-500">Program / Kelas</dt>
							<dd className="font-semibold text-slate-900">
								{program} ({rombel})
							</dd>
						</div>
						<div>
							<dt className="text-slate-500">Dosen pembimbing</dt>
							<dd className="font-semibold text-slate-900">{paName}</dd>
						</div>
						<div>
							<dt className="text-slate-500">Orang tua / wali</dt>
							<dd className="font-semibold text-slate-900">{parentName}</dd>
						</div>
						<div>
							<dt className="text-slate-500">Tanggal laporan</dt>
							<dd className="font-semibold text-slate-900">{todayFormatted}</dd>
						</div>
					</dl>

					<p className="text-[11px] text-slate-800">
						Kesimpulan:{" "}
						<strong
							className={isOverallGood ? "text-emerald-700" : "text-amber-700"}
						>
							{overallLabel}
						</strong>
					</p>

					<section className="space-y-3">
						<h4 className="text-xs font-bold text-slate-900">
							1. Kehadiran Kuliah
						</h4>

						<div className="grid grid-cols-3 gap-4 text-[10.5px]">
							<div>
								<p className="text-slate-500">Kuliah</p>
								<p className="text-lg font-black text-slate-900">
									{lectureRate}%
								</p>
								<p className="text-slate-500">
									{lecturePresent} dari {lectureTotal} pertemuan
								</p>
							</div>
							<div>
								<p className="text-slate-500">Praktik ODS</p>
								<p className="text-lg font-black text-slate-900">
									{odsCount} / {ODS_TOTAL}
								</p>
								<p className="text-slate-500">sesi selesai</p>
							</div>
							<div>
								<p className="text-slate-500">Piket kampus</p>
								<p className="text-lg font-black text-slate-900">
									{piketRate}%
								</p>
								<p className="text-slate-500">
									{piketPresent} dari {piketTotal} sesi
								</p>
							</div>
						</div>

						<p className="text-[10.5px] text-slate-700">
							{isLectureEligible
								? "Kehadiran kuliah sudah memenuhi syarat (minimal 90%)."
								: "Kehadiran kuliah belum mencapai 90%. Mohon bantu mengingatkan ananda."}
						</p>
					</section>
					<section className="space-y-2">
						<h4 className="text-xs font-bold text-slate-900">
							2. Hafalan Kosakata
						</h4>
						<p className="text-[10.5px] text-slate-700">
							<strong>
								{totalVocabCount} dari {vocabTarget} kata ({vocabPercent}%)
							</strong>
							{" · "}
							{totalSentenceCount} kalimat.{" "}
							{isVocabComplete
								? "Target hafalan sudah tercapai."
								: "Target hafalan masih berjalan."}
						</p>

						<table className="w-full border-collapse text-[10px]">
							<thead>
								<tr className="border-b border-slate-400 text-left text-slate-800">
									<th className="w-24 py-1 font-bold">Tanggal</th>
									<th className="w-20 py-1 font-bold">Bahasa</th>
									<th className="w-16 py-1 text-center font-bold">Kata</th>
									<th className="py-1 pl-3 font-bold">Catatan</th>
								</tr>
							</thead>
							<tbody>
								{hafalanSessions.length === 0 ? (
									<tr>
										<td
											colSpan={4}
											className="py-2 text-center italic text-slate-400"
										>
											Belum ada setoran hafalan yang tercatat.
										</td>
									</tr>
								) : (
									hafalanSessions.slice(0, 3).map((s: any, idx: number) => {
										const formattedDate = s.date
											? new Date(s.date).toLocaleDateString("id-ID", {
													day: "numeric",
													month: "short",
													year: "numeric",
												})
											: "-";
										return (
											<tr
												key={s.id || idx}
												className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}
											>
												<td className="py-1 text-slate-700">{formattedDate}</td>
												<td className="py-1 font-semibold capitalize text-slate-800">
													{s.language || "inggris"}
												</td>
												<td className="py-1 text-center font-bold text-emerald-700">
													+{s.vocabCount || 0}
												</td>
												<td className="py-1 pl-3 text-slate-600">
													{s.notes || "-"}
												</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</section>

					<section className="space-y-2">
						<h4 className="text-xs font-bold text-slate-900">
							3. Sikap dan Kedisiplinan
						</h4>
						<p className="text-[10.5px] text-slate-700">
							<strong
								className={
									isDisciplineGood ? "text-emerald-700" : "text-amber-700"
								}
							>
								{isDisciplineGood ? "Baik" : "Perlu pendampingan tambahan"}.
							</strong>{" "}
							Bimbingan dosen pembimbing{" "}
							{pa?.counselingDone ? "berjalan rutin" : "terjadwal berkala"}.
						</p>
						<p className="text-[10.5px] italic text-slate-600">
							"{disciplineNotes}"
						</p>

						{counselingLogs && counselingLogs.length > 0 && (
							<ul className="space-y-1 text-[10px] text-slate-700">
								{counselingLogs.slice(0, 2).map((cl: any, idx: number) => {
									const cDate = cl.date
										? new Date(cl.date).toLocaleDateString("id-ID", {
												day: "numeric",
												month: "short",
												year: "numeric",
											})
										: "-";
									return (
										<li key={cl.id || idx}>
											<span className="font-semibold text-slate-800">
												{cDate}
											</span>
											{" · "}
											{cl.type || "Konseling"}
											{" · "}
											{cl.notes || "-"}
											{" · "}
											Kondisi {cl.condition || "stabil"}
										</li>
									);
								})}
							</ul>
						)}
					</section>
				</div>

				<div className="flex items-center justify-between border-t border-slate-200 pt-3 text-[9px] text-slate-500">
					<span className="font-mono">
						No. REKAP/CRM-WALI/{new Date().getFullYear()}/A{cohort}/{nim}
					</span>
					<span className="font-semibold text-slate-700">Halaman 1 dari 2</span>
				</div>
			</div>

			{/* Lembar 2: hafalan, sikap, catatan, pengesahan */}
			<div
				id="crm-report-page-2"
				className="report-page report-page-2 relative bg-white border border-slate-300 shadow-md print:border-none print:shadow-none mx-auto flex flex-col justify-between"
				style={{
					width: "210mm",
					minWidth: "210mm",
					maxWidth: "210mm",
					minHeight: "297mm",
					height: "297mm",
					padding: "16mm 16mm 20mm 16mm",
					boxSizing: "border-box",
				}}
			>
				<div className="space-y-5">
					<div className="flex items-center gap-3 border-b border-slate-300 pb-2">
						<img
							src="/logonusadaya.png"
							alt="Logo Nusadaya Academy"
							className="h-10 w-auto shrink-0 object-contain"
						/>
						<div>
							<h3 className="font-serif text-xs font-black uppercase leading-none tracking-tight text-slate-900">
								Nusadaya Academy
							</h3>
							<p className="mt-0.5 text-[9px] text-slate-500">
								Laporan Perkembangan Mahasiswa:{" "}
								<strong className="text-slate-800">
									{studentName} ({nim})
								</strong>
							</p>
						</div>
					</div>

					<section className="space-y-2">
						<h4 className="text-xs font-bold text-slate-900">
							Rincian Kehadiran per Mata Kuliah
						</h4>
						<table className="w-full border-collapse text-[10px]">
							<thead>
								<tr className="border-b border-slate-400 text-left text-slate-800">
									<th className="py-1 pr-2 font-bold">Mata kuliah</th>
									<th className="w-20 py-1 text-center font-bold">Hadir</th>
									<th className="w-16 py-1 text-right font-bold">Persen</th>
								</tr>
							</thead>
							<tbody>
								{courses && courses.length > 0 ? (
									courses.map((c: any, idx: number) => {
										const cRate = Number(c.attendanceRate) || 0;
										return (
											<tr
												key={c.id || idx}
												className={idx % 2 === 1 ? "bg-slate-50" : "bg-white"}
											>
												<td className="py-0.5 pr-2 font-medium text-slate-900">
													{c.courseName || "-"}
												</td>
												<td className="py-0.5 text-center text-slate-700">
													{c.attendancePresent || 0} / {c.totalMeetings || 16}
												</td>
												<td
													className={`py-0.5 text-right font-bold ${
														cRate >= 90 ? "text-emerald-700" : "text-amber-700"
													}`}
												>
													{cRate}%
												</td>
											</tr>
										);
									})
								) : (
									<tr>
										<td
											colSpan={3}
											className="py-2 text-center italic text-slate-400"
										>
											Belum ada mata kuliah terdaftar pada periode ini.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</section>

					<section className="space-y-2">
						<h4 className="text-xs font-bold text-slate-900">
							4. Catatan untuk Orang Tua
						</h4>
						<p className="text-[10.5px] leading-relaxed text-slate-700">
							{customNotes?.trim() ||
								`Yth. Bapak/Ibu wali dari Ananda ${studentName}. Perkembangan kuliah, kehadiran, dan sikap ananda terus kami pantau bersama dosen pembimbing. Mohon dukungan di rumah agar ananda tetap rajin hadir, menuntaskan hafalan bahasa asing, dan siap menuju magang.`}
						</p>
					</section>

					<section className="border-t border-slate-300 pt-3 text-center text-[10px]">
						<p className="mb-2 text-[9.5px] font-semibold text-slate-500">
							Pengesahan
						</p>
						<div className="grid grid-cols-3 gap-4 pt-1">
							<div className="space-y-10">
								<div>
									<p className="text-[9.5px] text-slate-600">Mengetahui,</p>
									<p className="font-bold text-slate-900">
										Dosen Pembimbing Akademik
									</p>
								</div>
								<p className="font-bold uppercase text-slate-900 underline">
									{paName}
								</p>
							</div>
							<div className="space-y-10">
								<div>
									<p className="text-[9.5px] text-slate-600">
										Bandar Lampung, {todayFormatted}
									</p>
									<p className="font-bold text-slate-900">Tim CRM</p>
								</div>
								<p className="font-bold uppercase text-slate-900 underline">
									Nusadaya Academy
								</p>
							</div>
							<div className="space-y-10">
								<div>
									<p className="text-[9.5px] text-slate-600">
										Menyetujui & Mengetahui,
									</p>
									<p className="font-bold text-slate-900">
										Orang Tua / Wali Mahasiswa
									</p>
								</div>
								<div>
									<p className="font-bold uppercase text-slate-900 underline">
										( {realParentName || "........................"} )
									</p>
									<p className="text-[9px] text-slate-500">
										Tanda tangan dan nama terang
									</p>
								</div>
							</div>
						</div>
					</section>
				</div>

				<div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[8.5px] text-slate-500">
					<span>
						Dokumen rekap ini diterbitkan oleh Sistem CRM Terpadu Nusadaya
						Academy.
					</span>
					<span className="shrink-0 font-semibold text-slate-700">
						Halaman 2 dari 2
					</span>
				</div>
			</div>
		</div>
	);
}
