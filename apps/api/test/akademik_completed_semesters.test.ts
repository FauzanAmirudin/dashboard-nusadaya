import { describe, expect, it } from "bun:test";
import { pickCompletedSemesters } from "../src/modules/academic/completed-semesters";

const g = (
	semester: number,
	courseKey: string,
	grade: string | null,
	attempt = 1,
) => ({ semester, courseKey, attempt, grade });

describe("pickCompletedSemesters", () => {
	it("hanya semester dengan KRS dan semua MK sudah berhuruf mutu", () => {
		const grades = [
			g(1, "A", "A"),
			g(1, "B", "B"),
			g(2, "C", "B"),
			g(2, "D", null),
		];
		expect(pickCompletedSemesters([1, 2], grades)).toEqual([1]);
	});

	it('MK berhuruf "-" (nilai akhir 0 bawaan) dianggap belum dinilai', () => {
		expect(
			pickCompletedSemesters([6], [g(6, "A", "-"), g(6, "B", "-")]),
		).toEqual([]);
	});

	it("semester tanpa KRS tidak tampil walau nilainya lengkap", () => {
		expect(
			pickCompletedSemesters([2], [g(1, "A", "A"), g(2, "B", "A")]),
		).toEqual([2]);
	});

	it("semester KRS tanpa mata kuliah bernilai tidak tampil", () => {
		expect(pickCompletedSemesters([3], [g(1, "A", "A")])).toEqual([]);
	});

	it("memakai percobaan terakhir untuk mata kuliah ulang", () => {
		expect(
			pickCompletedSemesters([1], [g(1, "A", "E"), g(1, "A", "-", 2)]),
		).toEqual([]);
		expect(
			pickCompletedSemesters([1], [g(1, "A", null), g(1, "A", "C", 2)]),
		).toEqual([1]);
	});

	it("dibatasi batas lama studi dan diurutkan", () => {
		const grades = [g(11, "X", "A"), g(3, "Y", "A"), g(1, "Z", "A")];
		expect(pickCompletedSemesters([11, 3, 1, 3], grades, 10)).toEqual([1, 3]);
	});
});
