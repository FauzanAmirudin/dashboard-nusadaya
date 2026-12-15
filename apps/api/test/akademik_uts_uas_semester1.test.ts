/**
 * Syarat ACC "Lulus UTS/UAS" khusus semester 1 (4 Des 2026). Murni, tanpa DB.
 */
import { describe, expect, it } from "bun:test";
import { summarizeSemesterOneExams } from "../src/modules/academic/semester-one-exams";

const mk = (
	semester: number | null,
	utsScore: number | null,
	uasScore: number | null,
) => ({ semester, utsScore, uasScore });

describe("summarizeSemesterOneExams()", () => {
	it("lulus bila semua MK semester 1 sudah dinilai dan >= 60", () => {
		const r = summarizeSemesterOneExams([mk(1, 80, 70), mk(1, 60, 65)]);
		expect(r.uts).toEqual({
			total: 2,
			passed: 2,
			remedial: 0,
			pending: 0,
			status: "LULUS",
		});
		expect(r.uas.status).toBe("LULUS");
	});

	it("belum lengkap bila ada MK semester 1 yang belum dinilai", () => {
		const r = summarizeSemesterOneExams([mk(1, 90, null), mk(1, null, null)]);
		expect(r.uts).toMatchObject({
			passed: 1,
			pending: 1,
			status: "BELUM_LENGKAP",
		});
		expect(r.uas).toMatchObject({ pending: 2, status: "BELUM_LENGKAP" });
	});

	it("remedial bila ada nilai < 60, walau MK lain belum dinilai", () => {
		const r = summarizeSemesterOneExams([mk(1, 59, null), mk(1, null, null)]);
		expect(r.uts).toMatchObject({
			remedial: 1,
			pending: 1,
			status: "REMEDIAL",
		});
	});

	it("nilai semester 2 ke atas tidak memengaruhi", () => {
		const r = summarizeSemesterOneExams([mk(1, 75, 75), mk(2, 10, null)]);
		expect(r.uts).toMatchObject({ total: 1, status: "LULUS" });
		expect(r.uas).toMatchObject({ total: 1, status: "LULUS" });
	});

	it("MK tanpa semester dianggap semester 1", () => {
		const r = summarizeSemesterOneExams([mk(null, null, 80)]);
		expect(r.uts).toMatchObject({ total: 1, pending: 1 });
		expect(r.uas.status).toBe("LULUS");
	});

	it("tanpa MK semester 1: belum lengkap, bukan lulus", () => {
		const r = summarizeSemesterOneExams([mk(2, 90, 90)]);
		expect(r.uts).toMatchObject({ total: 0, status: "BELUM_LENGKAP" });
	});
});
