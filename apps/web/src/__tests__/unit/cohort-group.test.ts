import { describe, expect, it } from "bun:test";
import {
	type CohortStudentMetrics,
	groupByCohort,
	NO_COHORT_KEY,
} from "../../utils/panel-logic";

type Row = {
	student: { cohort?: string | number | null };
	m: CohortStudentMetrics;
};

const row = (
	cohort: Row["student"]["cohort"],
	status: CohortStudentMetrics["status"],
	completed = 0,
	total = 8,
	attendanceOk = false,
): Row => ({
	student: { cohort },
	m: { status, completed, total, attendanceOk },
});

const group = (rows: Row[]) => groupByCohort(rows, (r) => r.m);

describe("groupByCohort()", () => {
	it("mengembalikan array kosong untuk data kosong", () => {
		expect(group([])).toEqual([]);
	});

	it("mengelompokkan per angkatan, terbaru dulu", () => {
		const result = group([
			row("16", "ACC"),
			row("17", "PROSES"),
			row("18", "AMAN"),
			row("17", "ACC"),
		]);
		expect(result.map((g) => g.cohort)).toEqual(["18", "17", "16"]);
		expect(result.find((g) => g.cohort === "17")?.total).toBe(2);
	});

	it("menghitung sebaran status & absensi", () => {
		const [g] = group([
			row("17", "BUTUH_PERHATIAN", 1, 8, true),
			row("17", "PROSES", 4, 8),
			row("17", "AMAN", 8, 8, true),
			row("17", "ACC", 8, 8),
		]);
		expect(g.perhatian).toBe(1);
		expect(g.proses).toBe(1);
		expect(g.aman).toBe(1);
		expect(g.acc).toBe(1);
		expect(g.attendanceOk).toBe(2);
	});

	it("menghitung rata-rata progres dan aman terhadap total 0", () => {
		const [g] = group([row("17", "PROSES", 4, 8), row("17", "PROSES", 0, 0)]);
		expect(g.avgProgressPct).toBe(25);
	});

	it("menaruh mahasiswa tanpa angkatan di grup terakhir", () => {
		const result = group([
			row(null, "PROSES"),
			row("", "PROSES"),
			row(undefined, "ACC"),
			row(17, "ACC"),
		]);
		expect(result.map((g) => g.cohort)).toEqual(["17", NO_COHORT_KEY]);
		expect(result[1].total).toBe(3);
	});
});
