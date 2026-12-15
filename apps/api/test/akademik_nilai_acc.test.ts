/**
 * AKD-210 · Mesin nilai & 8 syarat ACC Akademik.
 * Bagian murni (tanpa DB) + pemeriksaan bentuk hasil syarat ACC dari DB lokal.
 */
import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { students } from "../src/db/schema";
import { getAcademicAccRequirements } from "../src/lib/academic-acc-requirements";
import {
	convertScoreToGrade,
	resolveGradeWeights,
} from "../src/modules/academic/grade-calculation.service";

describe("Skala huruf (AKD-123)", () => {
	it("C- ada, belum lulus; batas tiap huruf sesuai", () => {
		expect(convertScoreToGrade(85).grade).toBe("A");
		expect(convertScoreToGrade(55)).toMatchObject({
			grade: "C",
			isPassed: true,
		});
		expect(convertScoreToGrade(54)).toMatchObject({
			grade: "C-",
			isPassed: false,
		});
		expect(convertScoreToGrade(50).grade).toBe("C-");
		expect(convertScoreToGrade(49).grade).toBe("D");
		expect(convertScoreToGrade(39)).toMatchObject({
			grade: "E",
			gradePoint: 0,
		});
	});
});

describe("Bobot nilai per MK (AKD-122)", () => {
	const custom = {
		attendance: 10,
		theory: 10,
		practical: 30,
		uts: 25,
		uas: 25,
	};
	it("bobot kustom dengan total 100 dipakai", () => {
		expect(
			resolveGradeWeights({ type: "teori", gradeWeights: custom }),
		).toEqual(custom);
	});
	it("total bukan 100 → kembali ke bobot bawaan jenis MK", () => {
		const bad = { ...custom, uas: 20 }; // total 95
		expect(
			resolveGradeWeights({ type: "praktik", gradeWeights: bad }).practical,
		).toBe(40);
		expect(
			resolveGradeWeights({ type: "teori", gradeWeights: null }).practical,
		).toBe(0);
	});
});

describe("8 syarat ACC Akademik (AKD-143)", () => {
	it("hasil berisi 8 syarat dengan kunci tetap; yang tidak berlaku tidak dihitung", async () => {
		const st = await db.query.students.findFirst({
			where: eq(students.studentStatus, "aktif"),
		});
		expect(st).toBeDefined();
		const r = await getAcademicAccRequirements(st!.id);
		expect(r).not.toBeNull();
		expect(r!.items.map((i) => i.key)).toEqual([
			"pddikti",
			"krs",
			"kehadiran",
			"nilai",
			"acc_pa",
			"asesmen",
			"sikap",
			"taiwan",
		]);
		const counted = r!.items.filter((i) => i.applicable);
		expect(r!.totalCount).toBe(counted.length);
		expect(r!.metCount).toBe(counted.filter((i) => i.met).length);
		expect(r!.allMet).toBe(r!.metCount === r!.totalCount);
		expect(r!.missing).toEqual(
			counted.filter((i) => !i.met).map((i) => i.label),
		);
		// Syarat 5 otomatis, 3 dicek Akademik
		expect(r!.items.filter((i) => i.auto).length).toBe(5);
	});
});
