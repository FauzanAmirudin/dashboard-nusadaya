import { and, desc, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../../db";
import { crmDocuments } from "../../db/schema";
import { recordFileAudit } from "../../lib/audit.service";
import { hasRole } from "../../lib/permissions";
import { crmWaitingPaymentGuard, invalidateCrmCaches } from "./crm";

/**
 * Berkas CRM (dipisah dari crm.ts). Unggahan memakai POST
 * /students/:id/crm/documents dan hapus memakai DELETE
 * /students/:id/:panel/documents/:docId di documents.ts: rute hapus khusus
 * staf di sini dulu mendahuluinya sehingga mahasiswa selalu ditolak saat
 * menghapus berkasnya sendiri dari portal.
 */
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
	// Route upload lama (F5): tidak dipakai web, dan dulu mencentang checklist
	// tanpa review serta memakai aturan berkas berbeda (10 MB, ZIP, kategori
	// "identity"). Semua unggahan CRM memakai POST /students/:id/crm/documents.
	.post("/:id/crm/upload/:documentKey", ({ set }) => {
		set.status = 410;
		return {
			success: false,
			code: "CRM_UPLOAD_ROUTE_MOVED",
			message:
				"Route ini sudah tidak dipakai. Unggah berkas CRM lewat POST /students/:id/crm/documents (field documentKey dan file).",
		};
	})
	// Berkas tersimpan lewat FileService: arahkan ke route unduh berkas resmi
	.get("/:id/crm/documents/:docId/download", async ({ params, set }) => {
		const doc = await db.query.crmDocuments.findFirst({
			where: and(
				eq(crmDocuments.id, Number(params.docId)),
				eq(crmDocuments.studentId, Number(params.id)),
			),
		});
		if (!doc?.fileUrl?.startsWith("/files/")) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}
		set.status = 302;
		set.headers.location = doc.fileUrl;
		return { success: true };
	})
	.patch("/:id/crm/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);
		const docId = Number(params.docId);
		const prevDoc = await db.query.crmDocuments.findFirst({
			where: and(eq(crmDocuments.id, docId), eq(crmDocuments.studentId, id)),
		});
		if (!prevDoc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db
			.update(crmDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(crmDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: id,
			panel: "crm",
			action: "DOCUMENT_VERIFIED",
			entity: "crm_document",
			entityId: docId,
			targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (crm${prevDoc?.documentKey ? ` / ${prevDoc.documentKey}` : ""})`,
			beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
			afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
			summary: `Memverifikasi berkas CRM "${prevDoc?.fileName || `#${docId}`}"`,
			request: context.request,
		});

		await invalidateCrmCaches(id);

		return { success: true };
	});
