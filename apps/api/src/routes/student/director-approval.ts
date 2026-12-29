import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { auditLogs, finalDecision } from "../../db/schema";
import { divisiBelumAcc } from "../../lib/acc-divisi";
import { hasRole } from "../../lib/permissions";

export const directorApprovalRoutes = new Elysia().patch(
	"/:id/final-decision/director-approval",
	async ({ params, body, set, user }: any) => {
		if (!hasRole(user, "superadmin", "evaluator")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const studentId = parseInt(params.id, 10);

		// Verify final decision row exists
		let row = await db.query.finalDecision.findFirst({
			where: eq(finalDecision.studentId, studentId),
		});

		if (!row) {
			// Initialize it if it doesn't exist
			await db.insert(finalDecision).values({ studentId });
			row = await db.query.finalDecision.findFirst({
				where: eq(finalDecision.studentId, studentId),
			});
		}

		// Validate if eligible (needs to be layak_berangkat AND 5 divisi ACC)
		if (body.isApproved) {
			if (row?.evaluatorDecision !== "layak_berangkat") {
				set.status = 400;
				return {
					success: false,
					message: "Mahasiswa belum dinyatakan layak berangkat oleh Evaluator",
				};
			}
			const belum = await divisiBelumAcc(studentId);
			if (belum.length > 0) {
				set.status = 400;
				return {
					success: false,
					message: `Belum bisa disetujui. Divisi yang belum ACC: ${belum.join(", ")}.`,
				};
			}
		}

		const departureDate = body.departureDate
			? new Date(body.departureDate)
			: row?.departureDate;

		await db
			.update(finalDecision)
			.set({
				isApprovedByDirector: body.isApproved,
				departureDate: departureDate,
				notes: body.notes !== undefined ? body.notes : row?.notes,
				skDocumentUrl:
					body.skDocumentUrl !== undefined
						? body.skDocumentUrl
						: row?.skDocumentUrl,
				updatedAt: new Date(),
			})
			.where(eq(finalDecision.studentId, studentId));

		await db.insert(auditLogs).values({
			entity: "student",
			entityId: studentId,
			userId: user.id,
			action: body.isApproved
				? "director_approval_granted"
				: "director_approval_revoked",
			details: body,
		});

		return {
			success: true,
			message: "Persetujuan direktur berhasil diperbarui",
		};
	},
	{
		body: t.Object({
			isApproved: t.Boolean(),
			departureDate: t.Optional(t.String()),
			notes: t.Optional(t.String()),
			skDocumentUrl: t.Optional(t.Union([t.String(), t.Null()])),
		}),
	},
);
