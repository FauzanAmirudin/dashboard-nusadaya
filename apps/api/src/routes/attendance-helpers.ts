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
	odsAttendanceRecords,
	practicumSchedules,
	pramagangAttendanceRecords,
	studentSemesterRegistrations,
	students,
	users,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { newlyBelowMinimum, pembiasaanGroups } from "../lib/crm-pembiasaan";
import { withCrmRow } from "../lib/crm-store";
import { reconcileInternshipAcc } from "../lib/magang-prerequisites";
import { hasRole } from "../lib/permissions";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import { pilihPercobaanTerbaik } from "../modules/academic/nilai-terbaik";
import { notifyStudent } from "../modules/notifications/notify.service";
// Helper to get current WIB date (YYYY-MM-DD) and time (HH:mm)
/** Pasangan kolom rekap kehadiran yang boleh diisi manual (total, hadir) */
export const MANUAL_ATTENDANCE_PAIRS = [
	["attendanceTotal", "attendancePresent"],
	["attendancePiketTotal", "attendancePiketPresent"],
	["attendanceOdsTotal", "attendanceOdsPresent"],
	["attendancePramagangTotal", "attendancePramagangPresent"],
] as const;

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
	// Satu sinkron per mahasiswa pada satu waktu, agar hasil hitung lama tidak
	// menimpa hasil yang lebih baru
	const dropped = await db.transaction(async (tx) => {
		await tx.execute(sql`select pg_advisory_xact_lock(7301, ${studentId})`);
		return writeAttendanceAggregate(tx, studentId);
	});

	await revokePracticeApprovalIfDropped(studentId, dropped);
}

/**
 * Persetujuan Kehadiran & Pembiasaan mensyaratkan 80%. Bila kehadiran baru
 * saja turun di bawahnya, persetujuan (dan ACC yang bergantung) dicabut.
 */
export async function revokePracticeApprovalIfDropped(
	studentId: number,
	dropped: ReturnType<typeof newlyBelowMinimum>,
) {
	if (dropped.length === 0) return;
	const crm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
		columns: { practiceAttendance: true },
	});
	if (!crm?.practiceAttendance) return;
	const detail = dropped
		.map((g) => `${g.label} ${g.present}/${g.total}`)
		.join(", ");
	await withCrmRow(
		studentId,
		{
			reason: `kehadiran turun di bawah 80% (${detail})`,
			audit: {
				action: "CRM_ATTENDANCE_APPROVAL_REVOKED",
				label: `Persetujuan kehadiran dicabut otomatis (${detail})`,
			},
		},
		(tx) =>
			tx
				.update(crmData)
				.set({ practiceAttendance: false, updatedAt: new Date() })
				.where(eq(crmData.studentId, studentId)),
	);
	await notifyStudent(studentId, {
		title: "Persetujuan kehadiran CRM dicabut",
		body: `Kehadiran pembiasaan turun di bawah 80% (${detail}).`,
		link: "/mahasiswa/panel/crm",
	});
	// ACC CRM bisa ikut dicabut di atas; ACC Magang bergantung padanya
	await reconcileInternshipAcc(studentId);
}

async function writeAttendanceAggregate(
	db: Parameters<Parameters<typeof import("../db").db.transaction>[0]>[0],
	studentId: number,
) {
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

	// Baris Pagi (Threshold 06.22): tetap direkap walau tabnya disembunyikan (AKD-048)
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

	// Angka tersimpan bisa berasal dari isian manual sebelum modul presensi ada.
	// Isian manual yang lebih besar dari catatan dipertahankan; selain itu angka
	// mengikuti catatan presensi, termasuk bila koreksi menurunkannya.
	const previousSynced = existingData?.attendanceSynced ?? {};
	const synced: Record<string, number> = {};
	const settle = (
		key: string,
		total: number,
		present: number,
		storedTotal: number | null | undefined,
		storedPresent: number | null | undefined,
	) => {
		const stored = storedTotal ?? 0;
		if (total >= stored || previousSynced[key] === stored) {
			synced[key] = total;
			return { total, present, fromRecords: true };
		}
		return {
			total: stored,
			present: Math.max(present, storedPresent ?? 0),
			fromRecords: false,
		};
	};
	const piket = settle(
		"piket",
		piketTotal,
		piketHadir,
		existingData?.attendancePiketTotal,
		existingData?.attendancePiketPresent,
	);
	const ods = settle(
		"ods",
		odsTotal,
		odsHadir,
		existingData?.attendanceOdsTotal,
		existingData?.attendanceOdsPresent,
	);
	const pramagang = settle(
		"pramagang",
		pramagangTotal,
		pramagangHadir,
		existingData?.attendancePramagangTotal,
		existingData?.attendancePramagangPresent,
	);
	const baris = settle(
		"baris",
		barisTotal,
		barisTepatWaktu,
		existingData?.attendanceBarisTotal,
		existingData?.attendanceBarisPresent,
	);
	const aggregate = {
		attendanceTotal: kelasPraktikumTotal,
		attendancePresent: kelasPraktikumHadir,
		attendancePiketTotal: piket.total,
		attendancePiketPresent: piket.present,
		attendanceOdsTotal: ods.total,
		attendanceOdsPresent: ods.present,
		attendancePramagangTotal: pramagang.total,
		attendancePramagangPresent: pramagang.present,
		attendanceBarisTotal: baris.total,
		attendanceBarisPresent: baris.present,
		attendanceBarisLate: baris.fromRecords
			? barisTerlambat
			: Math.max(barisTerlambat, existingData?.attendanceBarisLate ?? 0),
		attendanceSynced: synced,
	};

	if (existingData) {
		await db
			.update(academicData)
			.set({ ...aggregate, updatedAt: new Date() })
			.where(eq(academicData.id, existingData.id));
	} else {
		await db.insert(academicData).values({ studentId, ...aggregate });
	}

	// Sinkronkan juga practiceDaysPresent & practiceDaysTotal ke crmData jika ada
	const existingCrm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, studentId),
	});
	if (existingCrm) {
		const totalPractice = ods.total + pramagang.total;
		const presentPractice = ods.present + pramagang.present;
		const hadSyncedPractice =
			(previousSynced.ods ?? 0) + (previousSynced.pramagang ?? 0) > 0;
		// Ikuti hasil hitung terbaru agar koreksi presensi (mis. presensi salah
		// dihapus) ikut menurunkan angka. Bila belum ada sesi presensi sama
		// sekali, angka lama (isian manual sebelum modul presensi) dibiarkan.
		if (totalPractice > 0 || hadSyncedPractice) {
			await db
				.update(crmData)
				.set({
					practiceDaysTotal: totalPractice,
					practiceDaysPresent: Math.min(presentPractice, totalPractice),
					updatedAt: new Date(),
				})
				.where(eq(crmData.studentId, studentId));
		}
	}

	return existingData
		? newlyBelowMinimum(
				pembiasaanGroups(existingData),
				pembiasaanGroups(aggregate),
			)
		: [];
}
