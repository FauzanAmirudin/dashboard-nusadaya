/**
 * Kuliah yang sudah selesai: peserta yang belum mengisi otomatis "Tanpa
 * Keterangan" (alpha). Dosen pengampu memeriksa: Sesuai / Tidak sesuai.
 * Memakai jadwal sementara untuk angkatan 17; data dipulihkan.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	attendanceRecords,
	attendanceSessions,
	classSchedules,
	notifications,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fillAbsentForEndedClasses } from "../src/modules/attendance/auto-absent.service";
import { nowWib } from "../src/modules/student-portal/schedule.service";
import { syncAttendanceAggregate } from "../src/routes/attendance";

const started = new Date(Date.now() - 1000);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "260001"),
});
const sid = student?.id ?? 0;
const dosen = await db.query.users.findFirst({
	where: eq(users.role, "dosen"),
});
const outsider = await db.query.users.findFirst({
	where: eq(users.role, "finance"),
});
let schedId = 0;
// Jam tetap: kelas 00:01 + masa tunggu 60 menit belum lewat bila tes berjalan dini hari.
const siang = new Date(`${nowWib().date}T12:00:00+07:00`);

async function call(
	u: { id: number } | undefined,
	role: string,
	recId: number,
	body: unknown,
) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id: u?.id, username: `${role}_uji`, role, roles: [role] }),
		);
	const token = await (
		await signer.handle(new Request("http://localhost/t"))
	).text();
	return app.handle(
		new Request(`http://localhost/attendance/kuliah/records/${recId}/cek`, {
			method: "PATCH",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		}),
	);
}

afterAll(async () => {
	const touched = new Set<number>();
	if (schedId) {
		const ses = await db
			.select()
			.from(attendanceSessions)
			.where(eq(attendanceSessions.classScheduleId, schedId));
		for (const s of ses) {
			for (const r of await db
				.select()
				.from(attendanceRecords)
				.where(eq(attendanceRecords.sessionId, s.id)))
				touched.add(r.studentId);
		}
		for (const s of ses)
			await db
				.delete(attendanceRecords)
				.where(eq(attendanceRecords.sessionId, s.id));
		await db
			.delete(attendanceSessions)
			.where(eq(attendanceSessions.classScheduleId, schedId));
		await db.delete(classSchedules).where(eq(classSchedules.id, schedId));
	}
	await db
		.delete(notifications)
		.where(and(eq(notifications.userId, student?.studentUserId ?? 0)));
	touched.add(sid);
	for (const id of touched) await syncAttendanceAggregate(id);
	void started;
});

describe("auto Tanpa Keterangan + cek dosen", () => {
	it("mengisi alpha otomatis untuk yang belum mengisi", async () => {
		const [s] = await db
			.insert(classSchedules)
			.values({
				cohort: student!.cohort,
				subject: "UJI AUTO",
				room: "R-UJI",
				startTime: "00:00",
				endTime: "00:01",
				dayOfWeek: nowWib().day,
				dosenId: dosen?.id,
			} as never)
			.returning();
		schedId = s.id;
		const r = await fillAbsentForEndedClasses(siang, {
			scheduleId: schedId,
		});
		expect(r.filled).toBeGreaterThan(0);
		const again = await fillAbsentForEndedClasses(siang, {
			scheduleId: schedId,
		});
		expect(again.filled).toBe(0); // idempoten
		const ses = await db.query.attendanceSessions.findFirst({
			where: eq(attendanceSessions.classScheduleId, schedId),
		});
		const rec = await db.query.attendanceRecords.findFirst({
			where: and(
				eq(attendanceRecords.sessionId, ses!.id),
				eq(attendanceRecords.studentId, sid),
			),
		});
		expect(rec?.status).toBe("alpha");
		expect(rec?.checkinMethod).toBe("auto_absent");
	});

	it("dosen pengampu: tidak sesuai -> alpha; bukan pengampu ditolak", async () => {
		const ses = await db.query.attendanceSessions.findFirst({
			where: eq(attendanceSessions.classScheduleId, schedId),
		});
		const rec = await db.query.attendanceRecords.findFirst({
			where: and(
				eq(attendanceRecords.sessionId, ses!.id),
				eq(attendanceRecords.studentId, sid),
			),
		});
		await db
			.update(attendanceRecords)
			.set({ status: "hadir", checkinMethod: "self_manual" })
			.where(eq(attendanceRecords.id, rec!.id));
		expect(
			(await call(outsider, "finance", rec!.id, { sesuai: false })).status,
		).toBe(403);
		expect((await call(dosen, "dosen", rec!.id, { sesuai: true })).status).toBe(
			200,
		);
		expect(
			(
				await db.query.attendanceRecords.findFirst({
					where: eq(attendanceRecords.id, rec!.id),
				})
			)?.status,
		).toBe("hadir");
		expect(
			(
				await call(dosen, "dosen", rec!.id, {
					sesuai: false,
					note: "Tidak ada di kelas",
				})
			).status,
		).toBe(200);
		expect(
			(
				await db.query.attendanceRecords.findFirst({
					where: eq(attendanceRecords.id, rec!.id),
				})
			)?.status,
		).toBe("alpha");
	});
});
