/**
 * Aturan revisi formulir PMB: setelah ditolak, pendaftar hanya boleh mengubah
 * kolom yang ditandai admin. Kolom yang masih kosong tetap boleh diisi.
 */

const TAB_KEYS: Record<number, string[]> = {
	0: [
		"profilePhotoUrl",
		"name",
		"nickname",
		"email",
		"phone",
		"birthPlace",
		"birthDate",
		"gender",
		"religion",
		"nationality",
		"livingWith",
		"addressStreet",
		"addressNo",
		"addressRt",
		"addressRw",
		"addressVillage",
		"addressDistrict",
		"addressCity",
		"addressProvince",
	],
	1: [
		"schoolOrigin",
		"schoolMajor",
		"graduationYear",
		"schoolAddress",
		"program",
		"subProgram",
		"classType",
		"batch",
		"academicYear",
		"extraData.lastEducation",
		"extraData.priorCollege",
	],
	2: [
		"bloodType",
		"height",
		"weight",
		"clothingSize",
		"diseaseHistory",
		"congenitalDisease",
		"colorBlindTest",
		"hasTattoo",
		"hasPiercingNonStandard",
		"hasMajorSurgeryHistory",
		"hasChronicDisease",
		"mcuConsentAgreed",
		"extraData.hasBoneFracture",
		"extraData.boneFractureLocation",
		"extraData.boneFractureYear",
		"extraData.hasSurgery",
		"extraData.surgeryType",
		"extraData.surgeryYear",
	],
	3: [
		"waliName",
		"waliBirthPlace",
		"waliBirthDate",
		"waliReligion",
		"waliNationality",
		"waliEducation",
		"waliJob",
		"waliAddress",
		"waliPhone",
		"waliEmail",
		"waliGuardianRelation",
		"extraData.waliIncome",
	],
	4: [
		"ayahName",
		"ayahBirthPlace",
		"ayahBirthDate",
		"ayahReligion",
		"ayahNationality",
		"ayahEducation",
		"ayahJob",
		"ayahAddress",
		"ayahPhone",
		"ayahEmail",
		"ayahStatus",
		"extraData.ayahIncome",
	],
	5: [
		"ibuName",
		"ibuBirthPlace",
		"ibuBirthDate",
		"ibuReligion",
		"ibuNationality",
		"ibuEducation",
		"ibuJob",
		"ibuAddress",
		"ibuPhone",
		"ibuEmail",
		"ibuStatus",
		"extraData.ibuIncome",
	],
	6: [
		"period",
		"rekomendasi",
		"timVisit",
		"timSosialisasi",
		"roReferral",
		"mitraSponsor",
		"koordinator",
		"referralCategory",
		"referralInstitutionName",
		"referralContactName",
		"referralContactPhone",
		"emergencyContacts",
		"recommendedBy",
		"recommenderName",
		"friendContacts",
	],
};

/** Satu tanda dari admin bisa mencakup beberapa kolom yang saling terkait */
const FIELD_GROUPS: Record<string, string[]> = {
	addressStreet: [
		"addressStreet",
		"addressNo",
		"addressVillage",
		"addressDistrict",
	],
	addressRt: ["addressRt", "addressRw"],
	addressCity: [
		"addressCity",
		"addressProvince",
		"addressDistrict",
		"addressVillage",
	],
	cohort: ["batch", "academicYear"],
	academicYear: ["batch", "academicYear"],
	program: ["program", "subProgram"],
	schoolOrigin: [
		"schoolOrigin",
		"extraData.lastEducation",
		"extraData.priorCollege",
	],
	diseaseHistory: ["diseaseHistory"],
	hasMajorSurgeryHistory: [
		"hasMajorSurgeryHistory",
		"extraData.hasSurgery",
		"extraData.surgeryType",
		"extraData.surgeryYear",
		"extraData.hasBoneFracture",
		"extraData.boneFractureLocation",
		"extraData.boneFractureYear",
	],
	ayahJob: ["ayahJob", "extraData.ayahIncome"],
	ibuJob: ["ibuJob", "extraData.ibuIncome"],
	waliJob: ["waliJob", "extraData.waliIncome"],
	waliGuardianRelation: TAB_KEYS[3],
	referralCategory: [
		"referralCategory",
		"referralInstitutionName",
		"referralContactName",
		"referralContactPhone",
	],
	emergencyContactName: ["emergencyContacts"],
	emergencyContactPhone: ["emergencyContacts"],
	emergencyContactRelation: ["emergencyContacts"],
	recommendedBy: ["recommendedBy", "recommenderName"],
};

const PRE_MCU_FLAGS = new Set([
	"hasTattoo",
	"hasPiercingNonStandard",
	"hasChronicDisease",
	"hasMajorSurgeryHistory",
]);

