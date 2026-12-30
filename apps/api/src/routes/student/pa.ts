import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicAttitudeLogs,
	academicData,
	academicDocuments,
	auditLogs,
	counselingLogs,
	courseGradeDocuments,
	courseGrades,
	crmData,
	crmDocuments,
	crmLogs,
	entrepreneurshipRecords,
	feeShareRecipients,
	finalDecision,
	financeData,
	financeDocuments,
	internalNotes,
	internshipData,
	internshipDocuments,
	paData,
	paDocuments,
	paHafalanSessions,
	paInterviewLogs,
	paStudentNotes,
	paTripartiteLogs,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbPaymentPlan,
	postInternshipDocs,
	students,
	users,
	vocabLogs,
	weeklyEvents,
} from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import { recordGraduationStatusAudit } from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { computePaVocabComplete, withCrmRow } from "../../lib/crm-store";
import { hasRole } from "../../lib/permissions";
import { syncStudentDerived } from "../../lib/student-sync";
import { requireRole } from "../../middleware/rbac";

/**
 * "Hafalan selesai" di CRM bersumber dari PA: total kosakata sesi hafalan
 * terhadap target PA. Keputusan manual CRM (dispensasi) tidak ditimpa. Bila
 * hafalan turun setelah ACC CRM, aturan ACC CRM ikut dievaluasi ulang.
 */
async function syncVocabWithCrm(
	studentId: number,
	context?: { user?: any; request?: Request },
) {
	try {
		await withCrmRow(
			studentId,
			{
				user: context?.user,
				request: context?.request,
				reason: "perubahan hafalan di panel PA",
				audit: { action: "CRM_VOCAB_SYNCED", label: "Sinkron hafalan dari PA" },
			},
			async (tx, current) => {
				if (current.vocabOverrideBy) return;
				const { isComplete } = await computePaVocabComplete(studentId, tx);
				if (Boolean(current.isVocabComplete) !== isComplete) {
					await tx
						.update(crmData)
						.set({ isVocabComplete: isComplete, updatedAt: new Date() })
						.where(eq(crmData.studentId, studentId));
				}
			},
		);
	} catch (err) {
		console.error("Gagal sinkronisasi hafalan ke CRM:", err);
	}
}

