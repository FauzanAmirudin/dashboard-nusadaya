import { refreshCrmStatus } from "./crm-store";
import { notifyChange } from "./realtime";

/**
 * Hitung ulang status CRM dari checklist. ACC dicabut otomatis (tercatat di
 * audit) bila butir syaratnya tidak lagi terpenuhi; lihat reconcileCrmStatus.
 */
export async function syncCrmStatus(studentId: number) {
	const updates = await refreshCrmStatus(studentId, {
		reason: "perubahan data turunan",
	});
	if (updates && Object.keys(updates).length > 0) {
		notifyChange("crm", studentId);
	}
}
