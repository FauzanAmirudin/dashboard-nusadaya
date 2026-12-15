import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import {
	courseGrades,
	courses,
	studentSemesterRegistrations,
} from "../../db/schema";
import { MAX_STUDY_SEMESTERS } from "./student-status.service";

// KRS dianggap sudah diambil bila sudah disetujui PA atau final
export const TAKEN_KRS_STATUSES = ["disetujui_pa", "final"];

export type CompletedSemesterGrade = {
	semester: number;
	courseKey: string;
	attempt: number;
	// Huruf mutu; null atau "-" berarti belum dinilai (nilai akhir 0 bawaan
	// sistem untuk MK yang belum dinilai, jadi tidak bisa dipakai)
	grade: string | null;
};

/**
 * Semester yang tampil di tab Nilai: KRS-nya sudah diambil dan semua mata
 * kuliahnya (percobaan terakhir) sudah punya huruf mutu. Paling banyak
 * sampai batas lama studi. Urut naik.
 */
export function pickCompletedSemesters(
	krsSemesters: number[],
	grades: CompletedSemesterGrade[],
	max = MAX_STUDY_SEMESTERS,
): number[] {
	const latest = new Map<string, CompletedSemesterGrade>();
	for (const g of grades) {
		const key = `${g.semester}|${g.courseKey}`;
		const prev = latest.get(key);
		if (!prev || g.attempt > prev.attempt) latest.set(key, g);
	}
	const complete = new Map<number, boolean>();
	for (const g of latest.values()) {
		const ok = g.grade !== null && g.grade !== "-" && g.grade.trim() !== "";
		complete.set(g.semester, (complete.get(g.semester) ?? true) && ok);
	}
	return [...new Set(krsSemesters)]
		.filter((s) => s >= 1 && s <= max && complete.get(s) === true)
		.sort((a, b) => a - b);
}

export async function listCompletedSemesters(
	studentId: number,
): Promise<number[]> {
	const regs = await db
		.select({ semester: studentSemesterRegistrations.semester })
		.from(studentSemesterRegistrations)
		.where(
			and(
				eq(studentSemesterRegistrations.studentId, studentId),
				inArray(studentSemesterRegistrations.krsStatus, TAKEN_KRS_STATUSES),
			),
		);
	if (regs.length === 0) return [];

	const rows = await db
		.select({
			gradeSemester: courseGrades.semester,
			courseSemester: courses.semester,
			courseCode: courseGrades.courseCode,
			attempt: courseGrades.attempt,
			grade: courseGrades.grade,
		})
		.from(courseGrades)
		.leftJoin(courses, eq(courses.id, courseGrades.courseId))
		.where(eq(courseGrades.studentId, studentId));

	return pickCompletedSemesters(
		regs.map((r) => r.semester),
		rows.map((r) => ({
			semester: r.courseSemester ?? r.gradeSemester ?? 1,
			courseKey: r.courseCode,
			attempt: r.attempt ?? 1,
			grade: r.grade,
		})),
	);
}
