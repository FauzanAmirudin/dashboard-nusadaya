export type StudentData = {
	student: {
		id: number;
		nim: string;
		name: string;
		nickname?: string | null;
		cohort: number;
		academicYear?: string | null;
		period?: string | null;
		program: string;
		subProgram?: string | null;
		destinationCountry?: string | null;
		phone?: string;
		overallStatus: string | null;
		studentStatus?: string | null;
		profilePhotoUrl?: string | null;
		paId?: number | null;
		rombel?: string | null;
	};
	pmb: any | null;
	crm: any | null;
	finance: any | null;
	academic: any | null;
	pa: any | null;
	internship: any | null;
	decision: {
		isApprovedByDirector: boolean | null;
		evaluatorDecision?: string | null;
		departureDate?: string | null;
		notes?: string | null;
	} | null;
	courseGrades?: Array<{
		id: number | string;
		isAcc?: boolean;
		attendancePresent?: number;
		totalMeetings?: number;
		grade?: string;
	}>;
};

// WhatsApp Link Helper
export function formatWhatsAppUrl(phone: string | null | undefined) {
	if (!phone) return null;
	const clean = phone.replace(/[^0-9]/g, "");
	if (!clean) return null;
	const formatted = clean.startsWith("0") ? `62${clean.slice(1)}` : clean;
	return `https://wa.me/${formatted}`;
}

// Checklist per divisi untuk tampilan divisi (PMB & CRM: lihat evaluasi/accChecklist)
export const getAcademicChecklist = (s: any) => {
	// AKD-146: 8 syarat ACC Akademik dari server (sama di semua halaman)
	if (s.accRequirements) {
		const req = s.accRequirements;
		const items = (req.items as any[])
			.filter((i: any) => i.applicable)
			.map((i: any): { name: string; done: boolean } => ({
				name: i.label,
				done: i.met,
			}));
		const total = s.academic?.attendanceTotal || 0;
		const present = s.academic?.attendancePresent || 0;
		return {
			items,
			completed: req.metCount,
			total: req.totalCount,
			isDone: req.allMet,
			attendancePct: total > 0 ? Math.round((present / total) * 100) : 0,
		};
	}
	let totalPertemuan = 0;
	let totalHadir = 0;
	let allGradesValid = false;
	if (s.courseGrades && s.courseGrades.length > 0) {
		s.courseGrades.forEach((c: any) => {
			totalPertemuan += c.totalMeetings || 16;
			totalHadir += c.attendancePresent || 0;
		});
		allGradesValid = s.courseGrades.every(
			(c: any) => c.grade && c.grade !== "E" && c.isAcc,
		);
	}
	const attendancePct =
		totalPertemuan > 0 ? Math.round((totalHadir / totalPertemuan) * 100) : 0;
	const isAttendancePassed = attendancePct >= 80;

	const items = [
		{ name: "Presensi Kuliah (Min 80%)", done: isAttendancePassed },
		{ name: "Nilai Mata Kuliah & UTS/UAS", done: allGradesValid },
		{
			name: "Bimbingan Studi Dosen",
			done: Boolean(s.academic?.studyGuidanceDone),
		},
		{
			name: "Uji Kompetensi Dasar",
			done: Boolean(s.academic?.competencyTestPassed),
		},
		{
			name: "Kelengkapan Modul Praktik",
			done: Boolean(s.academic?.practicumCompleted),
		},
		{ name: "KRS Disetujui", done: Boolean(s.academic?.krsApproved) },
		{ name: "KHS Semester Final", done: Boolean(s.academic?.khsFinalized) },
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
		attendancePct,
	};
};

export const getFinanceChecklist = (fin: any) => {
	const isTalangan = fin?.metodePembayaran === "dana_talangan";
	const isSemesterDone = isTalangan
		? Boolean(fin?.t1SemesterStatus || fin?.mandiriSemesterStatus)
		: Boolean(fin?.mandiriSemesterStatus);
	const isInterviewDone = isTalangan
		? Boolean(fin?.t1InterviewStatus)
		: Boolean(fin?.mandiriInterviewStatus);
	const isKeberangkatanDone = isTalangan
		? Boolean(fin?.t2KeberangkatanStatus)
		: Boolean(fin?.mandiriKeberangkatanStatus);

	const items = [
		{
			name: "Registrasi / Pendaftaran",
			done: Boolean(fin?.registrasiStatus || fin?.registrationPaid),
		},
		{
			name: isTalangan
				? "Perkuliahan Semester (Talangan)"
				: "Perkuliahan 6 Semester",
			done: isSemesterDone,
		},
		{
			name: isTalangan ? "Interview Magang (Tahap 1)" : "Interview Magang",
			done: isInterviewDone,
		},
		{
			name: isTalangan ? "Keberangkatan (Tahap 2)" : "Keberangkatan",
			done: isKeberangkatanDone,
		},
		{
			name: "Biaya Sertifikasi Bahasa (TOEIC)",
			done: Boolean(fin?.toeicStatus),
		},
		{ name: "Biaya Paspor & Dokumen", done: Boolean(fin?.pasporStatus) },
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
	};
};

export const getInternshipChecklist = (internship: any) => {
	const items = [
		{ name: "Paspor Siap", done: Boolean(internship?.passportReady) },
		{ name: "Visa Disetujui", done: Boolean(internship?.visaReady) },
		{ name: "Medical Check Up (MCU)", done: Boolean(internship?.mcuReady) },
		{ name: "Tiket Keberangkatan", done: Boolean(internship?.ticketReady) },
		{
			name: "Letter of Acceptance (LoA)",
			done: Boolean(internship?.loaConfirmed),
		},
		{
			name: "Kontrak Kerja Industri",
			done: Boolean(internship?.contractReady),
		},
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
	};
};

export const getPaChecklist = (pa: any) => {
	const items = [
		{ name: "Konseling Selesai", done: Boolean(pa?.counselingDone) },
		{ name: "Mental Stabil", done: Boolean(pa?.mentalStable) },
		{ name: "Disiplin Baik", done: Boolean(pa?.disciplineGood) },
	];
	const completed = items.filter((i) => i.done).length;
	return {
		items,
		completed,
		total: items.length,
		isDone: completed === items.length,
	};
};
