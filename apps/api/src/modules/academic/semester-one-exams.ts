/**
 * Syarat ACC Akademik "Lulus UTS/UAS" hanya untuk mata kuliah SEMESTER 1
 * (keputusan 4 Des 2026). Lulus bila SEMUA MK semester 1 sudah dinilai dan
 * semuanya >= 60. MK tanpa kolom semester dianggap semester 1.
 */
export const EXAM_PASS_SCORE = 60;

export type ExamStatus = "LULUS" | "REMEDIAL" | "BELUM_LENGKAP";

export interface ExamCount {
	total: number; // jumlah MK semester 1
	passed: number; // nilai >= 60
	remedial: number; // nilai < 60
	pending: number; // belum dinilai
	status: ExamStatus;
}

export interface SemesterOneExams {
	uts: ExamCount;
	uas: ExamCount;
}

export interface ExamCourseInput {
	semester: number | null | undefined;
	utsScore: number | null;
	uasScore: number | null;
}

function countExam(scores: (number | null)[]): ExamCount {
	const total = scores.length;
	const passed = scores.filter(
		(s) => s !== null && s >= EXAM_PASS_SCORE,
	).length;
	const remedial = scores.filter(
		(s) => s !== null && s < EXAM_PASS_SCORE,
	).length;
	const pending = total - passed - remedial;
	const status: ExamStatus =
		remedial > 0
			? "REMEDIAL"
			: total > 0 && pending === 0
				? "LULUS"
				: "BELUM_LENGKAP";
	return { total, passed, remedial, pending, status };
}

export function summarizeSemesterOneExams(
	courses: ExamCourseInput[],
): SemesterOneExams {
	const semesterOne = courses.filter((c) => (c.semester ?? 1) === 1);
	return {
		uts: countExam(semesterOne.map((c) => c.utsScore)),
		uas: countExam(semesterOne.map((c) => c.uasScore)),
	};
}
