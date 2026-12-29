/**
 * MK wajib ulang otomatis masuk KRS (prototipe Bab 16)
 * Uji integrasi dengan DB lokal. Data uji dibuat lalu dibersihkan;
 * data asli mahasiswa uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import {
	academicTerms,
	courseGrades,
	courses,
	curriculumSemesterSettings,
	krsItems,
	masterCourses,
	studentSemesterRegistrations,
	students,
} from "../src/db/schema";
import { cacheDel } from "../src/lib/cache";
import { getActiveAcademicTerm } from "../src/modules/academic/curriculum.service";
import {
	getStudentKrsView,
	saveStudentKrsSelection,
} from "../src/modules/academic/krs.service";
import { buatMahasiswaUji, hapusMahasiswaUji, hari } from "./mahasiswa-uji";

describe("MK wajib ulang otomatis masuk KRS (prototipe Bab 16)", () => {
	it("semua skenario prototipe terpenuhi", async () => {
		const failures: string[] = [];
		const ok = (c: boolean, m: string) => {
			if (!c) failures.push(m);
		};
		const term = (await getActiveAcademicTerm())!;
		const orig = {
			krsStartDate: term.krsStartDate,
			krsEndDate: term.krsEndDate,
			krsReviewEndDate: term.krsReviewEndDate,
			krsRevisionEndDate: term.krsRevisionEndDate,
		};
		const setWin = async (w: any) => {
			await db
				.update(academicTerms)
				.set(w)
				.where(eq(academicTerms.id, term.id));
			await cacheDel("cache:academic-term:active");
		};
		const st = await buatMahasiswaUji();
		const origSem = st.currentSemester;
		const anyClass = (await db.query.courses.findFirst({
			where: eq(courses.termId, term.id),
		}))!;
		const snapReg = await db.query.studentSemesterRegistrations.findFirst({
			where: and(
				eq(studentSemesterRegistrations.studentId, st.id),
				eq(studentSemesterRegistrations.termId, term.id),
			),
		});
		const snapItems = snapReg
			? await db.query.krsItems.findMany({
					where: eq(krsItems.registrationId, snapReg.id),
				})
			: [];
		if (snapReg)
			await db
				.delete(studentSemesterRegistrations)
				.where(eq(studentSemesterRegistrations.id, snapReg.id));
		await db
			.update(students)
			.set({ currentSemester: 1 })
			.where(eq(students.id, st.id));
		const c: any = {};
		const sem1Setting = await db.query.curriculumSemesterSettings.findFirst({
			where: and(
				eq(curriculumSemesterSettings.curriculumId, 1),
				eq(curriculumSemesterSettings.semester, 1),
			),
		});
		try {
			const [m] = await db
				.insert(masterCourses)
				.values({ code: `TMP${Date.now()}`, name: "MK Uji Ulang", sks: 2 })
				.returning();
			c.m = m.id;
			const [old] = await db
				.insert(courses)
				.values({
					code: `${m.code}-OLD`,
					name: m.name,
					sks: 2,
					dosenId: anyClass.dosenId,
					cohort: st.cohort,
					rombel: "Kelas A",
					type: "teori",
					masterCourseId: m.id,
					termId: 1,
					semester: 1,
				})
				.returning();
			c.old = old.id;
			const [g] = await db
				.insert(courseGrades)
				.values({
					studentId: st.id,
					courseId: old.id,
					courseCode: old.code,
					courseName: old.name,
					grade: "D",
					finalScore: 45,
					mustRepeat: true,
					semester: 1,
					termId: 1,
					attempt: 9,
				} as any)
				.returning();
			c.g = g.id;
			await setWin({
				krsStartDate: hari(-4),
				krsEndDate: hari(2),
				krsReviewEndDate: hari(5),
				krsRevisionEndDate: hari(8),
			});
			let v = await getStudentKrsView(st.id);
			ok(
				v.items.some(
					(i) =>
						i.isRepeat &&
						i.status === "menunggu_dibuka" &&
						i.name === "MK Uji Ulang",
				),
				"Kelas belum dibuka → MK ulang 'Menunggu dibuka' (nama MK tampil)",
			);
			const [nc] = await db
				.insert(courses)
				.values({
					code: `${m.code}-NEW`,
					name: m.name,
					sks: 2,
					dosenId: anyClass.dosenId,
					cohort: st.cohort,
					rombel: "Kelas A",
					type: "teori",
					masterCourseId: m.id,
					termId: term.id,
					semester: 1,
					status: "dibuka",
				})
				.returning();
			c.nc = nc.id;
			v = await getStudentKrsView(st.id);
			ok(
				v.items.some(
					(i) => i.courseId === nc.id && i.isRepeat && i.status === "dipilih",
				),
				"Kelas dibuka → MK ulang otomatis masuk KRS",
			);

			// AKD-171: mode Per MK — mahasiswa boleh melepas MK ulang, tidak muncul lagi
			await db
				.update(curriculumSemesterSettings)
				.set({ krsMode: "per_mk" })
				.where(
					and(
						eq(curriculumSemesterSettings.curriculumId, 1),
						eq(curriculumSemesterSettings.semester, 1),
					),
				);
			v = await saveStudentKrsSelection(st.id, []);
			ok(
				!v.items.some((i) => i.courseId === nc.id),
				"Per MK: MK ulang yang dilepas hilang dari KRS",
			);
			ok(
				v.releasedRepeats.some((r) => r.name === "MK Uji Ulang"),
				"Per MK: MK ulang yang dilepas tercatat untuk PA",
			);
			v = await getStudentKrsView(st.id);
			ok(
				!v.items.some((i) => i.courseId === nc.id),
				"Per MK: dilepas → tidak masuk lagi saat KRS dibuka ulang",
			);
			v = await saveStudentKrsSelection(st.id, [nc.id]);
			ok(
				v.items.some(
					(i) => i.courseId === nc.id && i.isRepeat && i.status === "dipilih",
				) && v.releasedRepeats.length === 0,
				"Per MK: dipilih lagi → kembali bertanda Mengulang",
			);
		} catch (e) {
			failures.push(String(e));
		} finally {
			const reg = await db.query.studentSemesterRegistrations.findFirst({
				where: and(
					eq(studentSemesterRegistrations.studentId, st.id),
					eq(studentSemesterRegistrations.termId, term.id),
				),
			});
			if (reg)
				await db
					.delete(studentSemesterRegistrations)
					.where(eq(studentSemesterRegistrations.id, reg.id));
			if (snapReg)
				await db.insert(studentSemesterRegistrations).values(snapReg);
			if (snapItems.length) await db.insert(krsItems).values(snapItems);
			if (sem1Setting)
				await db
					.update(curriculumSemesterSettings)
					.set({ krsMode: sem1Setting.krsMode })
					.where(eq(curriculumSemesterSettings.id, sem1Setting.id));
			if (c.g) await db.delete(courseGrades).where(eq(courseGrades.id, c.g));
			for (const k of ["nc", "old"])
				if (c[k]) await db.delete(courses).where(eq(courses.id, c[k]));
			if (c.m) await db.delete(masterCourses).where(eq(masterCourses.id, c.m));
			await db
				.update(students)
				.set({ currentSemester: origSem })
				.where(eq(students.id, st.id));
			await setWin(orig);
			console.log("Data uji dibersihkan.");
			await hapusMahasiswaUji(st.id);
		}
		expect(failures).toEqual([]);
	}, 60000);
});
