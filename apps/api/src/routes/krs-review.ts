import { Elysia, t } from "elysia";
import { cacheInvalidatePattern } from "../lib/cache";
import { requireRole } from "../middleware/rbac";
import {
	KrsError,
	listPendingKrs,
	reviewKrs,
} from "../modules/academic/krs.service";

function errorResponse(err: unknown, set: { status?: number | string }) {
	if (err instanceof KrsError) {
		set.status = err.status;
		return { success: false, message: err.message };
	}
	console.error("[KRS Review] Error:", err);
	set.status = 500;
	return { success: false, message: "Terjadi kesalahan saat memeriksa KRS" };
}

/**
 * Pemeriksaan KRS oleh PA (khusus mahasiswa bimbingannya) dan oleh Bagian
 * Akademik yang menggantikan PA bila masa pemeriksaan lewat (AKD-080 s.d. 086).
 */
export const krsReviewRouter = new Elysia({ prefix: "/krs-review" })
	.use(requireRole(["pa", "akademik", "superadmin"]))
	.get("/pending", async ({ user, set }: any) => {
		try {
			return { success: true, data: await listPendingKrs(user) };
		} catch (err) {
			return errorResponse(err, set);
		}
	})
	.post("/:registrationId/approve", async ({ params, user, set }: any) => {
		try {
			await reviewKrs({
				registrationId: Number(params.registrationId),
				reviewer: user,
				decision: "approve",
			});
			await cacheInvalidatePattern("cache:mahasiswa:*");
			return { success: true, message: "KRS disetujui" };
		} catch (err) {
			return errorResponse(err, set);
		}
	})
	.post(
		"/:registrationId/reject",
		async ({ params, body, user, set }: any) => {
			try {
				await reviewKrs({
					registrationId: Number(params.registrationId),
					reviewer: user,
					decision: "reject",
					note: body.note,
				});
				await cacheInvalidatePattern("cache:mahasiswa:*");
				return { success: true, message: "KRS ditolak dengan catatan" };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{ body: t.Object({ note: t.String() }) },
	);
