import { and, eq, inArray } from "drizzle-orm";
import type { db } from "../../db";
import {
	classSchedules,
	courseEnrollments,
	courseGrades,
	courses,
	practicumSchedules,
	studentSemesterRegistrations,
	students,
} from "../../db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Periode = { id: number; academicYear: string; semesterType: string };

/** Angkatan yang tidak naik semester saat periode tertentu dibuka. */
const ANGKATAN_TETAP = [
	// Angkatan 17 baru mulai kuliah Desember 2026
	{ cohort: 17, semester: 1, academicYear: "2026/2027", semesterType: "genap" },
];

const angkatanTetap = (tujuan: Omit<Periode, "id">) =>
	ANGKATAN_TETAP.filter(
		(a) =>
			a.academicYear === tujuan.academicYear &&
			a.semesterType === tujuan.semesterType,
	);

/** Naik satu semester, paling tinggi 6; yang sudah di atas 6 tidak diturunkan. */
export function semesterBerikutnya(
	mhs: { cohort: number; currentSemester: number | null },
	tujuan: Omit<Periode, "id">,
) {
	const semester = mhs.currentSemester || 1;
	const tetap = angkatanTetap(tujuan).some(
		(a) => a.cohort === mhs.cohort && a.semester === semester,
	);
	return tetap ? semester : Math.max(semester, Math.min(6, semester + 1));
}

/**
 * Bawa kelas, peserta, nilai, jadwal, dan KRS angkatan yang tetap ke periode
 * tujuan, agar kuliahnya berlanjut dan nilainya tidak ikut terkunci.
 */
export async function pindahkanAngkatanTetap(
	tx: Tx,
	sumberId: number,
	tujuan: Periode,
) {
	const termId = tujuan.id;
	for (const { cohort, semester } of angkatanTetap(tujuan)) {
		const kelas = await tx
			.update(courses)
			.set({ termId, updatedAt: new Date() })
			.where(
				and(
					eq(courses.termId, sumberId),
					eq(courses.cohort, cohort),
					eq(courses.semester, semester),
				),
			)
			.returning({ id: courses.id });
		const ids = kelas.map((k) => k.id);
		if (ids.length > 0) {
			for (const tabel of [
				courseEnrollments,
				courseGrades,
				classSchedules,
				practicumSchedules,
			]) {
				await tx
					.update(tabel)
					.set({ termId })
					.where(inArray(tabel.courseId, ids));
			}
		}
		await tx
			.update(studentSemesterRegistrations)
			.set({ termId, updatedAt: new Date() })
			.where(
				and(
					eq(studentSemesterRegistrations.termId, sumberId),
					eq(studentSemesterRegistrations.semester, semester),
					inArray(
						studentSemesterRegistrations.studentId,
						tx
							.select({ id: students.id })
							.from(students)
							.where(eq(students.cohort, cohort)),
					),
				),
			);
	}
}
