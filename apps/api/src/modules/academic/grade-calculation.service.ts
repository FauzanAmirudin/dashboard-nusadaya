import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	lte,
	notInArray,
} from "drizzle-orm";
import { db } from "../../db";
import {
	academicData,
	academicDocuments,
	academicKhsTranscripts,
	academicTerms,
	auditLogs,
	courseEnrollments,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
	internshipData,
	internshipDocuments,
	studentSemesterRegistrations,
	students,
	users,
} from "../../db/schema";
import {
	recordGradeAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { semesterCode } from "../../lib/cohort";
import { type AuthUser, hasRole } from "../../lib/permissions";
import { hitungIpk, pilihNilaiTerbaik } from "./nilai-terbaik";
import {
	type ExamCourseInput,
	type SemesterOneExams,
	summarizeSemesterOneExams,
} from "./semester-one-exams";

export interface GradeItem {
	courseId: number;
	code: string;
	name: string;
	sks: number;
	type: "teori" | "praktik";
	dosenId: number;
	dosenName?: string;
	rombel: string;
	attendancePresent: number;
	totalMeetings: number;
	attendanceRate: number;
	theoryScore: number | null;
	practicalScore: number | null;
	utsScore: number | null;
	uasScore: number | null;
	finalScore: number;
	grade: string;
	gradePoint: number; // scaled by 100: 400 for 4.00, etc.
	qualityScore: number; // sks * (gradePoint / 100)
	status: "AMAN" | "PERLU_PERHATIAN" | "TIDAK_AMAN" | "PROSES";
	isPassed: boolean;
	isCustomEnrollment?: boolean;
	enrollmentNotes?: string | null;
	semester?: number | null;
	termId?: number | null;
	remedialScore?: number | null;
	mustRepeat?: boolean;
	lecturerSemesterNote?: string | null;
	isLocked?: boolean;
}

export interface StudentAcademicSummary {
	studentId: number;
	nim: string;
	name: string;
	gender?: string;
	cohort: number;
	rombel: string;
	program: string;
	semester: number;
	totalCourses: number;
	totalSksTaken: number;
	totalSksPassed: number;
	qualityScoreTotal: number;
	gpa: number; // IPK scaled by 100
	gpaDisplay: string; // e.g. "3.75"
	// AKD-130: IPS = rata-rata semester ini saja (scaled by 100)
	ips?: number;
	ipsDisplay?: string;
	allUtsPassed: boolean;
	allUasPassed: boolean;
	utsStatus: "LULUS" | "REMEDIAL" | "BELUM_ADA_NILAI";
	uasStatus: "LULUS" | "REMEDIAL" | "BELUM_ADA_NILAI";
	evaluatedUtsCount: number;
	evaluatedUasCount: number;
	/** Syarat ACC: rincian UTS/UAS khusus MK semester 1 */
	semesterOneExams: SemesterOneExams;
	assignmentsCompleted: boolean;
	khsPublished: boolean;
	khsPublishedAt?: Date | null;
	syncedToMagang: boolean;
	syncedToMagangAt?: Date | null;
	pddiktiReported: boolean;
	pddiktiReportedAt?: Date | null;
	paName?: string;
	documentNo?: string;
	grades: GradeItem[];
}

/**
 * Konversi Skor Akhir (0-100) ke Huruf Mutu dan Bobot Indeks (skala 100: 4.00 -> 400)
 */
export function convertScoreToGrade(score: number): {
	grade: string;
	gradePoint: number;
	isPassed: boolean;
} {
	if (score >= 85) return { grade: "A", gradePoint: 400, isPassed: true };
	if (score >= 80) return { grade: "A-", gradePoint: 375, isPassed: true };
	if (score >= 75) return { grade: "B+", gradePoint: 350, isPassed: true };
	if (score >= 70) return { grade: "B", gradePoint: 300, isPassed: true };
	if (score >= 65) return { grade: "B-", gradePoint: 275, isPassed: true };
	if (score >= 60) return { grade: "C+", gradePoint: 250, isPassed: true };
	if (score >= 55) return { grade: "C", gradePoint: 200, isPassed: true };
	// AKD-123: C- belum lulus (perlu remedial). Rentang angka masih CONTOH,
	// menunggu pedoman resmi kampus (F7).
	if (score >= 50) return { grade: "C-", gradePoint: 175, isPassed: false };
	if (score >= 40) return { grade: "D", gradePoint: 100, isPassed: false };
	return { grade: "E", gradePoint: 0, isPassed: false };
}

export function convertGradeToPoint(grade: string): number {
	switch (grade.trim().toUpperCase()) {
		case "A":
			return 400;
		case "A-":
			return 375;
		case "B+":
			return 350;
		case "B":
			return 300;
		case "B-":
			return 275;
		case "C+":
			return 250;
		case "C":
			return 200;
		case "C-":
			return 175;
		case "D":
			return 100;
		default:
			return 0;
	}
}

// AKD-125: huruf yang perlu remedial & batas lulus remedial (setara C).
// Angka masih CONTOH, menunggu pedoman resmi kampus (F7).
const NEEDS_REMEDIAL = ["C-", "D", "E"];
const REMEDIAL_PASS_SCORE = 55;

type GradeWeights = {
	attendance: number;
	theory: number;
	practical: number;
	uts: number;
	uas: number;
};

// Bobot bawaan (sama dengan rumus lama halaman dosen):
// Praktik: Presensi 10, Teori 20, Praktik 40, UTS 15, UAS 15
// Teori:   Presensi 15, Teori/Tugas 25, UTS 30, UAS 30
const DEFAULT_WEIGHTS: Record<"teori" | "praktik", GradeWeights> = {
	praktik: { attendance: 10, theory: 20, practical: 40, uts: 15, uas: 15 },
	teori: { attendance: 15, theory: 25, practical: 0, uts: 30, uas: 30 },
};

/** Bobot nilai sebuah MK: dari pengaturan MK (AKD-122) atau bawaan tipe. */
export function resolveGradeWeights(course: {
	type: string | null;
	gradeWeights?: GradeWeights | null;
}): GradeWeights {
	const w = course.gradeWeights;
	if (w) {
		const total = w.attendance + w.theory + w.practical + w.uts + w.uas;
		if (total === 100) return w;
	}
	return DEFAULT_WEIGHTS[course.type === "praktik" ? "praktik" : "teori"];
}

// Jumlah pertemuan maksimal per mata kuliah (AKD-044: 16, 30, dst.)
const MAX_MEETINGS = 60;
// AKD-091: matikan tebakan peserta kelas dari angkatan/rombel
const USE_LEGACY_COHORT_ROSTER = false;

export class GradeCalculationService {
	/**
	 * Hitung nilai akhir otomatis untuk 1 mahasiswa dari seluruh komponen perkuliahan pertemuan 1-16
	 */
	static async calculateStudentGrades(
		studentId: number,
		semesterArg?: number,
	): Promise<StudentAcademicSummary> {
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});
		if (!student) throw new Error(`Mahasiswa ID ${studentId} tidak ditemukan`);
		// AKD-104: tanpa semester eksplisit, pakai semester mahasiswa saat ini
		// (dulu selalu 1 sehingga nilai semester lain tertimpa ke semester 1)
		const targetSemester = semesterArg ?? student.currentSemester ?? 1;

		// 1. Ambil seluruh mata kuliah pendaftaran khusus (course_enrollments / didaftarkan / ditambahkan)
		// AKD-091: peserta kelas = KRS yang disetujui (course_enrollments aktif)
		const customEnrollments = await db.query.courseEnrollments.findMany({
			where: and(
				eq(courseEnrollments.studentId, studentId),
				eq(courseEnrollments.status, "aktif"),
			),
			with: {
				course: {
					with: {
						dosen: { columns: { fullName: true } },
						meetings: {
							where: and(
								gte(courseMeetings.meetingNumber, 1),
								lte(courseMeetings.meetingNumber, MAX_MEETINGS),
							),
						},
					},
				},
			},
		});

		const customCourses = customEnrollments
			.map((e) => e.course)
			.filter((c): c is NonNullable<typeof c> => c !== null && c !== undefined);

		// 2. Ambil mata kuliah di mana mahasiswa aktif hadir atau memiliki nilai perkuliahan
		const studentAttendances = await db.query.courseMeetingAttendances.findMany(
			{
				where: eq(courseMeetingAttendances.studentId, studentId),
			},
		);
		const activeAttendances = studentAttendances.filter(
			(a) =>
				a.status === "hadir" ||
				(a.theoryScore !== null && a.theoryScore !== undefined) ||
				(a.practicalScore !== null && a.practicalScore !== undefined),
		);
		const activeMeetingIds = activeAttendances.map((a) => a.meetingId);
		let attendedCourses: any[] = [];
		if (activeMeetingIds.length > 0) {
			const meetingsWithAtt = await db.query.courseMeetings.findMany({
				where: inArray(courseMeetings.id, activeMeetingIds),
				columns: { courseId: true },
			});
			const attendedCourseIds = Array.from(
				new Set(meetingsWithAtt.map((m) => m.courseId)),
			);
			if (attendedCourseIds.length > 0) {
				attendedCourses = await db.query.courses.findMany({
					where: inArray(courses.id, attendedCourseIds),
					with: {
						dosen: { columns: { fullName: true } },
						meetings: {
							where: and(
								gte(courseMeetings.meetingNumber, 1),
								lte(courseMeetings.meetingNumber, MAX_MEETINGS),
							),
						},
					},
				});
			}
		}

		// 3. (Dinonaktifkan — AKD-091) Dulu peserta kelas ditebak dari angkatan,
		//    rombel & peminatan. Sekarang hanya dari KRS yang disetujui (langkah 1).
		//    Data lama dipindahkan lewat scripts/migrasi-peserta-kelas-dari-krs.ts.
		let regularCourses: any[] = [];
		if (USE_LEGACY_COHORT_ROSTER && student.cohort) {
			const allCohortCourses = await db.query.courses.findMany({
				where: eq(courses.cohort, student.cohort),
				with: {
					dosen: { columns: { fullName: true } },
					meetings: {
						where: and(
							gte(courseMeetings.meetingNumber, 1),
							lte(courseMeetings.meetingNumber, MAX_MEETINGS),
						),
					},
				},
			});

			regularCourses = allCohortCourses.filter((c) => {
				// Rombel check: hanya cocok jika terbuka (gabungan/semua) atau rombel mahasiswa sama persis
				const isOpenRombel =
					!c.rombel ||
					c.rombel.trim().toLowerCase() === "gabungan" ||
					c.rombel.trim().toLowerCase() === "semua";
				const matchesRombel =
					isOpenRombel ||
					(student.rombel &&
						c.rombel.trim().toLowerCase() ===
							student.rombel.trim().toLowerCase());
				if (!matchesRombel) return false;

				// Peminatan check: filter peminatan spesifik agar tidak tercampur lintas jurusan
				if (c.peminatan && c.peminatan.trim()) {
					const cPem = c.peminatan.trim().toLowerCase();
					if (
						cPem === "indonesia-reguler" ||
						cPem === "umum" ||
						cPem === "gabungan" ||
						cPem === "semua"
					) {
						return true;
					}
					const sSub = (student.subProgram || "").trim().toLowerCase();
					const sProg = (student.program || "").trim().toLowerCase();
					const matchesPem =
						(sSub && sSub === cPem) ||
						(sProg && cPem.includes(sProg)) ||
						(sSub && cPem.includes(sSub));
					if (!matchesPem) return false;
				}

				return true;
			});
		}

		// Gabungkan mata kuliah tanpa duplikasi: murni mata kuliah sah (reguler sesuai peminatan/rombel + pendaftaran tambahan)
		const customCourseIds = new Set(customCourses.map((c) => c.id));
		const customEnrollmentNotes = new Map(
			customEnrollments.map((e) => [e.courseId, e.notes]),
		);

		const courseMap = new Map<number, any>();
		for (const c of regularCourses) courseMap.set(c.id, c);
		for (const c of customCourses) courseMap.set(c.id, c);

		const relevantCourses = Array.from(courseMap.values()).sort((a, b) =>
			(a.code || "").localeCompare(b.code || ""),
		);

		const gradesResult: GradeItem[] = [];
		let countUtsUnderStandard = 0;
		let countUasUnderStandard = 0;
		let totalTheoryAvgSum = 0;
		let evaluatedTheoryCount = 0;
		let totalUtsEvaluated = 0;
		let totalUasEvaluated = 0;
		const examInputs: ExamCourseInput[] = [];

		for (const course of relevantCourses) {
			// Ambil data nilai yang sudah ada di course_grades terlebih dahulu
			const existingGrade = await db.query.courseGrades.findFirst({
				where: and(
					eq(courseGrades.studentId, studentId),
					eq(courseGrades.courseId, course.id),
				),
			});

			const meetingIds = (course.meetings || []).map((m: any) => m.id);
			let attendances: any[] = [];
			if (meetingIds.length > 0) {
				attendances = await db.query.courseMeetingAttendances.findMany({
					where: and(
						eq(courseMeetingAttendances.studentId, studentId),
						inArray(courseMeetingAttendances.meetingId, meetingIds),
					),
				});
			}

			// 1. Presensi (semua pertemuan MK)
			let presentCount = attendances.filter((a) => a.status === "hadir").length;
			if (attendances.length === 0 && existingGrade?.attendancePresent) {
				presentCount = existingGrade.attendancePresent;
			}
			const totalMeetings = course.meetingCount ?? 16;
			const attendanceRate = Math.min(
				100,
				Math.round((presentCount / totalMeetings) * 100),
			);

			// 2. Evaluasi UTS (Pertemuan 8 / meetingType == 'uts')
			const utsMeeting = (course.meetings || []).find(
				(m: any) => m.meetingType === "uts",
			);
			const utsAtt = utsMeeting
				? attendances.find((a) => a.meetingId === utsMeeting.id)
				: null;
			let utsScore: number | null = null;
			if (utsAtt) {
				if (
					utsAtt.practicalScore !== null &&
					utsAtt.practicalScore !== undefined
				) {
					utsScore = Number(utsAtt.practicalScore);
				} else if (
					utsAtt.theoryScore !== null &&
					utsAtt.theoryScore !== undefined
				) {
					utsScore = Number(utsAtt.theoryScore);
				}
			}
			if (
				utsScore === null &&
				existingGrade?.utsScore !== null &&
				existingGrade?.utsScore !== undefined &&
				Number(existingGrade.utsScore) > 0
			) {
				utsScore = Number(existingGrade.utsScore);
			}

			// 3. Evaluasi UAS (Pertemuan 16 / meetingType == 'uas')
			const uasMeeting = (course.meetings || []).find(
				(m: any) => m.meetingType === "uas",
			);
			const uasAtt = uasMeeting
				? attendances.find((a) => a.meetingId === uasMeeting.id)
				: null;
			let uasScore: number | null = null;
			if (uasAtt) {
				if (
					uasAtt.practicalScore !== null &&
					uasAtt.practicalScore !== undefined
				) {
					uasScore = Number(uasAtt.practicalScore);
				} else if (
					uasAtt.theoryScore !== null &&
					uasAtt.theoryScore !== undefined
				) {
					uasScore = Number(uasAtt.theoryScore);
				}
			}
			if (
				uasScore === null &&
				existingGrade?.uasScore !== null &&
				existingGrade?.uasScore !== undefined &&
				Number(existingGrade.uasScore) > 0
			) {
				uasScore = Number(existingGrade.uasScore);
			}

			// 4. Rata-rata Teori & Tugas (Reguler di luar UTS & UAS)
			const regularTheoryAttendances = attendances.filter(
				(a) =>
					(!utsMeeting || a.meetingId !== utsMeeting.id) &&
					(!uasMeeting || a.meetingId !== uasMeeting.id) &&
					a.theoryScore !== null &&
					a.theoryScore !== undefined,
			);
			let avgTheory: number | null = null;
			if (regularTheoryAttendances.length > 0) {
				const theoryScores = regularTheoryAttendances.map((a) =>
					Number(a.theoryScore),
				);
				avgTheory = Math.round(
					theoryScores.reduce((acc, curr) => acc + curr, 0) /
						theoryScores.length,
				);
			} else if (
				existingGrade?.theoryScore !== null &&
				existingGrade?.theoryScore !== undefined &&
				Number(existingGrade.theoryScore) > 0
			) {
				avgTheory = Number(existingGrade.theoryScore);
			}

			// 5. Rata-rata Praktik / Unjuk Kerja (Reguler di luar UTS & UAS)
			const regularPracticalAttendances = attendances.filter(
				(a) =>
					(!utsMeeting || a.meetingId !== utsMeeting.id) &&
					(!uasMeeting || a.meetingId !== uasMeeting.id) &&
					a.practicalScore !== null &&
					a.practicalScore !== undefined,
			);
			let avgPractical: number | null = null;
			if (regularPracticalAttendances.length > 0) {
				const practicalScores = regularPracticalAttendances.map((a) =>
					Number(a.practicalScore),
				);
				avgPractical = Math.round(
					practicalScores.reduce((acc, curr) => acc + curr, 0) /
						practicalScores.length,
				);
			} else if (
				existingGrade?.practicalScore !== null &&
				existingGrade?.practicalScore !== undefined &&
				Number(existingGrade.practicalScore) > 0
			) {
				avgPractical = Number(existingGrade.practicalScore);
			}

			// 6. Formula Pembobotan Vokasi Nusadaya (AKD-06):
			// - Praktik: Presensi 10% + Teori 20% + Praktik 40% + UTS 15% + UAS 15%
			// - Teori:   Presensi 15% + Teori/Tugas 25% + UTS 30% + UAS 30%
			// Normalisasi Dinamis Proporsional:
			// Jika ujian atau komponen belum diselenggarakan (null), dinormalisasi secara proporsional
			// terhadap bobot aktif sehingga mahasiswa tidak dirugikan dengan skor 0 untuk ujian yang belum ada.
			let finalScore = 0;
			const hasAcademicScore =
				avgTheory !== null ||
				avgPractical !== null ||
				utsScore !== null ||
				uasScore !== null;

			// AKD-121/122: satu rumus untuk semua halaman. Bobot per MK (diatur
			// Akademik/dosen pengampu) atau bawaan per tipe MK. Komponen yang belum
			// ada nilainya dinormalisasi agar tidak dihitung nol.
			const weights = resolveGradeWeights(course);
			let activeWeight = weights.attendance;
			let weightedSum = attendanceRate * weights.attendance;
			const components: [number | null, number][] = [
				[avgTheory, weights.theory],
				[avgPractical, weights.practical],
				[utsScore, weights.uts],
				[uasScore, weights.uas],
			];
			for (const [value, weight] of components) {
				if (value !== null && weight > 0) {
					activeWeight += weight;
					weightedSum += value * weight;
				}
			}
			finalScore =
				activeWeight > 0 ? Math.round(weightedSum / activeWeight) : 0;

			// Batas sanitasi skor 0 - 100
			finalScore = Math.max(0, Math.min(100, finalScore));

			// Nilai baru terbit jika ADA komponen akademik (teori/praktik/UTS/UAS).
			// Presensi saja tidak menghasilkan nilai akhir — dulu hal ini membuat
			// mahasiswa tanpa nilai tampil 100/A hanya karena hadir 16 sesi.
			const isEvaluated = hasAcademicScore;
			let { grade, gradePoint, isPassed } = isEvaluated
				? convertScoreToGrade(finalScore)
				: { grade: "-", gradePoint: 0, isPassed: false };

			// AKD-125–127: remedial untuk C-/D/E. Lulus remedial → paling tinggi C.
			// Tetap di bawah C → wajib mengulang di semester berikutnya.
			const remedialScore = existingGrade?.remedialScore ?? null;
			let mustRepeat = false;
			if (
				isEvaluated &&
				NEEDS_REMEDIAL.includes(grade) &&
				remedialScore !== null
			) {
				if (remedialScore >= REMEDIAL_PASS_SCORE) {
					grade = "C";
					gradePoint = 200;
					isPassed = true;
				} else {
					mustRepeat = true;
				}
			}

			// AKD-161: nilai semester yang sudah dikunci tidak dihitung ulang
			const isLocked = Boolean(existingGrade?.isLocked);
			if (isLocked && existingGrade) {
				finalScore = existingGrade.finalScore ?? finalScore;
				grade = existingGrade.grade ?? grade;
				gradePoint = existingGrade.gradePoint ?? gradePoint;
				isPassed = grade !== "-" && !NEEDS_REMEDIAL.includes(grade);
				mustRepeat = existingGrade.mustRepeat;
			}
			const courseSemester = course.semester ?? targetSemester;

			const sks = course.sks || 2;
			const qualityScore = isEvaluated ? sks * (gradePoint / 100) : 0;

			examInputs.push({ semester: course.semester, utsScore, uasScore });
			if (utsScore !== null) {
				totalUtsEvaluated++;
				if (utsScore < 60) countUtsUnderStandard++;
			}
			if (uasScore !== null) {
				totalUasEvaluated++;
				if (uasScore < 60) countUasUnderStandard++;
			}
			if (avgTheory !== null) {
				totalTheoryAvgSum += avgTheory;
				evaluatedTheoryCount++;
			}

			const courseStatus: "AMAN" | "PERLU_PERHATIAN" | "TIDAK_AMAN" | "PROSES" =
				!isEvaluated
					? "PROSES"
					: attendanceRate >= 90 && isPassed
						? "AMAN"
						: attendanceRate >= 75
							? "PERLU_PERHATIAN"
							: "TIDAK_AMAN";

			const gradeItem: GradeItem = {
				courseId: course.id,
				code: course.code,
				name: course.name,
				sks,
				type: course.type as "teori" | "praktik",
				dosenId: course.dosenId,
				dosenName: (course as any).dosen?.fullName || "Dosen Pengampu",
				rombel: course.rombel,
				attendancePresent: presentCount,
				totalMeetings,
				attendanceRate,
				theoryScore: avgTheory,
				practicalScore: avgPractical,
				utsScore: utsScore,
				uasScore: uasScore,
				finalScore,
				grade,
				gradePoint,
				qualityScore,
				status: courseStatus,
				isPassed,
				isCustomEnrollment: customCourseIds.has(course.id),
				enrollmentNotes: customEnrollmentNotes.get(course.id) || null,
				semester: courseSemester,
				termId: course.termId ?? null,
				remedialScore,
				mustRepeat,
				lecturerSemesterNote: existingGrade?.lecturerSemesterNote ?? null,
				isLocked,
			};

			gradesResult.push(gradeItem);

			// Upsert ke courseGrades di database dengan nilai murni (null jika belum diisi)
			if (isLocked) {
				// AKD-161: baris terkunci tidak ditulis ulang
			} else if (existingGrade) {
				await db
					.update(courseGrades)
					.set({
						courseCode: course.code,
						courseName: course.name,
						dosenId: course.dosenId,
						sks,
						attendancePresent: presentCount,
						totalMeetings,
						attendanceRate,
						theoryScore: avgTheory ?? 0,
						practicalScore: avgPractical ?? 0,
						utsScore: utsScore,
						uasScore: uasScore,
						finalScore,
						grade,
						gradePoint,
						semester: courseSemester,
						termId: course.termId ?? null,
						mustRepeat,
						status: courseStatus,
						updatedAt: new Date(),
					})
					.where(eq(courseGrades.id, existingGrade.id));
			} else {
				// Upsert: baris bisa dibuat paralel oleh route lain (unique index menjaga)
				await db
					.insert(courseGrades)
					.values({
						studentId,
						courseId: course.id,
						courseCode: course.code,
						courseName: course.name,
						dosenId: course.dosenId,
						sks,
						attendancePresent: presentCount,
						totalMeetings,
						attendanceRate,
						theoryScore: avgTheory ?? 0,
						practicalScore: avgPractical ?? 0,
						utsScore: utsScore,
						uasScore: uasScore,
						finalScore,
						grade,
						gradePoint,
						semester: courseSemester,
						termId: course.termId ?? null,
						mustRepeat,
						status: courseStatus,
						isAcc: false,
						updatedAt: new Date(),
					})
					.onConflictDoUpdate({
						target: [
							courseGrades.studentId,
							courseGrades.courseCode,
							courseGrades.attempt,
						],
						set: {
							courseId: course.id,
							courseName: course.name,
							dosenId: course.dosenId,
							sks,
							attendancePresent: presentCount,
							totalMeetings,
							attendanceRate,
							theoryScore: avgTheory ?? 0,
							practicalScore: avgPractical ?? 0,
							utsScore: utsScore,
							uasScore: uasScore,
							finalScore,
							grade,
							gradePoint,
							semester: courseSemester,
							termId: course.termId ?? null,
							mustRepeat,
							status: courseStatus,
							updatedAt: new Date(),
						},
					});
			}
		}

		// Bersihkan record course_grades usang yang bukan lagi mata kuliah peserta sah mahasiswa ini
		const validCourseIds = relevantCourses.map((c) => c.id);
		if (validCourseIds.length > 0) {
			await db
				.delete(courseGrades)
				.where(
					and(
						eq(courseGrades.studentId, studentId),
						eq(courseGrades.semester, targetSemester),
						eq(courseGrades.isLocked, false),
						notInArray(courseGrades.courseId, validCourseIds),
					),
				);
		} else {
			await db
				.delete(courseGrades)
				.where(
					and(
						eq(courseGrades.studentId, studentId),
						eq(courseGrades.semester, targetSemester),
						eq(courseGrades.isLocked, false),
					),
				);
		}

		// IPK seluruh semester dari nilai tersimpan (semua percobaan), sama dengan
		// transkrip: MK yang diulang dihitung sekali dengan nilai terbaik.
		const savedGrades = await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, studentId),
			orderBy: [asc(courseGrades.semester), asc(courseGrades.attempt)],
		});
		const {
			ipk: calculatedGpa,
			sksLulus: totalSksPassed,
			mutu: totalQualityPoints,
		} = hitungIpk(
			savedGrades.map((g) => ({
				code: g.courseCode,
				grade: g.status === "PROSES" ? "-" : g.grade,
				gradePoint: g.gradePoint,
				sks: g.sks || 2,
				isPassed: !NEEDS_REMEDIAL.includes(g.grade ?? "-"),
			})),
		);
		const totalSksTaken = pilihNilaiTerbaik(gradesResult).reduce(
			(a, g) => a + g.sks,
			0,
		);

		// AKD-130: IPS per semester, terpisah dari IPK
		const ipsOf = (items: GradeItem[]) => {
			const evaluated = items.filter((g) => g.grade !== "-");
			const sksSum = evaluated.reduce((a, g) => a + g.sks, 0);
			const quality = evaluated.reduce((a, g) => a + g.qualityScore, 0);
			return sksSum > 0 ? Math.round((quality / sksSum) * 100) : 0;
		};
		const calculatedIps = ipsOf(
			gradesResult.filter(
				(g) => (g.semester ?? targetSemester) === targetSemester,
			),
		);
		// Simpan IPS & IPK ke registrasi semester per periode
		const byTerm = new Map<number, GradeItem[]>();
		for (const g of gradesResult) {
			if (!g.termId) continue;
			byTerm.set(g.termId, [...(byTerm.get(g.termId) || []), g]);
		}
		for (const [termId, items] of byTerm) {
			await db
				.update(studentSemesterRegistrations)
				.set({
					ips: ipsOf(items),
					ipk: calculatedGpa,
					sksTaken: items.reduce((a, g) => a + g.sks, 0),
					sksPassed: items
						.filter((g) => g.isPassed)
						.reduce((a, g) => a + g.sks, 0),
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(studentSemesterRegistrations.studentId, studentId),
						eq(studentSemesterRegistrations.termId, termId),
					),
				);
		}

		const utsStatus =
			totalUtsEvaluated === 0
				? "BELUM_ADA_NILAI"
				: countUtsUnderStandard === 0
					? "LULUS"
					: "REMEDIAL";

		const uasStatus =
			totalUasEvaluated === 0
				? "BELUM_ADA_NILAI"
				: countUasUnderStandard === 0
					? "LULUS"
					: "REMEDIAL";

		// Syarat ACC Lulus UTS/UAS: hanya MK semester 1, semua harus sudah dinilai
		const semesterOneExams = summarizeSemesterOneExams(examInputs);
		const allUtsPassed = semesterOneExams.uts.status === "LULUS";
		const allUasPassed = semesterOneExams.uas.status === "LULUS";
		const assignmentsCompleted =
			evaluatedTheoryCount === 0 ||
			totalTheoryAvgSum / evaluatedTheoryCount >= 65;

		// Ambil status academic_data saat ini
		const currentAcademic = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});

		const academicUpdates: Record<string, any> = {
			gpa: calculatedGpa,
			creditsCompleted: totalSksPassed,
			utsPassed: allUtsPassed,
			uasPassed: allUasPassed,
			assignmentsCompleted,
			updatedAt: new Date(),
		};

		if (!currentAcademic) {
			await db.insert(academicData).values({
				studentId,
				...academicUpdates,
				pddiktiInput: false,
				status: calculatedGpa >= 275 ? "AMAN" : "PERLU_PERHATIAN",
			});
		} else {
			await db
				.update(academicData)
				.set(academicUpdates)
				.where(eq(academicData.studentId, studentId));
		}

		// Bersihkan cache terkait
		await Promise.all([
			cacheDel(`cache:student:${studentId}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
		]);

		let paName = "Dosen Pembimbing Akademik";
		if (student.paId) {
			const paUser = await db.query.users.findFirst({
				where: eq(users.id, student.paId),
				columns: { fullName: true },
			});
			if (paUser?.fullName) {
				paName = paUser.fullName;
			}
		}

		// Status terbit per semester (academic_data.khsPublished hanya satu per mahasiswa)
		const publishedKhs = await db.query.academicKhsTranscripts.findFirst({
			where: and(
				eq(academicKhsTranscripts.studentId, studentId),
				eq(academicKhsTranscripts.type, "khs"),
				eq(academicKhsTranscripts.semester, targetSemester),
				isNotNull(academicKhsTranscripts.publishedAt),
			),
			orderBy: [desc(academicKhsTranscripts.publishedAt)],
			columns: { publishedAt: true },
		});
		// Nilai yang sudah dikunci (periode ditutup) = KHS semester itu resmi terbit
		const nilaiSemester = savedGrades.filter(
			(g) => (g.semester ?? 1) === targetSemester,
		);
		const nilaiTerkunci =
			nilaiSemester.length > 0 && nilaiSemester.every((g) => g.isLocked);

		const year = new Date().getFullYear();
		const docNumber = `KHS/NUSADAYA/${year}/A${student.cohort}/${student.nim || student.id}/S${targetSemester}`;

		return {
			studentId: student.id,
			nim: student.nim || "-",
			name: student.name,
			gender: student.gender || "Laki-laki",
			cohort: student.cohort,
			rombel: student.rombel || "Kelas A",
			program: student.program || "Hospitality",
			semester: targetSemester,
			documentNo: docNumber,
			paName,
			totalCourses: relevantCourses.length,
			totalSksTaken,
			totalSksPassed,
			qualityScoreTotal: totalQualityPoints,
			gpa: calculatedGpa,
			gpaDisplay: (calculatedGpa / 100).toFixed(2),
			ips: calculatedIps,
			ipsDisplay: (calculatedIps / 100).toFixed(2),
			allUtsPassed,
			allUasPassed,
			utsStatus,
			uasStatus,
			evaluatedUtsCount: totalUtsEvaluated,
			evaluatedUasCount: totalUasEvaluated,
			semesterOneExams,
			assignmentsCompleted,
			khsPublished: Boolean(publishedKhs) || nilaiTerkunci,
			khsPublishedAt:
				publishedKhs?.publishedAt ??
				(nilaiTerkunci ? (nilaiSemester[0].lockedAt ?? null) : null),
			syncedToMagang: currentAcademic?.syncedToMagang ?? false,
			syncedToMagangAt: currentAcademic?.syncedToMagangAt,
			pddiktiReported: currentAcademic?.pddiktiReported ?? false,
			pddiktiReportedAt: currentAcademic?.pddiktiReportedAt,
			grades: gradesResult,
		};
	}

	/**
	 * AKD-06: Hitung Transkrip Nilai Kumulatif Mahasiswa Keseluruhan Masa Studi
	 */
	static async calculateStudentTranscript(studentId: number) {
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});
		if (!student) throw new Error(`Mahasiswa ID ${studentId} tidak ditemukan`);

		// Pastikan nilai terhitung terkini dari semester berjalan
		await GradeCalculationService.calculateStudentGrades(studentId);

		// Ambil seluruh course_grades mahasiswa ini dari seluruh semester yang pernah ditempuh
		const allGrades = await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, studentId),
			orderBy: [
				asc(courseGrades.semester),
				asc(courseGrades.courseCode),
				asc(courseGrades.attempt),
			],
		});

		const semuaNilai: Array<{
			courseId: number;
			code: string;
			name: string;
			sks: number;
			semester: number;
			finalScore: number;
			grade: string;
			gradePoint: number;
			qualityScore: number;
			isPassed: boolean;
		}> = [];

		for (const g of allGrades) {
			const hasDirectGrade = Boolean(
				g.grade &&
					g.grade.trim() !== "" &&
					g.grade !== "-" &&
					g.grade.toUpperCase() !== "BELUM_DINILAI" &&
					g.grade.toUpperCase() !== "PROSES",
			);
			const hasFinalScore = g.finalScore != null && g.status !== "PROSES";

			// Jika penilaian belum diselesaikan atau belum input nilai akhir / huruf mutu, lewati (tidak masuk transkrip)
			if (!hasDirectGrade && !hasFinalScore) {
				continue;
			}

			let effectiveGrade = "-";
			let effectiveGradePoint = 0;
			let isPassed = false;

			if (hasDirectGrade) {
				effectiveGrade = g.grade!.trim().toUpperCase();
				// Bobot tersimpan didahulukan (termasuk hasil remedial)
				effectiveGradePoint =
					g.gradePoint ?? convertGradeToPoint(effectiveGrade);
				isPassed = !NEEDS_REMEDIAL.includes(effectiveGrade);
			} else if (hasFinalScore) {
				const converted = convertScoreToGrade(g.finalScore!);
				effectiveGrade = converted.grade;
				effectiveGradePoint = converted.gradePoint;
				isPassed = converted.isPassed;
			}

			// Validasi akhir: pastikan huruf mutu valid dan bukan tanda kosong / belum dinilai
			if (
				!effectiveGrade ||
				effectiveGrade === "-" ||
				effectiveGrade === "BELUM_DINILAI" ||
				effectiveGrade === "PROSES"
			) {
				continue;
			}

			const sks = g.sks || 2;
			const qualityScore = sks * (effectiveGradePoint / 100);

			semuaNilai.push({
				courseId: g.courseId ?? 0,
				code: g.courseCode,
				name: g.courseName,
				sks,
				semester: g.semester || 1,
				finalScore: g.finalScore ?? 0,
				grade: effectiveGrade,
				gradePoint: effectiveGradePoint,
				qualityScore,
				isPassed,
			});
		}

		// MK yang diulang tampil dan dihitung sekali: nilai terbaik, lalu terbaru
		const transcriptItems = pilihNilaiTerbaik(semuaNilai).map((g, idx) => ({
			no: idx + 1,
			...g,
		}));
		const {
			ipk: calculatedGpa,
			sksDinilai: totalSksTaken,
			sksLulus: totalSksPassed,
			mutu: totalQualityPoints,
		} = hitungIpk(transcriptItems);
		const gpaNum = calculatedGpa / 100;

		let predikat = "MEMUASKAN";
		if (gpaNum >= 3.51) {
			predikat = "DENGAN PUJIAN (CUMLAUDE)";
		} else if (gpaNum >= 3.0) {
			predikat = "SANGAT MEMUASKAN";
		}

		let paName = "Dosen Pembimbing Akademik";
		if (student.paId) {
			const paUser = await db.query.users.findFirst({
				where: eq(users.id, student.paId),
				columns: { fullName: true },
			});
			if (paUser?.fullName) {
				paName = paUser.fullName;
			}
		}

		const year = new Date().getFullYear();
		const documentNo = `TRX/NUSADAYA/${year}/A${student.cohort}/${student.nim || student.id}`;

		return {
			studentId: student.id,
			nim: student.nim || "-",
			name: student.name,
			cohort: student.cohort,
			rombel: student.rombel || "Kelas A",
			program: student.program || "Hospitality",
			subProgram:
				student.subProgram || student.program || "D1 Perhotelan & Kapal Pesiar",
			faculty: "Pendidikan & Pelatihan Vokasi",
			documentNo,
			paName,
			totalCourses: transcriptItems.length,
			totalSksTaken,
			totalSksPassed,
			qualityScoreTotal: totalQualityPoints,
			gpa: calculatedGpa,
			gpaDisplay: gpaNum.toFixed(2),
			predikatKelulusan: predikat,
			grades: transcriptItems,
		};
	}

	/**
	 * Hitung nilai akhir massal (batch) untuk seluruh mahasiswa dalam kohort / rombel
	 */
	static async calculateCohortGrades(cohort: number, rombel?: string) {
		const allStudents = await db.query.students.findMany({
			where: eq(students.cohort, cohort),
		});

		const filtered =
			rombel && rombel !== "all"
				? allStudents.filter((s) => s.rombel === rombel)
				: allStudents;

		const results: StudentAcademicSummary[] = [];
		for (const s of filtered) {
			const res = await GradeCalculationService.calculateStudentGrades(s.id);
			results.push(res);
		}

		return {
			cohort,
			rombel: rombel || "Semua",
			totalProcessed: results.length,
			results,
		};
	}

	/**
	 * Terbitkan dokumen KHS / Transkrip resmi dengan penomoran dokumen baku Nusadaya
	 */
	static async publishKhsDocument(
		studentId: number,
		semester: number = 1,
		publishedBy?: number,
	) {
		// Hanya Akademik/Superadmin yang boleh menerbitkan KHS
		const penerbit = publishedBy
			? await db.query.users.findFirst({
					where: eq(users.id, publishedBy),
					columns: { id: true, username: true, role: true, roles: true },
				})
			: undefined;
		if (!penerbit || !hasRole(penerbit as AuthUser, "akademik")) {
			throw new Error("Hanya Bagian Akademik yang boleh menerbitkan KHS");
		}
		const validPublisherId = penerbit.id;

		// Hitung ulang nilai agar snapshot terbaru
		const summary = await GradeCalculationService.calculateStudentGrades(
			studentId,
			semester,
		);
		const nilaiSemester = summary.grades.filter(
			(g) => (g.semester ?? semester) === semester,
		);

		// Format penomoran dokumen: KHS/NUSADAYA/{Tahun}/{Angkatan}/{NIM}/S{Semester}
		const year = new Date().getFullYear();
		const docNumber = `KHS/NUSADAYA/${year}/A${summary.cohort}/${summary.nim || summary.studentId}/S${semester}`;

		// Buat snapshot di academic_khs_transcripts
		const [khsRecord] = await db
			.insert(academicKhsTranscripts)
			.values({
				studentId,
				type: "khs",
				semester,
				academicYear: `${year}/${year + 1}`,
				documentNumber: docNumber,
				totalSks: nilaiSemester.reduce((a, g) => a + g.sks, 0),
				gpa: summary.gpa,
				ips: summary.ips,
				gradesSnapshot: nilaiSemester,
				status: "published",
				publishedBy: validPublisherId,
				publishedAt: new Date(),
			})
			.returning();

		// Update flag di academic_data
		await db
			.update(academicData)
			.set({
				khsPublished: true,
				khsPublishedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(academicData.studentId, studentId));

		// Update flag di course_grades
		await db
			.update(courseGrades)
			.set({
				isPublished: true,
				publishedAt: new Date(),
			})
			.where(
				and(
					eq(courseGrades.studentId, studentId),
					eq(courseGrades.semester, semester),
				),
			);

		// Catat audit log
		await recordGradeAudit({
			userId: validPublisherId,
			studentId,
			panel: "akademik",
			action: "PUBLISH_KHS",
			entity: "student",
			entityId: studentId,
			targetLabel: `KHS Resmi Semester ${semester} (${docNumber})`,
			afterData: {
				documentNumber: docNumber,
				semester,
				gpa: summary.gpaDisplay,
				totalSks: summary.totalSksTaken,
				utsStatus: summary.utsStatus,
				uasStatus: summary.uasStatus,
			},
			summary: `Menerbitkan KHS Resmi Semester ${semester} (${docNumber}, IPK ${summary.gpaDisplay})`,
			details: {
				documentNumber: docNumber,
				semester,
				gpa: summary.gpaDisplay,
				totalSks: summary.totalSksTaken,
			},
		});

		// Tambahkan juga ke academic_documents agar tersimpan sebagai arsip resmi
		await db.insert(academicDocuments).values({
			studentId,
			documentKey: "khs",
			fileName: `KHS_Resmi_Semester_${semester}_${summary.nim}.pdf`,
			fileUrl: `/api/students/${studentId}/academic/khs/download?semester=${semester}`,
			mimeType: "application/pdf",
			isVerified: true,
			verifiedAt: new Date(),
			verifiedBy: validPublisherId,
		});

		return {
			success: true,
			documentNumber: docNumber,
			publishedAt: khsRecord.publishedAt,
			summary,
		};
	}

	/**
	 * Sinkronisasi KHS, KRS & Transkrip ke Modul Magang (Segmen 19)
	 * Otomatis memvalidasi berkas pra-paspor tanpa perlu upload scan manual
	 */
	static async syncKhsToMagang(studentId: number, adminId?: number) {
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});
		if (!student) throw new Error("Mahasiswa tidak ditemukan");

		let validAdminId: number | null = null;
		if (adminId) {
			const u = await db.query.users.findFirst({
				where: eq(users.id, adminId),
				columns: { id: true },
			});
			if (u) validAdminId = u.id;
		}

		// Pastikan nilai sudah terhitung
		const summary =
			await GradeCalculationService.calculateStudentGrades(studentId);

		// 1. Update internship_data secara atomik
		const existingInternship = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
		});

		if (existingInternship) {
			await db
				.update(internshipData)
				.set({
					praPasporKhs: true,
					praPasporKrs: true,
					praPasporTranskrip: true,
				})
				.where(eq(internshipData.studentId, studentId));
		} else {
			await db.insert(internshipData).values({
				studentId,
				praPasporKhs: true,
				praPasporKrs: true,
				praPasporTranskrip: true,
			});
		}

		// 2. Hubungkan ke internship_documents jika belum ada
		const existingInternDocs = await db.query.internshipDocuments.findMany({
			where: eq(internshipDocuments.studentId, studentId),
		});

		const internDocKeys = new Set(existingInternDocs.map((d) => d.documentKey));

		if (!internDocKeys.has("khs")) {
			await db.insert(internshipDocuments).values({
				studentId,
				documentKey: "khs",
				fileName: `KHS_Akademik_Tersinkron_${student.nim || studentId}.pdf`,
				fileUrl: `/api/students/${studentId}/academic/khs/download`,
				isVerified: true,
				verifiedAt: new Date(),
				verifiedBy: validAdminId,
			});
		}

		if (!internDocKeys.has("transkrip")) {
			await db.insert(internshipDocuments).values({
				studentId,
				documentKey: "transkrip",
				fileName: `Transkrip_Akademik_Tersinkron_${student.nim || studentId}.pdf`,
				fileUrl: `/api/students/${studentId}/academic/transkrip/download`,
				isVerified: true,
				verifiedAt: new Date(),
				verifiedBy: validAdminId,
			});
		}

		// 3. Update flag di academic_data
		await db
			.update(academicData)
			.set({
				syncedToMagang: true,
				syncedToMagangAt: new Date(),
				syncedToMagangBy: validAdminId,
				updatedAt: new Date(),
			})
			.where(eq(academicData.studentId, studentId));

		// 4. Update status di course_grades
		await db
			.update(courseGrades)
			.set({
				syncedToMagang: true,
				syncedToMagangAt: new Date(),
			})
			.where(eq(courseGrades.studentId, studentId));

		// Catat ke audit log
		await recordGraduationStatusAudit({
			userId: validAdminId,
			studentId,
			panel: "akademik",
			action: "SYNC_KHS_TO_MAGANG",
			entity: "student",
			entityId: studentId,
			targetLabel: `Sinkronisasi KHS/Transkrip ke Magang — ${student.name}`,
			afterData: {
				nim: student.nim,
				gpa: summary.gpaDisplay,
				totalSks: summary.totalSksTaken,
				praPasporKhs: true,
				praPasporKrs: true,
				praPasporTranskrip: true,
			},
			summary: `Menyinkronkan KHS & Transkrip (IPK ${summary.gpaDisplay}) ke panel Magang`,
			details: {
				nim: student.nim,
				gpa: summary.gpaDisplay,
				totalSks: summary.totalSksTaken,
				praPasporKhs: true,
				praPasporKrs: true,
				praPasporTranskrip: true,
			},
		});

		await Promise.all([
			cacheDel(`cache:student:${studentId}`),
			cacheInvalidatePattern("cache:students:list:*"),
		]);

		return {
			success: true,
			message: "KHS, KRS & Transkrip berhasil disinkronkan ke Modul Magang",
			syncedAt: new Date(),
			summary,
		};
	}

	/**
	 * Sinkronisasi Massal (Batch) Seluruh Mahasiswa Kohort ke Modul Magang
	 */
	static async syncAllToMagang(cohort: number, adminId?: number) {
		const allStudents = await db.query.students.findMany({
			where: eq(students.cohort, cohort),
		});

		const results: any[] = [];
		for (const s of allStudents) {
			try {
				const res = await GradeCalculationService.syncKhsToMagang(
					s.id,
					adminId,
				);
				results.push({ studentId: s.id, name: s.name, success: true });
			} catch (err: any) {
				results.push({
					studentId: s.id,
					name: s.name,
					success: false,
					error: err.message,
				});
			}
		}

		return {
			cohort,
			totalProcessed: allStudents.length,
			syncedCount: results.filter((r) => r.success).length,
			results,
		};
	}

	/**
	 * Ekspor data format Neo Feeder PDDIKTI (Segmen 14)
	 * Jenis template:
	 * - 'krs': Kartu Rencana Studi (Aktivitas Kuliah Mahasiswa)
	 * - 'khs': Nilai Perkuliahan Semester
	 * - 'kelulusan': Rekapitulasi SKS & Status Kelulusan PDDIKTI
	 */
	static async exportPddiktiData(
		cohort?: number,
		exportType: "krs" | "khs" | "kelulusan" = "khs",
	) {
		const studentsQuery = cohort ? eq(students.cohort, cohort) : undefined;

		const studentList = await db.query.students.findMany({
			where: studentsQuery,
		});

		const studentIds = studentList.map((s) => s.id);
		let allGrades: any[] = [];
		let allAcademic: any[] = [];

		if (studentIds.length > 0) {
			[allGrades, allAcademic] = await Promise.all([
				db.query.courseGrades.findMany({
					where: inArray(courseGrades.studentId, studentIds),
				}),
				db.query.academicData.findMany({
					where: inArray(academicData.studentId, studentIds),
				}),
			]);
		}

		const gradesByStudent = new Map<number, any[]>();
		for (const g of allGrades) {
			if (!gradesByStudent.has(g.studentId))
				gradesByStudent.set(g.studentId, []);
			gradesByStudent.get(g.studentId)!.push(g);
		}

		const academicByStudent = new Map<number, any>();
		for (const a of allAcademic) {
			academicByStudent.set(a.studentId, a);
		}

		// Kode semester gaya PDDikti (20261 = 2026/2027 Ganjil) dari periode nilai
		const terms = await db
			.select({
				id: academicTerms.id,
				academicYear: academicTerms.academicYear,
				semesterType: academicTerms.semesterType,
			})
			.from(academicTerms);
		const codeByTerm = new Map<number, string>();
		for (const t of terms) {
			const code = semesterCode(t.academicYear, t.semesterType);
			if (code) codeByTerm.set(t.id, code);
		}
		const termCodeOf = (g: any) => (g.termId && codeByTerm.get(g.termId)) || "";

		if (exportType === "krs") {
			const headers = [
				"NIM",
				"Nama Mahasiswa",
				"Angkatan",
				"Rombel",
				"Kode Program Studi",
				"Semester",
				"Kode Semester",
				"Kode Mata Kuliah",
				"Nama Mata Kuliah",
				"Bobot SKS",
			];

			const rows: string[][] = [];
			for (const s of studentList) {
				const grades = gradesByStudent.get(s.id) || [];
				for (const g of grades) {
					rows.push([
						`"${s.nim || s.id}"`,
						`"${s.name}"`,
						`"${s.cohort}"`,
						`"${s.rombel || "Kelas A"}"`,
						`"${s.program || "HOSPITALITY"}"`,
						`"${g.semester || 1}"`,
						`"${termCodeOf(g)}"`,
						`"${g.courseCode}"`,
						`"${g.courseName}"`,
						`"${g.sks || 2}"`,
					]);
				}
			}

			const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join(
				"\n",
			);
			return {
				type: "krs",
				filename: `FEEDER_PDDIKTI_KRS_A${cohort || "SEMUA"}.csv`,
				csv,
			};
		}

		if (exportType === "kelulusan") {
			const headers = [
				"NIM",
				"Nama Mahasiswa",
				"Angkatan",
				"Program Studi",
				"Total SKS Ditempuh",
				"Total SKS Lulus",
				"IPK Kumulatif",
				"Status Mahasiswa",
				"Status PDDIKTI",
			];

			const rows = studentList.map((s) => {
				const acad = academicByStudent.get(s.id);
				const gpaVal = acad?.gpa ? (acad.gpa / 100).toFixed(2) : "0.00";
				return [
					`"${s.nim || s.id}"`,
					`"${s.name}"`,
					`"${s.cohort}"`,
					`"${s.program || "Hospitality"}"`,
					`"${acad?.creditsCompleted || 0}"`,
					`"${acad?.creditsCompleted || 0}"`,
					`"${gpaVal}"`,
					`"${(s.studentStatus || "aktif").toUpperCase()}"`,
					`"${acad?.pddiktiInput ? "TERLAPOR" : "BELUM"}"`,
				];
			});

			const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join(
				"\n",
			);
			return {
				type: "kelulusan",
				filename: `FEEDER_PDDIKTI_KELULUSAN_A${cohort || "SEMUA"}.csv`,
				csv,
			};
		}

		// Default: 'khs' (Nilai Perkuliahan)
		const headers = [
			"NIM",
			"Nama Mahasiswa",
			"Angkatan",
			"Semester",
			"Kode Semester",
			"Kode Mata Kuliah",
			"Nama Mata Kuliah",
			"SKS",
			"Nilai Angka",
			"Nilai Huruf",
			"Bobot Indeks",
			"Status Kelulusan",
		];

		const rows: string[][] = [];
		for (const s of studentList) {
			const grades = gradesByStudent.get(s.id) || [];
			for (const g of grades) {
				const isPassed = (g.gradePoint ?? 0) >= 200;
				rows.push([
					`"${s.nim || s.id}"`,
					`"${s.name}"`,
					`"${s.cohort}"`,
					`"${g.semester || 1}"`,
					`"${termCodeOf(g)}"`,
					`"${g.courseCode}"`,
					`"${g.courseName}"`,
					`"${g.sks || 2}"`,
					`"${g.finalScore ?? g.practicalScore ?? 0}"`,
					`"${g.grade || "E"}"`,
					`"${((g.gradePoint ?? 0) / 100).toFixed(2)}"`,
					`"${isPassed ? "LULUS" : "TIDAK LULUS"}"`,
				]);
			}
		}

		const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
		return {
			type: "khs",
			filename: `FEEDER_PDDIKTI_KHS_NILAI_A${cohort || "SEMUA"}.csv`,
			csv,
		};
	}
}
