/**
 * Konversi nilai teks dari formulir publik ke tipe kolom database.
 * Isian yang dikosongkan pengguna ("") disimpan sebagai NULL, karena
 * PostgreSQL/Drizzle tidak menerima string kosong untuk kolom tanggal dan angka.
 */

const DATE_FIELDS = [
	"birthDate",
	"ayahBirthDate",
	"ibuBirthDate",
	"waliBirthDate",
] as const;
const INTEGER_FIELDS = ["graduationYear", "batch"] as const;
const DECIMAL_FIELDS = ["height", "weight"] as const;

export class FormValueError extends Error {
	constructor(public readonly field: string) {
		super(`Nilai tidak valid pada kolom ${field}`);
		this.name = "FormValueError";
	}
}

function isBlank(value: unknown): boolean {
	return value === null || (typeof value === "string" && value.trim() === "");
}

export function coerceFormValues<T extends Record<string, any>>(data: T): T {
	const target = data as Record<string, any>;

	const convert = (
		fields: readonly string[],
		parse: (value: any) => Date | number,
		isValid: (parsed: any) => boolean,
	) => {
		for (const field of fields) {
			// Tidak dikirim: biarkan, supaya nilai tersimpan tidak berubah
			if (target[field] === undefined) continue;
			if (isBlank(target[field])) {
				target[field] = null;
				continue;
			}
			const parsed = parse(target[field]);
			if (!isValid(parsed)) throw new FormValueError(field);
			target[field] = parsed;
		}
	};

	convert(
		DATE_FIELDS,
		(v) => new Date(v),
		(d: Date) => !Number.isNaN(d.getTime()),
	);
	convert(INTEGER_FIELDS, Number, Number.isInteger);
	convert(DECIMAL_FIELDS, Number, Number.isFinite);

	return data;
}
