import { eq } from "drizzle-orm";
import { db } from "../db";
import { crmData, paData, paHafalanSessions } from "../db/schema";
import { computeObjectDiff, recordAuditEvent } from "./audit.service";
import { reconcileCrmStatus } from "./crm-checklist";
import { notifyChange } from "./realtime";

/** Hafalan dianggap tuntas bila total kosakata sesi PA mencapai target PA */
export async function computePaVocabComplete(
	studentId: number,
	executor: Executor = db,
) {
	const sessions = await executor
		.select({ vocabCount: paHafalanSessions.vocabCount })
		.from(paHafalanSessions)
		.where(eq(paHafalanSessions.studentId, studentId));
	const total = sessions.reduce(
		(acc, item) => acc + (Number(item.vocabCount) || 0),
		0,
	);
	const [pa] = await executor
		.select({ vocabTarget: paData.vocabTarget })
		.from(paData)
		.where(eq(paData.studentId, studentId));
	const target = pa?.vocabTarget || 500;
	return { total, target, isComplete: total >= target };
}

export type CrmRow = typeof crmData.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

export type StatusContext = {
	user?: any;
	request?: Request;
	/** Untuk catatan audit bila ACC dicabut, mis. "review video pra-magang" */
	reason: string;
	/**
	 * Bila diisi, perubahan kolom CRM (nilai sebelum dan sesudah) dicatat ke
	 * audit trail dengan aksi ini. Status/ACC tidak ikut, karena punya audit sendiri.
	 */
	audit?: { action: string; label: string };
};

/** Kolom yang tidak ikut dibandingkan di audit perubahan data CRM */
const AUDIT_SKIP = new Set([
	"id",
	"studentId",
	"createdAt",
	"updatedAt",
	"status",
	"isAcc",
	"accAt",
	"accBy",
]);

async function recordCrmChange(
	studentId: number,
	context: StatusContext,
	before: CrmRow | undefined,
	after: CrmRow | undefined,
) {
	if (!context.audit || !after) return;
	const fields = Object.keys(after).filter((key) => !AUDIT_SKIP.has(key));
	const diff = computeObjectDiff(
		before as Record<string, unknown> | undefined,
		after as Record<string, unknown>,
		fields,
	);
	if (!diff.changed) return;
	await recordAuditEvent({
		...(context.user
			? { user: context.user }
			: { userId: null, actorName: "Sistem", actorRole: "system" }),
		request: context.request,
		studentId,
		category: "student",
		panel: "crm",
		action: context.audit.action,
		entity: "crm_data",
		entityId: studentId,
		targetLabel: context.audit.label,
		beforeData: diff.beforeData,
		afterData: diff.afterData,
		summary: `${context.audit.label}: ${diff.changedKeys.join(", ")}`,
	});
}

/**
 * Hitung ulang status panel (dan cabut ACC bila checklist tidak lengkap,
 * tercatat di audit) setelah data CRM berubah lewat jalur mana pun.
 */
export async function refreshCrmStatus(
	studentId: number,
	context: StatusContext,
	executor: Executor = db,
) {
	const [row] = await executor
		.select()
		.from(crmData)
		.where(eq(crmData.studentId, studentId));
	if (!row) return null;
	const { updates } = await reconcileCrmStatus({
		crm: row,
		studentId,
		user: context.user,
		request: context.request,
		reason: context.reason,
	});
	if (Object.keys(updates).length > 0) {
		await executor
			.update(crmData)
			.set(updates)
			.where(eq(crmData.studentId, studentId));
	}
	return updates;
}

/**
 * Ubah data CRM satu mahasiswa secara berurutan: baris dikunci selama
 * transaksi sehingga setoran mahasiswa dan review CRM yang bersamaan tidak
 * saling menimpa daftar JSON (ODS, video bulanan, Tri Dharma). Sesudahnya
 * status dihitung ulang dan layar yang terbuka diberi tahu.
 */
export async function withCrmRow<T>(
	studentId: number,
	status: StatusContext,
	fn: (tx: Tx, current: CrmRow) => Promise<T>,
): Promise<T> {
	let before: CrmRow | undefined;
	let after: CrmRow | undefined;
	const result = await db.transaction(async (tx) => {
		await tx
			.insert(crmData)
			.values({ studentId })
			.onConflictDoNothing({ target: crmData.studentId });
		const [current] = await tx
			.select()
			.from(crmData)
			.where(eq(crmData.studentId, studentId))
			.for("update");
		// Salinan dalam: beberapa handler mengubah array JSON milik `current` langsung
		before = structuredClone(current);
		const value = await fn(tx, current);
		await refreshCrmStatus(studentId, status, tx);
		if (status.audit) {
			[after] = await tx
				.select()
				.from(crmData)
				.where(eq(crmData.studentId, studentId));
		}
		return value;
	});
	await recordCrmChange(studentId, status, before, after);
	notifyChange("crm", studentId);
	return result;
}
