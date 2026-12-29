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
import { computeObjectDiff, recordGradeAudit } from "../lib/audit.service";
import { cacheInvalidatePattern } from "../lib/cache";
import { hasRole } from "../lib/permissions";
import { GradeCalculationService } from "../modules/academic/grade-calculation.service";
import {
	APPROVED_KRS_STATUSES,
	getWIBDateTime,
	isSemesterTaken,
	resolveValidUserId,
	syncAttendanceAggregate,
} from "./attendance-helpers";

export const attendanceStudentRoutes = new Elysia()
	.derive((context) => {
		const user = (context as any).user;
		return { user };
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

		// Hanya semester yang KRS-nya sudah disetujui (disetujui PA / final);
		// MK semester yang belum diambil tidak ditampilkan & tidak dibuatkan baris nilai.
		const approvedRegs = await db.query.studentSemesterRegistrations.findMany({
			where: and(
				eq(studentSemesterRegistrations.studentId, studentId),
				inArray(studentSemesterRegistrations.krsStatus, [
					...APPROVED_KRS_STATUSES,
				]),
			),
			columns: { semester: true },
		});
		const approvedSemesters = new Set(approvedRegs.map((r) => r.semester));

		// Filter rombel dan peminatan secara ketat dan konsisten dengan AKD-06
		const filteredCohortCourses = cohortCourses.filter((c) => {
			if (!isSemesterTaken(c.semester, approvedSemesters)) return false;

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
							totalMeetings: c.meetingCount ?? 16,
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
						totalMeetings: c.meetingCount ?? 16,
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
					// AKD-106: jumlah pertemuan per MK bisa 16, 30, dst.
					lte(courseMeetings.meetingNumber, 60),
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
			const totalMeetings = c.meetingCount ?? 16;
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
				totalMeetings: c.meetingCount ?? 16,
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
				await GradeCalculationService.calculateStudentGrades(studentId);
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
				await GradeCalculationService.calculateStudentGrades(studentId);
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
		if (Number.isNaN(studentId)) {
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
	});
