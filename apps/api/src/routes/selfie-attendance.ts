import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	attendanceCheckpointConfig,
	attendanceRecords,
	attendanceSessions,
	auditLogs,
	classSchedules,
	courses,
	dutySchedules,
	morningAssemblyRecords,
	morningAssemblySessions,
	odsAttendanceRecords,
	selfieFraudFlags,
	students,
	users,
} from "../db/schema";
import { cacheInvalidatePattern } from "../lib/cache";
import { reverseGeocode } from "../lib/geocoding";
import {
	calculateDistanceMeters,
	detectGpsSpoofingRisk,
	getCheckpointForSession,
	isWithinRadius,
} from "../lib/geolocation";
import { hasRole } from "../lib/permissions";
import { checkRateLimit } from "../lib/rate-limiter";
import { isRedisReady, redis } from "../lib/redis";
import { fileService } from "../modules/file/service/file.service";
import { getWIBDateTime, syncAttendanceAggregate } from "./attendance";
import { piketWindowError } from "./piket-status-attendance";

import { selfieStaffRoutes } from "./selfie-attendance-staff";

export const selfieAttendanceRoutes = new Elysia({ prefix: "/attendance" })
	// Derive user from context
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})

	// =========================================================================
	// 2. KULIAH SELFIE CHECK-IN
	// =========================================================================
	.post(
		"/kuliah/selfie-checkin",
		async ({ body, user, set }) => {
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
				return { success: false, message: "Profil mahasiswa tidak ditemukan." };
			}

			// Rate limit & anti-replay
			const rateLimit = await checkRateLimit(`selfie:kuliah:${student.id}`, {
				maxRequests: 5,
				windowSeconds: 300,
				keyPrefix: "rl:selfie",
			});
			if (!rateLimit.allowed) {
				set.status = 429;
				return {
					success: false,
					message: "Terlalu banyak percobaan presensi.",
				};
			}

			const { dateStr, timeStr } = getWIBDateTime();
			const scheduleId = Number(body.scheduleId || body.classScheduleId || 0);

			if (!scheduleId) {
				set.status = 400;
				return {
					success: false,
					message: "Jadwal kuliah (scheduleId) wajib dipilih.",
				};
			}

			const classSchedule = await db.query.classSchedules.findFirst({
				where: eq(classSchedules.id, scheduleId),
			});

			if (!classSchedule) {
				set.status = 404;
				return {
					success: false,
					message: "Jadwal perkuliahan tidak ditemukan.",
				};
			}

			// Cari sesi attendance hari ini untuk jadwal tersebut, atau buat jika belum ada
			let session = await db.query.attendanceSessions.findFirst({
				where: and(
					eq(attendanceSessions.classScheduleId, scheduleId),
					eq(attendanceSessions.sessionDate, dateStr),
				),
			});

			if (!session) {
				const [newSession] = await db
					.insert(attendanceSessions)
					.values({
						sessionType: "kelas",
						classScheduleId: scheduleId,
						cohort: classSchedule.cohort,
						subject: classSchedule.subject,
						sessionDate: dateStr,
						startTime: classSchedule.startTime,
						endTime: classSchedule.endTime,
						room: classSchedule.room,
						notes: "Sesi kuliah dibuka otomatis via presensi selfie mahasiswa",
						createdBy: user.id,
					})
					.returning();
				session = newSession;
			}

			// Cek duplikasi record
			const existingRecord = await db.query.attendanceRecords.findFirst({
				where: and(
					eq(attendanceRecords.sessionId, session.id),
					eq(attendanceRecords.studentId, student.id),
				),
			});

			if (existingRecord) {
				set.status = 409;
				return {
					success: false,
					message: `Anda sudah tercatat presensi pada mata kuliah ini (${existingRecord.status}).`,
					data: existingRecord,
				};
			}

			// Validasi Foto
			const photo = body.photo as File;
			if (!photo || !photo.size) {
				set.status = 400;
				return {
					success: false,
					message: "File foto selfie wajib dilampirkan.",
				};
			}

			// Geolokasi & Checkpoint
			const latitude = parseFloat(String(body.latitude));
			const longitude = parseFloat(String(body.longitude));
			const accuracy = parseFloat(String(body.accuracy || "10"));

			const checkpoint = await getCheckpointForSession(
				"kuliah",
				student.cohort,
			);
			const distance = calculateDistanceMeters(
				latitude,
				longitude,
				checkpoint.latitude,
				checkpoint.longitude,
			);
			const isWithin = distance <= checkpoint.radiusMeters;

			// Validasi Geofencing: Mahasiswa wajib berada di dalam radius kampus
			if (!isWithin) {
				set.status = 400;
				return {
					success: false,
					message: `Presensi gagal: Posisi perangkat Anda berada di luar radius kampus (${distance} meter dari kampus, batas maksimal ${checkpoint.radiusMeters} meter). Presensi wajib dilakukan di lingkungan Kampus Nusadaya Academy Bandar Lampung (${checkpoint.label}).`,
					distance,
					radiusMeters: checkpoint.radiusMeters,
					checkpointLabel: checkpoint.label,
				};
			}

			const spoofRisk = detectGpsSpoofingRisk(accuracy, latitude, longitude);
			const isFlagged = spoofRisk.isSuspicious;
			const verificationStatus = isFlagged ? "pending_review" : "auto_approved";

			const locationName = await reverseGeocode(latitude, longitude);

			// Upload Foto
			let selfieUrl = "";
			try {
				const uploadResult = await fileService.uploadFile({
					file: photo,
					studentId: student.id,
					category: "selfie_absen",
					panel: "kehadiran",
					documentKey: `kuliah_${session.id}_${Date.now()}`,
					uploadedBy: user.id,
					visibility: "private",
				});
				selfieUrl = `/files/${uploadResult.id}/download`;
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: `Gagal upload foto: ${err?.message}`,
				};
			}

			// Insert ke attendanceRecords
			const [record] = await db
				.insert(attendanceRecords)
				.values({
					sessionId: session.id,
					studentId: student.id,
					status: "hadir",
					notes: body.notes
						? String(body.notes)
						: "Presensi selfie kuliah via web",
					selfieUrl,
					latitude,
					longitude,
					gpsAccuracy: accuracy,
					locationName,
					distanceFromCheckpoint: distance,
					checkinMethod: "self_selfie",
					isWithinRadius: isWithin,
					selfieTakenAt: new Date(),
					verificationStatus,
					recordedBy: user.id,
				})
				.returning();

			if (isFlagged) {
				await db.insert(selfieFraudFlags).values({
					attendanceType: "kuliah",
					attendanceRecordId: record.id,
					studentId: student.id,
					flagReason: spoofRisk.reason || "gps_spoofing_suspected",
					flagDetail: {
						distanceFromCheckpoint: distance,
						radiusMeters: checkpoint.radiusMeters,
						subject: classSchedule.subject,
						coordinates: { latitude, longitude },
					},
				});
			}

			// Audit Log & Sync
			await db.insert(auditLogs).values({
				userId: user.id,
				action: "SELFIE_CHECKIN_KULIAH",
				entity: "attendance_records",
				entityId: record.id,
				details: {
					studentId: student.id,
					subject: classSchedule.subject,
					distance,
					verificationStatus,
				},
			});

			await syncAttendanceAggregate(student.id);
			await cacheInvalidatePattern("cache:attendance:*");

			return {
				success: true,
				message: isFlagged
					? `Presensi kuliah diterima (${distance}m dari lokasi kelas). Menunggu verifikasi staf karena akurasi GPS mencurigakan.`
					: `Presensi kuliah "${classSchedule.subject}" berhasil tercatat hadir pada pukul ${timeStr} WIB.`,
				data: { record, distance, isWithinRadius: isWithin, locationName },
			};
		},
		{
			body: t.Object({
				photo: t.File(),
				latitude: t.Numeric(),
				longitude: t.Numeric(),
				accuracy: t.Optional(t.Numeric()),
				scheduleId: t.Optional(t.Numeric()),
				classScheduleId: t.Optional(t.Numeric()),
				clientTimestamp: t.Optional(t.Numeric()),
				notes: t.Optional(t.String()),
			}),
		},
	)

	// =========================================================================
	// 3. PIKET SELFIE CHECK-IN
	// =========================================================================
	.post(
		"/piket/selfie-checkin",
		async ({ body, user, set }) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized." };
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
				return { success: false, message: "Profil mahasiswa tidak ditemukan." };
			}

			const { dateStr, timeStr } = getWIBDateTime();
			const dutyScheduleId = Number(body.dutyScheduleId || 0);

			let dutySchedule = null;
			if (dutyScheduleId) {
				dutySchedule = await db.query.dutySchedules.findFirst({
					where: eq(dutySchedules.id, dutyScheduleId),
				});
			}

			if (dutySchedule) {
				const windowError = piketWindowError(dutySchedule);
				if (windowError) {
					set.status = 400;
					return { success: false, message: windowError };
				}
			}

			// Cari sesi piket hari ini atau buat
			let session = null;
			if (dutyScheduleId) {
				session = await db.query.attendanceSessions.findFirst({
					where: and(
						eq(attendanceSessions.dutyScheduleId, dutyScheduleId),
						eq(attendanceSessions.sessionDate, dateStr),
					),
				});
			}

			if (!session) {
				const [newSession] = await db
					.insert(attendanceSessions)
					.values({
						sessionType: "piket",
						dutyScheduleId: dutyScheduleId || null,
						cohort: student.cohort,
						subject:
							dutySchedule?.groupName ||
							`Piket Kebersihan Angkatan ${student.cohort}`,
						sessionDate: dateStr,
						startTime: dutySchedule?.startTime || "07:00",
						endTime: dutySchedule?.endTime || "17:00",
						room: dutySchedule?.room || "Area Kampus",
						notes: "Sesi piket dibuka via presensi selfie",
						createdBy: user.id,
					})
					.returning();
				session = newSession;
			}

			// Cek duplikasi
			const existingRecord = await db.query.attendanceRecords.findFirst({
				where: and(
					eq(attendanceRecords.sessionId, session.id),
					eq(attendanceRecords.studentId, student.id),
				),
			});

			if (existingRecord) {
				set.status = 409;
				return {
					success: false,
					message: `Anda sudah tercatat presensi piket untuk hari ini.`,
					data: existingRecord,
				};
			}

			const photo = body.photo as File;
			if (!photo || !photo.size) {
				set.status = 400;
				return { success: false, message: "Foto selfie wajib diunggah." };
			}

			const latitude = parseFloat(String(body.latitude));
			const longitude = parseFloat(String(body.longitude));
			const accuracy = parseFloat(String(body.accuracy || "10"));

			const checkpoint = await getCheckpointForSession("piket", student.cohort);
			const distance = calculateDistanceMeters(
				latitude,
				longitude,
				checkpoint.latitude,
				checkpoint.longitude,
			);
			const isWithin = distance <= checkpoint.radiusMeters;

			// Validasi Geofencing: Mahasiswa wajib berada di dalam radius kampus
			if (!isWithin) {
				set.status = 400;
				return {
					success: false,
					message: `Presensi gagal: Posisi perangkat Anda berada di luar radius kampus (${distance} meter dari kampus, batas maksimal ${checkpoint.radiusMeters} meter). Presensi wajib dilakukan di lingkungan Kampus Nusadaya Academy Bandar Lampung (${checkpoint.label}).`,
					distance,
					radiusMeters: checkpoint.radiusMeters,
					checkpointLabel: checkpoint.label,
				};
			}

			const spoofRisk = detectGpsSpoofingRisk(accuracy, latitude, longitude);
			const isFlagged = spoofRisk.isSuspicious;
			const verificationStatus = isFlagged ? "pending_review" : "auto_approved";

			const locationName = await reverseGeocode(latitude, longitude);

			let selfieUrl = "";
			try {
				const uploadResult = await fileService.uploadFile({
					file: photo,
					studentId: student.id,
					category: "selfie_absen",
					panel: "kehadiran",
					documentKey: `piket_${session.id}_${Date.now()}`,
					uploadedBy: user.id,
					visibility: "private",
				});
				selfieUrl = `/files/${uploadResult.id}/download`;
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: `Gagal upload foto: ${err?.message}`,
				};
			}

			const [record] = await db
				.insert(attendanceRecords)
				.values({
					sessionId: session.id,
					studentId: student.id,
					status: "hadir",
					notes: body.notes
						? String(body.notes)
						: "Presensi selfie piket via web",
					selfieUrl,
					latitude,
					longitude,
					gpsAccuracy: accuracy,
					locationName,
					distanceFromCheckpoint: distance,
					checkinMethod: "self_selfie",
					isWithinRadius: isWithin,
					selfieTakenAt: new Date(),
					verificationStatus,
					recordedBy: user.id,
				})
				.returning();

			if (isFlagged) {
				await db.insert(selfieFraudFlags).values({
					attendanceType: "piket",
					attendanceRecordId: record.id,
					studentId: student.id,
					flagReason: spoofRisk.reason || "gps_spoofing_suspected",
					flagDetail: {
						distanceFromCheckpoint: distance,
						radiusMeters: checkpoint.radiusMeters,
						coordinates: { latitude, longitude },
					},
				});
			}

			await syncAttendanceAggregate(student.id);
			await cacheInvalidatePattern("cache:attendance:*");

			return {
				success: true,
				message: isFlagged
					? `Presensi piket diterima (${distance}m dari lokasi piket). Menunggu verifikasi staf karena akurasi GPS mencurigakan.`
					: `Presensi piket berhasil dicatat hadir pukul ${timeStr} WIB.`,
				data: { record, distance, isWithinRadius: isWithin, locationName },
			};
		},
		{
			body: t.Object({
				photo: t.File(),
				latitude: t.Numeric(),
				longitude: t.Numeric(),
				accuracy: t.Optional(t.Numeric()),
				dutyScheduleId: t.Optional(t.Numeric()),
				clientTimestamp: t.Optional(t.Numeric()),
				notes: t.Optional(t.String()),
			}),
		},
	)

	// =========================================================================
	// 4. ODS SELFIE CHECK-IN
	// =========================================================================
	.post(
		"/ods/selfie-checkin",
		async ({ body, user, set }) => {
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized." };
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
				return { success: false, message: "Profil mahasiswa tidak ditemukan." };
			}

			const { dateStr, timeStr } = getWIBDateTime();

			// Cek duplikasi record ODS hari ini
			const existingRecord = await db.query.odsAttendanceRecords.findFirst({
				where: and(
					eq(odsAttendanceRecords.studentId, student.id),
					eq(odsAttendanceRecords.date, dateStr),
				),
			});

			if (existingRecord) {
				set.status = 409;
				return {
					success: false,
					message: `Anda sudah melakukan presensi ODS untuk hari ini (${dateStr}).`,
					data: existingRecord,
				};
			}

			const photo = body.photo as File;
			if (!photo || !photo.size) {
				set.status = 400;
				return { success: false, message: "Foto selfie wajib dilampirkan." };
			}

			const latitude = parseFloat(String(body.latitude));
			const longitude = parseFloat(String(body.longitude));
			const accuracy = parseFloat(String(body.accuracy || "10"));

			const checkpoint = await getCheckpointForSession("ods", student.cohort);
			const distance = calculateDistanceMeters(
				latitude,
				longitude,
				checkpoint.latitude,
				checkpoint.longitude,
			);
			const isWithin = distance <= checkpoint.radiusMeters;

			// Validasi Geofencing: Mahasiswa wajib berada di dalam radius kampus
			if (!isWithin) {
				set.status = 400;
				return {
					success: false,
					message: `Presensi gagal: Posisi perangkat Anda berada di luar radius kampus (${distance} meter dari kampus, batas maksimal ${checkpoint.radiusMeters} meter). Presensi wajib dilakukan di lingkungan Kampus Nusadaya Academy Bandar Lampung (${checkpoint.label}).`,
					distance,
					radiusMeters: checkpoint.radiusMeters,
					checkpointLabel: checkpoint.label,
				};
			}

			const spoofRisk = detectGpsSpoofingRisk(accuracy, latitude, longitude);
			const isFlagged = spoofRisk.isSuspicious;
			const verificationStatus = isFlagged ? "pending_review" : "auto_approved";

			const locationName = await reverseGeocode(latitude, longitude);

			let selfieUrl = "";
			try {
				const uploadResult = await fileService.uploadFile({
					file: photo,
					studentId: student.id,
					category: "selfie_absen",
					panel: "kehadiran",
					documentKey: `ods_${dateStr}_${Date.now()}`,
					uploadedBy: user.id,
					visibility: "private",
				});
				selfieUrl = `/files/${uploadResult.id}/download`;
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: `Gagal upload foto: ${err?.message}`,
				};
			}

			const [record] = await db
				.insert(odsAttendanceRecords)
				.values({
					studentId: student.id,
					date: dateStr,
					status: "hadir",
					notes: body.notes
						? String(body.notes)
						: "Presensi selfie ODS via web",
					selfieUrl,
					latitude,
					longitude,
					gpsAccuracy: accuracy,
					locationName,
					distanceFromCheckpoint: distance,
					checkinMethod: "self_selfie",
					isWithinRadius: isWithin,
					selfieTakenAt: new Date(),
					verificationStatus,
					recordedBy: user.id,
				})
				.returning();

			if (isFlagged) {
				await db.insert(selfieFraudFlags).values({
					attendanceType: "ods",
					attendanceRecordId: record.id,
					studentId: student.id,
					flagReason: spoofRisk.reason || "gps_spoofing_suspected",
					flagDetail: {
						distanceFromCheckpoint: distance,
						radiusMeters: checkpoint.radiusMeters,
						date: dateStr,
						coordinates: { latitude, longitude },
					},
				});
			}

			await syncAttendanceAggregate(student.id);
			await cacheInvalidatePattern("cache:attendance:*");

			return {
				success: true,
				message: isFlagged
					? `Presensi ODS diterima (${distance}m dari checkpoint). Menunggu verifikasi staf karena akurasi GPS mencurigakan.`
					: `Presensi ODS berhasil dicatat hadir pukul ${timeStr} WIB.`,
				data: { record, distance, isWithinRadius: isWithin, locationName },
			};
		},
		{
			body: t.Object({
				photo: t.File(),
				latitude: t.Numeric(),
				longitude: t.Numeric(),
				accuracy: t.Optional(t.Numeric()),
				clientTimestamp: t.Optional(t.Numeric()),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.use(selfieStaffRoutes);
