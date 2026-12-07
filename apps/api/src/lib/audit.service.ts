import { eq } from "drizzle-orm";
import { db } from "../db";
import { auditLogs, students, users } from "../db/schema";

export type AuditCategory =
	| "grade"
	| "file"
	| "graduation_status"
	| "session"
	| "password"
	| "user"
	| "student"
	| "other";

export interface AuditActor {
	id?: number | null;
	fullName?: string | null;
	username?: string | null;
	role?: string | null;
	roles?: string[] | null;
}

export interface RecordAuditEventParams {
	user?: AuditActor | null;
	userId?: number | null;
	actorName?: string | null;
	actorRole?: string | null;
	studentId?: number | null;
	category?: AuditCategory | null;
	panel?: string | null;
	action: string;
	entity: string;
	entityId?: number | null;
	targetLabel?: string | null;
	beforeData?: Record<string, unknown> | null;
	afterData?: Record<string, unknown> | null;
	summary?: string | null;
	reason?: string | null;
	details?: Record<string, unknown> | null;
	ipAddress?: string | null;
	request?: Request | null;
}

export function extractAuditIp(
	request?: Request | null,
	explicitIp?: string | null,
): string | null {
	if (explicitIp) return explicitIp;
	if (!request?.headers) return null;
	const realIp = request.headers.get("x-real-ip")?.trim();
	if (realIp) return realIp;
	const forwarded = request.headers.get("x-forwarded-for");
	if (forwarded) {
		const first = forwarded.split(",")[0]?.trim();
		if (first) return first;
	}
	return null;
}

export function inferAuditCategory(
	action: string,
	entity: string,
	explicitCategory?: string | null,
): AuditCategory {
	if (
		explicitCategory &&
		[
			"grade",
			"file",
			"graduation_status",
			"session",
			"password",
			"user",
			"student",
			"other",
		].includes(explicitCategory)
	) {
		return explicitCategory as AuditCategory;
	}

	const act = action.toUpperCase();
	const ent = entity.toLowerCase();

	if (
		act.includes("GRADE") ||
		act.includes("SCORE") ||
		act.includes("NILAI") ||
		act === "PUBLISH_KHS" ||
		act === "CALCULATE_GRADES" ||
		act === "ATTITUDE_LOG_CREATED" ||
		act === "ENTREPRENEUR_SCORE_UPDATED" ||
		ent === "course_grade"
	) {
		return "grade";
	}

	if (
		act.includes("DOCUMENT") ||
		act.includes("FILE") ||
		act.includes("UPLOAD") ||
		act.includes("PHOTO") ||
		act.includes("INVOICE") ||
		act.includes("SK_DIREKTUR") ||
		ent.includes("document") ||
		ent === "file"
	) {
		return "file";
	}

	if (
		act.includes("STATUS") ||
		act.includes("ACC") ||
		act.includes("DIRECTOR") ||
		act.includes("EVALUATOR") ||
		act.includes("ARCHIVE") ||
		act.includes("PDDIKTI") ||
		act.includes("SYNC_KHS_TO_MAGANG") ||
		ent === "final_decision" ||
		ent === "student_status"
	) {
		return "graduation_status";
	}

	if (
		act.includes("PASSWORD") ||
		act.includes("RESET_PASSWORD") ||
		act.includes("FORGOT_PASSWORD")
	) {
		return "password";
	}

	if (
		act.includes("SESSION") ||
		act.includes("LOGIN") ||
		act.includes("LOGOUT") ||
		act.includes("OTP")
	) {
		return "session";
	}

	if (act.includes("USER") || ent === "user") {
		return "user";
	}

	if (act.includes("STUDENT") || act.includes("NIM") || ent === "student") {
		return "student";
	}

	return "other";
}

function normalizeValueForDiff(value: unknown): string {
	if (value === undefined) return "__undefined__";
	if (value === null) return "__null__";
	if (value instanceof Date) return value.toISOString();
	if (typeof value === "object") {
		try {
			return JSON.stringify(value);
		} catch {
			return String(value);
		}
	}
	return String(value);
}

/**
 * Menghitung selisih field antara kondisi sebelum & sesudah perubahan.
 */
