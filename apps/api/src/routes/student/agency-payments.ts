import { and, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	agencyPayments,
	financeDocuments,
	internshipData,
} from "../../db/schema";
import {
	agencyProofKey,
	getAgencyLedger,
	syncAgencyFlags,
} from "../../lib/agency-payments";
import { recordAuditEvent } from "../../lib/audit.service";
import { type AuthUser, getValidUserId, hasRole } from "../../lib/permissions";
import { checkUploadContent } from "../../lib/student-upload-policy";
import { fileService } from "../../modules/file/service/file.service";
import { invalidateFinanceCaches } from "./finance";

const fail = (
	set: { status?: number | string },
	status: number,
	message: string,
) => {
	set.status = status;
	return { success: false, message };
};

class UserError extends Error {}

export const isRealDate = (v: string) =>
	/^\d{4}-\d{2}-\d{2}$/.test(v) &&
	new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Jejak audit buku pembayaran agensi (panel Finance). */
const auditAgency = (options: {
	user: AuthUser;
	request: Request;
	studentId: number;
	action: string;
	entityId?: number | null;
	beforeData?: Record<string, unknown> | null;
	afterData?: Record<string, unknown> | null;
	summary: string;
}) =>
	recordAuditEvent({
		user: options.user,
		request: options.request,
		studentId: options.studentId,
		category: "student",
		panel: "finance",
		action: options.action,
		entity: "agency_payments",
		entityId: options.entityId ?? null,
		targetLabel: "Pembayaran ke Agensi",
		beforeData: options.beforeData ?? null,
		afterData: options.afterData ?? null,
		summary: options.summary,
	});

const studentIdOf = (raw: string) => {
	const id = Number(raw);
	return Number.isInteger(id) && id > 0 ? id : null;
};

