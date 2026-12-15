import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { courseEnrollments, students } from "../../db/schema";

/** Data mahasiswa milik akun yang login (identitas dari token, bukan dari URL). */
export async function findOwnStudent(userId: number) {
	return db.query.students.findFirst({
		where: eq(students.studentUserId, userId),
	});
}

/** MK yang diikuti mahasiswa: peserta kelas aktif, hasil KRS (AKD-091). */
export async function getActiveCourseIds(studentId: number) {
	const rows = await db.query.courseEnrollments.findMany({
		where: and(
			eq(courseEnrollments.studentId, studentId),
			eq(courseEnrollments.status, "aktif"),
		),
		columns: { courseId: true },
	});
	return new Set(rows.map((r) => r.courseId));
}

type ClassLike = { courseId: number | null; cohort: number };

/**
 * Jadwal kelas/praktikum milik mahasiswa: bila jadwal terhubung ke MK, harus
 * peserta MK itu; bila belum terhubung (jadwal lama), cocokkan angkatan.
 */
export function isClassForStudent(
	schedule: ClassLike,
	student: { cohort: number },
	courseIds: Set<number>,
) {
	return schedule.courseId
		? courseIds.has(schedule.courseId)
		: schedule.cohort === student.cohort;
}

/**
 * Anggota kelompok piket. Data nyata: `members` = [{ id, nim, name }] dengan
 * `id` = students.id (sama seperti attendance.ts). `studentId` hanya cadangan
 * untuk format di komentar skema.
 */
export function isDutyMember(members: unknown, studentId: number) {
	return (
		Array.isArray(members) &&
		members.some((m) => {
			const row = m as { id?: unknown; studentId?: unknown } | null;
			return Number(row?.id ?? row?.studentId) === studentId;
		})
	);
}
