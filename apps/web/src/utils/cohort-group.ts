import type { PanelStatusType } from "./status";

/** Ringkasan dasbor akademik per angkatan. Diekspor ulang dari panel-logic.ts. */

/** Kunci grup untuk mahasiswa yang belum punya angkatan. */
export const NO_COHORT_KEY = "tanpa";

export interface CohortStudentMetrics {
	status: PanelStatusType;
	completed: number;
	total: number;
	attendanceOk: boolean;
}

export interface CohortGroup {
	/** Nomor angkatan sebagai string, atau NO_COHORT_KEY. */
	cohort: string;
	total: number;
	perhatian: number;
	proses: number;
	aman: number;
	acc: number;
	attendanceOk: number;
	/** Rata-rata progres checklist (0–100), dibulatkan. */
	avgProgressPct: number;
}

/**
 * Kelompokkan mahasiswa per angkatan (terbaru dulu, "tanpa angkatan" di akhir).
 * Metrik per mahasiswa dihitung pemanggil lewat `metricsOf` agar fungsi ini
 * tidak bergantung pada bentuk data panel tertentu.
 */
export function groupByCohort<T extends { student?: { cohort?: unknown } }>(
	data: T[],
	metricsOf: (row: T) => CohortStudentMetrics,
): CohortGroup[] {
	const map = new Map<string, { group: CohortGroup; pctSum: number }>();
	for (const row of data) {
		const raw = row.student?.cohort;
		const key =
			raw === null || raw === undefined || String(raw).trim() === ""
				? NO_COHORT_KEY
				: String(raw);
		let entry = map.get(key);
		if (!entry) {
			entry = {
				group: {
					cohort: key,
					total: 0,
					perhatian: 0,
					proses: 0,
					aman: 0,
					acc: 0,
					attendanceOk: 0,
					avgProgressPct: 0,
				},
				pctSum: 0,
			};
			map.set(key, entry);
		}
		const m = metricsOf(row);
		const g = entry.group;
		g.total += 1;
		if (m.status === "BUTUH_PERHATIAN") g.perhatian += 1;
		else if (m.status === "PROSES") g.proses += 1;
		else if (m.status === "AMAN") g.aman += 1;
		else if (m.status === "ACC") g.acc += 1;
		if (m.attendanceOk) g.attendanceOk += 1;
		entry.pctSum += m.total > 0 ? (m.completed / m.total) * 100 : 0;
	}
	const groups = Array.from(map.values()).map(({ group, pctSum }) => ({
		...group,
		avgProgressPct: Math.round(pctSum / group.total),
	}));
	return groups.sort((a, b) => {
		if (a.cohort === NO_COHORT_KEY) return 1;
		if (b.cohort === NO_COHORT_KEY) return -1;
		const numA = Number(a.cohort);
		const numB = Number(b.cohort);
		if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numB - numA;
		return b.cohort.localeCompare(a.cohort);
	});
}
