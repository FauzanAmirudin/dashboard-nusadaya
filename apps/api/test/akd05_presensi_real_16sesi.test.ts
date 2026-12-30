/**
 * AKD-05/AKD-106 · Presensi sesi kuliah & sinkronisasi real-time.
 * Ditulis ulang (1 Des 2026): memakai kelas uji sendiri (bukan kelas contoh lama
 * id 17), tanpa server terpisah (lewat app.handle), dan menguji pembagi dinamis
 * (kelas 16 sesi dan kelas 30 sesi).
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	courseEnrollments,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
	krsItems,
	masterCourses,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import {
	buildMeetingPlan,
	getActiveAcademicTerm,
} from "../src/modules/academic/curriculum.service";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

describe("AKD-05 Presensi Sesi Kuliah & Sinkronisasi Real-Time (pembagi dinamis)", () => {
	let STUDENT_ID: number;
	let DOSEN_ID: number;
	let akademik: string;
	let dosen: string;
	const made = { masters: [] as number[], courses: [] as number[] };
	let kelas16: {
		id: number;
		meetings: { id: number; meetingNumber: number }[];
	};
	let kelas30: {
		id: number;
		meetings: { id: number; meetingNumber: number }[];
	};

	const call = (token: string, method: string, path: string, body?: unknown) =>
		app.handle(
			new Request(`http://localhost${path}`, {
				method,
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);

	const buatKelas = async (total: number, tag: string) => {
		const term = (await getActiveAcademicTerm())!;
		const st = (await db.query.students.findFirst({
			where: eq(students.id, STUDENT_ID),
		}))!;
		const [m] = await db
			.insert(masterCourses)
			.values({
				code: `A05${tag}${Date.now()}`,
				name: `MK Uji ${tag}`,
				sks: 2,
				meetingCount: total,
			})
			.returning();
		made.masters.push(m.id);
		const [c] = await db
			.insert(courses)
			.values({
				code: `${m.code}-A`,
				name: m.name,
				sks: 2,
				dosenId: DOSEN_ID,
				cohort: st.cohort,
				rombel: "Kelas A",
				type: "teori",
				masterCourseId: m.id,
				termId: term.id,
				semester: st.currentSemester || 1,
				meetingCount: total,
				status: "dibuka",
			})
			.returning();
		made.courses.push(c.id);
		const meetings = await db
			.insert(courseMeetings)
			.values(
				buildMeetingPlan(total).map((p) => ({
					courseId: c.id,
					...p,
					sessionType: "teori",
					dosenPengajarId: DOSEN_ID,
				})),
			)
			.returning();
		await db.insert(courseEnrollments).values({
			courseId: c.id,
			studentId: STUDENT_ID,
			termId: term.id,
			source: "paket",
			status: "aktif",
		});
		return { id: c.id, meetings };
	};

	const nilaiMk = async (courseId: number) => {
		const res = await call(
			akademik,
			"GET",
			`/attendance/mahasiswa/${STUDENT_ID}/mata-kuliah`,
		);
		expect(res.status).toBe(200);
		const json = (await res.json()) as any;
		return (json.data.grades as any[]).find((g) => g.courseId === courseId);
	};

	beforeAll(async () => {
		STUDENT_ID = (await buatMahasiswaUji()).id;
		DOSEN_ID = (await db.query.users.findFirst({
			where: eq(users.role, "dosen"),
		}))!.id;
		akademik = await tokenFor("akademik", 36);
		dosen = await tokenFor("dosen", DOSEN_ID);
		kelas16 = await buatKelas(16, "S16");
		kelas30 = await buatKelas(30, "S30");
	});

	afterAll(async () => {
		if (made.courses.length) {
			const ms = await db
				.select({ id: courseMeetings.id })
				.from(courseMeetings)
				.where(inArray(courseMeetings.courseId, made.courses));
			const mids = ms.map((m) => m.id);
			if (mids.length)
				await db
					.delete(courseMeetingAttendances)
					.where(inArray(courseMeetingAttendances.meetingId, mids));
			await db.delete(krsItems).where(inArray(krsItems.courseId, made.courses));
			await db
				.delete(courseGrades)
				.where(inArray(courseGrades.courseId, made.courses));
			await db
				.delete(courseEnrollments)
				.where(inArray(courseEnrollments.courseId, made.courses));
			await db
				.delete(courseMeetings)
				.where(inArray(courseMeetings.courseId, made.courses));
			await db.delete(courses).where(inArray(courses.id, made.courses));
		}
		if (made.masters.length) {
			await db
				.delete(krsItems)
				.where(inArray(krsItems.masterCourseId, made.masters));
			await db
				.delete(masterCourses)
				.where(inArray(masterCourses.id, made.masters));
		}
		await hapusMahasiswaUji(STUDENT_ID);
	});

	it("TC-AKD05-01: kelas 16 sesi punya tepat 16 pertemuan, UTS di 8 dan UAS di 16", async () => {
		const res = await call(dosen, "GET", `/courses/${kelas16.id}/meetings`);
		expect(res.status).toBe(200);
		const json = (await res.json()) as any;
		const meetings = json.data as any[];
		expect(meetings.length).toBe(16);
		expect(meetings.map((m) => m.meetingNumber)).toEqual(
			Array.from({ length: 16 }, (_, i) => i + 1),
		);
		expect(meetings.find((m) => m.meetingNumber === 8).meetingType).toBe("uts");
		expect(meetings.find((m) => m.meetingNumber === 16).meetingType).toBe(
			"uas",
		);
	});

	it("TC-AKD05-02: kelas 30 sesi punya 30 pertemuan, UTS di 15 dan UAS di 30", async () => {
		const res = await call(dosen, "GET", `/courses/${kelas30.id}/meetings`);
		const meetings = ((await res.json()) as any).data as any[];
		expect(meetings.length).toBe(30);
		expect(meetings.find((m) => m.meetingNumber === 15).meetingType).toBe(
			"uts",
		);
		expect(meetings.find((m) => m.meetingNumber === 30).meetingType).toBe(
			"uas",
		);
	});

	it("TC-AKD05-03: presensi dari Panel Dosen langsung masuk ke tab kehadiran mahasiswa (pembagi 16)", async () => {
		const m1 = kelas16.meetings.find((m) => m.meetingNumber === 1)!;
		const submit = await call(
			dosen,
			"POST",
			`/courses/${kelas16.id}/meetings/${m1.id}/attendances`,
			{
				attendances: [
					{
						studentId: STUDENT_ID,
						status: "hadir",
						theoryScore: 88,
						practicalScore: 92,
						notes: "Aktif dan tepat waktu",
					},
				],
			},
		);
		expect(submit.status).toBe(200);
		const g = await nilaiMk(kelas16.id);
		expect(g).toBeDefined();
		expect(g.totalMeetings).toBe(16);
		expect(g.attendancePresent).toBe(1);
		expect(g.attendanceRate).toBe(6); // round(1/16 × 100)
		expect(g.theoryScore).toBe(88);
	});

	it("TC-AKD05-04: koreksi presensi dari tab mahasiswa tersinkron kembali (2 dari 16 = 13%)", async () => {
		const m2 = kelas16.meetings.find((m) => m.meetingNumber === 2)!;
		const patch = await call(
			akademik,
			"PATCH",
			`/attendance/mahasiswa/${STUDENT_ID}/mata-kuliah-meeting/${kelas16.id}/${m2.id}`,
			{
				status: "hadir",
				theoryScore: 85,
				practicalScore: 90,
				notes: "Koreksi kehadiran P2",
			},
		);
		expect(patch.status).toBe(200);
		const g = await nilaiMk(kelas16.id);
		expect(g.attendancePresent).toBe(2);
		expect(g.totalMeetings).toBe(16);
		expect(g.attendanceRate).toBe(13);
	});

	it("TC-AKD05-05: kelas 30 sesi memakai pembagi 30 (1 dari 30 = 3%), bukan 16", async () => {
		const m1 = kelas30.meetings.find((m) => m.meetingNumber === 1)!;
		const submit = await call(
			dosen,
			"POST",
			`/courses/${kelas30.id}/meetings/${m1.id}/attendances`,
			{
				attendances: [
					{ studentId: STUDENT_ID, status: "hadir", theoryScore: 80 },
				],
			},
		);
		expect(submit.status).toBe(200);
		const g = await nilaiMk(kelas30.id);
		expect(g).toBeDefined();
		expect(g.totalMeetings).toBe(30);
		expect(g.attendancePresent).toBe(1);
		expect(g.attendanceRate).toBe(3); // round(1/30 × 100)
	});
});
