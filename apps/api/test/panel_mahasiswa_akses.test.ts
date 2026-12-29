/**
 * Rombak Panel Mahasiswa (8 Des 2026) — Fase 0 keamanan + jalur baru.
 * - /attendance wajib login; mahasiswa hanya jalur miliknya.
 * - Jadwal semua angkatan hanya untuk staf; mahasiswa memakai /mahasiswa/jadwal.
 * - Absen selfie kuliah hanya untuk peserta kelas (dari KRS).
 * Hanya membaca DB lokal; tidak ada data yang ditulis.
 */
import { describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, isNotNull } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { classSchedules, courseEnrollments, students } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import {
	isClassForStudent,
	isDutyMember,
} from "../src/modules/student-portal/own-schedule";
import { nowWib } from "../src/modules/student-portal/schedule.service";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const call = (
	token: string | null,
	method: string,
	path: string,
	body?: FormData,
) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: token ? { Authorization: `Bearer ${token}` } : {},
			body,
		}),
	);

describe("Aturan jadwal milik mahasiswa", () => {
	it("kelas terhubung MK → harus peserta; jadwal lama → cocok angkatan", () => {
		const s = { cohort: 17 };
		expect(
			isClassForStudent({ courseId: 5, cohort: 17 }, s, new Set([5])),
		).toBe(true);
		expect(
			isClassForStudent({ courseId: 5, cohort: 17 }, s, new Set([6])),
		).toBe(false);
		expect(
			isClassForStudent({ courseId: null, cohort: 17 }, s, new Set()),
		).toBe(true);
		expect(
			isClassForStudent({ courseId: null, cohort: 16 }, s, new Set()),
		).toBe(false);
	});
	it("anggota piket dibaca dari members[].id (format data nyata)", () => {
		expect(isDutyMember([{ id: 3 }, { id: 7, nim: "x", name: "y" }], 7)).toBe(
			true,
		);
		expect(isDutyMember([{ id: 3 }], 7)).toBe(false);
		expect(isDutyMember([{ studentId: "7" }], 7)).toBe(true);
		expect(isDutyMember(null, 7)).toBe(false);
	});
	it("tanggal & hari WIB", () => {
		// 8 Des 2026 20:00 UTC = 9 Des 2026 03:00 WIB (Rabu)
		const w = nowWib(new Date("2026-12-08T20:00:00Z"));
		expect(w).toEqual({ date: "2026-12-09", time: "03:00", day: "Rabu" });
	});
});

describe("Hak akses jadwal & absensi", () => {
	it("tanpa login ditolak; mahasiswa hanya jalur miliknya; staf tetap bisa", async () => {
		const own = (await db.query.students.findFirst({
			where: isNotNull(students.studentUserId),
		}))!;
		const mhs = await tokenFor("mahasiswa", own.studentUserId!);
		const akd = await tokenFor("akademik", 36);

		expect(
			(await call(null, "GET", `/attendance/mahasiswa/${own.id}/ods`)).status,
		).toBe(401);
		expect(
			(await call(mhs, "GET", `/attendance/mahasiswa/${own.id}/ods`)).status,
		).toBe(403);
		expect((await call(mhs, "GET", "/attendance/sessions")).status).toBe(403);
		expect((await call(akd, "GET", "/attendance/sessions")).status).toBe(200);

		expect((await call(mhs, "GET", "/scheduling/class-schedules")).status).toBe(
			403,
		);
		expect((await call(mhs, "GET", "/scheduling/duty-schedules")).status).toBe(
			403,
		);
		// Garis miring di akhir tidak boleh melewati penjaga.
		expect(
			(await call(mhs, "GET", "/scheduling/class-schedules/")).status,
		).toBe(403);
		expect((await call(akd, "GET", "/scheduling/class-schedules")).status).toBe(
			200,
		);
		expect((await call(mhs, "GET", "/scheduling/announcements")).status).toBe(
			200,
		);

		for (const p of [
			"/mahasiswa/beranda",
			"/mahasiswa/jadwal",
			"/mahasiswa/kehadiran",
		]) {
			expect((await call(mhs, "GET", p)).status).toBe(200);
			expect((await call(akd, "GET", p)).status).toBe(403);
			expect((await call(null, "GET", p)).status).toBe(401);
		}
	});

	it("jadwal mahasiswa hanya kelas yang ia ikuti", async () => {
		const enr = (
			await db
				.select({ studentId: courseEnrollments.studentId })
				.from(courseEnrollments)
				.innerJoin(
					classSchedules,
					eq(classSchedules.courseId, courseEnrollments.courseId),
				)
				.where(eq(courseEnrollments.status, "aktif"))
				.limit(1)
		)[0];
		if (!enr) return; // DB lokal tanpa kelas terjadwal: lewati
		const st = (await db.query.students.findFirst({
			where: and(
				eq(students.id, enr.studentId),
				isNotNull(students.studentUserId),
			),
		}))!;
		const res = await call(
			await tokenFor("mahasiswa", st.studentUserId!),
			"GET",
			"/mahasiswa/jadwal",
		);
		const body = (await res.json()) as any;
		const mine = new Set(
			(
				await db.query.courseEnrollments.findMany({
					where: and(
						eq(courseEnrollments.studentId, st.id),
						eq(courseEnrollments.status, "aktif"),
					),
				})
			).map((e) => e.courseId),
		);
		for (const item of body.data.items.filter((i: any) => i.type === "kelas")) {
			const cs = await db.query.classSchedules.findFirst({
				where: eq(classSchedules.id, item.scheduleId),
			});
			expect(
				cs!.courseId ? mine.has(cs!.courseId) : cs!.cohort === st.cohort,
			).toBe(true);
		}
	});

	it("absen selfie kuliah ditolak untuk bukan peserta kelas", async () => {
		const sched = await db.query.classSchedules.findFirst({
			where: isNotNull(classSchedules.courseId),
		});
		if (!sched) return;
		const outsider = (
			await db
				.select({ userId: students.studentUserId, id: students.id })
				.from(students)
				.where(isNotNull(students.studentUserId))
		).find(Boolean);
		const enrolled = await db.query.courseEnrollments.findFirst({
			where: and(
				eq(courseEnrollments.courseId, sched.courseId!),
				eq(courseEnrollments.studentId, outsider!.id),
				eq(courseEnrollments.status, "aktif"),
			),
		});
		if (enrolled) return; // kebetulan peserta: skenario tidak berlaku
		const form = new FormData();
		form.append("scheduleId", String(sched.id));
		form.append("latitude", "0");
		form.append("longitude", "0");
		form.append(
			"photo",
			new File([new Uint8Array([0xff, 0xd8, 0xff])], "x.jpg", {
				type: "image/jpeg",
			}),
		);
		const res = await call(
			await tokenFor("mahasiswa", outsider!.userId!),
			"POST",
			"/attendance/kuliah/selfie-checkin",
			form,
		);
		expect(res.status).toBe(403);
		expect(((await res.json()) as any).code).toBe("NOT_CLASS_PARTICIPANT");
	});
});
