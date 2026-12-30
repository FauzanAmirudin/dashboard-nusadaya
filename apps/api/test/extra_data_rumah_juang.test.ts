import { describe, expect, test } from "bun:test";
import { normalizeExtraData } from "../src/lib/extra-data";

describe("normalizeExtraData: pilihan Rumah Juang dari form PMB", () => {
	test("Ya/true = ikut, selain itu tidak", () => {
		expect(normalizeExtraData({ rumahJuang: true }).rumahJuang).toBe(true);
		expect(normalizeExtraData({ rumahJuang: "Ya" }).rumahJuang).toBe(true);
		expect(normalizeExtraData({ rumahJuang: "Tidak" }).rumahJuang).toBe(false);
		expect(normalizeExtraData(undefined).rumahJuang).toBe(false);
	});
});
