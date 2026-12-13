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
	paInterviewLogs,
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
import {
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { hasRole } from "../../lib/permissions";
import { requireRole } from "../../middleware/rbac";
import { fileService } from "../../modules/file/service/file.service";

/**
 * Panel yang belum ACC. Sama dengan syarat di layar Keputusan Akhir: PMB, CRM,
 * Finance, Akademik, dan Magang (Dosen dan PA berada di bawah Akademik).
 */
async function panelsWithoutAcc(studentId: number): Promise<string[]> {
	const checks = [
		["PMB", pmbData],
		["CRM", crmData],
		["Finance", financeData],
		["Akademik", academicData],
		["Tim Magang", internshipData],
	] as const;
	const results = await Promise.all(
		checks.map(async ([label, table]) => {
			const [row] = await db
				.select({ isAcc: table.isAcc })
				.from(table as typeof crmData)
				.where(eq(table.studentId, studentId));
			return row?.isAcc ? null : label;
		}),
	);
	return results.filter((label): label is NonNullable<typeof label> =>
		Boolean(label),
	);
}

export const finalDecisionRoutes = new Elysia()
	.get("/:id/final-decision", async ({ params, set }) => {
		const id = Number(params.id);
		if (Number.isNaN(id)) {
			set.status = 400;
			return { success: false, message: "Invalid ID" };
		}

		const [
			decision,
			logs,
			student,
			pmb,
			crm,
			finance,
			academic,
			pa,
			internship,
			courses,
			academicDocs,
		] = await Promise.all([
			db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
				with: {
					decidedBy: true,
				},
			}),
			db.query.auditLogs.findMany({
				where: and(
					eq(auditLogs.entity, "final_decision"),
					eq(auditLogs.entityId, id),
				),
				orderBy: [desc(auditLogs.createdAt)],
				with: {
					user: true,
				},
			}),
			db.query.students.findFirst({
				where: eq(students.id, id),
			}),
			db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
				with: {
					accBy: { columns: { fullName: true } },
				},
			}),
			db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
				with: { accBy: { columns: { fullName: true } } },
			}),
			db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
				with: { accBy: { columns: { fullName: true } } },
			}),
			db.query.academicData.findFirst({
				where: eq(academicData.studentId, id),
				with: { accBy: { columns: { fullName: true } } },
			}),
			db.query.paData.findFirst({
				where: eq(paData.studentId, id),
				with: { accBy: { columns: { fullName: true } } },
			}),
			db.query.internshipData.findFirst({
				where: eq(internshipData.studentId, id),
				with: { accBy: { columns: { fullName: true } } },
			}),
			db.query.courseGrades.findMany({
				where: eq(courseGrades.studentId, id),
			}),
			db.query.academicDocuments.findMany({
				where: eq(academicDocuments.studentId, id),
			}),
		]);

		let dec = decision;
		if (!dec) {
			// Create default if not exists
			await db.insert(finalDecision).values({ studentId: id });
			dec = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
				with: {
					decidedBy: true,
				},
			});
		}

		const dosenIsAcc = courses.length > 0 && courses.every((c) => c.isAcc);
		const dosenAccAt = dosenIsAcc
			? new Date(
					Math.max(...courses.map((c) => new Date(c.accAt || 0).getTime())),
				)
			: null;

		return {
			success: true,
			data: {
				decision: dec,
				logs,
				student,
				academicData: academic,
				academicDocs: academicDocs.filter((d) =>
					[
						"taiwan_lol",
						"taiwan_loa",
						"taiwan_suhhan",
						"taiwan_suhan",
					].includes(d.documentKey),
				),
				pmbAcc: { isAcc: pmb?.isAcc, accAt: pmb?.accAt, accBy: pmb?.accBy },
				crmAcc: { isAcc: crm?.isAcc, accAt: crm?.accAt, accBy: crm?.accBy },
				financeAcc: {
					isAcc: finance?.isAcc,
					accAt: finance?.accAt,
					accBy: finance?.accBy,
				},
				academicAcc: {
					isAcc: academic?.isAcc,
					accAt: academic?.accAt,
					accBy: academic?.accBy,
				},
				paAcc: { isAcc: pa?.isAcc, accAt: pa?.accAt, accBy: pa?.accBy },
				internshipAcc: {
					isAcc: internship?.isAcc,
					accAt: internship?.accAt,
					accBy: internship?.accBy,
				},
				dosenAcc: { isAcc: dosenIsAcc, accAt: dosenAccAt },
				skDocumentUrl: dec?.skDocumentUrl || null,
			},
		};
	})
	.patch(
		"/:id/final-decision",
		async (context) => {
			const { params, body, set, request } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!hasRole(user, "superadmin", "evaluator")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			let prevDecision = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
			});
			if (!prevDecision) {
				await db.insert(finalDecision).values({ studentId: id });
				prevDecision = await db.query.finalDecision.findFirst({
					where: eq(finalDecision.studentId, id),
				});
			}

			// Menyatakan layak berangkat butuh ACC semua panel. Keputusan lain
			// (menunggu, interview, remedial) memang diambil sebelum semuanya ACC.
			if (
				(body as any).evaluatorDecision === "layak_berangkat" &&
				prevDecision?.evaluatorDecision !== "layak_berangkat"
			) {
				const missing = await panelsWithoutAcc(id);
				if (missing.length > 0) {
					set.status = 400;
					return {
						success: false,
						code: "PANEL_ACC_REQUIRED",
						message: `Belum bisa dinyatakan layak berangkat. Panel yang belum ACC: ${missing.join(", ")}.`,
					};
				}
			}

			await db
				.update(finalDecision)
				.set({
					evaluatorDecision: (body as any).evaluatorDecision,
					evaluatorNotes: (body as any).evaluatorNotes,
					decidedAt: new Date(),
					decidedBy: user.id,
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, id));

			const prevVal = prevDecision?.evaluatorDecision || "menunggu";
			const nextVal = (body as any).evaluatorDecision;
			if (
				prevVal !== nextVal ||
				(body as any).evaluatorNotes !== prevDecision?.evaluatorNotes
			) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "final_decision",
					action: "UPDATE_EVALUATOR_DECISION",
					entity: "final_decision",
					entityId: id,
					targetLabel: "Keputusan Final Evaluator",
					beforeData: {
						evaluatorDecision: prevVal,
						evaluatorNotes: prevDecision?.evaluatorNotes ?? null,
					},
					afterData: {
						evaluatorDecision: nextVal,
						evaluatorNotes: (body as any).evaluatorNotes ?? null,
					},
					reason: (body as any).evaluatorNotes ?? null,
					summary: `Mengubah keputusan kelulusan Evaluator dari "${prevVal}" menjadi "${nextVal}"`,
					details: {
						from: prevVal,
						to: nextVal,
					},
					request,
				});
			}

			return { success: true };
		},
		{
			body: t.Object({
				evaluatorDecision: t.String(),
				evaluatorNotes: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id/final-decision/director-approval",
		async (context) => {
			const { params, body, set, request } = context;
			const user = (context as any).user;
			const id = Number(params.id);
			const payload = body as {
				isApproved: boolean;
				departureDate?: string;
				notes?: string;
				skDocumentUrl?: string | null;
			};

			// Hanya superadmin yang bisa melakukan director approval
			if (user?.role !== "superadmin") {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			let prevRow = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
			});
			if (!prevRow) {
				await db.insert(finalDecision).values({ studentId: id });
				prevRow = await db.query.finalDecision.findFirst({
					where: eq(finalDecision.studentId, id),
				});
			}

			const student = await db.query.students.findFirst({
				where: eq(students.id, id),
			});

			if (payload.isApproved) {
				if (prevRow?.evaluatorDecision !== "layak_berangkat") {
					set.status = 400;
					return {
						success: false,
						message:
							"Mahasiswa belum dinyatakan layak berangkat oleh Evaluator",
					};
				}
				// Dihitung dari ACC panel: kolom students.overall_status tidak pernah
				// diperbarui. Persetujuan yang sudah ada tetap bisa diubah jadwalnya.
				const missing = prevRow?.isApprovedByDirector
					? []
					: await panelsWithoutAcc(id);
				if (missing.length > 0) {
					set.status = 400;
					return {
						success: false,
						code: "PANEL_ACC_REQUIRED",
						message: `Belum bisa disetujui. Panel yang belum ACC: ${missing.join(", ")}.`,
					};
				}
			}

			const departureDate = payload.departureDate
				? new Date(payload.departureDate)
				: prevRow?.departureDate;

			await db
				.update(finalDecision)
				.set({
					isApprovedByDirector: payload.isApproved,
					departureDate,
					notes: payload.notes !== undefined ? payload.notes : prevRow?.notes,
					skDocumentUrl:
						payload.skDocumentUrl !== undefined
							? payload.skDocumentUrl
							: prevRow?.skDocumentUrl,
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, id));

			await recordGraduationStatusAudit({
				user,
				studentId: id,
				panel: "final_decision",
				action: payload.isApproved
					? "DIRECTOR_APPROVED"
					: "DIRECTOR_APPROVAL_REVOKED",
				entity: "final_decision",
				entityId: id,
				targetLabel: `Persetujuan Direktur — ${student?.name || `#${id}`}`,
				beforeData: {
					isApprovedByDirector: Boolean(prevRow?.isApprovedByDirector),
					departureDate: prevRow?.departureDate ?? null,
				},
				afterData: {
					isApprovedByDirector: payload.isApproved,
					departureDate: departureDate ?? null,
					skDocumentUrl:
						payload.skDocumentUrl !== undefined
							? payload.skDocumentUrl
							: (prevRow?.skDocumentUrl ?? null),
				},
				reason: payload.notes ?? null,
				summary: payload.isApproved
					? `Memberikan Persetujuan Akhir Direktur untuk ${student?.name || `#${id}`}`
					: `Mencabut Persetujuan Akhir Direktur untuk ${student?.name || `#${id}`}`,
				request,
			});

			return {
				success: true,
				message: "Persetujuan direktur berhasil diperbarui",
			};
		},
		{
			body: t.Object({
				isApproved: t.Boolean(),
				departureDate: t.Optional(t.String()),
				notes: t.Optional(t.String()),
				skDocumentUrl: t.Optional(t.Union([t.String(), t.Null()])),
			}),
		},
	)
	.patch(
		"/:id/final-decision/confidential-notes",
		async ({ params, body, set, user }: any) => {
			if (user?.role !== "superadmin") {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const studentId = parseInt(params.id, 10);

			const row = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, studentId),
			});
			if (!row) {
				await db.insert(finalDecision).values({ studentId });
			}

			await db
				.update(finalDecision)
				.set({
					confidentialNotes: body.confidentialNotes,
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, studentId));

			return { success: true, message: "Catatan internal berhasil disimpan" };
		},
		{
			body: t.Object({
				confidentialNotes: t.String(),
			}),
		},
	)
	.post(
		"/:id/final-decision/sk-upload",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const studentId = Number(params.id);
			const file = (body as any).file as File;

			console.log(
				"[sk-upload] Hit with file:",
				file?.name,
				file?.type,
				file?.size,
			);

			if (user?.role !== "superadmin") {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			if (file?.type !== "application/pdf") {
				set.status = 400;
				return { success: false, message: "Harus berupa file PDF" };
			}
			if (file.size > 5 * 1024 * 1024) {
				set.status = 400;
				return { success: false, message: "Ukuran file maksimal 5MB" };
			}

			// Verify final decision row exists
			let row = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, studentId),
			});

			if (!row) {
				await db.insert(finalDecision).values({ studentId });
				row = await db.query.finalDecision.findFirst({
					where: eq(finalDecision.studentId, studentId),
				});
			}

			// Upload SK Direktur via FileService
			let fileUrl: string;
			try {
				const uploadResult = await fileService.uploadFile({
					file,
					studentId,
					category: "academic",
					panel: "akademik",
					documentKey: "sk_direktur",
					uploadedBy: user.id,
				});
				fileUrl = `/files/${uploadResult.id}/download`;
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			// Update row in DB
			await db
				.update(finalDecision)
				.set({
					skDocumentUrl: fileUrl,
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, studentId));

			await recordFileAudit({
				user,
				studentId,
				panel: "final_decision",
				action: "SK_DIREKTUR_UPLOADED",
				entity: "final_decision",
				entityId: studentId,
				targetLabel: `SK Direktur — ${file.name}`,
				beforeData: row?.skDocumentUrl
					? { skDocumentUrl: row.skDocumentUrl }
					: null,
				afterData: {
					skDocumentUrl: fileUrl,
					fileName: file.name,
					fileSize: file.size,
				},
				summary: `Mengunggah dokumen SK Direktur "${file.name}"`,
				request: context.request,
			});

			return {
				success: true,
				message: "SK Direktur berhasil diunggah",
				fileUrl,
			};
		},
		{
			type: "formdata",
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.delete(
		"/:id/final-decision/sk-document",
		async ({ params, set, user, request }: any) => {
			if (user?.role !== "superadmin") {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const studentId = Number(params.id);
			const prevRow = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, studentId),
			});

			await db
				.update(finalDecision)
				.set({
					skDocumentUrl: null,
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, studentId));

			await recordFileAudit({
				user,
				studentId,
				panel: "final_decision",
				action: "SK_DIREKTUR_DELETED",
				entity: "final_decision",
				entityId: studentId,
				targetLabel: "SK Direktur",
				beforeData: prevRow?.skDocumentUrl
					? { skDocumentUrl: prevRow.skDocumentUrl }
					: null,
				afterData: { skDocumentUrl: null },
				summary: "Menghapus dokumen SK Direktur",
				request,
			});

			return { success: true, message: "SK Direktur berhasil dihapus" };
		},
	)
	.get("/finalization", async ({ user, set }: any) => {
		if (user?.role !== "superadmin") {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const results = await db
			.select({
				student: students,
				pmb: pmbData,
				crm: crmData,
				finance: financeData,
				academic: academicData,
				pa: paData,
				internship: internshipData,
				decision: finalDecision,
			})
			.from(students)
			.leftJoin(pmbData, eq(students.id, pmbData.studentId))
			.leftJoin(crmData, eq(students.id, crmData.studentId))
			.leftJoin(financeData, eq(students.id, financeData.studentId))
			.leftJoin(academicData, eq(students.id, academicData.studentId))
			.leftJoin(paData, eq(students.id, paData.studentId))
			.leftJoin(internshipData, eq(students.id, internshipData.studentId))
			.leftJoin(finalDecision, eq(students.id, finalDecision.studentId))
			.where(
				and(
					eq(students.isArchived, false),
					eq(finalDecision.evaluatorDecision, "layak_berangkat"),
				),
			);

		const allCourseGrades = await db.select().from(courseGrades);

		const dataWithCourses = results.map((r) => {
			const courses = allCourseGrades.filter(
				(c) => c.studentId === r.student.id,
			);
			return { ...r, courseGrades: courses };
		});

		return { success: true, data: dataWithCourses };
	});
