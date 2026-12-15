/**
 * Presensi piket tanpa foto: pilih status, hanya anggota, hanya hari & jam piket,
 * dan pengisian otomatis Tanpa Keterangan. Memakai mahasiswa 260001; data dipulihkan.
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
	dutySchedules,
	students,
} from "../src/db/schema";
import { redis } from "../src/lib/redis";
import { JWT_SECRET } from "../src/middleware/auth";
import { fillAbsentForEndedDuties } from "../src/modules/attendance/auto-absent.service";
import { nowWib } from "../src/modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "../src/routes/attendance";

const student = await db.query.students.findFirst({
	where: eq(students.nim, "260001"),
});
const sid = student?.id ?? 0;
const clearLimit = () => redis.del(`rl:status:status:piket:${sid}`);
await clearLimit();
const created: number[] = [];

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
		new Request("http://localhost/attendance/piket/status-checkin", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		}),
	);
}

const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
async function duty(over: Record<string, unknown>) {
	const [d] = await db
		.insert(dutySchedules)
		.values({
			cohort: student!.cohort,
			groupName: "UJI PIKET",
			members: [{ id: sid, nim: "260001", name: "Uji" }],
			room: "R-UJI",
			dayOfWeek: nowWib().day,
			startTime: "00:00",
			endTime: "23:59",
			...over,
		} as never)
		.returning();
	created.push(d.id);
	return d.id;
}

afterAll(async () => {
	if (created.length) {
		const ses = await db
			.select()
			.from(attendanceSessions)
			.where(inArray(attendanceSessions.dutyScheduleId, created));
		for (const s of ses)
			await db
				.delete(attendanceRecords)
				.where(eq(attendanceRecords.sessionId, s.id));
		await db
			.delete(attendanceSessions)
			.where(inArray(attendanceSessions.dutyScheduleId, created));
		await db.delete(dutySchedules).where(inArray(dutySchedules.id, created));
	}
	await clearLimit();
	await syncAttendanceAggregate(sid);
});

describe("presensi piket via status", () => {
	it("hadir tercatat, kirim ulang 409", async () => {
		const id = await duty({});
		const r = await post({ dutyScheduleId: id, status: "hadir" });
		expect(r.status).toBe(200);
		expect((await post({ dutyScheduleId: id, status: "hadir" })).status).toBe(
			409,
		);
	});

	it("sakit menunggu verifikasi", async () => {
		const id = await duty({ groupName: "UJI PIKET 2" });
		expect((await post({ dutyScheduleId: id, status: "sakit" })).status).toBe(
			200,
		);
		const [rec] = await db
			.select()
			.from(attendanceRecords)
			.innerJoin(
				attendanceSessions,
				eq(attendanceSessions.id, attendanceRecords.sessionId),
			)
			.where(eq(attendanceSessions.dutyScheduleId, id));
		expect(rec.attendance_records.verificationStatus).toBe("pending_review");
	});

	it("bukan anggota ditolak 403", async () => {
		const id = await duty({ groupName: "BUKAN ANGGOTA", members: [] });
		expect((await post({ dutyScheduleId: id, status: "hadir" })).status).toBe(
			403,
		);
	});

	it("bukan hari piket ditolak 400", async () => {
		const other = days[(days.indexOf(nowWib().day) + 3) % 7];
		const id = await duty({ groupName: "HARI LAIN", dayOfWeek: other });
		expect((await post({ dutyScheduleId: id, status: "hadir" })).status).toBe(
			400,
		);
	});

	it("jam sudah ditutup ditolak 400, lalu diisi Tanpa Keterangan otomatis", async () => {
		const { time } = nowWib();
		if (time < "02:00") return; // jendela uji tidak berlaku tepat setelah tengah malam
		const id = await duty({
			groupName: "SUDAH TUTUP",
			startTime: "00:00",
			endTime: "00:30",
		});
		expect((await post({ dutyScheduleId: id, status: "hadir" })).status).toBe(
			400,
		);
		await fillAbsentForEndedDuties();
		const recs = await db
			.select()
			.from(attendanceRecords)
			.innerJoin(
				attendanceSessions,
				eq(attendanceSessions.id, attendanceRecords.sessionId),
			)
			.where(eq(attendanceSessions.dutyScheduleId, id));
		expect(recs.length).toBe(1);
		expect(recs[0].attendance_records.status).toBe("alpha");
		expect(recs[0].attendance_records.checkinMethod).toBe("auto_absent");
	});
});
