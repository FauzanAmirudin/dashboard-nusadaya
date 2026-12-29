export function formatRupiah(num: number): string {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		minimumFractionDigits: 0,
		maximumFractionDigits: 0,
	}).format(num || 0);
}

/** Hitung total uang masuk riil yang sudah dibayarkan oleh seorang mahasiswa */
export function calculateTotalPaidStudent(s: any): number {
	let total = 0;
	const fin = s.finance;
	if (!fin) return 0;

	// 1. Registrasi Awal
	if (fin.registrasiStatus || fin.registrationPaid) {
		total += Number(fin.registrasiNominal) || 0;
	}

	// 2. Pembayaran Semester (Mandiri)
	if (s.financeInstallments && s.financeInstallments.length > 0) {
		for (const inst of s.financeInstallments) {
			total += Number(inst.nominalPaid) || 0;
		}
	} else if (fin.mandiriSemesterStatus && fin.mandiriSemesterNominal) {
		total += Number(fin.mandiriSemesterNominal) || 0;
	}

	// 3. Pembayaran Cicilan Dana Talangan (Tahap 1 & Tahap 2)
	let hasTalanganInstallments = false;
	if (
		s.financeTalanganInstallments &&
		s.financeTalanganInstallments.length > 0
	) {
		for (const inst of s.financeTalanganInstallments) {
			total += Number(inst.nominalPaid) || 0;
			hasTalanganInstallments = true;
		}
	}

	if (!hasTalanganInstallments) {
		if (fin.t1SemesterNominalDibayar) {
			total += Number(fin.t1SemesterNominalDibayar) || 0;
		}
		// Interview Magang
		if (fin.mandiriInterviewStatus) {
			total += Number(fin.mandiriInterviewNominal) || 0;
		} else if (fin.t1InterviewStatus) {
			total += Number(fin.t1InterviewNominal) || 0;
		}
		// Keberangkatan
		if (fin.mandiriKeberangkatanStatus) {
			total += Number(fin.mandiriKeberangkatanNominal) || 0;
		} else if (fin.t2KeberangkatanStatus) {
			total += Number(fin.t2KeberangkatanNominal) || 0;
		}
	} else {
		if (fin.metodePembayaran === "mandiri") {
			if (fin.mandiriInterviewStatus) {
				total += Number(fin.mandiriInterviewNominal) || 0;
			}
			if (fin.mandiriKeberangkatanStatus) {
				total += Number(fin.mandiriKeberangkatanNominal) || 0;
			}
		}
	}

	// 5. Biaya Administrasi Talangan
	if (fin.adminTalaganStatus) {
		total += Number(fin.adminTalaganNominal) || 0;
	}

	// 6. Biaya Tambahan Standar
	if (fin.toeicStatus) {
		total += Number(fin.toeicNominal) || 0;
	}
	if (fin.pasporStatus) {
		total += Number(fin.pasporNominal) || 0;
	}
	if (fin.rumahJuangStatus) {
		total += Number(fin.rumahJuangNominal) || 0;
	}

	// 7. Custom Fields
	if (s.financeCustomFields && s.financeCustomFields.length > 0) {
		for (const cf of s.financeCustomFields) {
			if (cf.status) {
				total += Number(cf.nominal) || 0;
			}
		}
	}

	return total;
}

/** Hitung timestamp aktivitas terbaru dari seorang mahasiswa */
export function getStudentLatestTimestamp(s: any): number {
	let latest = 0;

	const parseTime = (val: any): number => {
		if (!val) return 0;
		const t = new Date(val).getTime();
		return Number.isNaN(t) ? 0 : t;
	};

	// 1. Finance updated_at
	latest = Math.max(latest, parseTime(s.finance?.updatedAt));

	// 2. Student updated_at & created_at
	latest = Math.max(latest, parseTime(s.student?.updatedAt));
	latest = Math.max(latest, parseTime(s.student?.createdAt));

	// 3. Installments
	if (
		Array.isArray(s.financeInstallments) &&
		s.financeInstallments.length > 0
	) {
		for (const inst of s.financeInstallments) {
			latest = Math.max(
				latest,
				parseTime(inst.paymentDate),
				parseTime(inst.createdAt),
				parseTime(inst.updatedAt),
			);
		}
	}

	// 4. Semesters
	if (Array.isArray(s.financeSemesters) && s.financeSemesters.length > 0) {
		for (const sem of s.financeSemesters) {
			latest = Math.max(
				latest,
				parseTime(sem.updatedAt),
				parseTime(sem.createdAt),
			);
		}
	}

	// 5. Custom fields
	if (
		Array.isArray(s.financeCustomFields) &&
		s.financeCustomFields.length > 0
	) {
		for (const cf of s.financeCustomFields) {
			latest = Math.max(
				latest,
				parseTime(cf.updatedAt),
				parseTime(cf.createdAt),
			);
		}
	}

	// 6. Milestone paid dates
	if (s.finance) {
		latest = Math.max(
			latest,
			parseTime(s.finance.registrasiPaidDate),
			parseTime(s.finance.mandiriSemesterPaidDate),
			parseTime(s.finance.t1SemesterPaidDate),
			parseTime(s.finance.t2KeberangkatanPaidDate),
			parseTime(s.finance.toeicPaidDate),
			parseTime(s.finance.accAt),
		);
	}

	return latest;
}

export function formatWhatsAppUrl(phone: string | null | undefined) {
	if (!phone) return null;
	const clean = phone.replace(/[^0-9]/g, "");
	if (!clean) return null;
	const formatted = clean.startsWith("0") ? `62${clean.slice(1)}` : clean;
	return `https://wa.me/${formatted}`;
}

export function getFinanceChecklist(fin: any, destCountry?: string | null) {
	const isTalangan = fin?.metodePembayaran === "dana_talangan";
	const isSemesterDone = isTalangan
		? Boolean(fin?.t1SemesterStatus || fin?.mandiriSemesterStatus)
		: Boolean(fin?.mandiriSemesterStatus);
	const isInterviewDone = isTalangan
		? Boolean(fin?.t1InterviewStatus)
		: Boolean(
				fin?.kontrakMagangStatus ||
					fin?.suhanStatus ||
					fin?.mandiriInterviewStatus,
			);
	const isKeberangkatanDone = isTalangan
		? Boolean(fin?.t2KeberangkatanStatus)
		: Boolean(fin?.mandiriKeberangkatanStatus);

	const penempatanLabel = (destCountry || "").toLowerCase().includes("malaysia")
		? "Penempatan Magang D3 Malaysia / Keberangkatan"
		: "Penempatan Magang Taiwan / Keberangkatan";

	const items = [
		{
			name: "Registrasi / Pendaftaran",
			done: Boolean(fin?.registrasiStatus || fin?.registrationPaid),
		},
		{
			name: isTalangan
				? "Pembayaran SPP Semester 1 (Talangan)"
				: "Pembayaran SPP Semester 1",
			done: isSemesterDone,
		},
		{
			name: "Kontrak Magang / Suhan",
			done: isInterviewDone,
		},
		{
			name: penempatanLabel,
			done: isKeberangkatanDone,
		},
		{ name: "Biaya Sertifikasi Bahasa", done: Boolean(fin?.toeicStatus) },
		{ name: "Biaya Paspor & Dokumen", done: Boolean(fin?.pasporStatus) },
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
	};
}
