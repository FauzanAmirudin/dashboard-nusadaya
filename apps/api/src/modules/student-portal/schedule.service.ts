import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { attendanceRecords, attendanceSessions } from "../../db/schema";
import { getActiveAcademicTerm } from "../academic/curriculum.service";
import {
	getActiveCourseIds,
	isClassForStudent,
	isDutyMember,
} from "./own-schedule";

export type ScheduleType = "kelas" | "praktikum" | "piket";

export type OwnScheduleItem = {
	key: string;
	type: ScheduleType;
	scheduleId: number;
	title: string;
	room: string;
	dayOfWeek: string;
	sessionDate: string | null;
	startTime: string | null;
	endTime: string | null;
	lecturer: string | null;
	isToday: boolean;
	/** Status absen hari ini (null = belum absen / bukan hari ini). */
	attendance: { status: string; verificationStatus: string | null } | null;
};

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Tanggal & jam sekarang di WIB: { date: "YYYY-MM-DD", time: "HH:MM", day: "Senin" }. */
export function nowWib(now = new Date()) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-CA", {
			timeZone: "Asia/Jakarta",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		})
			.formatToParts(now)
			.map((p) => [p.type, p.value]),
	);
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	const day = DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
	return { date, time: `${parts.hour}:${parts.minute}`, day };
}

/** Senin–Minggu pekan berjalan (YYYY-MM-DD). */
function weekRange(today: string) {
	const d = new Date(`${today}T00:00:00Z`);
	const offset = (d.getUTCDay() + 6) % 7; // Senin = 0
	const monday = new Date(d.getTime() - offset * 86400000);
	const sunday = new Date(monday.getTime() + 6 * 86400000);
	return {
		start: monday.toISOString().slice(0, 10),
		end: sunday.toISOString().slice(0, 10),
	};
}

const dayOrder = (day: string) => {
	const i = DAYS.indexOf(day);
	return i === 0 ? 7 : i; // Minggu di akhir pekan
};

/**
 * Jadwal pekan ini milik mahasiswa: kelas & praktikum yang ia ikuti (peserta
 * dari KRS), dan kelompok piket tempat ia menjadi anggota. Disaring di server.
 */
export async function getOwnWeekSchedule(student: {
	id: number;
	cohort: number;
}) {
	const { date: today, day: todayName } = nowWib();
	const week = weekRange(today);
	const [term, courseIds, classes, practicums, duties] = await Promise.all([
		getActiveAcademicTerm(),
		getActiveCourseIds(student.id),
		db.query.classSchedules.findMany({
			with: { dosen: { columns: { fullName: true } } },
		}),
		db.query.practicumSchedules.findMany({
			with: { dosen: { columns: { fullName: true } } },
		}),
		db.query.dutySchedules.findMany(),
	]);

	// Jadwal yang terikat periode lain tidak ikut tampil.
	const inTerm = (termId: number | null) =>
		!termId || !term || termId === term.id;
	const inWeek = (sessionDate: string | null) =>
		!sessionDate || (sessionDate >= week.start && sessionDate <= week.end);
	const isToday = (dayOfWeek: string, sessionDate: string | null) =>
		sessionDate ? sessionDate === today : dayOfWeek === todayName;

	const items: OwnScheduleItem[] = [];
	for (const [type, rows] of [
		["kelas", classes],
		["praktikum", practicums],
	] as const) {
		for (const s of rows) {
			if (!inTerm(s.termId) || !inWeek(s.sessionDate)) continue;
			if (!isClassForStudent(s, student, courseIds)) continue;
			items.push({
				key: `${type}-${s.id}`,
				type,
				scheduleId: s.id,
				title: s.subject,
				room: s.room,
				dayOfWeek: s.dayOfWeek,
				sessionDate: s.sessionDate,
				startTime: s.startTime,
				endTime: s.endTime,
				lecturer: s.dosen?.fullName ?? null,
				isToday: isToday(s.dayOfWeek, s.sessionDate),
				attendance: null,
			});
		}
	}
	for (const s of duties) {
		if (!inWeek(s.sessionDate) || !isDutyMember(s.members, student.id))
			continue;
		items.push({
			key: `piket-${s.id}`,
			type: "piket",
			scheduleId: s.id,
			title: `Piket ${s.groupName}`,
			room: s.room,
			dayOfWeek: s.dayOfWeek,
			sessionDate: s.sessionDate,
			startTime: s.startTime,
			endTime: s.endTime,
			lecturer: null,
			isToday: isToday(s.dayOfWeek, s.sessionDate),
			attendance: null,
		});
	}

	// P11: tautan absen piket hanya untuk anggota kelompok piket yang masih berjalan.
	const hasDuty = duties.some(
		(s) =>
			(!s.sessionDate || s.sessionDate >= today) &&
			isDutyMember(s.members, student.id),
	);

	await attachTodayAttendance(items, student.id, today);

	items.sort(
		(a, b) =>
			dayOrder(a.dayOfWeek) - dayOrder(b.dayOfWeek) ||
			(a.startTime || "").localeCompare(b.startTime || ""),
	);
	return { today, todayName, week, items, hasDuty };
}

/** Isi status absen hari ini dari sesi + catatan hadir (tidak hilang saat muat ulang). */
async function attachTodayAttendance(
	items: OwnScheduleItem[],
	studentId: number,
	today: string,
) {
	const todays = items.filter((i) => i.isToday);
	if (todays.length === 0) return;
	const sessions = await db.query.attendanceSessions.findMany({
		where: eq(attendanceSessions.sessionDate, today),
		columns: {
			id: true,
			classScheduleId: true,
			practicumScheduleId: true,
			dutyScheduleId: true,
		},
	});
	if (sessions.length === 0) return;
	const records = await db.query.attendanceRecords.findMany({
		where: and(
			eq(attendanceRecords.studentId, studentId),
			inArray(
				attendanceRecords.sessionId,
				sessions.map((s) => s.id),
			),
		),
		columns: { sessionId: true, status: true, verificationStatus: true },
	});
	const bySession = new Map(records.map((r) => [r.sessionId, r]));
	for (const item of todays) {
		const session = sessions.find((s) =>
			item.type === "kelas"
				? s.classScheduleId === item.scheduleId
				: item.type === "praktikum"
					? s.practicumScheduleId === item.scheduleId
					: s.dutyScheduleId === item.scheduleId,
		);
		const rec = session ? bySession.get(session.id) : undefined;
		if (rec) {
			item.attendance = {
				status: rec.status,
				verificationStatus: rec.verificationStatus,
			};
		}
	}
}
