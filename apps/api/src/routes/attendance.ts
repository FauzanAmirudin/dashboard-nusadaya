import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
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
	students,
	users,
} from "../db/schema";
import {
	computeObjectDiff,
	recordAuditEvent,
	recordGradeAudit,
} from "../lib/audit.service";
import { cacheInvalidatePattern } from "../lib/cache";
import { isCalendarDate } from "../lib/crm-content";
import { newlyBelowMinimum, pembiasaanGroups } from "../lib/crm-pembiasaan";
import { withCrmRow } from "../lib/crm-store";
import { reconcileInternshipAcc } from "../lib/magang-prerequisites";
import { hasRole } from "../lib/permissions";
import { notifyAfterMutation } from "../lib/realtime";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";

/** Pasangan kolom rekap kehadiran yang boleh diisi manual (total, hadir) */
const MANUAL_ATTENDANCE_PAIRS = [
	["attendanceTotal", "attendancePresent"],
	["attendancePiketTotal", "attendancePiketPresent"],
	["attendanceOdsTotal", "attendanceOdsPresent"],
	["attendancePramagangTotal", "attendancePramagangPresent"],
] as const;

const PRACTICE_STATUSES = [
	"hadir",
	"izin",
	"sakit",
	"alpha",
	"alpa",
	"terlambat",
];

/** Simpan presensi ODS/Pra-Magang (baru atau koreksi) dan catat di audit */
async function savePracticeRecord(
	context: any,
	kind: "ods" | "pramagang",
	label: string,
) {
	const { params, body, user, set, request } = context;
	const table =
		kind === "ods" ? odsAttendanceRecords : pramagangAttendanceRecords;
	const studentId = Number(params.studentId);
	const recordId = params.recordId ? Number(params.recordId) : null;
	const payload = body as any;
	if (
		(recordId === null || payload?.date !== undefined) &&
		!isCalendarDate(payload?.date)
	) {
		set.status = 400;
		return { success: false, message: "Tanggal presensi tidak valid." };
	}
	if (
		(recordId === null || payload?.status !== undefined) &&
		!PRACTICE_STATUSES.includes(payload?.status)
	) {
		set.status = 400;
		return { success: false, message: "Status presensi tidak dikenal." };
	}

	let before: any = null;
	let saved: any;
	if (recordId === null) {
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
			columns: { id: true },
		});
		if (!student) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}
		[saved] = await db
			.insert(table)
			.values({
				studentId,
				date: payload.date,
				status: payload.status,
				notes: payload.notes,
				recordedBy: user.id,
			})
			.returning();
	} else {
		// Presensi harus milik mahasiswa di URL
		const own = and(eq(table.id, recordId), eq(table.studentId, studentId));
		[before] = await db.select().from(table).where(own);
		if (!before) {
			set.status = 404;
			return { success: false, message: "Data presensi tidak ditemukan" };
		}
		[saved] = await db
			.update(table)
			.set({
				date: payload.date ?? before.date,
				status: payload.status ?? before.status,
				notes: payload.notes === undefined ? before.notes : payload.notes,
			})
			.where(own)
			.returning();
	}

	const pick = (r: any) =>
		r ? { date: r.date, status: r.status, notes: r.notes ?? null } : null;
	await recordAuditEvent({
		user,
		request,
		studentId,
		category: "student",
		panel: "kehadiran",
		action: before ? "PRACTICE_PRESENCE_UPDATED" : "PRACTICE_PRESENCE_CREATED",
		entity:
			table === odsAttendanceRecords ? "ods_presence" : "pramagang_presence",
		entityId: saved.id,
		targetLabel: `Presensi ${label} ${saved.date}`,
		beforeData: pick(before),
		afterData: pick(saved),
		summary: before
			? `Mengubah presensi ${label}: ${before.date} ${before.status} → ${saved.date} ${saved.status}`
			: `Menambah presensi ${label} ${saved.date}: ${saved.status}`,
	});
	await syncAttendanceAggregate(studentId);
	return { success: true, data: saved };
}

