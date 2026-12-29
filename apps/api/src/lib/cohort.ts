/**
 * Aturan angkatan di server (cermin apps/web/src/lib/cohort-generator.ts).
 * Angkatan 17 ke atas per SEMESTER: 17 = Ganjil 2026/2027, 18 = Genap 2026/2027,
 * 19 = Ganjil 2027/2028. Angkatan < 17 = angkatan lama per tahun (tahun awal - 2009).
 */
const FIRST_SEMESTER_COHORT = 17;
const FIRST_SEMESTER_YEAR = 2026;
const LEGACY_BASE_YEAR = 2009;

export function cohortFromStartYear(
	startYear: number,
	semesterType: "ganjil" | "genap" = "ganjil",
): number {
	if (startYear < FIRST_SEMESTER_YEAR) return startYear - LEGACY_BASE_YEAR;
	return (
		FIRST_SEMESTER_COHORT +
		(startYear - FIRST_SEMESTER_YEAR) * 2 +
		(semesterType === "genap" ? 1 : 0)
	);
}

export function startYearFromCohort(cohort: number): number {
	if (cohort < FIRST_SEMESTER_COHORT) return cohort + LEGACY_BASE_YEAR;
	return FIRST_SEMESTER_YEAR + Math.floor((cohort - FIRST_SEMESTER_COHORT) / 2);
}

/** Pola TypeBox tahun ajaran "YYYY/YYYY" (cek tahun kedua = +1 lewat isValidAcademicYear). */
export const ACADEMIC_YEAR_PATTERN = "^\\d{4}/\\d{4}$";

/** Tahun ajaran sah: "2026/2027" (tahun kedua tepat tahun pertama + 1). */
export function isValidAcademicYear(value?: string | null): boolean {
	const m = /^(\d{4})\/(\d{4})$/.exec(value ?? "");
	return Boolean(m) && Number(m?.[2]) === Number(m?.[1]) + 1;
}

export const INVALID_ACADEMIC_YEAR_MESSAGE =
	"Tahun ajaran harus berformat YYYY/YYYY dengan tahun kedua = tahun pertama + 1, contoh 2026/2027.";

/** Tahun ajaran dari nomor angkatan. 17 -> "2026/2027", 18 -> "2026/2027", 16 -> "2025/2026" */
export function academicYearFromCohort(cohort: number): string {
	const y = startYearFromCohort(cohort);
	return `${y}/${y + 1}`;
}

/** Kode semester gaya PDDikti untuk ekspor: ("2026/2027", ganjil) -> "20261", genap -> "20262". */
export function semesterCode(
	academicYear: string | null | undefined,
	semesterType: string | null | undefined,
): string | null {
	if (!isValidAcademicYear(academicYear)) return null;
	if (semesterType !== "ganjil" && semesterType !== "genap") return null;
	return `${academicYear?.slice(0, 4)}${semesterType === "ganjil" ? 1 : 2}`;
}
