import { getFinancePaidFlags } from "./finance-acc-requirements";

export function computeFinanceProgress(
	finance: any,
	semesters: any[] = [],
	talanganInstallments: any[] = [],
) {
	if (!finance) {
		return {
			isAcc: false,
			accAt: null,
			status: "PERLU_PERHATIAN",
			completedPartitions: 0,
			totalPartitions: 4,
			progressPercent: 0,
			totalBiayaPendidikan: 0,
			totalTerbayar: 0,
			sisaTagihan: 0,
			nominalPercent: 0,
			metodePembayaran: "mandiri",
			items: [],
			completedItems: 0,
			totalItems: 4,
			registrasiStatus: false,
			semesterStatus: false,
			interviewStatus: false,
			keberangkatanStatus: false,
			adminTalaganStatus: false,
		};
	}

	const isTalangan = finance.metodePembayaran === "dana_talangan";
	const totalBiayaPendidikan = finance.totalBiayaPendidikan || 0;
	const registrasiStatus = Boolean(finance.registrasiStatus);

	let items: Array<{
		key: string;
		label: string;
		desc: string;
		status: boolean;
		paidDate?: string | Date | null;
		nominal: number;
		paidNominal?: number;
		badge: string;
	}> = [];

	let totalTerbayar = 0;
	if (registrasiStatus) {
		totalTerbayar += finance.registrasiNominal || 0;
	}

	const lunas = getFinancePaidFlags(finance);
	const semPaid = (semesters || [])
		.flatMap((s: any) => s.installments || [])
		.reduce((sum: number, i: any) => sum + (i.nominalPaid || 0), 0);

	if (isTalangan) {
		// Semester 1 dan (untuk talangan 1 tahap) kontrak tetap dibayar sendiri,
		// kecuali semester 1 dialihkan Finance ke talangan.
		const isSatuTahap = finance.talanganTipe === "1_tahap";
		const semesterDitalangi = Boolean(finance.t1SemesterStatus);
		const t1PaidFromInstallments = (talanganInstallments || [])
			.filter((ti: any) => ti.stage === "tahap_1")
			.reduce((sum: number, ti: any) => sum + (ti.nominalPaid || 0), 0);
		const t1Paid = Math.max(
			finance.t1SemesterNominalDibayar || 0,
			t1PaidFromInstallments,
		);

		const t2PaidFromInstallments = (talanganInstallments || [])
			.filter((ti: any) => ti.stage === "tahap_2")
			.reduce((sum: number, ti: any) => sum + (ti.nominalPaid || 0), 0);
		const t2Paid = t2PaidFromInstallments;

		const t1SemesterNominal = semesterDitalangi
			? finance.t1SemesterNominalTotal || 0
			: 0;
		const t1InterviewNominal = finance.t1InterviewNominal || 0;
		const totalTahap1Nominal = t1SemesterNominal + t1InterviewNominal;
		const totalTahap2Nominal = finance.t2KeberangkatanNominal || 0;

		const adminTalaganStatus = Boolean(finance.adminTalaganStatus);
		const t1Status = Boolean(
			finance.t1InterviewStatus ||
				(totalTahap1Nominal > 0 && t1Paid >= totalTahap1Nominal),
		);
		const t2Status = Boolean(
			finance.t2KeberangkatanStatus ||
				(totalTahap2Nominal > 0 && t2Paid >= totalTahap2Nominal),
		);

		if (adminTalaganStatus) {
			totalTerbayar += finance.adminTalaganNominal || 0;
		}

		if (!semesterDitalangi) {
			totalTerbayar += lunas.semester
				? Math.max(finance.mandiriSemesterNominal || 0, semPaid)
				: semPaid;
		}
		if (isSatuTahap) {
			if (lunas.interview)
				totalTerbayar += finance.mandiriInterviewNominal || 0;
		} else {
			totalTerbayar += t1Status ? Math.max(totalTahap1Nominal, t1Paid) : t1Paid;
		}

		if (t2Status) {
			totalTerbayar += Math.max(totalTahap2Nominal, t2Paid);
		} else {
			totalTerbayar += t2Paid;
		}

		items = [
			{
				key: "registrasi",
				label: "1. Registrasi Awal",
				desc: "Pembayaran biaya registrasi awal masuk kuliah",
				status: registrasiStatus,
				paidDate: finance.registrasiPaidDate,
				nominal: finance.registrasiNominal || 0,
				paidNominal: registrasiStatus ? finance.registrasiNominal || 0 : 0,
				badge: "Partisi 1",
			},
			{
				key: "semester",
				label: "2. Cicilan Biaya Pendidikan Semester 1",
				desc: semesterDitalangi
					? "Dialihkan ke dana talangan"
					: "Dibayar sendiri, bisa dicicil",
				status: lunas.semester,
				paidDate: finance.mandiriSemesterPaidDate,
				nominal: semesterDitalangi
					? finance.t1SemesterNominalTotal || 0
					: finance.mandiriSemesterNominal || 0,
				paidNominal: semPaid,
				badge: semesterDitalangi ? "Ditalangi" : "Partisi 2",
			},
			isSatuTahap
				? {
						key: "interview",
						label: "3. Kontrak Magang / Suhan",
						desc: "Dibayar sendiri",
						status: lunas.interview,
						paidDate: finance.mandiriInterviewPaidDate,
						nominal: finance.mandiriInterviewNominal || 0,
						paidNominal: lunas.interview
							? finance.mandiriInterviewNominal || 0
							: 0,
						badge: "Partisi 3",
					}
				: {
						key: "tahap_1",
						label: "3. Dana Talangan Tahap 1",
						desc: "Kontrak magang / Suhan ditalangi",
						status: t1Status,
						paidDate: finance.t1InterviewPaidDate,
						nominal: totalTahap1Nominal,
						paidNominal: t1Paid,
						badge: "Talangan Tahap 1",
					},
			{
				key: "tahap_2",
				label: isSatuTahap
					? "4. Dana Talangan Keberangkatan"
					: "4. Dana Talangan Tahap 2",
				desc: "Plafon biaya visa, tiket penerbangan & keberangkatan magang",
				status: t2Status,
				paidDate: finance.t2KeberangkatanPaidDate,
				nominal: totalTahap2Nominal,
				paidNominal: t2Paid,
				badge: isSatuTahap ? "Talangan" : "Talangan Tahap 2",
			},
			{
				key: "admin_talangan",
				label: "5. Administrasi Talangan",
				desc: "Biaya administrasi perjanjian notaris & lembaga keuangan",
				status: adminTalaganStatus,
				paidDate: finance.adminTalaganPaidDate,
				nominal: finance.adminTalaganNominal || 0,
				paidNominal: adminTalaganStatus ? finance.adminTalaganNominal || 0 : 0,
				badge: "Biaya Admin",
			},
		];
	} else {
		// Mandiri: 4 Partisi
		const semestersLunasCount = (semesters || []).filter(
			(s: any) =>
				((s.installments || []).reduce(
					(sum: number, i: any) => sum + (i.nominalPaid || 0),
					0,
				) >= (s.totalBilled || 0) &&
					(s.totalBilled || 0) > 0) ||
				s.isTalangan,
		).length;

		const semesterStatus = Boolean(
			finance.mandiriSemesterStatus || semestersLunasCount === 6,
		);
		const interviewStatus = Boolean(finance.mandiriInterviewStatus);
		const keberangkatanStatus = Boolean(finance.mandiriKeberangkatanStatus);

		if (semesterStatus) {
			totalTerbayar += Math.max(finance.mandiriSemesterNominal || 0, semPaid);
		} else {
			totalTerbayar += semPaid;
		}

		if (interviewStatus) {
			totalTerbayar += finance.mandiriInterviewNominal || 0;
		}

		if (keberangkatanStatus) {
			totalTerbayar += finance.mandiriKeberangkatanNominal || 0;
		}

		items = [
			{
				key: "registrasi",
				label: "1. Registrasi Awal",
				desc: "Pembayaran biaya registrasi awal masuk kuliah",
				status: registrasiStatus,
				paidDate: finance.registrasiPaidDate,
				nominal: finance.registrasiNominal || 0,
				paidNominal: registrasiStatus ? finance.registrasiNominal || 0 : 0,
				badge: "Partisi 1",
			},
			{
				key: "semester",
				label: "2. Perkuliahan 6 Semester",
				desc: "Biaya perkuliahan semester 1 s.d semester 6",
				status: semesterStatus,
				paidDate: finance.mandiriSemesterPaidDate,
				nominal: finance.mandiriSemesterNominal || 0,
				paidNominal: semPaid,
				badge: `${semestersLunasCount}/6 Semester`,
			},
			{
				key: "interview",
				label: "3. Biaya Interview Magang",
				desc: "Biaya pelaksanaan wawancara kerja magang luar negeri",
				status: interviewStatus,
				paidDate: finance.mandiriInterviewPaidDate,
				nominal: finance.mandiriInterviewNominal || 0,
				paidNominal: interviewStatus ? finance.mandiriInterviewNominal || 0 : 0,
				badge: "Partisi 3",
			},
			{
				key: "keberangkatan",
				label: "4. Biaya Keberangkatan",
				desc: "Biaya visa kerja, asuransi & tiket penerbangan ke negara tujuan",
				status: keberangkatanStatus,
				paidDate: finance.mandiriKeberangkatanPaidDate,
				nominal: finance.mandiriKeberangkatanNominal || 0,
				paidNominal: keberangkatanStatus
					? finance.mandiriKeberangkatanNominal || 0
					: 0,
				badge: "Partisi 4",
			},
		];
	}

	const completedItems = items.filter((i) => i.status).length;
	const totalItems = items.length;
	const progressPercent =
		totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

	const sisaTagihan = Math.max(0, totalBiayaPendidikan - totalTerbayar);
	const nominalPercent =
		totalBiayaPendidikan > 0
			? Math.min(100, Math.round((totalTerbayar / totalBiayaPendidikan) * 100))
			: 0;

	return {
		isAcc: Boolean(finance.isAcc),
		accAt: finance.accAt,
		status: finance.status || "PERLU_PERHATIAN",
		completedPartitions: completedItems,
		totalPartitions: totalItems,
		completedItems,
		totalItems,
		progressPercent,
		totalBiayaPendidikan,
		totalTerbayar,
		sisaTagihan,
		nominalPercent,
		metodePembayaran: finance.metodePembayaran || "mandiri",
		items,
		registrasiStatus,
		semesterStatus: lunas.semester,
		interviewStatus: lunas.interview,
		keberangkatanStatus: lunas.keberangkatan,
		adminTalaganStatus: Boolean(finance.adminTalaganStatus),
	};
}
