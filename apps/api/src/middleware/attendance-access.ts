import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { classSchedules, dutySchedules } from "../db/schema";
import { getUserRoles, hasRole } from "../lib/permissions";
import {
	findOwnStudent,
	getActiveCourseIds,
	isClassForStudent,
	isDutyMember,
} from "../modules/student-portal/own-schedule";
import { AccessError } from "./access-error";
import { authSetup } from "./auth";

// Jalur router selfie-attendance.ts: tiap handler sudah memeriksa login & peran.
const SELFIE_ROUTER_PATH =
	/^\/attendance\/(selfie\/|checkpoint-config|[a-z-]+\/(selfie|status)-checkin$)/;

// Jadwal yang memuat data angkatan lain (anggota piket berisi nama & NIM).
// Mahasiswa memakai GET /mahasiswa/jadwal yang sudah disaring di server.
const STAFF_ONLY_SCHEDULE_PATHS = new Set([
	"/scheduling/class-schedules",
	"/scheduling/practicum-schedules",
	"/scheduling/duty-schedules",
]);

/** Akun yang perannya hanya `mahasiswa` (bukan staf yang juga mahasiswa). */
export function isStudentOnly(user: any): boolean {
	const roles = getUserRoles(user);
	return roles.length > 0 && roles.every((r) => r === "mahasiswa");
}

function requireLogin(context: any) {
	const user = context.user;
	if (!user) {
		if (context.sessionStatus === "idle_timeout") {
			throw new AccessError(
				401,
				"Sesi Anda telah berakhir karena tidak ada aktivitas.",
				"IDLE_TIMEOUT",
			);
		}
		throw new AccessError(401, "Unauthorized", "UNAUTHORIZED");
	}
	if (user.mustChangePassword) {
		throw new AccessError(
			403,
			"Silakan ganti kata sandi awal Anda terlebih dahulu.",
			"PASSWORD_CHANGE_REQUIRED",
		);
	}
	return user;
}

/** Absen selfie: kuliah hanya peserta kelas (dari KRS), piket hanya anggota kelompok. */
async function checkSelfieParticipant(context: any, path: string) {
	if (context.request.method !== "POST" || !context.user) return;
	const isKuliah =
		path === "/attendance/kuliah/selfie-checkin" ||
		path === "/attendance/kuliah/status-checkin";
	const isPiket =
		path === "/attendance/piket/selfie-checkin" ||
		path === "/attendance/piket/status-checkin";
	if (!isKuliah && !isPiket) return;

	const body = context.body ?? {};
	const student = await findOwnStudent(context.user.id);
	if (!student) return; // handler membalas "Profil mahasiswa tidak ditemukan"

	if (isKuliah) {
		const id = Number(body.scheduleId || body.classScheduleId || 0);
		if (!id) return; // handler membalas "wajib dipilih"
		const schedule = await db.query.classSchedules.findFirst({
			where: eq(classSchedules.id, id),
			columns: { courseId: true, cohort: true },
		});
		if (!schedule) return; // handler membalas 404
		const courseIds = await getActiveCourseIds(student.id);
		if (!isClassForStudent(schedule, student, courseIds)) {
			throw new AccessError(
				403,
				"Anda tidak terdaftar di kelas ini. Cek KRS Anda atau hubungi Bagian Akademik.",
				"NOT_CLASS_PARTICIPANT",
			);
		}
		return;
	}

	const dutyId = Number(body.dutyScheduleId || 0);
	if (!dutyId) return;
	const duty = await db.query.dutySchedules.findFirst({
		where: eq(dutySchedules.id, dutyId),
		columns: { members: true },
	});
	if (duty && !isDutyMember(duty.members, student.id)) {
		throw new AccessError(
			403,
			"Anda bukan anggota kelompok piket ini. Hubungi Bagian Akademik.",
			"NOT_DUTY_MEMBER",
		);
	}
}

/**
 * Penjaga data jadwal & absensi (Rombak Panel Mahasiswa, Fase 0). Dipasang
 * sekali di index.ts dan memilih aturan berdasarkan alamat, agar router besar
 * (attendance.ts, scheduling.ts, selfie-attendance.ts) tidak perlu diubah:
 * - /attendance/* (attendance.ts): wajib login; mahasiswa hanya jalur miliknya.
 *   Sebelumnya data absensi, selfie, dan GPS bisa dibaca tanpa token.
 *   Menulis hanya untuk Akademik & dosen (ODS/pra-magang: CRM).
 * - /attendance/* selfie: kuliah & piket hanya untuk peserta/anggotanya.
 * - /scheduling/*: mahasiswa tidak membaca jadwal semua angkatan.
 */
export const studentDataGuard = new Elysia({ name: "student-data-guard" })
	.use(authSetup)
	.onBeforeHandle({ as: "scoped" }, async (context: any) => {
		// Elysia juga mencocokkan "/x/" ke "/x": buang garis miring di akhir.
		const path =
			new URL(context.request.url).pathname.replace(/\/+$/, "") || "/";

		if (path.startsWith("/scheduling/")) {
			if (STAFF_ONLY_SCHEDULE_PATHS.has(path) && isStudentOnly(context.user)) {
				throw new AccessError(403, "Forbidden: Insufficient privileges");
			}
			return;
		}
		if (!path.startsWith("/attendance/")) return;

		if (SELFIE_ROUTER_PATH.test(path)) {
			await checkSelfieParticipant(context, path);
			return;
		}

		const user = requireLogin(context);
		if (isStudentOnly(user)) {
			throw new AccessError(403, "Forbidden: Insufficient privileges");
		}
		// Menulis presensi: Akademik & dosen; ODS/pra-magang diperiksa handlernya (CRM).
		if (
			!["GET", "HEAD"].includes(context.request.method) &&
			!/\/(ods|pramagang)(\/|$)/.test(path) &&
			!hasRole(user, "akademik", "dosen")
		) {
			throw new AccessError(403, "Forbidden: Insufficient privileges");
		}
	});
