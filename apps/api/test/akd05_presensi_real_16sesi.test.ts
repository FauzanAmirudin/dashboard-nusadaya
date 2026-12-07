import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

/**
 * Tes ini menyiapkan datanya sendiri (dosen, mahasiswa, mata kuliah, 16
 * pertemuan) sehingga tidak bergantung pada ID data seed dan tidak mengubah
 * data mahasiswa/mata kuliah yang sudah ada. Request dikirim lewat
 * `app.handle`, tanpa server yang berjalan.
 */
const run = Date.now();
// Angkatan khusus uji agar tidak ada mata kuliah lain yang ikut terbaca
const TEST_COHORT = 9000 + (run % 900);

const sign = async (payload: Record<string, unknown>) =>
	(
		await new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) => jwt.sign(payload))
			.handle(new Request("http://localhost/s"))
	).text();

const call = async (
	method: string,
	path: string,
	token: string,
	body?: unknown,
) => {
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				...(body !== undefined ? { "Content-Type": "application/json" } : {}),
			},
			body: body !== undefined ? JSON.stringify(body) : undefined,
		}),
	);
	return { status: res.status, json: (await res.json()) as any };
};

describe("AKD-05 Presensi Sesi Kuliah & Sinkronisasi Real-Time (16 Pertemuan)", () => {
	let adminToken: string;
	let dosenToken: string;
	let testStudent: any;
	let testCourse: any;
	let meetings: any[] = [];

	beforeAll(async () => {
		const makeUser = async (role: "superadmin" | "dosen") => {
			const [user] = await db
				.insert(users)
				.values({
					username: `akd05_${role}_${run}`,
					passwordHash: "x",
					fullName: `AKD05 ${role}`,
					role,
				})
				.returning();
			return user;
		};
		const admin = await makeUser("superadmin");
		const dosen = await makeUser("dosen");
		adminToken = await sign({
			id: admin.id,
			username: admin.username,
			role: "superadmin",
			roles: ["superadmin"],
		});
		dosenToken = await sign({
			id: dosen.id,
			username: dosen.username,
			role: "dosen",
			roles: ["dosen"],
		});

		[testStudent] = await db
			.insert(students)
			.values({
				name: `Mahasiswa Presensi Uji ${run}`,
				cohort: TEST_COHORT,
				rombel: "Kelas A",
				program: "Hospitality",
				subProgram: "Taiwan-Hospitality",
			})
			.returning();

		[testCourse] = await db
			.insert(courses)
			.values({
				code: `AKD05-FO-${run}`,
				name: "Front Office (Uji)",
				sks: 2,
				// FO101 di data asli bertipe praktik (bobot nilai praktik AKD-06)
				type: "praktik",
				dosenId: dosen.id,
				cohort: TEST_COHORT,
				rombel: "Kelas A",
				peminatan: "Taiwan-Hospitality",
				semester: 1,
			})
			.returning();

		meetings = await db
			.insert(courseMeetings)
			.values(
				Array.from({ length: 16 }, (_, i) => {
					const meetingNumber = i + 1;
					const meetingType =
						meetingNumber === 8
							? ("uts" as const)
							: meetingNumber === 16
								? ("uas" as const)
								: ("regular" as const);
					return {
						courseId: testCourse.id,
						meetingNumber,
						meetingType,
						meetingLabel:
							meetingType === "uts"
								? "UTS"
								: meetingType === "uas"
									? "UAS"
									: `Pertemuan ${meetingNumber}`,
					};
				}),
			)
			.returning();
		meetings.sort((a, b) => a.meetingNumber - b.meetingNumber);
	});

	afterAll(async () => {
		const meetingIds = meetings.map((m) => m.id);
		if (meetingIds.length > 0) {
			await db
				.delete(courseMeetingAttendances)
				.where(inArray(courseMeetingAttendances.meetingId, meetingIds));
			await db
				.delete(courseMeetings)
				.where(inArray(courseMeetings.id, meetingIds));
		}
		if (testStudent) {
			await db
				.delete(courseGrades)
				.where(eq(courseGrades.studentId, testStudent.id));
		}
		if (testCourse) {
			await db.delete(courses).where(eq(courses.id, testCourse.id));
		}
		if (testStudent) {
			// Ringkasan akademik dibuat otomatis oleh endpoint presensi
			await db
				.delete(academicData)
				.where(eq(academicData.studentId, testStudent.id));
			await db.delete(students).where(eq(students.id, testStudent.id));
		}
		// Akun uji dibiarkan: audit trail presensi merujuk ke akun dosen uji
	});

	const findCourseGrade = (json: any) =>
		(json.data.grades as any[]).find((g) => g.courseId === testCourse.id);

	it("TC-AKD05-01: Jumlah pertemuan per mata kuliah harus tepat 16 sesi (tidak ada PKKMB/BC di jadwal kuliah)", async () => {
		const res = await call(
			"GET",
			`/courses/${testCourse.id}/meetings`,
			adminToken,
		);
		expect(res.status).toBe(200);
		expect(res.json.success).toBe(true);

		const data = res.json.data as any[];
		expect(data.length).toBe(16);

		// Pertemuan 1 s/d 16
		expect(data.map((m) => m.meetingNumber)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
		]);

		// Meeting 8 harus UTS, Meeting 16 harus UAS
		expect(data.find((m) => m.meetingNumber === 8).meetingType).toBe("uts");
		expect(data.find((m) => m.meetingNumber === 16).meetingType).toBe("uas");
	});

	it("TC-AKD05-02: Endpoint presensi mata kuliah mahasiswa harus menampilkan data real dan 16 sesi per mata kuliah", async () => {
		const res = await call(
			"GET",
			`/attendance/mahasiswa/${testStudent.id}/mata-kuliah`,
			adminToken,
		);
		expect(res.status).toBe(200);
		expect(res.json.success).toBe(true);
		expect(res.json.data.grades.length).toBeGreaterThan(0);

		const foGrade = findCourseGrade(res.json);
		expect(foGrade).toBeDefined();
		expect(foGrade.totalMeetings).toBe(16);
		expect(foGrade.meetings.length).toBe(16);

		// Sebelum diisi oleh dosen, presensi harus 0% dan bukan data mock palsu (95/94 A)
		expect(foGrade.attendancePresent).toBe(0);
		expect(foGrade.attendanceRate).toBe(0);
		expect(foGrade.practicalScore).toBeNull();
		expect(foGrade.theoryScore).toBeNull();
		expect(["-", null]).toContain(foGrade.grade);
	});

	it("TC-AKD05-03: Input presensi & nilai dari Panel Dosen harus langsung tersinkronisasi ke tab kehadiran mahasiswa dengan pembagi 16", async () => {
		// Dosen mengisi presensi Pertemuan 1: Hadir, Teori 88, Praktik 92
		const m1 = meetings.find((m) => m.meetingNumber === 1);
		expect(m1).toBeDefined();

		const submitRes = await call(
			"POST",
			`/courses/${testCourse.id}/meetings/${m1.id}/attendances`,
			dosenToken,
			{
				attendances: [
					{
						studentId: testStudent.id,
						status: "hadir",
						theoryScore: 88,
						practicalScore: 92,
						notes: "Aktif dan tepat waktu",
					},
				],
			},
		);
		expect(submitRes.status).toBe(200);

		// Verifikasi pembacaan dari tab presensi mahasiswa
		const verifyRes = await call(
			"GET",
			`/attendance/mahasiswa/${testStudent.id}/mata-kuliah`,
			adminToken,
		);
		const foGrade = findCourseGrade(verifyRes.json);

		expect(foGrade).toBeDefined();
		expect(foGrade.attendancePresent).toBe(1);
		expect(foGrade.totalMeetings).toBe(16);
		// 1 dari 16 = 6%
		expect(foGrade.attendanceRate).toBe(6);
		expect(foGrade.theoryScore).toBe(88);
		expect(["A", "B+"]).toContain(foGrade.grade); // Mengikuti pembobotan vokasi AKD-06 (presensi + teori + praktik)

		// Rincian Pertemuan 1
		const m1Detail = foGrade.meetings.find((m: any) => m.meetingNumber === 1);
		expect(m1Detail.status).toBe("hadir");
		expect(m1Detail.theoryScore).toBe(88);
		expect(m1Detail.practicalScore).toBe(92);
		expect(m1Detail.notes).toBe("Aktif dan tepat waktu");
	});

	it("TC-AKD05-04: Koreksi presensi per pertemuan dari Tab Mahasiswa harus tersinkronisasi kembali ke agregat", async () => {
		const m2 = meetings.find((m) => m.meetingNumber === 2);
		expect(m2).toBeDefined();

		// Akademik menginput presensi pertemuan 2 via endpoint mahasiswa
		const patchRes = await call(
			"PATCH",
			`/attendance/mahasiswa/${testStudent.id}/mata-kuliah-meeting/${testCourse.id}/${m2.id}`,
			adminToken,
			{
				status: "hadir",
				theoryScore: 85,
				practicalScore: 90,
				notes: "Koreksi kehadiran P2",
			},
		);
		expect(patchRes.status).toBe(200);

		// Cek hasil agregat: Sekarang 2 sesi hadir dari 16 sesi = 13%
		const checkRes = await call(
			"GET",
			`/attendance/mahasiswa/${testStudent.id}/mata-kuliah`,
			adminToken,
		);
		const foGrade = findCourseGrade(checkRes.json);

		expect(foGrade.attendancePresent).toBe(2);
		expect(foGrade.totalMeetings).toBe(16);
		expect(foGrade.attendanceRate).toBe(13); // round(2/16 * 100) = 13%
	});
});
