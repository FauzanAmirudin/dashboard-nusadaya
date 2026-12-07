/**
 * Arsip data Panel PMB dalam bentuk JSON, ikut ditulis ke folder backup agar
 * isian (bukan hanya berkas) tersimpan bersama dokumen mahasiswa.
 * Pemulihan sistem tetap memakai dump database; berkas ini untuk arsip.
 */
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../../db";
import {
	feeDisbursementLogs,
	feeShareRecipients,
	pmbChecklistHistory,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbFormResponseRevisions,
	pmbFormResponses,
	pmbFormTokens,
	pmbPaymentPlan,
	studentFriendContacts,
	studentHealth,
	studentParents,
	students,
	users,
} from "../../../db/schema";
import { calculateChecksum } from "../../file/utils/checksum";

export const PMB_SNAPSHOT_VERSION = 1;

export interface DataFile {
	path: string;
	size: number;
	checksum: string;
	studentId: number | null;
}

export function wrap(data: Record<string, unknown>, studentId: number | null) {
	const body = JSON.stringify(data);
	return {
		schemaVersion: PMB_SNAPSHOT_VERSION,
		generatedAt: new Date().toISOString(),
		studentId,
		// Checksum atas JSON.stringify(data) tanpa spasi
		checksum: calculateChecksum(Buffer.from(body)),
		data: JSON.parse(body),
	};
}

async function formResponsesWithHistory(studentId?: number) {
	const responses = await db
		.select()
		.from(pmbFormResponses)
		.where(
			studentId === undefined
				? undefined
				: eq(pmbFormResponses.studentId, studentId),
		)
		.orderBy(asc(pmbFormResponses.id));
	if (responses.length === 0) {
		return { responses, tokens: [], revisions: [] };
	}
	const [tokens, revisions] = await Promise.all([
		db
			.select()
			.from(pmbFormTokens)
			.where(
				inArray(
					pmbFormTokens.id,
					responses.map((r) => r.tokenId),
				),
			),
		db
			.select()
			.from(pmbFormResponseRevisions)
			.where(
				inArray(
					pmbFormResponseRevisions.responseId,
					responses.map((r) => r.id),
				),
			)
			.orderBy(asc(pmbFormResponseRevisions.id)),
	]);
	return { responses, tokens, revisions };
}

export async function collectPmbSnapshot(studentId: number) {
	const [student] = await db
		.select()
		.from(students)
		.where(eq(students.id, studentId));
	if (!student) return null;

	const [
		accounts,
		health,
		parents,
		friendContacts,
		pmb,
		paymentPlan,
		documents,
		feeRecipients,
		feeLogs,
		pmbFees,
		checklistHistory,
		form,
	] = await Promise.all([
		student.studentUserId
			? db
					// Tanpa passwordHash
					.select({
						id: users.id,
						username: users.username,
						fullName: users.fullName,
						email: users.email,
						phone: users.phone,
						profilePhotoUrl: users.profilePhotoUrl,
						createdAt: users.createdAt,
					})
					.from(users)
					.where(eq(users.id, student.studentUserId))
			: Promise.resolve([]),
		db
			.select()
			.from(studentHealth)
			.where(eq(studentHealth.studentId, studentId)),
		db
			.select()
			.from(studentParents)
			.where(eq(studentParents.studentId, studentId)),
		db
			.select()
			.from(studentFriendContacts)
			.where(eq(studentFriendContacts.studentId, studentId)),
		db.select().from(pmbData).where(eq(pmbData.studentId, studentId)),
		db
			.select()
			.from(pmbPaymentPlan)
			.where(eq(pmbPaymentPlan.studentId, studentId)),
		db.select().from(pmbDocuments).where(eq(pmbDocuments.studentId, studentId)),
		db
			.select()
			.from(feeShareRecipients)
			.where(eq(feeShareRecipients.studentId, studentId)),
		db
			.select()
			.from(feeDisbursementLogs)
			.where(eq(feeDisbursementLogs.studentId, studentId)),
		db
			.select()
			.from(pmbFeeDisbursements)
			.where(eq(pmbFeeDisbursements.studentId, studentId)),
		db
			.select()
			.from(pmbChecklistHistory)
			.where(eq(pmbChecklistHistory.studentId, studentId))
			.orderBy(desc(pmbChecklistHistory.id)),
		formResponsesWithHistory(studentId),
	]);

	return wrap(
		{
			student,
			account: accounts[0] ?? null,
			health: health[0] ?? null,
			parents,
			friendContacts,
			pmbData: pmb[0] ?? null,
			paymentPlan: paymentPlan[0] ?? null,
			documents,
			feeShareRecipients: feeRecipients,
			feeDisbursementLogs: feeLogs,
			pmbFeeDisbursements: pmbFees,
			checklistHistory,
			formResponses: form.responses,
			formTokens: form.tokens,
			formResponseRevisions: form.revisions,
		},
		studentId,
	);
}

/** Seluruh formulir pendaftaran, termasuk yang belum atau tidak disetujui */
export async function collectFormResponsesSnapshot() {
	const form = await formResponsesWithHistory();
	return wrap(
		{
			formResponses: form.responses,
			formTokens: form.tokens,
			formResponseRevisions: form.revisions,
		},
		null,
	);
}

export async function writeDataFile(
	outputDir: string,
	relPath: string,
	content: unknown,
	studentId: number | null,
): Promise<DataFile> {
	const buffer = Buffer.from(JSON.stringify(content, null, 2), "utf-8");
	const destination = join(outputDir, relPath);
	await mkdir(dirname(destination), { recursive: true });
	await Bun.write(destination, buffer);
	return {
		path: relPath.replace(/\\/g, "/"),
		size: buffer.length,
		checksum: calculateChecksum(buffer),
		studentId,
	};
}