export interface RevisionMarks {
	rejectedTabs?: unknown;
	rejectedFields?: unknown;
	waliGuardianRelation?: unknown;
}

/** null = tidak dibatasi (admin tidak menandai apa pun) */
export function editableKeys(marks: RevisionMarks): Set<string> | null {
	const fields = Array.isArray(marks.rejectedFields)
		? (marks.rejectedFields as { fieldKey: string; tabIndex: number }[])
		: [];
	const tabs = Array.isArray(marks.rejectedTabs)
		? (marks.rejectedTabs as number[])
		: [];
	if (fields.length === 0 && tabs.length === 0) return null;

	const keys = new Set<string>();
	for (const { fieldKey } of fields) {
		for (const key of FIELD_GROUPS[fieldKey] ?? [fieldKey]) keys.add(key);
	}
	// Tab ditandai tanpa rincian kolom: seluruh tab boleh diperbaiki
	for (const tab of tabs) {
		if (!fields.some((f) => f.tabIndex === tab)) {
			for (const key of TAB_KEYS[tab] ?? []) keys.add(key);
		}
	}
	// Wali yang sama dengan ayah/ibu ikut berubah bersama sumbernya
	const mirror =
		marks.waliGuardianRelation === "Ayah Kandung"
			? "ayah"
			: marks.waliGuardianRelation === "Ibu Kandung"
				? "ibu"
				: null;
	if (mirror) {
		for (const key of [...keys]) {
			if (key.startsWith(mirror)) {
				keys.add(`wali${key.slice(mirror.length)}`);
			}
			if (key === `extraData.${mirror}Income`) keys.add("extraData.waliIncome");
		}
	}
	return keys;
}

function isEmpty(key: string, value: unknown): boolean {
	if (value === null || value === undefined || value === "") return true;
	if (key === "mcuConsentAgreed") return value === false;
	if (key === "friendContacts")
		return !Array.isArray(value) || value.length < 3;
	if (Array.isArray(value)) return value.length === 0;
	return false;
}

/**
 * Kembalikan data kiriman dengan kolom terkunci dikembalikan ke nilai lama.
 * Kolom terkunci dikeluarkan dari data update sehingga nilainya tidak berubah.
 */
export function applyRevisionLock(
	incoming: Record<string, any>,
	existing: Record<string, any>,
	editable: Set<string> | null,
): Record<string, any> {
	if (!editable) return incoming;
	const result: Record<string, any> = { ...incoming };

	for (const key of Object.keys(result)) {
		if (key === "extraData") continue;
		// Respons lama belum pernah ditanya Pra-MCU: false di sana bukan jawaban
		if (PRE_MCU_FLAGS.has(key) && !existing.colorBlindTest) continue;
		if (!editable.has(key) && !isEmpty(key, existing[key])) delete result[key];
	}

	if (result.extraData) {
		const old = (existing.extraData ?? {}) as Record<string, unknown>;
		const merged: Record<string, unknown> = { ...result.extraData };
		for (const [key, value] of Object.entries(old)) {
			if (!editable.has(`extraData.${key}`) && !isEmpty(key, value)) {
				merged[key] = value;
			}
		}
		result.extraData = merged;
	}
	return result;
}

// Sama dengan MANDIRI_RECOMMENDER di apps/web/src/lib/recommenders.ts
const SELF_RECOMMENDER = "Media Sosial / Website / Brosur (Mandiri)";

/** Syarat wajib yang sama dengan validasi di halaman formulir */
export function missingRequiredAnswers(
	data: Record<string, any>,
	selfRecommender = SELF_RECOMMENDER,
): string[] {
	const missing: string[] = [];
	const text = (v: unknown) => String(v ?? "").trim();

	if (!text(data.name)) missing.push("Nama lengkap");
	const emergency = Array.isArray(data.emergencyContacts)
		? data.emergencyContacts
		: [];
	if (!emergency.some((c: any) => text(c?.name) && text(c?.phone))) {
		missing.push("Kontak darurat keluarga");
	}
	const friends = (
		Array.isArray(data.friendContacts) ? data.friendContacts : []
	).filter((f: any) => text(f?.name) && text(f?.phone));
	if (friends.length < 3 || friends.length > 5) {
		missing.push("Kontak teman / rekan (3 sampai 5 nomor)");
	}
	if (!text(data.recommendedBy)) {
		missing.push("Siapa yang merekomendasikan Anda");
	} else if (
		text(data.recommendedBy) !== selfRecommender &&
		!text(data.recommenderName)
	) {
		missing.push("Nama yang merekomendasikan");
	}
	return missing;
}
