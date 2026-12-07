import { describe, expect, it } from "bun:test";
import { coerceFormValues, FormValueError } from "../../lib/form-values";

describe("coerceFormValues", () => {
	it("menyimpan isian kosong sebagai NULL", () => {
		const out = coerceFormValues<Record<string, any>>({
			birthDate: "2005-01-02",
			ayahBirthDate: "",
			waliBirthDate: "  ",
			ibuBirthDate: null,
			graduationYear: "",
			batch: "",
			height: "",
			weight: "",
		});

		expect(out.birthDate).toBeInstanceOf(Date);
		for (const key of [
			"ayahBirthDate",
			"waliBirthDate",
			"ibuBirthDate",
			"graduationYear",
			"batch",
			"height",
			"weight",
		]) {
			expect(out[key]).toBeNull();
		}
	});

	it("mengubah teks angka menjadi angka", () => {
		const out = coerceFormValues<Record<string, any>>({
			graduationYear: "2024",
			batch: 17,
			height: "170.5",
			weight: "60",
		});

		expect(out).toEqual({
			graduationYear: 2024,
			batch: 17,
			height: 170.5,
			weight: 60,
		});
	});

	it("tidak menambah kolom yang tidak dikirim", () => {
		expect(coerceFormValues<Record<string, any>>({ name: "A" })).toEqual({
			name: "A",
		});
	});

	it.each([
		["ayahBirthDate", "abc"],
		["graduationYear", "dua ribu"],
		["batch", "17.5"],
		["height", "tinggi"],
	])("menolak nilai tidak valid pada %s", (field, value) => {
		expect(() => coerceFormValues({ [field]: value })).toThrow(FormValueError);
	});
});
