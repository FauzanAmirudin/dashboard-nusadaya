/**
 * Kunci kolom saat revisi formulir publik. Aturannya sama dengan
 * apps/api/src/lib/form-revision.ts: server tetap penentu akhir.
 */
const EXTRA_KEYS = new Set([
	"lastEducation",
	"priorCollege",
	"ayahIncome",
	"ibuIncome",
	"waliIncome",
	"hasBoneFracture",
	"boneFractureLocation",
	"boneFractureYear",
	"hasSurgery",
	"surgeryType",
	"surgeryYear",
]);

const ALIASES: Record<string, string> = {
	cohort: "batch",
	nationalityOther: "nationality",
	ayahNationalityOther: "ayahNationality",
	ibuNationalityOther: "ibuNationality",
	waliNationalityOther: "waliNationality",
	clothingSizeOther: "clothingSize",
	hasStudiedCollege: "priorCollege",
	waliRole: "waliGuardianRelation",
};

const PRE_MCU_FLAGS = new Set([
	"hasTattoo",
	"hasPiercingNonStandard",
	"hasChronicDisease",
	"hasMajorSurgeryHistory",
]);

function isEmpty(key: string, value: unknown): boolean {
	if (value === null || value === undefined || value === "") return true;
	if (key === "mcuConsentAgreed") return value === false;
	if (key === "friendContacts")
		return !Array.isArray(value) || value.length < 3;
	if (Array.isArray(value)) return value.length === 0;
	return false;
}

/** Nama isian formulir yang tidak boleh diubah pada revisi ini */
export function lockedFormKeys(
	formKeys: string[],
	editableKeys: string[] | null | undefined,
	existing: Record<string, any>,
): Set<string> {
	const locked = new Set<string>();
	if (!editableKeys) return locked;
	const editable = new Set(editableKeys);
	for (const formKey of formKeys) {
		const key = ALIASES[formKey] ?? formKey;
		const inExtra = EXTRA_KEYS.has(key);
		if (editable.has(inExtra ? `extraData.${key}` : key)) continue;
		// Respons lama belum pernah ditanya Pra-MCU
		if (PRE_MCU_FLAGS.has(key) && !existing.colorBlindTest) continue;
		const value = inExtra ? existing.extraData?.[key] : existing[key];
		if (!isEmpty(key, value)) locked.add(formKey);
	}
	return locked;
}

/** Kembalikan kolom terkunci ke nilai sebelumnya */
export function revertLocked<T extends Record<string, any>>(
	prev: T,
	next: T,
	locked: Set<string>,
): { value: T; rejected: boolean } {
	if (locked.size === 0) return { value: next, rejected: false };
	const value: Record<string, any> = { ...next };
	let reverted = 0;
	let accepted = 0;
	for (const key of Object.keys(next)) {
		if (JSON.stringify(next[key]) === JSON.stringify(prev[key])) continue;
		if (locked.has(key)) {
			value[key] = prev[key];
			reverted++;
		} else {
			accepted++;
		}
	}
	return { value: value as T, rejected: reverted > 0 && accepted === 0 };
}
