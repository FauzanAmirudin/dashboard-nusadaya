import { eq } from "drizzle-orm";
import { db } from "../db";
import { crmData } from "../db/schema";
import { computeCrmChecklist, crmStatusFor } from "./crm-checklist";

/**
 * Hitung ulang status CRM dari 12 indikator. ACC dicabut otomatis bila ada
 * indikator yang tidak lagi terpenuhi.
 */
export async function syncCrmStatus(studentId: number) {
	const crm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (!crm) return;
	const { completedCount, totalChecks } = computeCrmChecklist(crm);
	const incomplete = completedCount < totalChecks;
	const keepAcc = Boolean(crm.isAcc) && !incomplete;
	await db
		.update(crmData)
		.set({
			status: crmStatusFor(completedCount, totalChecks, keepAcc),
			...(crm.isAcc && incomplete
				? { isAcc: false, accAt: null, accBy: null }
				: {}),
		})
		.where(eq(crmData.studentId, studentId));
}
