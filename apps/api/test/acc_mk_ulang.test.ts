/** Syarat ACC & daftar syarat memakai nilai terbaik untuk MK yang diulang. */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	courseEnrollments,
	courseGrades,
	courseMeetingAttendances,
	courseMeetings,
	courses,
} from "../src/db/schema";
import { getAcademicAccRequirements } from "../src/lib/academic-acc-requirements";
import { JWT_SECRET } from "../src/middleware/auth";
import { getOwnAttendanceSummary } from "../src/modules/student-portal/home.service";
import { syncAttendanceAggregate } from "../src/routes/attendance-helpers";
import {
	ANGKATAN_UJI,
	buatMahasiswaUji,
	hapusMahasiswaUji,
} from "./mahasiswa-uji";

let mhs: Awaited<ReturnType<typeof buatMahasiswaUji>>;
let kelas: number[] = [];
const NAMA = "MK Uji Ulang ACC";

beforeAll(async () => {
	mhs = await buatMahasiswaUji();
	const dibuat = await db
		.insert(courses)
		.values(
			[98, 99].map((n) => ({
				code: `UJI-ACC-KelasA-${n}`,
				name: NAMA,
				sks: 2,
				dosenId: mhs.paId as number,
				cohort: ANGKATAN_UJI,
				rombel: "Kelas A",
				semester: 1,
			})),
		)
		.returning();
	kelas = dibuat.map((k) => k.id);
	const [lama, baru] = dibuat;
	await db
		.insert(courseEnrollments)
		.values(kelas.map((courseId) => ({ studentId: mhs.id, courseId })));
	const baris = { studentId: mhs.id, courseName: NAMA, semester: 1 };
	await db.insert(courseGrades).values([
		{ ...baris, courseId: lama.id, courseCode: lama.code, grade: "E" },
		{
			...baris,
			courseId: baru.id,
			courseCode: baru.code,
			grade: "B",
			gradePoint: 300,
			attendanceRate: 90,
			isAcc: true,
			accAt: new Date(),
		},
	]);
});

afterAll(async () => {
	if (mhs) await hapusMahasiswaUji(mhs.id);
	if (!kelas.length) return;
	await db
		.delete(courseMeetings)
		.where(inArray(courseMeetings.courseId, kelas));
	await db.delete(courses).where(inArray(courses.id, kelas));
});

const baca = async (path: string) => {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({
				id: mhs.paId,
				username: "uji",
				role: "superadmin",
				roles: ["superadmin"],
			}),
		);
	const token = await (
		await signer.handle(new Request("http://localhost/t"))
	).text();
	const res = await app.handle(
		new Request(`http://localhost/students/${mhs.id}${path}`, {
			headers: { Authorization: `Bearer ${token}` },
		}),
	);
	return ((await res.json()) as any).data;
};
const nilai = async () =>
	(await getAcademicAccRequirements(mhs.id))?.items.find(
		(i) => i.key === "nilai",
	);

describe("ACC untuk mata kuliah yang diulang", () => {
	it("lulus saat mengulang: syarat terpenuhi, nilai lama tidak muncul", async () => {
		expect((await nilai())?.met).toBe(true);
		const { incompleteIndicators } = await baca("/progress");
		expect(
			incompleteIndicators.filter((i: any) => i.name.startsWith(NAMA)),
		).toEqual([]);
		expect((await baca("/final-decision")).dosenAcc.isAcc).toBe(true);
	});

	it("rekap kehadiran hanya memakai percobaan terbaik", async () => {
		const isi = (i: number, attendancePresent: number) =>
			db
				.update(courseGrades)
				.set({ attendancePresent, totalMeetings: 16 })
				.where(eq(courseGrades.courseId, kelas[i]));
		await Promise.all([isi(0, 2), isi(1, 14)]);
		await syncAttendanceAggregate(mhs.id);
		const a = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, mhs.id),
		});
		expect([a?.attendancePresent, a?.attendanceTotal]).toEqual([14, 16]);
	});

	it("portal: kelas berjalan dihitung dari pertemuan yang sudah diisi", async () => {
		const courseId = kelas[1];
		await db
			.update(courseGrades)
			.set({ attendancePresent: 4, totalMeetings: 16, attendanceRate: 25 })
			.where(eq(courseGrades.courseId, courseId));
		const pertemuan = await db
			.insert(courseMeetings)
			.values(
				[1, 2, 3, 4].map((meetingNumber) => ({
					courseId,
					meetingNumber,
					meetingType: "regular" as const,
					meetingLabel: `Pertemuan ${meetingNumber}`,
				})),
			)
			.returning();
		await db.insert(courseMeetingAttendances).values(
			pertemuan.map((p) => ({
				meetingId: p.id,
				studentId: mhs.id,
				status: "hadir",
			})),
		);
		const baris = async () =>
			(await getOwnAttendanceSummary(mhs.id)).find((r) =>
				r.courseCode.endsWith("-99"),
			);
		expect(await baris()).toMatchObject({
			attendancePresent: 4,
			totalMeetings: 4,
			attendanceRate: 100,
			berjalan: true,
			isLow: false,
		});
		await db
			.update(courses)
			.set({ status: "ditutup" })
			.where(eq(courses.id, courseId));
		expect(await baris()).toMatchObject({
			totalMeetings: 16,
			attendanceRate: 25,
			berjalan: false,
			isLow: true,
		});
	});

	it("masih gagal setelah mengulang: tetap ditolak, dihitung sekali", async () => {
		await db
			.update(courseGrades)
			.set({ grade: "E", gradePoint: 0, isAcc: false })
			.where(eq(courseGrades.courseId, kelas[1]));
		const n = await nilai();
		expect(n?.met).toBe(false);
		expect(n?.detail).toStartWith("1 mata kuliah");
		expect((await baca("/final-decision")).dosenAcc.isAcc).toBe(false);
	});
});
