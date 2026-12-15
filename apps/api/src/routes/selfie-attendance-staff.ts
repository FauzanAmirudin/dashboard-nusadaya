import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	attendanceCheckpointConfig,
	attendanceRecords,
	attendanceSessions,
	auditLogs,
	classSchedules,
	courses,
	dutySchedules,
	morningAssemblyRecords,
	morningAssemblySessions,
	odsAttendanceRecords,
	selfieFraudFlags,
	students,
	users,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { reverseGeocode } from "../lib/geocoding";
import {
	calculateDistanceMeters,
	detectGpsSpoofingRisk,
	getCheckpointForSession,
	isWithinRadius,
} from "../lib/geolocation";
import { hasRole } from "../lib/permissions";
import { checkRateLimit } from "../lib/rate-limiter";
import { isRedisReady, redis } from "../lib/redis";
import { fileService } from "../modules/file/service/file.service";
import { getWIBDateTime, syncAttendanceAggregate } from "./attendance";
import { piketWindowError } from "./piket-status-attendance";

export const selfieStaffRoutes = new Elysia()
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})

	// =========================================================================
	// 5. STAFF: GET DAFTAR SELFIE RECORDS
	// =========================================================================
	.get("/selfie/records", async ({ query, user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin", "dosen")) {
			set.status = 403;
			return {
				success: false,
				message: "Akses ditolak. Memerlukan peran staf/dosen.",
			};
		}

		const {
			type = "all",
			date,
			cohort,
			verificationStatus,
			page = "1",
			limit = "25",
		} = query;

		const pageNum = Math.max(1, parseInt(String(page), 10));
		const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10)));
		const offset = (pageNum - 1) * limitNum;

		const records: any[] = [];

		// Query Kuliah & Piket
		if (type === "all" || type === "kuliah" || type === "piket") {
			const conds = [];
			if (verificationStatus) {
				conds.push(
					eq(attendanceRecords.verificationStatus, String(verificationStatus)),
				);
			}

			const attRecords = await db.query.attendanceRecords.findMany({
				where: conds.length > 0 ? and(...conds) : undefined,
				with: {
					student: {
						columns: {
							id: true,
							name: true,
							nim: true,
							cohort: true,
							rombel: true,
						},
					},
					session: true,
					verifier: { columns: { id: true, fullName: true } },
				},
				orderBy: [
					desc(attendanceRecords.selfieTakenAt),
					desc(attendanceRecords.id),
				],
				limit: limitNum,
			});

			for (const r of attRecords) {
				const isPiket = r.session?.sessionType === "piket";
				const currentType = isPiket ? "piket" : "kuliah";
				if (type !== "all" && type !== currentType) continue;
				if (date && r.session?.sessionDate !== String(date)) continue;
				if (cohort && r.student?.cohort !== parseInt(String(cohort), 10))
					continue;

				records.push({
					...r,
					attendanceType: currentType,
					title: r.session?.subject || (isPiket ? "Piket" : "Kuliah"),
					sessionDate: r.session?.sessionDate,
				});
			}
		}

		// Query ODS
		if (type === "all" || type === "ods") {
			const conds = [];
			if (date) conds.push(eq(odsAttendanceRecords.date, String(date)));
			if (verificationStatus) {
				conds.push(
					eq(
						odsAttendanceRecords.verificationStatus,
						String(verificationStatus),
					),
				);
			}

			const odsRecords = await db.query.odsAttendanceRecords.findMany({
				where: conds.length > 0 ? and(...conds) : undefined,
				with: {
					student: {
						columns: {
							id: true,
							name: true,
							nim: true,
							cohort: true,
							rombel: true,
						},
					},
					verifier: { columns: { id: true, fullName: true } },
				},
				orderBy: [
					desc(odsAttendanceRecords.selfieTakenAt),
					desc(odsAttendanceRecords.id),
				],
				limit: limitNum,
			});

			for (const r of odsRecords) {
				if (cohort && r.student?.cohort !== parseInt(String(cohort), 10))
					continue;
				records.push({
					...r,
					attendanceType: "ods",
					title: "On-Duty Service (ODS)",
					sessionDate: r.date,
				});
			}
		}

		// Sort overall by selfieTakenAt descending
		records.sort((a, b) => {
			const timeA = a.selfieTakenAt ? new Date(a.selfieTakenAt).getTime() : 0;
			const timeB = b.selfieTakenAt ? new Date(b.selfieTakenAt).getTime() : 0;
			return timeB - timeA;
		});

		const paginated = records.slice(offset, offset + limitNum);

		return {
			success: true,
			data: paginated,
			pagination: {
				total: records.length,
				page: pageNum,
				limit: limitNum,
				totalPages: Math.ceil(records.length / limitNum) || 1,
			},
		};
	})

	// =========================================================================
	// 6. STAFF: VERIFIKASI MANUAL SELFIE (APPROVE / REJECT)
	// =========================================================================
	.patch(
		"/selfie/:recordId/verify",
		async ({ params, body, user, set }) => {
			if (!user || !hasRole(user, "akademik", "superadmin", "dosen")) {
				set.status = 403;
				return { success: false, message: "Akses ditolak." };
			}

			const recordId = parseInt(params.recordId, 10);
			const { action, attendanceType, rejectionReason } = body;

			const newStatus = action === "approve" ? "approved" : "rejected";
			const now = new Date();

			let updatedRecord: any = null;
			let studentIdToSync: number | null = null;

			if (attendanceType === "ods") {
				const [updated] = await db
					.update(odsAttendanceRecords)
					.set({
						verificationStatus: newStatus,
						verifiedBy: user.id,
						verifiedAt: now,
						rejectionReason: action === "reject" ? rejectionReason : null,
					})
					.where(eq(odsAttendanceRecords.id, recordId))
					.returning();
				updatedRecord = updated;
				studentIdToSync = updated?.studentId;
			} else {
				// Kuliah / Piket
				const [updated] = await db
					.update(attendanceRecords)
					.set({
						verificationStatus: newStatus,
						verifiedBy: user.id,
						verifiedAt: now,
						rejectionReason: action === "reject" ? rejectionReason : null,
					})
					.where(eq(attendanceRecords.id, recordId))
					.returning();
				updatedRecord = updated;
				studentIdToSync = updated?.studentId;
			}

			if (!updatedRecord) {
				set.status = 404;
				return {
					success: false,
					message: "Data presensi selfie tidak ditemukan.",
				};
			}

			// Dismiss/Update status di selfie_fraud_flags jika di-approve
			if (action === "approve") {
				await db
					.update(selfieFraudFlags)
					.set({
						isDismissed: true,
						reviewedBy: user.id,
						reviewedAt: now,
					})
					.where(
						and(
							eq(selfieFraudFlags.attendanceType, attendanceType),
							eq(selfieFraudFlags.attendanceRecordId, recordId),
						),
					);
			}

			// Audit log
			await db.insert(auditLogs).values({
				userId: user.id,
				action: `VERIFY_SELFIE_${action.toUpperCase()}`,
				entity: attendanceType,
				entityId: recordId,
				details: {
					action,
					attendanceType,
					rejectionReason: rejectionReason || null,
					verifiedBy: user.fullName || user.username,
				},
			});

			if (studentIdToSync) {
				await syncAttendanceAggregate(studentIdToSync);
			}

			await Promise.all([
				cacheInvalidatePattern("cache:attendance:*"),
				cacheInvalidatePattern("cache:students:*"),
			]);

			return {
				success: true,
				message: `Status presensi selfie berhasil diubah menjadi ${newStatus}.`,
				data: updatedRecord,
			};
		},
		{
			body: t.Object({
				action: t.Union([t.Literal("approve"), t.Literal("reject")]),
				attendanceType: t.String(),
				rejectionReason: t.Optional(t.String()),
			}),
		},
	)

	// =========================================================================
	// 7. CHECKPOINT CONFIGURATION CRUD
	// =========================================================================
	.get("/checkpoint-config", async ({ user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin", "dosen")) {
			set.status = 403;
			return { success: false, message: "Akses ditolak." };
		}
		const configs = await db.query.attendanceCheckpointConfig.findMany({
			with: {
				creator: { columns: { id: true, fullName: true } },
			},
			orderBy: [desc(attendanceCheckpointConfig.updatedAt)],
		});
		return { success: true, data: configs };
	})

	.get("/checkpoint-config/active", async ({ query }) => {
		const { type = "kuliah", cohort } = query;
		const checkpoint = await getCheckpointForSession(
			String(type),
			cohort ? parseInt(String(cohort), 10) : null,
		);
		return { success: true, data: checkpoint };
	})

	.post(
		"/checkpoint-config",
		async ({ body, user, set }) => {
			if (!user || !hasRole(user, "akademik", "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message: "Akses ditolak. Memerlukan peran admin.",
				};
			}

			const [newConfig] = await db
				.insert(attendanceCheckpointConfig)
				.values({
					type: body.type,
					label: body.label,
					latitude: parseFloat(String(body.latitude)),
					longitude: parseFloat(String(body.longitude)),
					radiusMeters: body.radiusMeters
						? parseInt(String(body.radiusMeters), 10)
						: 100,
					isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
					cohort: body.cohort ? parseInt(String(body.cohort), 10) : null,
					notes: body.notes ? String(body.notes) : null,
					createdBy: user.id,
				})
				.returning();

			return {
				success: true,
				message: "Konfigurasi checkpoint berhasil ditambahkan.",
				data: newConfig,
			};
		},
		{
			body: t.Object({
				type: t.String(),
				label: t.String(),
				latitude: t.Numeric(),
				longitude: t.Numeric(),
				radiusMeters: t.Optional(t.Numeric()),
				isActive: t.Optional(t.Boolean()),
				cohort: t.Optional(t.Numeric()),
				notes: t.Optional(t.String()),
			}),
		},
	)

	.patch(
		"/checkpoint-config/:id",
		async ({ params, body, user, set }) => {
			if (!user || !hasRole(user, "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Akses ditolak." };
			}

			const id = parseInt(params.id, 10);
			const updateData: any = { updatedAt: new Date() };

			if (body.label !== undefined) updateData.label = body.label;
			if (body.type !== undefined) updateData.type = body.type;
			if (body.latitude !== undefined)
				updateData.latitude = parseFloat(String(body.latitude));
			if (body.longitude !== undefined)
				updateData.longitude = parseFloat(String(body.longitude));
			if (body.radiusMeters !== undefined)
				updateData.radiusMeters = parseInt(String(body.radiusMeters), 10);
			if (body.isActive !== undefined)
				updateData.isActive = Boolean(body.isActive);
			if (body.cohort !== undefined)
				updateData.cohort = body.cohort
					? parseInt(String(body.cohort), 10)
					: null;
			if (body.notes !== undefined) updateData.notes = body.notes;

			const [updated] = await db
				.update(attendanceCheckpointConfig)
				.set(updateData)
				.where(eq(attendanceCheckpointConfig.id, id))
				.returning();

			return {
				success: true,
				message: "Checkpoint berhasil diperbarui.",
				data: updated,
			};
		},
		{
			body: t.Object({
				label: t.Optional(t.String()),
				type: t.Optional(t.String()),
				latitude: t.Optional(t.Numeric()),
				longitude: t.Optional(t.Numeric()),
				radiusMeters: t.Optional(t.Numeric()),
				isActive: t.Optional(t.Boolean()),
				cohort: t.Optional(t.Numeric()),
				notes: t.Optional(t.String()),
			}),
		},
	)

	.delete("/checkpoint-config/:id", async ({ params, user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Akses ditolak." };
		}
		const id = parseInt(params.id, 10);
		await db
			.delete(attendanceCheckpointConfig)
			.where(eq(attendanceCheckpointConfig.id, id));
		return { success: true, message: "Checkpoint berhasil dihapus." };
	})

	// =========================================================================
	// 8. STAFF: LIVE FEED PRESENSI SELFIE REAL-TIME
	// =========================================================================
	.get("/selfie/live-feed", async ({ query, user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin", "dosen")) {
			set.status = 403;
			return { success: false, message: "Akses ditolak." };
		}

		const { type = "kuliah", sessionId, limit = "20" } = query;
		const limitNum = Math.min(50, parseInt(String(limit), 10) || 20);

		if (type === "kuliah" || type === "piket") {
			const conds = [];
			if (sessionId) {
				conds.push(
					eq(attendanceRecords.sessionId, parseInt(String(sessionId), 10)),
				);
			}
			const records = await db.query.attendanceRecords.findMany({
				where: conds.length > 0 ? and(...conds) : undefined,
				with: {
					student: {
						columns: {
							id: true,
							name: true,
							nim: true,
							cohort: true,
							rombel: true,
						},
					},
					session: true,
				},
				orderBy: [
					desc(attendanceRecords.selfieTakenAt),
					desc(attendanceRecords.id),
				],
				limit: limitNum,
			});
			return { success: true, data: records };
		}

		// ODS
		const records = await db.query.odsAttendanceRecords.findMany({
			with: {
				student: {
					columns: {
						id: true,
						name: true,
						nim: true,
						cohort: true,
						rombel: true,
					},
				},
			},
			orderBy: [
				desc(odsAttendanceRecords.selfieTakenAt),
				desc(odsAttendanceRecords.id),
			],
			limit: limitNum,
		});

		return { success: true, data: records };
	})

	// =========================================================================
	// 9. STAFF: STATISTIK & REKAP SELFIE PER SESI
	// =========================================================================
	.get("/selfie/summary", async ({ query, user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin", "dosen")) {
			set.status = 403;
			return { success: false, message: "Akses ditolak." };
		}

		const { type = "kuliah", sessionId, date } = query;
		const { dateStr } = getWIBDateTime();
		const targetDate = date ? String(date) : dateStr;

		let totalHadir = 0;
		const totalTerlambat = 0;
		let totalPendingReview = 0;
		let totalRadiusViolations = 0;
		let totalFraudFlags = 0;
		let avgDistanceMeters = 0;
		let distanceSum = 0;
		let distanceCount = 0;

		if (type === "kuliah" || type === "piket") {
			const conds = [];
			if (sessionId) {
				conds.push(
					eq(attendanceRecords.sessionId, parseInt(String(sessionId), 10)),
				);
			}
			const records = await db.query.attendanceRecords.findMany({
				where: conds.length > 0 ? and(...conds) : undefined,
			});

			for (const r of records) {
				if (r.status === "hadir") totalHadir++;
				if (r.verificationStatus === "pending_review") totalPendingReview++;
				if (r.isWithinRadius === false) totalRadiusViolations++;
				if (r.distanceFromCheckpoint) {
					distanceSum += r.distanceFromCheckpoint;
					distanceCount++;
				}
			}
		}

		// Count fraud flags
		const flags = await db.query.selfieFraudFlags.findMany({
			where: eq(selfieFraudFlags.attendanceType, String(type)),
		});
		totalFraudFlags = flags.filter((f) => !f.isDismissed).length;

		avgDistanceMeters =
			distanceCount > 0 ? Math.round(distanceSum / distanceCount) : 0;

		return {
			success: true,
			data: {
				type,
				totalHadir,
				totalTerlambat,
				totalPendingReview,
				totalRadiusViolations,
				totalFraudFlags,
				avgDistanceMeters,
				totalRecords: distanceCount,
			},
		};
	})

	// =========================================================================
	// 10. FRAUD FLAGS MANAGEMENT
	// =========================================================================
	.get("/selfie/fraud-flags", async ({ query, user, set }) => {
		if (!user || !hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Akses ditolak." };
		}

		const { attendanceType, isDismissed } = query;
		const conds = [];

		if (attendanceType) {
			conds.push(eq(selfieFraudFlags.attendanceType, String(attendanceType)));
		}
		if (isDismissed !== undefined) {
			conds.push(eq(selfieFraudFlags.isDismissed, isDismissed === "true"));
		}

		const flags = await db.query.selfieFraudFlags.findMany({
			where: conds.length > 0 ? and(...conds) : undefined,
			with: {
				student: {
					columns: {
						id: true,
						name: true,
						nim: true,
						cohort: true,
						rombel: true,
					},
				},
				reviewer: { columns: { id: true, fullName: true } },
			},
			orderBy: [desc(selfieFraudFlags.createdAt)],
		});

		return { success: true, data: flags };
	})

	.patch(
		"/selfie/fraud-flags/:id",
		async ({ params, body, user, set }) => {
			if (!user || !hasRole(user, "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Akses ditolak." };
			}

			const flagId = parseInt(params.id, 10);
			const { isDismissed } = body;

			const [updated] = await db
				.update(selfieFraudFlags)
				.set({
					isDismissed: Boolean(isDismissed),
					reviewedBy: user.id,
					reviewedAt: new Date(),
				})
				.where(eq(selfieFraudFlags.id, flagId))
				.returning();

			return {
				success: true,
				message: "Status fraud flag berhasil diperbarui.",
				data: updated,
			};
		},
		{
			body: t.Object({
				isDismissed: t.Boolean(),
			}),
		},
	);