export const attendanceRoutes = new Elysia({ prefix: "/attendance" })
	// Presensi berubah: layar KHS/CRM yang terbuka ikut diperbarui
	.onAfterResponse(notifyAfterMutation("attendance"))
	.onAfterResponse(async ({ request, set }) => {
		if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
			const status = typeof set.status === "number" ? set.status : 200;
			if (status < 400) {
				await Promise.all([
					cacheInvalidatePattern("cache:students:*"),
					cacheInvalidatePattern("cache:student:*"),
					cacheInvalidatePattern("cache:attendance:*"),
					cacheInvalidatePattern("cache:dashboard:*"),
				]);
			}
		}
	})
	// Authentication
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})
	// ==========================================
	// SESSIONS CRUD
	// ==========================================
	.get("/sessions", async ({ query }) => {
		const { cohort, sessionType, dateFrom, dateTo, scheduleId } = query;

		const conditions = [];
		if (cohort)
			conditions.push(
				eq(attendanceSessions.cohort, parseInt(cohort as string, 10)),
			);
		if (sessionType && sessionType !== "all")
			conditions.push(
				eq(attendanceSessions.sessionType, sessionType as string),
			);
		if (dateFrom)
			conditions.push(sql`${attendanceSessions.sessionDate} >= ${dateFrom}`);
		if (dateTo)
			conditions.push(sql`${attendanceSessions.sessionDate} <= ${dateTo}`);

		if (scheduleId) {
			const idNum = parseInt(scheduleId as string, 10);
			if (sessionType === "kelas")
				conditions.push(eq(attendanceSessions.classScheduleId, idNum));
			if (sessionType === "praktikum")
				conditions.push(eq(attendanceSessions.practicumScheduleId, idNum));
			if (sessionType === "piket")
				conditions.push(eq(attendanceSessions.dutyScheduleId, idNum));
		}

		const data = await db.query.attendanceSessions.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			with: {
				records: {
					columns: { id: true, status: true },
				},
			},
			orderBy: [
				desc(attendanceSessions.sessionDate),
				desc(attendanceSessions.startTime),
			],
		});

		// Calculate attendance stats for the listing
		const enrichedData = data.map((session) => {
			const totalHadir = session.records.filter(
				(r) => r.status === "hadir",
			).length;
			return {
				...session,
				totalStudents: session.records.length,
				totalPresent: totalHadir,
			};
		});

		return { success: true, data: enrichedData };
	})
	.get("/sessions/:id", async ({ params }) => {
		const id = parseInt(params.id, 10);
		const data = await db.query.attendanceSessions.findFirst({
			where: eq(attendanceSessions.id, id),
			with: {
				records: {
					with: {
						student: {
							columns: { id: true, nim: true, name: true },
						},
					},
				},
			},
		});
		return { success: true, data };
	})
	.post("/sessions", async ({ body, user }) => {
		const payload = body as any;

		const result = await db
			.insert(attendanceSessions)
			.values({
				sessionType: payload.sessionType,
				cohort: parseInt(payload.cohort, 10),
				subject: payload.subject,
				sessionDate: payload.sessionDate,
				startTime: payload.startTime,
				endTime: payload.endTime,
				room: payload.room,
				notes: payload.notes,
				classScheduleId: payload.classScheduleId
					? parseInt(payload.classScheduleId, 10)
					: null,
				practicumScheduleId: payload.practicumScheduleId
					? parseInt(payload.practicumScheduleId, 10)
					: null,
				dutyScheduleId: payload.dutyScheduleId
					? parseInt(payload.dutyScheduleId, 10)
					: null,
				createdBy: user.id,
			})
			.returning();

		return { success: true, data: result[0] };
	})
	.patch("/sessions/:id", async ({ params, body }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const updateData: any = { updatedAt: new Date() };
		if (payload.subject !== undefined) updateData.subject = payload.subject;
		if (payload.sessionDate !== undefined)
			updateData.sessionDate = payload.sessionDate;
		if (payload.startTime !== undefined)
			updateData.startTime = payload.startTime;
		if (payload.endTime !== undefined) updateData.endTime = payload.endTime;
		if (payload.room !== undefined) updateData.room = payload.room;
		if (payload.notes !== undefined) updateData.notes = payload.notes;

		const result = await db
			.update(attendanceSessions)
			.set(updateData)
			.where(eq(attendanceSessions.id, id))
			.returning();
		return { success: true, data: result[0] };
	})
	.delete("/sessions/:id", async ({ params }) => {
		const sessionId = parseInt(params.id, 10);
		const affected = await db
			.selectDistinct({ studentId: attendanceRecords.studentId })
			.from(attendanceRecords)
			.where(eq(attendanceRecords.sessionId, sessionId));
		await db
			.delete(attendanceSessions)
			.where(eq(attendanceSessions.id, sessionId));
		for (const { studentId } of affected) {
			await syncAttendanceAggregate(studentId);
		}
		return { success: true };
	})

	// ==========================================
	// RECORDS CRUD & SYNC
	// ==========================================
	.post("/sessions/:id/records/bulk", async ({ params, body, user }) => {
		const sessionId = parseInt(params.id, 10);
		const { records } = body as {
			records: Array<{ studentId: number; status: string; notes?: string }>;
		};

		// 1. Get existing records for this session to know what to update vs insert
		const existingRecords = await db.query.attendanceRecords.findMany({
			where: eq(attendanceRecords.sessionId, sessionId),
		});

		const existingMap = new Map(existingRecords.map((r) => [r.studentId, r]));

		// 2. Perform upserts
		const studentsToSync = new Set<number>();

		const toInsert = [];
		for (const rec of records) {
			studentsToSync.add(rec.studentId);
			const ext = existingMap.get(rec.studentId);
			if (ext) {
				await db
					.update(attendanceRecords)
					.set({
						status: rec.status,
						notes: rec.notes,
					})
					.where(eq(attendanceRecords.id, ext.id));
			} else {
				toInsert.push({
					sessionId,
					studentId: rec.studentId,
					status: rec.status,
					notes: rec.notes,
					recordedBy: user.id,
				});
			}
		}

		if (toInsert.length > 0) {
			await db.insert(attendanceRecords).values(toInsert);
		}

		// 3. Sync aggregation to academic_data
		// For each student, calculate their aggregate
		for (const studentId of studentsToSync) {
			await syncAttendanceAggregate(studentId);
		}

		return { success: true, message: "Records saved successfully" };
	})

	// ==========================================
	// ACADEMIC DATA (MANUAL OVERRIDE & RESET)
	// ==========================================
	.patch("/academic-data/:studentId", async (context) => {
		const { params, body, set, request } = context;
		const user = (context as any).user;
		// Angka ini syarat persetujuan kehadiran CRM: hanya Akademik/superadmin
		if (!hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Rekap kehadiran hanya dapat diubah tim Akademik.",
			};
		}
		const studentId = Number(params.studentId);
		const existingData = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
			columns: { id: true },
		});
		if (!student) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}

		const payload = (body ?? {}) as Record<string, unknown>;
		const updateData: Record<string, number> = {};
		for (const [total, present] of MANUAL_ATTENDANCE_PAIRS) {
			for (const key of [total, present]) {
				if (payload[key] === undefined) continue;
				const value = payload[key];
				if (!Number.isInteger(value) || (value as number) < 0) {
					set.status = 400;
					return {
						success: false,
						message: `${key} harus bilangan bulat 0 atau lebih.`,
					};
				}
				updateData[key] = value as number;
			}
			const nextTotal = updateData[total] ?? existingData?.[total] ?? 0;
			const nextPresent = updateData[present] ?? existingData?.[present] ?? 0;
			if (nextPresent > nextTotal) {
				set.status = 400;
				return {
					success: false,
					message: `Jumlah hadir (${present}) tidak boleh melebihi total sesi.`,
				};
			}
		}
		if (Object.keys(updateData).length === 0) {
			set.status = 400;
			return { success: false, message: "Tidak ada angka yang diubah." };
		}

		await (existingData
			? db
					.update(academicData)
					.set({ ...updateData, updatedAt: new Date() })
					.where(eq(academicData.id, existingData.id))
			: db.insert(academicData).values({ studentId, ...updateData }));

		await recordAuditEvent({
			user,
			request,
			studentId,
			category: "student",
			panel: "kehadiran",
			action: "ATTENDANCE_SUMMARY_EDITED",
			entity: "academic_data",
			entityId: studentId,
			targetLabel: "Rekap kehadiran (isian manual)",
			beforeData: Object.fromEntries(
				Object.keys(updateData).map((key) => [
					key,
					(existingData as Record<string, unknown> | undefined)?.[key] ?? null,
				]),
			),
			afterData: updateData,
			summary: `Mengubah rekap kehadiran manual: ${Object.keys(updateData).join(", ")}`,
		});
		// Isian manual yang lebih besar dari catatan presensi dipertahankan
		// sinkron; angka hari praktik dan persetujuan CRM ikut diperbarui.
		await syncAttendanceAggregate(studentId);
		const data = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		// Sinkron di atas membandingkan dengan angka yang baru diisi, jadi
		// penurunan karena isian manual diperiksa terhadap angka sebelumnya
		await revokePracticeApprovalIfDropped(
			studentId,
			newlyBelowMinimum(pembiasaanGroups(existingData), pembiasaanGroups(data)),
		);
		const refreshed = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		return { success: true, data: refreshed };
	})
	.delete("/academic-data/:studentId", async (context) => {
		const { params, set, request } = context;
		const user = (context as any).user;
		if (!hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Rekap kehadiran hanya dapat direset tim Akademik.",
			};
		}
		const studentId = Number(params.studentId);
		const existingData = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, studentId),
		});
		if (!existingData) {
			set.status = 404;
			return { success: false, message: "Rekap kehadiran tidak ditemukan" };
		}
		const keys = MANUAL_ATTENDANCE_PAIRS.flat();
		await db
			.update(academicData)
			.set({
				...Object.fromEntries(keys.map((key) => [key, 0])),
				attendanceSynced: null,
				updatedAt: new Date(),
			})
			.where(eq(academicData.id, existingData.id));
		await recordAuditEvent({
			user,
			request,
			studentId,
			category: "student",
			panel: "kehadiran",
			action: "ATTENDANCE_SUMMARY_RESET",
			entity: "academic_data",
			entityId: studentId,
			targetLabel: "Rekap kehadiran",
			beforeData: Object.fromEntries(
				keys.map((key) => [key, existingData[key]]),
			),
			afterData: Object.fromEntries(keys.map((key) => [key, 0])),
			summary:
				"Mereset rekap kehadiran; angka dihitung ulang dari catatan presensi",
		});
		// Catatan presensi tidak dihapus: rekap langsung dihitung ulang darinya
		await syncAttendanceAggregate(studentId);
		return { success: true, message: "Attendance data reset successfully" };
	})

	// ==========================================
	// STUDENT INDIVIDUAL ATTENDANCE DATA
	// ==========================================
	.get("/mahasiswa/:studentId/mata-kuliah", async ({ params }) => {
		const studentId = parseInt(params.studentId, 10);
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});

		if (!student) {
			return { success: true, data: { grades: [], records: [] } };
		}

		// 1. Ambil seluruh mata kuliah relevan untuk kohort mahasiswa
		const cohortCourses = await db.query.courses.findMany({
			where: eq(courses.cohort, student.cohort),
			with: {
				dosen: {
					columns: { fullName: true },
				},
			},
		});

		// Filter rombel dan peminatan secara ketat dan konsisten dengan AKD-06
		const filteredCohortCourses = cohortCourses.filter((c) => {
			// Rombel check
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

			// Peminatan check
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

		// 2. Ambil juga mata kuliah pendaftaran tambahan (custom enrollment / lintas angkatan/rombel)
		const customEnrollments = await db.query.courseEnrollments.findMany({
			where: eq(courseEnrollments.studentId, studentId),
			with: {
				course: {
					with: {
						dosen: {
							columns: { fullName: true },
						},
					},
				},
			},
		});

		const customEnrollmentCourseIds = new Set(
			customEnrollments.map((e) => e.courseId),
		);
		const customEnrollmentNotesMap = new Map(
			customEnrollments.map((e) => [e.courseId, e.notes]),
		);

		const customCourses = customEnrollments
			.map((e) => e.course)
			.filter((c): c is NonNullable<typeof c> => c !== null && c !== undefined);

		// Satukan semua mata kuliah aktif mahasiswa (tanpa duplikasi ID)
		const courseMap = new Map<number, any>();
		for (const c of filteredCohortCourses) {
			courseMap.set(c.id, c);
		}
		for (const c of customCourses) {
			courseMap.set(c.id, c);
		}
		const activeCourses = Array.from(courseMap.values());
		const courseIds = activeCourses.map((c) => c.id);

		// 3. Ambil data nilai tersimpan di course_grades untuk mahasiswa ini
		const existingGrades = await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, studentId),
			with: {
				dosen: {
					columns: { fullName: true },
				},
				course: true,
			},
		});

		const gradeMap = new Map<number, any>();
		for (const g of existingGrades) {
			if (g.courseId) {
				gradeMap.set(g.courseId, g);
			}
		}

		// Sinkronisasi otomatis: Jika ada mata kuliah aktif di Manajemen Mata Kuliah yang belum ada baris di course_grades,
		// buatkan record default agar terintegrasi penuh ke modul KHS & Penilaian
		for (const c of activeCourses) {
			if (!gradeMap.has(c.id)) {
				try {
					const inserted = await db
						.insert(courseGrades)
						.values({
							studentId,
							courseId: c.id,
							courseCode: c.code,
							courseName: c.name,
							dosenId: c.dosenId,
							sks: c.sks || 2,
							attendancePresent: 0,
							totalMeetings: 16,
							attendanceRate: 0,
							theoryScore: null,
							practicalScore: null,
							grade: null,
							isAcc: false,
							status: "AMAN",
						})
						.onConflictDoUpdate({
							// Baris bisa sudah dibuat paralel; ambil yang ada daripada menduplikasi
							target: [
								courseGrades.studentId,
								courseGrades.courseCode,
								courseGrades.attempt,
							],
							set: { courseId: c.id, updatedAt: new Date() },
						})
						.returning();
					if (inserted[0]) {
						gradeMap.set(c.id, { ...inserted[0], course: c, dosen: c.dosen });
					}
				} catch {
					gradeMap.set(c.id, {
						id: c.id,
						studentId,
						courseId: c.id,
						courseCode: c.code,
						courseName: c.name,
						dosenId: c.dosenId,
						sks: c.sks || 2,
						attendancePresent: 0,
						totalMeetings: 16,
						attendanceRate: 0,
						theoryScore: null,
						practicalScore: null,
						grade: null,
						isAcc: false,
						status: "AMAN",
						course: c,
						dosen: c.dosen,
					});
				}
			}
		}

		let allMeetings: any[] = [];
		let allAttendances: any[] = [];

		if (courseIds.length > 0) {
			allMeetings = await db.query.courseMeetings.findMany({
				where: and(
					inArray(courseMeetings.courseId, courseIds),
					gte(courseMeetings.meetingNumber, 1),
					lte(courseMeetings.meetingNumber, 16),
				),
				orderBy: [asc(courseMeetings.meetingNumber)],
			});

			const meetingIds = allMeetings.map((m) => m.id);
			if (meetingIds.length > 0) {
				allAttendances = await db.query.courseMeetingAttendances.findMany({
					where: and(
						inArray(courseMeetingAttendances.meetingId, meetingIds),
						eq(courseMeetingAttendances.studentId, studentId),
					),
				});
			}
		}

		const attendanceMap = new Map<number, (typeof allAttendances)[0]>();
		for (const att of allAttendances) {
			attendanceMap.set(att.meetingId, att);
		}

		// Map meetings to each active course
		const enrichedGrades = activeCourses.map((c) => {
			const g = gradeMap.get(c.id) || {};
			const cMeetings = allMeetings
				.filter((m) => m.courseId === c.id)
				.map((m) => {
					const att = attendanceMap.get(m.id);
					return {
						id: m.id,
						meetingNumber: m.meetingNumber,
						meetingType: m.meetingType,
						sessionType: m.sessionType,
						meetingLabel: m.meetingLabel,
						description: m.description,
						meetingDate: m.meetingDate,
						status: att ? att.status : null,
						theoryScore: att ? att.theoryScore : null,
						practicalScore: att ? att.practicalScore : null,
						notes: att ? att.notes : null,
						selfieUrl: att?.selfieUrl || null,
						latitude: att?.latitude || null,
						longitude: att?.longitude || null,
						gpsAccuracy: att?.gpsAccuracy || null,
						locationName: att?.locationName || null,
						distanceFromCheckpoint: att?.distanceFromCheckpoint || null,
						isWithinRadius: att?.isWithinRadius ?? true,
						selfieTakenAt: att?.selfieTakenAt || null,
						verificationStatus: att?.verificationStatus || null,
					};
				});

			// Real-time calculation from actual attendances in DB
			// Real-time calculation from actual attendances in DB
			const presentCount = cMeetings.filter(
				(m) => m.status === "hadir" || m.status === "susulan",
			).length;
			const totalMeetings = 16;
			const attendanceRate = Math.min(
				100,
				Math.round((presentCount / totalMeetings) * 100),
			);

			const validTheories = cMeetings
				.filter((m) => m.theoryScore !== null && m.theoryScore !== undefined)
				.map((m) => m.theoryScore as number);
			const avgTheory =
				validTheories.length > 0
					? Math.round(
							validTheories.reduce((a, b) => a + b, 0) / validTheories.length,
						)
					: null;

			const validPracticals = cMeetings
				.filter(
					(m) => m.practicalScore !== null && m.practicalScore !== undefined,
				)
				.map((m) => m.practicalScore as number);
			const avgPractical =
				validPracticals.length > 0
					? Math.round(
							validPracticals.reduce((a, b) => a + b, 0) /
								validPracticals.length,
						)
					: null;

			// Grade TIDAK dihitung di sini. Satu-satunya sumber nilai akhir adalah
			// GradeCalculationService (bobot AKD-06) yang tersimpan di course_grades.
			// Real data precedence: Nilai resmi berasal dari hasil kalkulasi standar AKD-06 di tabel course_grades
			const finalPresent =
				cMeetings.length > 0 ? presentCount : g.attendancePresent || 0;
			const finalRate =
				cMeetings.length > 0 ? attendanceRate : g.attendanceRate || 0;
			const finalTheory =
				g.theoryScore !== null && g.theoryScore !== undefined
					? g.theoryScore
					: avgTheory;
			const finalPractical =
				g.practicalScore !== null && g.practicalScore !== undefined
					? g.practicalScore
					: avgPractical;
			const finalGrade = g.grade && g.grade.trim() !== "" ? g.grade : "-";
			const finalScore =
				g.finalScore !== null && g.finalScore !== undefined
					? g.finalScore
					: null;
			const gradePoint =
				g.gradePoint !== null && g.gradePoint !== undefined
					? (g.gradePoint / 100).toFixed(2)
					: null;
			const isAcc =
				cMeetings.length > 0 && presentCount === 0 ? false : g.isAcc || false;

			const isCustom = customEnrollmentCourseIds.has(c.id);
			const customNotes = customEnrollmentNotesMap.get(c.id) || null;

			return {
				id: g.id || c.id,
				studentId,
				courseId: c.id,
				courseCode: c.code || g.courseCode,
				courseName: c.name || g.courseName,
				sks: c.sks || g.sks || 2,
				dosenId: c.dosenId,
				dosen: c.dosen || g.dosen || { fullName: "Dosen Pengajar" },
				course: c,
				isAcc: isAcc,
				attitudeNote: g.attitudeNote || "",
				totalMeetings: 16,
				attendancePresent: finalPresent,
				attendanceRate: finalRate,
				theoryScore: finalTheory,
				practicalScore: finalPractical,
				finalScore: finalScore,
				grade: finalGrade,
				gradePoint: gradePoint,
				status: g.status || "AMAN",
				isCustomEnrollment: isCustom,
				enrollmentNotes: customNotes,
				meetings: cMeetings,
			};
		});

		// Backwards-compatible session logs for TabMataKuliah
		const mkRecords = allMeetings.map((m) => {
			const att = attendanceMap.get(m.id);
			const courseObj = activeCourses.find((c) => c.id === m.courseId);
			return {
				id: att?.id || m.id,
				meetingId: m.id,
				studentId,
				status: att?.status || null,
				notes: att?.notes || null,
				theoryScore: att?.theoryScore ?? null,
				practicalScore: att?.practicalScore ?? null,
				selfieUrl: att?.selfieUrl || null,
				latitude: att?.latitude || null,
				longitude: att?.longitude || null,
				gpsAccuracy: att?.gpsAccuracy || null,
				locationName: att?.locationName || null,
				distanceFromCheckpoint: att?.distanceFromCheckpoint || null,
				isWithinRadius: att?.isWithinRadius ?? true,
				selfieTakenAt: att?.selfieTakenAt || null,
				verificationStatus: att?.verificationStatus || null,
				session: {
					id: m.id,
					subject: courseObj?.name || "Perkuliahan",
					sessionDate: m.meetingDate,
					startTime: "08:00",
					endTime: "10:00",
					room: "Ruang Kelas",
					sessionType: "kelas",
				},
			};
		});

		return {
			success: true,
			data: { grades: enrichedGrades, records: mkRecords },
		};
	})
	.patch(
		"/mahasiswa/:studentId/mata-kuliah/:courseGradeId",
		async ({ params, body, user, request }: any) => {
			const studentId = parseInt(params.studentId, 10);
			const courseGradeId = parseInt(params.courseGradeId, 10);
			const payload = body as any;

			const prevGrade = await db.query.courseGrades.findFirst({
				where: eq(courseGrades.id, courseGradeId),
			});

			const updateData: any = { updatedAt: new Date() };

			if (payload.attendancePresent !== undefined)
				updateData.attendancePresent = payload.attendancePresent;
			if (payload.totalMeetings !== undefined)
				updateData.totalMeetings = payload.totalMeetings;
			if (payload.practicalScore !== undefined)
				updateData.practicalScore = payload.practicalScore;
			if (payload.theoryScore !== undefined)
				updateData.theoryScore = payload.theoryScore;
			if (payload.attitudeNote !== undefined)
				updateData.attitudeNote = payload.attitudeNote;

			// Auto calculate rate
			if (
				payload.attendancePresent !== undefined &&
				payload.totalMeetings !== undefined
			) {
				const rate =
					payload.totalMeetings > 0
						? Math.round(
								(payload.attendancePresent / payload.totalMeetings) * 100,
							)
						: 0;
				updateData.attendanceRate = rate;
			}

			// Grade & nilai akhir tidak dihitung di sini: GradeCalculationService
			// di bawah yang menghitung ulang dengan bobot resmi AKD-06.
			if (payload.grade !== undefined) {
				updateData.grade = payload.grade;
			}

			const result = await db
				.update(courseGrades)
				.set(updateData)
				.where(eq(courseGrades.id, courseGradeId))
				.returning();

			try {
				await GradeCalculationService.calculateStudentGrades(studentId, 1);
			} catch (calcErr) {
				console.error(
					`Gagal menghitung ulang nilai student ${studentId}:`,
					calcErr,
				);
			}

			const refreshedGrade = await db.query.courseGrades.findFirst({
				where: eq(courseGrades.id, courseGradeId),
			});
			const diff = computeObjectDiff(
				prevGrade as unknown as Record<string, unknown>,
				(refreshedGrade || result[0] || updateData) as unknown as Record<
					string,
					unknown
				>,
				[
					"practicalScore",
					"theoryScore",
					"finalScore",
					"grade",
					"attitudeNote",
					"attendancePresent",
				],
			);
			if (diff.changed && user) {
				await recordGradeAudit({
					user,
					studentId,
					panel: "akademik",
					action: "COURSE_GRADE_UPDATED",
					entity: "course_grade",
					entityId: courseGradeId,
					targetLabel: `${prevGrade?.courseCode || `MK #${courseGradeId}`} — ${prevGrade?.courseName || ""}`,
					beforeData: diff.beforeData,
					afterData: diff.afterData,
					summary: `Memperbarui nilai MK ${prevGrade?.courseCode || `#${courseGradeId}`}: ${diff.changedKeys.join(", ")}`,
					request,
				});
			}

			return { success: true, data: refreshedGrade || result[0] };
		},
	)
	.patch(
		"/mahasiswa/:studentId/mata-kuliah-meeting/:courseId/:meetingId",
		async ({ params, body, set, user, request }: any) => {
			const studentId = parseInt(params.studentId, 10);
			const courseId = parseInt(params.courseId, 10);
			const meetingId = parseInt(params.meetingId, 10);
			const { status, notes, theoryScore, practicalScore } = body as {
				status: "hadir" | "izin" | "sakit" | "alpha";
				notes?: string;
				theoryScore?: number;
				practicalScore?: number;
			};

			const meeting = await db.query.courseMeetings.findFirst({
				where: and(
					eq(courseMeetings.id, meetingId),
					eq(courseMeetings.courseId, courseId),
				),
				with: { course: true },
			});

			if (!meeting) {
				set.status = 404;
				return { success: false, message: "Pertemuan tidak ditemukan" };
			}

			// Sesi yang tanggalnya masih di masa depan tidak boleh diisi presensi.
			// Sesi tanpa tanggal tetap diizinkan (pembuatan sesi belum mengisi
			// tanggal, sehingga memblokirnya akan mematikan seluruh input presensi),
			// tetapi responsnya memberi peringatan agar jadwal dilengkapi.
			const today = new Date();
			today.setHours(23, 59, 59, 999);
			if (meeting.meetingDate && new Date(meeting.meetingDate) > today) {
				set.status = 400;
				return {
					success: false,
					code: "MEETING_IN_FUTURE",
					message:
						"Sesi ini belum berlangsung. Presensi hanya dapat diisi pada atau setelah tanggal pertemuan.",
				};
			}
			const scheduleWarning = meeting.meetingDate
				? undefined
				: "Tanggal sesi ini belum diatur di Manajemen Mata Kuliah.";

			// Check existing attendance
			const existing = await db.query.courseMeetingAttendances.findFirst({
				where: and(
					eq(courseMeetingAttendances.meetingId, meetingId),
					eq(courseMeetingAttendances.studentId, studentId),
				),
			});

			if (existing) {
				await db
					.update(courseMeetingAttendances)
					.set({
						status,
						notes: notes !== undefined ? notes : existing.notes,
						theoryScore:
							theoryScore !== undefined ? theoryScore : existing.theoryScore,
						practicalScore:
							practicalScore !== undefined
								? practicalScore
								: existing.practicalScore,
						updatedAt: new Date(),
					})
					.where(eq(courseMeetingAttendances.id, existing.id));
			} else {
				await db.insert(courseMeetingAttendances).values({
					meetingId,
					studentId,
					status,
					notes: notes || null,
					theoryScore: theoryScore ?? null,
					practicalScore: practicalScore ?? null,
				});
			}

			const nextTheory =
				theoryScore !== undefined
					? theoryScore
					: (existing?.theoryScore ?? null);
			const nextPractical =
				practicalScore !== undefined
					? practicalScore
					: (existing?.practicalScore ?? null);
			const scoreDiff = computeObjectDiff(
				{
					theoryScore: existing?.theoryScore ?? null,
					practicalScore: existing?.practicalScore ?? null,
				},
				{ theoryScore: nextTheory, practicalScore: nextPractical },
				["theoryScore", "practicalScore"],
			);
			if (scoreDiff.changed && user) {
				await recordGradeAudit({
					user,
					studentId,
					panel: "akademik",
					action: "MEETING_SCORE_UPDATED",
					entity: "course_meeting_attendance",
					entityId: meetingId,
					targetLabel: `${meeting.course?.code || `MK #${courseId}`} • ${meeting.meetingLabel || `Pertemuan ${meeting.meetingNumber}`}`,
					beforeData: scoreDiff.beforeData,
					afterData: scoreDiff.afterData,
					summary: `Mengubah nilai sesi ${meeting.meetingLabel || `Pertemuan #${meeting.meetingNumber}`} (${meeting.course?.name || `Course #${courseId}`})`,
					request,
				});
			}

			// Recalculate full AKD-06 academic grades and attendance in real time
			try {
				await GradeCalculationService.calculateStudentGrades(studentId, 1);
			} catch (calcErr) {
				console.error(`Gagal menghitung nilai student ${studentId}:`, calcErr);
			}

			return {
				success: true,
				message: "Presensi sesi kuliah berhasil diperbarui",
				warning: scheduleWarning,
			};
		},
	)
	.get("/mahasiswa/:studentId/piket", async ({ params, set }) => {
		const studentId = parseInt(params.studentId, 10);
		if (isNaN(studentId)) {
			set.status = 400;
			return { success: false, message: "ID mahasiswa tidak valid" };
		}

		// Get actual attendance records
		const records = await db.query.attendanceRecords.findMany({
			where: eq(attendanceRecords.studentId, studentId),
			with: {
				session: true,
				recorder: { columns: { fullName: true } },
			},
			orderBy: [desc(attendanceRecords.id)],
		});
		const piketRecords = records.filter(
			(r) => r.session.sessionType === "piket",
		);

		// Get duty schedules for this student
		const allSchedules = await db.query.dutySchedules.findMany({
			orderBy: [desc(dutySchedules.id)],
		});

		const studentSchedules = allSchedules.filter((s) => {
			if (!s.members || !Array.isArray(s.members)) return false;
			return s.members.some((m: any) => m.id === studentId);
		});

		return {
			success: true,
			data: { records: piketRecords, schedules: studentSchedules },
		};
	})
	.post("/mahasiswa/:studentId/piket", async ({ params, body, user }) => {
		try {
			const studentId = parseInt(params.studentId, 10);
			const payload = body as any;

			// 1. Find or create a session for this date
			const sessionConditions = [
				eq(attendanceSessions.sessionType, "piket"),
				eq(attendanceSessions.sessionDate, payload.date),
			];
			if (payload.scheduleId) {
				sessionConditions.push(
					eq(
						attendanceSessions.dutyScheduleId,
						parseInt(payload.scheduleId, 10),
					),
				);
			}

			let session = await db.query.attendanceSessions.findFirst({
				where: and(...sessionConditions),
			});

			if (!session) {
				let scheduleDetails = null;
				if (payload.scheduleId) {
					scheduleDetails = await db.query.dutySchedules.findFirst({
						where: eq(dutySchedules.id, parseInt(payload.scheduleId, 10)),
					});
				}

				const result = await db
					.insert(attendanceSessions)
					.values({
						sessionType: "piket",
						cohort: scheduleDetails ? scheduleDetails.cohort : 0,
						subject: scheduleDetails
							? `Piket ${scheduleDetails.groupName}`
							: "Piket Kebersihan",
						sessionDate: payload.date,
						startTime: scheduleDetails?.startTime || "00:00",
						endTime: scheduleDetails?.endTime || "23:59",
						room: scheduleDetails?.room || "Area Kampus",
						dutyScheduleId: scheduleDetails ? scheduleDetails.id : null,
						createdBy: user.id,
					})
					.returning();
				session = result[0];
			}

			// 2. Insert attendance record
			const result = await db
				.insert(attendanceRecords)
				.values({
					sessionId: session.id,
					studentId: studentId,
					status: payload.status,
					notes: payload.notes,
					recordedBy: user.id,
				})
				.returning();

			await syncAttendanceAggregate(studentId);

			return { success: true, data: result[0] };
		} catch (error: any) {
			console.error("POST piket error:", error);
			return { success: false, error: error.message || String(error) };
		}
	})
	.patch("/mahasiswa/:studentId/piket/:recordId", async ({ params, body }) => {
		const recordId = parseInt(params.recordId, 10);
		const studentId = parseInt(params.studentId, 10);
		const payload = body as any;
		await db
			.update(attendanceRecords)
			.set({ status: payload.status, notes: payload.notes })
			.where(eq(attendanceRecords.id, recordId));
		await syncAttendanceAggregate(studentId);
		return { success: true };
	})

	// =========================================================================
	// PIKET MANAGEMENT (DAILY BOARD, SAVE BATCH, REKAP & STUDENT SUMMARY)
	// =========================================================================
	.get("/piket/daily-board", async ({ query }) => {
		const targetDate =
			(query.date as string) || new Date().toISOString().split("T")[0];
		const cohortFilter = query.cohort as string | undefined;
		const search = (query.search as string | undefined)?.toLowerCase();
		const showAllDays = query.allDays === "true";

		const daysOfWeekIndo = [
			"Minggu",
			"Senin",
			"Selasa",
			"Rabu",
			"Kamis",
			"Jumat",
			"Sabtu",
		];
		const parsedDate = new Date(`${targetDate}T00:00:00Z`);
		const dayName = daysOfWeekIndo[parsedDate.getUTCDay()];

		// 1. Fetch all duty schedules
		const dutyConditions = [];
		if (cohortFilter && cohortFilter !== "all") {
			dutyConditions.push(eq(dutySchedules.cohort, parseInt(cohortFilter, 10)));
		}

		if (!showAllDays) {
			dutyConditions.push(
				or(
					eq(dutySchedules.dayOfWeek, dayName),
					eq(dutySchedules.sessionDate, targetDate),
				),
			);
		}

		const schedules = await db.query.dutySchedules.findMany({
			where: dutyConditions.length > 0 ? and(...dutyConditions) : undefined,
			orderBy: [asc(dutySchedules.dayOfWeek), asc(dutySchedules.startTime)],
		});

		// 2. Fetch existing piket sessions for this date
		const sessions = await db.query.attendanceSessions.findMany({
			where: and(
				eq(attendanceSessions.sessionType, "piket"),
				eq(attendanceSessions.sessionDate, targetDate),
			),
			with: {
				records: {
					with: {
						student: {
							columns: { id: true, name: true, nim: true, phone: true },
						},
						recorder: { columns: { fullName: true } },
					},
				},
				creator: { columns: { fullName: true } },
			},
		});

		const sessionMap = new Map<number, (typeof sessions)[0]>();
		for (const s of sessions) {
			if (s.dutyScheduleId) {
				sessionMap.set(s.dutyScheduleId, s);
			}
		}

		// 3. Map duty schedules to enriched group items
		const groups = schedules.map((schedule) => {
			const session = sessionMap.get(schedule.id) || null;
			const existingRecords = session?.records || [];
			const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));

			const rawMembers = Array.isArray(schedule.members)
				? (schedule.members as any[])
				: [];

			const members = rawMembers.map((m: any) => {
				const sId = m.id || m.studentId;
				const rec = recordMap.get(sId);
				return {
					studentId: sId,
					name: m.name || m.studentName || "Mahasiswa",
					nim: m.nim || m.studentNIM || "-",
					status: rec ? rec.status : null,
					notes: rec ? rec.notes || "" : "",
					recordId: rec ? rec.id : null,
					recordedBy: rec?.recorder?.fullName || null,
					recordedAt: rec?.recordedAt || null,
				};
			});

			const hadirCount = members.filter((m) => m.status === "hadir").length;
			const izinCount = members.filter((m) => m.status === "izin").length;
			const sakitCount = members.filter((m) => m.status === "sakit").length;
			const alphaCount = members.filter((m) => m.status === "alpha").length;
			const unrecordedCount = members.filter((m) => !m.status).length;
			const totalMembers = members.length;
			const isCompleted = totalMembers > 0 && unrecordedCount === 0;

			return {
				schedule,
				session,
				sessionId: session?.id || null,
				isRecorded: !!session && existingRecords.length > 0,
				isCompleted,
				lastRecordedBy: session?.creator?.fullName || null,
				sessionNotes: session?.notes || "",
				members,
				stats: {
					total: totalMembers,
					hadir: hadirCount,
					izin: izinCount,
					sakit: sakitCount,
					alpha: alphaCount,
					unrecorded: unrecordedCount,
					attendanceRate:
						totalMembers > 0
							? Math.round((hadirCount / totalMembers) * 100)
							: 0,
				},
			};
		});

		// 4. Filter by search if provided
		const filteredGroups = search
			? groups.filter((g) => {
					const matchGroup =
						g.schedule.groupName.toLowerCase().includes(search) ||
						g.schedule.room.toLowerCase().includes(search);
					const matchMember = g.members.some(
						(m) =>
							m.name.toLowerCase().includes(search) ||
							m.nim.toLowerCase().includes(search),
					);
					return matchGroup || matchMember;
				})
			: groups;

		// 5. Aggregate overall summary stats
		let totalScheduledStudents = 0;
		let totalHadir = 0;
		let totalIzin = 0;
		let totalSakit = 0;
		let totalAlpha = 0;
		let totalUnrecorded = 0;
		let recordedGroupsCount = 0;

		for (const g of filteredGroups) {
			totalScheduledStudents += g.stats.total;
			totalHadir += g.stats.hadir;
			totalIzin += g.stats.izin;
			totalSakit += g.stats.sakit;
			totalAlpha += g.stats.alpha;
			totalUnrecorded += g.stats.unrecorded;
			if (g.isRecorded) recordedGroupsCount++;
		}

		const overallRate =
			totalScheduledStudents > 0
				? Math.round((totalHadir / totalScheduledStudents) * 100)
				: 0;

		return {
			success: true,
			data: {
				date: targetDate,
				dayName,
				groups: filteredGroups,
				summary: {
					totalGroups: filteredGroups.length,
					recordedGroups: recordedGroupsCount,
					totalStudents: totalScheduledStudents,
					hadir: totalHadir,
					izin: totalIzin,
					sakit: totalSakit,
					alpha: totalAlpha,
					unrecorded: totalUnrecorded,
					attendanceRate: overallRate,
				},
			},
		};
	})
	.post("/piket/daily-board/save", async ({ body, user, set }) => {
		const payload = body as {
			dutyScheduleId: number;
			sessionDate: string;
			notes?: string;
			records: Array<{
				studentId: number;
				status: "hadir" | "izin" | "sakit" | "alpha";
				notes?: string;
			}>;
		};

		if (!payload.dutyScheduleId || !payload.sessionDate) {
			set.status = 400;
			return { success: false, message: "ID Jadwal dan Tanggal wajib diisi" };
		}

		// 1. Fetch duty schedule
		const dutySchedule = await db.query.dutySchedules.findFirst({
			where: eq(dutySchedules.id, payload.dutyScheduleId),
		});

		if (!dutySchedule) {
			set.status = 404;
			return { success: false, message: "Jadwal piket tidak ditemukan" };
		}

		// 2. Find or create session
		let session = await db.query.attendanceSessions.findFirst({
			where: and(
				eq(attendanceSessions.sessionType, "piket"),
				eq(attendanceSessions.dutyScheduleId, payload.dutyScheduleId),
				eq(attendanceSessions.sessionDate, payload.sessionDate),
			),
		});

		if (!session) {
			const [newSession] = await db
				.insert(attendanceSessions)
				.values({
					sessionType: "piket",
					dutyScheduleId: dutySchedule.id,
					cohort: dutySchedule.cohort,
					subject: `Piket ${dutySchedule.groupName}`,
					sessionDate: payload.sessionDate,
					startTime: dutySchedule.startTime || "07:00",
					endTime: dutySchedule.endTime || "08:00",
					room: dutySchedule.room,
					notes: payload.notes || dutySchedule.notes || null,
					createdBy: user.id,
				})
				.returning();
			session = newSession;
		} else {
			const [updatedSession] = await db
				.update(attendanceSessions)
				.set({
					notes: payload.notes !== undefined ? payload.notes : session.notes,
					updatedAt: new Date(),
				})
				.where(eq(attendanceSessions.id, session.id))
				.returning();
			session = updatedSession;
		}

		// 3. Upsert records
		const existingRecords = await db.query.attendanceRecords.findMany({
			where: eq(attendanceRecords.sessionId, session.id),
		});
		const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));

		const studentsToSync = new Set<number>();

		for (const rec of payload.records || []) {
			studentsToSync.add(rec.studentId);
			const existing = recordMap.get(rec.studentId);

			if (existing) {
				await db
					.update(attendanceRecords)
					.set({
						status: rec.status,
						notes: rec.notes !== undefined ? rec.notes : existing.notes,
						recordedBy: user.id,
						recordedAt: new Date(),
					})
					.where(eq(attendanceRecords.id, existing.id));
			} else {
				await db.insert(attendanceRecords).values({
					sessionId: session.id,
					studentId: rec.studentId,
					status: rec.status,
					notes: rec.notes || null,
					recordedBy: user.id,
					recordedAt: new Date(),
				});
			}
		}

		// 4. Sync aggregate to academic_data
		for (const sId of studentsToSync) {
			await syncAttendanceAggregate(sId);
		}

		return {
			success: true,
			message: "Presensi piket berhasil disimpan",
			data: { sessionId: session.id },
		};
	})
	.get("/piket/rekap-history", async ({ query }) => {
		const { cohort, dateFrom, dateTo, search } = query;

		const conditions = [eq(attendanceSessions.sessionType, "piket")];
		if (cohort && cohort !== "all") {
			conditions.push(
				eq(attendanceSessions.cohort, parseInt(cohort as string, 10)),
			);
		}
		if (dateFrom) {
			conditions.push(sql`${attendanceSessions.sessionDate} >= ${dateFrom}`);
		}
		if (dateTo) {
			conditions.push(sql`${attendanceSessions.sessionDate} <= ${dateTo}`);
		}

		const sessions = await db.query.attendanceSessions.findMany({
			where: and(...conditions),
			with: {
				dutySchedule: true,
				creator: { columns: { fullName: true } },
				records: {
					with: {
						student: {
							columns: { id: true, name: true, nim: true, cohort: true },
						},
						recorder: { columns: { fullName: true } },
					},
				},
			},
			orderBy: [
				desc(attendanceSessions.sessionDate),
				desc(attendanceSessions.id),
			],
		});

		const enriched = sessions.map((session) => {
			const records = session.records || [];
			const hadir = records.filter((r) => r.status === "hadir").length;
			const izin = records.filter((r) => r.status === "izin").length;
			const sakit = records.filter((r) => r.status === "sakit").length;
			const alpha = records.filter((r) => r.status === "alpha").length;
			const total = records.length;
			const attendanceRate = total > 0 ? Math.round((hadir / total) * 100) : 0;

			return {
				id: session.id,
				sessionDate: session.sessionDate,
				groupName: session.dutySchedule?.groupName || session.subject,
				room: session.room,
				cohort: session.cohort,
				startTime: session.startTime,
				endTime: session.endTime,
				notes: session.notes,
				recordedBy: session.creator?.fullName || "Petugas",
				createdAt: session.createdAt,
				stats: {
					total,
					hadir,
					izin,
					sakit,
					alpha,
					attendanceRate,
				},
				records,
			};
		});

		const filtered = search
			? enriched.filter((s) => {
					const q = (search as string).toLowerCase();
					return (
						s.groupName.toLowerCase().includes(q) ||
						s.room.toLowerCase().includes(q) ||
						s.records.some(
							(r) =>
								(r.student?.name && r.student.name.toLowerCase().includes(q)) ||
								(r.student?.nim && r.student.nim.toLowerCase().includes(q)),
						)
					);
				})
			: enriched;

		return { success: true, data: filtered };
	})
	.get("/piket/student-summary", async ({ query }) => {
		const { cohort, search, status } = query;

		const studentConditions = [eq(students.isArchived, false)];
		if (cohort && cohort !== "all") {
			studentConditions.push(
				eq(students.cohort, parseInt(cohort as string, 10)),
			);
		}

		const [allStudents, allAcademicData] = await Promise.all([
			db.query.students.findMany({
				where: and(...studentConditions),
				orderBy: [asc(students.name)],
			}),
			db.query.academicData.findMany(),
		]);

		const acadMap = new Map(allAcademicData.map((a) => [a.studentId, a]));

		const mapped = allStudents.map((s) => {
			const acad = acadMap.get(s.id);
			const total = acad?.attendancePiketTotal || 0;
			const present = acad?.attendancePiketPresent || 0;
			const rate = total > 0 ? Math.round((present / total) * 100) : 0;

			let complianceStatus: "AMAN" | "PERLU_PERHATIAN" | "TIDAK_AMAN" = "AMAN";
			if (total > 0) {
				if (rate >= 85) complianceStatus = "AMAN";
				else if (rate >= 70) complianceStatus = "PERLU_PERHATIAN";
				else complianceStatus = "TIDAK_AMAN";
			}

			return {
				id: s.id,
				nim: s.nim,
				name: s.name,
				cohort: s.cohort,
				program: s.program,
				subProgram: s.subProgram,
				phone: s.phone,
				totalJadwal: total,
				totalHadir: present,
				attendanceRate: rate,
				complianceStatus,
			};
		});

		const filtered = mapped.filter((s) => {
			if (search) {
				const q = (search as string).toLowerCase();
				const matchSearch =
					s.name.toLowerCase().includes(q) ||
					(s.nim && s.nim.toLowerCase().includes(q)) ||
					(s.program && s.program.toLowerCase().includes(q));
				if (!matchSearch) return false;
			}

			if (status && status !== "all") {
				if (status === "aman" && s.complianceStatus !== "AMAN") return false;
				if (status === "perhatian" && s.complianceStatus !== "PERLU_PERHATIAN")
					return false;
				if (status === "tidak_aman" && s.complianceStatus !== "TIDAK_AMAN")
					return false;
			}

			return true;
		});

		return { success: true, data: filtered };
	})
	// ODS Routes
	.get("/mahasiswa/:studentId/ods", async ({ params, set }) => {
		const studentId = parseInt(params.studentId, 10);
		if (isNaN(studentId)) {
			set.status = 400;
			return { success: false, message: "ID mahasiswa tidak valid" };
		}
		const records = await db.query.odsAttendanceRecords.findMany({
			where: eq(odsAttendanceRecords.studentId, studentId),
			with: { recorder: { columns: { fullName: true } } },
			orderBy: [desc(odsAttendanceRecords.date)],
		});
		return { success: true, data: records };
	})
	.post("/mahasiswa/:studentId/ods", async (context) => {
		const { user, set } = context;
		if (!hasRole(user, "crm")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Hanya Divisi CRM yang memiliki hak akses menginput data One Day Service",
			};
		}
		return savePracticeRecord(context, "ods", "ODS");
	})
	.patch("/mahasiswa/:studentId/ods/:recordId", async (context) => {
		const { user, set } = context;
		if (!hasRole(user, "crm")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Hanya Divisi CRM yang memiliki hak akses mengubah data One Day Service",
			};
		}
		return savePracticeRecord(context, "ods", "ODS");
	})
	// Pramagang Routes
	.get("/mahasiswa/:studentId/pramagang", async ({ params, set }) => {
		const studentId = parseInt(params.studentId, 10);
		if (isNaN(studentId)) {
			set.status = 400;
			return { success: false, message: "ID mahasiswa tidak valid" };
		}
		const records = await db.query.pramagangAttendanceRecords.findMany({
			where: eq(pramagangAttendanceRecords.studentId, studentId),
			with: { recorder: { columns: { fullName: true } } },
			orderBy: [desc(pramagangAttendanceRecords.date)],
		});
		return { success: true, data: records };
	})
	.post("/mahasiswa/:studentId/pramagang", async (context) => {
		const { user, set } = context;
		if (!hasRole(user, "crm")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Hanya Divisi CRM yang memiliki hak akses menginput data Pra Magang",
			};
		}
		return savePracticeRecord(context, "pramagang", "Pra-Magang");
	})
	.patch("/mahasiswa/:studentId/pramagang/:recordId", async (context) => {
		const { user, set } = context;
		if (!hasRole(user, "crm")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Hanya Divisi CRM yang memiliki hak akses mengubah data Pra Magang",
			};
		}
		return savePracticeRecord(context, "pramagang", "Pra-Magang");
	})

	// =========================================================================
	// =========================================================================
	// BARIS PAGI HYBRID (KEPATUHAN JAM KEDATANGAN 06.22 - AKD-05)
	// =========================================================================

	// 1. RECURRING SCHEDULE CONFIG
	.get("/baris-pagi/schedule-config", async ({ query }) => {
		const { cohort } = query;
		const conditions = [];
		if (cohort && cohort !== "all") {
			conditions.push(
				eq(
					morningAssemblyScheduleConfig.cohort,
					parseInt(cohort as string, 10),
				),
			);
		}
		const configs = await db.query.morningAssemblyScheduleConfig.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			orderBy: [asc(morningAssemblyScheduleConfig.cohort)],
		});
		return { success: true, data: configs };
	})

	.post("/baris-pagi/schedule-config", async ({ body, user, set }) => {
		const payload = body as {
			cohort: number | string;
			dayOfWeek?: number;
			targetTime?: string;
			checkInWindowStart?: string;
			checkInWindowEnd?: string;
			location?: string;
			rombel?: string;
			isActive?: boolean;
		};

		if (!payload.cohort) {
			set.status = 400;
			return { success: false, message: "Angkatan (cohort) wajib diisi" };
		}

		const cohortNum = parseInt(payload.cohort.toString(), 10);
		const existing = await db.query.morningAssemblyScheduleConfig.findFirst({
			where: eq(morningAssemblyScheduleConfig.cohort, cohortNum),
		});

		if (existing) {
			const [updated] = await db
				.update(morningAssemblyScheduleConfig)
				.set({
					dayOfWeek:
						payload.dayOfWeek !== undefined
							? payload.dayOfWeek
							: existing.dayOfWeek,
					targetTime: payload.targetTime || existing.targetTime,
					checkInWindowStart:
						payload.checkInWindowStart || existing.checkInWindowStart,
					checkInWindowEnd:
						payload.checkInWindowEnd || existing.checkInWindowEnd,
					location: payload.location || existing.location,
					rombel: payload.rombel || existing.rombel,
					isActive:
						payload.isActive !== undefined
							? payload.isActive
							: existing.isActive,
					updatedAt: new Date(),
				})
				.where(eq(morningAssemblyScheduleConfig.id, existing.id))
				.returning();

			return {
				success: true,
				message: "Konfigurasi jadwal recurring baris pagi berhasil diperbarui",
				data: updated,
			};
		} else {
			const [created] = await db
				.insert(morningAssemblyScheduleConfig)
				.values({
					cohort: cohortNum,
					dayOfWeek: payload.dayOfWeek ?? 1,
					targetTime: payload.targetTime || "06:22",
					checkInWindowStart: payload.checkInWindowStart || "05:30",
					checkInWindowEnd: payload.checkInWindowEnd || "07:00",
					location: payload.location || "Lapangan Utama Kampus",
					rombel: payload.rombel || "Semua",
					isActive: payload.isActive ?? true,
					createdBy: await resolveValidUserId(user?.id),
				})
				.returning();

			return {
				success: true,
				message: "Konfigurasi jadwal recurring baris pagi berhasil disimpan",
				data: created,
			};
		}
	})

	// 2. AUTO GENERATE SESSIONS
	.post("/baris-pagi/generate-sessions", async ({ body, user }) => {
		const payload = body as {
			cohort?: number | string;
			startDate?: string;
			weeksAhead?: number;
		};

		const cohortNum = payload.cohort
			? parseInt(payload.cohort.toString(), 10)
			: null;
		const weeks = Math.min(Math.max(payload.weeksAhead || 4, 1), 16);

		const configConds = [eq(morningAssemblyScheduleConfig.isActive, true)];
		if (cohortNum) {
			configConds.push(eq(morningAssemblyScheduleConfig.cohort, cohortNum));
		}
		let configs = await db.query.morningAssemblyScheduleConfig.findMany({
			where: and(...configConds),
		});

		if (configs.length === 0) {
			configs = [
				{
					id: 0,
					cohort: cohortNum || 16,
					dayOfWeek: 1, // Monday
					targetTime: "06:22",
					checkInWindowStart: "05:30",
					checkInWindowEnd: "07:00",
					location: "Lapangan Utama Kampus",
					rombel: "Semua",
					isActive: true,
					createdBy: null,
					createdAt: new Date(),
					updatedAt: new Date(),
				},
			];
		}

		const createdSessions = [];

		for (const cfg of configs) {
			const targetDates: string[] = [];
			const baseDate = payload.startDate
				? new Date(payload.startDate)
				: new Date();

			for (let i = 0; i < weeks * 7; i++) {
				const checkDate = new Date(baseDate);
				checkDate.setDate(baseDate.getDate() + i);
				if (checkDate.getDay() === cfg.dayOfWeek) {
					const y = checkDate.getFullYear();
					const m = String(checkDate.getMonth() + 1).padStart(2, "0");
					const d = String(checkDate.getDate()).padStart(2, "0");
					targetDates.push(`${y}-${m}-${d}`);
				}
				if (targetDates.length >= weeks) break;
			}

			for (const dateStr of targetDates) {
				const existing = await db.query.morningAssemblySessions.findFirst({
					where: and(
						eq(morningAssemblySessions.cohort, cfg.cohort),
						eq(morningAssemblySessions.sessionDate, dateStr),
					),
				});

				if (!existing) {
					const [newSession] = await db
						.insert(morningAssemblySessions)
						.values({
							cohort: cfg.cohort,
							rombel: cfg.rombel,
							sessionDate: dateStr,
							targetTime: cfg.targetTime,
							checkInWindowStart: cfg.checkInWindowStart,
							checkInWindowEnd: cfg.checkInWindowEnd,
							location: cfg.location,
							notes: "Sesi apel pagi mingguan terjadwal otomatis",
							isAutoGenerated: true,
							sessionStatus: "scheduled",
							createdBy: await resolveValidUserId(user?.id),
						})
						.returning();
					createdSessions.push(newSession);
				}
			}
		}

		return {
			success: true,
			message: `Berhasil men-generate ${createdSessions.length} sesi apel baris pagi`,
			data: createdSessions,
		};
	})

	// 3. TODAY SESSION & WINDOW CHECK (FOR MAHASISWA & ADMIN)
	.get("/baris-pagi/today", async ({ user }) => {
		const { dateStr, timeStr } = getWIBDateTime();

		let student = null;
		if (user) {
			student = await db.query.students.findFirst({
				where: or(
					eq(students.studentUserId, user.id),
					eq(students.email, user.email || ""),
					eq(students.nim, user.username || ""),
				),
			});
		}

		const sessionConds = [
			eq(morningAssemblySessions.sessionDate, dateStr),
			sql`${morningAssemblySessions.sessionStatus} != 'cancelled'`,
		];
		if (student) {
			sessionConds.push(
				or(
					eq(morningAssemblySessions.cohort, student.cohort),
					eq(morningAssemblySessions.cohort, 0),
				)!,
			);
		}

		const session = await db.query.morningAssemblySessions.findFirst({
			where: and(...sessionConds),
			orderBy: [desc(morningAssemblySessions.id)],
			with: {
				creator: { columns: { fullName: true } },
			},
		});

		let myRecord = null;
		if (session && student) {
			myRecord = await db.query.morningAssemblyRecords.findFirst({
				where: and(
					eq(morningAssemblyRecords.sessionId, session.id),
					eq(morningAssemblyRecords.studentId, student.id),
				),
			});
		}

		const windowStart = session?.checkInWindowStart || "05:30";
		const windowEnd = session?.checkInWindowEnd || "07:00";
		const isWindowOpen = session
			? isWithinWindow(timeStr, windowStart, windowEnd)
			: false;

		let windowStatus: "UPCOMING" | "OPEN" | "CLOSED" = "CLOSED";
		if (session) {
			if (timeStr < windowStart) {
				windowStatus = "UPCOMING";
			} else if (timeStr <= windowEnd) {
				windowStatus = "OPEN";
			} else {
				windowStatus = "CLOSED";
			}
		}

		const studentCheckin = myRecord
			? {
					id: myRecord.id,
					status: myRecord.status,
					arrivalTime: myRecord.arrivalTime,
					minutesLate: myRecord.minutesLate || 0,
					checkinMethod: myRecord.checkinMethod || "officer",
					selfCheckinAt: myRecord.selfCheckinAt || null,
					selfieUrl: myRecord.selfieUrl || null,
					locationName: myRecord.locationName || null,
					distanceFromCheckpoint: myRecord.distanceFromCheckpoint ?? null,
					isWithinRadius: myRecord.isWithinRadius ?? true,
					verificationStatus: myRecord.verificationStatus || "auto_approved",
					rejectionReason: myRecord.rejectionReason || null,
				}
			: null;

		return {
			success: true,
			data: {
				hasSession: !!session,
				serverDate: dateStr,
				serverTime: timeStr,
				currentTimeWIB: `${dateStr} ${timeStr}`,
				windowStatus,
				studentCheckin,
				session: session
					? {
							id: session.id,
							cohort: session.cohort,
							rombel: session.rombel,
							sessionDate: session.sessionDate,
							targetTime: session.targetTime || "06:22",
							checkInWindowStart: session.checkInWindowStart || "05:30",
							checkInWindowEnd: session.checkInWindowEnd || "07:00",
							location: session.location,
							notes: session.notes,
							sessionStatus: session.sessionStatus,
							isAutoGenerated: session.isAutoGenerated,
							rescheduledFrom: session.rescheduledFrom,
							isWindowOpen,
							hasRecorded: !!myRecord,
							myRecord: myRecord || null,
						}
					: null,
				student: student
					? {
							id: student.id,
							name: student.name,
							nim: student.nim,
							cohort: student.cohort,
							rombel: student.rombel,
						}
					: null,
			},
		};
	})

	// 4. MAHASISWA SELF CHECK-IN
	.post("/baris-pagi/self-checkin", async ({ body, user, set }) => {
		if (!user) {
			set.status = 401;
			return {
				success: false,
				message: "Unauthorized. Silakan login terlebih dahulu.",
			};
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
			return {
				success: false,
				message: "Profil mahasiswa Anda tidak ditemukan dalam database.",
			};
		}

		const { dateStr, timeStr } = getWIBDateTime();

		const session = await db.query.morningAssemblySessions.findFirst({
			where: and(
				eq(morningAssemblySessions.sessionDate, dateStr),
				eq(morningAssemblySessions.cohort, student.cohort),
				sql`${morningAssemblySessions.sessionStatus} != 'cancelled'`,
			),
		});

		if (!session) {
			set.status = 404;
			return {
				success: false,
				message: `Tidak ada sesi apel baris pagi aktif untuk Angkatan ${student.cohort} pada hari ini (${dateStr}).`,
			};
		}

		const windowStart = session.checkInWindowStart || "05:30";
		const windowEnd = session.checkInWindowEnd || "07:00";
		const withinWindow = isWithinWindow(timeStr, windowStart, windowEnd);

		if (!withinWindow) {
			set.status = 400;
			return {
				success: false,
				message: `Batas waktu presensi mandiri adalah pukul ${windowStart} - ${windowEnd} WIB. Waktu server saat ini ${timeStr} WIB.`,
			};
		}

		const existingRecord = await db.query.morningAssemblyRecords.findFirst({
			where: and(
				eq(morningAssemblyRecords.sessionId, session.id),
				eq(morningAssemblyRecords.studentId, student.id),
			),
		});

		if (existingRecord) {
			set.status = 400;
			return {
				success: false,
				message: `Anda sudah melakukan presensi untuk sesi ini pada pukul ${existingRecord.arrivalTime || "-"} WIB (${existingRecord.status}).`,
				data: existingRecord,
			};
		}

		const targetTime = session.targetTime || "06:22";
		const evalResult = evaluateMorningAssemblyArrival(timeStr, targetTime);
		const payload = (body || {}) as { notes?: string };

		const [newRecord] = await db
			.insert(morningAssemblyRecords)
			.values({
				sessionId: session.id,
				studentId: student.id,
				status: evalResult.status,
				arrivalTime: timeStr,
				minutesLate: evalResult.minutesLate,
				selfCheckinAt: new Date(),
				checkinMethod: "self",
				notes: payload.notes || "Absen mandiri via portal mahasiswa",
				recordedBy: user.id,
			})
			.returning();

		await syncAttendanceAggregate(student.id);

		const successMsg =
			evalResult.status === "hadir"
				? `Presensi Berhasil! Anda hadir tepat waktu pukul ${timeStr} WIB.`
				: `Presensi Berhasil! Anda tercatat terlambat ${evalResult.minutesLate} menit (pukul ${timeStr} WIB, batas ${targetTime} WIB).`;

		return {
			success: true,
			message: successMsg,
			data: newRecord,
		};
	})

	// 5. MAHASISWA PERSONAL RECORDS
	.get("/baris-pagi/my-records", async ({ user, set }) => {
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
			return { success: false, message: "Profil mahasiswa tidak ditemukan" };
		}

		const records = await db.query.morningAssemblyRecords.findMany({
			where: eq(morningAssemblyRecords.studentId, student.id),
			with: {
				session: true,
			},
			orderBy: (r, { desc }) => [desc(r.id)],
		});

		const total = records.length;
		const tepatWaktu = records.filter((r) => r.status === "hadir").length;
		const terlambat = records.filter((r) => r.status === "terlambat").length;
		const izin = records.filter((r) => r.status === "izin").length;
		const sakit = records.filter((r) => r.status === "sakit").length;
		const alpha = records.filter((r) => r.status === "alpha").length;
		const complianceRate =
			total > 0 ? Math.round((tepatWaktu / total) * 100) : 100;

		const stats = {
			totalSessions: total,
			total,
			hadir: tepatWaktu,
			tepatWaktu,
			terlambat,
			izin,
			sakit,
			alpha,
			complianceRate,
		};

		const formattedRecords = records.map((r) => ({
			id: r.id,
			sessionId: r.sessionId,
			sessionDate: r.session?.sessionDate || "-",
			targetTime: r.session?.targetTime || "06:22",
			location: r.session?.location || "-",
			arrivalTime: r.arrivalTime,
			status: r.status,
			checkinMethod: r.checkinMethod || "officer",
			minutesLate: r.minutesLate || 0,
			notes: r.notes,
			session: r.session,
			hasSelfie: Boolean(r.selfieUrl),
			selfieUrl: r.selfieUrl,
			latitude: r.latitude,
			longitude: r.longitude,
			gpsAccuracy: r.gpsAccuracy,
			locationName: r.locationName,
			distanceFromCheckpoint: r.distanceFromCheckpoint,
			isWithinRadius: r.isWithinRadius,
			verificationStatus: r.verificationStatus,
		}));

		return {
			success: true,
			data: {
				student: {
					id: student.id,
					name: student.name,
					nim: student.nim,
					cohort: student.cohort,
					rombel: student.rombel,
				},
				records: formattedRecords,
				summary: stats,
				stats,
			},
		};
	})

	// 6. SESSIONS LIST (ENRICHED WITH STATUS & TIMING)
	.get("/baris-pagi/sessions", async ({ query }) => {
		const { cohort, rombel, dateFrom, dateTo } = query;
		const conditions = [];

		if (cohort && cohort !== "all") {
			const cNum = parseInt(cohort as string, 10);
			conditions.push(
				or(
					eq(morningAssemblySessions.cohort, cNum),
					eq(morningAssemblySessions.cohort, 0),
				)!,
			);
		}
		if (rombel && rombel !== "all" && rombel !== "Semua") {
			conditions.push(eq(morningAssemblySessions.rombel, rombel as string));
		}
		if (dateFrom) {
			conditions.push(
				sql`${morningAssemblySessions.sessionDate} >= ${dateFrom}`,
			);
		}
		if (dateTo) {
			conditions.push(sql`${morningAssemblySessions.sessionDate} <= ${dateTo}`);
		}

		const sessions = await db.query.morningAssemblySessions.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			orderBy: [desc(morningAssemblySessions.sessionDate)],
			with: {
				records: {
					columns: {
						id: true,
						status: true,
						arrivalTime: true,
						minutesLate: true,
						checkinMethod: true,
					},
				},
				creator: { columns: { fullName: true } },
			},
		});

		const enriched = sessions.map((s) => {
			const total = s.records.length;
			const hadir = s.records.filter((r) => r.status === "hadir").length;
			const terlambat = s.records.filter(
				(r) => r.status === "terlambat",
			).length;
			const izin = s.records.filter((r) => r.status === "izin").length;
			const sakit = s.records.filter((r) => r.status === "sakit").length;
			const alpha = s.records.filter((r) => r.status === "alpha").length;
			const selfCheckins = s.records.filter(
				(r) => r.checkinMethod === "self",
			).length;
			const complianceRate =
				total > 0 ? Math.round((hadir / total) * 100) : 100;

			return {
				id: s.id,
				cohort: s.cohort,
				rombel: s.rombel,
				sessionDate: s.sessionDate,
				targetTime: s.targetTime || "06:22",
				checkInWindowStart: s.checkInWindowStart || "05:30",
				checkInWindowEnd: s.checkInWindowEnd || "07:00",
				location: s.location,
				notes: s.notes,
				sessionStatus: s.sessionStatus || "scheduled",
				isAutoGenerated: s.isAutoGenerated || false,
				rescheduledFrom: s.rescheduledFrom || null,
				createdBy: s.creator?.fullName || "Petugas",
				createdAt: s.createdAt,
				stats: {
					total,
					hadir,
					terlambat,
					izin,
					sakit,
					alpha,
					selfCheckins,
					complianceRate,
				},
			};
		});

		return { success: true, data: enriched };
	})

	// 7. SESSION DETAIL (MEMBERS & STATS)
	.get("/baris-pagi/sessions/:id", async ({ params, set }) => {
		const id = parseInt(params.id, 10);
		if (isNaN(id)) {
			set.status = 400;
			return { success: false, message: "ID sesi tidak valid" };
		}
		const session = await db.query.morningAssemblySessions.findFirst({
			where: eq(morningAssemblySessions.id, id),
			with: {
				creator: { columns: { fullName: true } },
			},
		});

		if (!session) {
			set.status = 404;
			return { success: false, message: "Sesi baris pagi tidak ditemukan" };
		}

		const studentConds = [eq(students.isArchived, false)];
		if (session.cohort && session.cohort !== 0) {
			studentConds.push(eq(students.cohort, session.cohort));
		}
		if (session.rombel && session.rombel !== "Semua") {
			studentConds.push(eq(students.rombel, session.rombel));
		}

		const cohortStudents = await db.query.students.findMany({
			where: and(...studentConds),
			orderBy: [asc(students.name)],
			columns: { id: true, name: true, nim: true, rombel: true, cohort: true },
		});

		const existingRecords = await db.query.morningAssemblyRecords.findMany({
			where: eq(morningAssemblyRecords.sessionId, id),
			with: {
				recorder: { columns: { fullName: true } },
			},
		});

		const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));

		const members = cohortStudents.map((st) => {
			const rec = recordMap.get(st.id);
			return {
				studentId: st.id,
				name: st.name,
				nim: st.nim || "-",
				rombel: st.rombel || "Kelas A",
				status: rec ? rec.status : null,
				arrivalTime: rec ? rec.arrivalTime || "" : "",
				minutesLate: rec ? rec.minutesLate || 0 : 0,
				checkinMethod: rec ? rec.checkinMethod || "admin" : null,
				selfCheckinAt: rec?.selfCheckinAt || null,
				notes: rec ? rec.notes || "" : "",
				recordId: rec ? rec.id : null,
				recordedBy: rec?.recorder?.fullName || null,
				recordedAt: rec?.recordedAt || null,
				selfieUrl: rec?.selfieUrl || null,
				latitude: rec?.latitude || null,
				longitude: rec?.longitude || null,
				gpsAccuracy: rec?.gpsAccuracy || null,
				locationName: rec?.locationName || null,
				distanceFromCheckpoint: rec?.distanceFromCheckpoint || null,
				isWithinRadius: rec?.isWithinRadius ?? true,
				verificationStatus: rec?.verificationStatus || null,
			};
		});

		const total = members.length;
		const hadir = members.filter((m) => m.status === "hadir").length;
		const terlambat = members.filter((m) => m.status === "terlambat").length;
		const izin = members.filter((m) => m.status === "izin").length;
		const sakit = members.filter((m) => m.status === "sakit").length;
		const alpha = members.filter((m) => m.status === "alpha").length;
		const selfCount = members.filter((m) => m.checkinMethod === "self").length;
		const unrecorded = members.filter((m) => !m.status).length;

		return {
			success: true,
			data: {
				session,
				members,
				stats: {
					total,
					hadir,
					terlambat,
					izin,
					sakit,
					alpha,
					selfCount,
					unrecorded,
					complianceRate: total > 0 ? Math.round((hadir / total) * 100) : 100,
				},
			},
		};
	})

	// 8. CREATE MANUAL SESSION
	.post("/baris-pagi/sessions", async ({ body, user, set }) => {
		const payload = body as {
			cohort: number | string;
			rombel?: string;
			sessionDate: string;
			targetTime?: string;
			checkInWindowStart?: string;
			checkInWindowEnd?: string;
			location?: string;
			notes?: string;
		};

		if (!payload.cohort || !payload.sessionDate) {
			set.status = 400;
			return {
				success: false,
				message: "Angkatan dan Tanggal Sesi wajib diisi",
			};
		}

		const isAllCohorts =
			payload.cohort === "all" ||
			payload.cohort === "semua" ||
			payload.cohort === "Semua" ||
			payload.cohort === 0 ||
			payload.cohort === "0";

		const cohortNum = isAllCohorts
			? 0
			: parseInt(payload.cohort.toString(), 10);
		const targetTime = payload.targetTime?.trim() || "06:22";
		const location = payload.location?.trim() || "Lapangan Utama Kampus";
		const targetRombel = payload.rombel?.trim() || "Semua";

		// DUPLICATE & CONFLICT CHECK:
		// Cek sesi aktif di tanggal yang sama
		const existingActiveSessions =
			await db.query.morningAssemblySessions.findMany({
				where: and(
					eq(morningAssemblySessions.sessionDate, payload.sessionDate),
					sql`${morningAssemblySessions.sessionStatus} != 'cancelled'`,
				),
			});

		// 1. Jika membuat sesi untuk "Semua Angkatan" (cohortNum === 0):
		if (cohortNum === 0 && existingActiveSessions.length > 0) {
			const conflict = existingActiveSessions[0];
			const conflictLabel =
				conflict.cohort === 0
					? "Semua Angkatan"
					: `Angkatan ${conflict.cohort}`;
			set.status = 400;
			return {
				success: false,
				message: `Jadwal baris pagi untuk ${conflictLabel} pada tanggal ${payload.sessionDate} sudah terdaftar! Harap batalkan atau ubah jadwal sebelumnya terlebih dahulu jika ingin membuat jadwal untuk Semua Angkatan.`,
			};
		}

		// 2. Jika membuat sesi untuk angkatan tertentu (cohortNum > 0):
		if (cohortNum > 0) {
			const conflictAll = existingActiveSessions.find((s) => s.cohort === 0);
			if (conflictAll) {
				set.status = 400;
				return {
					success: false,
					message: `Sudah ada jadwal baris pagi untuk 'Semua Angkatan' pada tanggal ${payload.sessionDate}. Tidak dapat membuat jadwal terpisah lagi.`,
				};
			}

			const conflictCohort = existingActiveSessions.find((s) => {
				if (s.cohort !== cohortNum) return false;
				if (
					s.rombel === "Semua" ||
					targetRombel === "Semua" ||
					s.rombel === targetRombel
				) {
					return true;
				}
				return false;
			});

			if (conflictCohort) {
				set.status = 400;
				return {
					success: false,
					message: `Jadwal baris pagi untuk Angkatan ${cohortNum} (${conflictCohort.rombel}) pada tanggal ${payload.sessionDate} sudah terdaftar!`,
				};
			}
		}

		const [newSession] = await db
			.insert(morningAssemblySessions)
			.values({
				cohort: cohortNum,
				rombel: targetRombel,
				sessionDate: payload.sessionDate,
				targetTime,
				checkInWindowStart: payload.checkInWindowStart || "05:30",
				checkInWindowEnd: payload.checkInWindowEnd || "07:00",
				location,
				notes: payload.notes || null,
				isAutoGenerated: false,
				sessionStatus: "scheduled",
				createdBy: await resolveValidUserId(user?.id),
			})
			.returning();

		return {
			success: true,
			message: "Sesi baris pagi mingguan berhasil dibuat",
			data: newSession,
		};
	})

	// 9. RESCHEDULE SESSION
	.patch(
		"/baris-pagi/sessions/:id/reschedule",
		async ({ params, body, set }) => {
			const id = parseInt(params.id, 10);
			const payload = body as { newDate: string; reason?: string };

			if (!payload.newDate) {
				set.status = 400;
				return {
					success: false,
					message: "Tanggal baru (newDate) wajib diisi",
				};
			}

			const session = await db.query.morningAssemblySessions.findFirst({
				where: eq(morningAssemblySessions.id, id),
			});

			if (!session) {
				set.status = 404;
				return { success: false, message: "Sesi baris pagi tidak ditemukan" };
			}

			// Duplicate check pada tanggal tujuan baru
			const existingActive = await db.query.morningAssemblySessions.findMany({
				where: and(
					eq(morningAssemblySessions.sessionDate, payload.newDate),
					sql`${morningAssemblySessions.sessionStatus} != 'cancelled'`,
					sql`${morningAssemblySessions.id} != ${id}`,
				),
			});

			if (session.cohort === 0 && existingActive.length > 0) {
				set.status = 400;
				return {
					success: false,
					message: `Gagal reschedule: sudah ada jadwal baris pagi di tanggal ${payload.newDate}`,
				};
			}

			if (session.cohort > 0) {
				const conflict = existingActive.find(
					(s) =>
						s.cohort === 0 ||
						(s.cohort === session.cohort &&
							(s.rombel === "Semua" ||
								session.rombel === "Semua" ||
								s.rombel === session.rombel)),
				);
				if (conflict) {
					set.status = 400;
					return {
						success: false,
						message: `Gagal reschedule: sudah ada jadwal baris pagi untuk Angkatan ${session.cohort} di tanggal ${payload.newDate}`,
					};
				}
			}

			const oldDate = session.sessionDate;
			const reasonNote = payload.reason
				? `[Jadwal diundur dari ${oldDate}: ${payload.reason}]`
				: `[Jadwal diundur dari ${oldDate}]`;

			const [updated] = await db
				.update(morningAssemblySessions)
				.set({
					sessionDate: payload.newDate,
					rescheduledFrom: oldDate,
					notes: session.notes ? `${session.notes} ${reasonNote}` : reasonNote,
					updatedAt: new Date(),
				})
				.where(eq(morningAssemblySessions.id, id))
				.returning();

			return {
				success: true,
				message: `Sesi baris pagi berhasil dijadwal ulang ke tanggal ${payload.newDate}`,
				data: updated,
			};
		},
	)

	// 10. UPDATE SESSION STATUS
	.patch("/baris-pagi/sessions/:id/status", async ({ params, body, set }) => {
		const id = parseInt(params.id, 10);
		const payload = body as { status: string };

		if (!payload.status) {
			set.status = 400;
			return { success: false, message: "Status sesi wajib diisi" };
		}

		const session = await db.query.morningAssemblySessions.findFirst({
			where: eq(morningAssemblySessions.id, id),
		});

		if (!session) {
			set.status = 404;
			return { success: false, message: "Sesi baris pagi tidak ditemukan" };
		}

		const [updated] = await db
			.update(morningAssemblySessions)
			.set({
				sessionStatus: payload.status,
				updatedAt: new Date(),
			})
			.where(eq(morningAssemblySessions.id, id))
			.returning();

		return {
			success: true,
			message: `Status sesi baris pagi berhasil diubah menjadi ${payload.status}`,
			data: updated,
		};
	})

	// 11. MARK ALL UNRECORDED STUDENTS AS ALPHA
	.post(
		"/baris-pagi/sessions/:id/auto-alpha",
		async ({ params, user, set }) => {
			const sessionId = parseInt(params.id, 10);
			const session = await db.query.morningAssemblySessions.findFirst({
				where: eq(morningAssemblySessions.id, sessionId),
			});

			if (!session) {
				set.status = 404;
				return { success: false, message: "Sesi baris pagi tidak ditemukan" };
			}

			const studentConds = [eq(students.isArchived, false)];
			if (session.cohort && session.cohort !== 0) {
				studentConds.push(eq(students.cohort, session.cohort));
			}
			if (session.rombel && session.rombel !== "Semua") {
				studentConds.push(eq(students.rombel, session.rombel));
			}
			const allCohortStudents = await db.query.students.findMany({
				where: and(...studentConds),
				columns: { id: true },
			});

			const existingRecords = await db.query.morningAssemblyRecords.findMany({
				where: eq(morningAssemblyRecords.sessionId, sessionId),
				columns: { studentId: true },
			});
			const recordedStudentIds = new Set(
				existingRecords.map((r) => r.studentId),
			);

			const missingStudents = allCohortStudents.filter(
				(st) => !recordedStudentIds.has(st.id),
			);

			if (missingStudents.length === 0) {
				return {
					success: true,
					message:
						"Semua mahasiswa sudah memiliki catatan kehadiran untuk sesi ini.",
					markedCount: 0,
				};
			}

			for (const st of missingStudents) {
				await db.insert(morningAssemblyRecords).values({
					sessionId,
					studentId: st.id,
					status: "alpha",
					notes: "Otomatis ditandai Alpha oleh sistem (tidak check-in)",
					checkinMethod: "admin",
					recordedBy: await resolveValidUserId(user?.id),
				});
				await syncAttendanceAggregate(st.id);
			}

			return {
				success: true,
				message: `Berhasil menandai ${missingStudents.length} mahasiswa yang belum hadir sebagai Alpha`,
				markedCount: missingStudents.length,
			};
		},
	)

	// 12. GENERAL PATCH SESSION
	.patch("/baris-pagi/sessions/:id", async ({ params, body, set }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const existing = await db.query.morningAssemblySessions.findFirst({
			where: eq(morningAssemblySessions.id, id),
		});

		if (!existing) {
			set.status = 404;
			return { success: false, message: "Sesi tidak ditemukan" };
		}

		const targetDate = payload.sessionDate || existing.sessionDate;
		const isTargetAll =
			payload.cohort === "all" ||
			payload.cohort === "semua" ||
			payload.cohort === 0 ||
			payload.cohort === "0";
		const targetCohort =
			payload.cohort !== undefined
				? isTargetAll
					? 0
					: parseInt(payload.cohort.toString(), 10)
				: existing.cohort;
		const targetRombel = payload.rombel || existing.rombel;
		const targetStatus = payload.sessionStatus || existing.sessionStatus;

		if (
			targetStatus !== "cancelled" &&
			(payload.sessionDate || payload.cohort !== undefined || payload.rombel)
		) {
			const existingActive = await db.query.morningAssemblySessions.findMany({
				where: and(
					eq(morningAssemblySessions.sessionDate, targetDate),
					sql`${morningAssemblySessions.sessionStatus} != 'cancelled'`,
					sql`${morningAssemblySessions.id} != ${id}`,
				),
			});

			if (targetCohort === 0 && existingActive.length > 0) {
				set.status = 400;
				return {
					success: false,
					message: `Sudah ada jadwal baris pagi lain pada tanggal ${targetDate}. Tidak dapat mengubah ke Semua Angkatan.`,
				};
			}

			if (targetCohort > 0) {
				const conflict = existingActive.find(
					(s) =>
						s.cohort === 0 ||
						(s.cohort === targetCohort &&
							(s.rombel === "Semua" ||
								targetRombel === "Semua" ||
								s.rombel === targetRombel)),
				);
				if (conflict) {
					set.status = 400;
					return {
						success: false,
						message: `Sudah ada jadwal baris pagi untuk Angkatan ${targetCohort} (${conflict.rombel}) pada tanggal ${targetDate}.`,
					};
				}
			}
		}

		const updateData: any = { updatedAt: new Date() };
		if (payload.sessionDate) updateData.sessionDate = payload.sessionDate;
		if (payload.cohort !== undefined) updateData.cohort = targetCohort;
		if (payload.targetTime) updateData.targetTime = payload.targetTime;
		if (payload.location) updateData.location = payload.location;
		if (payload.notes !== undefined) updateData.notes = payload.notes;
		if (payload.rombel) updateData.rombel = payload.rombel;
		if (payload.checkInWindowStart)
			updateData.checkInWindowStart = payload.checkInWindowStart;
		if (payload.checkInWindowEnd)
			updateData.checkInWindowEnd = payload.checkInWindowEnd;
		if (payload.sessionStatus) updateData.sessionStatus = payload.sessionStatus;

		const [updated] = await db
			.update(morningAssemblySessions)
			.set(updateData)
			.where(eq(morningAssemblySessions.id, id))
			.returning();

		return { success: true, data: updated };
	})
	.put("/baris-pagi/sessions/:id", async ({ params, body, set }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const existing = await db.query.morningAssemblySessions.findFirst({
			where: eq(morningAssemblySessions.id, id),
		});

		if (!existing) {
			set.status = 404;
			return { success: false, message: "Sesi tidak ditemukan" };
		}

		const updateData: any = { updatedAt: new Date() };
		if (payload.sessionDate) updateData.sessionDate = payload.sessionDate;
		if (payload.cohort)
			updateData.cohort = parseInt(payload.cohort.toString(), 10);
		if (payload.targetTime) updateData.targetTime = payload.targetTime;
		if (payload.location) updateData.location = payload.location;
		if (payload.notes !== undefined) updateData.notes = payload.notes;
		if (payload.rombel) updateData.rombel = payload.rombel;
		if (payload.checkInWindowStart)
			updateData.checkInWindowStart = payload.checkInWindowStart;
		if (payload.checkInWindowEnd)
			updateData.checkInWindowEnd = payload.checkInWindowEnd;
		if (payload.sessionStatus) updateData.sessionStatus = payload.sessionStatus;

		const [updated] = await db
			.update(morningAssemblySessions)
			.set(updateData)
			.where(eq(morningAssemblySessions.id, id))
			.returning();

		return { success: true, data: updated };
	})

	// 13. DELETE SESSION
	.delete("/baris-pagi/sessions/:id", async ({ params, set }) => {
		const id = parseInt(params.id, 10);

		const records = await db.query.morningAssemblyRecords.findMany({
			where: eq(morningAssemblyRecords.sessionId, id),
			columns: { studentId: true },
		});
		const studentIds = Array.from(new Set(records.map((r) => r.studentId)));

		await db
			.delete(morningAssemblySessions)
			.where(eq(morningAssemblySessions.id, id));

		for (const sId of studentIds) {
			await syncAttendanceAggregate(sId);
		}

		return { success: true, message: "Sesi baris pagi berhasil dihapus" };
	})

	.post(
		"/baris-pagi/sessions/:id/records",
		async ({ params, body, user, set }) => {
			const sessionId = parseInt(params.id, 10);
			const payload = body as {
				records: Array<{
					studentId: number;
					status?: "hadir" | "terlambat" | "izin" | "sakit" | "alpha";
					arrivalTime?: string; // Format "HH:mm" misal "06:20" atau "06:35"
					notes?: string;
				}>;
			};

			const session = await db.query.morningAssemblySessions.findFirst({
				where: eq(morningAssemblySessions.id, sessionId),
			});

			if (!session) {
				set.status = 404;
				return { success: false, message: "Sesi baris pagi tidak ditemukan" };
			}

			const targetTime = session.targetTime || "06:22";

			// Upsert records
			const existingRecords = await db.query.morningAssemblyRecords.findMany({
				where: eq(morningAssemblyRecords.sessionId, sessionId),
			});
			const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));
			const studentsToSync = new Set<number>();

			for (const item of payload.records || []) {
				studentsToSync.add(item.studentId);
				const existing = recordMap.get(item.studentId);

				let finalStatus = item.status || "hadir";
				let minutesLate = 0;

				// If arrivalTime is provided, perform automatic 06.22 threshold calculation
				if (item.arrivalTime && item.arrivalTime.includes(":")) {
					const evalResult = evaluateMorningAssemblyArrival(
						item.arrivalTime,
						targetTime,
					);
					if (
						item.status === "hadir" ||
						item.status === "terlambat" ||
						!item.status
					) {
						finalStatus = evalResult.status;
						minutesLate = evalResult.minutesLate;
					}
				} else if (item.status === "terlambat") {
					minutesLate = 10; // Default late minutes if no time specified
				}

				if (existing) {
					await db
						.update(morningAssemblyRecords)
						.set({
							status: finalStatus,
							arrivalTime: item.arrivalTime || existing.arrivalTime || null,
							minutesLate,
							notes: item.notes !== undefined ? item.notes : existing.notes,
							recordedBy: user.id,
							recordedAt: new Date(),
						})
						.where(eq(morningAssemblyRecords.id, existing.id));
				} else {
					await db.insert(morningAssemblyRecords).values({
						sessionId,
						studentId: item.studentId,
						status: finalStatus,
						arrivalTime: item.arrivalTime || null,
						minutesLate,
						notes: item.notes || null,
						recordedBy: user.id,
					});
				}
			}

			// Recalculate academic data for affected students
			for (const sId of studentsToSync) {
				await syncAttendanceAggregate(sId);
			}

			return {
				success: true,
				message:
					"Presensi baris pagi mingguan berhasil disimpan & disinkronisasi",
			};
		},
	)

	.get("/baris-pagi/student-summary", async ({ query }) => {
		const { cohort, rombel, search } = query;
		const studentConds = [eq(students.isArchived, false)];

		if (cohort && cohort !== "all") {
			studentConds.push(eq(students.cohort, parseInt(cohort as string, 10)));
		}
		if (rombel && rombel !== "all") {
			studentConds.push(eq(students.rombel, rombel as string));
		}

		const [allStudents, allAcademicData] = await Promise.all([
			db.query.students.findMany({
				where: and(...studentConds),
				orderBy: [asc(students.name)],
			}),
			db.query.academicData.findMany(),
		]);

		const acadMap = new Map(allAcademicData.map((a) => [a.studentId, a]));

		const mapped = allStudents.map((s) => {
			const acad = acadMap.get(s.id);
			const total = acad?.attendanceBarisTotal || 0;
			const present = acad?.attendanceBarisPresent || 0;
			const late = acad?.attendanceBarisLate || 0;
			const complianceRate =
				total > 0 ? Math.round((present / total) * 100) : 100;

			let statusDisiplin = "DISIPLIN";
			if (total > 0) {
				if (complianceRate >= 85) statusDisiplin = "DISIPLIN";
				else if (complianceRate >= 70) statusDisiplin = "PERLU_PEMBINAAN";
				else statusDisiplin = "KRITIS";
			}

			return {
				id: s.id,
				nim: s.nim || "-",
				name: s.name,
				cohort: s.cohort,
				rombel: s.rombel || "Kelas A",
				program: s.program,
				subProgram: s.subProgram,
				totalSesi: total,
				totalTepatWaktu: present,
				totalTerlambat: late,
				complianceRate,
				statusDisiplin,
			};
		});

		const filtered = search
			? mapped.filter((s) => {
					const q = (search as string).toLowerCase();
					return (
						s.name.toLowerCase().includes(q) || s.nim.toLowerCase().includes(q)
					);
				})
			: mapped;

		return { success: true, data: filtered };
	})

	.get("/mahasiswa/:studentId/baris-pagi", async ({ params, set }) => {
		const studentId = parseInt(params.studentId, 10);
		if (isNaN(studentId)) {
			set.status = 400;
			return { success: false, message: "ID mahasiswa tidak valid" };
		}
		const records = await db.query.morningAssemblyRecords.findMany({
			where: eq(morningAssemblyRecords.studentId, studentId),
			with: {
				session: true,
				recorder: { columns: { fullName: true } },
			},
			orderBy: (r, { desc }) => [desc(r.id)],
		});

		const total = records.length;
		const tepatWaktu = records.filter((r) => r.status === "hadir").length;
		const terlambat = records.filter((r) => r.status === "terlambat").length;
		const izin = records.filter((r) => r.status === "izin").length;
		const sakit = records.filter((r) => r.status === "sakit").length;
		const alpha = records.filter((r) => r.status === "alpha").length;
		const complianceRate =
			total > 0 ? Math.round((tepatWaktu / total) * 100) : 100;

		return {
			success: true,
			data: {
				records,
				summary: {
					total,
					tepatWaktu,
					terlambat,
					izin,
					sakit,
					alpha,
					complianceRate,
				},
			},
		};
	})

	// =========================================================================
	// MONITORING ALL-SERVICE CONSOLIDATED (PERKULIAHAN + PIKET + BARIS PAGI)
	// =========================================================================
	.get("/all-service/summary", async ({ query }) => {
		const { cohort, rombel, search } = query;
		const studentConds = [eq(students.isArchived, false)];

		if (cohort && cohort !== "all") {
			studentConds.push(eq(students.cohort, parseInt(cohort as string, 10)));
		}
		if (rombel && rombel !== "all") {
			studentConds.push(eq(students.rombel, rombel as string));
		}

		const [allStudents, allGrades, allAcademicData] = await Promise.all([
			db.query.students.findMany({
				where: and(...studentConds),
				orderBy: [asc(students.name)],
			}),
			db.query.courseGrades.findMany(),
			db.query.academicData.findMany(),
		]);

		const acadMap = new Map(allAcademicData.map((a) => [a.studentId, a]));

		// Group grades by student
		const gradesMap = new Map<number, typeof allGrades>();
		for (const g of allGrades) {
			const list = gradesMap.get(g.studentId) || [];
			list.push(g);
			gradesMap.set(g.studentId, list);
		}

		const consolidated = allStudents.map((s) => {
			const sGrades = gradesMap.get(s.id) || [];
			let kuliahTotal = 0;
			let kuliahHadir = 0;
			sGrades.forEach((g) => {
				kuliahTotal += g.totalMeetings || 16;
				kuliahHadir += g.attendancePresent || 0;
			});
			const kuliahRate =
				kuliahTotal > 0 ? Math.round((kuliahHadir / kuliahTotal) * 100) : 0;

			const acad = acadMap.get(s.id);

			// Piket metrics
			const piketTotal = acad?.attendancePiketTotal || 0;
			const piketHadir = acad?.attendancePiketPresent || 0;
			const piketRate =
				piketTotal > 0 ? Math.round((piketHadir / piketTotal) * 100) : 0;

			// Baris Pagi metrics (Threshold 06.22)
			const barisTotal = acad?.attendanceBarisTotal || 0;
			const barisTepatWaktu = acad?.attendanceBarisPresent || 0;
			const barisTerlambat = acad?.attendanceBarisLate || 0;
			const barisRate =
				barisTotal > 0 ? Math.round((barisTepatWaktu / barisTotal) * 100) : 0;

			// Weighted All-Service Index: 50% Kuliah + 25% Piket + 25% Baris Pagi
			// Dihitung dinamis proporsional berdasarkan pilar yang sudah memiliki sesi terjadwal
			let totalWeight = 0;
			let weightedSum = 0;

			if (kuliahTotal > 0) {
				totalWeight += 50;
				weightedSum += kuliahRate * 50;
			}
			if (piketTotal > 0) {
				totalWeight += 25;
				weightedSum += piketRate * 25;
			}
			if (barisTotal > 0) {
				totalWeight += 25;
				weightedSum += barisRate * 25;
			}

			const allServiceScore =
				totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;

			let allServiceStatus: "DISIPLIN" | "PERLU_PEMBINAAN" | "KRITIS" =
				"DISIPLIN";
			if (allServiceScore >= 85) allServiceStatus = "DISIPLIN";
			else if (allServiceScore >= 70) allServiceStatus = "PERLU_PEMBINAAN";
			else allServiceStatus = "KRITIS";

			return {
				id: s.id,
				nim: s.nim || "-",
				name: s.name,
				cohort: s.cohort,
				rombel: s.rombel || "Kelas A",
				program: s.program,
				subProgram: s.subProgram,
				kuliah: {
					totalMeetings: kuliahTotal,
					presentCount: kuliahHadir,
					rate: kuliahRate,
				},
				piket: {
					totalSessions: piketTotal,
					presentCount: piketHadir,
					rate: piketRate,
				},
				barisPagi: {
					totalSessions: barisTotal,
					tepatWaktuCount: barisTepatWaktu,
					terlambatCount: barisTerlambat,
					rate: barisRate,
				},
				allServiceScore,
				allServiceStatus,
			};
		});

		const filtered = search
			? consolidated.filter((s) => {
					const q = (search as string).toLowerCase();
					return (
						s.name.toLowerCase().includes(q) || s.nim.toLowerCase().includes(q)
					);
				})
			: consolidated;

		return { success: true, data: filtered };
	});

