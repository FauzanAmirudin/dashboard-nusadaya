import { getFinancePaymentStatus } from "@/utils/panel-logic";

interface HitungKeuanganInput {
	finState: any;
	formData: any;
	semesters: any[];
	talanganInstallments: any[];
}

/** Hitungan murni Tab Keuangan: partisi biaya, status lunas, dan total talangan. */
export function hitungKeuangan({
	finState,
	formData,
	semesters,
	talanganInstallments,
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
	// Lunas hanya dari tanda yang tersimpan, bukan dari ada tidaknya berkas bukti:
	// server memakai tanda yang sama untuk ACC.
	const {
		isTalangan,
		kontrakDitalangi,
		isInterviewDone: isInterviewLunas,
		isKeberangkatanDone: isKeberangkatanLunas,
	} = getFinancePaymentStatus(formData);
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

	const isRegistrasiLunas = Boolean(formData?.registrasiStatus);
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
		isInterviewLunas,
		isKeberangkatanLunas,
	};
}
