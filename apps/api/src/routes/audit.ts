import {
	and,
	desc,
	eq,
	gte,
	ilike,
	inArray,
	lte,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import { academicAuditLogs, auditLogs, students, users } from "../db/schema";
import { inferAuditCategory, sanitizeCsvCell } from "../lib/audit.service";
import { hasRole } from "../lib/permissions";
import { buildUnauthorizedResponse } from "../middleware/auth";

const AUDIT_ADMIN_ROLES = ["superadmin", "akademik", "evaluator"];
const STAFF_ROLES = [
	"superadmin",
	"akademik",
	"evaluator",
	"pmb",
	"crm",
	"finance",
	"pa",
	"magang",
	"internship",
	"dosen",
];

function isStaffUser(user: any): boolean {
	if (!user) return false;
	return hasRole(user, ...STAFF_ROLES);
}

function isAuditAdminUser(user: any): boolean {
	if (!user) return false;
	return hasRole(user, ...AUDIT_ADMIN_ROLES);
}

function buildAuditFilterConditions(query: {
	category?: string;
	panel?: string;
	action?: string;
	studentId?: number;
	userId?: number;
	actorScope?: string;
	search?: string;
	dateFrom?: string;
	dateTo?: string;
}): SQL[] {
	const conditions: SQL[] = [];

	if (query.category && query.category !== "all") {
		conditions.push(eq(auditLogs.category, query.category));
	}

	if (query.panel && query.panel !== "all") {
		conditions.push(eq(auditLogs.panel, query.panel));
	}

	if (query.action && query.action !== "all") {
		conditions.push(eq(auditLogs.action, query.action));
	}

	if (
		typeof query.studentId === "number" &&
		!Number.isNaN(query.studentId) &&
		query.studentId > 0
	) {
		conditions.push(
			or(
				eq(auditLogs.studentId, query.studentId),
				and(
					inArray(auditLogs.entity, [
						"student",
						"final_decision",
						"student_status",
					]),
					eq(auditLogs.entityId, query.studentId),
				),
			)!,
		);
	}

	if (
		typeof query.userId === "number" &&
		!Number.isNaN(query.userId) &&
		query.userId > 0
	) {
		conditions.push(eq(auditLogs.userId, query.userId));
	}

	if (query.actorScope === "staff_only") {
		conditions.push(
			and(
				or(
					ne(auditLogs.actorRole, "mahasiswa"),
					sql`${auditLogs.actorRole} IS NULL`,
				)!,
				or(ne(users.role, "mahasiswa"), sql`${users.role} IS NULL`)!,
			)!,
		);
	}

	if (query.dateFrom) {
		const fromDate = new Date(query.dateFrom);
		if (!Number.isNaN(fromDate.getTime())) {
			conditions.push(gte(auditLogs.createdAt, fromDate));
		}
	}

	if (query.dateTo) {
		const toDate = new Date(query.dateTo);
		if (!Number.isNaN(toDate.getTime())) {
			if (query.dateTo.length === 10) {
				toDate.setHours(23, 59, 59, 999);
			}
			conditions.push(lte(auditLogs.createdAt, toDate));
		}
	}

	if (query.search && query.search.trim().length > 0) {
		const q = `%${query.search.trim()}%`;
		conditions.push(
			or(
				ilike(auditLogs.summary, q),
				ilike(auditLogs.targetLabel, q),
				ilike(auditLogs.action, q),
				ilike(auditLogs.actorName, q),
				ilike(auditLogs.panel, q),
				ilike(students.name, q),
				ilike(students.nim, q),
				ilike(users.fullName, q),
			)!,
		);
	}

	return conditions;
}

function normalizeAuditItem(row: {
	log: typeof auditLogs.$inferSelect;
	actorUser: {
		id: number;
		fullName: string | null;
		username: string | null;
		role: string | null;
	} | null;
	student: {
		id: number;
		name: string | null;
		nim: string | null;
		cohort: number | null;
		program: string | null;
	} | null;
}) {
	const { log, actorUser, student } = row;
	const details = (log.details || {}) as Record<string, any>;
	const category = inferAuditCategory(log.action, log.entity, log.category);

	const beforeData =
		log.beforeData ||
		details.before ||
		(details.from !== undefined ? { value: details.from } : null);
	const afterData =
		log.afterData ||
		details.after ||
		(details.to !== undefined ? { value: details.to } : null);

	return {
		id: log.id,
		userId: log.userId,
		studentId:
			log.studentId ??
			(student?.id ||
				(["student", "final_decision", "student_status"].includes(log.entity)
					? log.entityId
					: null)),
		category,
		panel: log.panel || details.panel || null,
		action: log.action,
		entity: log.entity,
		entityId: log.entityId,
		actorName:
			log.actorName || actorUser?.fullName || actorUser?.username || "Sistem",
		actorRole: log.actorRole || actorUser?.role || null,
		targetLabel: log.targetLabel || details.targetLabel || null,
		beforeData,
		afterData,
		summary: log.summary || details.summary || null,
		reason: log.reason || details.reason || null,
		ipAddress: log.ipAddress || null,
		details: log.details,
		createdAt: log.createdAt,
		student: student?.id
			? {
					id: student.id,
					name: student.name,
					nim: student.nim,
					cohort: student.cohort,
					program: student.program,
				}
			: null,
	};
}

export const auditRoutes = new Elysia({ prefix: "/audit-logs" })
	// 1. Statistik Ringkas Audit Trail (Global — Superadmin, Akademik, Evaluator)
	.get("/stats", async ({ user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		if (!isAuditAdminUser(user)) {
			set.status = 403;
			return {
				success: false,
				message:
					"Forbidden: Anda tidak memiliki akses ke statistik audit trail",
			};
		}

		const since24hIso = new Date(
			Date.now() - 24 * 60 * 60 * 1000,
		).toISOString();
		const [countsRow] = await db
			.select({
				total: sql<number>`count(*)::int`,
				gradeCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'grade')::int`,
				fileCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'file')::int`,
				graduationStatusCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'graduation_status')::int`,
				last24hCount: sql<number>`count(*) filter (where ${auditLogs.createdAt} >= ${since24hIso}::timestamp)::int`,
			})
			.from(auditLogs);

		const staffActors = await db
			.select({
				id: users.id,
				fullName: users.fullName,
				role: users.role,
			})
			.from(users)
			.where(ne(users.role, "mahasiswa"))
			.orderBy(users.fullName);

		return {
			success: true,
			data: {
				summary: {
					total: countsRow?.total ?? 0,
					gradeCount: countsRow?.gradeCount ?? 0,
					fileCount: countsRow?.fileCount ?? 0,
					graduationStatusCount: countsRow?.graduationStatusCount ?? 0,
					last24hCount: countsRow?.last24hCount ?? 0,
				},
				staffActors,
			},
		};
	})

	// 2. Daftar Global Audit Trail dengan filter & paginasi
	.get(
		"/",
		async ({ query, user, sessionStatus, set }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!isAuditAdminUser(user)) {
				set.status = 403;
				return {
					success: false,
					message:
						"Forbidden: Hanya Superadmin, Akademik, dan Evaluator yang dapat melihat Audit Trail global",
				};
			}

			const page = Math.max(1, Number(query.page || 1));
			const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
			const offset = (page - 1) * limit;

			const conditions = buildAuditFilterConditions({
				category: query.category,
				panel: query.panel,
				action: query.action,
				studentId: query.studentId ? Number(query.studentId) : undefined,
				userId: query.userId ? Number(query.userId) : undefined,
				actorScope: query.actorScope,
				search: query.search,
				dateFrom: query.dateFrom,
				dateTo: query.dateTo,
			});

			const whereClause =
				conditions.length > 0 ? and(...conditions) : undefined;

			const [rows, totalRows] = await Promise.all([
				db
					.select({
						log: auditLogs,
						actorUser: {
							id: users.id,
							fullName: users.fullName,
							username: users.username,
							role: users.role,
						},
						student: {
							id: students.id,
							name: students.name,
							nim: students.nim,
							cohort: students.cohort,
							program: students.program,
						},
					})
					.from(auditLogs)
					.leftJoin(users, eq(auditLogs.userId, users.id))
					.leftJoin(students, eq(auditLogs.studentId, students.id))
					.where(whereClause)
					.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
					.limit(limit)
					.offset(offset),
				db
					.select({ count: sql<number>`count(*)::int` })
					.from(auditLogs)
					.leftJoin(users, eq(auditLogs.userId, users.id))
					.leftJoin(students, eq(auditLogs.studentId, students.id))
					.where(whereClause),
			]);

			const total = totalRows[0]?.count ?? 0;

			return {
				success: true,
				data: {
					items: rows.map(normalizeAuditItem),
					pagination: {
						page,
						limit,
						total,
						totalPages: Math.max(1, Math.ceil(total / limit)),
					},
				},
			};
		},
		{
			query: t.Object({
				page: t.Optional(t.String()),
				limit: t.Optional(t.String()),
				category: t.Optional(t.String()),
				panel: t.Optional(t.String()),
				action: t.Optional(t.String()),
				studentId: t.Optional(t.String()),
				userId: t.Optional(t.String()),
				actorScope: t.Optional(t.String()),
				search: t.Optional(t.String()),
				dateFrom: t.Optional(t.String()),
				dateTo: t.Optional(t.String()),
			}),
		},
	)

	// 3. Audit Trail Spesifik per Mahasiswa (Semua Staf diizinkan, Mahasiswa 403)
	.get(
		"/students/:id",
		async ({ params, query, user, sessionStatus, set }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!isStaffUser(user)) {
				set.status = 403;
				return {
					success: false,
					message: "Forbidden: Riwayat audit hanya dapat diakses oleh staf",
				};
			}

			const studentId = Number(params.id);
			if (Number.isNaN(studentId) || studentId <= 0) {
				set.status = 400;
				return { success: false, message: "ID Mahasiswa tidak valid" };
			}

			const page = Math.max(1, Number(query.page || 1));
			const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
			const offset = (page - 1) * limit;

			const conditions = buildAuditFilterConditions({
				studentId,
				category: query.category,
				panel: query.panel,
				actorScope: query.actorScope,
				search: query.search,
				dateFrom: query.dateFrom,
				dateTo: query.dateTo,
			});

			const whereClause = and(...conditions);

			const [rows, totalRows, countsRow] = await Promise.all([
				db
					.select({
						log: auditLogs,
						actorUser: {
							id: users.id,
							fullName: users.fullName,
							username: users.username,
							role: users.role,
						},
						student: {
							id: students.id,
							name: students.name,
							nim: students.nim,
							cohort: students.cohort,
							program: students.program,
						},
					})
					.from(auditLogs)
					.leftJoin(users, eq(auditLogs.userId, users.id))
					.leftJoin(students, eq(auditLogs.studentId, students.id))
					.where(whereClause)
					.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
					.limit(limit)
					.offset(offset),
				db
					.select({ count: sql<number>`count(*)::int` })
					.from(auditLogs)
					.leftJoin(users, eq(auditLogs.userId, users.id))
					.leftJoin(students, eq(auditLogs.studentId, students.id))
					.where(whereClause),
				db
					.select({
						total: sql<number>`count(*)::int`,
						gradeCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'grade')::int`,
						fileCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'file')::int`,
						graduationStatusCount: sql<number>`count(*) filter (where ${auditLogs.category} = 'graduation_status')::int`,
					})
					.from(auditLogs)
					.where(
						or(
							eq(auditLogs.studentId, studentId),
							and(
								inArray(auditLogs.entity, [
									"student",
									"final_decision",
									"student_status",
								]),
								eq(auditLogs.entityId, studentId),
							),
						),
					),
			]);

			const total = totalRows[0]?.count ?? 0;

			return {
				success: true,
				data: {
					items: rows.map(normalizeAuditItem),
					summary: {
						total: countsRow[0]?.total ?? 0,
						gradeCount: countsRow[0]?.gradeCount ?? 0,
						fileCount: countsRow[0]?.fileCount ?? 0,
						graduationStatusCount: countsRow[0]?.graduationStatusCount ?? 0,
					},
					pagination: {
						page,
						limit,
						total,
						totalPages: Math.max(1, Math.ceil(total / limit)),
					},
				},
			};
		},
		{
			query: t.Object({
				page: t.Optional(t.String()),
				limit: t.Optional(t.String()),
				category: t.Optional(t.String()),
				panel: t.Optional(t.String()),
				actorScope: t.Optional(t.String()),
				search: t.Optional(t.String()),
				dateFrom: t.Optional(t.String()),
				dateTo: t.Optional(t.String()),
			}),
		},
	)

	// 4. Riwayat Audit Akademik Kurikulum / KRS (academic_audit_logs)
	.get("/curriculum", async ({ query, user, sessionStatus, set }: any) => {
		if (!user) {
			set.status = 401;
			return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
		}
		if (!isAuditAdminUser(user)) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const studentId = query?.studentId ? Number(query.studentId) : undefined;
		const rows = await db
			.select({
				log: academicAuditLogs,
				actorName: users.fullName,
				actorRole: users.role,
				studentName: students.name,
				studentNim: students.nim,
			})
			.from(academicAuditLogs)
			.leftJoin(users, eq(academicAuditLogs.performedBy, users.id))
			.leftJoin(students, eq(academicAuditLogs.studentId, students.id))
			.where(studentId ? eq(academicAuditLogs.studentId, studentId) : undefined)
			.orderBy(desc(academicAuditLogs.createdAt))
			.limit(100);

		return { success: true, data: rows };
	})

	// 5. Ekspor CSV Audit Trail (UTF-8 BOM + Formula Neutralization)
	.get(
		"/export",
		async ({ query, user, sessionStatus, set }: any) => {
			if (!user) {
				set.status = 401;
				return buildUnauthorizedResponse(sessionStatus, "Unauthorized");
			}
			if (!isAuditAdminUser(user)) {
				set.status = 403;
				return {
					success: false,
					message: "Forbidden: Anda tidak berwenang mengekspor Audit Trail",
				};
			}

			const conditions = buildAuditFilterConditions({
				category: query.category,
				panel: query.panel,
				action: query.action,
				studentId: query.studentId ? Number(query.studentId) : undefined,
				userId: query.userId ? Number(query.userId) : undefined,
				actorScope: query.actorScope,
				search: query.search,
				dateFrom: query.dateFrom,
				dateTo: query.dateTo,
			});

			const whereClause =
				conditions.length > 0 ? and(...conditions) : undefined;

			const rows = await db
				.select({
					log: auditLogs,
					actorUser: {
						id: users.id,
						fullName: users.fullName,
						username: users.username,
						role: users.role,
					},
					student: {
						id: students.id,
						name: students.name,
						nim: students.nim,
						cohort: students.cohort,
						program: students.program,
					},
				})
				.from(auditLogs)
				.leftJoin(users, eq(auditLogs.userId, users.id))
				.leftJoin(students, eq(auditLogs.studentId, students.id))
				.where(whereClause)
				.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
				.limit(2000);

			const normalized = rows.map(normalizeAuditItem);
			const headers = [
				"ID",
				"Waktu",
				"Kategori",
				"Panel",
				"Aksi",
				"Mahasiswa",
				"NIM",
				"Pelaku",
				"Peran",
				"Target",
				"Ringkasan",
				"Sebelum",
				"Sesudah",
				"Alasan",
				"IP",
			];

			const lines = [headers.map((h) => sanitizeCsvCell(h)).join(",")];
			for (const item of normalized) {
				lines.push(
					[
						item.id,
						item.createdAt ? new Date(item.createdAt).toISOString() : "",
						item.category,
						item.panel || "",
						item.action,
						item.student?.name || "",
						item.student?.nim || "",
						item.actorName,
						item.actorRole || "",
						item.targetLabel || "",
						item.summary || "",
						item.beforeData ? JSON.stringify(item.beforeData) : "",
						item.afterData ? JSON.stringify(item.afterData) : "",
						item.reason || "",
						item.ipAddress || "",
					]
						.map((v) => sanitizeCsvCell(v))
						.join(","),
				);
			}

			const csvContent = `\uFEFF${lines.join("\n")}`;
			const today = new Date().toISOString().slice(0, 10);

			set.headers["Content-Type"] = "text/csv; charset=utf-8";
			set.headers["Content-Disposition"] =
				`attachment; filename="audit_trail_nusadaya_${today}.csv"`;

			return csvContent;
		},
		{
			query: t.Object({
				category: t.Optional(t.String()),
				panel: t.Optional(t.String()),
				action: t.Optional(t.String()),
				studentId: t.Optional(t.String()),
				userId: t.Optional(t.String()),
				actorScope: t.Optional(t.String()),
				search: t.Optional(t.String()),
				dateFrom: t.Optional(t.String()),
				dateTo: t.Optional(t.String()),
			}),
		},
	);
