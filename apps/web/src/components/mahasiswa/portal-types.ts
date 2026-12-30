// Bentuk balasan GET /mahasiswa/beranda, /jadwal, /kehadiran
// (apps/api/src/modules/student-portal).

export type TodoItem = {
	key: string;
	kind: "krs" | "absen" | "tagihan" | "pengajuan" | "peringatan";
	title: string;
	detail: string | null;
	href: string;
	actionLabel: string;
};

export type ScheduleItem = {
	key: string;
	type: "kelas" | "praktikum" | "piket";
	scheduleId: number;
	title: string;
	room: string;
	dayOfWeek: string;
	sessionDate: string | null;
	startTime: string | null;
	endTime: string | null;
	lecturer: string | null;
	isToday: boolean;
	attendance: { status: string; verificationStatus: string | null } | null;
};

export type BerandaData = {
	studentStatus: string | null;
	todos: TodoItem[];
	today: ScheduleItem[];
};

export type JadwalData = {
	today: string;
	todayName: string;
	week: { start: string; end: string };
	items: ScheduleItem[];
	/** Anggota kelompok piket yang masih berjalan (P11). */
	hasDuty: boolean;
};

export type KehadiranRow = {
	id: number;
	courseCode: string | null;
	courseName: string | null;
	semester: number | null;
	attendanceRate: number | null;
	attendancePresent: number | null;
	totalMeetings: number | null;
	isLow: boolean;
	/** Dihitung dari pertemuan yang sudah diisi, bukan seluruh semester. */
	berjalan: boolean;
};
