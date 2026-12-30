import { describe, expect, test } from "bun:test";
import {
	CRM_TOTAL,
	canTakePraMagang,
	computeCrmChecklist,
	countOdsDone,
	crmStatusFor,
	praMagangMaxEnd,
} from "../src/lib/crm-checklist";

const lengkap = {
	isMonitoringParent: true,
	isMonitoringIndustry: true,
	isVocabComplete: true,
	practiceAttendance: true,
	odsDetails: Array.from({ length: 10 }, () => ({ isDone: true })),
	pramagangVideoStatus: "DISETUJUI",
	monthlyVideoStatus: "DISETUJUI",
	triDharmaDetails: [{ status: "DISETUJUI" }],
};

describe("computeCrmChecklist", () => {
	test("selalu 16 indikator (ODS 1–10), kosong = 0", () => {
		const r = computeCrmChecklist(null);
		expect(r.totalChecks).toBe(CRM_TOTAL);
		expect(r.completedCount).toBe(0);
	});

	test("lengkap = 16/16", () => {
		const r = computeCrmChecklist(lengkap);
		expect(r.completedCount).toBe(CRM_TOTAL);
		expect(r.isAllChecksDone).toBe(true);
	});

	test("tanpa video bulanan & Tri Dharma = 14/16, belum lengkap", () => {
		const r = computeCrmChecklist({
			...lengkap,
			monthlyVideoStatus: "BELUM_DIUNGGAH",
			triDharmaDetails: [],
		});
		expect(r.completedCount).toBe(14);
		expect(r.isAllChecksDone).toBe(false);
	});

	test("ODS dibaca dari JSON walau flag false, dan dari flag bila JSON kosong", () => {
		const dariJson = computeCrmChecklist({
			odsDetails: [{ isDone: true }, { isDone: true }],
			isOds1Report: false,
		});
		expect(
			dariJson.items.filter((i) => i.key.startsWith("ods") && i.done),
		).toHaveLength(2);
		const dariFlag = computeCrmChecklist({
			odsDetails: "[]",
			isOds3Report: true,
		});
		expect(dariFlag.items.find((i) => i.key === "ods3")?.done).toBe(true);
	});

	test("odsDetails string JSON tidak merusak", () => {
		const r = computeCrmChecklist({ odsDetails: '[{"isDone":true}]' });
		expect(r.items.find((i) => i.key === "ods1")?.done).toBe(true);
		expect(
			computeCrmChecklist({ odsDetails: "bukan json" }).completedCount,
		).toBe(0);
	});
});

describe("crmStatusFor", () => {
	test("ACC, AMAN, PROSES, BUTUH_PERHATIAN", () => {
		expect(crmStatusFor(16, 16, true)).toBe("ACC");
		expect(crmStatusFor(16, 16, false)).toBe("AMAN");
		expect(crmStatusFor(8, 16, false)).toBe("PROSES");
		expect(crmStatusFor(3, 16, false)).toBe("BUTUH_PERHATIAN");
	});
});

describe("pra magang", () => {
	const selesai = (n: number) => ({
		odsDetails: Array.from({ length: n }, () => ({ isDone: true })),
	});
	test("butuh ODS selesai minimal 5", () => {
		expect(canTakePraMagang(countOdsDone(selesai(4)))).toBe(false);
		expect(canTakePraMagang(countOdsDone(selesai(5)))).toBe(true);
		expect(countOdsDone(selesai(10))).toBe(10);
	});
	test("batas akhir 1 bulan sejak mulai", () => {
		expect(praMagangMaxEnd("2026-12-15")).toBe("2027-01-15");
		expect(praMagangMaxEnd("2026-12-15T00:00:00")).toBe("2027-01-15");
		// format timestamp dari DB (spasi) dan data tidak valid tidak boleh crash
		expect(praMagangMaxEnd("2026-10-20 00:00:00")).toBe("2026-11-20");
		expect(praMagangMaxEnd("bukan tanggal")).toBe("");
	});
});
