import { describe, expect, it } from "bun:test";
import {
	APPROVED_KRS_STATUSES,
	isSemesterTaken,
} from "../src/routes/attendance";

describe("Kehadiran mata kuliah hanya untuk semester dengan KRS disetujui", () => {
	const approved = new Set([1]);

	it("menampilkan MK semester yang KRS-nya disetujui", () => {
		expect(isSemesterTaken(1, approved)).toBe(true);
	});

	it("menyembunyikan MK semester yang belum diambil", () => {
		expect(isSemesterTaken(2, approved)).toBe(false);
		expect(isSemesterTaken(6, approved)).toBe(false);
	});

	it("menyembunyikan MK tanpa semester", () => {
		expect(isSemesterTaken(null, approved)).toBe(false);
		expect(isSemesterTaken(undefined, approved)).toBe(false);
	});

	it("tidak ada semester bila belum ada KRS disetujui", () => {
		expect(isSemesterTaken(1, new Set())).toBe(false);
	});

	it("KRS diajukan/draf/ditolak belum dihitung", () => {
		expect([...APPROVED_KRS_STATUSES]).toEqual(["disetujui_pa", "final"]);
	});
});
