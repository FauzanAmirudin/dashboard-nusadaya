import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { courses } from "../db/schema";
import { getUserRoles, hasRole } from "../lib/permissions";
import { AccessError } from "./access-error";

const COURSE_ID_PATH = /^\/courses\/(\d+)(?:\/|$)/;

/**
 * Penjaga router /courses (AKD-022):
 * - wajib login dan bukan akun mahasiswa;
 * - menulis hanya untuk dosen & akademik;
 * - dosen (tanpa peran akademik/superadmin) hanya boleh membuka kelas yang
 *   diampunya sendiri (dosen utama atau dosen pendamping).
 */
export const courseAccessGuard = new Elysia({
	name: "course-access-guard",
}).onBeforeHandle({ as: "scoped" }, async (context: any) => {
	const { request } = context;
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
	if (roles.length > 0 && roles.every((r) => r === "mahasiswa")) {
		throw new AccessError(403, "Forbidden: Insufficient privileges");
	}

	// Divisi lain hanya membaca.
	if (
		!["GET", "HEAD"].includes(request.method) &&
		!hasRole(user, "dosen", "akademik")
	) {
		throw new AccessError(403, "Forbidden: Insufficient privileges");
	}

	const match = new URL(request.url).pathname.match(COURSE_ID_PATH);
	if (!match) return;
	const isDosenOnly =
		hasRole(user, "dosen") && !hasRole(user, "akademik", "superadmin");
	if (!isDosenOnly) return;

	const course = await db.query.courses.findFirst({
		where: eq(courses.id, Number(match[1])),
		columns: { dosenId: true, dosenPendampingId: true },
	});
	if (!course) return; // biarkan handler mengembalikan 404
	if (course.dosenId !== user.id && course.dosenPendampingId !== user.id) {
		throw new AccessError(403, "Anda bukan pengampu mata kuliah ini");
	}
});
