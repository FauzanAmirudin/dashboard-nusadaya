"use client";

import { ChevronDown, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { TagihanRingkas } from "@/components/mahasiswa/tagihan/TagihanRingkas";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api } from "@/lib/eden";
import { useAuthStore } from "@/store";
import { formatRupiah } from "@/utils/format";
import { openMahasiswaPreview } from "@/utils/mahasiswa-preview";
import { getFinancePaymentStatus } from "@/utils/panel-logic";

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

	// Aturan lunas per termin dihitung server (computeFinanceProgress)
	const progress = data?.progress ?? {};
	const { isTalangan, kontrakDitalangi } = getFinancePaymentStatus(data);
	const semesterDitalangi = isTalangan && Boolean(data?.t1SemesterStatus);

	const totalBiayaPendidikan =
		progress.totalBiayaPendidikan || data?.totalBiayaPendidikan || 0;
	const regNominal = data?.registrasiNominal || 0;
	const semNominal = semesterDitalangi
		? data?.t1SemesterNominalTotal || 0
		: data?.mandiriSemesterNominal || 0;
	const intNominal = kontrakDitalangi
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
		(semesterDitalangi ? data?.t1SemesterNominalTotal || 0 : 0) +
		(data?.t1InterviewNominal || 0);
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
		? (progress.items ?? []).map((item: any) => ({
				label: item.label.replace(/^\d+\. /, ""),
				done: item.status,
				note: paidNote(item.status ? item.paidDate : null, item.desc),
			}))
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
					label: "Cicilan biaya pendidikan semester 1",
					done: Boolean(progress.semesterStatus),
					note: paidNote(
						data?.mandiriSemesterPaidDate,
						"Biaya semester berjalan",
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
				label: "Cicilan biaya pendidikan semester 1",
				nominal: semNominal,
				status: semesterDitalangi ? (
					<span className="text-st-info-fg">Ditalangi</span>
				) : (
					lunas(Boolean(progress.semesterStatus))
				),
			},
			{
				label: "Kontrak / Suhan",
				nominal: intNominal,
				status: lunas(Boolean(progress.interviewStatus)),
			},
			{
				label: "Penempatan magang",
				nominal: kebNominal,
				status: lunas(Boolean(progress.keberangkatanStatus)),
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
		...(kontrakDitalangi
			? [
					{
						key: "t1",
						label: semesterDitalangi
							? "Tahap 1 · kontrak magang dan semester 1"
							: "Tahap 1 · kontrak magang",
						bill: t1TotalBill,
						paid: t1Paid,
						items: t1Installments,
					},
				]
			: []),
		{
			key: "t2",
			label: kontrakDitalangi
				? "Tahap 2 · keberangkatan magang"
				: "Keberangkatan magang",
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
