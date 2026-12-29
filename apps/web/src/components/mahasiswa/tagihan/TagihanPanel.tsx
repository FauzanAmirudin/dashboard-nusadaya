"use client";

import { ChevronDown, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { TagihanRingkas } from "@/components/mahasiswa/tagihan/TagihanRingkas";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { formatRupiah } from "@/utils/format";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";

export function TagihanPanel() {
	const { user, isAuthenticated, hasHydrated } = useAuthStore();
	const [mounted, setMounted] = useState(false);
	const [data, setData] = useState<any>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		setMounted(true);
		if (hasHydrated && isAuthenticated && user?.role === "mahasiswa") {
			fetchData();
		}
	}, [user, hasHydrated, isAuthenticated]);

	const fetchData = async () => {
		setLoading(true);
		try {
			const res = await api.mahasiswa.panel.finance.get();
			if (res.data?.success) {
				setData(res.data.data);
			}
		} catch (err) {
			console.error("Gagal memuat data Finance:", err);
		} finally {
			setLoading(false);
		}
	};

	if (!mounted) return null;

	if (loading) {
		return (
			<div className="flex items-center justify-center h-[50vh]">
				<RefreshCw className="w-8 h-8 text-[#0517B0] animate-spin" />
			</div>
		);
	}

	const isTalangan = data?.metodePembayaran === "dana_talangan";

	// Kalkulasi Tahapan/Partisi & Progress Terpadu
	const defaultItems = isTalangan
		? [
				{
					key: "registrasi",
					label: "1. Registrasi Awal",
					desc: "Pembayaran biaya registrasi awal masuk kuliah",
					status: Boolean(data?.registrasiStatus),
					paidDate: data?.registrasiPaidDate,
					nominal: data?.registrasiNominal || 0,
					badge: "Partisi 1",
				},
				{
					key: "admin_talangan",
					label: "2. Administrasi Talangan",
					desc: "Biaya administrasi perjanjian notaris & lembaga keuangan",
					status: Boolean(data?.adminTalaganStatus),
					paidDate: data?.adminTalaganPaidDate,
					nominal: data?.adminTalaganNominal || 0,
					badge: "Biaya Admin",
				},
				{
					key: "tahap_1",
					label: "3. Dana Talangan Tahap 1",
					desc: "Plafon SPP Semester 1 & Kontrak Magang / Suhan ditalangi",
					status: Boolean(data?.t1InterviewStatus || data?.t1SemesterStatus),
					paidDate: data?.t1InterviewPaidDate || data?.t1SemesterPaidDate,
					nominal:
						(data?.t1SemesterNominalTotal || 0) +
						(data?.t1InterviewNominal || 0),
					badge: "Talangan Tahap 1",
				},
				{
					key: "tahap_2",
					label: "4. Dana Talangan Tahap 2",
					desc: "Plafon penempatan magang Taiwan / keberangkatan ditalangi",
					status: Boolean(data?.t2KeberangkatanStatus),
					paidDate: data?.t2KeberangkatanPaidDate,
					nominal: data?.t2KeberangkatanNominal || 0,
					badge: "Talangan Tahap 2",
				},
			]
		: [
				{
					key: "registrasi",
					label: "1. Registrasi Awal",
					desc: "Pembayaran biaya registrasi awal masuk kuliah",
					status: Boolean(data?.registrasiStatus),
					paidDate: data?.registrasiPaidDate,
					nominal: data?.registrasiNominal || 0,
					badge: "Partisi 1",
				},
				{
					key: "semester",
					label: "2. Pembayaran SPP Semester 1",
					desc: "Biaya perkuliahan berjalan Semester 1 (cicilan bulanan persiapan)",
					status: Boolean(data?.mandiriSemesterStatus),
					paidDate: data?.mandiriSemesterPaidDate,
					nominal: data?.mandiriSemesterNominal || 0,
					badge: "Partisi 2",
				},
				{
					key: "interview",
					label: "3. Kontrak Magang / Suhan",
					desc: "Biaya proses turun kontrak kerja & surat izin Suhan Taiwan",
					status: Boolean(
						data?.kontrakMagangStatus ||
							data?.suhanStatus ||
							data?.mandiriInterviewStatus,
					),
					paidDate:
						data?.kontrakMagangPaidDate || data?.mandiriInterviewPaidDate,
					nominal: data?.mandiriInterviewNominal || 0,
					badge: "Partisi 3",
				},
				{
					key: "keberangkatan",
					label: "4. Penempatan Magang Taiwan / Keberangkatan",
					desc: "Biaya penempatan magang, visa, dan tiket penerbangan",
					status: Boolean(data?.mandiriKeberangkatanStatus),
					paidDate: data?.mandiriKeberangkatanPaidDate,
					nominal: data?.mandiriKeberangkatanNominal || 0,
					badge: "Partisi 4",
				},
			];

	const progress = data?.progress || {
		items: defaultItems,
		completedItems: defaultItems.filter((i) => i.status).length,
		totalItems: defaultItems.length,
		completedPartitions: defaultItems.filter((i) => i.status).length,
		totalPartitions: defaultItems.length,
		progressPercent: Math.round(
			(defaultItems.filter((i) => i.status).length / defaultItems.length) * 100,
		),
		totalBiayaPendidikan: data?.totalBiayaPendidikan || 0,
		totalTerbayar: 0,
		sisaTagihan: data?.totalBiayaPendidikan || 0,
		nominalPercent: 0,
		registrasiStatus: Boolean(data?.registrasiStatus),
		semesterStatus: Boolean(
			isTalangan ? data?.t1SemesterStatus : data?.mandiriSemesterStatus,
		),
		interviewStatus: Boolean(
			isTalangan ? data?.t1InterviewStatus : data?.mandiriInterviewStatus,
		),
		keberangkatanStatus: Boolean(
			isTalangan
				? data?.t2KeberangkatanStatus
				: data?.mandiriKeberangkatanStatus,
		),
		adminTalaganStatus: Boolean(data?.adminTalaganStatus),
	};

	const totalBiayaPendidikan =
		progress.totalBiayaPendidikan || data?.totalBiayaPendidikan || 0;
	const regNominal = data?.registrasiNominal || 0;
	const semNominal = isTalangan
		? data?.t1SemesterNominalTotal || 0
		: data?.mandiriSemesterNominal || 0;
	const intNominal = isTalangan
		? data?.t1InterviewNominal || 0
		: data?.mandiriInterviewNominal || 0;
	const kebNominal = isTalangan
		? data?.t2KeberangkatanNominal || 0
		: data?.mandiriKeberangkatanNominal || 0;

	const totalAlokasi = regNominal + semNominal + intNominal + kebNominal;

	const formatDate = (dateString: string | null | undefined) => {
		if (!dateString) return "-";
		return new Date(dateString).toLocaleDateString("id-ID", {
			day: "numeric",
			month: "short",
			year: "numeric",
		});
	};

	// Hitung cicilan talangan
	const t1Installments = (data?.talanganInstallments || []).filter(
		(ti: any) => ti.stage === "tahap_1",
	);
	const t2Installments = (data?.talanganInstallments || []).filter(
		(ti: any) => ti.stage === "tahap_2",
	);

	const t1Paid = t1Installments.reduce(
		(acc: number, cur: any) => acc + (cur.nominalPaid || 0),
		0,
	);
	const t2Paid = t2Installments.reduce(
		(acc: number, cur: any) => acc + (cur.nominalPaid || 0),
		0,
	);

	const t1TotalBill =
		(data?.t1SemesterNominalTotal || 0) + (data?.t1InterviewNominal || 0);
	const t2TotalBill = data?.t2KeberangkatanNominal || 0;

	const lunas = (done: boolean) =>
		done ? (
			<span className="text-st-selesai-fg">Lunas</span>
		) : (
			<span className="text-st-perlu-fg">Belum lunas</span>
		);
	const paidNote = (date: string | null | undefined, fallback: string) =>
		date ? `Lunas ${formatDate(date)}` : fallback;

	const tahapan: { label: string; done: boolean; note: string }[] = isTalangan
		? [
				{
					label: "Registrasi awal (DP)",
					done: Boolean(progress.registrasiStatus),
					note: paidNote(
						data?.registrasiPaidDate,
						"Kewajiban awal pendaftaran",
					),
				},
				{
					label: "Administrasi talangan",
					done: Boolean(data?.adminTalaganStatus),
					note: paidNote(
						data?.adminTalaganPaidDate,
						"Biaya perjanjian lembaga keuangan",
					),
				},
				{
					label: "Dana talangan tahap 1",
					done: Boolean(
						data?.t1InterviewStatus ||
							data?.t1SemesterStatus ||
							(t1TotalBill > 0 && t1Paid >= t1TotalBill),
					),
					note: "SPP semester 1 dan kontrak magang / Suhan",
				},
				{
					label: "Dana talangan tahap 2",
					done: Boolean(
						data?.t2KeberangkatanStatus ||
							(t2TotalBill > 0 && t2Paid >= t2TotalBill),
					),
					note: "Penempatan dan keberangkatan magang",
				},
			]
		: [
				{
					label: "Registrasi awal (DP)",
					done: Boolean(progress.registrasiStatus),
					note: paidNote(
						data?.registrasiPaidDate,
						"Kewajiban awal pendaftaran",
					),
				},
				{
					label: "SPP semester 1",
					done: Boolean(progress.semesterStatus),
					note: paidNote(
						data?.mandiriSemesterPaidDate,
						"SPP semester berjalan",
					),
				},
				{
					label: "Kontrak magang / Suhan",
					done: Boolean(
						data?.kontrakMagangStatus ||
							data?.suhanStatus ||
							progress.interviewStatus,
					),
					note: paidNote(
						data?.kontrakMagangPaidDate || data?.mandiriInterviewPaidDate,
						"Kontrak kerja dan surat izin Suhan",
					),
				},
				{
					label: "Penempatan magang / keberangkatan",
					done: Boolean(progress.keberangkatanStatus),
					note: paidNote(
						data?.mandiriKeberangkatanPaidDate,
						"Visa, asuransi, dan tiket",
					),
				},
			];

	const rincian: { label: string; nominal: number; status: React.ReactNode }[] =
		[
			{
				label: "Registrasi awal",
				nominal: regNominal,
				status: lunas(Boolean(data?.registrasiStatus)),
			},
			{
				label: "SPP semester 1",
				nominal: semNominal,
				status: isTalangan ? (
					<span className="text-st-info-fg">Ditalangi</span>
				) : (
					lunas(Boolean(data?.mandiriSemesterStatus))
				),
			},
			{
				label: "Kontrak / Suhan",
				nominal: intNominal,
				status: lunas(
					Boolean(
						isTalangan ? data?.t1InterviewStatus : data?.mandiriInterviewStatus,
					),
				),
			},
			{
				label: "Penempatan magang",
				nominal: kebNominal,
				status: lunas(
					Boolean(
						isTalangan
							? data?.t2KeberangkatanStatus
							: data?.mandiriKeberangkatanStatus,
					),
				),
			},
		];

	const tambahan: {
		key: string;
		label: string;
		nominal: number;
		done: boolean;
	}[] = [
		{
			key: "toeic",
			label: "Sertifikasi bahasa (TOEIC)",
			nominal: data?.toeicNominal || 0,
			done: Boolean(data?.toeicStatus),
		},
		{
			key: "paspor",
			label: "Pembuatan paspor",
			nominal: data?.pasporNominal || 0,
			done: Boolean(data?.pasporStatus),
		},
		...(isTalangan
			? [
					{
						key: "admin",
						label: "Administrasi talangan",
						nominal: data?.adminTalaganNominal || 0,
						done: Boolean(data?.adminTalaganStatus),
					},
				]
			: data?.rumahJuangAktif
				? [
						{
							key: "rumah-juang",
							label: `Iuran Rumah Juang (periode ke-${data?.rumahJuangPeriode || 1})`,
							nominal: data?.rumahJuangNominal || 0,
							done: Boolean(data?.rumahJuangStatus),
						},
					]
				: []),
		...(data?.customFields ?? []).map((cf: any) => ({
			key: `cf-${cf.id}`,
			label: cf.label,
			nominal: cf.nominal || 0,
			done: Boolean(cf.status),
		})),
	];

	const semesters: any[] = data?.semesters ?? [];
	const documents: any[] = data?.documents ?? [];
	const talanganStages = [
		{
			key: "t1",
			label: "Tahap 1 · perkuliahan dan interview",
			bill: t1TotalBill,
			paid: t1Paid,
			items: t1Installments,
		},
		{
			key: "t2",
			label: "Tahap 2 · keberangkatan magang",
			bill: t2TotalBill,
			paid: t2Paid,
			items: t2Installments,
		},
	];

	const summaryClass =
		"zebra-head flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30";
	const summaryRight = (text: string) => (
		<span className="flex shrink-0 items-center gap-2 text-sm font-normal text-slate-500">
			{text}
			<ChevronDown
				className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
				aria-hidden
			/>
		</span>
	);
	const row = "flex flex-wrap items-baseline justify-between gap-x-3 py-2";

	return (
		<div className="max-w-3xl space-y-10 pb-12">
			<header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div>
					<h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
						Tagihan
					</h1>
					<p className="mt-1 text-sm text-slate-500">
						{isTalangan ? "Dana talangan" : "Dana mandiri"}
					</p>
				</div>
				<div className="text-right">
					{data?.isAcc ? (
						<StatusBadge kategori="selesai">Sudah di-ACC Keuangan</StatusBadge>
					) : (
						<StatusBadge kategori="menunggu">Sedang diproses</StatusBadge>
					)}
					{data?.isAcc && data?.accAt && (
						<p className="text-xs text-slate-500">
							Disetujui {formatDate(data.accAt)}
						</p>
					)}
				</div>
			</header>

			<TagihanRingkas
				sisaTagihan={progress.sisaTagihan ?? 0}
				totalTerbayar={progress.totalTerbayar ?? 0}
				totalBiaya={totalBiayaPendidikan}
			/>

			<div className="divide-y divide-slate-200 border-y border-slate-200">
				<details className="group">
					<summary className={summaryClass}>
						Tahapan pembayaran
						{summaryRight(
							`${tahapan.filter((t) => t.done).length} dari ${tahapan.length} lunas`,
						)}
					</summary>
					<ul className="zebra pb-3 text-sm">
						{tahapan.map((t) => (
							<li key={t.label} className={row}>
								<span className="min-w-0">
									<span className="block text-slate-900">{t.label}</span>
									<span className="block text-slate-500">{t.note}</span>
								</span>
								{lunas(t.done)}
							</li>
						))}
					</ul>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Rincian biaya
						{summaryRight(formatRupiah(totalBiayaPendidikan))}
					</summary>
					<ul className="zebra pb-3 text-sm">
						{rincian.map((r) => (
							<li key={r.label} className={row}>
								<span className="min-w-0">
									<span className="block text-slate-900">{r.label}</span>
									<span className="block text-slate-500">
										{formatRupiah(r.nominal)}
									</span>
								</span>
								{r.status}
							</li>
						))}
					</ul>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Biaya per semester
						{summaryRight(
							semesters.length ? `${semesters.length} semester` : "Belum ada",
						)}
					</summary>
					{semesters.length ? (
						<ul className="zebra pb-3 text-sm">
							{semesters.map((sem) => {
								const paid = (sem.installments || []).reduce(
									(acc: number, cur: any) => acc + (cur.nominalPaid || 0),
									0,
								);
								const billed = sem.totalBilled || 0;
								return (
									<li key={sem.id} className="py-2">
										<div className={row.replace(" py-2", "")}>
											<span className="min-w-0">
												<span className="block text-slate-900">
													Semester {sem.semesterNumber}
												</span>
												<span className="block text-slate-500">
													{billed > 0
														? `${formatRupiah(paid)} dari ${formatRupiah(billed)} dibayar`
														: `${formatRupiah(paid)} dibayar`}
												</span>
											</span>
											{sem.isTalangan ? (
												<span className="text-st-info-fg">Dana talangan</span>
											) : billed <= 0 ? (
												<span className="text-slate-500">Belum ditetapkan</span>
											) : sem.status === "LUNAS" ? (
												<span className="text-st-selesai-fg">Lunas</span>
											) : (
												<span className="text-st-perlu-fg">
													{sem.status === "SEBAGIAN"
														? "Sebagian"
														: "Belum lunas"}
												</span>
											)}
										</div>
										{sem.installments?.length > 0 && (
											<ul className="mt-1 space-y-1 border-l border-slate-200 pl-3 text-slate-600">
												{sem.installments.map((ins: any, idx: number) => (
													<li
														key={ins.id}
														className="flex flex-wrap justify-between gap-x-3"
													>
														<span>
															Cicilan {ins.installmentNumber || idx + 1}
															{ins.installmentMonth
																? ` · ${ins.installmentMonth}`
																: ""}
														</span>
														<span>
															{formatRupiah(ins.nominalPaid)} ·{" "}
															{formatDate(ins.paymentDate)}
														</span>
													</li>
												))}
											</ul>
										)}
									</li>
								);
							})}
						</ul>
					) : (
						<p className="pb-3 text-sm text-slate-500">
							Rincian tagihan per semester belum diatur Keuangan.
						</p>
					)}
				</details>

				{isTalangan && (
					<details className="group">
						<summary className={summaryClass}>
							Dana talangan
							{summaryRight(`${formatRupiah(t1Paid + t2Paid)} dicicil`)}
						</summary>
						<ul className="zebra pb-3 text-sm">
							{talanganStages.map((st) => (
								<li key={st.key} className="py-2">
									<div className={row.replace(" py-2", "")}>
										<span className="min-w-0">
											<span className="block text-slate-900">{st.label}</span>
											<span className="block text-slate-500">
												{formatRupiah(st.paid)} dari {formatRupiah(st.bill)}{" "}
												dicicil
											</span>
										</span>
										<span className="text-slate-600">
											Sisa {formatRupiah(Math.max(0, st.bill - st.paid))}
										</span>
									</div>
									{st.items.length > 0 && (
										<ul className="mt-1 space-y-1 border-l border-slate-200 pl-3 text-slate-600">
											{st.items.map((ti: any, i: number) => (
												<li
													key={ti.id}
													className="flex flex-wrap justify-between gap-x-3"
												>
													<span>Cicilan {ti.installmentNumber || i + 1}</span>
													<span>{formatRupiah(ti.nominalPaid)}</span>
												</li>
											))}
										</ul>
									)}
								</li>
							))}
						</ul>
					</details>
				)}

				<details className="group">
					<summary className={summaryClass}>
						Biaya tambahan
						{summaryRight(
							`${tambahan.filter((t) => t.done).length} dari ${tambahan.length} lunas`,
						)}
					</summary>
					<ul className="zebra pb-3 text-sm">
						{tambahan.map((t) => (
							<li key={t.key} className={row}>
								<span className="min-w-0">
									<span className="block text-slate-900">{t.label}</span>
									<span className="block text-slate-500">
										{formatRupiah(t.nominal)}
									</span>
								</span>
								{lunas(t.done)}
							</li>
						))}
					</ul>
				</details>

				<details className="group">
					<summary className={summaryClass}>
						Bukti pembayaran
						{summaryRight(
							documents.length ? `${documents.length} berkas` : "Belum ada",
						)}
					</summary>
					{documents.length ? (
						<ul className="zebra pb-3 text-sm">
							{documents.map((doc, i) => (
								<li
									key={doc.id ?? i}
									className="flex flex-wrap items-center justify-between gap-x-3"
								>
									<span className="min-w-0 py-2">
										<span className="block font-medium capitalize text-slate-900">
											{doc.documentKey.replace(/_/g, " ")}
										</span>
										<span className="block truncate text-slate-500">
											{doc.fileName}
										</span>
									</span>
									<span className="flex items-center gap-3">
										<span
											className={
												doc.isVerified
													? "text-st-selesai-fg"
													: "text-st-menunggu-fg"
											}
										>
											{doc.isVerified ? "Terverifikasi" : "Menunggu"}
										</span>
										{doc.fileUrl && (
											<button
												type="button"
												onClick={() =>
													openMahasiswaPreview(doc.fileUrl, doc.fileName)
												}
												className="min-h-11 font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0517B0]/30"
											>
												Lihat
											</button>
										)}
									</span>
								</li>
							))}
						</ul>
					) : (
						<p className="pb-3 text-sm text-slate-500">
							Belum ada bukti pembayaran.
						</p>
					)}
				</details>
			</div>
		</div>
	);
}
