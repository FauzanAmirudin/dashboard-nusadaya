import { and, eq, isNull, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	academicData,
	academicDocuments,
	counselingLogs,
	courseGrades,
	courses,
	crmData,
	crmDocuments,
	crmLogs,
	departureAssessmentNotes,
	departureAssessments,
	entrepreneurshipRecords,
	finalDecision,
	financeCustomFields,
	financeData,
	financeDocuments,
	financeSemesterInstallments,
	financeSemesters,
	financeTalanganInstallments,
	internshipData,
	internshipDocuments,
	overseasProgramChecklists,
	paData,
	paDocuments,
	paHafalanSessions,
	paInterviewLogs,
	paStudentNotes,
	paTripartiteLogs,
	pmbData,
	pmbDocuments,
	pmbPaymentPlan,
	postInternshipDocs,
	students,
	users,
	vocabLogs,
} from "../db/schema";
import {
	cacheDel,
	cacheGet,
	cacheInvalidatePattern,
	cacheSet,
} from "../lib/cache";
import { computeCrmChecklist } from "../lib/crm-checklist";
import {
	buildMonthlyRecap,
	CRM_WAITING_MESSAGE,
	isCalendarDate,
	isFutureContentMonth,
	isHttpUrl,
	isSafeAttachmentLink,
	isValidContentYear,
	MONTH_NAMES,
	normalizeMonth,
} from "../lib/crm-content";
import { withCrmRow } from "../lib/crm-store";
import { getInternshipChecks } from "../lib/internship-rules";
import {
	invalidateMagangCaches,
	upsertInternshipFlags,
} from "../lib/magang-sync";
import { PMB_REQUIRED_DOC_FIELDS } from "../lib/pmb-acc-requirements";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import {
	getStudentKrsView,
	KrsError,
	saveStudentKrsSelection,
	submitStudentKrs,
} from "../modules/academic/krs.service";
import {
	listOwnRequests,
	StatusRequestError,
	submitStudentRequest,
} from "../modules/academic/student-status.service";
import { fileService } from "../modules/file/service/file.service";
import { invalidateCrmCaches } from "./student/crm";

