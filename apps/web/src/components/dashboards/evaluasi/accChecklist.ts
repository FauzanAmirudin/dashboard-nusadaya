import { calculateYearFromCohort } from "@/lib/cohort-generator";
import {
	type CrmRules,
	calculateCrmChecklist,
	getFinancePaymentStatus,
	getInternshipProgress,
	ODS_TOTAL,
} from "@/utils/panel-logic";
import {
	calculateOverallStatus,
	calculateProgressStatus,
	type PanelStatusType,
} from "@/utils/status";

// Checklist Helpers for Division Progress (matching /dashboard/students)
export const getPmbChecklist = (pmb: any) => {
	const items = [
		{
			name: "Formulir Masuk",
			done: Boolean(pmb?.formReceived),
			category: "Utama",
		},
		{
			name: "Input Data Awal",
			done: Boolean(pmb?.dataInputted),
			category: "Utama",
		},
		{
			name: "Follow Up Awal",
			done: Boolean(pmb?.initialFollowUp),
			category: "Utama",
		},
		{
			name: "Pas Foto (Standar Visa / Formal)",
			done: Boolean(pmb?.pasFoto),
			category: "Utama",
		},
		{ name: "KTP", done: Boolean(pmb?.docKtp), category: "Dokumen" },
		{
			name: "Kartu Keluarga (KK)",
			done: Boolean(pmb?.docKk),
			category: "Dokumen",
		},
		{
			name: "Curriculum Vitae (CV)",
			done: Boolean(pmb?.docCv),
			category: "Dokumen",
		},
		{
			name: "Ijazah Terakhir",
			done: Boolean(pmb?.docIjazah),
			category: "Dokumen",
		},
		{
			name: "Transkrip Nilai",
			done: Boolean(pmb?.docTranskrip),
			category: "Dokumen",
		},
		{
			name: "Paspor Halaman Depan",
			done: Boolean(pmb?.docPassportDepan),
			category: "Dokumen",
		},
		{
			name: "Paspor Halaman Visa",
			done: Boolean(pmb?.docPassportVisa),
			category: "Dokumen",
		},
		{ name: "Surat SKBM", done: Boolean(pmb?.docSkbm), category: "Dokumen" },
		{
			name: "Pre-Medical Check Up",
			done: Boolean(pmb?.docPreMcu),
			category: "Dokumen",
		},
		{
			name: "Service Level Agreement (SLA)",
			done: Boolean(pmb?.docSla),
			category: "Dokumen",
		},
		{
			name: "Sertifikasi Bahasa",
			done: Boolean(pmb?.docSertifikasiBahasa),
			category: "Dokumen",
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

// Satu definisi checklist CRM (16 indikator + aturan Pengaturan) yang sama
// dengan panel detail & API
export const getCrmChecklist = (crm: any, rules?: CrmRules) => {
	const result = calculateCrmChecklist(crm, rules);
	return {
		items: result.items,
		completed: result.completedCount,
		total: result.totalChecks,
		isDone: result.isAllChecksDone,
	};
};

// Dosen & PA berada di bawah Akademik, tidak dihitung terpisah.
const getAcademicChecklist = (s: any) => {
	// AKD-146: 8 syarat ACC Akademik dari server (sama di semua halaman)
	const req = s.accRequirements;
	if (req) {
		return {
			completed: req.metCount as number,
			total: req.totalCount as number,
		};
	}
	const a = s.academic;
	const items = [
		{ name: "Input PDDIKTI", done: Boolean(a?.pddiktiInput) },
		{ name: "Lulus UTS", done: Boolean(a?.utsPassed) },
		{ name: "Lulus UAS", done: Boolean(a?.uasPassed) },
		{ name: "Attitude Baik", done: Boolean(a?.attitudeIndicator) },
		{ name: "Tugas Selesai", done: Boolean(a?.assignmentsCompleted) },
		{ name: "Komunikasi Akademik", done: Boolean(a?.academicCommunication) },
		{
			name: "Asesmen Pra-keberangkatan",
			done: Boolean(a?.assessmentCompleted),
		},
		{
			name: "Pendampingan Akademik (PA)",
			done: Boolean(
				s.pa?.counselingDone && s.pa?.mentalStable && s.pa?.disciplineGood,
			),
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

const getFinanceChecklist = (fin: any, destCountry?: string | null) => {
	const { isTalangan, isSemesterDone, isInterviewDone, isKeberangkatanDone } =
		getFinancePaymentStatus(fin);
	const semesterDitalangi = isTalangan && Boolean(fin?.t1SemesterStatus);

	const penempatanLabel = (destCountry || "").toLowerCase().includes("malaysia")
		? "Penempatan Magang D3 Malaysia / Keberangkatan"
		: "Penempatan Magang Taiwan / Keberangkatan";

	const items = [
		{
			name: "Registrasi / Pendaftaran",
			done: Boolean(fin?.registrasiStatus || fin?.registrationPaid),
		},
		{
			name: semesterDitalangi
				? "Cicilan Biaya Pendidikan Semester 1 (Talangan)"
				: "Cicilan Biaya Pendidikan Semester 1",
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

// Satu sumber progres Magang (syarat ACC siap berangkat), sama dengan Panel Magang
export const getInternshipChecklist = (s: any) =>
	getInternshipProgress(
		s?.internship,
		Boolean(s?.pmb?.isGapYear),
		s?.student?.destinationCountry ?? s?.destinationCountry,
	);

// Academic Year Helper
export function getAcademicYear(student: any) {
	if (student?.academicYear) return student.academicYear;
	if (student?.cohort && !Number.isNaN(Number(student.cohort))) {
		const startYear = calculateYearFromCohort(Number(student.cohort));
		return `${startYear}/${startYear + 1}`;
	}
	return student?.period || "-";
}

// Progres ACC 5 divisi
export const getStudentAccDetails = (s: any, rules?: CrmRules) => {
	const pmbCl = getPmbChecklist(s.pmb);
	const crmCl = getCrmChecklist(s.crm, rules);
	const finCl = getFinanceChecklist(s.finance, s.student?.destinationCountry);
	const acadCl = getAcademicChecklist(s);
	const internCl = getInternshipChecklist(s);

	const modules: Array<{
		key: string;
		name: string;
		shortCode: string;
		isAcc: boolean;
		completed: number;
		total: number;
		status: PanelStatusType;
	}> = [
		{
			key: "pmb",
			name: "PMB",
			shortCode: "P",
			isAcc: Boolean(s.pmb?.isAcc),
			completed: pmbCl.completed,
			total: pmbCl.total,
			status: calculateProgressStatus(
				pmbCl.completed,
				pmbCl.total,
				s.pmb?.isAcc,
			),
		},
		{
			key: "crm",
			name: "CRM",
			shortCode: "C",
			isAcc: Boolean(s.crm?.isAcc),
			completed: crmCl.completed,
			total: crmCl.total,
			status: calculateProgressStatus(
				crmCl.completed,
				crmCl.total,
				s.crm?.isAcc,
			),
		},
		{
			key: "finance",
			name: "Finance",
			shortCode: "F",
			isAcc: Boolean(s.finance?.isAcc),
			completed: finCl.completed,
			total: finCl.total,
			status: calculateProgressStatus(
				finCl.completed,
				finCl.total,
				s.finance?.isAcc,
			),
		},
		{
			key: "academic",
			name: "Akademik",
			shortCode: "A",
			isAcc: Boolean(s.academic?.isAcc),
			completed: acadCl.completed,
			total: acadCl.total,
			status: calculateProgressStatus(
				acadCl.completed,
				acadCl.total,
				s.academic?.isAcc,
			),
		},
		{
			key: "internship",
			name: "Magang",
			shortCode: "M",
			isAcc: Boolean(s.internship?.isAcc),
			completed: internCl.completed,
			total: internCl.total,
			status: calculateProgressStatus(
				internCl.completed,
				internCl.total,
				s.internship?.isAcc,
			),
		},
	];

	const accCount = modules.filter((m) => m.isAcc).length;
	const overallStatus = calculateOverallStatus(modules);

	return {
		modules,
		accCount,
		isAllAcc: accCount === modules.length,
		overallStatus,
	};
};

/** Jumlah mahasiswa per kondisi; totalnya selalu sama dengan jumlah mahasiswa. */
export function hitungKondisi(statuses: PanelStatusType[]) {
	const n = { ACC: 0, AMAN: 0, PROSES: 0, BUTUH_PERHATIAN: 0 };
	for (const s of statuses) n[s]++;
	return n;
}
