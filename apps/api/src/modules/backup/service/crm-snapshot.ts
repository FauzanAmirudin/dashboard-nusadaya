/**
 * Arsip data Panel CRM dalam bentuk JSON (`00_Data/crm.json`), ditulis ke
 * folder backup per mahasiswa bersama berkasnya. Berisi isian CRM (ODS, video,
 * Tri Dharma, hafalan, status ACC), seluruh catatan orang tua/industri
 * termasuk yang diarsipkan, dan daftar berkas CRM.
 * Pemulihan sistem tetap memakai dump database; berkas ini untuk arsip.
 */
import { asc, eq } from "drizzle-orm";
import { db } from "../../../db";
import { crmData, crmDocuments, crmLogs, users } from "../../../db/schema";
import { wrap } from "./pmb-snapshot";

export async function collectCrmSnapshot(studentId: number) {
	const [crm, logs, documents] = await Promise.all([
		db.select().from(crmData).where(eq(crmData.studentId, studentId)),
		db
			.select({
				log: crmLogs,
				authorName: users.fullName,
			})
			.from(crmLogs)
			.leftJoin(users, eq(users.id, crmLogs.authorId))
			.where(eq(crmLogs.studentId, studentId))
			.orderBy(asc(crmLogs.id)),
		db
			.select()
			.from(crmDocuments)
			.where(eq(crmDocuments.studentId, studentId))
			.orderBy(asc(crmDocuments.id)),
	]);
	if (crm.length === 0 && logs.length === 0 && documents.length === 0) {
		return null;
	}
	return wrap(
		{
			crmData: crm[0] ?? null,
			logs: logs.map((row) => ({ ...row.log, authorName: row.authorName })),
			documents,
		},
		studentId,
	);
}
