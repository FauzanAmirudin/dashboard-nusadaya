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

	if (isTalangan) {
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

		const t1SemesterNominal = finance.t1SemesterNominalTotal || 0;
		const t1InterviewNominal = finance.t1InterviewNominal || 0;
		const totalTahap1Nominal = t1SemesterNominal + t1InterviewNominal;
		const totalTahap2Nominal = finance.t2KeberangkatanNominal || 0;

		const adminTalaganStatus = Boolean(finance.adminTalaganStatus);
		const t1Status = Boolean(
			finance.t1InterviewStatus ||
				finance.t1SemesterStatus ||
				(totalTahap1Nominal > 0 && t1Paid >= totalTahap1Nominal),
		);
		const t2Status = Boolean(
			finance.t2KeberangkatanStatus ||
				(totalTahap2Nominal > 0 && t2Paid >= totalTahap2Nominal),
		);

		if (adminTalaganStatus) {
			totalTerbayar += finance.adminTalaganNominal || 0;
		}

		if (t1Status) {
			totalTerbayar += Math.max(totalTahap1Nominal, t1Paid);
		} else {
			totalTerbayar += t1Paid;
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
				key: "admin_talangan",
				label: "2. Administrasi Talangan",
				desc: "Biaya administrasi perjanjian notaris & lembaga keuangan",
				status: adminTalaganStatus,
				paidDate: finance.adminTalaganPaidDate,
				nominal: finance.adminTalaganNominal || 0,
				paidNominal: adminTalaganStatus ? finance.adminTalaganNominal || 0 : 0,
				badge: "Biaya Admin",
			},
			{
				key: "tahap_1",
				label: "3. Dana Talangan Tahap 1",
				desc: "Plafon biaya perkuliahan semester & interview magang ditalangi",
				status: t1Status,
				paidDate: finance.t1InterviewPaidDate || finance.t1SemesterPaidDate,
				nominal: totalTahap1Nominal,
				paidNominal: t1Paid,
				badge: "Talangan Tahap 1",
			},
			{
				key: "tahap_2",
				label: "4. Dana Talangan Tahap 2",
				desc: "Plafon biaya visa, tiket penerbangan & keberangkatan magang",
				status: t2Status,
				paidDate: finance.t2KeberangkatanPaidDate,
				nominal: totalTahap2Nominal,
				paidNominal: t2Paid,
				badge: "Talangan Tahap 2",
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

		let semPaid = 0;
		for (const sem of semesters || []) {
			for (const ins of sem.installments || []) {
				semPaid += ins.nominalPaid || 0;
			}
		}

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
		semesterStatus: isTalangan
			? Boolean(finance.t1SemesterStatus)
			: Boolean(finance.mandiriSemesterStatus),
		interviewStatus: isTalangan
			? Boolean(finance.t1InterviewStatus)
			: Boolean(finance.mandiriInterviewStatus),
		keberangkatanStatus: isTalangan
			? Boolean(finance.t2KeberangkatanStatus)
			: Boolean(finance.mandiriKeberangkatanStatus),
		adminTalaganStatus: Boolean(finance.adminTalaganStatus),
	};
}
