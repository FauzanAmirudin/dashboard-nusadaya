export type KehadiranTabKey = "all-service" | "kuliah" | "piket";

export interface AllServiceStudentItem {
	id: number;
	nim: string;
	name: string;
	cohort: number;
	rombel: string;
	program: string;
	subProgram: string;
	kuliah: {
		totalMeetings: number;
		presentCount: number;
		rate: number;
	};
	piket: {
		totalSessions: number;
		presentCount: number;
		rate: number;
	};
	barisPagi: {
		totalSessions: number;
		tepatWaktuCount: number;
		terlambatCount: number;
		rate: number;
	};
	allServiceScore: number;
	allServiceStatus: "DISIPLIN" | "PERLU_PEMBINAAN" | "KRITIS";
}

/** Satu-satunya penanda status: merah bila ada sesi dan kehadiran di bawah 70%. */
export const LOW_ATTENDANCE_RATE = 70;

export function rateTextClass(rate: number, total: number): string {
	return total > 0 && rate < LOW_ATTENDANCE_RATE
		? "text-rose-600"
		: "text-slate-900";
}