// Helper function to evaluate morning assembly arrival against 06.22 threshold
export function evaluateMorningAssemblyArrival(
	arrivalTimeStr: string,
	targetTimeStr: string = "06:22",
) {
	if (!arrivalTimeStr || !arrivalTimeStr.includes(":")) {
		return { status: "hadir" as const, minutesLate: 0, isLate: false };
	}
	const [arrH, arrM] = arrivalTimeStr
		.split(":")
		.map((v) => parseInt(v, 10) || 0);
	const [tarH, tarM] = targetTimeStr
		.split(":")
		.map((v) => parseInt(v, 10) || 0);
	const arrMinutes = arrH * 60 + arrM;
	const tarMinutes = tarH * 60 + tarM;

	if (arrMinutes <= tarMinutes) {
		return { status: "hadir" as const, minutesLate: 0, isLate: false };
	} else {
		return {
			status: "terlambat" as const,
			minutesLate: arrMinutes - tarMinutes,
			isLate: true,
		};
	}
}

// Helper to get current WIB date (YYYY-MM-DD) and time (HH:mm)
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

// Helper to check if timeStr is within windowStart and windowEnd (HH:mm)
export function isWithinWindow(
	timeStr: string,
	windowStart: string = "05:30",
	windowEnd: string = "07:00",
): boolean {
	if (!timeStr || !timeStr.includes(":")) return false;
	const [h, m] = timeStr.split(":").map((v) => parseInt(v, 10) || 0);
	const [sh, sm] = windowStart.split(":").map((v) => parseInt(v, 10) || 0);
	const [eh, em] = windowEnd.split(":").map((v) => parseInt(v, 10) || 0);
	const nowMin = h * 60 + m;
	const startMin = sh * 60 + sm;
	const endMin = eh * 60 + em;
	return nowMin >= startMin && nowMin <= endMin;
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
async function revokePracticeApprovalIfDropped(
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
		const type = rec.session?.sessionType;
		if (type === "kelas" || type === "praktikum") {
			kelasPraktikumTotal++;
			if (rec.status === "hadir" || rec.status === "izin")
				kelasPraktikumHadir++;
		} else if (type === "piket") {
			piketTotal++;
			if (rec.status === "hadir" || rec.status === "izin") piketHadir++;
		}
	}

	// Agregasi dari tabel courseGrades untuk perkuliahan (karena dosen/akademik menginput absensi per mata kuliah)
	const studentCourses = await db.query.courseGrades.findMany({
		where: eq(courseGrades.studentId, studentId),
	});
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
