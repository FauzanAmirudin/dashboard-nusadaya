/**
 * Presensi kuliah tanpa foto/GPS: pilih status. Hadir langsung tercatat,
 * sakit/izin menunggu verifikasi dan belum dihitung di rekap.
 * Memakai mahasiswa 260001 dan jadwal sementara; data dipulihkan.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	attendanceRecords,
	attendanceSessions,
	classSchedules,
	students,
} from "../src/db/schema";
import { redis } from "../src/lib/redis";
import { JWT_SECRET } from "../src/middleware/auth";
import { nowWib } from "../src/modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "../src/routes/attendance";

const student = await db.query.students.findFirst({
	where: eq(students.nim, "260001"),
});
const sid = student?.id ?? 0;
const clearLimit = () => redis.del(`rl:status:status:kuliah:${sid}`);
await clearLimit();
let scheduleId = 0;
let otherId = 0;
let thirdId = 0;

async function post(body: unknown) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({
				id: student?.studentUserId,
				username: "260001",
				role: "mahasiswa",
				roles: ["mahasiswa"],
			}),
		);
	const token = await (
		await signer.handle(new Request("http://localhost/t"))
	).text();
	return app.handle(
		new Request("http://localhost/attendance/kuliah/status-checkin", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		}),
	);
}

afterAll(async () => {
	const ids = [scheduleId, otherId, thirdId].filter(Boolean);
	if (ids.length) {
		const ses = await db
			.select()
			.from(attendanceSessions)
			.where(inArray(attendanceSessions.classScheduleId, ids));
		for (const s of ses)
			await db
				.delete(attendanceRecords)
				.where(eq(attendanceRecords.sessionId, s.id));
		await db
			.delete(attendanceSessions)
			.where(inArray(attendanceSessions.classScheduleId, ids));
		await db.delete(classSchedules).where(inArray(classSchedules.id, ids));
	}
	await clearLimit();
	await syncAttendanceAggregate(sid);
});

describe("presensi kuliah via status", () => {
	it("menyiapkan jadwal uji (hari ini & bukan hari ini)", async () => {
		const { day } = nowWib();
		const days = [
			"Minggu",
			"Senin",
			"Selasa",
			"Rabu",
			"Kamis",
			"Jumat",
			"Sabtu",
		];
		const other = days[(days.indexOf(day) + 3) % 7];
		const base = {
			cohort: student!.cohort,
			subject: "UJI STATUS",
			room: "R-UJI",
			startTime: "08:00",
			endTime: "09:00",
		} as never;
		const [a] = await db
			.insert(classSchedules)
			.values({ ...(base as object), dayOfWeek: day } as never)
			.returning();
		const [b] = await db
			.insert(classSchedules)
			.values({ ...(base as object), dayOfWeek: other } as never)
			.returning();
		scheduleId = a.id;
		otherId = b.id;
		expect(scheduleId).toBeGreaterThan(0);
	});

	it("hadir langsung tercatat, kirim ulang ditolak", async () => {
		const r = await post({ scheduleId, status: "hadir" });
		expect(r.status).toBe(200);
		const rec = (
			await db
				.select()
				.from(attendanceRecords)
				.where(eq(attendanceRecords.studentId, sid))
		).find((x) => x.checkinMethod === "self_manual");
		expect(rec?.verificationStatus).toBe("auto_approved");
		expect(rec?.selfieUrl).toBeNull();
		expect((await post({ scheduleId, status: "hadir" })).status).toBe(409);
	});

	it("sakit menunggu verifikasi", async () => {
		const { day } = nowWib();
		const [c] = await db
			.insert(classSchedules)
			.values({
				cohort: student!.cohort,
				subject: "UJI STATUS 2",
				room: "R-UJI",
				startTime: "10:00",
				endTime: "11:00",
				dayOfWeek: day,
			} as never)
			.returning();
		thirdId = c.id;
		expect(
			(await post({ scheduleId: thirdId, status: "sakit", notes: "Demam" }))
				.status,
		).toBe(200);
		const ses = await db.query.attendanceSessions.findFirst({
			where: eq(attendanceSessions.classScheduleId, thirdId),
		});
		const rec = await db.query.attendanceRecords.findFirst({
			where: eq(attendanceRecords.sessionId, ses!.id),
		});
		expect(rec?.status).toBe("sakit");
		expect(rec?.verificationStatus).toBe("pending_review");
	});

	it("menolak status yang tidak dikenal", async () => {
		expect((await post({ scheduleId, status: "bolos" })).status).toBe(400);
	});

	it("menolak jadwal bukan hari ini", async () => {
		expect((await post({ scheduleId: otherId, status: "hadir" })).status).toBe(
			400,
		);
	});
});
