import { describe, expect, it } from "bun:test";
import { semesterBerikutnya } from "../src/modules/academic/pergantian-semester";

const genap = { academicYear: "2026/2027", semesterType: "genap" };
const ganjil = { academicYear: "2027/2028", semesterType: "ganjil" };
const mhs = (cohort: number, currentSemester: number | null) => ({
	cohort,
	currentSemester,
});

describe("semesterBerikutnya", () => {
	it("naik satu semester dan berhenti di 6", () => {
		expect(semesterBerikutnya(mhs(16, 3), genap)).toBe(4);
		expect(semesterBerikutnya(mhs(15, 6), genap)).toBe(6);
	});
	it("tidak menurunkan mahasiswa di atas semester 6", () => {
		expect(semesterBerikutnya(mhs(14, 7), genap)).toBe(7);
		expect(semesterBerikutnya(mhs(12, 10), genap)).toBe(10);
	});
	it("angkatan 17 tetap di semester 1 hanya untuk Genap 2026/2027", () => {
		expect(semesterBerikutnya(mhs(17, 1), genap)).toBe(1);
		expect(semesterBerikutnya(mhs(17, null), genap)).toBe(1);
		expect(semesterBerikutnya(mhs(17, 1), ganjil)).toBe(2);
	});
});
