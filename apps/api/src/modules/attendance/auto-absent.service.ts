import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import {
	attendanceRecords,
	attendanceSessions,
	classSchedules,
	courseEnrollments,
	dutySchedules,
	students,
} from "../../db/schema";
import { cacheInvalidatePattern } from "../../lib/cache";
import { syncAttendanceAggregate } from "../../routes/attendance";
import { getActiveAcademicTerm } from "../academic/curriculum.service";
import { nowWib } from "../student-portal/schedule.service";

/** Menit setelah jam selesai kuliah sebelum yang belum mengisi dicatat Tanpa Keterangan. */
const GRACE_MINUTES = Number(process.env.AUTO_ABSENT_GRACE_MINUTES ?? 60);

const toMinutes = (hhmm: string) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h * 60 + (m || 0);
};

/**
 * Kuliah hari ini yang sudah selesai (+ masa tunggu): peserta kelas yang belum
 * punya catatan kehadiran dicatat alpha ("Tanpa Keterangan"), metode "auto_absent".
 * Aman dijalankan berulang; catatan yang sudah ada tidak diubah.
 */
export async function fillAbsentForEndedClasses(
	now = new Date(),
	opts: { scheduleId?: number } = {},
) {
	const { date: today, day, time } = nowWib(now);
	const nowMin = toMinutes(time);
	const term = await getActiveAcademicTerm();
	const schedules = await db.select().from(classSchedules);
	let filled = 0;

	for (const sch of schedules) {
		if (opts.scheduleId && sch.id !== opts.scheduleId) continue;
		const isToday = sch.sessionDate
			? sch.sessionDate === today
			: sch.dayOfWeek === day;
		if (!isToday) continue;
		if (sch.termId && term && sch.termId !== term.id) continue;
		if (nowMin < toMinutes(sch.endTime) + GRACE_MINUTES) continue;

		const people = sch.courseId
			? await db
					.select({ id: students.id })
					.from(courseEnrollments)
					.innerJoin(students, eq(students.id, courseEnrollments.studentId))
					.where(
						and(
							eq(courseEnrollments.courseId, sch.courseId),
							eq(courseEnrollments.status, "aktif"),
							eq(students.studentStatus, "aktif"),
						),
					)
			: await db
					.select({ id: students.id })
					.from(students)
					.where(
						and(
							eq(students.cohort, sch.cohort),
							eq(students.studentStatus, "aktif"),
						),
					);
		if (people.length === 0) continue;

		let session = await db.query.attendanceSessions.findFirst({
			where: and(
				eq(attendanceSessions.classScheduleId, sch.id),
				eq(attendanceSessions.sessionDate, today),
			),
		});
		if (!session) {
			[session] = await db
				.insert(attendanceSessions)
				.values({
					sessionType: "kelas",
					classScheduleId: sch.id,
					cohort: sch.cohort,
					subject: sch.subject,
					sessionDate: today,
					startTime: sch.startTime,
					endTime: sch.endTime,
					room: sch.room,
					notes: "Sesi dibuka otomatis untuk pengisian Tanpa Keterangan",
				})
				.returning();
		}
		const recorded = await db
			.select({ studentId: attendanceRecords.studentId })
			.from(attendanceRecords)
			.where(eq(attendanceRecords.sessionId, session.id));
		const have = new Set(recorded.map((r) => r.studentId));
		const missing = people.filter((p) => !have.has(p.id));
		if (missing.length === 0) continue;

		await db.insert(attendanceRecords).values(
			missing.map((p) => ({
				sessionId: session.id,
				studentId: p.id,
				status: "alpha",
				notes: "Tidak mengisi presensi (otomatis)",
				checkinMethod: "auto_absent",
				verificationStatus: "auto_approved",
			})),
		);
		for (const p of missing) await syncAttendanceAggregate(p.id);
		filled += missing.length;
	}
	if (filled > 0) await cacheInvalidatePattern("cache:attendance:*");
	return { filled };
}

/**
 * Piket hari ini yang sudah lewat jam selesai (+ masa tunggu): anggota kelompok
 * yang belum punya catatan dicatat alpha ("Tanpa Keterangan"), metode "auto_absent".
 */
export async function fillAbsentForEndedDuties(now = new Date()) {
	const { date: today, day, time } = nowWib(now);
	const nowMin = toMinutes(time);
	const duties = await db.select().from(dutySchedules);
	let filled = 0;

	for (const duty of duties) {
		const isToday = duty.sessionDate
			? duty.sessionDate === today
			: duty.dayOfWeek === day;
		if (!isToday) continue;
		if (nowMin < toMinutes(duty.endTime || "17:00") + GRACE_MINUTES) continue;

		const memberIds = (Array.isArray(duty.members) ? duty.members : [])
			.map((m: { id?: number; studentId?: number }) => m?.id ?? m?.studentId)
			.filter((id): id is number => typeof id === "number");
		if (memberIds.length === 0) continue;
		const active = await db
			.select({ id: students.id })
			.from(students)
			.where(
				and(
					inArray(students.id, memberIds),
					eq(students.studentStatus, "aktif"),
				),
			);
		if (active.length === 0) continue;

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
					notes: "Sesi dibuka otomatis untuk pengisian Tanpa Keterangan",
				})
				.returning();
		}
		const recorded = await db
			.select({ studentId: attendanceRecords.studentId })
			.from(attendanceRecords)
			.where(eq(attendanceRecords.sessionId, session.id));
		const have = new Set(recorded.map((r) => r.studentId));
		const missing = active.filter((p) => !have.has(p.id));
		if (missing.length === 0) continue;

		await db.insert(attendanceRecords).values(
			missing.map((p) => ({
				sessionId: session.id,
				studentId: p.id,
				status: "alpha",
				notes: "Tidak mengisi presensi (otomatis)",
				checkinMethod: "auto_absent",
				verificationStatus: "auto_approved",
			})),
		);
		for (const p of missing) await syncAttendanceAggregate(p.id);
		filled += missing.length;
	}
	if (filled > 0) await cacheInvalidatePattern("cache:attendance:*");
	return { filled };
}
