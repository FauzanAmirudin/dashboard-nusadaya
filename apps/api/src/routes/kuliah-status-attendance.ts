import { and, eq, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	attendanceRecords,
	attendanceSessions,
	auditLogs,
	classSchedules,
	students,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { checkRateLimit } from "../lib/rate-limiter";
import { nowWib } from "../modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "./attendance";

const STATUS_LABEL = {
	hadir: "hadir",
	terlambat: "terlambat",
	sakit: "sakit",
	izin: "izin",
	alpha: "tanpa keterangan",
} as const;

/**
 * Presensi kuliah tanpa foto & GPS: mahasiswa cukup memilih status.
 * Hadir dan terlambat langsung tercatat; sakit, izin, dan alpha (tampil
 * "Tanpa Keterangan") menunggu verifikasi staf kehadiran
 * (PATCH /attendance/selfie/:id/verify).
 * Keanggotaan kelas dijaga di middleware/attendance-access.ts.
 */
export const kuliahStatusAttendanceRoutes = new Elysia({
	prefix: "/attendance",
}).post(
	"/kuliah/status-checkin",
	async (context) => {
		const { body, set } = context;
		const user = (
			context as { user?: { id: number; email?: string; username?: string } }
		).user;
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		const student = await db.query.students.findFirst({
			where: or(
				eq(students.studentUserId, user.id),
				eq(students.email, user.email || ""),
				eq(students.nim, user.username || ""),
			),
		});
		if (!student) {
			set.status = 404;
			return { success: false, message: "Profil mahasiswa tidak ditemukan." };
		}
		const limit = await checkRateLimit(`status:kuliah:${student.id}`, {
			maxRequests: 10,
			windowSeconds: 300,
			keyPrefix: "rl:status",
		});
		if (!limit.allowed) {
			set.status = 429;
			return { success: false, message: "Terlalu banyak percobaan presensi." };
		}

		const scheduleId = Number(body.scheduleId);
		const schedule = await db.query.classSchedules.findFirst({
			where: eq(classSchedules.id, scheduleId),
		});
		if (!schedule) {
			set.status = 404;
			return { success: false, message: "Jadwal perkuliahan tidak ditemukan." };
		}
		// Tanpa GPS, jadwal harus yang berlangsung hari ini agar tidak bisa diisi jauh hari.
		const { date: today, day } = nowWib();
		const isToday = schedule.sessionDate
			? schedule.sessionDate === today
			: schedule.dayOfWeek === day;
		if (!isToday) {
			set.status = 400;
			return {
				success: false,
				message: "Presensi hanya bisa diisi pada hari kuliah berlangsung.",
			};
		}

		let session = await db.query.attendanceSessions.findFirst({
			where: and(
				eq(attendanceSessions.classScheduleId, scheduleId),
				eq(attendanceSessions.sessionDate, today),
			),
		});
		if (!session) {
			[session] = await db
				.insert(attendanceSessions)
				.values({
					sessionType: "kelas",
					classScheduleId: scheduleId,
					cohort: schedule.cohort,
					subject: schedule.subject,
					sessionDate: today,
					startTime: schedule.startTime,
					endTime: schedule.endTime,
					room: schedule.room,
					notes: "Sesi kuliah dibuka otomatis via presensi status mahasiswa",
					createdBy: user.id,
				})
				.returning();
		}

		const existing = await db.query.attendanceRecords.findFirst({
			where: and(
				eq(attendanceRecords.sessionId, session.id),
				eq(attendanceRecords.studentId, student.id),
			),
		});
		if (existing) {
			set.status = 409;
			return {
				success: false,
				message: `Anda sudah tercatat pada mata kuliah ini (${existing.status}).`,
				data: existing,
			};
		}

		const status = body.status;
		const needsReview = status !== "hadir" && status !== "terlambat";
		const [record] = await db
			.insert(attendanceRecords)
			.values({
				sessionId: session.id,
				studentId: student.id,
				status,
				notes: body.notes?.trim().slice(0, 300) || null,
				checkinMethod: "self_manual",
				verificationStatus: needsReview ? "pending_review" : "auto_approved",
				recordedBy: user.id,
			})
			.returning();
		await db.insert(auditLogs).values({
			userId: user.id,
			action: "STATUS_CHECKIN_KULIAH",
			entity: "attendance_records",
			entityId: record.id,
			details: { studentId: student.id, subject: schedule.subject, status },
		});
		await syncAttendanceAggregate(student.id);
		await cacheInvalidatePattern("cache:attendance:*");
		await cacheInvalidatePattern("cache:mahasiswa:*");

		return {
			success: true,
			message: needsReview
				? `Pengajuan ${STATUS_LABEL[status]} untuk "${schedule.subject}" terkirim dan menunggu verifikasi.`
				: `Kehadiran "${schedule.subject}" tercatat.`,
			data: { record },
		};
	},
	{
		body: t.Object({
			scheduleId: t.Numeric(),
			status: t.Union([
				t.Literal("hadir"),
				t.Literal("terlambat"),
				t.Literal("sakit"),
				t.Literal("izin"),
				t.Literal("alpha"),
			]),
			notes: t.Optional(t.String({ maxLength: 300 })),
		}),
	},
);
