import { eq, inArray } from "drizzle-orm";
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
import { hasRole } from "../lib/permissions";
import { notifyStudent } from "../modules/notifications/notify.service";
import { nowWib } from "../modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "./attendance";

type Actor = { id: number; role?: string; roles?: string[] | null };

/** Dosen hanya untuk kelas yang diampunya; akademik & superadmin untuk semua. */
function canCheck(
	user: Actor,
	sch: { dosenId: number | null; dosenPendampingId: number | null },
) {
	if (hasRole(user as never, "superadmin", "akademik")) return true;
	return (
		hasRole(user as never, "dosen") &&
		(sch.dosenId === user.id || sch.dosenPendampingId === user.id)
	);
}

/**
 * Dosen memeriksa presensi kuliah: "Sesuai" atau "Tidak sesuai". Tidak sesuai
 * mengubah status menjadi alpha (Tanpa Keterangan). Yang tidak diperiksa dosen
 * tidak berubah.
 */
export const kuliahDosenCheckRoutes = new Elysia({ prefix: "/attendance" })
	.get(
		"/kuliah/cek",
		async ({ query, user, set }: any) => {
			if (!user || !hasRole(user, "dosen", "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const date = query.date || nowWib().date;
			const sessions = await db
				.select({ session: attendanceSessions, sch: classSchedules })
				.from(attendanceSessions)
				.innerJoin(
					classSchedules,
					eq(classSchedules.id, attendanceSessions.classScheduleId),
				)
				.where(eq(attendanceSessions.sessionDate, date));
			const mine = sessions.filter((s) => canCheck(user, s.sch));
			const ids = mine.map((s) => s.session.id);
			const records = ids.length
				? await db
						.select({
							id: attendanceRecords.id,
							sessionId: attendanceRecords.sessionId,
							status: attendanceRecords.status,
							notes: attendanceRecords.notes,
							method: attendanceRecords.checkinMethod,
							verification: attendanceRecords.verificationStatus,
							name: students.name,
							nim: students.nim,
						})
						.from(attendanceRecords)
						.innerJoin(students, eq(students.id, attendanceRecords.studentId))
						.where(inArray(attendanceRecords.sessionId, ids))
				: [];
			return {
				success: true,
				data: mine.map((s) => ({
					sessionId: s.session.id,
					subject: s.session.subject,
					room: s.session.room,
					startTime: s.session.startTime,
					endTime: s.session.endTime,
					cohort: s.session.cohort,
					records: records
						.filter((r) => r.sessionId === s.session.id)
						.sort((a, b) => a.name.localeCompare(b.name)),
				})),
			};
		},
		{ query: t.Object({ date: t.Optional(t.String()) }) },
	)
	.patch(
		"/kuliah/records/:id/cek",
		async ({ params, body, user, set }: any) => {
			if (!user || !hasRole(user, "dosen", "akademik", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const row = await db
				.select({ rec: attendanceRecords, sch: classSchedules })
				.from(attendanceRecords)
				.innerJoin(
					attendanceSessions,
					eq(attendanceSessions.id, attendanceRecords.sessionId),
				)
				.innerJoin(
					classSchedules,
					eq(classSchedules.id, attendanceSessions.classScheduleId),
				)
				.where(eq(attendanceRecords.id, params.id))
				.then((r) => r[0]);
			if (!row) {
				set.status = 404;
				return { success: false, message: "Catatan presensi tidak ditemukan." };
			}
			if (!canCheck(user, row.sch)) {
				set.status = 403;
				return { success: false, message: "Ini bukan kelas yang Anda ampu." };
			}
			const now = new Date();
			const note = body.note?.trim().slice(0, 300);
			const [updated] = await db
				.update(attendanceRecords)
				.set(
					body.sesuai
						? {
								verificationStatus: "approved",
								verifiedBy: user.id,
								verifiedAt: now,
								rejectionReason: null,
							}
						: {
								status: "alpha",
								verificationStatus: "approved",
								verifiedBy: user.id,
								verifiedAt: now,
								rejectionReason: note || "Tidak sesuai menurut dosen",
							},
				)
				.where(eq(attendanceRecords.id, params.id))
				.returning();
			await db.insert(auditLogs).values({
				userId: user.id,
				action: body.sesuai ? "DOSEN_CEK_SESUAI" : "DOSEN_CEK_TIDAK_SESUAI",
				entity: "attendance_records",
				entityId: params.id,
				details: { before: row.rec.status, note: note ?? null },
			});
			await syncAttendanceAggregate(row.rec.studentId);
			await cacheInvalidatePattern("cache:attendance:*");
			if (!body.sesuai) {
				await notifyStudent(row.rec.studentId, {
					title: `Presensi ${row.sch.subject} diubah`,
					body: `Dosen menyatakan presensi tidak sesuai. Status menjadi Tanpa Keterangan.${note ? ` ${note}` : ""}`,
					link: "/mahasiswa/jadwal",
				});
			}
			return { success: true, data: updated };
		},
		{
			params: t.Object({ id: t.Numeric() }),
			body: t.Object({
				sesuai: t.Boolean(),
				note: t.Optional(t.String({ maxLength: 300 })),
			}),
		},
	);
