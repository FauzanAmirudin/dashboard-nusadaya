import { describe, expect, it } from "bun:test";
import { isPasFotoLengkap, PAS_FOTO_TYPES } from "../src/lib/pas-foto";

describe("standar pas foto", () => {
	it("ada 4 jenis dengan kunci unik", () => {
		expect(PAS_FOTO_TYPES.length).toBe(4);
		expect(new Set(PAS_FOTO_TYPES.map((t) => t.key)).size).toBe(4);
	});
	it("lengkap hanya bila keempat jenis ada", () => {
		const all = {
			pasFotoMerah: true,
			pasFotoPutih: true,
			pasFotoBadan: true,
			pasFotoSenyum: true,
		};
		expect(isPasFotoLengkap(all)).toBe(true);
		expect(isPasFotoLengkap({ ...all, pasFotoSenyum: false })).toBe(false);
		expect(isPasFotoLengkap({})).toBe(false);
	});
});