function computeFinanceProgress(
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

export const mahasiswaRouter = new Elysia({ prefix: "/mahasiswa" })
	.derive(async ({ request, jwt, cookie: { auth } }: any) => {
		const authHeader = request.headers.get("authorization");
		let profile: any = null;
		if (authHeader?.startsWith("Bearer ")) {
			const token = authHeader.slice(7);
			profile = await jwt.verify(token);
		} else if (auth?.value) {
			profile = await jwt.verify(auth.value as string);
		}

		// Sandi awal wajib diganti dulu sebelum menu mahasiswa bisa dipakai (AKD-017)
		if (profile?.role !== "mahasiswa" || profile?.mustChangePassword) {
			return { user: null };
		}

		return {
			user: profile as {
				id: number;
				username: string;
				role: string;
				mustChangePassword?: boolean;
			},
		};
	})
	.get("/me", async ({ user, set }: any) => {
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const cacheKey = `cache:mahasiswa:${user.id}:me`;
		const cached = await cacheGet<any>(cacheKey);
		if (cached) {
			return { success: true, data: cached };
		}

		const studentData = await db.query.students.findFirst({
			where: eq(students.studentUserId, user.id),
			with: {
				pa: {
					columns: {
						fullName: true,
					},
				},
			},
		});
		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}

		const internshipRow = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentData.id),
		});

		const responseData = {
			...studentData,
			internship: internshipRow || null,
		};

		await cacheSet(cacheKey, responseData, 300);

		return { success: true, data: responseData };
	})
	.get("/progress", async ({ user, set }: any) => {
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const cacheKey = `cache:mahasiswa:${user.id}:progress`;
		const cached = await cacheGet<any>(cacheKey);
		if (cached) {
			return { success: true, data: cached };
		}

		const studentData = await db.query.students.findFirst({
			where: eq(students.studentUserId, user.id),
		});

		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}

		const [
			pmb,
			crm,
			finance,
			academic,
			pa,
			internship,
			decision,
			hafalanSessions,
		] = await Promise.all([
			db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, studentData.id),
			}),
			db.query.crmData.findFirst({
				where: eq(crmData.studentId, studentData.id),
			}),
			db.query.financeData.findFirst({
				where: eq(financeData.studentId, studentData.id),
			}),
			db.query.academicData.findFirst({
				where: eq(academicData.studentId, studentData.id),
			}),
			db.query.paData.findFirst({
				where: eq(paData.studentId, studentData.id),
			}),
			db.query.internshipData.findFirst({
				where: eq(internshipData.studentId, studentData.id),
			}),
			db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, studentData.id),
			}),
			db.query.paHafalanSessions.findMany({
				where: eq(paHafalanSessions.studentId, studentData.id),
			}),
		]);

		// Hitung Progress PMB (13 berkas wajib, sama dengan syarat ACC; opsional tidak dihitung)
		const pmbCompleted = PMB_REQUIRED_DOC_FIELDS.filter((k) =>
			Boolean((pmb as Record<string, unknown> | undefined)?.[k]),
		).length;
		const pmbTotal = PMB_REQUIRED_DOC_FIELDS.length;
		const pmbPercent = Math.round((pmbCompleted / pmbTotal) * 100);

		// Hitung Progress CRM: definisi sama dengan panel CRM (lib/crm-checklist)
		const crmChecklist = computeCrmChecklist(crm);
		const crmCompleted = crmChecklist.completed;
		const crmTotal = crmChecklist.total;
		const crmPercent = Math.round((crmCompleted / crmTotal) * 100);
		const crmPresent = crm?.practiceDaysPresent ?? 0;
		const crmDaysTotal = crm?.practiceDaysTotal ?? 0;
		const crmAttendancePercent =
			crmDaysTotal > 0
				? Math.min(Math.round((crmPresent / crmDaysTotal) * 100), 100)
				: 0;

		// Hitung Progress Finance (Partisi & Realisasi Pembayaran)
		const financeProgress = computeFinanceProgress(finance);

		// Hitung Progress Akademik (6 checklist dasar + GPA + Kehadiran)
		const academicChecklist = [
			academic?.pddiktiInput,
			academic?.utsPassed,
			academic?.uasPassed,
			academic?.assignmentsCompleted,
			academic?.attitudeIndicator,
			academic?.academicCommunication,
		];
		const academicCompleted = academicChecklist.filter(Boolean).length;
		const academicTotal = 6;
		const academicPercent = Math.round(
			(academicCompleted / academicTotal) * 100,
		);
		const academicPresent = academic?.attendancePresent ?? 0;
		const academicTotalDays = academic?.attendanceTotal ?? 0;
		const academicAttendancePercent =
			academicTotalDays > 0
				? Math.min(Math.round((academicPresent / academicTotalDays) * 100), 100)
				: 0;

		// Hitung Progress PA (3 checklist + Hafalan Vocab)
		const paChecklist = [
			pa?.counselingDone,
			pa?.mentalStable,
			pa?.disciplineGood,
		];
		const paCompleted = paChecklist.filter(Boolean).length;
		const paChecklistPercent = Math.round((paCompleted / 3) * 100);
		const totalVocabCount = (hafalanSessions || []).reduce(
			(sum: number, h: any) => sum + (h.vocabCount || 0),
			0,
		);
		const vocabTarget = pa?.vocabTarget || 500;
		const vocabPercent = Math.min(
			Math.round((totalVocabCount / vocabTarget) * 100),
			100,
		);

		// Progres Magang: definisi sama dengan syarat ACC (lib/internship-rules)
		const magangChecks = getInternshipChecks(
			internship,
			Boolean(pmb?.isGapYear),
			studentData.destinationCountry,
		);
		const percentOf = (part: { completed: number; total: number }) =>
			part.total > 0 ? Math.round((part.completed / part.total) * 100) : 0;

		const responseData = {
			pmb: {
				isAcc: pmb?.isAcc ?? false,
				status: pmb?.status,
				completedItems: pmbCompleted,
				totalItems: pmbTotal,
				progressPercent: pmbPercent,
			},
			crm: {
				isAcc: crm?.isAcc ?? false,
				status: crm?.status,
				completedItems: crmCompleted,
				totalItems: crmTotal,
				progressPercent: crmPercent,
				practiceAttendancePercent: crmAttendancePercent,
				practiceDaysPresent: crmPresent,
				practiceDaysTotal: crmDaysTotal,
			},
			finance: {
				isAcc: financeProgress.isAcc,
				status: financeProgress.status,
				progressPercent: financeProgress.progressPercent,
				completedPartitions: financeProgress.completedPartitions,
				totalPartitions: financeProgress.totalPartitions,
				totalBiayaPendidikan: financeProgress.totalBiayaPendidikan,
				totalTerbayar: financeProgress.totalTerbayar,
				sisaTagihan: financeProgress.sisaTagihan,
				nominalPercent: financeProgress.nominalPercent,
				metodePembayaran: financeProgress.metodePembayaran,
				registrasiStatus: financeProgress.registrasiStatus,
				semesterStatus: financeProgress.semesterStatus,
				interviewStatus: financeProgress.interviewStatus,
				keberangkatanStatus: financeProgress.keberangkatanStatus,
			},
			academic: {
				isAcc: academic?.isAcc ?? false,
				status: academic?.status,
				completedItems: academicCompleted,
				totalItems: academicTotal,
				progressPercent: academicPercent,
				gpa: academic?.gpa ? academic.gpa / 100 : 0,
				creditsCompleted: academic?.creditsCompleted ?? 0,
				attendancePercent: academicAttendancePercent,
			},
			pa: {
				isAcc: pa?.isAcc ?? false,
				status: pa?.status,
				completedItems: paCompleted,
				totalItems: 3,
				checklistPercent: paChecklistPercent,
				totalVocab: totalVocabCount,
				vocabTarget: vocabTarget,
				vocabPercent: vocabPercent,
			},
			internship: {
				isAcc: internship?.isAcc ?? false,
				status: internship?.status,
				praPasporCompleted: magangChecks.praPaspor.completed,
				praPasporTotal: magangChecks.praPaspor.total,
				praPasporPercent: percentOf(magangChecks.praPaspor),
				mainCompleted: magangChecks.dokumen.completed,
				mainTotal: magangChecks.dokumen.total,
				mainPercent: percentOf(magangChecks.dokumen),
			},
			finalDecision: {
				evaluatorDecision: decision?.evaluatorDecision,
				isApprovedByDirector: decision?.isApprovedByDirector,
				decidedAt: decision?.decidedAt,
				skDocumentUrl: decision?.skDocumentUrl,
			},
			evaluator: {
				evaluatorDecision: decision?.evaluatorDecision,
				isApprovedByDirector: decision?.isApprovedByDirector,
				decidedAt: decision?.decidedAt,
				skDocumentUrl: decision?.skDocumentUrl,
			},
			studentId: studentData.id,
		};

		await cacheSet(cacheKey, responseData, 30);

		return {
			success: true,
			data: responseData,
		};
	})
	.patch(
		"/profil",
		async ({ user, body, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const {
				phone,
				parentName,
				nik,
				nisn,
				birthPlace,
				birthDate,
				gender,
				address,
				schoolOrigin,
				parentJob,
				parentIncome,
				parentPhone,
			} = body;

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}

			await db
				.update(students)
				.set({
					phone,
					parentName,
					birthPlace,
					birthDate: birthDate ? new Date(birthDate) : undefined,
					gender,
					schoolOrigin,
					parentJob,
					parentIncome,
					parentPhone,
					updatedAt: new Date(),
				})
				.where(eq(students.id, studentData.id));

			await Promise.all([
				cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`),
				cacheDel(`cache:student:${studentData.id}`),
				cacheInvalidatePattern("cache:students:list:*"),
			]);

			return { success: true, message: "Profil berhasil diperbarui" };
		},
		{
			body: t.Object({
				phone: t.Optional(t.String()),
				parentName: t.Optional(t.String()),
				birthPlace: t.Optional(t.String()),
				birthDate: t.Optional(t.String()),
				gender: t.Optional(t.String()),
				schoolOrigin: t.Optional(t.String()),
				parentJob: t.Optional(t.String()),
				parentIncome: t.Optional(t.String()),
				parentPhone: t.Optional(t.String()),
			}),
		},
	)
	.post("/profil/photo", async ({ user, body, set }: any) => {
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const file = body.file as File;
		if (!file) {
			set.status = 400;
			return { success: false, message: "Tidak ada file yang diupload" };
		}

		const studentData = await db.query.students.findFirst({
			where: eq(students.studentUserId, user.id),
		});

		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}

		// Upload foto profil mahasiswa via FileService
		let fileUrl: string;
		try {
			const uploadResult = await fileService.uploadFile({
				file,
				studentId: studentData.id,
				category: "profile",
				panel: "mahasiswa",
				documentKey: "profile_photo",
				uploadedBy: user.id,
				visibility: "public",
			});
			fileUrl = `/files/${uploadResult.id}/download`;
		} catch (err) {
			const error = err as Error;
			set.status = 400;
			return { success: false, message: error.message };
		}

		await db
			.update(students)
			.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
			.where(eq(students.id, studentData.id));

		await db
			.update(users)
			.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
			.where(eq(users.id, user.id));

		await Promise.all([
			cacheInvalidatePattern(`cache:mahasiswa:*`),
			cacheDel(`cache:student:${studentData.id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return {
			success: true,
			message: "Foto profil berhasil diperbarui",
			url: fileUrl,
		};
	})
	.get("/panel/:panelKey", async ({ user, params, set }: any) => {
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		set.headers["cache-control"] = "no-store, no-cache, must-revalidate";

		const panelKey = params.panelKey;
		const cacheKey = `cache:mahasiswa:${user.id}:panel:${panelKey}`;
		const cached = await cacheGet<any>(cacheKey);
		if (cached) {
			return { success: true, data: cached };
		}

		const studentData = await db.query.students.findFirst({
			where: eq(students.studentUserId, user.id),
		});

		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Data mahasiswa tidak ditemukan" };
		}

		let data: any = null;

		if (panelKey === "pmb") {
			const [pmb, paymentPlan, documents] = await Promise.all([
				db.query.pmbData.findFirst({
					where: eq(pmbData.studentId, studentData.id),
				}),
				db.query.pmbPaymentPlan.findFirst({
					where: eq(pmbPaymentPlan.studentId, studentData.id),
				}),
				db.query.pmbDocuments.findMany({
					where: eq(pmbDocuments.studentId, studentData.id),
				}),
			]);

			data = {
				studentId: studentData.id,
				// 4 Checklist Utama
				formReceived: pmb?.formReceived ?? false,
				documentsComplete: pmb?.documentsComplete ?? false,
				dataInputted: pmb?.dataInputted ?? false,
				initialFollowUp: pmb?.initialFollowUp ?? false,
				pasFoto: pmb?.pasFoto ?? false,
				pasFotoMerah: pmb?.pasFotoMerah ?? false,
				pasFotoPutih: pmb?.pasFotoPutih ?? false,
				pasFotoBadan: pmb?.pasFotoBadan ?? false,
				pasFotoSenyum: pmb?.pasFotoSenyum ?? false,
				isGapYear: pmb?.isGapYear ?? false,
				notes: pmb?.notes ?? null,

				// 10 Checklist Dokumen Fisik Tambahan
				docKtp: pmb?.docKtp ?? false,
				docKk: pmb?.docKk ?? false,
				docCv: pmb?.docCv ?? false,
				docIjazah: pmb?.docIjazah ?? false,
				docTranskrip: pmb?.docTranskrip ?? false,
				docPassportDepan: pmb?.docPassportDepan ?? false,
				docPassportVisa: pmb?.docPassportVisa ?? false,
				docSkbm: pmb?.docSkbm ?? false,
				docPreMcu: pmb?.docPreMcu ?? false,
				docMcu: pmb?.docMcu ?? false,
				docBpjs: pmb?.docBpjs ?? false,
				docSla: pmb?.docSla ?? false,
				docSertifikasiBahasa: pmb?.docSertifikasiBahasa ?? false,

				// Fasilitas Rumah Juang
				rumahJuang: pmb?.rumahJuang ?? false,

				status: pmb?.status,
				isAcc: pmb?.isAcc,
				accAt: pmb?.accAt,

				// Akuisisi
				rekomendasi: pmb?.rekomendasi,
				timVisit: pmb?.timVisit,
				timSosialisasi: pmb?.timSosialisasi,
				roReferral: pmb?.roReferral,
				mitraSponsor: pmb?.mitraSponsor,
				koordinator: pmb?.koordinator,

				// Keuangan
				paymentPlan: paymentPlan
					? {
							totalBiaya: paymentPlan.totalBiaya,
							pendaftaranDp: paymentPlan.pendaftaranDp,
							totalDp: paymentPlan.totalDp,
							pembayaranAwalDp: paymentPlan.pembayaranAwalDp,
							statusDp: paymentPlan.statusDp,
							billingType: paymentPlan.billingType,
							billingNumber: paymentPlan.billingNumber,
							billingBankName: paymentPlan.billingBankName,
							billingAccountHolder: paymentPlan.billingAccountHolder,
							billingDueDate: paymentPlan.billingDueDate,
							janjiTahap2: paymentPlan.janjiTahap2,
							janjiTahap2Nominal: paymentPlan.janjiTahap2Nominal,
							janjiTahap2Notes: paymentPlan.janjiTahap2Notes,
							janjiTahap3: paymentPlan.janjiTahap3,
							janjiTahap3Nominal: paymentPlan.janjiTahap3Nominal,
							janjiTahap3Notes: paymentPlan.janjiTahap3Notes,
							pengajuanDanaTalangan: paymentPlan.pengajuanDanaTalangan,
						}
					: null,

				// Dokumen Digital PMB (Fee sharing sepenuhnya dirahasiakan)
				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),
			};
		} else if (panelKey === "crm") {
			const [crm, documents, logs] = await Promise.all([
				db.query.crmData.findFirst({
					where: eq(crmData.studentId, studentData.id),
				}),
				db.query.crmDocuments.findMany({
					where: eq(crmDocuments.studentId, studentData.id),
				}),
				db.query.crmLogs.findMany({
					where: and(
						eq(crmLogs.studentId, studentData.id),
						isNull(crmLogs.archivedAt),
					),
					orderBy: (crmLogs, { desc }) => [desc(crmLogs.createdAt)],
					limit: 10,
				}),
			]);

			data = {
				studentId: studentData.id,
				// Old & New Checklist
				odsActive: crm?.odsActive ?? false,
				studentMonitoring: crm?.studentMonitoring ?? false,
				parentFollowUp: crm?.parentFollowUp ?? false,
				isMonitoringParent: crm?.isMonitoringParent ?? false,
				isMonitoringIndustry: crm?.isMonitoringIndustry ?? false,
				isVocabComplete: crm?.isVocabComplete ?? false,
				hasStudyPermit: crm?.hasStudyPermit ?? false,
				isOdsReport: crm?.isOdsReport ?? false,
				isOds1Report: crm?.isOds1Report ?? false,
				isOds2Report: crm?.isOds2Report ?? false,
				isOds3Report: crm?.isOds3Report ?? false,
				isOds4Report: crm?.isOds4Report ?? false,
				isOds5Report: crm?.isOds5Report ?? false,
				odsDocumentation: crm?.odsDocumentation ?? false,
				isPrammagangReport: crm?.isPrammagangReport ?? false,
				isPrammagangDocumentation: crm?.isPrammagangDocumentation ?? false,

				// ODS & Pra-magang detail
				odsDetails: crm?.odsDetails ?? [],
				// Rekap video konten per bulan sejak data mahasiswa masuk sistem
				monthlyRecap: buildMonthlyRecap(
					crm?.monthlyVideos,
					studentData.createdAt,
				),
				pramagangStartDate: crm?.pramagangStartDate,
				pramagangEndDate: crm?.pramagangEndDate,
				pramagangIndustry: crm?.pramagangIndustry,
				pramagangVideoLink: crm?.pramagangVideoLink,
				pramagangVideoStatus: crm?.pramagangVideoStatus ?? "BELUM_DIUNGGAH",
				pramagangVideoNotes: crm?.pramagangVideoNotes,
				pramagangVideoSubmittedAt: crm?.pramagangVideoSubmittedAt,
				pramagangVideoReviewedAt: crm?.pramagangVideoReviewedAt,

				// Konten Bulanan (Segmen 10)
				isMonthlyVideo: crm?.isMonthlyVideo ?? false,
				monthlyVideoLink: crm?.monthlyVideoLink,
				monthlyVideoTitle: crm?.monthlyVideoTitle,
				monthlyVideoPlatform: crm?.monthlyVideoPlatform,
				monthlyVideoStatus: crm?.monthlyVideoStatus ?? "BELUM_DIUNGGAH",
				monthlyVideoNotes: crm?.monthlyVideoNotes,
				monthlyVideoSubmittedAt: crm?.monthlyVideoSubmittedAt,
				monthlyVideoReviewedAt: crm?.monthlyVideoReviewedAt,
				monthlyVideos: crm?.monthlyVideos ?? [],

				// Segmen 9: Tri Dharma Perguruan Tinggi (PKM & Penelitian)
				isTriDharma: crm?.isTriDharma ?? false,
				triDharmaDetails: crm?.triDharmaDetails ?? [],

				// Kehadiran & Kasus
				practiceAttendance: crm?.practiceAttendance ?? false,
				practiceDaysPresent: crm?.practiceDaysPresent ?? 0,
				practiceDaysTotal: crm?.practiceDaysTotal ?? 0,
				hasActiveCase: crm?.hasActiveCase ?? false,
				caseNotes: crm?.caseNotes,

				// Komunikasi Logs Ringkas
				logs: logs.map((l) => ({
					id: l.id,
					logType: l.logType,
					topic: l.topic,
					media: l.media,
					location: l.location,
					createdAt: l.createdAt,
				})),

				// Dokumen CRM
				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),

				status: crm?.status,
				isAcc: crm?.isAcc,
				accAt: crm?.accAt,
			};
		} else if (panelKey === "finance") {
			const [
				finance,
				documents,
				semesters,
				talanganInstallments,
				customFields,
			] = await Promise.all([
				db.query.financeData.findFirst({
					where: eq(financeData.studentId, studentData.id),
				}),
				db.query.financeDocuments.findMany({
					where: eq(financeDocuments.studentId, studentData.id),
				}),
				db.query.financeSemesters.findMany({
					where: eq(financeSemesters.studentId, studentData.id),
					with: {
						installments: true,
					},
					orderBy: (financeSemesters, { asc }) => [
						asc(financeSemesters.semesterNumber),
					],
				}),
				db.query.financeTalanganInstallments.findMany({
					where: eq(financeTalanganInstallments.studentId, studentData.id),
					orderBy: (financeTalanganInstallments, { asc }) => [
						asc(financeTalanganInstallments.installmentNumber),
					],
				}),
				db.query.financeCustomFields.findMany({
					where: eq(financeCustomFields.studentId, studentData.id),
				}),
			]);

			data = {
				studentId: studentData.id,
				// Plafon & Partisi Biaya Pendidikan
				totalBiayaPendidikan: finance?.totalBiayaPendidikan ?? 0,
				metodePembayaran: finance?.metodePembayaran ?? "mandiri",

				// 1. Registrasi Awal
				registrasiNominal: finance?.registrasiNominal ?? 0,
				registrasiStatus: finance?.registrasiStatus ?? false,
				registrasiPaidDate: finance?.registrasiPaidDate,
				registrasiBuktiBayarUrl: finance?.registrasiBuktiBayarUrl,

				// 2. Perkuliahan (Dana Mandiri / SPP Semester 1)
				mandiriSemesterNominal: finance?.mandiriSemesterNominal ?? 0,
				mandiriSemesterStatus: finance?.mandiriSemesterStatus ?? false,
				mandiriSemesterBuktiBayarUrl: finance?.mandiriSemesterBuktiBayarUrl,
				mandiriSemesterPaidDate: finance?.mandiriSemesterPaidDate,

				// 3. Termin 3: Kontrak Magang / Suhan
				kontrakMagangStatus:
					finance?.kontrakMagangStatus ??
					finance?.mandiriInterviewStatus ??
					false,
				kontrakMagangBuktiBayarUrl:
					finance?.kontrakMagangBuktiBayarUrl ??
					finance?.mandiriInterviewBuktiBayarUrl,
				kontrakMagangPaidDate:
					finance?.kontrakMagangPaidDate ?? finance?.mandiriInterviewPaidDate,
				suhanStatus: finance?.suhanStatus ?? false,
				suhanBuktiBayarUrl: finance?.suhanBuktiBayarUrl,
				suhanPaidDate: finance?.suhanPaidDate,
				mandiriInterviewNominal: finance?.mandiriInterviewNominal ?? 0,
				mandiriInterviewStatus: finance?.mandiriInterviewStatus ?? false,
				mandiriInterviewBuktiBayarUrl: finance?.mandiriInterviewBuktiBayarUrl,
				mandiriInterviewPaidDate: finance?.mandiriInterviewPaidDate,
				t1InterviewNominal: finance?.t1InterviewNominal ?? 0,
				t1InterviewStatus: finance?.t1InterviewStatus ?? false,
				t1InterviewBuktiBayarUrl: finance?.t1InterviewBuktiBayarUrl,
				t1InterviewPaidDate: finance?.t1InterviewPaidDate,

				// 4. Termin 4: Penempatan Magang / Keberangkatan
				mandiriKeberangkatanNominal: finance?.mandiriKeberangkatanNominal ?? 0,
				mandiriKeberangkatanStatus:
					finance?.mandiriKeberangkatanStatus ?? false,
				mandiriKeberangkatanBuktiBayarUrl:
					finance?.mandiriKeberangkatanBuktiBayarUrl,
				mandiriKeberangkatanPaidDate: finance?.mandiriKeberangkatanPaidDate,
				t2KeberangkatanNominal: finance?.t2KeberangkatanNominal ?? 0,
				t2KeberangkatanStatus: finance?.t2KeberangkatanStatus ?? false,
				t2KeberangkatanBuktiBayarUrl: finance?.t2KeberangkatanBuktiBayarUrl,
				t2KeberangkatanPaidDate: finance?.t2KeberangkatanPaidDate,
				// Dana Talangan Tahap 1 (Akumulasi Semester + Interview)
				t1SemesterNominalTotal: finance?.t1SemesterNominalTotal ?? 0,
				t1SemesterNominalDibayar: finance?.t1SemesterNominalDibayar ?? 0,
				t1SemesterNominalTalangan: finance?.t1SemesterNominalTalangan ?? 0,
				t1SemesterJumlahCicilan: finance?.t1SemesterJumlahCicilan ?? 0,
				t1SemesterCicilanKe: finance?.t1SemesterCicilanKe ?? 0,
				t1SemesterStatus: finance?.t1SemesterStatus ?? false,

				// Biaya Administrasi Talangan
				adminTalaganNominal: finance?.adminTalaganNominal ?? 0,
				adminTalaganMetode: finance?.adminTalaganMetode ?? "transfer",
				adminTalaganBankTujuan: finance?.adminTalaganBankTujuan,
				adminTalaganBuktiBayarUrl: finance?.adminTalaganBuktiBayarUrl,
				adminTalaganStatus: finance?.adminTalaganStatus ?? false,

				// Biaya Tambahan Standar
				toeicNominal: finance?.toeicNominal ?? 0,
				toeicStatus: finance?.toeicStatus ?? false,
				toeicBuktiBayarUrl: finance?.toeicBuktiBayarUrl,
				pasporNominal: finance?.pasporNominal ?? 0,
				pasporStatus: finance?.pasporStatus ?? false,
				pasporBuktiBayarUrl: finance?.pasporBuktiBayarUrl,
				rumahJuangAktif: finance?.rumahJuangAktif ?? false,
				rumahJuangNominal: finance?.rumahJuangNominal ?? 0,
				rumahJuangStatus: finance?.rumahJuangStatus ?? false,
				rumahJuangBuktiBayarUrl: finance?.rumahJuangBuktiBayarUrl,

				// Rincian 6 Semester & Cicilan
				semesters: semesters.map((s) => ({
					id: s.id,
					semesterNumber: s.semesterNumber,
					totalBilled: s.totalBilled ?? 0,
					isTalangan: s.isTalangan ?? false,
					status: s.status ?? "BELUM_BAYAR",
					notes: s.notes,
					installments: (s.installments || []).map((ins) => ({
						id: ins.id,
						installmentNumber: ins.installmentNumber,
						nominalPaid: ins.nominalPaid,
						paymentDate: ins.paymentDate,
						buktiBayarUrl: ins.buktiBayarUrl,
						notes: ins.notes,
						installmentMonth: ins.installmentMonth,
						periodNotes: ins.periodNotes,
					})),
				})),

				// Cicilan Talangan Tahap 1 & 2
				talanganInstallments: talanganInstallments.map((ti) => ({
					id: ti.id,
					stage: ti.stage,
					installmentNumber: ti.installmentNumber,
					nominalPaid: ti.nominalPaid,
					paymentDate: ti.paymentDate,
					buktiBayarUrl: ti.buktiBayarUrl,
					notes: ti.notes,
				})),

				// Custom Fields Biaya Tambahan
				customFields: customFields.map((cf) => ({
					id: cf.id,
					fieldType: cf.fieldType,
					label: cf.label,
					nominal: cf.nominal,
					status: cf.status,
					notes: cf.notes,
					buktiBayarUrl: cf.buktiBayarUrl,
				})),

				// Dokumen
				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),

				// Real-time Progress & Financial Summary
				progress: computeFinanceProgress(
					finance,
					semesters,
					talanganInstallments,
				),

				status: finance?.status,
				isAcc: finance?.isAcc,
				accAt: finance?.accAt,
			};
		} else if (panelKey === "akademik") {
			// Sinkronisasi otomatis nilai & mata kuliah terkini dari database
			await GradeCalculationService.calculateStudentGrades(
				studentData.id,
			).catch(() => {});

			const [academic, documents, overseasChecklist, grades, assessment] =
				await Promise.all([
					db.query.academicData.findFirst({
						where: eq(academicData.studentId, studentData.id),
					}),
					db.query.academicDocuments.findMany({
						where: eq(academicDocuments.studentId, studentData.id),
					}),
					db.query.overseasProgramChecklists.findFirst({
						where: eq(overseasProgramChecklists.studentId, studentData.id),
					}),
					db.query.courseGrades.findMany({
						where: eq(courseGrades.studentId, studentData.id),
					}),
					db.query.departureAssessments.findFirst({
						where: eq(departureAssessments.studentId, studentData.id),
					}),
				]);

			let attendanceTotal = academic?.attendanceTotal ?? 0;
			let attendancePresent = academic?.attendancePresent ?? 0;
			if (attendanceTotal === 0 && grades && grades.length > 0) {
				attendanceTotal = grades.reduce(
					(acc: number, c: any) => acc + (c.totalMeetings || 16),
					0,
				);
				attendancePresent = grades.reduce(
					(acc: number, c: any) => acc + (c.attendancePresent || 0),
					0,
				);
			}

			data = {
				gpa: academic?.gpa ?? 0,
				creditsCompleted: academic?.creditsCompleted ?? 0,
				pddiktiInput: academic?.pddiktiInput ?? false,
				attendanceTotal,
				attendancePresent,
				attendanceAlphaNote: academic?.attendanceAlphaNote,
				utsPassed: academic?.utsPassed ?? false,
				uasPassed: academic?.uasPassed ?? false,
				attitudeIndicator: academic?.attitudeIndicator ?? false,
				assignmentsCompleted: academic?.assignmentsCompleted ?? false,
				academicCommunication: academic?.academicCommunication ?? false,
				notes: academic?.notes,

				// Kehadiran Tambahan
				attendancePiketTotal: academic?.attendancePiketTotal ?? 0,
				attendancePiketPresent: academic?.attendancePiketPresent ?? 0,
				attendanceOdsTotal: academic?.attendanceOdsTotal ?? 0,
				attendanceOdsPresent: academic?.attendanceOdsPresent ?? 0,
				attendancePramagangTotal: academic?.attendancePramagangTotal ?? 0,
				attendancePramagangPresent: academic?.attendancePramagangPresent ?? 0,

				// Syarat Taiwan
				taiwanCohort:
					overseasChecklist?.cohort === "13/14" ||
					overseasChecklist?.programType === "taiwan",
				taiwanPasFotoChecked: overseasChecklist?.pasFotoChecked ?? false,
				taiwanCvChecked: overseasChecklist?.cvChecked ?? false,
				taiwanKtmChecked: overseasChecklist?.ktmChecked ?? false,
				taiwanKhsChecked: overseasChecklist?.khsChecked ?? false,
				taiwanSl21Checked: overseasChecklist?.sl21Checked ?? false,
				taiwanAktifChecked: overseasChecklist?.aktifChecked ?? false,
				taiwanGapYearChecked: overseasChecklist?.gapYearChecked ?? false,
				taiwanPddiktiChecked: overseasChecklist?.pddiktiChecked ?? false,
				taiwanPribadiChecked: overseasChecklist?.pribadiChecked ?? false,
				taiwanLolChecked: overseasChecklist?.lolChecked ?? false,
				taiwanLoaChecked: overseasChecklist?.loaChecked ?? false,
				taiwanSuhhanChecked: overseasChecklist?.suhhanChecked ?? false,

				// AKD-06 Status Dokumen Studi
				khsPublished: academic?.khsPublished ?? false,
				khsPublishedAt: academic?.khsPublishedAt,
				krsPublished: academic?.krsPublished ?? false,
				transcriptPublished: academic?.transcriptPublished ?? false,
				syncedToMagang: academic?.syncedToMagang ?? false,
				syncedToMagangAt: academic?.syncedToMagangAt,
				pddiktiReported: academic?.pddiktiReported ?? false,
				pddiktiReportedAt: academic?.pddiktiReportedAt,

				// Nilai Mata Kuliah & Komponen AKD-06
				grades: grades.map((g) => ({
					id: g.id,
					courseCode: g.courseCode,
					courseName: g.courseName,
					sks: g.sks || 2,
					grade: g.grade,
					gradePoint: g.gradePoint ? (g.gradePoint / 100).toFixed(2) : null,
					attendanceRate: g.attendanceRate,
					practicalScore: g.practicalScore,
					theoryScore: g.theoryScore,
					utsScore: g.utsScore ?? null,
					uasScore: g.uasScore ?? null,
					finalScore: g.finalScore ?? g.practicalScore ?? g.theoryScore ?? null,
					entrepreneurScore: g.entrepreneurScore,
					kwuScore: g.kwuScore,
					attitudeNote: g.attitudeNote,
					isAcc: g.isAcc,
					isPublished: g.isPublished ?? false,
					syncedToMagang: g.syncedToMagang ?? false,
					status: g.status,
				})),

				// Assessment Keberangkatan
				assessment: assessment
					? {
							score: assessment.score,
							notes: assessment.notes,
							status: assessment.status,
							resultFileUrl: assessment.resultFileUrl,
							resultFileName: assessment.resultFileName,
							assessedAt: assessment.assessedAt,
						}
					: null,

				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),

				status: academic?.status,
				isAcc: academic?.isAcc,
				accAt: academic?.accAt,
			};
		} else if (panelKey === "pa") {
			const [
				pa,
				interviews,
				vocabs,
				counselings,
				tripartites,
				hafalanSessionsList,
				documents,
				studentNotesList,
			] = await Promise.all([
				db.query.paData.findFirst({
					where: eq(paData.studentId, studentData.id),
				}),
				db.query.paInterviewLogs.findMany({
					where: eq(paInterviewLogs.studentId, studentData.id),
					orderBy: (paInterviewLogs, { desc }) => [
						desc(paInterviewLogs.interviewDate),
					],
				}),
				db.query.vocabLogs.findMany({
					where: eq(vocabLogs.studentId, studentData.id),
					orderBy: (vocabLogs, { desc }) => [desc(vocabLogs.date)],
				}),
				db.query.counselingLogs.findMany({
					where: eq(counselingLogs.studentId, studentData.id),
					orderBy: (counselingLogs, { desc }) => [desc(counselingLogs.date)],
				}),
				db.query.paTripartiteLogs.findMany({
					where: eq(paTripartiteLogs.studentId, studentData.id),
					orderBy: (paTripartiteLogs, { desc }) => [
						desc(paTripartiteLogs.contactDate),
					],
				}),
				db.query.paHafalanSessions.findMany({
					where: eq(paHafalanSessions.studentId, studentData.id),
					orderBy: (paHafalanSessions, { desc }) => [
						desc(paHafalanSessions.createdAt),
					],
				}),
				db.query.paDocuments.findMany({
					where: eq(paDocuments.studentId, studentData.id),
				}),
				db.query.paStudentNotes.findMany({
					where: eq(paStudentNotes.studentId, studentData.id),
					orderBy: (paStudentNotes, { desc }) => [
						desc(paStudentNotes.createdAt),
					],
				}),
			]);

			data = {
				counselingDone: pa?.counselingDone ?? false,
				mentalStable: pa?.mentalStable ?? false,
				disciplineGood: pa?.disciplineGood ?? false,
				vocabTarget: pa?.vocabTarget ?? 500,
				disciplineNotes: pa?.disciplineNotes,

				status: pa?.status,
				isAcc: pa?.isAcc,
				accAt: pa?.accAt,

				// Interview Logs
				interviews: interviews.map((i) => ({
					id: i.id,
					date: i.interviewDate,
					companyName: i.companyName,
					country: i.country,
					result: i.result,
					notes: i.notes,
				})),

				// Vocab Logs & Hafalan Sessions
				vocabLogs: vocabs.map((v) => ({
					date: v.date,
					addedWords: v.addedWords,
					notes: v.notes,
				})),
				hafalanSessions: hafalanSessionsList.map((h) => ({
					id: h.id,
					language: h.language,
					languageCustom: h.languageCustom,
					vocabCount: h.vocabCount,
					sentenceCount: h.sentenceCount,
					createdAt: h.createdAt,
				})),

				// Konseling
				counselingLogs: counselings.map((c) => ({
					id: c.id,
					type: c.type,
					date: c.date,
					condition: c.condition,
					notes: c.notes,
				})),

				// Tripartit
				tripartiteLogs: tripartites.map((t) => ({
					id: t.id,
					contactType: t.contactType,
					contactName: t.contactName,
					contactDate: t.contactDate,
					summary: t.summary,
					result: t.result,
				})),

				// Catatan Khusus PA untuk Mahasiswa
				studentNotes: studentNotesList.map((sn) => ({
					id: sn.id,
					type: sn.type,
					content: sn.content,
					createdAt: sn.createdAt,
				})),

				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),
			};
		} else if (panelKey === "magang") {
			const [magang, decision, documents, magangPmb, postDocs] =
				await Promise.all([
					db.query.internshipData.findFirst({
						where: eq(internshipData.studentId, studentData.id),
					}),
					db.query.finalDecision.findFirst({
						where: eq(finalDecision.studentId, studentData.id),
					}),
					db.query.internshipDocuments.findMany({
						where: eq(internshipDocuments.studentId, studentData.id),
					}),
					db.query.pmbData.findFirst({
						where: eq(pmbData.studentId, studentData.id),
						columns: { isGapYear: true },
					}),
					db.query.postInternshipDocs.findMany({
						where: eq(postInternshipDocs.studentId, studentData.id),
					}),
				]);

			data = {
				// Syarat ACC Magang (siap berangkat), sama dengan panel staf
				accChecklist: getInternshipChecks(
					magang,
					Boolean(magangPmb?.isGapYear),
					studentData.destinationCountry,
				).items,

				studentId: studentData.id,
				// 0. Pra-Paspor (14 Berkas)
				praPasporPasFoto: magang?.praPasporPasFoto ?? false,
				praPasporKtm: magang?.praPasporKtm ?? false,
				praPasporKtp: magang?.praPasporKtp ?? false,
				praPasporKk: magang?.praPasporKk ?? false,
				praPasporAktaKelahiran: magang?.praPasporAktaKelahiran ?? false,
				praPasporSuratIzinOrtu: magang?.praPasporSuratIzinOrtu ?? false,
				praPasporSl21: magang?.praPasporSl21 ?? false,
				praPasporSkma: magang?.praPasporSkma ?? false,
				praPasporRekomendasiDisdik: magang?.praPasporRekomendasiDisdik ?? false,
				praPasporKhs: magang?.praPasporKhs ?? false,
				praPasporKrs: magang?.praPasporKrs ?? false,
				praPasporTranskrip: magang?.praPasporTranskrip ?? false,
				praPasporIjazah: magang?.praPasporIjazah ?? false,
				praPasporGapYear: magang?.praPasporGapYear ?? false,
				praPasporPddikti: magang?.praPasporPddikti ?? false,
				praPasporCv: magang?.praPasporCv ?? false,

				// 1. Paspor
				passportReady: magang?.passportReady ?? false,
				passportNo: magang?.passportNo,
				passportExp: magang?.passportExp,

				// 2. Interview
				interviewReady: magang?.interviewReady ?? false,
				interviewDate: magang?.interviewDate,
				interviewResult: magang?.interviewResult,

				// 3. LoA
				loaReady: magang?.loaReady ?? false,
				loaCompany: magang?.loaCompany,
				loaPosition: magang?.loaPosition,
				loaConfirmed: magang?.loaConfirmed ?? false,
				loaDate: magang?.loaDate,

				// 4. MoA (LOL dihapus)
				moaReady: magang?.moaReady ?? false,
				moaDate: magang?.moaDate,
				moaNotes: magang?.moaNotes,

				// 5. Contract
				contractReady: magang?.contractReady ?? false,
				contractDate: magang?.contractDate,

				// 6. MCU
				mcuReady: magang?.mcuReady ?? false,
				mcuPlace: magang?.mcuPlace,
				mcuDate: magang?.mcuDate,
				mcuResult: magang?.mcuResult,

				// 7. Visa
				visaReady: magang?.visaReady ?? false,
				visaType: magang?.visaType,
				visaStatus: magang?.visaStatus,
				visaNo: magang?.visaNo,

				// 8. Tiket
				ticketReady: magang?.ticketReady ?? false,
				ticketAirline: magang?.ticketAirline,
				ticketDate: magang?.ticketDate,
				ticketFlight: magang?.ticketFlight,

				// 9. PDT
				pdtReady: magang?.pdtReady ?? false,
				pdtDate: magang?.pdtDate,
				pdtEndDate: magang?.pdtEndDate,
				pdtPlace: magang?.pdtPlace,

				// Info Keberangkatan & Penempatan Magang (Segmen 21)
				estDepartureDate: magang?.estDepartureDate,
				destinationCity: magang?.destinationCity,
				internshipCompany: magang?.internshipCompany,
				internshipDuration: magang?.internshipDuration,
				mitraPenempatanNama: magang?.mitraPenempatanNama,
				agenNegaraTujuan: magang?.agenNegaraTujuan,
				agenPeminatan: magang?.agenPeminatan,
				agenReady: magang?.agenReady ?? false,

				// Alur 6 Berkas Taiwan & Asesmen 2-Slot (Segmen 20 & 22)
				mouReady: magang?.mouReady ?? magang?.moaReady ?? false,
				mouDate: magang?.mouDate ?? magang?.moaDate,
				mouNotes: magang?.mouNotes ?? magang?.moaNotes,
				suhanReady: magang?.suhanReady ?? false,
				suhanNo: magang?.suhanNo,
				suhanDate: magang?.suhanDate,
				suhanNotes: magang?.suhanNotes,
				asesmenReady: magang?.asesmenReady ?? magang?.pdtReady ?? false,
				asesmenDate: magang?.asesmenDate ?? magang?.pdtDate,
				asesmenResult: magang?.asesmenResult,
				asesmenNotes: magang?.asesmenNotes,
				asesmenPernyataanReady: magang?.asesmenPernyataanReady ?? false,
				dokumentasiReady: magang?.dokumentasiReady ?? false,
				dokumentasiKeberangkatanLink: magang?.dokumentasiKeberangkatanLink,
				// Asuransi & Ahli Waris (Segmen 22-24)
				asuransiBtnBpjsReady: magang?.asuransiBtnBpjsReady ?? false,
				asuransiBtnBpjsNo: magang?.asuransiBtnBpjsNo,
				asuransiBtnBpjsDate: magang?.asuransiBtnBpjsDate,
				asuransiPenempatanReady: magang?.asuransiPenempatanReady ?? false,
				asuransiPenempatanProvider: magang?.asuransiPenempatanProvider,
				asuransiPenempatanNo: magang?.asuransiPenempatanNo,
				asuransiPenempatanDate: magang?.asuransiPenempatanDate,
				ahliWarisReady: magang?.ahliWarisReady ?? false,
				ahliWarisNama: magang?.ahliWarisNama,
				ahliWarisHubungan: magang?.ahliWarisHubungan,
				ahliWarisPhone: magang?.ahliWarisPhone,
				ahliWarisNotes: magang?.ahliWarisNotes,
				// Syarat Akhir
				logbookReady: magang?.logbookReady ?? false,
				laporanAkhirReady: magang?.laporanAkhirReady ?? false,
				videoDokumentasiReady: magang?.videoDokumentasiReady ?? false,
				videoDokumentasiLink: magang?.videoDokumentasiLink,

				// Dana Talangan Magang
				// Dana talangan tidak dikirim dari sini: sumbernya data Finance

				status: magang?.status,
				isAcc: magang?.isAcc,
				accAt: magang?.accAt,

				finalDecision: {
					evaluatorDecision: decision?.evaluatorDecision,
					isApprovedByDirector: decision?.isApprovedByDirector,
				},

				documents: documents.map((d) => ({
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					isVerified: d.isVerified,
					uploadedAt: d.uploadedAt,
				})),
				postInternshipDocs: postDocs.map((d) => ({
					id: d.id,
					documentKey: d.documentKey,
					fileName: d.fileName,
					fileUrl: d.fileUrl,
					uploadedAt: d.uploadedAt,
				})),
			};
		} else if (panelKey === "evaluator") {
			const [pmb, crm, finance, academic, pa, internship, decision] =
				await Promise.all([
					db.query.pmbData.findFirst({
						where: eq(pmbData.studentId, studentData.id),
					}),
					db.query.crmData.findFirst({
						where: eq(crmData.studentId, studentData.id),
					}),
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, studentData.id),
					}),
					db.query.academicData.findFirst({
						where: eq(academicData.studentId, studentData.id),
					}),
					db.query.paData.findFirst({
						where: eq(paData.studentId, studentData.id),
					}),
					db.query.internshipData.findFirst({
						where: eq(internshipData.studentId, studentData.id),
					}),
					db.query.finalDecision.findFirst({
						where: eq(finalDecision.studentId, studentData.id),
					}),
				]);

			data = {
				// Status ACC 6 Divisi
				panels: {
					pmb: {
						name: "PMB",
						isAcc: pmb?.isAcc ?? false,
						status: pmb?.status,
						accAt: pmb?.accAt,
					},
					crm: {
						name: "CRM",
						isAcc: crm?.isAcc ?? false,
						status: crm?.status,
						accAt: crm?.accAt,
					},
					finance: {
						name: "Finance",
						isAcc: finance?.isAcc ?? false,
						status: finance?.status,
						accAt: finance?.accAt,
					},
					academic: {
						name: "Akademik",
						isAcc: academic?.isAcc ?? false,
						status: academic?.status,
						accAt: academic?.accAt,
					},
					pa: {
						name: "PA",
						isAcc: pa?.isAcc ?? false,
						status: pa?.status,
						accAt: pa?.accAt,
					},
					internship: {
						name: "Magang",
						isAcc: internship?.isAcc ?? false,
						status: internship?.status,
						accAt: internship?.accAt,
					},
				},
				// Keputusan Evaluator & Direktur
				evaluatorDecision: decision?.evaluatorDecision ?? "menunggu",
				evaluatorNotes: decision?.evaluatorNotes,
				decidedAt: decision?.decidedAt,
				isApprovedByDirector: decision?.isApprovedByDirector ?? false,
				departureDate: decision?.departureDate,
				skDocumentUrl: decision?.skDocumentUrl,
				studentOverallStatus: studentData.overallStatus,
				destinationCountry: studentData.destinationCountry,
			};
		} else {
			set.status = 400;
			return { success: false, message: "Panel tidak valid" };
		}

		if (data && typeof data === "object") {
			data.studentId = studentData.id;
		}

		await cacheSet(cacheKey, data, 60);

		return { success: true, data };
	})
	.patch(
		"/magang/post-internship",
		async ({ user, body, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
				columns: { id: true },
			});
			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}

			const linkVal =
				typeof body?.videoDokumentasiLink === "string"
					? body.videoDokumentasiLink.trim() || null
					: null;
			await upsertInternshipFlags(studentData.id, {
				videoDokumentasiLink: linkVal,
			});
			await invalidateMagangCaches(studentData.id);
			await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

			return {
				success: true,
				message: "Tautan video portofolio berhasil disimpan",
			};
		},
		{
			body: t.Object({
				videoDokumentasiLink: t.Optional(t.Union([t.String(), t.Null()])),
			}),
		},
	)
	.post(
		"/panel/crm/pramagang-video",
		async ({ user, body, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			if (studentData.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return { success: false, message: CRM_WAITING_MESSAGE };
			}

			return withCrmRow(
				studentData.id,
				{
					user,
					reason: "setoran video pra-magang",
					audit: {
						action: "CRM_VIDEO_SUBMITTED",
						label: "Setoran video pra-magang",
					},
				},
				async (tx, current) => {
					if (current?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Data video pra-magang tidak dapat diubah.",
						};
					}

					if (current?.pramagangVideoStatus === "DISETUJUI") {
						set.status = 403;
						return {
							success: false,
							message:
								"Laporan video pra-magang telah disetujui resmi oleh admin CRM dan tidak dapat diubah.",
						};
					}

					const videoLink = body?.videoLink?.trim();
					if (!videoLink) {
						set.status = 400;
						return {
							success: false,
							message: "Tautan video laporan pra-magang wajib diisi",
						};
					}
					if (!isHttpUrl(videoLink)) {
						set.status = 400;
						return {
							success: false,
							message: "Tautan video harus diawali http:// atau https://",
						};
					}

					const updatePayload: any = {
						pramagangVideoLink: videoLink,
						pramagangVideoStatus: "MENUNGGU_REVIEW",
						pramagangVideoNotes: null,
						pramagangVideoSubmittedAt: new Date(),
						updatedAt: new Date(),
					};

					if (!current) {
						await tx.insert(crmData).values({
							studentId: studentData.id,
							...updatePayload,
						});
					} else {
						await tx
							.update(crmData)
							.set(updatePayload)
							.where(eq(crmData.studentId, studentData.id));
					}

					await invalidateCrmCaches(studentData.id);
					await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

					return {
						success: true,
						message:
							"Tautan laporan video pra-magang berhasil disetor dan menunggu review admin CRM.",
						data: updatePayload,
					};
				},
			);
		},
		{
			body: t.Object({
				videoLink: t.String(),
			}),
		},
	)
	.post(
		"/panel/crm/monthly-video",
		async ({ user, body, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			if (studentData.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return { success: false, message: CRM_WAITING_MESSAGE };
			}

			const videoLink = body?.videoLink?.trim();
			if (!videoLink) {
				set.status = 400;
				return {
					success: false,
					message: "Tautan video konten bulanan wajib diisi",
				};
			}
			if (!isHttpUrl(videoLink)) {
				set.status = 400;
				return {
					success: false,
					message: "Tautan video harus diawali http:// atau https://",
				};
			}
			// Bulan dari daftar baku (Januari–Desember) agar rekap per bulan akurat
			const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
			const month = body?.month
				? normalizeMonth(body.month)
				: MONTH_NAMES[nowWib.getUTCMonth()];
			const year =
				body?.year === undefined ? nowWib.getUTCFullYear() : Number(body.year);
			if (!month || !isValidContentYear(year)) {
				set.status = 400;
				return {
					success: false,
					message:
						"Bulan harus salah satu dari Januari–Desember dan tahun harus valid.",
				};
			}
			if (isFutureContentMonth(month, year)) {
				set.status = 400;
				return {
					success: false,
					message: `Video untuk ${month} ${year} belum bisa disetor karena bulannya belum dimulai.`,
				};
			}

			return withCrmRow(
				studentData.id,
				{
					user,
					reason: "setoran video bulanan",
					audit: {
						action: "CRM_VIDEO_SUBMITTED",
						label: "Setoran video konten bulanan",
					},
				},
				async (tx, current) => {
					if (current?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Data video konten bulanan tidak dapat diubah.",
						};
					}

					const existingVideos = Array.isArray(current?.monthlyVideos)
						? (current.monthlyVideos as any[])
						: [];

					// Setoran lama (satu tautan tanpa daftar) tampil dengan id "legacy":
					// menyuntingnya berarti menyimpannya sebagai entri pertama
					const requestedId = body?.editId?.trim();
					const editId =
						requestedId === "legacy" && existingVideos.length === 0
							? undefined
							: requestedId;
					const cleanLink = videoLink.toLowerCase();

					// Validasi tautan tidak boleh sama dengan yang sudah ada
					const isDuplicateLink = existingVideos.some(
						(v: any) =>
							v.videoLink?.trim()?.toLowerCase() === cleanLink &&
							(!editId || v.id !== editId),
					);
					if (isDuplicateLink) {
						set.status = 400;
						return {
							success: false,
							message:
								"Tautan video ini sudah pernah disetorkan sebelumnya! Silakan gunakan tautan video konten yang berbeda.",
						};
					}

					const title =
						body?.title?.trim() || `Video Konten Promosi Bulan ${month}`;
					const platform = body?.platform?.trim() || "Instagram";

					let updatedVideos: any[] = [];

					if (editId) {
						const target = existingVideos.find((v: any) => v.id === editId);
						if (!target) {
							set.status = 404;
							return {
								success: false,
								message:
									"Video yang disunting tidak ditemukan. Muat ulang halaman, lalu setor kembali.",
							};
						}
						const sameMonth = existingVideos.some(
							(v: any) =>
								v.id !== editId && v.month === month && Number(v.year) === year,
						);
						if (sameMonth) {
							set.status = 400;
							return {
								success: false,
								message: `Sudah ada setoran video untuk ${month} ${year}. Pilih bulan lain.`,
							};
						}
						if (target.status === "DISETUJUI") {
							set.status = 403;
							return {
								success: false,
								message:
									"Video konten yang sudah disetujui (ACC) tidak dapat diedit lagi.",
							};
						}
						updatedVideos = existingVideos.map((v: any) =>
							v.id === editId
								? {
										...v,
										month,
										year,
										title,
										platform,
										videoLink,
										status: "MENUNGGU_REVIEW",
										notes: null,
										submittedAt: new Date().toISOString(),
									}
								: v,
						);
					} else {
						// Cek apakah untuk bulan dan tahun yang sama sudah pernah disetujui
						const approvedSameMonth = existingVideos.find(
							(v: any) =>
								v.month === month &&
								Number(v.year) === year &&
								v.status === "DISETUJUI",
						);
						if (approvedSameMonth) {
							set.status = 400;
							return {
								success: false,
								message: `Video konten untuk ${month} ${year} sudah disetujui resmi oleh admin CRM. Anda dapat menyetor untuk bulan lainnya.`,
							};
						}

						const newEntry = {
							id: crypto.randomUUID(),
							month,
							year,
							title,
							platform,
							videoLink,
							status: "MENUNGGU_REVIEW",
							notes: null,
							submittedAt: new Date().toISOString(),
						};

						// Gantikan jika sebelumnya ada entri belum disetujui pada bulan yang sama, atau tambahkan baru
						const filtered = existingVideos.filter(
							(v: any) => !(v.month === month && Number(v.year) === year),
						);
						updatedVideos = [newEntry, ...filtered];
					}

					const hasAnyApproved = updatedVideos.some(
						(v: any) => v.status === "DISETUJUI",
					);

					const updatePayload: any = {
						monthlyVideoLink: videoLink,
						monthlyVideoTitle: title,
						monthlyVideoPlatform: platform,
						monthlyVideoStatus: hasAnyApproved
							? "DISETUJUI"
							: "MENUNGGU_REVIEW",
						monthlyVideoSubmittedAt: new Date(),
						isMonthlyVideo: hasAnyApproved,
						monthlyVideos: updatedVideos,
						updatedAt: new Date(),
					};

					if (!current) {
						await tx.insert(crmData).values({
							studentId: studentData.id,
							...updatePayload,
						});
					} else {
						await tx
							.update(crmData)
							.set(updatePayload)
							.where(eq(crmData.studentId, studentData.id));
					}

					await invalidateCrmCaches(studentData.id);
					await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

					return {
						success: true,
						message: `Tautan video konten bulanan (${month} ${year}) berhasil disetor dan menunggu review admin CRM.`,
						data: updatePayload,
					};
				},
			);
		},
		{
			body: t.Object({
				videoLink: t.String(),
				month: t.Optional(t.String()),
				year: t.Optional(t.Number()),
				title: t.Optional(t.String()),
				platform: t.Optional(t.String()),
				editId: t.Optional(t.String()),
			}),
		},
	)
	.delete(
		"/panel/crm/monthly-video/:videoId",
		async ({ user, params, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			if (studentData.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return { success: false, message: CRM_WAITING_MESSAGE };
			}

			return withCrmRow(
				studentData.id,
				{
					user,
					reason: "hapus video bulanan",
					audit: {
						action: "CRM_VIDEO_DELETED",
						label: "Hapus video konten bulanan",
					},
				},
				async (tx, current) => {
					if (current?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Data video tidak dapat dihapus.",
						};
					}

					const videoId = params.videoId;
					const existingVideos = Array.isArray(current?.monthlyVideos)
						? (current.monthlyVideos as any[])
						: [];

					const target = existingVideos.find((v: any) => v.id === videoId);
					if (!target) {
						set.status = 404;
						return { success: false, message: "Data video tidak ditemukan" };
					}

					if (target.status === "DISETUJUI") {
						set.status = 403;
						return {
							success: false,
							message:
								"Video konten yang sudah disetujui (ACC) tidak dapat dihapus.",
						};
					}

					const updatedVideos = existingVideos.filter(
						(v: any) => v.id !== videoId,
					);
					const hasAnyApproved = updatedVideos.some(
						(v: any) => v.status === "DISETUJUI",
					);
					const latest = updatedVideos[0];

					await tx
						.update(crmData)
						.set({
							monthlyVideos: updatedVideos,
							isMonthlyVideo: hasAnyApproved,
							monthlyVideoLink: latest?.videoLink || null,
							monthlyVideoTitle: latest?.title || null,
							monthlyVideoPlatform: latest?.platform || null,
							monthlyVideoStatus: latest?.status || "BELUM_DIUNGGAH",
							updatedAt: new Date(),
						})
						.where(eq(crmData.studentId, studentData.id));

					await invalidateCrmCaches(studentData.id);
					await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

					return {
						success: true,
						message: "Video konten bulanan berhasil dihapus.",
					};
				},
			);
		},
	)
	.post(
		"/panel/crm/tri-dharma",
		async ({ user, body, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			if (studentData.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return { success: false, message: CRM_WAITING_MESSAGE };
			}

			if (
				!isSafeAttachmentLink(body?.reportUrl) ||
				!isSafeAttachmentLink(body?.documentationUrl)
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Tautan laporan/dokumentasi harus berupa berkas yang diunggah atau tautan http(s).",
				};
			}
			if (
				!body?.title?.trim() ||
				!body?.locationName?.trim() ||
				(body?.date && !isCalendarDate(body.date))
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Nama lokasi dan judul kegiatan wajib diisi, dan tanggal harus valid.",
				};
			}

			return withCrmRow(
				studentData.id,
				{
					user,
					reason: "setoran Tri Dharma",
					audit: {
						action: "CRM_TRI_DHARMA_SUBMITTED",
						label: "Setoran kegiatan Tri Dharma",
					},
				},
				async (tx, current) => {
					if (current?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Data kegiatan Tri Dharma tidak dapat diubah.",
						};
					}

					const existingList: any[] = Array.isArray(current?.triDharmaDetails)
						? (current.triDharmaDetails as any[])
						: [];

					const activityId =
						body?.id ||
						`td_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
					const targetIndex = existingList.findIndex(
						(item) => item.id === activityId,
					);

					if (
						targetIndex >= 0 &&
						existingList[targetIndex].status === "DISETUJUI"
					) {
						set.status = 400;
						return {
							success: false,
							message:
								"Kegiatan Tri Dharma yang telah disetujui tidak dapat diubah.",
						};
					}

					const entryData = {
						id: activityId,
						category: body.category || "pkm", // "pkm" | "penelitian"
						locationType: body.locationType || "sekolah_mitra", // "sekolah_mitra" | "desa_binaan"
						locationName: body.locationName?.trim() || "",
						title: body.title?.trim() || "",
						date: body.date || "",
						lecturerName: body.lecturerName?.trim() || "",
						description: body.description?.trim() || "",
						reportUrl: body.reportUrl || null,
						reportName: body.reportName || null,
						documentationUrl: body.documentationUrl || null,
						status: "MENUNGGU_REVIEW",
						isDone: false,
						reviewNotes: null,
						submittedAt: new Date().toISOString(),
					};

					if (targetIndex >= 0) {
						existingList[targetIndex] = {
							...existingList[targetIndex],
							...entryData,
						};
					} else {
						existingList.push(entryData);
					}

					if (current) {
						await tx
							.update(crmData)
							.set({
								triDharmaDetails: existingList,
								updatedAt: new Date(),
							})
							.where(eq(crmData.studentId, studentData.id));
					} else {
						await tx.insert(crmData).values({
							studentId: studentData.id,
							triDharmaDetails: existingList,
						});
					}

					await invalidateCrmCaches(studentData.id);
					await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

					return {
						success: true,
						message:
							"Kegiatan Tri Dharma berhasil disetorkan dan menunggu review",
						data: existingList,
					};
				},
			);
		},
		{
			body: t.Object({
				id: t.Optional(t.String()),
				category: t.Union([t.Literal("pkm"), t.Literal("penelitian")]),
				locationType: t.Union([
					t.Literal("sekolah_mitra"),
					t.Literal("desa_binaan"),
				]),
				locationName: t.String(),
				title: t.String(),
				date: t.String(),
				lecturerName: t.Optional(t.String()),
				description: t.Optional(t.String()),
				reportUrl: t.Optional(t.Nullable(t.String())),
				reportName: t.Optional(t.Nullable(t.String())),
				documentationUrl: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.delete(
		"/panel/crm/tri-dharma/:activityId",
		async ({ user, params, set }: any) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const studentData = await db.query.students.findFirst({
				where: eq(students.studentUserId, user.id),
			});

			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Data mahasiswa tidak ditemukan" };
			}
			if (studentData.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return { success: false, message: CRM_WAITING_MESSAGE };
			}

			return withCrmRow(
				studentData.id,
				{
					user,
					reason: "hapus Tri Dharma",
					audit: {
						action: "CRM_TRI_DHARMA_DELETED",
						label: "Hapus kegiatan Tri Dharma",
					},
				},
				async (tx, current) => {
					if (current?.isAcc) {
						set.status = 403;
						return {
							success: false,
							message:
								"Panel CRM telah disetujui resmi (ACC). Data kegiatan Tri Dharma tidak dapat dihapus.",
						};
					}

					const existingList: any[] = Array.isArray(current?.triDharmaDetails)
						? (current.triDharmaDetails as any[])
						: [];

					const target = existingList.find(
						(item) => item.id === params.activityId,
					);
					if (!target) {
						set.status = 404;
						return {
							success: false,
							message: "Data kegiatan Tri Dharma tidak ditemukan",
						};
					}

					if (target.status === "DISETUJUI") {
						set.status = 403;
						return {
							success: false,
							message:
								"Kegiatan Tri Dharma yang sudah disetujui tidak dapat dihapus.",
						};
					}

					const updatedList = existingList.filter(
						(item) => item.id !== params.activityId,
					);

					await tx
						.update(crmData)
						.set({
							triDharmaDetails: updatedList,
							updatedAt: new Date(),
						})
						.where(eq(crmData.studentId, studentData.id));

					await invalidateCrmCaches(studentData.id);
					await cacheInvalidatePattern(`cache:mahasiswa:${user.id}:*`);

					return {
						success: true,
						message: "Kegiatan Tri Dharma berhasil dihapus",
					};
				},
			);
		},
	)

	// ─────────────────────────────────────────────────────────────────────
	// KRS SAYA (AKD-062 s.d. AKD-072) — prototipe alur akademik Bab 05–07
	// ─────────────────────────────────────────────────────────────────────
	.get("/krs", async ({ user, set }: any) => {
		const studentId = await resolveOwnStudentId(user);
		if (!studentId) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		try {
			return { success: true, data: await getStudentKrsView(studentId) };
		} catch (err) {
			return krsErrorResponse(err, set);
		}
	})
	.put(
		"/krs",
		async ({ user, body, set }: any) => {
			const studentId = await resolveOwnStudentId(user);
			if (!studentId) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			try {
				const data = await saveStudentKrsSelection(studentId, body.courseIds);
				return { success: true, data };
			} catch (err) {
				return krsErrorResponse(err, set);
			}
		},
		{ body: t.Object({ courseIds: t.Array(t.Number()) }) },
	)
	// Cuti, aktif kembali & mengundurkan diri (AKD-181, 186, 193)
	.get("/status-requests", async ({ user, set }: any) => {
		const studentId = await resolveOwnStudentId(user);
		if (!studentId) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		return { success: true, data: await listOwnRequests(studentId) };
	})
	.post(
		"/status-requests",
		async ({ user, body, set }: any) => {
			const studentId = await resolveOwnStudentId(user);
			if (!studentId) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			try {
				const data = await submitStudentRequest({
					studentId,
					actorId: user.id,
					...body,
				});
				return { success: true, data };
			} catch (err) {
				if (err instanceof StatusRequestError) {
					set.status = err.status;
					return { success: false, message: err.message };
				}
				throw err;
			}
		},
		{
			body: t.Object({
				type: t.Union([
					t.Literal("cuti"),
					t.Literal("aktif_kembali"),
					t.Literal("mengundurkan_diri"),
				]),
				reason: t.String({ minLength: 1 }),
				semesters: t.Optional(t.Number({ minimum: 1, maximum: 2 })),
				parentConsent: t.Optional(t.String()),
			}),
		},
	)
	.post("/krs/submit", async ({ user, set }: any) => {
		const studentId = await resolveOwnStudentId(user);
		if (!studentId) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		try {
			const data = await submitStudentKrs(studentId);
			await cacheInvalidatePattern("cache:mahasiswa:*");
			return { success: true, data };
		} catch (err) {
			return krsErrorResponse(err, set);
		}
	});

async function resolveOwnStudentId(
	user: { id: number } | null | undefined,
): Promise<number | null> {
	if (!user) return null;
	const own = await db.query.students.findFirst({
		where: eq(students.studentUserId, user.id),
		columns: { id: true },
	});
	return own?.id ?? null;
}

function krsErrorResponse(err: unknown, set: { status?: number | string }) {
	if (err instanceof KrsError) {
		set.status = err.status;
		return {
			success: false,
			...(err.code ? { code: err.code } : {}),
			message: err.message,
		};
	}
	console.error("[KRS] Error:", err);
	set.status = 500;
	return { success: false, message: "Terjadi kesalahan pada KRS" };
}
