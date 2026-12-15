import { Elysia } from "elysia";
import { hasRole } from "../lib/permissions";
import { AccessError } from "./access-error";
import { authSetup } from "./auth";

// Catatan: hook diberi `as: "scoped"` agar berlaku untuk route milik router
// yang memanggil `.use(requireRole(...))`. Tanpa itu, di Elysia 1.4 hook hanya
// berlaku di dalam plugin ini sendiri sehingga guard tidak pernah berjalan.
export const requireRole = (allowedRoles: string[]) => {
	return new Elysia()
		.use(authSetup)
		.onBeforeHandle({ as: "scoped" }, (context: any) => {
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
			// Akun dengan sandi awal wajib mengganti sandi dulu sebelum memakai menu lain (AKD-017)
			if (user.mustChangePassword) {
				throw new AccessError(
					403,
					"Silakan ganti kata sandi awal Anda terlebih dahulu.",
					"PASSWORD_CHANGE_REQUIRED",
				);
			}
			if (!hasRole(user, ...allowedRoles)) {
				throw new AccessError(403, "Forbidden: Insufficient privileges");
			}
		});
};

/**
 * Semua pengguna yang login boleh membaca (GET), tetapi menulis
 * (POST/PUT/PATCH/DELETE) hanya untuk peran tertentu. Dipakai untuk
 * jadwal, pengumuman, dan kalender akademik (AKD-019).
 */
export const requireRoleForWrites = (writeRoles: string[]) => {
	return new Elysia()
		.use(authSetup)
		.onBeforeHandle({ as: "scoped" }, (context: any) => {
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
			const method = String(context.request?.method || "GET").toUpperCase();
			if (method === "GET" || method === "HEAD") return;
			if (!hasRole(user, ...writeRoles)) {
				throw new AccessError(403, "Forbidden: Insufficient privileges");
			}
		});
};
