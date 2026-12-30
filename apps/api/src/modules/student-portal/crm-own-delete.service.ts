import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { crmData, crmDocuments, students } from "../../db/schema";
import {
	type AuditActor,
	recordAuditEvent,
	recordFileAudit,
} from "../../lib/audit.service";
import { cacheInvalidatePattern } from "../../lib/cache";
import { invalidateCrmCaches } from "../../routes/student/crm";
import { fileService } from "../file/service/file.service";

export type DeleteResult = {
	status: number;
	success: boolean;
	message: string;
};

const ODS_INDEX: Record<string, number> = {
	ods_1_report: 0,
	ods_2_report: 1,
	ods_3_report: 2,
	ods_4_report: 3,
	ods_5_report: 4,
	ods_6_report: 5,
	ods_7_report: 6,
	ods_8_report: 7,
	ods_9_report: 8,
	ods_10_report: 9,
};

function deny(status: number, message: string): DeleteResult {
	return { status, success: false, message };
}

/** Laporan CRM yang sudah dinyatakan selesai di checklist staf. */
function isChecklistDone(crmRow: any, docKey: string): boolean {
	if (docKey === "pramagang_report") return Boolean(crmRow?.isPrammagangReport);
	const idx = ODS_INDEX[docKey];
	if (idx === undefined) return false;
	let ods: any[] = [];
	try {
		ods =
			typeof crmRow?.odsDetails === "string"
				? JSON.parse(crmRow.odsDetails)
				: (crmRow?.odsDetails ?? []);
	} catch {}
	return (
		Boolean(crmRow?.[`isOds${idx + 1}Report`]) || Boolean(ods[idx]?.isDone)
	);
}

/**
 * Mahasiswa menghapus laporan CRM miliknya selama masih menunggu diperiksa.
 * Ditolak bila sudah diverifikasi, sudah dicentang selesai, atau CRM sudah ACC.
 */
export async function deleteOwnCrmDocument(
	user: AuditActor & { id: number },
	studentId: number,
	docId: number,
	request?: Request,
): Promise<DeleteResult> {
	const userId = user.id;
	const student = await db.query.students.findFirst({
		where: eq(students.id, studentId),
		columns: { studentUserId: true },
	});
	if (!student || student.studentUserId !== userId) {
		return deny(403, "Anda tidak diizinkan menghapus dokumen mahasiswa lain");
	}
	const doc = await db.query.crmDocuments.findFirst({
		where: and(
			eq(crmDocuments.studentId, studentId),
			eq(crmDocuments.id, docId),
		),
	});
	if (!doc) return deny(404, "Dokumen tidak ditemukan");
	const crmRow = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (crmRow?.isAcc) {
		return deny(403, "Panel CRM sudah di-ACC. Dokumen tidak dapat dihapus.");
	}
	if (doc.isVerified || isChecklistDone(crmRow, doc.documentKey)) {
		return deny(403, "Laporan sudah diverifikasi CRM dan tidak dapat dihapus.");
	}

	await db
		.delete(crmDocuments)
		.where(
			and(eq(crmDocuments.studentId, studentId), eq(crmDocuments.id, docId)),
		);
	const fileId = doc.fileUrl?.match(/\/files\/([^/]+)\/download/)?.[1];
	if (fileId) await fileService.deleteFile(fileId).catch(() => {});
	await recordFileAudit({
		user,
		studentId,
		panel: "crm",
		action: "DOCUMENT_DELETED",
		entity: "crm_document",
		entityId: docId,
		targetLabel: `${doc.fileName || `Doc #${docId}`} (crm / ${doc.documentKey})`,
		beforeData: {
			documentKey: doc.documentKey,
			fileName: doc.fileName,
			fileUrl: doc.fileUrl,
			fileSize: doc.fileSize,
			isVerified: doc.isVerified ?? false,
		},
		afterData: null,
		summary: `Mahasiswa menghapus laporan "${doc.fileName || `#${docId}`}" pada panel CRM`,
		request,
	});
	await invalidateCrmCaches(studentId);
	await cacheInvalidatePattern(`cache:mahasiswa:${userId}:*`);
	return { status: 200, success: true, message: "Laporan berhasil dihapus" };
}

/** Mahasiswa menarik tautan video pra-magang selama belum disetujui. */
export async function deleteOwnPramagangVideo(
	user: AuditActor & { id: number },
	studentId: number,
	request?: Request,
): Promise<DeleteResult> {
	const userId = user.id;
	const crmRow = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (!crmRow?.pramagangVideoLink) {
		return deny(404, "Belum ada video pra-magang");
	}
	if (crmRow.isAcc) {
		return deny(403, "Panel CRM sudah di-ACC. Video tidak dapat dihapus.");
	}
	if (crmRow.pramagangVideoStatus === "DISETUJUI") {
		return deny(403, "Video sudah disetujui CRM dan tidak dapat dihapus.");
	}
	await db
		.update(crmData)
		.set({
			pramagangVideoLink: null,
			pramagangVideoStatus: "BELUM_DIUNGGAH",
			pramagangVideoNotes: null,
			pramagangVideoSubmittedAt: null,
			pramagangVideoReviewedAt: null,
			updatedAt: new Date(),
		})
		.where(eq(crmData.studentId, studentId));
	await recordAuditEvent({
		user,
		studentId,
		category: "student",
		panel: "crm",
		action: "CRM_VIDEO_DELETED",
		entity: "crm_data",
		entityId: studentId,
		targetLabel: "Tarik video pra-magang",
		beforeData: {
			pramagangVideoLink: crmRow.pramagangVideoLink,
			pramagangVideoStatus: crmRow.pramagangVideoStatus,
		},
		afterData: {
			pramagangVideoLink: null,
			pramagangVideoStatus: "BELUM_DIUNGGAH",
		},
		summary: "Mahasiswa menarik video pra-magang yang belum disetujui",
		request,
	});
	await invalidateCrmCaches(studentId);
	await cacheInvalidatePattern(`cache:mahasiswa:${userId}:*`);
	return { status: 200, success: true, message: "Video pra-magang dihapus" };
}
