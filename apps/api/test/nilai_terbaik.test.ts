import { describe, expect, it } from "bun:test";
import {
	hitungIpk,
	pilihNilaiTerbaik,
} from "../src/modules/academic/nilai-terbaik";

const mk = (id: number, code: string, grade: string, gradePoint: number) => ({
	id,
	code,
	grade,
	gradePoint,
});
const ids = (items: { id: number }[]) => items.map((i) => i.id);

describe("pilihNilaiTerbaik", () => {
	it("mengulang di kelas lain: nilai terbaik yang dipakai", () => {
		const e = mk(1, "MKI-05-KelasA-15", "E", 0);
		const c = mk(2, "MKI-05-KelasB-16", "C+", 250);
		expect(ids(pilihNilaiTerbaik([e, c]))).toEqual([2]);
	});
	it("nilai baru lebih rendah tidak menurunkan nilai lama", () => {
		expect(
			ids(
				pilihNilaiTerbaik([
					mk(1, "MKK-01-KelasA-15", "B", 300),
					mk(2, "MKK-01-KelasA-16", "C", 200),
				]),
			),
		).toEqual([1]);
	});
	it("nilai sama: yang terbaru", () => {
		expect(
			ids(
				pilihNilaiTerbaik([
					mk(1, "MKK-14-KelasA-15", "E", 0),
					mk(2, "MKK-14-KelasA-16", "E", 0),
				]),
			),
		).toEqual([2]);
	});
	it("ulangan yang belum dinilai tidak menghapus nilai lama", () => {
		expect(
			ids(
				pilihNilaiTerbaik([
					mk(1, "MKK-14-KelasA-15", "E", 0),
					mk(2, "MKK-14-KelasA-16", "-", 0),
				]),
			),
		).toEqual([1]);
	});
	it("mata kuliah berbeda tetap semua", () => {
		expect(
			pilihNilaiTerbaik([
				mk(1, "MKI-01-KelasA-16", "A", 400),
				mk(2, "MKI-02-KelasA-16", "B", 300),
			]),
		).toHaveLength(2);
	});
});

describe("hitungIpk", () => {
	it("nilai E yang sudah diperbaiki dan MK belum dinilai tidak ikut dihitung", () => {
		const isi = (
			code: string,
			grade: string,
			gradePoint: number,
			sks: number,
		) => ({
			code,
			grade,
			gradePoint,
			sks,
			isPassed: gradePoint >= 200,
		});
		expect(
			hitungIpk([
				isi("MKI-01-KelasA-15", "E", 0, 2),
				isi("MKI-01-KelasA-16", "B", 300, 2),
				isi("MKI-02-KelasA-16", "A", 400, 2),
				isi("MKI-03-KelasA-16", "-", 0, 3),
			]),
		).toEqual({ sksDinilai: 4, sksLulus: 4, mutu: 14, ipk: 350 });
	});
	it("belum ada nilai: 0, bukan NaN", () => {
		expect(hitungIpk([]).ipk).toBe(0);
	});
});
