import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	auditLogs,
	dpPayments,
	financeData,
	pmbPaymentPlan,
	students,
} from "../db/schema";
import { invalidateFinanceCache } from "../lib/finance-cache";
import { getValidUserId, hasRole } from "../lib/permissions";
import { simpanRegistrasi } from "../lib/student-activation";
import { computeBillingDueDate, overdueCondition } from "../lib/waiting-list";
import { fileService } from "../modules/file/service/file.service";
import { isRealDate } from "./student/agency-payments";

const BILLING_TYPE = t.Union([
	t.Literal("va"),
	t.Literal("rekening"),
	t.Literal("tunai"),
]);

class PembayaranDpError extends Error {}

const totalDibayar = (rows: { nominal: number }[]) =>
	rows.reduce((sum, r) => sum + r.nominal, 0);

/** Antrean tagihan DP (waiting list). Digabung ke financeRouter di finance.ts. */
export const financeWaitingListRouter = new Elysia()
	// Waiting list: antrean tagihan DP mahasiswa baru (belum aktif)
	.get(
		"/waiting-list",
		async (context) => {
			const { query, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const archived = query.archived === "true";
			const rows = await db
				.select({
					id: students.id,
					name: students.name,
					program: students.program,
					subProgram: students.subProgram,
					cohort: students.cohort,
					phone: students.phone,
					createdAt: students.createdAt,
					isArchived: students.isArchived,
					pendaftaranDp: pmbPaymentPlan.pendaftaranDp,
					totalBiaya: pmbPaymentPlan.totalBiaya,
					statusDp: pmbPaymentPlan.statusDp,
					billingType: pmbPaymentPlan.billingType,
					billingNumber: pmbPaymentPlan.billingNumber,
					billingBankName: pmbPaymentPlan.billingBankName,
					billingAccountHolder: pmbPaymentPlan.billingAccountHolder,
					billingIssuedAt: pmbPaymentPlan.billingIssuedAt,
					billingDueDate: pmbPaymentPlan.billingDueDate,
					isOverdue: sql<boolean>`${overdueCondition}`,
				})
				.from(students)
				.leftJoin(pmbPaymentPlan, eq(pmbPaymentPlan.studentId, students.id))
				.where(
					and(
						eq(students.studentStatus, "menunggu_pembayaran"),
						eq(students.isArchived, archived),
					),
				)
				.orderBy(desc(students.createdAt));

			const pembayaran = Map.groupBy(
				await db
					.select()
					.from(dpPayments)
					.where(
						inArray(
							dpPayments.studentId,
							rows.map((r) => r.id),
						),
					)
					.orderBy(asc(dpPayments.paidDate), asc(dpPayments.id)),
				(p) => p.studentId,
			);

			const now = Date.now();
			const data = rows.map((r) => {
				const payments = pembayaran.get(r.id) ?? [];
				// Belum ditagih: timer belum berjalan (tidak terlambat, tidak diarsip)
				const due = r.billingDueDate;
				return {
					...r,
					payments,
					totalPaid: totalDibayar(payments),
					dueDate: due,
					daysLeft: due ? Math.ceil((due.getTime() - now) / 86_400_000) : null,
				};
			});
			return { success: true, data };
		},
		{ query: t.Object({ archived: t.Optional(t.String()) }) },
	)

	// Waiting list: Finance menerbitkan tagihan DP (VA default / rekening / tunai) secara manual
	.patch(
		"/waiting-list/:studentId/billing",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const sId = parseInt(params.studentId, 10);
			const student = await db.query.students.findFirst({
				where: eq(students.id, sId),
				columns: { id: true, name: true, studentStatus: true },
			});
			if (!student) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}
			if (student.studentStatus !== "menunggu_pembayaran") {
				set.status = 400;
				return {
					success: false,
					message:
						"Tagihan hanya dapat diterbitkan untuk mahasiswa waiting list.",
				};
			}
			const billingType = body.billingType ?? "va";
			const billingNumber = body.billingNumber?.trim() || null;
			// VA: cukup nomor VA (nominal opsional, bawaan dari PMB).
			// Rekening: bank, atas nama, dan nominal wajib. Tunai: cukup nominal.
			if (billingType !== "tunai" && !billingNumber) {
				set.status = 400;
				return {
					success: false,
					message: "Nomor VA atau nomor rekening wajib diisi.",
				};
			}
			if (billingType === "tunai" && !body.nominal) {
				set.status = 400;
				return {
					success: false,
					message: "Tagihan tunai wajib mengisi nominal.",
				};
			}
			if (
				billingType === "rekening" &&
				(!body.billingBankName?.trim() ||
					!body.billingAccountHolder?.trim() ||
					!body.nominal)
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Tagihan via rekening wajib mengisi nama bank, atas nama, dan nominal.",
				};
			}
			const nominalPatch = body.nominal
				? {
						pendaftaranDp: body.nominal,
						totalDp: body.nominal,
						pembayaranAwalDp: body.nominal,
					}
				: {};

			const now = new Date();
			// Sudah mulai mencicil: batas bayar sisa diatur saat mencatat pembayaran
			const sudahMencicil = await db.query.dpPayments.findFirst({
				where: eq(dpPayments.studentId, sId),
				columns: { id: true },
			});
			const planValues = {
				billingType,
				billingNumber: billingType === "tunai" ? null : billingNumber,
				billingBankName:
					billingType === "rekening"
						? (body.billingBankName?.trim() ?? null)
						: null,
				billingAccountHolder:
					billingType === "rekening"
						? (body.billingAccountHolder?.trim() ?? null)
						: null,
				billingIssuedAt: now,
				billingDueDate: sudahMencicil ? undefined : computeBillingDueDate(now),
				billingIssuedBy: (await getValidUserId(user)) ?? null,
				...nominalPatch,
				updatedAt: now,
			};
			await db
				.insert(pmbPaymentPlan)
				.values({ studentId: sId, ...planValues })
				.onConflictDoUpdate({
					target: pmbPaymentPlan.studentId,
					set: planValues,
				});
			if (nominalPatch.pendaftaranDp) {
				await db
					.update(financeData)
					.set({
						registrasiNominal: nominalPatch.pendaftaranDp,
						updatedAt: now,
					})
					.where(eq(financeData.studentId, sId));
			}

			// Tagihan baru memberi tenggat baru: keluarkan dari arsip bila sempat terarsip
			await db
				.update(students)
				.set({ isArchived: false, updatedAt: now })
				.where(eq(students.id, sId));

			await invalidateFinanceCache(sId);
			return { success: true };
		},
		{
			body: t.Object({
				billingType: t.Optional(BILLING_TYPE),
				billingNumber: t.Optional(t.String({ maxLength: 64 })),
				billingBankName: t.Optional(t.String({ maxLength: 100 })),
				billingAccountHolder: t.Optional(t.String({ maxLength: 150 })),
				nominal: t.Optional(t.Integer({ minimum: 0, maximum: 999_999_999 })),
			}),
		},
	)

	// Waiting list: catat satu pembayaran DP. Penuh = lunas & aktif; sebagian =
	// tampil di PMB, tetap di antrean, NIM & login menunggu lunas.
	.post(
		"/waiting-list/:studentId/payments",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			if (
				!isRealDate(body.paidDate) ||
				(body.dueDate && !isRealDate(body.dueDate))
			) {
				set.status = 400;
				return { success: false, message: "Tanggal tidak valid." };
			}
			const studentId = parseInt(params.studentId, 10);
			const userId = (await getValidUserId(user)) ?? undefined;

			let nominalDp = 0;
			let sisa = 0;
			try {
				// Baris tagihan dikunci: dua simpanan bersamaan tidak bisa sama-sama
				// lolos pemeriksaan sisa.
				await db.transaction(async (tx) => {
					const [plan] = await tx
						.select({
							dp: pmbPaymentPlan.pendaftaranDp,
							status: students.studentStatus,
						})
						.from(pmbPaymentPlan)
						.innerJoin(students, eq(students.id, pmbPaymentPlan.studentId))
						.where(eq(pmbPaymentPlan.studentId, studentId))
						.for("update");
					if (plan?.status !== "menunggu_pembayaran") {
						throw new PembayaranDpError(
							"Pembayaran DP hanya untuk mahasiswa di antrean tagihan.",
						);
					}
					nominalDp = plan.dp ?? 0;
					const lama = await tx
						.select({ nominal: dpPayments.nominal })
						.from(dpPayments)
						.where(eq(dpPayments.studentId, studentId));
					sisa = nominalDp - totalDibayar(lama) - body.nominal;
					if (sisa < 0) {
						throw new PembayaranDpError(
							`Nominal melebihi sisa DP (Rp ${Math.max(sisa + body.nominal, 0).toLocaleString("id-ID")}).`,
						);
					}
					await tx.insert(dpPayments).values({
						studentId,
						nominal: body.nominal,
						paidDate: body.paidDate,
						method: body.method,
						proofUrl: body.proofUrl,
						createdBy: userId,
					});
					await tx
						.update(pmbPaymentPlan)
						.set({
							billingDueDate: body.dueDate
								? new Date(`${body.dueDate}T23:59:59`)
								: null,
							updatedAt: new Date(),
						})
						.where(eq(pmbPaymentPlan.studentId, studentId));
					await tx
						.update(students)
						.set({ isArchived: false, updatedAt: new Date() })
						.where(eq(students.id, studentId));
				});
			} catch (err) {
				if (!(err instanceof PembayaranDpError)) throw err;
				set.status = 400;
				return { success: false, message: err.message };
			}

			if (userId) {
				await db.insert(auditLogs).values({
					userId,
					action: "CREATE_DP_PAYMENT",
					entity: "students",
					entityId: studentId,
					details: {
						nominal: body.nominal,
						paidDate: body.paidDate,
						method: body.method,
						sisa,
					},
				});
			}
			if (sisa > 0) {
				await invalidateFinanceCache(studentId);
				return { success: true, lunas: false, sisa };
			}
			const res = await simpanRegistrasi({
				studentId,
				nominal: nominalDp,
				status: true,
				buktiUrl: body.proofUrl,
				paidDate: new Date(body.paidDate),
				userId,
			});
			return { success: true, lunas: true, sisa, nimIssued: res.nimIssued };
		},
		{
			body: t.Object({
				nominal: t.Integer({ minimum: 1, maximum: 999_999_999 }),
				paidDate: t.String({ format: "date" }),
				method: BILLING_TYPE,
				proofUrl: t.Optional(
					t.String({ pattern: "^/files/[^/]+/download$", maxLength: 200 }),
				),
				// Batas bayar sisa (hanya untuk cicilan)
				dueDate: t.Optional(t.String({ format: "date" })),
			}),
		},
	)

	// Waiting list: hapus pembayaran DP yang salah catat (selama belum lunas)
	.delete("/waiting-list/:studentId/payments/:paymentId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const studentId = parseInt(params.studentId, 10);
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
			columns: { name: true, studentStatus: true },
		});
		if (student?.studentStatus !== "menunggu_pembayaran") {
			set.status = 400;
			return {
				success: false,
				message: "Pembayaran hanya dapat dihapus selama DP belum lunas.",
			};
		}
		const [dihapus] = await db
			.delete(dpPayments)
			.where(
				and(
					eq(dpPayments.id, parseInt(params.paymentId, 10)),
					eq(dpPayments.studentId, studentId),
				),
			)
			.returning();
		if (!dihapus) {
			set.status = 404;
			return { success: false, message: "Pembayaran tidak ditemukan" };
		}
		const userId = await getValidUserId(user);
		if (userId) {
			await db.insert(auditLogs).values({
				userId,
				action: "DELETE_DP_PAYMENT",
				entity: "students",
				entityId: studentId,
				details: {
					studentName: student.name,
					nominal: dihapus.nominal,
					paidDate: dihapus.paidDate,
				},
			});
		}
		const fileId = dihapus.proofUrl?.split("/")[2];
		if (fileId) await fileService.deleteFile(fileId).catch(() => {});
		await invalidateFinanceCache(studentId);
		return { success: true };
	});
