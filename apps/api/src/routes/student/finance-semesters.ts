import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	financeData,
	financeSemesterInstallments,
	financeSemesters,
} from "../../db/schema";
import { hasRole } from "../../lib/permissions";

import { invalidateFinanceCaches } from "./finance";

export const financeSemestersRoutes = new Elysia()
	.get("/:id/finance/semesters", async ({ params }) => {
		const id = Number(params.id);

		let semesters = await db.query.financeSemesters.findMany({
			where: eq(financeSemesters.studentId, id),
			orderBy: (financeSemesters, { asc }) => [
				asc(financeSemesters.semesterNumber),
			],
			with: {
				installments: {
					orderBy: (installments, { asc }) => [
						asc(installments.installmentNumber),
					],
				},
			},
		});

		// Auto-seed if empty (hanya Semester 1 untuk pengaturan awal)
		if (semesters.length === 0) {
			const seedData = [
				{
					studentId: id,
					semesterNumber: 1,
					totalBilled: 0,
				},
			];
			await db.insert(financeSemesters).values(seedData);

			semesters = await db.query.financeSemesters.findMany({
				where: eq(financeSemesters.studentId, id),
				orderBy: (financeSemesters, { asc }) => [
					asc(financeSemesters.semesterNumber),
				],
				with: {
					installments: {
						orderBy: (installments, { asc }) => [
							asc(installments.installmentNumber),
						],
					},
				},
			});
		}

		return { success: true, data: semesters };
	})
	.patch(
		"/:id/finance/semesters/:semesterId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const semesterId = Number(params.semesterId);
			const updates = body as Record<string, any>;

			const current = await db.query.financeSemesters.findFirst({
				where: eq(financeSemesters.id, semesterId),
				with: { installments: true },
			});

			if (!current) {
				set.status = 404;
				return { success: false, message: "Semester not found" };
			}

			let newStatus = current.status;
			const isTalangan =
				updates.isTalangan !== undefined
					? updates.isTalangan
					: current.isTalangan;
			const totalBilled =
				updates.totalBilled !== undefined
					? Number(updates.totalBilled)
					: current.totalBilled;

			if (isTalangan) {
				newStatus = "LUNAS";
			} else {
				const totalPaid = current.installments.reduce(
					(sum, inst) => sum + inst.nominalPaid,
					0,
				);
				if (totalPaid === 0) newStatus = "BELUM_BAYAR";
				else if (totalPaid >= (totalBilled || 0)) newStatus = "LUNAS";
				else newStatus = "SEBAGIAN";
			}

			await db
				.update(financeSemesters)
				.set({
					...updates,
					status: newStatus,
					updatedAt: new Date(),
				})
				.where(eq(financeSemesters.id, semesterId));

			const studentId = Number(params.id);

			if (current.semesterNumber === 1) {
				const isLunas = newStatus === "LUNAS";
				await db
					.update(financeData)
					.set({
						mandiriSemesterStatus: isLunas,
						mandiriSemesterPaidDate: isLunas ? new Date() : null,
						updatedAt: new Date(),
					})
					.where(eq(financeData.studentId, studentId));
			}

			await invalidateFinanceCaches(studentId);

			return { success: true };
		},
		{
			body: t.Object({
				totalBilled: t.Optional(t.Number()),
				isTalangan: t.Optional(t.Boolean()),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/:id/finance/semesters/bulk-payment",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const studentId = Number(params.id);
			const b = body as any;
			let remainingAmount = Number(b.nominalPaid);
			if (remainingAmount <= 0) {
				set.status = 400;
				return { success: false, message: "Nominal tidak valid" };
			}

			// Fetch all semesters
			const semesters = await db.query.financeSemesters.findMany({
				where: eq(financeSemesters.studentId, studentId),
				orderBy: (financeSemesters, { asc }) => [
					asc(financeSemesters.semesterNumber),
				],
				with: { installments: true },
			});

			for (const sem of semesters) {
				if (remainingAmount <= 0) break;

				const totalPaid = sem.installments.reduce(
					(sum, inst) => sum + inst.nominalPaid,
					0,
				);
				const unpaidBalance = (sem.totalBilled || 0) - totalPaid;

				if (unpaidBalance > 0) {
					const amountToApply = Math.min(unpaidBalance, remainingAmount);

					const installmentNumber = sem.installments.length + 1;

					await db.insert(financeSemesterInstallments).values({
						semesterId: sem.id,
						installmentNumber,
						nominalPaid: amountToApply,
						paymentDate: b.paymentDate ? new Date(b.paymentDate) : new Date(),
						buktiBayarUrl: b.buktiBayarUrl,
						notes: b.notes || "Pembayaran Multi-Semester",
						isTalangan: b.isTalangan ?? false,
					});

					remainingAmount -= amountToApply;

					// Recalculate status
					const newTotalPaid = totalPaid + amountToApply;
					let newStatus = sem.status;
					if (newTotalPaid === 0) newStatus = "BELUM_BAYAR";
					else if (newTotalPaid >= (sem.totalBilled || 0)) newStatus = "LUNAS";
					else newStatus = "SEBAGIAN";

					await db
						.update(financeSemesters)
						.set({
							status: newStatus,
							isTalangan: false, // Cancel talangan because it's paid
							updatedAt: new Date(),
						})
						.where(eq(financeSemesters.id, sem.id));
				}
			}

			await invalidateFinanceCaches(studentId);

			return { success: true, remainingAmount };
		},
		{
			body: t.Object({
				nominalPaid: t.Number(),
				paymentDate: t.Optional(t.Nullable(t.String())),
				buktiBayarUrl: t.Optional(t.Nullable(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
				isTalangan: t.Optional(t.Boolean()),
			}),
		},
	)
	.post(
		"/:id/finance/semesters/:semesterId/installments",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const semesterId = Number(params.semesterId);
			const b = body as any;

			const current = await db.query.financeSemesters.findFirst({
				where: eq(financeSemesters.id, semesterId),
				with: { installments: true },
			});

			if (!current) {
				set.status = 404;
				return { success: false, message: "Semester not found" };
			}

			const installmentNumber = current.installments.length + 1;
			const safeNominalScheduled = Math.min(
				999999999,
				Math.max(
					0,
					Number(
						b.nominalScheduled !== undefined
							? b.nominalScheduled
							: b.nominalPaid,
					) || 0,
				),
			);
			const safeNominalPaid = Math.min(
				999999999,
				Math.max(0, Number(b.nominalPaid) || 0),
			);
			const instStatus =
				b.status || (safeNominalPaid > 0 ? "LUNAS" : "BELUM_BAYAR");
			const dueDate = b.dueDate ? new Date(b.dueDate) : null;
			const paymentDate = b.paymentDate
				? new Date(b.paymentDate)
				: instStatus === "LUNAS" && safeNominalPaid > 0
					? new Date()
					: null;

			const [inserted] = await db
				.insert(financeSemesterInstallments)
				.values({
					semesterId,
					installmentNumber,
					nominalScheduled: safeNominalScheduled,
					dueDate,
					status: instStatus,
					nominalPaid: safeNominalPaid,
					paymentDate,
					buktiBayarUrl: b.buktiBayarUrl || null,
					notes: b.notes || null,
					isTalangan: b.isTalangan ?? false,
					installmentMonth: b.installmentMonth,
					periodNotes: b.periodNotes,
				})
				.returning();

			// Recalculate status
			const newTotalPaid =
				current.installments.reduce(
					(sum, inst) => sum + (inst.nominalPaid || 0),
					0,
				) + safeNominalPaid;
			let newStatus = current.status;

			if (newTotalPaid === 0) newStatus = "BELUM_BAYAR";
			else if (
				newTotalPaid >= (current.totalBilled || 0) &&
				(current.totalBilled || 0) > 0
			)
				newStatus = "LUNAS";
			else newStatus = "SEBAGIAN";

			await db
				.update(financeSemesters)
				.set({
					status: newStatus,
					updatedAt: new Date(),
				})
				.where(eq(financeSemesters.id, semesterId));

			const studentId = Number(params.id);

			if (current.semesterNumber === 1) {
				const isLunas = newStatus === "LUNAS";
				await db
					.update(financeData)
					.set({
						mandiriSemesterStatus: isLunas,
						mandiriSemesterPaidDate: isLunas ? new Date() : null,
						updatedAt: new Date(),
					})
					.where(eq(financeData.studentId, studentId));
			}

			await invalidateFinanceCaches(studentId);

			return { success: true, data: inserted, installmentNumber };
		},
		{
			body: t.Object({
				nominalScheduled: t.Optional(t.Number()),
				dueDate: t.Optional(t.Nullable(t.String())),
				status: t.Optional(t.String()),
				nominalPaid: t.Optional(t.Number()),
				paymentDate: t.Optional(t.Nullable(t.String())),
				buktiBayarUrl: t.Optional(t.Nullable(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
				isTalangan: t.Optional(t.Boolean()),
				installmentMonth: t.Optional(t.Nullable(t.String())),
				periodNotes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.patch(
		"/:id/finance/semesters/:semesterId/installments/:installmentId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const semesterId = Number(params.semesterId);
			const installmentId = Number(params.installmentId);
			const studentId = Number(params.id);
			const updates = body as any;

			const currentSemester = await db.query.financeSemesters.findFirst({
				where: eq(financeSemesters.id, semesterId),
				with: { installments: true },
			});

			if (!currentSemester) {
				set.status = 404;
				return { success: false, message: "Semester not found" };
			}

			const inst = await db.query.financeSemesterInstallments.findFirst({
				where: and(
					eq(financeSemesterInstallments.id, installmentId),
					eq(financeSemesterInstallments.semesterId, semesterId),
				),
			});

			if (!inst) {
				set.status = 404;
				return { success: false, message: "Installment not found" };
			}

			const newNominalPaid =
				updates.nominalPaid !== undefined
					? Math.min(999999999, Math.max(0, Number(updates.nominalPaid) || 0))
					: inst.nominalPaid;
			const newStatus =
				updates.status !== undefined
					? updates.status
					: updates.nominalPaid !== undefined
						? newNominalPaid > 0
							? "LUNAS"
							: "BELUM_BAYAR"
						: inst.status;

			const newNominalScheduled =
				updates.nominalScheduled !== undefined
					? Math.min(
							999999999,
							Math.max(0, Number(updates.nominalScheduled) || 0),
						)
					: inst.nominalScheduled;

			await db
				.update(financeSemesterInstallments)
				.set({
					nominalScheduled:
						updates.nominalScheduled !== undefined
							? Math.min(
									999999999,
									Math.max(0, Number(updates.nominalScheduled) || 0),
								)
							: inst.nominalScheduled,
					dueDate:
						updates.dueDate !== undefined
							? updates.dueDate
								? new Date(updates.dueDate)
								: null
							: inst.dueDate,
					status: newStatus,
					nominalPaid: newNominalPaid,
					paymentDate:
						updates.paymentDate !== undefined
							? updates.paymentDate
								? new Date(updates.paymentDate)
								: null
							: inst.paymentDate,
					buktiBayarUrl:
						updates.buktiBayarUrl !== undefined
							? updates.buktiBayarUrl
							: inst.buktiBayarUrl,
					notes: updates.notes !== undefined ? updates.notes : inst.notes,
					isTalangan: updates.isTalangan ?? inst.isTalangan,
					installmentMonth:
						updates.installmentMonth !== undefined
							? updates.installmentMonth
							: inst.installmentMonth,
					periodNotes:
						updates.periodNotes !== undefined
							? updates.periodNotes
							: inst.periodNotes,
				})
				.where(eq(financeSemesterInstallments.id, installmentId));

			// Recalculate status
			const refreshedSemester = await db.query.financeSemesters.findFirst({
				where: eq(financeSemesters.id, semesterId),
				with: { installments: true },
			});

			if (refreshedSemester) {
				const totalPaid = refreshedSemester.installments.reduce(
					(sum, inst) => sum + inst.nominalPaid,
					0,
				);
				let newStatus = refreshedSemester.status;
				if (totalPaid === 0) newStatus = "BELUM_BAYAR";
				else if (totalPaid >= (refreshedSemester.totalBilled || 0))
					newStatus = "LUNAS";
				else newStatus = "SEBAGIAN";

				await db
					.update(financeSemesters)
					.set({
						status: newStatus,
						updatedAt: new Date(),
					})
					.where(eq(financeSemesters.id, semesterId));

				if (refreshedSemester.semesterNumber === 1) {
					const isLunas = newStatus === "LUNAS";
					await db
						.update(financeData)
						.set({
							mandiriSemesterStatus: isLunas,
							mandiriSemesterPaidDate: isLunas ? new Date() : null,
							updatedAt: new Date(),
						})
						.where(eq(financeData.studentId, studentId));
				}
			}

			await invalidateFinanceCaches(studentId);

			return { success: true };
		},
		{
			body: t.Object({
				nominalScheduled: t.Optional(t.Number()),
				dueDate: t.Optional(t.Nullable(t.String())),
				status: t.Optional(t.String()),
				nominalPaid: t.Optional(t.Number()),
				paymentDate: t.Optional(t.Nullable(t.String())),
				buktiBayarUrl: t.Optional(t.Nullable(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
				isTalangan: t.Optional(t.Boolean()),
				installmentMonth: t.Optional(t.Nullable(t.String())),
				periodNotes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.delete(
		"/:id/finance/semesters/:semesterId/installments/:installmentId",
		async (context) => {
			const { params, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const semesterId = Number(params.semesterId);
			const installmentId = Number(params.installmentId);
			const studentId = Number(params.id);

			const inst = await db.query.financeSemesterInstallments.findFirst({
				where: and(
					eq(financeSemesterInstallments.id, installmentId),
					eq(financeSemesterInstallments.semesterId, semesterId),
				),
			});

			if (!inst) {
				set.status = 404;
				return { success: false, message: "Installment not found" };
			}

			await db
				.delete(financeSemesterInstallments)
				.where(eq(financeSemesterInstallments.id, installmentId));

			// Recalculate status
			const current = await db.query.financeSemesters.findFirst({
				where: eq(financeSemesters.id, semesterId),
				with: { installments: true },
			});

			if (current && !current.isTalangan) {
				const totalPaid = current.installments.reduce(
					(sum, inst) => sum + inst.nominalPaid,
					0,
				);
				let newStatus = current.status;
				if (totalPaid === 0) newStatus = "BELUM_BAYAR";
				else if (totalPaid >= (current.totalBilled || 0)) newStatus = "LUNAS";
				else newStatus = "SEBAGIAN";

				await db
					.update(financeSemesters)
					.set({
						status: newStatus,
						updatedAt: new Date(),
					})
					.where(eq(financeSemesters.id, semesterId));

				if (current.semesterNumber === 1) {
					const isLunas = newStatus === "LUNAS";
					await db
						.update(financeData)
						.set({
							mandiriSemesterStatus: isLunas,
							mandiriSemesterPaidDate: isLunas ? new Date() : null,
							updatedAt: new Date(),
						})
						.where(eq(financeData.studentId, studentId));
				}
			}

			await invalidateFinanceCaches(studentId);

			return { success: true };
		},
	);
