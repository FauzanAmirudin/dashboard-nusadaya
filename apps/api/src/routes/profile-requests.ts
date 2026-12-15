import { Elysia, t } from "elysia";
import { getValidUserId } from "../lib/permissions";
import { requireRole } from "../middleware/rbac";
import {
	listRequests,
	ReviewError,
	reviewRequest,
} from "../modules/student-portal/profile-requests.service";

/** Bagian Akademik: periksa pengajuan ubah tanggal lahir & nama orang tua (P4). */
export const profileRequestsRouter = new Elysia({
	prefix: "/profile-change-requests",
})
	.use(requireRole(["superadmin", "akademik"]))
	.get(
		"/",
		async ({ query }) => ({
			success: true,
			data: await listRequests(query.status ?? "menunggu"),
		}),
		{
			query: t.Object({
				status: t.Optional(
					t.Union([
						t.Literal("menunggu"),
						t.Literal("disetujui"),
						t.Literal("ditolak"),
					]),
				),
			}),
		},
	)
	.post(
		"/:id/review",
		async ({ params, body, user, set }: any) => {
			try {
				const data = await reviewRequest(
					params.id,
					body.approve,
					await getValidUserId(user),
					body.note,
				);
				return { success: true, data };
			} catch (err) {
				if (err instanceof ReviewError) {
					set.status = err.status;
					return { success: false, message: err.message };
				}
				throw err;
			}
		},
		{
			params: t.Object({ id: t.Numeric() }),
			body: t.Object({
				approve: t.Boolean(),
				note: t.Optional(t.String({ maxLength: 500 })),
			}),
		},
	);
