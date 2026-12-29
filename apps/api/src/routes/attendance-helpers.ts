import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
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
	morningAssemblyRecords,
	morningAssemblyScheduleConfig,
	morningAssemblySessions,
	odsAttendanceRecords,
	practicumSchedules,
	pramagangAttendanceRecords,
	studentSemesterRegistrations,
	students,
	users,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { hasRole } from "../lib/permissions";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import { pilihPercobaanTerbaik } from "../modules/academic/nilai-terbaik";
// Helper to get current WIB date (YYYY-MM-DD) and time (HH:mm)
/** Status KRS yang berarti mahasiswa resmi mengambil semester tersebut. */
export const APPROVED_KRS_STATUSES = ["disetujui_pa", "final"] as const;

/** MK angkatan hanya relevan bila semesternya punya KRS yang sudah disetujui. */
export function isSemesterTaken(
	courseSemester: number | null | undefined,
	approvedSemesters: Set<number>,
) {
	return courseSemester != null && approvedSemesters.has(courseSemester);
}

export function getWIBDateTime(date: Date = new Date()) {
	const formatter = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});
	const parts = formatter.formatToParts(date);
	const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
	const dateStr = `${get("year")}-${get("month")}-${get("day")}`;
	const timeStr = `${get("hour")}:${get("minute")}`;
	return { dateStr, timeStr };
}

// Helper to resolve valid user id or return null if user doesn't exist
export async function resolveValidUserId(
	userId: number | null | undefined,
): Promise<number | null> {
	if (!userId) return null;
	try {
		const u = await db.query.users.findFirst({
			where: eq(users.id, userId),
			columns: { id: true },
		});
		return u ? u.id : null;
	} catch {
		return null;
	}
}