/** Buku pembayaran Finance ke agensi mitra: total, pembayaran + bukti, status otomatis. */
export const agencyPaymentsRoutes = new Elysia()
	.get("/:id/finance/agency-ledger", async (context) => {
		const { params, set } = context;
		const user = (context as { user?: AuthUser }).user ?? null;
		if (!user) return fail(set, 401, "Unauthorized");
		if (!hasRole(user, "finance", "superadmin", "magang", "internship")) {
			return fail(set, 403, "Forbidden");
		}
		const studentId = studentIdOf(params.id);
		if (!studentId) return fail(set, 400, "ID mahasiswa tidak valid");
		return { success: true, data: await getAgencyLedger(studentId) };
	})
	.put(
		"/:id/finance/agency-ledger/total",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as { user?: AuthUser }).user ?? null;
			if (!user) return fail(set, 401, "Unauthorized");
			if (!hasRole(user, "finance", "superadmin")) {
				return fail(set, 403, "Forbidden");
			}
			const studentId = studentIdOf(params.id);
			if (!studentId) return fail(set, 400, "ID mahasiswa tidak valid");

			const ledger = await getAgencyLedger(studentId);
			if (body.total < ledger.terbayar) {
				return fail(
					set,
					400,
					"Total tidak boleh di bawah jumlah yang sudah terbayar",
				);
			}
			await syncAgencyFlags(studentId, body.total);
			await auditAgency({
				user,
				request: context.request,
				studentId,
				action: "AGENCY_TOTAL_UPDATED",
				beforeData: { total: ledger.total },
				afterData: { total: body.total },
				summary: `Total biaya agensi: ${ledger.total} → ${body.total}`,
			});
			await invalidateFinanceCaches(studentId);
			return { success: true, data: await getAgencyLedger(studentId) };
		},
		{
			body: t.Object({ total: t.Integer({ minimum: 0, maximum: 999999999 }) }),
		},
	)
	.post(
		"/:id/finance/agency-ledger/payments",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as { user?: AuthUser }).user ?? null;
			if (!user) return fail(set, 401, "Unauthorized");
			if (!hasRole(user, "finance", "superadmin")) {
				return fail(set, 403, "Forbidden");
			}
			const studentId = studentIdOf(params.id);
			if (!studentId) return fail(set, 400, "ID mahasiswa tidak valid");

			const { nominal, paidDate, file } = body;
			if (!Number.isInteger(nominal) || nominal <= 0) {
				return fail(set, 400, "Nominal harus lebih dari 0");
			}
			if (!isRealDate(paidDate)) {
				return fail(set, 400, "Tanggal bayar tidak valid");
			}
			if (
				file.type !== "application/pdf" &&
				!file.name.toLowerCase().endsWith(".pdf")
			) {
				return fail(set, 400, "Bukti pembayaran wajib berformat PDF");
			}
			if (file.size > 5 * 1024 * 1024) {
				return fail(set, 400, "Ukuran file maksimal 5MB");
			}
			const contentError = await checkUploadContent(file, "pdf");
			if (contentError) return fail(set, 400, contentError);

			const pre = await getAgencyLedger(studentId);
			if (pre.total <= 0) {
				return fail(set, 400, "Isi total biaya agensi terlebih dahulu");
			}

			const uploaderId = await getValidUserId(user);
			let paymentId: number | null = null;
			try {
				// Satu transaksi dengan baris internship_data dikunci: dua permintaan
				// bersamaan tidak bisa sama-sama lolos cek sisa, dan pembayaran tidak
				// tersimpan tanpa bukti (gagal di mana pun = semuanya dibatalkan).
				await db.transaction(async (tx) => {
					await tx.execute(
						sql`SELECT id FROM internship_data WHERE student_id = ${studentId} FOR UPDATE`,
					);
					const row = await tx.query.internshipData.findFirst({
						where: eq(internshipData.studentId, studentId),
						columns: { agenTotalNominal: true },
					});
					const [{ paid }] = await tx
						.select({
							paid: sql<number>`COALESCE(SUM(${agencyPayments.nominal}), 0)::int`,
						})
						.from(agencyPayments)
						.where(eq(agencyPayments.studentId, studentId));
					const sisa = (row?.agenTotalNominal ?? 0) - paid;
					if (nominal > sisa) {
						throw new UserError(
							`Nominal melebihi sisa tagihan (${Math.max(sisa, 0)})`,
						);
					}

					const [payment] = await tx
						.insert(agencyPayments)
						.values({ studentId, nominal, paidDate, createdBy: uploaderId })
						.returning();
					paymentId = payment.id;
					const upload = await fileService.uploadFile({
						file,
						studentId,
						category: "finance",
						panel: "finance",
						documentKey: agencyProofKey(payment.id),
						uploadedBy: user.id,
					});
					try {
						await tx.insert(financeDocuments).values({
							studentId,
							documentKey: agencyProofKey(payment.id),
							fileName: file.name,
							fileUrl: `/files/${upload.id}/download`,
							fileSize: file.size,
							mimeType: file.type,
							uploadedBy: user.id,
						});
					} catch (err) {
						await fileService.deleteFile(upload.id).catch(() => {});
						throw err;
					}
				});
			} catch (err) {
				if (err instanceof UserError) return fail(set, 400, err.message);
				return fail(
					set,
					400,
					(err as Error).message || "Gagal menyimpan bukti",
				);
			}

			await syncAgencyFlags(studentId);
			await auditAgency({
				user,
				request: context.request,
				studentId,
				action: "AGENCY_PAYMENT_RECORDED",
				entityId: paymentId,
				afterData: { nominal, paidDate, fileName: file.name },
				summary: `Pembayaran ke agensi dicatat: ${nominal} (${paidDate})`,
			});
			await invalidateFinanceCaches(studentId);
			return { success: true, data: await getAgencyLedger(studentId) };
		},
		{
			body: t.Object({
				nominal: t.Numeric(),
				paidDate: t.String(),
				file: t.File(),
			}),
		},
	)
	.delete("/:id/finance/agency-ledger/payments/:paymentId", async (context) => {
		const { params, set } = context;
		const user = (context as { user?: AuthUser }).user ?? null;
		if (!user) return fail(set, 401, "Unauthorized");
		if (!hasRole(user, "finance", "superadmin")) {
			return fail(set, 403, "Forbidden");
		}
		const studentId = studentIdOf(params.id);
		const paymentId = Number(params.paymentId);
		if (!studentId || !Number.isInteger(paymentId)) {
			return fail(set, 400, "Parameter tidak valid");
		}
		const [pay] = await db
			.select()
			.from(agencyPayments)
			.where(
				and(
					eq(agencyPayments.id, paymentId),
					eq(agencyPayments.studentId, studentId),
				),
			);
		if (!pay) return fail(set, 404, "Pembayaran tidak ditemukan");

		const docs = await db
			.select()
			.from(financeDocuments)
			.where(
				and(
					eq(financeDocuments.studentId, studentId),
					eq(financeDocuments.documentKey, agencyProofKey(paymentId)),
				),
			);
		await db
			.delete(financeDocuments)
			.where(
				and(
					eq(financeDocuments.studentId, studentId),
					eq(financeDocuments.documentKey, agencyProofKey(paymentId)),
				),
			);
		await db.delete(agencyPayments).where(eq(agencyPayments.id, paymentId));
		for (const d of docs) {
			const id = d.fileUrl.match(/\/files\/([^/]+)\/download/)?.[1];
			if (id) await fileService.deleteFile(id).catch(() => {});
		}

		await syncAgencyFlags(studentId);
		await auditAgency({
			user,
			request: context.request,
			studentId,
			action: "AGENCY_PAYMENT_DELETED",
			entityId: paymentId,
			beforeData: { nominal: pay.nominal, paidDate: pay.paidDate },
			summary: `Pembayaran ke agensi dihapus: ${pay.nominal} (${pay.paidDate})`,
		});
		await invalidateFinanceCaches(studentId);
		return { success: true, data: await getAgencyLedger(studentId) };
	});
