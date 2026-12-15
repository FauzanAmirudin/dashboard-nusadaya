import { and, eq, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	attendanceRecords,
	attendanceSessions,
	auditLogs,
	dutySchedules,
	students,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { checkRateLimit } from "../lib/rate-limiter";
import { nowWib } from "../modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "./attendance";

const toMin = (hhmm: string) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h * 60 + (m || 0);
};

/** Menit sebelum jam mulai piket mahasiswa sudah boleh mengisi. */
const EARLY_MINUTES = 30;
/** Menit setelah jam selesai sebelum pengisian otomatis Tanpa Keterangan berjalan. */
export const PIKET_GRACE_MINUTES = Number(
	process.env.AUTO_ABSENT_GRACE_MINUTES ?? 60,
);

/** Pesan galat bila piket bukan hari ini atau di luar jam; null bila boleh diisi. */
export function piketWindowError(
	duty: {
		dayOfWeek: string | null;
		sessionDate: string | null;
		startTime: string | null;
		endTime: string | null;
	},
	now = new Date(),
) {
	const { date, day, time } = nowWib(now);
	const isToday = duty.sessionDate
		? duty.sessionDate === date
		: duty.dayOfWeek === day;
	if (!isToday)
		return "Presensi piket hanya bisa diisi pada hari jadwal piket.";
	const nowMin = toMin(time);
	if (duty.startTime && nowMin < toMin(duty.startTime) - EARLY_MINUTES)
		return `Presensi piket dibuka ${EARLY_MINUTES} menit sebelum jam mulai (${duty.startTime} WIB).`;
	if (duty.endTime && nowMin > toMin(duty.endTime) + PIKET_GRACE_MINUTES)
		return "Waktu presensi piket hari ini sudah ditutup.";
	return null;
}

/**
 * Presensi piket tanpa foto & GPS: mahasiswa memilih status.
 * Hadir/terlambat langsung tercatat; sakit, izin, alpha menunggu verifikasi staf.
 * Keanggotaan kelompok dijaga di middleware/attendance-access.ts.
 */
export const piketStatusAttendanceRoutes = new Elysia({
	prefix: "/attendance",
}).post(
	"/piket/status-checkin",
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
		const limit = await checkRateLimit(`status:piket:${student.id}`, {
			maxRequests: 10,
			windowSeconds: 300,
			keyPrefix: "rl:status",
		});
		if (!limit.allowed) {
			set.status = 429;
			return { success: false, message: "Terlalu banyak percobaan presensi." };
		}

		const duty = await db.query.dutySchedules.findFirst({
			where: eq(dutySchedules.id, Number(body.dutyScheduleId)),
		});
		if (!duty) {
			set.status = 404;
			return { success: false, message: "Jadwal piket tidak ditemukan." };
		}
		const windowError = piketWindowError(duty);
		if (windowError) {
			set.status = 400;
			return { success: false, message: windowError };
		}

		const { date: today } = nowWib();
		let session = await db.query.attendanceSessions.findFirst({
			where: and(
				eq(attendanceSessions.sessionType, "piket"),
				eq(attendanceSessions.dutyScheduleId, duty.id),
				eq(attendanceSessions.sessionDate, today),
			),
		});
		if (!session) {
			[session] = await db
				.insert(attendanceSessions)
				.values({
					sessionType: "piket",
					dutyScheduleId: duty.id,
					cohort: duty.cohort,
					subject: `Piket ${duty.groupName}`,
					sessionDate: today,
					startTime: duty.startTime || "07:00",
					endTime: duty.endTime || "17:00",
					room: duty.room,
					notes: "Sesi piket dibuka via presensi status mahasiswa",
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
				message: `Anda sudah tercatat pada piket ini (${existing.status}).`,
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
			action: "STATUS_CHECKIN_PIKET",
			entity: "attendance_records",
			entityId: record.id,
			details: { studentId: student.id, group: duty.groupName, status },
		});
		await syncAttendanceAggregate(student.id);
		await cacheInvalidatePattern("cache:attendance:*");
		await cacheInvalidatePattern("cache:mahasiswa:*");

		return {
			success: true,
			message: needsReview
				? "Pengajuan presensi piket terkirim dan menunggu verifikasi."
				: "Kehadiran piket tercatat.",
			data: { record },
		};
	},
	{
		body: t.Object({
			dutyScheduleId: t.Numeric(),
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