export function computeObjectDiff(
	before: Record<string, unknown> | null | undefined,
	after: Record<string, unknown> | null | undefined,
	watchedKeys?: string[],
): {
	changed: boolean;
	changedKeys: string[];
	beforeData: Record<string, unknown>;
	afterData: Record<string, unknown>;
} {
	const safeBefore = before || {};
	const safeAfter = after || {};
	const keys = watchedKeys?.length
		? watchedKeys
		: Array.from(
				new Set([...Object.keys(safeBefore), ...Object.keys(safeAfter)]),
			);

	const changedKeys: string[] = [];
	const beforeData: Record<string, unknown> = {};
	const afterData: Record<string, unknown> = {};

	for (const key of keys) {
		const prevVal = safeBefore[key] ?? null;
		const nextVal = safeAfter[key] ?? null;
		if (normalizeValueForDiff(prevVal) !== normalizeValueForDiff(nextVal)) {
			changedKeys.push(key);
			beforeData[key] = prevVal;
			afterData[key] = nextVal;
		}
	}

	return {
		changed: changedKeys.length > 0,
		changedKeys,
		beforeData,
		afterData,
	};
}

/**
 * Mencatat event ke tabel `audit_logs` secara terstruktur dan aman.
 * Menjaga backward compatibility kolom lama (`entity`, `entityId`, `details`)
 * sekaligus mengisi kolom analitik Segmen 25 Poin 3.
 */
export async function recordAuditEvent(
	params: RecordAuditEventParams,
): Promise<void> {
	try {
		const rawUserId =
			params.userId !== undefined ? params.userId : (params.user?.id ?? null);
		let validUserId: number | null = null;
		let resolvedActorName =
			params.actorName ??
			params.user?.fullName ??
			params.user?.username ??
			null;
		let resolvedActorRole = params.actorRole ?? params.user?.role ?? null;

		if (
			typeof rawUserId === "number" &&
			Number.isInteger(rawUserId) &&
			rawUserId > 0
		) {
			const userRow = await db.query.users.findFirst({
				where: eq(users.id, rawUserId),
				columns: { id: true, fullName: true, username: true, role: true },
			});
			if (userRow) {
				validUserId = userRow.id;
				if (!resolvedActorName) {
					resolvedActorName = userRow.fullName || userRow.username;
				}
				if (!resolvedActorRole) {
					resolvedActorRole = userRow.role;
				}
			}
		}

		let validStudentId: number | null = null;
		if (
			typeof params.studentId === "number" &&
			Number.isInteger(params.studentId) &&
			params.studentId > 0
		) {
			const studentRow = await db.query.students.findFirst({
				where: eq(students.id, params.studentId),
				columns: { id: true },
			});
			if (studentRow) {
				validStudentId = studentRow.id;
			}
		}

		const resolvedCategory = inferAuditCategory(
			params.action,
			params.entity,
			params.category,
		);

		const mergedDetails: Record<string, unknown> = {
			...(params.details || {}),
			...(params.panel ? { panel: params.panel } : {}),
			...(params.targetLabel ? { targetLabel: params.targetLabel } : {}),
			...(params.beforeData ? { before: params.beforeData } : {}),
			...(params.afterData ? { after: params.afterData } : {}),
			...(params.summary ? { summary: params.summary } : {}),
			...(params.reason ? { reason: params.reason } : {}),
		};

		await db.insert(auditLogs).values({
			userId: validUserId,
			studentId: validStudentId,
			category: resolvedCategory,
			panel: params.panel ?? null,
			action: params.action,
			entity: params.entity,
			entityId: params.entityId ?? validStudentId ?? null,
			actorRole: resolvedActorRole,
			actorName: resolvedActorName,
			targetLabel: params.targetLabel ?? null,
			beforeData: params.beforeData ?? null,
			afterData: params.afterData ?? null,
			summary: params.summary ?? null,
			reason: params.reason ?? null,
			ipAddress: extractAuditIp(params.request, params.ipAddress),
			details: Object.keys(mergedDetails).length > 0 ? mergedDetails : null,
		});
	} catch (err) {
		console.error("[AuditTrail] Gagal mencatat log audit:", err);
	}
}

export async function recordGradeAudit(
	params: Omit<RecordAuditEventParams, "category">,
): Promise<void> {
	return recordAuditEvent({
		...params,
		category: "grade",
		panel: params.panel ?? "akademik",
	});
}

export async function recordFileAudit(
	params: Omit<RecordAuditEventParams, "category">,
): Promise<void> {
	return recordAuditEvent({
		...params,
		category: "file",
	});
}

export async function recordGraduationStatusAudit(
	params: Omit<RecordAuditEventParams, "category">,
): Promise<void> {
	return recordAuditEvent({
		...params,
		category: "graduation_status",
	});
}

/**
 * Sanitasi nilai sel CSV terhadap formula injection (=, +, -, @, tab, CR).
 */
export function sanitizeCsvCell(value: unknown): string {
	if (value === null || value === undefined) return '""';
	let str = typeof value === "object" ? JSON.stringify(value) : String(value);
	str = str.replace(/\r?\n/g, " ");
	if (/^[=+\-@\t]/.test(str)) {
		str = `'${str}`;
	}
	return `"${str.replace(/"/g, '""')}"`;
}