// Helper function to sync attendance aggregate for a student
export async function syncAttendanceAggregate(studentId: number) {
	// Query all records for this student
	const allRecords = await db.query.attendanceRecords.findMany({
		where: eq(attendanceRecords.studentId, studentId),
		with: {
			session: true,
		},
	});

	let kelasPraktikumTotal = 0;
	let kelasPraktikumHadir = 0;

	let piketTotal = 0;
	let piketHadir = 0;

	for (const rec of allRecords) {
		// Ajuan sakit/izin mandiri yang belum disetujui/ditolak belum dihitung.
		if (
			rec.checkinMethod === "self_manual" &&
			(rec.verificationStatus === "pending_review" ||
				rec.verificationStatus === "rejected")
		)
			continue;
		const type = rec.session?.sessionType;
		if (type === "kelas" || type === "praktikum") {
			kelasPraktikumTotal++;
			if (
				rec.status === "hadir" ||
				rec.status === "terlambat" ||
				rec.status === "izin"
			)
				kelasPraktikumHadir++;
		} else if (type === "piket") {
			piketTotal++;
			if (
				rec.status === "hadir" ||
				rec.status === "terlambat" ||
				rec.status === "izin"
			)
				piketHadir++;
		}
	}

	// Agregasi dari tabel courseGrades untuk perkuliahan (karena dosen/akademik menginput absensi per mata kuliah)
	// MK yang diulang dihitung sekali, sama dengan aturan nilai di transkrip
	const studentCourses = pilihPercobaanTerbaik(
		await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, studentId),
		}),
	);
	let courseTotalMeetings = 0;
	let coursePresentMeetings = 0;
	for (const cg of studentCourses) {
		courseTotalMeetings += cg.totalMeetings || 16;
		coursePresentMeetings += cg.attendancePresent || 0;
	}

	// Jika perkuliahan di courseGrades lebih lengkap, gunakan courseGrades
	if (courseTotalMeetings > 0) {
		kelasPraktikumTotal = Math.max(kelasPraktikumTotal, courseTotalMeetings);
		kelasPraktikumHadir = Math.max(kelasPraktikumHadir, coursePresentMeetings);
	}

	// Query ODS
	const odsRecords = await db.query.odsAttendanceRecords.findMany({
		where: eq(odsAttendanceRecords.studentId, studentId),
	});
	const odsTotal = odsRecords.length;
	const odsHadir = odsRecords.filter(
		(r) => r.status === "hadir" || r.status === "izin",
	).length;

	// Query Pramagang
	const pramagangRecords = await db.query.pramagangAttendanceRecords.findMany({
		where: eq(pramagangAttendanceRecords.studentId, studentId),
	});
	const pramagangTotal = pramagangRecords.length;
	const pramagangHadir = pramagangRecords.filter(
		(r) => r.status === "hadir" || r.status === "izin",
	).length;

	// Query Baris Pagi (Threshold 06.22)
	const barisRecords = await db.query.morningAssemblyRecords.findMany({
		where: eq(morningAssemblyRecords.studentId, studentId),
	});
	const barisTotal = barisRecords.length;
	const barisTepatWaktu = barisRecords.filter(
		(r) => r.status === "hadir" || r.status === "izin",
	).length;
	const barisTerlambat = barisRecords.filter(
		(r) => r.status === "terlambat",
	).length;

	// Check if academicData exists
	const existingData = await db.query.academicData.findFirst({
		where: eq(academicData.studentId, studentId),
	});

	const finalPiketTotal = Math.max(
		piketTotal,
		existingData?.attendancePiketTotal || 0,
	);
	const finalPiketHadir = Math.max(
		piketHadir,
		existingData?.attendancePiketPresent || 0,
	);
	const finalOdsTotal = Math.max(
		odsTotal,
		existingData?.attendanceOdsTotal || 0,
	);
	const finalOdsHadir = Math.max(
		odsHadir,
		existingData?.attendanceOdsPresent || 0,
	);
	const finalPramagangTotal = Math.max(
		pramagangTotal,
		existingData?.attendancePramagangTotal || 0,
	);
	const finalPramagangHadir = Math.max(
		pramagangHadir,
		existingData?.attendancePramagangPresent || 0,
	);
	const finalBarisTotal = Math.max(
		barisTotal,
		existingData?.attendanceBarisTotal || 0,
	);
	const finalBarisTepatWaktu = Math.max(
		barisTepatWaktu,
		existingData?.attendanceBarisPresent || 0,
	);
	const finalBarisTerlambat = Math.max(
		barisTerlambat,
		existingData?.attendanceBarisLate || 0,
	);

	if (existingData) {
		await db
			.update(academicData)
			.set({
				attendanceTotal: kelasPraktikumTotal,
				attendancePresent: kelasPraktikumHadir,
				attendancePiketTotal: finalPiketTotal,
				attendancePiketPresent: finalPiketHadir,
				attendanceOdsTotal: finalOdsTotal,
				attendanceOdsPresent: finalOdsHadir,
				attendancePramagangTotal: finalPramagangTotal,
				attendancePramagangPresent: finalPramagangHadir,
				attendanceBarisTotal: finalBarisTotal,
				attendanceBarisPresent: finalBarisTepatWaktu,
				attendanceBarisLate: finalBarisTerlambat,
				updatedAt: new Date(),
			})
			.where(eq(academicData.id, existingData.id));
	} else {
		await db.insert(academicData).values({
			studentId,
			attendanceTotal: kelasPraktikumTotal,
			attendancePresent: kelasPraktikumHadir,
			attendancePiketTotal: finalPiketTotal,
			attendancePiketPresent: finalPiketHadir,
			attendanceOdsTotal: finalOdsTotal,
			attendanceOdsPresent: finalOdsHadir,
			attendancePramagangTotal: finalPramagangTotal,
			attendancePramagangPresent: finalPramagangHadir,
			attendanceBarisTotal: finalBarisTotal,
			attendanceBarisPresent: finalBarisTepatWaktu,
			attendanceBarisLate: finalBarisTerlambat,
		});
	}

	// Sinkronkan juga practiceDaysPresent & practiceDaysTotal ke crmData jika ada
	const existingCrm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (existingCrm) {
		const totalPractice = finalOdsTotal + finalPramagangTotal;
		const presentPractice = finalOdsHadir + finalPramagangHadir;
		if (totalPractice > 0 || presentPractice > 0) {
			await db
				.update(crmData)
				.set({
					practiceDaysTotal: Math.max(
						existingCrm.practiceDaysTotal || 0,
						totalPractice,
					),
					practiceDaysPresent: Math.max(
						existingCrm.practiceDaysPresent || 0,
						presentPractice,
					),
					updatedAt: new Date(),
				})
				.where(eq(crmData.studentId, studentId));
		}
	}
}
