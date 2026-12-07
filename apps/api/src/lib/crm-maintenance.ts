import { eq } from "drizzle-orm";
import { db } from "../db";
import { crmData } from "../db/schema";
import { recordAuditEvent } from "./audit.service";
import { computeCrmChecklist, crmStatusFor } from "./crm-checklist";

/**
 * Selaraskan kolom `status` CRM dengan ACC dan checklist 12 indikator.
 * Hanya status yang diubah; ACC tidak pernah dicabut di sini. Aman dijalankan
 * berulang kali (hanya baris yang tidak sesuai yang disentuh), dan setiap
 * baris yang diubah tercatat di audit `CRM_STATUS_ALIGNED`.
 */
export async function alignCrmStatus() {
	const rows = await db.select().from(crmData);
	let changed = 0;
	for (const row of rows) {
		const checklist = computeCrmChecklist(row);
		const expected = crmStatusFor(
			Boolean(row.isAcc),
			checklist.completed,
			checklist.total,
		);
		if (row.status === expected) continue;
		await db
			.update(crmData)
			.set({ status: expected })
			.where(eq(crmData.studentId, row.studentId));
		await recordAuditEvent({
			userId: null,
			actorName: "Sistem",
			actorRole: "system",
			studentId: row.studentId,
			category: "student",
			panel: "crm",
			action: "CRM_STATUS_ALIGNED",
			entity: "crm_data",
			entityId: row.studentId,
			targetLabel: "Status Panel CRM",
			beforeData: { status: row.status ?? null },
			afterData: {
				status: expected,
				isAcc: Boolean(row.isAcc),
				completed: checklist.completed,
				total: checklist.total,
			},
			summary: `Status CRM diselaraskan otomatis: ${row.status ?? "-"} → ${expected}`,
		});
		changed++;
	}
	if (changed > 0) {
		console.log(`[CRM] ${changed} status panel CRM diselaraskan`);
	}
	return changed;
}
