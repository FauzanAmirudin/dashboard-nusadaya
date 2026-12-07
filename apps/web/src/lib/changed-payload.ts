/**
 * Kirim hanya yang benar-benar diubah pengguna, supaya form yang sudah lama
 * terbuka tidak menimpa perubahan orang lain atau isian yang tidak ditampilkan.
 * Isian yang dikosongkan dikirim sebagai null.
 */
type Payload = Record<string, unknown>;

const isBlank = (value: unknown) => value === undefined || value === "";

/** Ubah isian kosong dalam objek menjadi null agar server mengosongkannya */
export function blankToNull<T extends Payload>(row: T): T {
	return Object.fromEntries(
		Object.entries(row).map(([k, v]) => [k, isBlank(v) ? null : v]),
	) as T;
}

export function changedPayload(
	before: Payload,
	after: Payload,
	options: {
		/** Selalu dikirim walau tidak berubah */
		always?: string[];
		/** Satu berubah, seluruh kelompok dikirim */
		groups?: string[][];
	} = {},
): Payload {
	const differs = (key: string) =>
		JSON.stringify(after[key]) !== JSON.stringify(before[key]);
	const keys = new Set(Object.keys(after).filter(differs));
	for (const group of options.groups ?? []) {
		if (group.some((key) => keys.has(key))) {
			for (const key of group) keys.add(key);
		}
	}
	for (const key of options.always ?? []) keys.add(key);

	const result: Payload = {};
	for (const key of keys) {
		result[key] = isBlank(after[key]) ? null : after[key];
	}
	return result;
}

export const STUDENT_PAYLOAD_OPTIONS = {
	always: ["name", "program", "cohort"],
	groups: [
		["hasBoneFracture", "boneFractureLocation", "boneFractureYear"],
		["hasSurgery", "surgeryType", "surgeryYear"],
	],
};
