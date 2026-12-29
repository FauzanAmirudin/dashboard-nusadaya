import { Elysia, t } from "elysia";
import { getValidUserId } from "../lib/permissions";
import { requireRole } from "../middleware/rbac";
import {
	approveStudentDocument,
	rejectStudentDocument,
} from "../modules/documents/document-reject.service";
import { ReviewError } from "../modules/student-portal/profile-requests.service";

/** Staf (CRM/Magang/PMB/Akademik) menyetujui atau menolak berkas unggahan mahasiswa dengan catatan. */
export const documentRejectRouter = new Elysia({ prefix: "/students" })
	.use(requireRole(["superadmin", "crm", "magang", "pmb", "akademik"]))
	.post(
		"/:id/:panel/documents/:docId/reject",
		async ({ params, body, user, set }: any) => {
			try {
				const data = await rejectStudentDocument({
					actor: user,
					actorId: await getValidUserId(user),
					studentId: params.id,
					panel: params.panel,
					docId: params.docId,
					note: body.note,
				});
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
			params: t.Object({
				id: t.Numeric(),
				panel: t.Union([
					t.Literal("crm"),
					t.Literal("post-internship"),
					t.Literal("pmb"),
					t.Literal("magang"),
					t.Literal("akademik"),
				]),
				docId: t.Numeric(),
			}),
			body: t.Object({ note: t.String({ minLength: 1, maxLength: 500 }) }),
		},
	)
	.post(
		"/:id/:panel/documents/:docId/approve",
		async ({ params, user, set }: any) => {
			try {
				const data = await approveStudentDocument({
					actor: user,
					actorId: await getValidUserId(user),
					studentId: params.id,
					panel: params.panel,
					docId: params.docId,
				});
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
			params: t.Object({
				id: t.Numeric(),
				panel: t.Union([
					t.Literal("pmb"),
					t.Literal("magang"),
					t.Literal("akademik"),
				]),
				docId: t.Numeric(),
			}),
		},
	);
