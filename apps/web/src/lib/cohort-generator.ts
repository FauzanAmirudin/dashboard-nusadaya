export type SemesterType = "ganjil" | "genap";

export interface DynamicCohortOption {
	cohort: number;
	academicYear: string;
	semesterType?: SemesterType;
	label: string;
	isCurrent?: boolean;
}

/**
 * Aturan angkatan (keputusan 1 Des 2026: tiap semester ada angkatan baru):
 * - Angkatan 17 ke atas dihitung PER SEMESTER:
 *   17 = Ganjil 2026/2027, 18 = Genap 2026/2027, 19 = Ganjil 2027/2028, dst.
 * - Angkatan di bawah 17 adalah angkatan lama (per tahun, tahun awal - 2009)
 *   dan dibiarkan apa adanya supaya data lama tidak perlu dimigrasi.
 * Cermin di server: apps/api/src/lib/cohort.ts (jaga agar sama).
 */
export const FIRST_SEMESTER_COHORT = 17;
export const FIRST_SEMESTER_YEAR = 2026;
const LEGACY_BASE_YEAR = 2009;

/**
 * Nomor angkatan dari tahun awal ajaran + semester masuk.
 * Contoh: (2026, ganjil) -> 17, (2026, genap) -> 18, (2027, ganjil) -> 19
 * Tahun sebelum 2026 memakai aturan lama per tahun: 2025 -> 16
 */
export function calculateCohortFromYear(
	startYear: number,
	semesterType: SemesterType = "ganjil",
): number {
	if (startYear < FIRST_SEMESTER_YEAR) return startYear - LEGACY_BASE_YEAR;
	return (
		FIRST_SEMESTER_COHORT +
		(startYear - FIRST_SEMESTER_YEAR) * 2 +
		(semesterType === "genap" ? 1 : 0)
	);
}

/** Tahun awal ajaran dari nomor angkatan. Contoh: 17 -> 2026, 18 -> 2026, 19 -> 2027 */
export function calculateYearFromCohort(cohort: number): number {
	if (cohort < FIRST_SEMESTER_COHORT) return cohort + LEGACY_BASE_YEAR;
	return FIRST_SEMESTER_YEAR + Math.floor((cohort - FIRST_SEMESTER_COHORT) / 2);
}

/** Semester masuk dari nomor angkatan (null untuk angkatan lama per tahun). */
export function getSemesterTypeFromCohort(cohort: number): SemesterType | null {
	if (cohort < FIRST_SEMESTER_COHORT) return null;
	return (cohort - FIRST_SEMESTER_COHORT) % 2 === 0 ? "ganjil" : "genap";
}

/** Rentang tahun ajaran dari nomor angkatan. Contoh: 17 -> "2026/2027", 19 -> "2027/2028" */
export function getAcademicYearFromCohort(cohort: number): string {
	const startYear = calculateYearFromCohort(cohort);
	return `${startYear}/${startYear + 1}`;
}

function buildOption(
	startYear: number,
	semesterType: SemesterType,
	isCurrent: boolean,
): DynamicCohortOption {
	const cohort = calculateCohortFromYear(startYear, semesterType);
	const academicYear = `${startYear}/${startYear + 1}`;
	// Tanpa Ganjil/Genap: tiap semester sudah punya nomor angkatan sendiri.
	return {
		cohort,
		academicYear,
		semesterType: startYear < FIRST_SEMESTER_YEAR ? undefined : semesterType,
		label: `Angkatan ${cohort} (${academicYear})${isCurrent ? " - Aktif" : ""}`,
		isCurrent,
	};
}

/**
 * Penerimaan yang sedang dibuka: Jan–Jul -> Ganjil tahun berjalan (intake utama
 * berikutnya); Agu–Des -> Genap tahun ajaran berjalan (intake Februari).
 */
function getCurrentIntake(referenceDate: Date): {
	startYear: number;
	semesterType: SemesterType;
} {
	const year = referenceDate.getFullYear();
	return referenceDate.getMonth() <= 6
		? { startYear: year, semesterType: "ganjil" }
		: { startYear: year, semesterType: "genap" };
}

/**
 * Opsi angkatan: dari 2 tahun lalu sampai 2 tahun ke depan. Mulai tahun 2026
 * tiap tahun punya dua angkatan (Ganjil & Genap).
 */
export function getDynamicCohortOptions(
	referenceDate: Date = new Date(),
): DynamicCohortOption[] {
	const current = getCurrentIntake(referenceDate);
	const options: DynamicCohortOption[] = [];
	for (let offset = -2; offset <= 2; offset++) {
		const startYear = referenceDate.getFullYear() + offset;
		const semesters: SemesterType[] =
			startYear < FIRST_SEMESTER_YEAR ? ["ganjil"] : ["ganjil", "genap"];
		for (const semesterType of semesters) {
			options.push(
				buildOption(
					startYear,
					semesterType,
					startYear === current.startYear &&
						semesterType === current.semesterType,
				),
			);
		}
	}
	return options;
}

/** Opsi angkatan default: penerimaan yang sedang dibuka. */
export function getDefaultCohortOption(
	referenceDate: Date = new Date(),
): DynamicCohortOption {
	const { startYear, semesterType } = getCurrentIntake(referenceDate);
	return buildOption(startYear, semesterType, true);
}
