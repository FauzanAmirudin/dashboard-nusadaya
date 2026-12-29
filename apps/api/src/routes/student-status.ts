import { Elysia, t } from "elysia";
import { cacheInvalidatePattern } from "../lib/cache";
import { hasRole } from "../lib/permissions";
import { requireRole } from "../middleware/rbac";
import {
	addWarning,
	akademikDecision,
	DIREKSI_ROLES,
	direksiDecision,
	getStatusWatchlist,
	listRequests,
	markPddiktiReported,
	paReview,
	proposeDropout,
	StatusRequestError,
} from "../modules/academic/student-status.service";

function errorResponse(err: unknown, set: { status?: number | string }) {
	if (err instanceof StatusRequestError) {
		set.status = err.status;
		return { success: false, message: err.message };
	}
	console.error("[Status Mahasiswa] Error:", err);
	set.status = 500;
	return { success: false, message: "Terjadi kesalahan pada pengajuan status" };
}

async function invalidate() {
	await Promise.all([
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:student:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
	]);
}

/**
 * Cuti, aktif kembali, mengundurkan diri & DO (AKD-180 s.d. AKD-197) untuk
 * PA (pertimbangan cuti), Bagian Akademik, dan Direksi.
 */
export const studentStatusRouter = new Elysia({ prefix: "/student-status" })
	.use(requireRole(["pa", "akademik", "superadmin", ...DIREKSI_ROLES]))
	.get("/requests", async ({ user, query, set }: any) => {
		try {
			return { success: true, data: await listRequests(user, query?.scope) };
		} catch (err) {
			return errorResponse(err, set);
		}
	})
	.post(
		"/requests/:id/pa-review",
		async ({ params, body, user, set }: any) => {
			try {
				const data = await paReview({
					requestId: Number(params.id),
					actor: user,
					recommendation: body.recommendation,
					note: body.note,
				});
				return { success: true, data };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{
			body: t.Object({
				recommendation: t.Union([
					t.Literal("setuju"),
					t.Literal("tidak_setuju"),
				]),
				note: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/requests/:id/akademik-decision",
		async ({ params, body, user, set }: any) => {
			try {
				const data = await akademikDecision({
					requestId: Number(params.id),
					actor: user,
					...body,
				});
				await invalidate();
				return { success: true, data };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{
			body: t.Object({
				decision: t.Union([t.Literal("approve"), t.Literal("reject")]),
				note: t.Optional(t.String()),
				fee: t.Optional(t.Number({ minimum: 0 })),
				clearanceFinance: t.Optional(t.Boolean()),
				clearanceItems: t.Optional(t.Boolean()),
			}),
		},
	)
	.post(
		"/requests/:id/direksi-decision",
		async ({ params, body, user, set }: any) => {
			try {
				const data = await direksiDecision({
					requestId: Number(params.id),
					actor: user,
					decision: body.decision,
					note: body.note,
				});
				await invalidate();
				return { success: true, data };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{
			body: t.Object({
				decision: t.Union([t.Literal("approve"), t.Literal("reject")]),
				note: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/requests/:id/pddikti-reported",
		async ({ params, user, set }: any) => {
			try {
				return {
					success: true,
					data: await markPddiktiReported(Number(params.id), user),
				};
			} catch (err) {
				return errorResponse(err, set);
			}
		},
	)
	.post(
		"/do-proposals",
		async ({ body, user, set }: any) => {
			try {
				const data = await proposeDropout({ actor: user, ...body });
				return { success: true, data };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{
			body: t.Object({
				studentId: t.Number(),
				reason: t.String(),
				evidence: t.String(),
			}),
		},
	)
	.get("/watchlist", async ({ user, set }: any) => {
		if (!hasRole(user, "akademik", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		return { success: true, data: await getStatusWatchlist() };
	})
	.post(
		"/warnings",
		async ({ body, user, set }: any) => {
			try {
				const data = await addWarning({ actor: user, ...body });
				return { success: true, data };
			} catch (err) {
				return errorResponse(err, set);
			}
		},
		{
			body: t.Object({
				studentId: t.Number(),
				letterNumber: t.String({ minLength: 1 }),
				level: t.Number({ minimum: 1, maximum: 3 }),
				issuedAt: t.String(),
				reason: t.String({ minLength: 1 }),
				evidence: t.Optional(t.String()),
				considerationNote: t.Optional(t.String()),
			}),
		},
	);
