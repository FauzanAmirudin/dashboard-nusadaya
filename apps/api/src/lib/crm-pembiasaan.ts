/**
 * Syarat persetujuan Kehadiran & Pembiasaan oleh CRM (practiceAttendance).
 * Setiap jenis pembiasaan harus punya sesi tercatat dan kehadiran >= 80%.
 * Dulu persetujuan bisa diberikan walau seluruh pembiasaan 0/0 sesi.
 *
 * Cermin di web: checkPembiasaanEligible (apps/web/src/utils/panel-logic.ts).
 */
export const PEMBIASAAN_MIN_RATE = 80;

export interface PembiasaanGroup {
	label: string;
	total: number;
	present: number;
}

export function checkPembiasaanEligible(groups: PembiasaanGroup[]): {
	ok: boolean;
	blockers: string[];
} {
	const blockers: string[] = [];
	for (const g of groups) {
		if (!g.total || g.total <= 0) {
			blockers.push(`${g.label}: belum ada sesi tercatat`);
			continue;
		}
		const rate = Math.round((g.present / g.total) * 100);
		if (rate < PEMBIASAAN_MIN_RATE) {
			blockers.push(`${g.label}: ${rate}% (min. ${PEMBIASAAN_MIN_RATE}%)`);
		}
	}
	return { ok: blockers.length === 0, blockers };
}

type AttendanceAggregate = {
	attendancePiketTotal?: number | null;
	attendancePiketPresent?: number | null;
	attendanceBarisTotal?: number | null;
	attendanceBarisPresent?: number | null;
	attendanceOdsTotal?: number | null;
	attendanceOdsPresent?: number | null;
	attendancePramagangTotal?: number | null;
	attendancePramagangPresent?: number | null;
};

/** Empat jenis pembiasaan dari agregat presensi (`academic_data`) */
export function pembiasaanGroups(
	acad: AttendanceAggregate | null | undefined,
): PembiasaanGroup[] {
	return [
		{
			label: "Piket",
			total: acad?.attendancePiketTotal ?? 0,
			present: acad?.attendancePiketPresent ?? 0,
		},
		{
			label: "Baris Pagi",
			total: acad?.attendanceBarisTotal ?? 0,
			present: acad?.attendanceBarisPresent ?? 0,
		},
		{
			label: "ODS",
			total: acad?.attendanceOdsTotal ?? 0,
			present: acad?.attendanceOdsPresent ?? 0,
		},
		{
			label: "Pra-Magang",
			total: acad?.attendancePramagangTotal ?? 0,
			present: acad?.attendancePramagangPresent ?? 0,
		},
	];
}

/**
 * Jenis pembiasaan yang baru saja turun ke bawah batas. Yang sudah di bawah
 * batas sebelumnya, atau belum punya sesi, tidak dihitung: persetujuan lama
 * tidak ikut dicabut hanya karena presensi disinkronkan ulang.
 */
export function newlyBelowMinimum(
	before: PembiasaanGroup[],
	after: PembiasaanGroup[],
): PembiasaanGroup[] {
	const below = (g?: PembiasaanGroup) =>
		Boolean(g && g.total > 0) &&
		Math.round((g!.present / g!.total) * 100) < PEMBIASAAN_MIN_RATE;
	return after.filter((g, i) => below(g) && !below(before[i]));
}
