import { describe, expect, it } from "bun:test";
import { getFinancePaidFlags } from "../src/lib/finance-acc-requirements";
import { computeFinanceProgress } from "../src/lib/finance-progress";

const talangan = (tipe: "1_tahap" | "2_tahap", extra = {}) => ({
	metodePembayaran: "dana_talangan",
	talanganTipe: tipe,
	registrasiStatus: true,
	registrasiNominal: 10_000_000,
	mandiriSemesterNominal: 6_000_000,
	mandiriInterviewNominal: 5_000_000,
	t1InterviewNominal: 5_000_000,
	t2KeberangkatanNominal: 9_000_000,
	totalBiayaPendidikan: 30_000_000,
	...extra,
});

describe("Aturan lunas dana talangan", () => {
	it("semester 1 belum dibayar: tidak lunas di skema 1 maupun 2 tahap", () => {
		for (const tipe of ["1_tahap", "2_tahap"] as const) {
			expect(getFinancePaidFlags(talangan(tipe)).semester).toBe(false);
			expect(
				getFinancePaidFlags(talangan(tipe, { mandiriSemesterStatus: true }))
					.semester,
			).toBe(true);
			expect(
				getFinancePaidFlags(talangan(tipe, { t1SemesterStatus: true }))
					.semester,
			).toBe(true);
		}
	});

	it("kontrak: 1 tahap dibayar sendiri, 2 tahap lewat talangan", () => {
		const sendiri = { mandiriInterviewStatus: true };
		const talang = { t1InterviewStatus: true };
		const lunas = (tipe: "1_tahap" | "2_tahap", x: object) =>
			getFinancePaidFlags(talangan(tipe, x)).interview;
		expect(lunas("1_tahap", {})).toBe(false);
		expect(lunas("1_tahap", sendiri)).toBe(true);
		expect(lunas("1_tahap", talang)).toBe(false);
		expect(lunas("2_tahap", sendiri)).toBe(false);
		expect(lunas("2_tahap", talang)).toBe(true);
	});

	it("mengalihkan semester 1 tidak ikut melunasi Tahap 1", () => {
		const p = computeFinanceProgress(
			talangan("2_tahap", {
				t1SemesterStatus: true,
				t1SemesterNominalTotal: 6_000_000,
			}),
		);
		const item = (key: string) => p.items.find((i) => i.key === key);
		expect(item("semester")?.status).toBe(true);
		expect(item("tahap_1")).toMatchObject({
			status: false,
			nominal: 11_000_000,
		});
		expect(p.totalTerbayar).toBe(10_000_000);
	});

	it("1 tahap: cicilan semester dan kontrak yang dibayar sendiri ikut terhitung", () => {
		const p = computeFinanceProgress(
			talangan("1_tahap", { mandiriInterviewStatus: true }),
			[{ installments: [{ nominalPaid: 2_000_000 }] }],
		);
		expect(p.items.map((i) => i.key)).toEqual([
			"registrasi",
			"semester",
			"interview",
			"tahap_2",
			"admin_talangan",
		]);
		expect(p.totalTerbayar).toBe(17_000_000);
	});
});
