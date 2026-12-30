import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { students } from "../db/schema";
import { type AuthUser, getUserRoles, hasRole } from "../lib/permissions";
import { AccessError } from "./access-error";

// Jalur /students yang memang publik (formulir pendaftaran tanpa login).
const PUBLIC_PATHS = new Set(["/students/upload-photo"]);

// Peran yang boleh melihat semua mahasiswa sesuai tugas divisinya.
const FULL_ACCESS_ROLES = [
	"superadmin",
	"akademik",
	"pmb",
	"crm",
	"finance",
	"magang",
	"evaluator",
];

// Satu-satunya tulis yang dibolehkan untuk mahasiswa: unggah berkas miliknya
// sendiri. Panel & jenis berkas dibatasi lagi di routes/student/documents.ts.
const OWN_UPLOAD_PATH = /^\/students\/\d+\/[a-z-]+\/documents\/?$/;

const STUDENT_ID_PATH = /^\/students\/(\d+)(?:\/|$)/;

const isMahasiswaMurni = (roles: string[]) =>
	roles.length > 0 && roles.every((r) => r === "mahasiswa");

/** Mahasiswa: hanya dirinya. PA (tanpa peran dosen/staf divisi): hanya bimbingannya. */
export async function bolehAksesMahasiswa(
	user: AuthUser,
	studentId: number | null,
): Promise<boolean> {
	if (!user) return false;
	const roles = getUserRoles(user);
	if (isMahasiswaMurni(roles)) {
		if (studentId === null) return false;
		const own = await db.query.students.findFirst({
			where: eq(students.studentUserId, user.id),
			columns: { id: true },
		});
		return own?.id === studentId;
	}
	const isRestrictedPa =
		hasRole(user, "pa") &&
		!roles.includes("dosen") &&
		!roles.some((r) => FULL_ACCESS_ROLES.includes(r));
	if (!isRestrictedPa || studentId === null) return true;
	const target = await db.query.students.findFirst({
		where: eq(students.id, studentId),
		columns: { paId: true },
	});
	return target?.paId === user.id;
}

/** Berkas publik & foto profil bebas; selain itu mengikuti akses mahasiswanya. */
export async function bolehAksesBerkas(
	user: AuthUser,
	file: {
		studentId: number | null;
		uploadedBy: number | null;
		visibility: string | null;
		category: string;
	},
): Promise<boolean> {
	if (file.visibility === "public" || file.category === "profile") return true;
	if (!user) return false;
	return (
		file.uploadedBy === user.id || bolehAksesMahasiswa(user, file.studentId)
	);
}

/**
 * Penjaga router /students (AKD-020, AKD-021):
 * - wajib login (kecuali jalur publik);
 * - mahasiswa hanya boleh MEMBACA datanya sendiri;
 * - PA (yang bukan dosen/staf divisi) hanya boleh membuka mahasiswa bimbingannya.
 */
export const studentAccessGuard = new Elysia({
	name: "student-access-guard",
}).onBeforeHandle({ as: "scoped" }, async (context: any) => {
	const { request } = context;
	const path = new URL(request.url).pathname;
	if (PUBLIC_PATHS.has(path)) return;

	const user = context.user;
	if (!user) {
		throw new AccessError(401, "Unauthorized", "UNAUTHORIZED");
	}
	if (user.mustChangePassword) {
		throw new AccessError(
			403,
			"Silakan ganti kata sandi awal Anda terlebih dahulu.",
			"PASSWORD_CHANGE_REQUIRED",
		);
	}

	const roles = getUserRoles(user);
	const idMatch = path.match(STUDENT_ID_PATH);
	const studentId = idMatch ? Number(idMatch[1]) : null;

	// Mahasiswa murni: hanya baca data sendiri.
	if (isMahasiswaMurni(roles)) {
		const isOwnUpload = request.method === "POST" && OWN_UPLOAD_PATH.test(path);
		if ((request.method !== "GET" && !isOwnUpload) || studentId === null) {
			throw new AccessError(403, "Forbidden: Insufficient privileges");
		}
		if (!(await bolehAksesMahasiswa(user, studentId))) {
			throw new AccessError(403, "Forbidden: bukan data Anda");
		}
		return;
	}

	if (!(await bolehAksesMahasiswa(user, studentId))) {
		throw new AccessError(403, "Forbidden: mahasiswa ini bukan bimbingan Anda");
	}
});
