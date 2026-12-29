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
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { allOdsReportsUploaded } from "../../lib/crm-checklist";
import { hasRole } from "../../lib/permissions";
import { requireRole } from "../../middleware/rbac";
import { fileService } from "../../modules/file/service/file.service";
import { syncAttendanceAggregate } from "../attendance";
import { crmWaitingPaymentGuard, invalidateCrmCaches } from "./crm";

export const crmDocumentRoutes = new Elysia()
	.onBeforeHandle(crmWaitingPaymentGuard)
	.get("/:id/crm/documents", async ({ params }) => {
		const id = Number(params.id);
		const docs = await db.query.crmDocuments.findMany({
			where: eq(crmDocuments.studentId, id),
			orderBy: [desc(crmDocuments.uploadedAt)],
			with: {
				uploadedBy: { columns: { fullName: true } },
				verifiedBy: { columns: { fullName: true } },
			},
		});

		const grouped = docs.reduce(
			(acc, doc) => {
				if (!acc[doc.documentKey]) acc[doc.documentKey] = [];
				acc[doc.documentKey].push(doc);
				return acc;
			},
			{} as Record<string, typeof docs>,
		);

		return { success: true, data: grouped };
	})
	.post(
		"/:id/crm/upload/:documentKey",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const id = Number(params.id);
			const documentKey = params.documentKey;

			const allowedKeys = [
				"parent_follow_up",
				"industry_monitoring",
				"vocab_book",
				"practice_attendance",
				"ods_report",
				"ods_documentation",
				"pramagang_report",
				"pramagang_documentation",
			];
			if (!allowedKeys.includes(documentKey)) {
				set.status = 400;
				return { success: false, message: "Document key tidak valid" };
			}

			const file = body.file as File;
			if (!file) {
				set.status = 400;
				return { success: false, message: "File tidak ditemukan" };
			}

			const MAX_SIZE = 10 * 1024 * 1024; // 10MB
			const allowedTypes = [
				"application/pdf",
				"image/jpeg",
				"image/png",
				"application/zip",
				"application/x-zip-compressed",
			];
			if (file.size > MAX_SIZE) {
				set.status = 400;
				return {
					success: false,
					message: "File terlalu besar (maksimal 10MB)",
				};
			}
			if (!allowedTypes.includes(file.type)) {
				set.status = 400;
				return {
					success: false,
					message: "Tipe file tidak diizinkan (PDF, JPG, PNG, ZIP)",
				};
			}

			// Upload via FileService — tidak boleh akses filesystem langsung
			let uploadResult: { id: string } | null = null;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					studentId: id,
					category: "identity",
					panel: "crm",
					documentKey,
					uploadedBy: user.id,
				});
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const fileUrl = `/files/${uploadResult.id}/download`;

			await db.insert(crmDocuments).values({
				studentId: id,
				documentKey,
				fileName: file.name,
				fileUrl,
				fileSize: file.size,
				mimeType: file.type,
				uploadedBy: user.id,
			});

			// Auto check corresponding CRM flag
			const flagMap: Record<string, string> = {
				ods_report: "isOds1Report",
				ods_1_report: "isOds1Report",
				ods_1: "isOds1Report",
				ods_2_report: "isOds2Report",
				ods_2: "isOds2Report",
				ods_3_report: "isOds3Report",
				ods_3: "isOds3Report",
				ods_4_report: "isOds4Report",
				ods_4: "isOds4Report",
				ods_5_report: "isOds5Report",
				ods_5: "isOds5Report",
				ods_documentation: "odsDocumentation",
				pramagang_report: "isPrammagangReport",
				pramagang_documentation: "isPrammagangDocumentation",
			};
			if (flagMap[documentKey]) {
				await db
					.update(crmData)
					.set({ [flagMap[documentKey]]: true, updatedAt: new Date() })
					.where(eq(crmData.studentId, id));
			}

			// Semua ODS sudah ada laporannya -> isOdsReport
			const allCrmDocs = await db.query.crmDocuments.findMany({
				where: eq(crmDocuments.studentId, id),
			});
			const hasAllOds = allOdsReportsUploaded(allCrmDocs);
			await db
				.update(crmData)
				.set({
					isOdsReport: hasAllOds,
					updatedAt: new Date(),
				})
				.where(eq(crmData.studentId, id));

			await invalidateCrmCaches(id);

			return { success: true, message: "File berhasil diupload" };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.get("/:id/crm/documents/:docId/download", async ({ params, set }) => {
		const docId = Number(params.docId);
		const doc = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.id, docId),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		const file = Bun.file(doc.fileUrl);
		if (!(await file.exists())) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan di server" };
		}

		return new Response(file, {
			headers: {
				"Content-Type": doc.mimeType || "application/octet-stream",
				"Content-Disposition": `inline; filename="${doc.fileName}"`,
			},
		});
	})
	.patch("/:id/crm/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);
		await db
			.update(crmDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(crmDocuments.id, Number(params.docId)));

		await invalidateCrmCaches(id);

		return { success: true };
	})
	.delete("/:id/crm/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);
		const docId = Number(params.docId);

		const doc = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.id, docId),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(crmDocuments).where(eq(crmDocuments.id, docId));

		if (doc.fileUrl) {
			const match = doc.fileUrl.match(/\/files\/([^/]+)\/download/);
			if (match?.[1]) {
				await fileService.deleteFile(match[1]).catch(() => {});
			}
		}

		// Check if any documents with the same documentKey remain for this student
		const remainingDocs = await db.query.crmDocuments.findMany({
			where: and(
				eq(crmDocuments.studentId, id),
				eq(crmDocuments.documentKey, doc.documentKey),
			),
		});

		if (remainingDocs.length === 0) {
			const flagMap: Record<string, string> = {
				ods_report: "isOds1Report",
				ods_1_report: "isOds1Report",
				ods_1: "isOds1Report",
				ods_2_report: "isOds2Report",
				ods_2: "isOds2Report",
				ods_3_report: "isOds3Report",
				ods_3: "isOds3Report",
				ods_4_report: "isOds4Report",
				ods_4: "isOds4Report",
				ods_5_report: "isOds5Report",
				ods_5: "isOds5Report",
				ods_documentation: "odsDocumentation",
				pramagang_report: "isPrammagangReport",
				pramagang_documentation: "isPrammagangDocumentation",
			};
			const crmUpdate: Record<string, any> = { updatedAt: new Date() };
			if (flagMap[doc.documentKey]) {
				crmUpdate[flagMap[doc.documentKey]] = false;
			}
			const odsIdxMap: Record<string, number> = {
				ods_1_report: 0,
				ods_1: 0,
				ods_report: 0,
				ods_2_report: 1,
				ods_2: 1,
				ods_3_report: 2,
				ods_3: 2,
				ods_4_report: 3,
				ods_4: 3,
				ods_5_report: 4,
				ods_5: 4,
				ods_6_report: 5,
				ods_7_report: 6,
				ods_8_report: 7,
				ods_9_report: 8,
				ods_10_report: 9,
			};
			if (odsIdxMap[doc.documentKey] !== undefined) {
				const crmRow = await db.query.crmData.findFirst({
					where: eq(crmData.studentId, id),
				});
				let odsList: any[] = [];
				if (crmRow?.odsDetails) {
					try {
						odsList =
							typeof crmRow.odsDetails === "string"
								? JSON.parse(crmRow.odsDetails)
								: (crmRow.odsDetails as any[]);
						if (!Array.isArray(odsList)) odsList = [];
					} catch {}
				}
				const idx = odsIdxMap[doc.documentKey];
				if (odsList[idx]) {
					odsList[idx] = { ...odsList[idx], isDone: false };
					crmUpdate.odsDetails = odsList;
				}
			}
			await db.update(crmData).set(crmUpdate).where(eq(crmData.studentId, id));
		}

		// Re-evaluate isOdsReport
		const allCrmDocs = await db.query.crmDocuments.findMany({
			where: eq(crmDocuments.studentId, id),
		});
		const hasAllOds = allOdsReportsUploaded(allCrmDocs);
		await db
			.update(crmData)
			.set({
				isOdsReport: hasAllOds,
				updatedAt: new Date(),
			})
			.where(eq(crmData.studentId, id));

		await invalidateCrmCaches(id);
		return { success: true };
	});
