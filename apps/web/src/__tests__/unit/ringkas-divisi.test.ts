import { describe, expect, it } from "bun:test";
import { calculateOverallStatus, ringkasDivisi } from "@/utils/status";

const p = (id: string, completed: number, total: number, isAcc = false) => ({
	id,
	name: id,
	completed,
	total,
	isAcc,
});

describe("Ringkasan 5 divisi di Status Akhir", () => {
	it("Dosen per MK dihitung di Akademik dan namanya formal", () => {
		const r = ringkasDivisi([
			p("pmb", 1, 1, true),
			p("crm", 1, 1, true),
			p("finance", 1, 1, true),
			p("akademik", 8, 8, true),
			p("dosen", 3, 6),
			p("magang", 1, 1, true),
		]);
		expect(r.map((d) => d.id)).toEqual([
			"pmb",
			"crm",
			"finance",
			"akademik",
			"magang",
		]);
		expect(r[2]?.name).toBe("Keuangan");
		expect(r[3]).toMatchObject({ completed: 11, total: 14, status: "ACC" });
		expect(calculateOverallStatus(r)).toBe("ACC");
	});
	it("Akademik belum siap selama nilai dari Dosen belum lengkap", () => {
		const [a] = ringkasDivisi([p("akademik", 8, 8), p("dosen", 3, 6)]);
		expect(a?.status).toBe("PROSES");
	});
});
