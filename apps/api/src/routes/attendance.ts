import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	academicData,
	attendanceRecords,
	attendanceSessions,
	classSchedules,
	courseEnrollments,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
	crmData,
	dutySchedules,
	odsAttendanceRecords,
	practicumSchedules,
	pramagangAttendanceRecords,
	studentSemesterRegistrations,
	students,
	users,
} from "../db/schema";
import { recordAuditEvent } from "../lib/audit.service";
import { cacheInvalidatePattern } from "../lib/cache";
import { newlyBelowMinimum, pembiasaanGroups } from "../lib/crm-pembiasaan";
import { hasRole } from "../lib/permissions";
import { notifyAfterMutation } from "../lib/realtime";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import {
	MANUAL_ATTENDANCE_PAIRS,
	revokePracticeApprovalIfDropped,
	syncAttendanceAggregate,
} from "./attendance-helpers";

export * from "./attendance-helpers";

import { attendancePiketRoutes } from "./attendance-piket";
import { attendanceStudentRoutes } from "./attendance-student";

export const attendanceRoutes = new Elysia({ prefix: "/attendance" })
	// Presensi berubah: layar KHS/CRM yang terbuka ikut diperbarui
	.onAfterResponse(notifyAfterMutation("attendance"))
	.onAfterResponse(async ({ request, set }) => {
		if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
			const status = typeof set.status === "number" ? set.status : 200;
			if (status < 400) {
				await Promise.all([
					cacheInvalidatePattern("cache:students:*"),
					cacheInvalidatePattern("cache:student:*"),
					cacheInvalidatePattern("cache:attendance:*"),
					cacheInvalidatePattern("cache:dashboard:*"),
				]);
			}
		}
	})
	// Authentication
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})
	// ==========================================
	// SESSIONS CRUD
	// ==========================================
	.get("/sessions", async ({ query }) => {
		const { cohort, sessionType, dateFrom, dateTo, scheduleId } = query;

		const conditions = [];
		if (cohort)
			conditions.push(
				eq(attendanceSessions.cohort, parseInt(cohort as string, 10)),
			);
		if (sessionType && sessionType !== "all")
			conditions.push(
				eq(attendanceSessions.sessionType, sessionType as string),
			);
		if (dateFrom)
			conditions.push(sql`${attendanceSessions.sessionDate} >= ${dateFrom}`);
		if (dateTo)
			conditions.push(sql`${attendanceSessions.sessionDate} <= ${dateTo}`);

		if (scheduleId) {
			const idNum = parseInt(scheduleId as string, 10);
			if (sessionType === "kelas")
				conditions.push(eq(attendanceSessions.classScheduleId, idNum));
			if (sessionType === "praktikum")
				conditions.push(eq(attendanceSessions.practicumScheduleId, idNum));
			if (sessionType === "piket")
				conditions.push(eq(attendanceSessions.dutyScheduleId, idNum));
		}

		const data = await db.query.attendanceSessions.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			with: {
				records: {
					columns: { id: true, status: true },
				},
			},
			orderBy: [
				desc(attendanceSessions.sessionDate),
				desc(attendanceSessions.startTime),
			],
		});

		// Calculate attendance stats for the listing
		const enrichedData = data.map((session) => {
			const totalHadir = session.records.filter(
				(r) => r.status === "hadir",
			).length;
			return {
				...session,
				totalStudents: session.records.length,
				totalPresent: totalHadir,
			};
		});

		return { success: true, data: enrichedData };
	})
	.get("/sessions/:id", async ({ params }) => {
		const id = parseInt(params.id, 10);
		const data = await db.query.attendanceSessions.findFirst({
			where: eq(attendanceSessions.id, id),
			with: {
				records: {
					with: {
						student: {
							columns: { id: true, nim: true, name: true },
						},
					},
				},
			},
		});
		return { success: true, data };
	})
	.post("/sessions", async ({ body, user }) => {
		const payload = body as any;

		const result = await db
			.insert(attendanceSessions)
			.values({
				sessionType: payload.sessionType,
				cohort: parseInt(payload.cohort, 10),
				subject: payload.subject,
				sessionDate: payload.sessionDate,
				startTime: payload.startTime,
				endTime: payload.endTime,
				room: payload.room,
				notes: payload.notes,
				classScheduleId: payload.classScheduleId
					? parseInt(payload.classScheduleId, 10)
					: null,
				practicumScheduleId: payload.practicumScheduleId
					? parseInt(payload.practicumScheduleId, 10)
					: null,
				dutyScheduleId: payload.dutyScheduleId
					? parseInt(payload.dutyScheduleId, 10)
					: null,
				createdBy: user.id,
			})
			.returning();

		return { success: true, data: result[0] };
	})
	.patch("/sessions/:id", async ({ params, body }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const updateData: any = { updatedAt: new Date() };
		if (payload.subject !== undefined) updateData.subject = payload.subject;
		if (payload.sessionDate !== undefined)
			updateData.sessionDate = payload.sessionDate;
		if (payload.startTime !== undefined)
			updateData.startTime = payload.startTime;
		if (payload.endTime !== undefined) updateData.endTime = payload.endTime;
		if (payload.room !== undefined) updateData.room = payload.room;
		if (payload.notes !== undefined) updateData.notes = payload.notes;

		const result = await db
			.update(attendanceSessions)
			.set(updateData)
			.where(eq(attendanceSessions.id, id))
			.returning();
		return { success: true, data: result[0] };
	})
	.delete("/sessions/:id", async ({ params }) => {
		const sessionId = parseInt(params.id, 10);
		const affected = await db
			.selectDistinct({ studentId: attendanceRecords.studentId })
			.from(attendanceRecords)
			.where(eq(attendanceRecords.sessionId, sessionId));
		await db
			.delete(attendanceSessions)
			.where(eq(attendanceSessions.id, sessionId));
		for (const { studentId } of affected) {
			await syncAttendanceAggregate(studentId);
		}
		return { success: true };
	})

	// ==========================================
	// RECORDS CRUD & SYNC
	// ==========================================
	.post("/sessions/:id/records/bulk", async ({ params, body, user }) => {
		const sessionId = parseInt(params.id, 10);
		const { records } = body as {
			records: Array<{ studentId: number; status: string; notes?: string }>;
		};

		// 1. Get existing records for this session to know what to update vs insert
		const existingRecords = await db.query.attendanceRecords.findMany({
			where: eq(attendanceRecords.sessionId, sessionId),
		});

		const existingMap = new Map(existingRecords.map((r) => [r.studentId, r]));

		// 2. Perform upserts
		const studentsToSync = new Set<number>();

		const toInsert = [];
		for (const rec of records) {
			studentsToSync.add(rec.studentId);
			const ext = existingMap.get(rec.studentId);
			if (ext) {
				await db
					.update(attendanceRecords)
					.set({
						status: rec.status,
						notes: rec.notes,
					})
					.where(eq(attendanceRecords.id, ext.id));
			} else {
				toInsert.push({
					sessionId,
					studentId: rec.studentId,
					status: rec.status,
					notes: rec.notes,
					recordedBy: user.id,
				});
			}
		}

		if (toInsert.length > 0) {
			await db.insert(attendanceRecords).values(toInsert);
		}

		// 3. Sync aggregation to academic_data
		// For each student, calculate their aggregate
		for (const studentId of studentsToSync) {
			await syncAttendanceAggregate(studentId);
		}

		return { success: true, message: "Records saved successfully" };
	})

	// ==========================================
	// ACADEMIC DATA (MANUAL OVERRIDE & RESET)
	// ==========================================
	.patch("/academic-data/:studentId", async (context) => {
		const { params, body, set, request } = context;
		const user = (context as any).user;
		// Angka ini syarat persetujuan kehadiran CRM: hanya Akademik/superadmin
		if (!hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Rekap kehadiran hanya dapat diubah tim Akademik.",
			};
		}
		const studentId = Number(params.studentId);
		const existingData = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
			columns: { id: true },
		});
		if (!student) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}

		const payload = (body ?? {}) as Record<string, unknown>;
		const updateData: Record<string, number> = {};
		for (const [total, present] of MANUAL_ATTENDANCE_PAIRS) {
			for (const key of [total, present]) {
				if (payload[key] === undefined) continue;
				const value = payload[key];
				if (!Number.isInteger(value) || (value as number) < 0) {
					set.status = 400;
					return {
						success: false,
						message: `${key} harus bilangan bulat 0 atau lebih.`,
					};
				}
				updateData[key] = value as number;
			}
			const nextTotal = updateData[total] ?? existingData?.[total] ?? 0;
			const nextPresent = updateData[present] ?? existingData?.[present] ?? 0;
			if (nextPresent > nextTotal) {
				set.status = 400;
				return {
					success: false,
					message: `Jumlah hadir (${present}) tidak boleh melebihi total sesi.`,
				};
			}
		}
		if (Object.keys(updateData).length === 0) {
			set.status = 400;
			return { success: false, message: "Tidak ada angka yang diubah." };
		}

		await (existingData
			? db
					.update(academicData)
					.set({ ...updateData, updatedAt: new Date() })
					.where(eq(academicData.id, existingData.id))
			: db.insert(academicData).values({ studentId, ...updateData }));

		await recordAuditEvent({
			user,
			request,
			studentId,
			category: "student",
			panel: "kehadiran",
			action: "ATTENDANCE_SUMMARY_EDITED",
			entity: "academic_data",
			entityId: studentId,
			targetLabel: "Rekap kehadiran (isian manual)",
			beforeData: Object.fromEntries(
				Object.keys(updateData).map((key) => [
					key,
					(existingData as Record<string, unknown> | undefined)?.[key] ?? null,
				]),
			),
			afterData: updateData,
			summary: `Mengubah rekap kehadiran manual: ${Object.keys(updateData).join(", ")}`,
		});
		// Isian manual yang lebih besar dari catatan presensi dipertahankan
		// sinkron; angka hari praktik dan persetujuan CRM ikut diperbarui.
		await syncAttendanceAggregate(studentId);
		const data = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		// Sinkron di atas membandingkan dengan angka yang baru diisi, jadi
		// penurunan karena isian manual diperiksa terhadap angka sebelumnya
		await revokePracticeApprovalIfDropped(
			studentId,
			newlyBelowMinimum(pembiasaanGroups(existingData), pembiasaanGroups(data)),
		);
		const refreshed = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		return { success: true, data: refreshed };
	})
	.delete("/academic-data/:studentId", async (context) => {
		const { params, set, request } = context;
		const user = (context as any).user;
		if (!hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Rekap kehadiran hanya dapat direset tim Akademik.",
			};
		}
		const studentId = Number(params.studentId);
		const existingData = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		if (!existingData) {
			set.status = 404;
			return { success: false, message: "Rekap kehadiran tidak ditemukan" };
		}
		const keys = MANUAL_ATTENDANCE_PAIRS.flat();
		await db
			.update(academicData)
			.set({
				...Object.fromEntries(keys.map((key) => [key, 0])),
				attendanceSynced: null,
				updatedAt: new Date(),
			})
			.where(eq(academicData.id, existingData.id));
		await recordAuditEvent({
			user,
			request,
			studentId,
			category: "student",
			panel: "kehadiran",
			action: "ATTENDANCE_SUMMARY_RESET",
			entity: "academic_data",
			entityId: studentId,
			targetLabel: "Rekap kehadiran",
			beforeData: Object.fromEntries(
				keys.map((key) => [key, existingData[key]]),
			),
			afterData: Object.fromEntries(keys.map((key) => [key, 0])),
			summary:
				"Mereset rekap kehadiran; angka dihitung ulang dari catatan presensi",
		});
		// Catatan presensi tidak dihapus: rekap langsung dihitung ulang darinya
		await syncAttendanceAggregate(studentId);
		return { success: true, message: "Attendance data reset successfully" };
	})

	.use(attendanceStudentRoutes)
	.use(attendancePiketRoutes)
	// =========================================================================
	// MONITORING ALL-SERVICE CONSOLIDATED (PERKULIAHAN + PIKET + BARIS PAGI)
	// =========================================================================
	.get("/all-service/summary", async ({ query }) => {
		const { cohort, rombel, search } = query;
		const studentConds = [eq(students.isArchived, false)];

		if (cohort && cohort !== "all") {
			studentConds.push(eq(students.cohort, parseInt(cohort as string, 10)));
		}
		if (rombel && rombel !== "all") {
			studentConds.push(eq(students.rombel, rombel as string));
		}

		const [allStudents, allGrades, allAcademicData] = await Promise.all([
			db.query.students.findMany({
				where: and(...studentConds),
				orderBy: [asc(students.name)],
			}),
			db.query.courseGrades.findMany(),
			db.query.academicData.findMany(),
		]);

		const acadMap = new Map(allAcademicData.map((a) => [a.studentId, a]));

		// Group grades by student
		const gradesMap = new Map<number, typeof allGrades>();
		for (const g of allGrades) {
			const list = gradesMap.get(g.studentId) || [];
			list.push(g);
			gradesMap.set(g.studentId, list);
		}

		const consolidated = allStudents.map((s) => {
			const sGrades = gradesMap.get(s.id) || [];
			let kuliahTotal = 0;
			let kuliahHadir = 0;
			sGrades.forEach((g) => {
				kuliahTotal += g.totalMeetings || 16;
				kuliahHadir += g.attendancePresent || 0;
			});
			const kuliahRate =
				kuliahTotal > 0 ? Math.round((kuliahHadir / kuliahTotal) * 100) : 0;

			const acad = acadMap.get(s.id);

			// Piket metrics
			const piketTotal = acad?.attendancePiketTotal || 0;
			const piketHadir = acad?.attendancePiketPresent || 0;
			const piketRate =
				piketTotal > 0 ? Math.round((piketHadir / piketTotal) * 100) : 0;

			// Baris Pagi metrics (Threshold 06.22)
			const barisTotal = acad?.attendanceBarisTotal || 0;
			const barisTepatWaktu = acad?.attendanceBarisPresent || 0;
			const barisTerlambat = acad?.attendanceBarisLate || 0;
			const barisRate =
				barisTotal > 0 ? Math.round((barisTepatWaktu / barisTotal) * 100) : 0;

			// Weighted All-Service Index: 50% Kuliah + 25% Piket + 25% Baris Pagi
			// Dihitung dinamis proporsional berdasarkan pilar yang sudah memiliki sesi terjadwal
			let totalWeight = 0;
			let weightedSum = 0;

			if (kuliahTotal > 0) {
				totalWeight += 50;
				weightedSum += kuliahRate * 50;
			}
			if (piketTotal > 0) {
				totalWeight += 25;
				weightedSum += piketRate * 25;
			}
			if (barisTotal > 0) {
				totalWeight += 25;
				weightedSum += barisRate * 25;
			}

			const allServiceScore =
				totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;

			let allServiceStatus: "DISIPLIN" | "PERLU_PEMBINAAN" | "KRITIS" =
				"DISIPLIN";
			if (allServiceScore >= 85) allServiceStatus = "DISIPLIN";
			else if (allServiceScore >= 70) allServiceStatus = "PERLU_PEMBINAAN";
			else allServiceStatus = "KRITIS";

			return {
				id: s.id,
				nim: s.nim || "-",
				name: s.name,
				cohort: s.cohort,
				rombel: s.rombel || "Kelas A",
				program: s.program,
				subProgram: s.subProgram,
				kuliah: {
					totalMeetings: kuliahTotal,
					presentCount: kuliahHadir,
					rate: kuliahRate,
				},
				piket: {
					totalSessions: piketTotal,
					presentCount: piketHadir,
					rate: piketRate,
				},
				barisPagi: {
					totalSessions: barisTotal,
					tepatWaktuCount: barisTepatWaktu,
					terlambatCount: barisTerlambat,
					rate: barisRate,
				},
				allServiceScore,
				allServiceStatus,
			};
		});

		const filtered = search
			? consolidated.filter((s) => {
					const q = (search as string).toLowerCase();
					return (
						s.name.toLowerCase().includes(q) || s.nim.toLowerCase().includes(q)
					);
				})
			: consolidated;

		return { success: true, data: filtered };
	});
