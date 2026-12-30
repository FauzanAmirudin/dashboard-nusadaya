import { getFinancePaymentStatus } from "@/utils/panel-logic";

interface HitungKeuanganInput {
	finState: any;
	formData: any;
	semesters: any[];
	talanganInstallments: any[];
	financeDocs: Record<string, any[]>;
	stagedDocsUtama: Record<string, File | null>;
	deletedDocKeysUtama: string[];
	stagedDocsTambahan: Record<string, File | null>;
	deletedDocKeysTambahan: string[];
}

/** Hitungan murni Tab Keuangan: partisi biaya, status lunas, dan total talangan. */
export function hitungKeuangan({
	finState,
	formData,
	semesters,
	talanganInstallments,
	financeDocs,
	stagedDocsUtama,
	deletedDocKeysUtama,
	stagedDocsTambahan,
	deletedDocKeysTambahan,
}: HitungKeuanganInput) {
	// Partisi Calculations
	const totalBiaya = finState?.totalBiayaPendidikan || 0;
	const curRegistrasi = Number(formData?.registrasiNominal) || 0;
	const curSemestersTotal =
		semesters.length > 0
			? semesters.find((s: any) => s.semesterNumber === 1)?.totalBilled ||
				semesters.reduce((sum: number, s: any) => sum + (s.totalBilled || 0), 0)
			: Number(formData?.mandiriSemesterNominal) ||
				Number(formData?.t1SemesterNominalTotal) ||
				0;
	const curSemesterPerSem = curSemestersTotal;
	const { isTalangan, kontrakDitalangi } = getFinancePaymentStatus(formData);
	const curInterview = kontrakDitalangi
		? Number(formData?.t1InterviewNominal) || 0
		: Number(formData?.mandiriInterviewNominal) || 0;
	const curKeberangkatan =
		formData?.metodePembayaran === "dana_talangan"
			? Number(formData?.t2KeberangkatanNominal) || 0
			: Number(formData?.mandiriKeberangkatanNominal) || 0;

	const totalPartisi =
		curRegistrasi + curSemestersTotal + curInterview + curKeberangkatan;
	const sisaAlokasi = totalBiaya - totalPartisi;
	const isMatched = totalBiaya > 0 && sisaAlokasi === 0;

	const semestersLunasCount = semesters.filter(
		(s: any) =>
			((s.installments || []).reduce(
				(sum: number, i: any) => sum + (i.nominalPaid || 0),
				0,
			) >= (s.totalBilled || 0) &&
				(s.totalBilled || 0) > 0) ||
			s.isTalangan,
	).length;

	const hasRegistrasiDoc =
		!!stagedDocsUtama.registrasi ||
		(((financeDocs.registrasi?.length ?? 0) > 0 ||
			!!formData?.registrasiStatus) &&
			!deletedDocKeysUtama.includes("registrasi"));

	const hasMandiriInterviewDoc =
		!!stagedDocsUtama.mandiri_interview ||
		!!stagedDocsUtama.t1_interview ||
		(((financeDocs.mandiri_interview?.length ?? 0) > 0 ||
			(financeDocs.t1_interview?.length ?? 0) > 0 ||
			!!formData?.mandiriInterviewStatus) &&
			!deletedDocKeysUtama.includes("mandiri_interview") &&
			!deletedDocKeysUtama.includes("t1_interview"));

	const hasMandiriKeberangkatanDoc =
		!!stagedDocsUtama.mandiri_keberangkatan ||
		!!stagedDocsUtama.t2_keberangkatan ||
		(((financeDocs.mandiri_keberangkatan?.length ?? 0) > 0 ||
			(financeDocs.t2_keberangkatan?.length ?? 0) > 0 ||
			!!formData?.mandiriKeberangkatanStatus) &&
			!deletedDocKeysUtama.includes("mandiri_keberangkatan") &&
			!deletedDocKeysUtama.includes("t2_keberangkatan"));

	const hasT2KeberangkatanDoc =
		!!stagedDocsUtama.t2_keberangkatan ||
		!!stagedDocsUtama.mandiri_keberangkatan ||
		(((financeDocs.t2_keberangkatan?.length ?? 0) > 0 ||
			(financeDocs.mandiri_keberangkatan?.length ?? 0) > 0 ||
			!!formData?.t2KeberangkatanStatus) &&
			!deletedDocKeysUtama.includes("t2_keberangkatan") &&
			!deletedDocKeysUtama.includes("mandiri_keberangkatan"));

	const hasAdminTalanganDoc =
		!!stagedDocsUtama.admin_talangan ||
		(((financeDocs.admin_talangan?.length ?? 0) > 0 ||
			!!formData?.adminTalaganStatus) &&
			!deletedDocKeysUtama.includes("admin_talangan"));

	const hasToeicDoc =
		!!stagedDocsTambahan.toeic ||
		(((financeDocs.toeic?.length ?? 0) > 0 || !!formData?.toeicStatus) &&
			!deletedDocKeysTambahan.includes("toeic"));

	const hasPasporDoc =
		!!stagedDocsTambahan.paspor ||
		(((financeDocs.paspor?.length ?? 0) > 0 || !!formData?.pasporStatus) &&
			!deletedDocKeysTambahan.includes("paspor"));

	const hasRumahJuangDoc =
		!!stagedDocsTambahan.rumah_juang ||
		(((financeDocs.rumah_juang?.length ?? 0) > 0 ||
			!!formData?.rumahJuangStatus) &&
			!deletedDocKeysTambahan.includes("rumah_juang"));

	const isRegistrasiLunas = hasRegistrasiDoc;
	const sem1 = semesters.find((s: any) => s.semesterNumber === 1);
	const sem1Paid = (sem1?.installments || []).reduce(
		(sum: number, i: any) => sum + (i.nominalPaid || 0),
		0,
	);
	// Dialihkan Finance ke dana talangan (bawaannya dibayar sendiri)
	const semesterDitalangi =
		isTalangan && Boolean(sem1?.isTalangan || formData?.t1SemesterStatus);
	const isSemesterAllLunas =
		semesterDitalangi ||
		(sem1
			? sem1Paid >= (sem1.totalBilled || 0) && (sem1.totalBilled || 0) > 0
			: false);

	const talanganSemesters = semesters.filter((s: any) => s.isTalangan);
	const talanganSemCount = talanganSemesters.length;
	const talanganSemTotalCalc = talanganSemesters.reduce(
		(sum: number, s: any) => sum + (s.totalBilled || 0),
		0,
	);
	const t1SemesterNominal = !semesterDitalangi
		? 0
		: talanganSemCount > 0
			? talanganSemTotalCalc
			: Number(formData?.t1SemesterNominalTotal) || 0;
	const t1InterviewNominal =
		Number(formData?.t1InterviewNominal) || curInterview || 0;
	const isTalanganSatuTahap = formData?.talanganTipe === "1_tahap";
	const totalTahap1Nominal = isTalanganSatuTahap
		? 0
		: t1SemesterNominal + t1InterviewNominal;
	const totalTahap2Nominal =
		isTalanganSatuTahap && Number(formData?.talanganTotalPengajuan) > 0
			? Number(formData.talanganTotalPengajuan)
			: Number(formData?.t2KeberangkatanNominal) || curKeberangkatan || 0;

	const t1Installments = talanganInstallments.filter(
		(i: any) => i.stage === "tahap_1",
	);
	const t2Installments = talanganInstallments.filter(
		(i: any) => i.stage === "tahap_2",
	);
	const t1Paid = t1Installments.reduce(
		(sum: number, i: any) => sum + (Number(i.nominalPaid) || 0),
		0,
	);
	const t2Paid = t2Installments.reduce(
		(sum: number, i: any) => sum + (Number(i.nominalPaid) || 0),
		0,
	);

	// Termin 3: lewat talangan (2 tahap) atau dibayar sendiri (mandiri / 1 tahap)
	const isTahap1Lunas = kontrakDitalangi
		? (totalTahap1Nominal > 0 && t1Paid >= totalTahap1Nominal) ||
			Boolean(formData?.t1InterviewStatus)
		: hasMandiriInterviewDoc;

	const isTahap2Lunas =
		formData?.metodePembayaran === "dana_talangan"
			? (totalTahap2Nominal > 0 && t2Paid >= totalTahap2Nominal) ||
				hasT2KeberangkatanDoc
			: hasMandiriKeberangkatanDoc;

	const isInterviewLunas = isTahap1Lunas;
	const isKeberangkatanLunas = isTahap2Lunas;

	return {
		totalBiaya,
		curRegistrasi,
		curSemestersTotal,
		curSemesterPerSem,
		curInterview,
		curKeberangkatan,
		sisaAlokasi,
		isMatched,
		semestersLunasCount,
		hasAdminTalanganDoc,
		hasToeicDoc,
		hasPasporDoc,
		hasRumahJuangDoc,
		isRegistrasiLunas,
		isSemesterAllLunas,
		semesterDitalangi,
		t1SemesterNominal,
		t1InterviewNominal,
		totalTahap1Nominal,
		totalTahap2Nominal,
		t1Installments,
		t2Installments,
		t1Paid,
		t2Paid,
		isTahap1Lunas,
		isTahap2Lunas,
		isInterviewLunas,
		isKeberangkatanLunas,
	};
}
