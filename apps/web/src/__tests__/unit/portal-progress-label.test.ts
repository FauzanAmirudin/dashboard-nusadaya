import { describe, expect, it } from "bun:test";
import {
	getPanelProgressInfo,
	kesiapanOf,
} from "@/components/mahasiswa/portal-shared";

describe("Label progres Halaman Saya memakai jumlah dari server", () => {
	it("Magang", () => {
		expect(
			getPanelProgressInfo("internship", {
				praPasporCompleted: 13,
				praPasporTotal: 13,
				mainCompleted: 14,
				mainTotal: 14,
			}).label,
		).toBe("Pra-paspor 13/13 · tahapan 14/14");
	});
	it("CRM", () => {
		expect(
			getPanelProgressInfo("crm", { completedItems: 16, totalItems: 16 }).label,
		).toStartWith("16/16 kriteria");
	});
});

describe("Status kesiapan di beranda", () => {
	const acc = { isAcc: true };
	const semua = {
		pmb: acc,
		crm: acc,
		finance: acc,
		academic: acc,
		internship: acc,
	};
	it("mengikuti ACC divisi dan persetujuan Direktur", () => {
		expect(kesiapanOf(null)).toBeNull();
		expect(kesiapanOf({ ...semua, crm: { isAcc: false } })?.label).toBe(
			"Dalam proses",
		);
		expect(kesiapanOf(semua)?.label).toBe("Semua divisi selesai");
		expect(
			kesiapanOf({ ...semua, finalDecision: { isApprovedByDirector: true } })
				?.label,
		).toBe("Siap berangkat");
	});
});
