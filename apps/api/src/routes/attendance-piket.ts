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
	odsAttendanceRecords,
	practicumSchedules,
	pramagangAttendanceRecords,
	studentSemesterRegistrations,
	students,
	users,
} from "../db/schema";
import { recordAuditEvent } from "../lib/audit.service";
import { cacheInvalidatePattern } from "../lib/cache";
import { isCalendarDate } from "../lib/crm-content";
import { hasRole } from "../lib/permissions";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import {
	getWIBDateTime,
	resolveValidUserId,
	syncAttendanceAggregate,
} from "./attendance-helpers";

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

export const attendancePiketRoutes = new Elysia()
	.derive((context) => {
		const user = (context as any).user;
		return { user };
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
			const terlambatCount = members.filter(
				(m) => m.status === "terlambat",
			).length;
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
					terlambat: terlambatCount,
					sakit: sakitCount,
					alpha: alphaCount,
					unrecorded: unrecordedCount,
					attendanceRate:
						totalMembers > 0
							? Math.round(
									((hadirCount + terlambatCount + izinCount) / totalMembers) *
										100,
								)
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
		let totalTerlambat = 0;
		let totalSakit = 0;
		let totalAlpha = 0;
		let totalUnrecorded = 0;
		let recordedGroupsCount = 0;

		for (const g of filteredGroups) {
			totalScheduledStudents += g.stats.total;
			totalHadir += g.stats.hadir;
			totalIzin += g.stats.izin;
			totalTerlambat += g.stats.terlambat;
			totalSakit += g.stats.sakit;
			totalAlpha += g.stats.alpha;
			totalUnrecorded += g.stats.unrecorded;
			if (g.isRecorded) recordedGroupsCount++;
		}

		const overallRate =
			totalScheduledStudents > 0
				? Math.round(
						((totalHadir + totalTerlambat + totalIzin) /
							totalScheduledStudents) *
							100,
					)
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
					terlambat: totalTerlambat,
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
				status: "hadir" | "terlambat" | "izin" | "sakit" | "alpha";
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
		if (Number.isNaN(studentId)) {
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
		if (Number.isNaN(studentId)) {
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
	});
