import { and, eq, isNull, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	academicData,
	crmData,
	finalDecision,
	financeData,
	internshipData,
	paData,
	paHafalanSessions,
	pmbData,
	students,
	users,
} from "../db/schema";
import {
	cacheDel,
	cacheGet,
	cacheInvalidatePattern,
	cacheSet,
} from "../lib/cache";
import { computeCrmChecklist } from "../lib/crm-checklist";
import { computeFinanceProgress } from "../lib/finance-progress";
import {
	getInternshipChecks,
	invalidateMagangCaches,
	upsertInternshipFlags,
} from "../lib/magang-sync";
import { PMB_REQUIRED_DOC_FIELDS } from "../lib/pmb-acc-requirements";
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
import { mahasiswaCrmRoutes } from "./mahasiswa-crm";
import { mahasiswaPanelRoutes } from "./mahasiswa-panel";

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
				skDocumentUrl: decision?.isApprovedByDirector
					? decision.skDocumentUrl
					: null,
			},
			evaluator: {
				evaluatorDecision: decision?.evaluatorDecision,
				isApprovedByDirector: decision?.isApprovedByDirector,
				decidedAt: decision?.decidedAt,
				skDocumentUrl: decision?.isApprovedByDirector
					? decision.skDocumentUrl
					: null,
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
	.use(mahasiswaPanelRoutes)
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
	.use(mahasiswaCrmRoutes)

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
