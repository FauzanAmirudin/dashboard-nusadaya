import { describe, expect, it } from "bun:test";
import { kodeMk, semesterTeks } from "../../components/common/DokumenAkademik";

describe("dokumen akademik", () => {
	it("kode MK dicetak tanpa akhiran kelas dan angkatan", () => {
		expect(kodeMk("MKK-09-KelasA-16")).toBe("MKK-09");
		expect(kodeMk("MKWK-01-KelasB-17")).toBe("MKWK-01");
		expect(kodeMk("MKWI0103")).toBe("MKWI0103");
		expect(kodeMk(null)).toBe("-");
	});
	it("semester ditulis dengan ejaannya", () => {
		expect(semesterTeks(6)).toBe("6 (Enam)");
		expect(semesterTeks(11)).toBe("11");
	});
});
