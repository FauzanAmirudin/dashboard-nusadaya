import { and, asc, desc, eq, ne, not, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	announcements,
	classSchedules,
	dutyAreas,
	dutySchedules,
	practicumSchedules,
	users,
} from "../db/schema";
import { requireRoleForWrites } from "../middleware/rbac";

// Helper for time overlap checking (HH:MM format)
function isTimeOverlap(
	start1: string,
	end1: string,
	start2: string,
	end2: string,
) {
	return start1 < end2 && end1 > start2;
}

export const schedulingRoutes = new Elysia({ prefix: "/scheduling" })
	.use(requireRoleForWrites(["superadmin", "akademik"]))
	.derive((context) => {
		const user = (context as any).user;
		return { user };
	})

	// =========================================================================
	// CLASS SCHEDULES
	// =========================================================================
	.get("/class-schedules", async ({ query }) => {
		const { cohort, dayOfWeek, calendarId, rombel } = query;

		const conditions = [];
		if (cohort)
			conditions.push(
				eq(classSchedules.cohort, parseInt(cohort as string, 10)),
			);
		if (dayOfWeek)
			conditions.push(eq(classSchedules.dayOfWeek, dayOfWeek as string));
		if (calendarId)
			conditions.push(
				eq(classSchedules.calendarId, parseInt(calendarId as string, 10)),
			);
		if (rombel && rombel !== "all")
			conditions.push(eq(classSchedules.rombel, rombel as string));

		const data = await db.query.classSchedules.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			with: {
				dosen: {
					columns: { id: true, fullName: true },
				},
				dosenPendamping: {
					columns: { id: true, fullName: true },
				},
			},
			orderBy: [asc(classSchedules.dayOfWeek), asc(classSchedules.startTime)],
		});

		return { success: true, data };
	})
	.post(
		"/class-schedules",
		async ({ body, set }) => {
			const payload = body as any;
			const targetRombel = (payload.rombel || "Kelas A").trim();
			const targetRoom = (payload.room || "").trim();

			const cleanDosenPendampingId =
				payload.dosenPendampingId &&
				payload.dosenPendampingId !== 0 &&
				payload.dosenPendampingId !== "none"
					? Number(payload.dosenPendampingId)
					: null;

			if (
				cleanDosenPendampingId &&
				payload.dosenId &&
				cleanDosenPendampingId === Number(payload.dosenId)
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Dosen pendamping tidak boleh sama dengan dosen pengampu utama.",
				};
			}

			// Conflict Validation
			const existingClass = await db.query.classSchedules.findMany({
				where: eq(classSchedules.dayOfWeek, payload.dayOfWeek),
			});
			const existingPracticum = await db.query.practicumSchedules.findMany({
				where: eq(practicumSchedules.dayOfWeek, payload.dayOfWeek),
			});
			const existingDuty = await db.query.dutySchedules.findMany({
				where: eq(dutySchedules.dayOfWeek, payload.dayOfWeek),
			});

			// 1. Check Room Conflict
			const allRoomSchedules = [
				...existingClass,
				...existingPracticum,
				...existingDuty,
			].filter(
				(s) =>
					s.room?.trim().toLowerCase() === targetRoom.toLowerCase() &&
					(!payload.sessionDate ||
						!s.sessionDate ||
						payload.sessionDate === s.sessionDate),
			);

			for (const s of allRoomSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(
						payload.startTime,
						payload.endTime,
						s.startTime,
						s.endTime,
					)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Ruangan: Ruang '${targetRoom}' sudah terpakai pada rentang waktu ini.`,
					};
				}
			}

			// 2. Check Dosen Utama Conflict (both as primary or companion in other schedules)
			if (payload.dosenId) {
				const allDosenSchedules = [
					...existingClass,
					...existingPracticum,
				].filter(
					(s) =>
						(s.dosenId === payload.dosenId ||
							s.dosenPendampingId === payload.dosenId) &&
						(!payload.sessionDate ||
							!s.sessionDate ||
							payload.sessionDate === s.sessionDate),
				);

				for (const s of allDosenSchedules) {
					if (
						s.startTime &&
						s.endTime &&
						isTimeOverlap(
							payload.startTime,
							payload.endTime,
							s.startTime,
							s.endTime,
						)
					) {
						set.status = 400;
						return {
							success: false,
							message: `Konflik Dosen: Dosen pengampu utama sudah memiliki jadwal mengajar pada rentang waktu ini.`,
						};
					}
				}
			}

			// 2b. Check Dosen Pendamping Conflict (Layer 4)
			if (cleanDosenPendampingId) {
				const allCompanionSchedules = [
					...existingClass,
					...existingPracticum,
				].filter(
					(s) =>
						(s.dosenId === cleanDosenPendampingId ||
							s.dosenPendampingId === cleanDosenPendampingId) &&
						(!payload.sessionDate ||
							!s.sessionDate ||
							payload.sessionDate === s.sessionDate),
				);

				for (const s of allCompanionSchedules) {
					if (
						s.startTime &&
						s.endTime &&
						isTimeOverlap(
							payload.startTime,
							payload.endTime,
							s.startTime,
							s.endTime,
						)
					) {
						set.status = 400;
						return {
							success: false,
							message: `Konflik Dosen Pendamping: Dosen pendamping sudah memiliki jadwal mengajar pada rentang waktu ini.`,
						};
					}
				}
			}

			// 3. Check Rombel / Student Conflict
			const cohortNum = parseInt(payload.cohort, 10);
			const allCohortSchedules = [
				...existingClass,
				...existingPracticum,
			].filter(
				(s) =>
					s.cohort === cohortNum &&
					s.rombel &&
					(s.rombel.trim().toLowerCase() === targetRombel.toLowerCase() ||
						s.rombel.trim().toLowerCase() === "gabungan" ||
						targetRombel.toLowerCase() === "gabungan") &&
					(!payload.sessionDate ||
						!s.sessionDate ||
						payload.sessionDate === s.sessionDate),
			);

			for (const s of allCohortSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(
						payload.startTime,
						payload.endTime,
						s.startTime,
						s.endTime,
					)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Jadwal Rombel: Angkatan ${cohortNum} (${targetRombel}) sudah memiliki perkuliahan '${s.subject}' pada rentang waktu ini.`,
					};
				}
			}

			const result = await db
				.insert(classSchedules)
				.values({
					subject: payload.subject,
					dosenId: payload.dosenId,
					dosenPendampingId: cleanDosenPendampingId,
					cohort: cohortNum,
					rombel: targetRombel,
					room: targetRoom,
					dayOfWeek: payload.dayOfWeek,
					sessionDate: payload.sessionDate || null,
					startTime: payload.startTime,
					endTime: payload.endTime,
					calendarId: payload.calendarId
						? parseInt(payload.calendarId, 10)
						: null,
					notes: payload.notes || null,
				})
				.returning();

			return { success: true, data: result[0] };
		},
		{
			body: t.Object({
				subject: t.String(),
				dosenId: t.Optional(t.Number()),
				dosenPendampingId: t.Optional(t.Union([t.Number(), t.Null()])),
				cohort: t.Union([t.String(), t.Number()]),
				rombel: t.Optional(t.String()),
				room: t.String(),
				dayOfWeek: t.String(),
				sessionDate: t.Optional(t.String()),
				startTime: t.String(),
				endTime: t.String(),
				calendarId: t.Optional(t.Union([t.String(), t.Number()])),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.patch("/class-schedules/:id", async ({ params, body, set }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const current = await db.query.classSchedules.findFirst({
			where: eq(classSchedules.id, id),
		});
		if (!current) {
			set.status = 404;
			return { success: false, message: "Jadwal kelas tidak ditemukan" };
		}

		const dayOfWeek = payload.dayOfWeek ?? current.dayOfWeek;
		const startTime = payload.startTime ?? current.startTime;
		const endTime = payload.endTime ?? current.endTime;
		const room = (payload.room ?? current.room).trim();
		const dosenId =
			payload.dosenId !== undefined ? payload.dosenId : current.dosenId;

		let newDosenPendampingId = current.dosenPendampingId;
		if (payload.dosenPendampingId !== undefined) {
			newDosenPendampingId =
				payload.dosenPendampingId &&
				payload.dosenPendampingId !== 0 &&
				payload.dosenPendampingId !== "none"
					? Number(payload.dosenPendampingId)
					: null;
		}

		if (newDosenPendampingId && dosenId && newDosenPendampingId === dosenId) {
			set.status = 400;
			return {
				success: false,
				message:
					"Dosen pendamping tidak boleh sama dengan dosen pengampu utama.",
			};
		}

		const cohort =
			payload.cohort !== undefined
				? parseInt(payload.cohort, 10)
				: current.cohort;
		const rombel = (payload.rombel ?? current.rombel ?? "Kelas A").trim();
		const sessionDate =
			payload.sessionDate !== undefined
				? payload.sessionDate
				: current.sessionDate;

		// Conflict Validation (excluding self)
		const existingClass = await db.query.classSchedules.findMany({
			where: and(
				eq(classSchedules.dayOfWeek, dayOfWeek),
				not(eq(classSchedules.id, id)),
			),
		});
		const existingPracticum = await db.query.practicumSchedules.findMany({
			where: eq(practicumSchedules.dayOfWeek, dayOfWeek),
		});
		const existingDuty = await db.query.dutySchedules.findMany({
			where: eq(dutySchedules.dayOfWeek, dayOfWeek),
		});

		// 1. Room conflict
		const allRoomSchedules = [
			...existingClass,
			...existingPracticum,
			...existingDuty,
		].filter(
			(s) =>
				s.room?.trim().toLowerCase() === room.toLowerCase() &&
				(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
		);
		for (const s of allRoomSchedules) {
			if (
				s.startTime &&
				s.endTime &&
				isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
			) {
				set.status = 400;
				return {
					success: false,
					message: `Konflik Ruangan: Ruang '${room}' sudah terpakai pada rentang waktu ini.`,
				};
			}
		}

		// 2. Dosen Utama conflict
		if (dosenId) {
			const allDosenSchedules = [...existingClass, ...existingPracticum].filter(
				(s) =>
					(s.dosenId === dosenId || s.dosenPendampingId === dosenId) &&
					(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
			);
			for (const s of allDosenSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Dosen: Dosen pengampu sudah memiliki jadwal mengajar pada rentang waktu ini.`,
					};
				}
			}
		}

		// 2b. Dosen Pendamping conflict (Layer 4)
		if (newDosenPendampingId) {
			const allCompanionSchedules = [
				...existingClass,
				...existingPracticum,
			].filter(
				(s) =>
					(s.dosenId === newDosenPendampingId ||
						s.dosenPendampingId === newDosenPendampingId) &&
					(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
			);
			for (const s of allCompanionSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Dosen Pendamping: Dosen pendamping sudah memiliki jadwal mengajar pada rentang waktu ini.`,
					};
				}
			}
		}

		// 3. Rombel conflict
		const allCohortSchedules = [...existingClass, ...existingPracticum].filter(
			(s) =>
				s.cohort === cohort &&
				s.rombel &&
				(s.rombel.trim().toLowerCase() === rombel.toLowerCase() ||
					s.rombel.trim().toLowerCase() === "gabungan" ||
					rombel.toLowerCase() === "gabungan") &&
				(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
		);
		for (const s of allCohortSchedules) {
			if (
				s.startTime &&
				s.endTime &&
				isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
			) {
				set.status = 400;
				return {
					success: false,
					message: `Konflik Jadwal Rombel: Angkatan ${cohort} (${rombel}) sudah memiliki perkuliahan '${s.subject}' pada rentang waktu ini.`,
				};
			}
		}

		const updateData: any = { updatedAt: new Date() };
		if (payload.subject !== undefined) updateData.subject = payload.subject;
		if (payload.dosenId !== undefined) updateData.dosenId = payload.dosenId;
		if (payload.dosenPendampingId !== undefined)
			updateData.dosenPendampingId = newDosenPendampingId;
		if (payload.cohort !== undefined)
			updateData.cohort = parseInt(payload.cohort, 10);
		if (payload.rombel !== undefined) updateData.rombel = rombel;
		if (payload.room !== undefined) updateData.room = room;
		if (payload.dayOfWeek !== undefined)
			updateData.dayOfWeek = payload.dayOfWeek;
		if (payload.sessionDate !== undefined)
			updateData.sessionDate = payload.sessionDate;
		if (payload.startTime !== undefined)
			updateData.startTime = payload.startTime;
		if (payload.endTime !== undefined) updateData.endTime = payload.endTime;
		if (payload.calendarId !== undefined)
			updateData.calendarId = payload.calendarId
				? parseInt(payload.calendarId, 10)
				: null;
		if (payload.notes !== undefined) updateData.notes = payload.notes;

		const result = await db
			.update(classSchedules)
			.set(updateData)
			.where(eq(classSchedules.id, id))
			.returning();

		return { success: true, data: result[0] };
	})
	.delete("/class-schedules/:id", async ({ params }) => {
		await db
			.delete(classSchedules)
			.where(eq(classSchedules.id, parseInt(params.id, 10)));
		return { success: true };
	})

	// =========================================================================
	// PRACTICUM SCHEDULES
	// =========================================================================
	.get("/practicum-schedules", async ({ query }) => {
		const { cohort, dayOfWeek, calendarId, rombel } = query;

		const conditions = [];
		if (cohort)
			conditions.push(
				eq(practicumSchedules.cohort, parseInt(cohort as string, 10)),
			);
		if (dayOfWeek)
			conditions.push(eq(practicumSchedules.dayOfWeek, dayOfWeek as string));
		if (calendarId)
			conditions.push(
				eq(practicumSchedules.calendarId, parseInt(calendarId as string, 10)),
			);
		if (rombel && rombel !== "all")
			conditions.push(eq(practicumSchedules.rombel, rombel as string));

		const data = await db.query.practicumSchedules.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			with: {
				dosen: {
					columns: { id: true, fullName: true },
				},
				dosenPendamping: {
					columns: { id: true, fullName: true },
				},
			},
			orderBy: [
				asc(practicumSchedules.dayOfWeek),
				asc(practicumSchedules.startTime),
			],
		});

		return { success: true, data };
	})
	.post(
		"/practicum-schedules",
		async ({ body, set }) => {
			const payload = body as any;
			const targetRombel = (payload.rombel || "Kelas A").trim();
			const targetRoom = (payload.room || "").trim();

			const cleanDosenPendampingId =
				payload.dosenPendampingId &&
				payload.dosenPendampingId !== 0 &&
				payload.dosenPendampingId !== "none"
					? Number(payload.dosenPendampingId)
					: null;

			if (
				cleanDosenPendampingId &&
				payload.dosenId &&
				cleanDosenPendampingId === Number(payload.dosenId)
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Dosen pendamping tidak boleh sama dengan dosen pengampu utama.",
				};
			}

			// Conflict Validation
			const existingClass = await db.query.classSchedules.findMany({
				where: eq(classSchedules.dayOfWeek, payload.dayOfWeek),
			});
			const existingPracticum = await db.query.practicumSchedules.findMany({
				where: eq(practicumSchedules.dayOfWeek, payload.dayOfWeek),
			});
			const existingDuty = await db.query.dutySchedules.findMany({
				where: eq(dutySchedules.dayOfWeek, payload.dayOfWeek),
			});

			// 1. Room check
			const allRoomSchedules = [
				...existingClass,
				...existingPracticum,
				...existingDuty,
			].filter(
				(s) =>
					s.room?.trim().toLowerCase() === targetRoom.toLowerCase() &&
					(!payload.sessionDate ||
						!s.sessionDate ||
						payload.sessionDate === s.sessionDate),
			);
			for (const s of allRoomSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(
						payload.startTime,
						payload.endTime,
						s.startTime,
						s.endTime,
					)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Ruangan: Ruang '${targetRoom}' sudah terpakai pada rentang waktu ini.`,
					};
				}
			}

			// 2. Dosen Utama check (both as primary or companion in other schedules)
			if (payload.dosenId) {
				const allDosenSchedules = [
					...existingClass,
					...existingPracticum,
				].filter(
					(s) =>
						(s.dosenId === payload.dosenId ||
							s.dosenPendampingId === payload.dosenId) &&
						(!payload.sessionDate ||
							!s.sessionDate ||
							payload.sessionDate === s.sessionDate),
				);
				for (const s of allDosenSchedules) {
					if (
						s.startTime &&
						s.endTime &&
						isTimeOverlap(
							payload.startTime,
							payload.endTime,
							s.startTime,
							s.endTime,
						)
					) {
						set.status = 400;
						return {
							success: false,
							message: `Konflik Dosen: Dosen pengampu utama sudah memiliki jadwal mengajar pada rentang waktu ini.`,
						};
					}
				}
			}

			// 2b. Dosen Pendamping check (Layer 4)
			if (cleanDosenPendampingId) {
				const allCompanionSchedules = [
					...existingClass,
					...existingPracticum,
				].filter(
					(s) =>
						(s.dosenId === cleanDosenPendampingId ||
							s.dosenPendampingId === cleanDosenPendampingId) &&
						(!payload.sessionDate ||
							!s.sessionDate ||
							payload.sessionDate === s.sessionDate),
				);
				for (const s of allCompanionSchedules) {
					if (
						s.startTime &&
						s.endTime &&
						isTimeOverlap(
							payload.startTime,
							payload.endTime,
							s.startTime,
							s.endTime,
						)
					) {
						set.status = 400;
						return {
							success: false,
							message: `Konflik Dosen Pendamping: Dosen pendamping sudah memiliki jadwal mengajar pada rentang waktu ini.`,
						};
					}
				}
			}

			// 3. Rombel check
			const cohortNum = parseInt(payload.cohort, 10);
			const allCohortSchedules = [
				...existingClass,
				...existingPracticum,
			].filter(
				(s) =>
					s.cohort === cohortNum &&
					s.rombel &&
					(s.rombel.trim().toLowerCase() === targetRombel.toLowerCase() ||
						s.rombel.trim().toLowerCase() === "gabungan" ||
						targetRombel.toLowerCase() === "gabungan") &&
					(!payload.sessionDate ||
						!s.sessionDate ||
						payload.sessionDate === s.sessionDate),
			);

			for (const s of allCohortSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(
						payload.startTime,
						payload.endTime,
						s.startTime,
						s.endTime,
					)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Jadwal Rombel: Angkatan ${cohortNum} (${targetRombel}) sudah memiliki praktikum/kuliah '${s.subject}' pada rentang waktu ini.`,
					};
				}
			}

			const result = await db
				.insert(practicumSchedules)
				.values({
					subject: payload.subject,
					dosenId: payload.dosenId,
					dosenPendampingId: cleanDosenPendampingId,
					cohort: cohortNum,
					rombel: targetRombel,
					room: targetRoom,
					dayOfWeek: payload.dayOfWeek,
					sessionDate: payload.sessionDate || null,
					startTime: payload.startTime,
					endTime: payload.endTime,
					calendarId: payload.calendarId
						? parseInt(payload.calendarId, 10)
						: null,
					notes: payload.notes || null,
				})
				.returning();

			return { success: true, data: result[0] };
		},
		{
			body: t.Object({
				subject: t.String(),
				dosenId: t.Optional(t.Number()),
				dosenPendampingId: t.Optional(t.Union([t.Number(), t.Null()])),
				cohort: t.Union([t.String(), t.Number()]),
				rombel: t.Optional(t.String()),
				room: t.String(),
				dayOfWeek: t.String(),
				sessionDate: t.Optional(t.String()),
				startTime: t.String(),
				endTime: t.String(),
				calendarId: t.Optional(t.Union([t.String(), t.Number()])),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.patch("/practicum-schedules/:id", async ({ params, body, set }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const current = await db.query.practicumSchedules.findFirst({
			where: eq(practicumSchedules.id, id),
		});
		if (!current) {
			set.status = 404;
			return { success: false, message: "Jadwal praktikum tidak ditemukan" };
		}

		const dayOfWeek = payload.dayOfWeek ?? current.dayOfWeek;
		const startTime = payload.startTime ?? current.startTime;
		const endTime = payload.endTime ?? current.endTime;
		const room = (payload.room ?? current.room).trim();
		const dosenId =
			payload.dosenId !== undefined ? payload.dosenId : current.dosenId;

		let newDosenPendampingId = current.dosenPendampingId;
		if (payload.dosenPendampingId !== undefined) {
			newDosenPendampingId =
				payload.dosenPendampingId &&
				payload.dosenPendampingId !== 0 &&
				payload.dosenPendampingId !== "none"
					? Number(payload.dosenPendampingId)
					: null;
		}

		if (newDosenPendampingId && dosenId && newDosenPendampingId === dosenId) {
			set.status = 400;
			return {
				success: false,
				message:
					"Dosen pendamping tidak boleh sama dengan dosen pengampu utama.",
			};
		}

		const cohort =
			payload.cohort !== undefined
				? parseInt(payload.cohort, 10)
				: current.cohort;
		const rombel = (payload.rombel ?? current.rombel ?? "Kelas A").trim();
		const sessionDate =
			payload.sessionDate !== undefined
				? payload.sessionDate
				: current.sessionDate;

		// Conflict check
		const existingClass = await db.query.classSchedules.findMany({
			where: eq(classSchedules.dayOfWeek, dayOfWeek),
		});
		const existingPracticum = await db.query.practicumSchedules.findMany({
			where: and(
				eq(practicumSchedules.dayOfWeek, dayOfWeek),
				not(eq(practicumSchedules.id, id)),
			),
		});
		const existingDuty = await db.query.dutySchedules.findMany({
			where: eq(dutySchedules.dayOfWeek, dayOfWeek),
		});

		const allRoomSchedules = [
			...existingClass,
			...existingPracticum,
			...existingDuty,
		].filter(
			(s) =>
				s.room?.trim().toLowerCase() === room.toLowerCase() &&
				(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
		);
		for (const s of allRoomSchedules) {
			if (
				s.startTime &&
				s.endTime &&
				isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
			) {
				set.status = 400;
				return {
					success: false,
					message: `Konflik Ruangan: Ruang '${room}' sudah terpakai pada rentang waktu ini.`,
				};
			}
		}

		// 2. Dosen Utama conflict
		if (dosenId) {
			const allDosenSchedules = [...existingClass, ...existingPracticum].filter(
				(s) =>
					(s.dosenId === dosenId || s.dosenPendampingId === dosenId) &&
					(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
			);
			for (const s of allDosenSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Dosen: Dosen pengampu sudah memiliki jadwal mengajar pada rentang waktu ini.`,
					};
				}
			}
		}

		// 2b. Dosen Pendamping conflict (Layer 4)
		if (newDosenPendampingId) {
			const allCompanionSchedules = [
				...existingClass,
				...existingPracticum,
			].filter(
				(s) =>
					(s.dosenId === newDosenPendampingId ||
						s.dosenPendampingId === newDosenPendampingId) &&
					(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
			);
			for (const s of allCompanionSchedules) {
				if (
					s.startTime &&
					s.endTime &&
					isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
				) {
					set.status = 400;
					return {
						success: false,
						message: `Konflik Dosen Pendamping: Dosen pendamping sudah memiliki jadwal mengajar pada rentang waktu ini.`,
					};
				}
			}
		}

		const allCohortSchedules = [...existingClass, ...existingPracticum].filter(
			(s) =>
				s.cohort === cohort &&
				s.rombel &&
				(s.rombel.trim().toLowerCase() === rombel.toLowerCase() ||
					s.rombel.trim().toLowerCase() === "gabungan" ||
					rombel.toLowerCase() === "gabungan") &&
				(!sessionDate || !s.sessionDate || sessionDate === s.sessionDate),
		);
		for (const s of allCohortSchedules) {
			if (
				s.startTime &&
				s.endTime &&
				isTimeOverlap(startTime, endTime, s.startTime, s.endTime)
			) {
				set.status = 400;
				return {
					success: false,
					message: `Konflik Jadwal Rombel: Angkatan ${cohort} (${rombel}) sudah memiliki perkuliahan '${s.subject}' pada rentang waktu ini.`,
				};
			}
		}

		const updateData: any = { updatedAt: new Date() };
		if (payload.subject !== undefined) updateData.subject = payload.subject;
		if (payload.dosenId !== undefined) updateData.dosenId = payload.dosenId;
		if (payload.dosenPendampingId !== undefined)
			updateData.dosenPendampingId = newDosenPendampingId;
		if (payload.cohort !== undefined)
			updateData.cohort = parseInt(payload.cohort, 10);
		if (payload.rombel !== undefined) updateData.rombel = rombel;
		if (payload.room !== undefined) updateData.room = room;
		if (payload.dayOfWeek !== undefined)
			updateData.dayOfWeek = payload.dayOfWeek;
		if (payload.sessionDate !== undefined)
			updateData.sessionDate = payload.sessionDate;
		if (payload.startTime !== undefined)
			updateData.startTime = payload.startTime;
		if (payload.endTime !== undefined) updateData.endTime = payload.endTime;
		if (payload.calendarId !== undefined)
			updateData.calendarId = payload.calendarId
				? parseInt(payload.calendarId, 10)
				: null;
		if (payload.notes !== undefined) updateData.notes = payload.notes;

		const result = await db
			.update(practicumSchedules)
			.set(updateData)
			.where(eq(practicumSchedules.id, id))
			.returning();
		return { success: true, data: result[0] };
	})
	.delete("/practicum-schedules/:id", async ({ params }) => {
		await db
			.delete(practicumSchedules)
			.where(eq(practicumSchedules.id, parseInt(params.id, 10)));
		return { success: true };
	})

	// =========================================================================
	// DUTY SCHEDULES (PIKET)
	// =========================================================================
	// AKD-050: ruangan (kelas, lab, area piket) diatur Akademik (tulis: akademik/superadmin lewat
	// requireRoleForWrites; baca: semua pengguna login)
	.get("/duty-areas", async () => {
		const data = await db.query.dutyAreas.findMany({
			orderBy: [asc(dutyAreas.name)],
		});
		return { success: true, data };
	})
	.post(
		"/duty-areas",
		async ({ body, set }) => {
			const name = body.name.trim();
			if (!name) {
				set.status = 400;
				return { success: false, message: "Nama ruangan wajib diisi" };
			}
			const [row] = await db
				.insert(dutyAreas)
				.values({ name, kind: body.kind ?? "piket" })
				.onConflictDoNothing()
				.returning();
			if (!row) {
				set.status = 409;
				return { success: false, message: "Ruangan ini sudah ada" };
			}
			return { success: true, data: row };
		},
		{
			body: t.Object({
				name: t.String({ maxLength: 120 }),
				kind: t.Optional(
					t.Union([t.Literal("kelas"), t.Literal("lab"), t.Literal("piket")]),
				),
			}),
		},
	)
	.patch(
		"/duty-areas/:id",
		async ({ params, body, set }) => {
			const name = body.name.trim();
			if (!name) {
				set.status = 400;
				return { success: false, message: "Nama ruangan wajib diisi" };
			}
			const clash = await db.query.dutyAreas.findFirst({
				where: and(
					eq(dutyAreas.name, name),
					ne(dutyAreas.id, Number(params.id)),
				),
			});
			if (clash) {
				set.status = 409;
				return { success: false, message: "Ruangan ini sudah ada" };
			}
			const [row] = await db
				.update(dutyAreas)
				.set(body.kind ? { name, kind: body.kind } : { name })
				.where(eq(dutyAreas.id, Number(params.id)))
				.returning();
			if (!row) {
				set.status = 404;
				return { success: false, message: "Ruangan tidak ditemukan" };
			}
			return { success: true, data: row };
		},
		{
			body: t.Object({
				name: t.String({ maxLength: 120 }),
				kind: t.Optional(
					t.Union([t.Literal("kelas"), t.Literal("lab"), t.Literal("piket")]),
				),
			}),
		},
	)
	.delete("/duty-areas/:id", async ({ params }) => {
		// Jadwal lama yang memakai nama ini tetap tampil apa adanya
		await db.delete(dutyAreas).where(eq(dutyAreas.id, Number(params.id)));
		return { success: true };
	})
	.get("/duty-schedules", async ({ query }) => {
		const { cohort, dayOfWeek } = query;

		const conditions = [];
		if (cohort)
			conditions.push(eq(dutySchedules.cohort, parseInt(cohort as string, 10)));
		if (dayOfWeek)
			conditions.push(eq(dutySchedules.dayOfWeek, dayOfWeek as string));

		const data = await db.query.dutySchedules.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			orderBy: [asc(dutySchedules.dayOfWeek)],
		});

		return { success: true, data };
	})
	.post(
		"/duty-schedules",
		async ({ body, set }) => {
			const payload = body as any;

			// Room Conflict Check if startTime & endTime provided
			if (payload.startTime && payload.endTime) {
				const existingClass = await db.query.classSchedules.findMany({
					where: eq(classSchedules.dayOfWeek, payload.dayOfWeek),
				});
				const existingPracticum = await db.query.practicumSchedules.findMany({
					where: eq(practicumSchedules.dayOfWeek, payload.dayOfWeek),
				});
				const existingDuty = await db.query.dutySchedules.findMany({
					where: eq(dutySchedules.dayOfWeek, payload.dayOfWeek),
				});

				const allRoomSchedules = [
					...existingClass,
					...existingPracticum,
					...existingDuty,
				].filter(
					(s) =>
						s.room === payload.room &&
						(!payload.sessionDate ||
							!s.sessionDate ||
							payload.sessionDate === s.sessionDate),
				);
				for (const s of allRoomSchedules) {
					if (
						s.startTime &&
						s.endTime &&
						isTimeOverlap(
							payload.startTime,
							payload.endTime,
							s.startTime,
							s.endTime,
						)
					) {
						set.status = 400;
						return {
							success: false,
							message: `Konflik Ruangan: Ruang ${payload.room} sudah terpakai pada rentang waktu ini.`,
						};
					}
				}
			}

			const result = await db
				.insert(dutySchedules)
				.values({
					cohort: parseInt(payload.cohort, 10),
					groupName: payload.groupName,
					members: payload.members, // Must be JSON Array
					room: payload.room,
					dayOfWeek: payload.dayOfWeek,
					sessionDate: payload.sessionDate || null,
					startTime: payload.startTime || null,
					endTime: payload.endTime || null,
					calendarId: payload.calendarId
						? parseInt(payload.calendarId, 10)
						: null,
					notes: payload.notes || null,
				})
				.returning();

			return { success: true, data: result[0] };
		},
		{
			body: t.Object({
				cohort: t.Union([t.String(), t.Number()]),
				groupName: t.String(),
				members: t.Array(t.Any()),
				room: t.String(),
				dayOfWeek: t.String(),
				sessionDate: t.Optional(t.String()),
				startTime: t.Optional(t.String()),
				endTime: t.Optional(t.String()),
				calendarId: t.Optional(t.Union([t.String(), t.Number()])),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.patch("/duty-schedules/:id", async ({ params, body }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const updateData: any = { updatedAt: new Date() };
		if (payload.cohort !== undefined)
			updateData.cohort = parseInt(payload.cohort, 10);
		if (payload.groupName !== undefined)
			updateData.groupName = payload.groupName;
		if (payload.members !== undefined) updateData.members = payload.members;
		if (payload.room !== undefined) updateData.room = payload.room;
		if (payload.dayOfWeek !== undefined)
			updateData.dayOfWeek = payload.dayOfWeek;
		if (payload.sessionDate !== undefined)
			updateData.sessionDate = payload.sessionDate;
		if (payload.startTime !== undefined)
			updateData.startTime = payload.startTime;
		if (payload.endTime !== undefined) updateData.endTime = payload.endTime;
		if (payload.calendarId !== undefined)
			updateData.calendarId = payload.calendarId
				? parseInt(payload.calendarId, 10)
				: null;
		if (payload.notes !== undefined) updateData.notes = payload.notes;

		const result = await db
			.update(dutySchedules)
			.set(updateData)
			.where(eq(dutySchedules.id, id))
			.returning();
		return { success: true, data: result[0] };
	})
	.delete("/duty-schedules/:id", async ({ params }) => {
		await db
			.delete(dutySchedules)
			.where(eq(dutySchedules.id, parseInt(params.id, 10)));
		return { success: true };
	})

	// =========================================================================
	// ANNOUNCEMENTS
	// =========================================================================
	.get("/announcements", async ({ query }) => {
		const { targetCohort, search } = query;

		const conditions = [];
		if (targetCohort && targetCohort !== "all") {
			conditions.push(
				or(
					eq(announcements.targetCohort, parseInt(targetCohort as string, 10)),
					sql`${announcements.targetCohort} IS NULL`,
				),
			);
		}
		if (search) {
			conditions.push(sql`${announcements.title} ILIKE ${`%${search}%`}`);
		}

		const data = await db.query.announcements.findMany({
			where: conditions.length > 0 ? and(...conditions) : undefined,
			with: {
				creator: { columns: { fullName: true } },
			},
			orderBy: [desc(announcements.publishedAt), desc(announcements.createdAt)],
		});

		return { success: true, data };
	})
	.post(
		"/announcements",
		async ({ body, user }) => {
			const payload = body as any;

			const result = await db
				.insert(announcements)
				.values({
					title: payload.title,
					description: payload.description,
					targetCohort: payload.targetCohort
						? parseInt(payload.targetCohort, 10)
						: null,
					publishedAt: payload.publishedAt,
					createdBy: user.id,
				})
				.returning();

			return { success: true, data: result[0] };
		},
		{
			body: t.Object({
				title: t.String(),
				description: t.String(),
				targetCohort: t.Optional(t.Union([t.String(), t.Number()])),
				publishedAt: t.String(),
			}),
		},
	)
	.patch("/announcements/:id", async ({ params, body }) => {
		const id = parseInt(params.id, 10);
		const payload = body as any;

		const updateData: any = { updatedAt: new Date() };
		if (payload.title !== undefined) updateData.title = payload.title;
		if (payload.description !== undefined)
			updateData.description = payload.description;
		if (payload.targetCohort !== undefined)
			updateData.targetCohort = payload.targetCohort
				? parseInt(payload.targetCohort, 10)
				: null;
		if (payload.publishedAt !== undefined)
			updateData.publishedAt = payload.publishedAt;

		const result = await db
			.update(announcements)
			.set(updateData)
			.where(eq(announcements.id, id))
			.returning();
		return { success: true, data: result[0] };
	})
	.delete("/announcements/:id", async ({ params }) => {
		await db
			.delete(announcements)
			.where(eq(announcements.id, parseInt(params.id, 10)));
		return { success: true };
	});