export const paRoutes = new Elysia()
	.get("/:id/pa", async (context) => {
		const id = Number(context.params.id);
		const [
			pa,
			vLogs,
			cLogs,
			tripartiteLogs,
			interviewLogs,
			hafalanSessions,
			studentNotes,
		] = await Promise.all([
			db.query.paData.findFirst({
				where: eq(paData.studentId, id),
				with: {
					accBy: { columns: { id: true, fullName: true } },
				},
			}),
			db.query.vocabLogs.findMany({
				where: eq(vocabLogs.studentId, id),
				orderBy: [desc(vocabLogs.date)],
			}),
			db.query.counselingLogs.findMany({
				where: eq(counselingLogs.studentId, id),
				orderBy: [desc(counselingLogs.date)],
			}),
			db.query.paTripartiteLogs.findMany({
				where: eq(paTripartiteLogs.studentId, id),
				orderBy: (logs, { desc }) => [desc(logs.contactDate)],
			}),
			db.query.paInterviewLogs.findMany({
				where: eq(paInterviewLogs.studentId, id),
				orderBy: (logs, { desc }) => [desc(logs.interviewDate)],
			}),
			db.query.paHafalanSessions
				.findMany({
					where: eq(paHafalanSessions.studentId, id),
					with: {
						createdByUser: { columns: { fullName: true, username: true } },
					},
					orderBy: [
						desc(paHafalanSessions.date),
						desc(paHafalanSessions.createdAt),
					],
				})
				.catch(() =>
					db
						.select()
						.from(paHafalanSessions)
						.where(eq(paHafalanSessions.studentId, id)),
				),
			db.query.paStudentNotes
				.findMany({
					where: eq(paStudentNotes.studentId, id),
					with: {
						createdByUser: { columns: { fullName: true, username: true } },
					},
					orderBy: [desc(paStudentNotes.date), desc(paStudentNotes.createdAt)],
				})
				.catch(() =>
					db
						.select()
						.from(paStudentNotes)
						.where(eq(paStudentNotes.studentId, id)),
				),
		]);

		let resolvedPa = pa;
		if (!resolvedPa) {
			await db.insert(paData).values({ studentId: id });
			resolvedPa = await db.query.paData.findFirst({
				where: eq(paData.studentId, id),
				with: { accBy: { columns: { id: true, fullName: true } } },
			});
		}

		return {
			success: true,
			data: {
				data: resolvedPa,
				vocabLogs: vLogs,
				counselingLogs: cLogs,
				tripartiteLogs: tripartiteLogs,
				interviewLogs: interviewLogs,
				hafalanSessions,
				studentNotes,
			},
		};
	})
	.patch(
		"/:id/pa",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!hasRole(user, "superadmin", "pmb", "akademik", "pa")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			// 1. Handle Dosen PA assignment to student record
			if ((body as any).paId !== undefined) {
				await db
					.update(students)
					.set({
						paId: (body as any).paId ? Number((body as any).paId) : null,
						updatedAt: new Date(),
					})
					.where(eq(students.id, id));
			}

			// 2. Handle PA checklist fields
			const hasChecklistFields =
				(body as any).counselingDone !== undefined ||
				(body as any).mentalStable !== undefined ||
				(body as any).disciplineGood !== undefined ||
				(body as any).vocabTarget !== undefined ||
				(body as any).disciplineNotes !== undefined;

			if (hasChecklistFields) {
				const pa = await db.query.paData.findFirst({
					where: eq(paData.studentId, id),
				});
				if (!pa) {
					await db.insert(paData).values({ studentId: id });
				}

				const currentPa = await db.query.paData.findFirst({
					where: eq(paData.studentId, id),
				});
				if (currentPa?.isAcc && !hasRole(user, "superadmin")) {
					set.status = 403;
					return { success: false, message: "Cannot edit after ACC" };
				}

				const updatePayload: Record<string, unknown> = {
					updatedAt: new Date(),
				};
				if ((body as any).counselingDone !== undefined)
					updatePayload.counselingDone = (body as any).counselingDone;
				if ((body as any).mentalStable !== undefined)
					updatePayload.mentalStable = (body as any).mentalStable;
				if ((body as any).disciplineGood !== undefined)
					updatePayload.disciplineGood = (body as any).disciplineGood;
				if ((body as any).vocabTarget !== undefined)
					updatePayload.vocabTarget = (body as any).vocabTarget;
				if ((body as any).disciplineNotes !== undefined)
					updatePayload.disciplineNotes = (body as any).disciplineNotes;

				await db
					.update(paData)
					.set(updatePayload)
					.where(eq(paData.studentId, id));

				// Update status
				const updatedPa = await db.query.paData.findFirst({
					where: eq(paData.studentId, id),
				});
				if (updatedPa) {
					const checks = [
						updatedPa.counselingDone,
						updatedPa.mentalStable,
						updatedPa.disciplineGood,
					];
					const completed = checks.filter(Boolean).length;
					let status: "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" =
						"BUTUH_PERHATIAN";
					if (updatedPa.isAcc) status = "ACC";
					else if (completed === 3) status = "AMAN";
					else if (completed > 0) status = "PROSES";

					await db
						.update(paData)
						.set({ status })
						.where(eq(paData.studentId, id));
				}

				if ((body as any).vocabTarget !== undefined) {
					await syncVocabWithCrm(id, {
						user,
						request: context.request,
					});
				}
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
				cacheInvalidatePattern("cache:crm:*"),
			]);

			return { success: true, message: "Data PA berhasil diperbarui" };
		},
		{
			body: t.Object({
				paId: t.Optional(t.Nullable(t.Number())),
				counselingDone: t.Optional(t.Boolean()),
				mentalStable: t.Optional(t.Boolean()),
				disciplineGood: t.Optional(t.Boolean()),
				vocabTarget: t.Optional(t.Number()),
				disciplineNotes: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/:id/pa/vocabulary",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!hasRole(user, "pa", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			await db.insert(vocabLogs).values({
				studentId: id,
				addedWords: (body as any).addedWords,
				date: new Date((body as any).date),
				notes: (body as any).notes,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				addedWords: t.Number(),
				date: t.String(),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.delete("/:id/pa/vocabulary/:logId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		const logId = Number(params.logId);

		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		await db.delete(vocabLogs).where(eq(vocabLogs.id, logId));

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.post(
		"/:id/pa/counseling",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!hasRole(user, "pa", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			await db.insert(counselingLogs).values({
				studentId: id,
				type: (body as any).type || "konseling",
				condition: (body as any).condition,
				date: new Date((body as any).date),
				notes: (body as any).notes,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				type: t.Optional(t.String()),
				condition: t.String(),
				date: t.String(),
				notes: t.String(),
			}),
		},
	)
	.delete("/:id/pa/counseling/:logId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		const logId = Number(params.logId);

		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		await db.delete(counselingLogs).where(eq(counselingLogs.id, logId));

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.post(
		"/:id/pa/hafalan",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);
			if (!hasRole(user, "pa", "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const {
				language,
				languageCustom,
				vocabCount,
				sentenceCount,
				vocabList,
				sentenceList,
				notes,
				date,
			} = body as any;

			const cleanVocabList = Array.isArray(vocabList)
				? vocabList.map((v: any) => String(v).trim()).filter(Boolean)
				: [];
			const cleanSentenceList = Array.isArray(sentenceList)
				? sentenceList.map((s: any) => String(s).trim()).filter(Boolean)
				: [];

			const finalVocabCount =
				vocabCount !== undefined && vocabCount !== null
					? Number(vocabCount) || 0
					: cleanVocabList.length;
			const finalSentenceCount =
				sentenceCount !== undefined && sentenceCount !== null
					? Number(sentenceCount) || 0
					: cleanSentenceList.length;

			const inserted = await db
				.insert(paHafalanSessions)
				.values({
					studentId: id,
					language: language || "Bahasa Asing",
					languageCustom: languageCustom ?? null,
					vocabCount: finalVocabCount,
					sentenceCount: finalSentenceCount,
					vocabList: cleanVocabList,
					sentenceList: cleanSentenceList,
					notes: notes ? String(notes).trim() : null,
					date: date ? new Date(date) : new Date(),
					createdAt: date ? new Date(date) : new Date(),
					createdBy: user.id,
				})
				.returning();

			await syncVocabWithCrm(id, {
				user,
				request: context.request,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
				cacheInvalidatePattern("cache:crm:*"),
			]);

			return { success: true, data: inserted[0] };
		},
		{
			body: t.Object({
				language: t.Optional(t.String()),
				languageCustom: t.Optional(t.Nullable(t.String())),
				vocabCount: t.Optional(t.Number()),
				sentenceCount: t.Optional(t.Number()),
				vocabList: t.Optional(t.Array(t.String())),
				sentenceList: t.Optional(t.Array(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
				date: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id/pa/hafalan/:logId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pa", "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const logId = Number(params.logId);
			const {
				language,
				languageCustom,
				vocabCount,
				sentenceCount,
				vocabList,
				sentenceList,
				notes,
				date,
			} = body as any;

			const updateData: any = {
				updatedAt: new Date(),
			};

			if (language !== undefined) {
				updateData.language = language;
			}
			if (languageCustom !== undefined) {
				updateData.languageCustom = languageCustom
					? languageCustom.trim()
					: null;
			}
			if (vocabCount !== undefined) {
				updateData.vocabCount = Number(vocabCount) || 0;
			}
			if (sentenceCount !== undefined) {
				updateData.sentenceCount = Number(sentenceCount) || 0;
			}
			if (vocabList !== undefined) {
				updateData.vocabList = Array.isArray(vocabList)
					? vocabList.map((v: any) => String(v).trim()).filter(Boolean)
					: [];
			}
			if (sentenceList !== undefined) {
				updateData.sentenceList = Array.isArray(sentenceList)
					? sentenceList.map((s: any) => String(s).trim()).filter(Boolean)
					: [];
			}
			if (notes !== undefined) {
				updateData.notes = notes ? String(notes).trim() : null;
			}
			if (date) {
				updateData.date = new Date(date);
				updateData.createdAt = new Date(date);
			}

			await db
				.update(paHafalanSessions)
				.set(updateData)
				.where(eq(paHafalanSessions.id, logId));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				language: t.Optional(t.String()),
				languageCustom: t.Optional(t.Nullable(t.String())),
				vocabCount: t.Optional(t.Number()),
				sentenceCount: t.Optional(t.Number()),
				vocabList: t.Optional(t.Array(t.String())),
				sentenceList: t.Optional(t.Array(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
				date: t.Optional(t.String()),
			}),
		},
	)
	.delete("/:id/pa/hafalan/:logId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pa", "akademik", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const logId = Number(params.logId);

		await db.delete(paHafalanSessions).where(eq(paHafalanSessions.id, logId));

		await syncVocabWithCrm(id, {
			user,
			request: context.request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
			cacheInvalidatePattern("cache:crm:*"),
		]);

		return { success: true };
	})
	.post(
		"/:id/pa/student-notes",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);
			if (!hasRole(user, "pa", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const { type, content, date, category } = body as any;
			const noteDate = date ? new Date(date) : new Date();
			const noteCategory = category ? String(category).trim() : "umum";

			const inserted = await db
				.insert(paStudentNotes)
				.values({
					studentId: id,
					type,
					content,
					date: noteDate,
					category: noteCategory,
					createdAt: noteDate,
					createdBy: user.id,
				})
				.returning();

			await syncVocabWithCrm(id, {
				user,
				request: context.request,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
				cacheInvalidatePattern("cache:crm:*"),
			]);

			return { success: true, data: inserted[0] };
		},
		{
			body: t.Object({
				type: t.String(),
				content: t.String(),
				date: t.Optional(t.Nullable(t.String())),
				category: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.patch(
		"/:id/pa/student-notes/:noteId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pa", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const noteId = Number(params.noteId);
			const { content, date, category } = body as any;
			const updateData: any = { updatedAt: new Date() };
			if (content !== undefined) updateData.content = content;
			if (date !== undefined)
				updateData.date = date ? new Date(date) : new Date();
			if (category !== undefined)
				updateData.category = category ? String(category).trim() : "umum";

			await db
				.update(paStudentNotes)
				.set(updateData)
				.where(eq(paStudentNotes.id, noteId));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				content: t.Optional(t.String()),
				date: t.Optional(t.Nullable(t.String())),
				category: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.delete("/:id/pa/student-notes/:noteId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const noteId = Number(params.noteId);

		await db.delete(paStudentNotes).where(eq(paStudentNotes.id, noteId));

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.post("/:id/pa/acc", async ({ params, set, user, request }: any) => {
		if (!hasRole(user, "pa", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const pa = await db.query.paData.findFirst({
			where: eq(paData.studentId, id),
		});
		if (!pa?.counselingDone || !pa?.mentalStable || !pa?.disciplineGood) {
			set.status = 400;
			return {
				success: false,
				message:
					"Semua indikator evaluasi PA (Konseling, Mental Stabil, Disiplin) harus selesai sebelum memberikan ACC.",
			};
		}
		await db
			.update(paData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
				updatedAt: new Date(),
			})
			.where(eq(paData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "pa",
			action: "PA_ACC_GRANTED",
			entity: "pa_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Pembimbing Akademik",
			beforeData: { isAcc: Boolean(pa.isAcc), status: pa.status ?? null },
			afterData: { isAcc: true, status: "ACC" },
			summary: "Memberikan ACC kelayakan pada panel PA",
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.delete("/:id/pa/acc", async ({ params, set, user, request, query }: any) => {
		if (!hasRole(user, "pa", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const revoked = await beforeAccRevoke({
			studentId: id,
			panel: "pa",
			user,
			reason: (query?.alasan ?? "") as string,
		});
		if (revoked) {
			set.status = revoked.status;
			return { success: false, message: revoked.message };
		}
		const pa = await db.query.paData.findFirst({
			where: eq(paData.studentId, id),
		});
		let fallbackStatus: "AMAN" | "PROSES" | "BUTUH_PERHATIAN" =
			"BUTUH_PERHATIAN";
		if (pa) {
			const checks = [pa.counselingDone, pa.mentalStable, pa.disciplineGood];
			const completed = checks.filter(Boolean).length;
			fallbackStatus =
				completed === 3 ? "AMAN" : completed > 0 ? "PROSES" : "BUTUH_PERHATIAN";
		}
		await db
			.update(paData)
			.set({
				isAcc: false,
				accAt: null,
				accBy: null,
				status: fallbackStatus,
				updatedAt: new Date(),
			})
			.where(eq(paData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "pa",
			action: "PA_ACC_REVOKED",
			entity: "pa_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Pembimbing Akademik",
			beforeData: {
				isAcc: Boolean(pa?.isAcc),
				status: pa?.status ?? null,
			},
			afterData: { isAcc: false, status: fallbackStatus },
			summary: `Membatalkan ACC panel PA (status kembali menjadi ${fallbackStatus})`,
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.post("/:id/pa/tripartite", async ({ params, body, set, user }: any) => {
		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const b = body as any;
		await db.insert(paTripartiteLogs).values({
			studentId: id,
			contactDate: new Date(b.contactDate || b.date || Date.now()),
			contactName: b.contactName || b.parentName || null,
			contactType: b.contactType || b.contactMethod || "Orang Tua",
			summary: b.summary || b.topic || "-",
			result: b.result || null,
			createdBy: user.id,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.delete("/:id/pa/tripartite/:logId", async ({ params, set, user }: any) => {
		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const logId = Number(params.logId);

		await db.delete(paTripartiteLogs).where(eq(paTripartiteLogs.id, logId));

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.post("/:id/pa/interview", async ({ params, body, set, user }: any) => {
		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const b = body as any;
		await db.insert(paInterviewLogs).values({
			studentId: id,
			interviewDate: new Date(b.interviewDate || b.date || Date.now()),
			companyName: b.companyName || b.company || "N/A",
			country: b.country || null,
			result: b.result || "Menunggu",
			notes: b.notes || null,
			createdBy: user.id,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.delete("/:id/pa/interview/:logId", async ({ params, set, user }: any) => {
		if (!hasRole(user, "pa", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const logId = Number(params.logId);

		await db.delete(paInterviewLogs).where(eq(paInterviewLogs.id, logId));

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	});
