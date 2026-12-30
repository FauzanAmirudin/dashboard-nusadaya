import { and, eq, isNull } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	academicData,
	academicDocuments,
	counselingLogs,
	courseGrades,
	crmData,
	crmDocuments,
	crmLogs,
	departureAssessments,
	finalDecision,
	financeCustomFields,
	financeData,
	financeDocuments,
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
	vocabLogs,
} from "../db/schema";
import { cacheGet, cacheSet } from "../lib/cache";
import { buildMonthlyRecap } from "../lib/crm-content";
import { computeFinanceProgress } from "../lib/finance-progress";
import { getInternshipChecks } from "../lib/internship-rules";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";

/** Isi tiap panel portal mahasiswa. `user` berasal dari derive di mahasiswaRouter. */
export const mahasiswaPanelRoutes = new Elysia().get(
	"/panel/:panelKey",
	async ({ user, params, set }: any) => {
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
				talanganTipe: finance?.talanganTipe ?? "2_tahap",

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
				rumahJuangPeriode: finance?.rumahJuangPeriode ?? 1,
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
				destinationCountry: studentData.destinationCountry,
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
				// SK hanya berlaku selama persetujuan Direktur masih ada
				skDocumentUrl: decision?.isApprovedByDirector
					? decision.skDocumentUrl
					: null,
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
	},
);
