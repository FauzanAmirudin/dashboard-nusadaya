/**
 * AKD-211/212 · Uji alur nilai → remedial → syarat ACC → kunci periode → pergantian semester.
 * Melengkapi uji KRS (akademik_krs_alur), MK ulang, dan status mahasiswa.
 * Data uji (MK, kelas, pertemuan, nilai) dibuat lalu dibersihkan.
 */
import { describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, inArray } from "drizzle-orm";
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
} from "../src/db/schema";
import { getAcademicAccRequirements } from "../src/lib/academic-acc-requirements";
import { JWT_SECRET } from "../src/middleware/auth";
import {
	buildMeetingPlan,
	getActiveAcademicTerm,
	previewSemesterRollover,
} from "../src/modules/academic/curriculum.service";
import { GradeCalculationService } from "../src/modules/academic/grade-calculation.service";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

describe("Alur nilai, remedial, ACC, kunci periode, pergantian semester", () => {
	it("semua cabang terpenuhi", async () => {
		const failures: string[] = [];
		const krsCount = async (l: string) =>
			console.log(
				"JEJAK",
				l,
				(
					await db
						.select()
						.from(krsItems)
						.where(eq(krsItems.registrationId, 252))
				).length,
			);
		const ok = (c: boolean, m: string) => {
			if (!c) failures.push(m);
		};
		const term = (await getActiveAcademicTerm())!;
		const st = await buatMahasiswaUji();
		const anyClass = (await db.query.courses.findFirst({
			where: eq(courses.termId, term.id),
		}))!;
		const made = { masterIds: [] as number[], courseIds: [] as number[] };

		const makeCourse = async (termId: number, tag: string) => {
			const [m] = await db
				.insert(masterCourses)
				.values({
					code: `UJI${tag}${Date.now()}`,
					name: `MK Uji ${tag}`,
					sks: 2,
				})
				.returning();
			made.masterIds.push(m.id);
			const [c] = await db
				.insert(courses)
				.values({
					code: `${m.code}-A`,
					name: m.name,
					sks: 2,
					dosenId: anyClass.dosenId,
					cohort: st.cohort,
					rombel: "Kelas A",
					type: "teori",
					masterCourseId: m.id,
					termId,
					semester: st.currentSemester || 1,
					status: "dibuka",
				})
				.returning();
			made.courseIds.push(c.id);
			const plan = buildMeetingPlan(16).map((p) => ({
				courseId: c.id,
				...p,
				sessionType: "teori",
				dosenPengajarId: anyClass.dosenId,
			}));
			const meetings = await db.insert(courseMeetings).values(plan).returning();
			return { course: c, meetings };
		};

		try {
			// ── 1. Nilai buruk → huruf tidak lulus (E) ──
			const { course, meetings } = await makeCourse(term.id, "NILAI");
			await db.insert(courseEnrollments).values({
				courseId: course.id,
				studentId: st.id,
				termId: term.id,
				source: "paket",
				status: "aktif",
			});
			// Kehadiran rendah (3 dari 16) dan semua nilai 30
			await db.insert(courseMeetingAttendances).values(
				meetings.map((m, i) => ({
					meetingId: m.id,
					studentId: st.id,
					status: i < 3 ? "hadir" : "alpha",
					theoryScore: 30,
				})),
			);
			await GradeCalculationService.calculateStudentGrades(st.id);
			const gradeRow = () =>
				db.query.courseGrades.findFirst({
					where: and(
						eq(courseGrades.studentId, st.id),
						eq(courseGrades.courseId, course.id),
					),
				});
			let g = await gradeRow();
			ok(
				["C-", "D", "E"].includes(g?.grade || ""),
				`Nilai 30 → huruf perlu remedial (dapat: ${g?.grade})`,
			);
			ok(
				g?.mustRepeat !== true,
				"Sebelum remedial belum ditandai wajib mengulang",
			);

			// ── 2. Syarat ACC: nilai tidak lulus → syarat 4 belum terpenuhi ──
			const acc = await getAcademicAccRequirements(st.id);
			const nilai = acc?.items.find((i) => i.key === "nilai");
			ok(
				nilai?.met === false,
				"Syarat ACC 'nilai' belum terpenuhi bila ada MK tidak lulus",
			);
			ok(acc?.allMet === false, "ACC tidak bisa diberikan bila syarat kurang");

			// ── 3. Remedial lulus → naik paling tinggi C ──
			await db
				.update(courseGrades)
				.set({ remedialScore: 95 })
				.where(eq(courseGrades.id, g!.id));
			await GradeCalculationService.calculateStudentGrades(st.id);
			g = await gradeRow();
			ok(
				g?.grade === "C",
				`Remedial 95 → nilai maksimal C (dapat: ${g?.grade})`,
			);
			ok(g?.mustRepeat !== true, "Remedial lulus → tidak wajib mengulang");

			// ── 4. Remedial gagal → wajib mengulang ──
			await db
				.update(courseGrades)
				.set({ remedialScore: 40 })
				.where(eq(courseGrades.id, g!.id));
			await GradeCalculationService.calculateStudentGrades(st.id);
			g = await gradeRow();
			ok(g?.mustRepeat === true, "Remedial 40 → wajib mengulang");

			// ── 5. Kunci periode: periode ditutup menolak simpan nilai ──
			const closed = await makeCourse(1, "KUNCI");
			const dosenToken = await tokenFor("akademik", 36);
			const res = await app.handle(
				new Request(
					`http://localhost/courses/${closed.course.id}/meetings/${closed.meetings[0].id}/attendances`,
					{
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							Authorization: `Bearer ${dosenToken}`,
						},
						body: JSON.stringify({
							attendances: [
								{ studentId: st.id, status: "hadir", theoryScore: 90 },
							],
						}),
					},
				),
			);
			const body = await res.json().catch(() => ({}));
			ok(
				res.status === 403 && body.code === "TERM_LOCKED",
				`Periode ditutup menolak simpan nilai (status ${res.status}, kode ${body.code})`,
			);

			// ── 6. Pratinjau pergantian semester ──
			const target = (
				await db.query.academicTerms.findMany({
					orderBy: (t, { asc }) => [asc(t.id)],
				})
			).find((t) => t.id !== term.id && t.status !== "ditutup");
			if (target) {
				const prev = await previewSemesterRollover(term.id, target.id);
				ok(
					typeof prev.totalStudentsToPromote === "number" &&
						prev.promotionSummary !== undefined,
					"Pratinjau pergantian semester memuat jumlah mahasiswa naik & ringkasan",
				);
			}
		} catch (e) {
			failures.push(String(e));
		} finally {
			if (made.courseIds.length || made.masterIds.length) {
				if (made.masterIds.length)
					await db
						.delete(krsItems)
						.where(inArray(krsItems.masterCourseId, made.masterIds));
				if (made.courseIds.length)
					await db
						.delete(krsItems)
						.where(inArray(krsItems.courseId, made.courseIds));
			}
			if (made.courseIds.length) {
				const ms = await db
					.select({ id: courseMeetings.id })
					.from(courseMeetings)
					.where(inArray(courseMeetings.courseId, made.courseIds));
				const mids = ms.map((m) => m.id);
				if (mids.length)
					await db
						.delete(courseMeetingAttendances)
						.where(inArray(courseMeetingAttendances.meetingId, mids));
				await db
					.delete(courseGrades)
					.where(inArray(courseGrades.courseId, made.courseIds));
				await db
					.delete(courseEnrollments)
					.where(inArray(courseEnrollments.courseId, made.courseIds));
				await db
					.delete(courseMeetings)
					.where(inArray(courseMeetings.courseId, made.courseIds));
				await db.delete(courses).where(inArray(courses.id, made.courseIds));
			}
			if (made.masterIds.length)
				await db
					.delete(masterCourses)
					.where(inArray(masterCourses.id, made.masterIds));
			console.log("Data uji dibersihkan.");
			await hapusMahasiswaUji(st.id);
		}
		expect(failures).toEqual([]);
	}, 60000);
});
