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
	overseasProgramChecklists,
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
import { divisiBelumAcc } from "../../lib/acc-divisi";
import {
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { hasRole, saringCatatanRahasia } from "../../lib/permissions";
import { requireRole } from "../../middleware/rbac";
import { pilihPercobaanTerbaik } from "../../modules/academic/nilai-terbaik";
import { fileService } from "../../modules/file/service/file.service";

export const finalDecisionRoutes = new Elysia()
	.get("/:id/final-decision", async ({ params, set, user }: any) => {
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
			overseas,
		] = await Promise.all([
			db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
				with: {
					decidedBy: { columns: { id: true, fullName: true } },
				},
			}),
			db.query.auditLogs.findMany({
				where: and(
					eq(auditLogs.entity, "final_decision"),
					eq(auditLogs.entityId, id),
				),
				orderBy: [desc(auditLogs.createdAt)],
				with: {
					user: { columns: { id: true, fullName: true } },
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
			db.query.overseasProgramChecklists.findFirst({
				where: eq(overseasProgramChecklists.studentId, id),
			}),
		]);

		let dec = decision;
		if (!dec) {
			// Create default if not exists
			await db.insert(finalDecision).values({ studentId: id });
			dec = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, id),
				with: {
					decidedBy: { columns: { id: true, fullName: true } },
				},
			});
		}

		const mk = pilihPercobaanTerbaik(courses);
		const dosenIsAcc = mk.length > 0 && mk.every((c) => c.isAcc);
		const dosenAccAt = dosenIsAcc
			? new Date(Math.max(...mk.map((c) => new Date(c.accAt || 0).getTime())))
			: null;

		return {
			success: true,
			data: {
				decision: saringCatatanRahasia(user, dec),
				logs,
				student,
				academicData: {
					...academic,
					taiwanCohort: overseas?.programType === "taiwan",
					taiwanPasFotoChecked: overseas?.pasFotoChecked ?? false,
					taiwanCvChecked: overseas?.cvChecked ?? false,
					taiwanKtmChecked: overseas?.ktmChecked ?? false,
					taiwanKhsChecked: overseas?.khsChecked ?? false,
					taiwanSl21Checked: overseas?.sl21Checked ?? false,
					taiwanAktifChecked: overseas?.aktifChecked ?? false,
					taiwanGapYearChecked: overseas?.gapYearChecked ?? false,
					taiwanPddiktiChecked: overseas?.pddiktiChecked ?? false,
					taiwanPribadiChecked: overseas?.pribadiChecked ?? false,
				},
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

			const { evaluatorDecision, evaluatorNotes } = body;
			// Satu langkah: Layak Berangkat sekaligus persetujuan Direktur.
			const isApproved = evaluatorDecision === "layak_berangkat";

			if (!isApproved && !evaluatorNotes?.trim()) {
				set.status = 400;
				return {
					success: false,
					message: "Alasan wajib diisi untuk keputusan Belum Layak.",
				};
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

			// Menetapkan Layak Berangkat butuh ACC semua divisi. Menyimpan ulang
			// catatan untuk mahasiswa yang sudah disetujui tidak diperiksa lagi.
			const alreadyApproved =
				prevDecision?.evaluatorDecision === "layak_berangkat" &&
				Boolean(prevDecision?.isApprovedByDirector);
			if (isApproved && !alreadyApproved) {
				const belum = await divisiBelumAcc(id);
				if (belum.length > 0) {
					set.status = 400;
					return {
						success: false,
						code: "PANEL_ACC_REQUIRED",
						message: `Belum bisa ditetapkan Layak Berangkat. Divisi yang belum ACC: ${belum.join(", ")}.`,
					};
				}
			}

			const prevVal = prevDecision?.evaluatorDecision || "menunggu";
			const decisionChanged = prevVal !== evaluatorDecision;
			const approvalChanged =
				Boolean(prevDecision?.isApprovedByDirector) !== isApproved;

			await db
				.update(finalDecision)
				.set({
					evaluatorDecision,
					evaluatorNotes,
					isApprovedByDirector: isApproved,
					// SK lama tidak berlaku lagi bila mahasiswa menjadi Belum Layak.
					...(isApproved ? {} : { skDocumentUrl: null }),
					// Tanggal penetapan tercetak di SK: tidak bergeser bila hanya catatan yang diubah.
					...(decisionChanged || approvalChanged
						? { decidedAt: new Date(), decidedBy: user.id }
						: {}),
					updatedAt: new Date(),
				})
				.where(eq(finalDecision.studentId, id));

			if (
				decisionChanged ||
				(evaluatorNotes ?? null) !== (prevDecision?.evaluatorNotes ?? null)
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
						evaluatorDecision,
						evaluatorNotes: evaluatorNotes ?? null,
					},
					reason: evaluatorNotes ?? null,
					summary: `Mengubah keputusan kelulusan Evaluator dari "${prevVal}" menjadi "${evaluatorDecision}"`,
					details: { from: prevVal, to: evaluatorDecision },
					request,
				});
			}

			if (approvalChanged) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "final_decision",
					action: isApproved
						? "DIRECTOR_APPROVED"
						: "DIRECTOR_APPROVAL_REVOKED",
					entity: "final_decision",
					entityId: id,
					targetLabel: "Persetujuan Direktur",
					beforeData: {
						isApprovedByDirector: Boolean(prevDecision?.isApprovedByDirector),
						skDocumentUrl: prevDecision?.skDocumentUrl ?? null,
					},
					afterData: {
						isApprovedByDirector: isApproved,
						skDocumentUrl: isApproved
							? (prevDecision?.skDocumentUrl ?? null)
							: null,
					},
					reason: evaluatorNotes ?? null,
					summary: isApproved
						? "Layak Berangkat ditetapkan sekaligus sebagai Persetujuan Direktur"
						: "Persetujuan Direktur dicabut karena keputusan menjadi Belum Layak",
					request,
				});
			}

			return { success: true };
		},
		{
			body: t.Object({
				evaluatorDecision: t.Union([
					t.Literal("layak_berangkat"),
					t.Literal("remedial"),
				]),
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

			// Superadmin dan Evaluator (Direktur) yang dapat menyetujui
			if (!hasRole(user, "superadmin", "evaluator")) {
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
					: await divisiBelumAcc(id);
				if (missing.length > 0) {
					set.status = 400;
					return {
						success: false,
						code: "PANEL_ACC_REQUIRED",
						message: `Belum bisa disetujui. Divisi yang belum ACC: ${missing.join(", ")}.`,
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

			if (!hasRole(user, "superadmin", "evaluator")) {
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
			if (!hasRole(user, "superadmin", "evaluator")) {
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
