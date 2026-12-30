import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicData,
	courseGrades,
	crmData,
	finalDecision,
	financeData,
	internshipData,
	paData,
	pmbData,
	students,
	users,
} from "../../db/schema";
import { getAcademicAccRequirementsBulk } from "../../lib/academic-acc-requirements";
import { CACHE_TTL_STUDENT_LIST, cacheFetch } from "../../lib/cache";
import { cohortFromStartYear, startYearFromCohort } from "../../lib/cohort";
import { getUserRoles, saringCatatanRahasia } from "../../lib/permissions";
import { adaPembayaranDp } from "../../lib/waiting-list";

/** Daftar mahasiswa. Digabung ke coreRoutes di core.ts. */
export const studentListRoutes = new Elysia().get(
	"/",
	async (context: any) => {
		const { query } = context;
		if (!context.user) {
			context.set.status = 401;
			return {
				success: false,
				code: "UNAUTHORIZED",
				message: "Unauthorized",
			};
		}
		if (!getUserRoles(context.user).some((role) => role !== "mahasiswa")) {
			context.set.status = 403;
			return { success: false, code: "FORBIDDEN", message: "Forbidden" };
		}
		const isArchived = query?.archived === "true";
		const page = Math.max(1, Number(query?.page) || 1);
		const limit =
			query?.all === "true"
				? 10000
				: Math.min(100, Math.max(1, Number(query?.limit) || 50));
		const offset = (page - 1) * limit;

		const rawCohort =
			query?.cohort &&
			query.cohort !== "all" &&
			query.cohort !== "undefined" &&
			query.cohort !== "null"
				? query.cohort
				: undefined;
		const cohort =
			rawCohort && !Number.isNaN(Number(rawCohort))
				? Number(rawCohort)
				: undefined;

		const rawStatus =
			query?.status &&
			query.status !== "all" &&
			query.status !== "undefined" &&
			query.status !== "null"
				? query.status.toLowerCase()
				: undefined;
		const status = rawStatus;

		const rawSearch = query?.search?.trim();
		const search =
			rawSearch &&
			rawSearch !== "undefined" &&
			rawSearch !== "null" &&
			rawSearch !== ""
				? rawSearch.toLowerCase()
				: undefined;

		// Build dynamic WHERE conditions
		const conditions = [eq(students.isArchived, isArchived)];

		// Waiting list (belum lunas DP) tidak tampil di daftar panel mana pun,
		// kecuali diminta eksplisit. Antrean tagihan ada di Panel Finance.
		// "dp" = tambah yang sudah membayar sebagian DP (Panel PMB).
		const waiting = ["true", "dp"].includes(query?.includeWaiting)
			? query.includeWaiting
			: "false";
		const bukanWaiting = sql`${students.studentStatus} is distinct from 'menunggu_pembayaran'`;
		if (waiting === "false") {
			conditions.push(bukanWaiting);
		} else if (waiting === "dp") {
			conditions.push(or(bukanWaiting, adaPembayaranDp)!);
		}

		if (cohort && !Number.isNaN(cohort)) {
			if (cohort >= 2000) {
				const derivedCohort = cohortFromStartYear(cohort); // tahun -> angkatan (Ganjil)
				conditions.push(
					or(
						eq(students.cohort, cohort),
						eq(students.cohort, derivedCohort),
						sql`${students.academicYear} LIKE ${`%${cohort}%`}`,
					)!,
				);
			} else {
				const derivedYear = startYearFromCohort(cohort);
				conditions.push(
					or(
						eq(students.cohort, cohort),
						eq(students.cohort, derivedYear),
						sql`${students.academicYear} LIKE ${`%${derivedYear}%`}`,
					)!,
				);
			}
		}

		if (search) {
			conditions.push(
				sql`(LOWER(${students.name}) LIKE ${`%${search}%`} OR LOWER(COALESCE(${students.nim}, '')) LIKE ${`%${search}%`})`,
			);
		}

		if (status === "acc") {
			conditions.push(eq(students.overallStatus, "ACC"));
		} else if (status === "aman") {
			conditions.push(eq(students.overallStatus, "AMAN"));
		} else if (status === "proses" || status === "perhatian") {
			conditions.push(
				or(
					eq(students.overallStatus, "PROSES"),
					eq(students.overallStatus, "PERLU_PERHATIAN"),
				)!,
			);
		} else if (status === "butuh_perhatian" || status === "tidak_aman") {
			conditions.push(
				or(
					eq(students.overallStatus, "BUTUH_PERHATIAN"),
					eq(students.overallStatus, "TIDAK_AMAN"),
				)!,
			);
		}
		if (query?.rombel && query.rombel !== "all") {
			conditions.push(eq(students.rombel, query.rombel));
		}

		const whereClause = and(...conditions);

		// Cache key for pagination & filter combination
		const cacheKey = `cache:students:list:p${page}:l${limit}:c${cohort || "all"}:r${query?.rombel || "all"}:s${status || "all"}:q${search || ""}:a${isArchived}:w${waiting}`;

		const responsePayload = await cacheFetch(
			cacheKey,
			async () => {
				// 1. Get total count for pagination
				const [countResult] = await db
					.select({ total: sql<number>`count(*)` })
					.from(students)
					.where(whereClause);

				const total = Number(countResult?.total || 0);
				const totalPages = Math.ceil(total / limit) || 1;

				if (total === 0) {
					return {
						data: [],
						meta: { page, limit, total: 0, totalPages: 1 },
					};
				}

				// 2. Select slim flat columns directly from single joined query
				const results = await db
					.select({
						student: {
							id: students.id,
							nim: students.nim,
							name: students.name,
							nickname: students.nickname,
							cohort: students.cohort,
							rombel: students.rombel,
							program: students.program,
							subProgram: students.subProgram,
							phone: students.phone,
							email: students.email,
							destinationCountry: students.destinationCountry,
							academicYear: students.academicYear,
							batch: students.batch,
							classType: students.classType,
							period: students.period,
							paId: students.paId,
							paName: users.fullName,
							studentStatus: students.studentStatus,
							overallStatus: students.overallStatus,
							profilePhotoUrl: students.profilePhotoUrl,
							updatedAt: students.updatedAt,
							createdAt: students.createdAt,
						},
						pmb: {
							id: pmbData.id,
							isGapYear: pmbData.isGapYear,
							status: pmbData.status,
							isAcc: pmbData.isAcc,
							formReceived: pmbData.formReceived,
							documentsComplete: pmbData.documentsComplete,
							dataInputted: pmbData.dataInputted,
							initialFollowUp: pmbData.initialFollowUp,
							pasFoto: pmbData.pasFoto,
							docKtp: pmbData.docKtp,
							docKk: pmbData.docKk,
							docCv: pmbData.docCv,
							docIjazah: pmbData.docIjazah,
							docTranskrip: pmbData.docTranskrip,
							docPassportDepan: pmbData.docPassportDepan,
							docPassportVisa: pmbData.docPassportVisa,
							docSkbm: pmbData.docSkbm,
							docPreMcu: pmbData.docPreMcu,
							docMcu: pmbData.docMcu,
							docBpjs: pmbData.docBpjs,
							docSla: pmbData.docSla,
							docSertifikasiBahasa: pmbData.docSertifikasiBahasa,
							timVisit: pmbData.timVisit,
							timSosialisasi: pmbData.timSosialisasi,
							roReferral: pmbData.roReferral,
							mitraSponsor: pmbData.mitraSponsor,
							koordinator: pmbData.koordinator,
							rekomendasi: pmbData.rekomendasi,
							referralCategory: pmbData.referralCategory,
							referralInstitutionName: pmbData.referralInstitutionName,
							referralContactName: pmbData.referralContactName,
							referralContactPhone: pmbData.referralContactPhone,
							rumahJuang: pmbData.rumahJuang,
							// Ringkasan syarat ACC (Skema Keuangan & Fee Sharing) untuk kolom Kelengkapan
							keuanganOk: sql<boolean>`exists (select 1 from pmb_payment_plan pp where pp.student_id = ${students.id} and coalesce(pp.total_biaya, 0) > 0 and coalesce(pp.pendaftaran_dp, 0) > 0)`,
							feeTotal: sql<number>`(select count(*)::int from fee_share_recipients f where f.student_id = ${students.id})`,
							feePaid: sql<number>`(select count(*)::int from fee_share_recipients f where f.student_id = ${students.id} and f.status_pencairan = 'sudah_dibayarkan')`,
						},
						crm: {
							id: crmData.id,
							status: crmData.status,
							isAcc: crmData.isAcc,
							isMonitoringParent: crmData.isMonitoringParent,
							isMonitoringIndustry: crmData.isMonitoringIndustry,
							isVocabComplete: crmData.isVocabComplete,
							hasStudyPermit: crmData.hasStudyPermit,
							practiceAttendance: crmData.practiceAttendance,
							practiceDaysPresent: crmData.practiceDaysPresent,
							practiceDaysTotal: crmData.practiceDaysTotal,
							isOdsReport: crmData.isOdsReport,
							isOds1Report: crmData.isOds1Report,
							isOds2Report: crmData.isOds2Report,
							isOds3Report: crmData.isOds3Report,
							isOds4Report: crmData.isOds4Report,
							isOds5Report: crmData.isOds5Report,
							odsDocumentation: crmData.odsDocumentation,
							isPrammagangReport: crmData.isPrammagangReport,
							// Dibutuhkan agar progres di daftar sama dengan panel (12 item)
							pramagangVideoStatus: crmData.pramagangVideoStatus,
							isMonthlyVideo: crmData.isMonthlyVideo,
							monthlyVideoStatus: crmData.monthlyVideoStatus,
							isTriDharma: sql<boolean>`(coalesce(${crmData.isTriDharma}, false) or coalesce(${crmData.triDharmaDetails}::jsonb @> '[{"isDone": true}]'::jsonb, false) or coalesce(${crmData.triDharmaDetails}::jsonb @> '[{"status": "DISETUJUI"}]'::jsonb, false))`,
							isPrammagangDocumentation: crmData.isPrammagangDocumentation,
							hasActiveCase: crmData.hasActiveCase,
							odsDetails: crmData.odsDetails,
							pramagangStartDate: crmData.pramagangStartDate,
							pramagangEndDate: crmData.pramagangEndDate,
							pramagangIndustry: crmData.pramagangIndustry,
							caseNotes: crmData.caseNotes,
						},
						finance: {
							id: financeData.id,
							status: financeData.status,
							isAcc: financeData.isAcc,
							totalBiayaPendidikan: financeData.totalBiayaPendidikan,
							totalBiayaPromosi: financeData.totalBiayaPromosi,
							registrasiNominal: financeData.registrasiNominal,
							registrasiPaidDate: financeData.registrasiPaidDate,
							registrasiBuktiBayarUrl: financeData.registrasiBuktiBayarUrl,
							registrasiStatus: financeData.registrasiStatus,
							metodePembayaran: financeData.metodePembayaran,
							talanganTipe: financeData.talanganTipe,
							mandiriSemesterNominal: financeData.mandiriSemesterNominal,
							mandiriSemesterStatus: financeData.mandiriSemesterStatus,
							mandiriInterviewNominal: financeData.mandiriInterviewNominal,
							mandiriInterviewStatus: financeData.mandiriInterviewStatus,
							mandiriKeberangkatanNominal:
								financeData.mandiriKeberangkatanNominal,
							mandiriKeberangkatanStatus:
								financeData.mandiriKeberangkatanStatus,
							t1SemesterNominalTotal: financeData.t1SemesterNominalTotal,
							t1SemesterNominalDibayar: financeData.t1SemesterNominalDibayar,
							t1SemesterNominalTalangan: financeData.t1SemesterNominalTalangan,
							t1SemesterStatus: financeData.t1SemesterStatus,
							t1InterviewNominal: financeData.t1InterviewNominal,
							t1InterviewStatus: financeData.t1InterviewStatus,
							t2KeberangkatanNominal: financeData.t2KeberangkatanNominal,
							t2KeberangkatanStatus: financeData.t2KeberangkatanStatus,
							adminTalaganNominal: financeData.adminTalaganNominal,
							adminTalaganStatus: financeData.adminTalaganStatus,
							toeicNominal: financeData.toeicNominal,
							toeicStatus: financeData.toeicStatus,
							pasporNominal: financeData.pasporNominal,
							pasporStatus: financeData.pasporStatus,
							rumahJuangNominal: financeData.rumahJuangNominal,
							rumahJuangStatus: financeData.rumahJuangStatus,
						},
						academic: {
							id: academicData.id,
							status: academicData.status,
							isAcc: academicData.isAcc,
							gpa: academicData.gpa,
							creditsCompleted: academicData.creditsCompleted,
							pddiktiInput: academicData.pddiktiInput,
							pddiktiStatus: academicData.pddiktiStatus,
							utsPassed: academicData.utsPassed,
							uasPassed: academicData.uasPassed,
							attitudeIndicator: academicData.attitudeIndicator,
							assignmentsCompleted: academicData.assignmentsCompleted,
							academicCommunication: academicData.academicCommunication,
							attendanceTotal: academicData.attendanceTotal,
							attendancePresent: academicData.attendancePresent,
							attendanceAlphaNote: academicData.attendanceAlphaNote,
							assessmentCompleted: academicData.assessmentCompleted,
							attendancePiketTotal: academicData.attendancePiketTotal,
							attendancePiketPresent: academicData.attendancePiketPresent,
							attendanceOdsTotal: academicData.attendanceOdsTotal,
							attendanceOdsPresent: academicData.attendanceOdsPresent,
							attendancePramagangTotal: academicData.attendancePramagangTotal,
							attendancePramagangPresent:
								academicData.attendancePramagangPresent,
						},
						pa: {
							id: paData.id,
							status: paData.status,
							isAcc: paData.isAcc,
							counselingDone: paData.counselingDone,
							mentalStable: paData.mentalStable,
							disciplineGood: paData.disciplineGood,
							vocabTarget: paData.vocabTarget,
							disciplineNotes: paData.disciplineNotes,
						},
						internship: {
							id: internshipData.id,
							status: internshipData.status,
							isAcc: internshipData.isAcc,
							praPasporPasFoto: internshipData.praPasporPasFoto,
							praPasporKtm: internshipData.praPasporKtm,
							praPasporKtp: internshipData.praPasporKtp,
							praPasporKk: internshipData.praPasporKk,
							praPasporAktaKelahiran: internshipData.praPasporAktaKelahiran,
							praPasporSuratIzinOrtu: internshipData.praPasporSuratIzinOrtu,
							praPasporSl21: internshipData.praPasporSl21,
							praPasporSkma: internshipData.praPasporSkma,
							praPasporLos: internshipData.praPasporLos,
							dokumentasiReady: internshipData.dokumentasiReady,
							agenReady: internshipData.agenReady,
							praPasporRekomendasiDisdik:
								internshipData.praPasporRekomendasiDisdik,
							praPasporKhs: internshipData.praPasporKhs,
							praPasporKrs: internshipData.praPasporKrs,
							praPasporTranskrip: internshipData.praPasporTranskrip,
							praPasporIjazah: internshipData.praPasporIjazah,
							praPasporGapYear: internshipData.praPasporGapYear,
							praPasporPddikti: internshipData.praPasporPddikti,
							praPasporCv: internshipData.praPasporCv,
							passportReady: internshipData.passportReady,
							interviewReady: internshipData.interviewReady,
							interviewDate: internshipData.interviewDate,
							interviewResult: internshipData.interviewResult,
							loaReady: internshipData.loaReady,
							loaCompany: internshipData.loaCompany,
							loaPosition: internshipData.loaPosition,
							loaConfirmed: internshipData.loaConfirmed,
							contractReady: internshipData.contractReady,
							contractDate: internshipData.contractDate,
							mcuReady: internshipData.mcuReady,
							mcuResult: internshipData.mcuResult,
							visaReady: internshipData.visaReady,
							visaType: internshipData.visaType,
							visaStatus: internshipData.visaStatus,
							ticketReady: internshipData.ticketReady,
							pdtReady: internshipData.pdtReady,
							moaReady: internshipData.moaReady,
							mouReady: internshipData.mouReady,
							suhanReady: internshipData.suhanReady,
							asesmenReady: internshipData.asesmenReady,
							agenDpPaid: internshipData.agenDpPaid,
							agenDpDate: internshipData.agenDpDate,
							agenDpNominal: internshipData.agenDpNominal,
							agenPelunasanPaid: internshipData.agenPelunasanPaid,
							agenPelunasanDate: internshipData.agenPelunasanDate,
							agenPelunasanNominal: internshipData.agenPelunasanNominal,
							isDanaTahap2Disbursed: internshipData.isDanaTahap2Disbursed,
							logbookReady: internshipData.logbookReady,
							laporanAkhirReady: internshipData.laporanAkhirReady,
							videoDokumentasiReady: internshipData.videoDokumentasiReady,
							videoDokumentasiLink: internshipData.videoDokumentasiLink,
							internshipCompany: internshipData.internshipCompany,
							estDepartureDate: internshipData.estDepartureDate,
						},
						decision: {
							id: finalDecision.id,
							evaluatorDecision: finalDecision.evaluatorDecision,
							evaluatorNotes: finalDecision.evaluatorNotes,
							decidedAt: finalDecision.decidedAt,
							isApprovedByDirector: finalDecision.isApprovedByDirector,
							departureDate: finalDecision.departureDate,
							notes: finalDecision.notes,
							confidentialNotes: finalDecision.confidentialNotes,
							skDocumentUrl: finalDecision.skDocumentUrl,
						},
					})
					.from(students)
					.leftJoin(pmbData, eq(students.id, pmbData.studentId))
					.leftJoin(crmData, eq(students.id, crmData.studentId))
					.leftJoin(financeData, eq(students.id, financeData.studentId))
					.leftJoin(academicData, eq(students.id, academicData.studentId))
					.leftJoin(paData, eq(students.id, paData.studentId))
					.leftJoin(internshipData, eq(students.id, internshipData.studentId))
					.leftJoin(finalDecision, eq(students.id, finalDecision.studentId))
					.leftJoin(users, eq(students.paId, users.id))
					.where(whereClause)
					.orderBy(desc(students.updatedAt), desc(students.id))
					.limit(limit)
					.offset(offset);

				// Fetch course grades for the fetched students to provide real-time attendance data
				const studentIds = results.map((r) => r.student.id);
				const grades =
					studentIds.length > 0
						? await db.query.courseGrades.findMany({
								where: inArray(courseGrades.studentId, studentIds),
								columns: {
									id: true,
									studentId: true,
									courseId: true,
									courseCode: true,
									courseName: true,
									totalMeetings: true,
									attendancePresent: true,
									attendanceRate: true,
									grade: true,
								},
							})
						: [];

				const gradesMap = new Map<number, any[]>();
				for (const g of grades) {
					const list = gradesMap.get(g.studentId) || [];
					list.push(g);
					gradesMap.set(g.studentId, list);
				}

				// Transform data structure to match frontend expectations while keeping payload ultra-slim
				const slimData = results.map((r) => ({
					...r,
					courseGrades: gradesMap.get(r.student.id) || [],
					financeSemesters: [],
					financeInstallments: [],
					financeCustomFields: [],
					financeTalanganInstallments: [],
				}));

				return {
					data: slimData,
					meta: {
						page,
						limit,
						total,
						totalPages,
					},
				};
			},
			CACHE_TTL_STUDENT_LIST,
		);

		// AKD-146: 8 syarat ACC Akademik dari satu aturan, dihitung di luar
		// cache agar selalu terbaru (KRS, nilai & ACC PA berubah di jalur lain)
		const accMap = await getAcademicAccRequirementsBulk(
			responsePayload.data.map((r: any) => r.student.id),
		);
		const dataWithAcc = responsePayload.data.map((r: any) => ({
			...r,
			decision: saringCatatanRahasia(context.user, r.decision),
			accRequirements: accMap.get(r.student.id) ?? null,
		}));

		return {
			success: true,
			data: dataWithAcc,
			meta: responsePayload.meta,
		};
	},
	{
		query: t.Optional(
			t.Object({
				page: t.Optional(t.String()),
				limit: t.Optional(t.String()),
				cohort: t.Optional(t.String()),
				rombel: t.Optional(t.String()),
				status: t.Optional(t.String()),
				search: t.Optional(t.String()),
				archived: t.Optional(t.String()),
				all: t.Optional(t.String()),
				includeWaiting: t.Optional(t.String()),
			}),
		),
	},
);
