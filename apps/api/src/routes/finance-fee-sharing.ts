import { desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	feeDisbursementLogs,
	feeShareRecipients,
	financeData,
} from "../db/schema";
import { updateFeeRecipient } from "../lib/fee-sharing";
import { invalidateFinanceCache } from "../lib/finance-cache";
import { getValidUserId, hasRole } from "../lib/permissions";
import { FEE_RECIPIENT_FIELDS, recordPmbChange } from "../lib/pmb-audit";
import { fileService } from "../modules/file/service/file.service";

/** Distribusi fee mitra. Digabung ke financeRouter di finance.ts. */
export const financeFeeSharingRouter = new Elysia()
	// Tab 2: Fee Sharing
	.post(
		"/fee-sharing/:studentId",
		async ({ params: { studentId }, body, user, request }: any) => {
			if (!hasRole(user, "pmb", "finance"))
				return { success: false, message: "Forbidden" };
			const [created] = await db
				.insert(feeShareRecipients)
				.values({
					studentId: parseInt(studentId),
					namaReferral: body.namaReferral,
					kategori: body.kategori,
					noRekening: body.noRekening,
					namaBank: body.namaBank,
					noHp: body.noHp,
					nominalFee: body.nominalFee || 0,
					statusPencairan: "belum_dibayarkan",
					createdBy: user.id,
				})
				.returning();
			await recordPmbChange({
				user,
				request,
				studentId: created.studentId,
				panel: "finance",
				action: "FEE_RECIPIENT_CREATED",
				entity: "fee_share_recipient",
				entityId: created.id,
				label: `Penerima fee ${created.namaReferral}`,
				before: null,
				after: created as Record<string, unknown>,
				fields: FEE_RECIPIENT_FIELDS,
			});
			await invalidateFinanceCache(parseInt(studentId, 10));
			return { success: true };
		},
		{
			body: t.Object({
				namaReferral: t.String(),
				kategori: t.String(),
				noRekening: t.String(),
				namaBank: t.String(),
				noHp: t.String(),
				nominalFee: t.Optional(t.Number()),
			}),
		},
	)

	.get(
		"/fee-sharing/:studentId",
		async ({ params: { studentId }, user }: any) => {
			if (!hasRole(user, "finance", "pmb"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId, 10);
			const recipients = await db.query.feeShareRecipients.findMany({
				where: eq(feeShareRecipients.studentId, sId),
				with: {
					disbursementLogs: {
						orderBy: [desc(feeDisbursementLogs.terminNumber)],
						with: {
							disbursedByUser: {
								columns: { id: true, fullName: true, username: true },
							},
						},
					},
				},
				orderBy: [desc(feeShareRecipients.createdAt)],
			});
			const fin = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, sId),
			});
			return {
				success: true,
				data: {
					recipients,
					totalBiayaPromosi: fin?.totalBiayaPromosi ?? 0,
				},
			};
		},
	)
	.patch(
		"/fee-sharing/:studentId/total-promosi",
		async ({ params: { studentId }, body, set, user }: any) => {
			if (
				!user ||
				(user.role !== "finance" &&
					user.role !== "superadmin" &&
					user.role !== "pmb")
			) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const sId = parseInt(studentId, 10);
			const totalBiayaPromosi = Math.max(
				0,
				Number(body.totalBiayaPromosi) || 0,
			);

			const current = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, sId),
			});
			if (!current) {
				await db.insert(financeData).values({
					studentId: sId,
					totalBiayaPromosi,
				});
			} else {
				await db
					.update(financeData)
					.set({
						totalBiayaPromosi,
						updatedAt: new Date(),
					})
					.where(eq(financeData.studentId, sId));
			}

			await invalidateFinanceCache(sId);
			return { success: true, data: { totalBiayaPromosi } };
		},
		{
			body: t.Object({
				totalBiayaPromosi: t.Number(),
			}),
		},
	)
	.patch(
		"/fee-sharing/recipients/:recipientId",
		async ({ params: { recipientId }, body, set, user, request }: any) => {
			if (!hasRole(user, "finance", "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			// Aturan sama dengan route PMB (status hanya Finance, status ikut pencairan)
			const result = await updateFeeRecipient({
				recipientId: parseInt(recipientId, 10),
				body: body ?? {},
				user,
				request,
				panel: "finance",
			});
			if (!result.ok) {
				set.status = result.status;
				return { success: false, message: result.message };
			}
			await invalidateFinanceCache(result.studentId);

			return { success: true };
		},
	)
	// Segmen 13: Upload Bukti Transfer Bank Pencairan Termin Fee Sharing
	.post(
		"/fee-sharing/recipients/:recipientId/upload-proof",
		async ({ params: { recipientId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya divisi Finance yang memiliki wewenang mengunggah bukti transfer fee sharing",
				};
			}
			const recipientIdInt = parseInt(recipientId, 10);
			const file = body.file as File;
			if (!file || !file.name) {
				set.status = 400;
				return {
					success: false,
					message: "File bukti transfer tidak ditemukan dalam request",
				};
			}

			// Standarisasi seluruh dokumen keuangan berformat PDF (Segmen 5 & 12)
			if (
				file.type !== "application/pdf" &&
				!file.name.toLowerCase().endsWith(".pdf")
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Format berkas tidak valid. Dokumen bukti transfer keuangan wajib berformat PDF sesuai standar sistem.",
				};
			}

			const validUploaderId = await getValidUserId(user);
			const recipientRow = await db.query.feeShareRecipients.findFirst({
				where: eq(feeShareRecipients.id, recipientIdInt),
				columns: { studentId: true },
			});

			let uploadResult;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					studentId: recipientRow?.studentId ?? undefined,
					category: "finance",
					panel: "finance",
					documentKey: `fee_transfer_${recipientIdInt}_${Date.now()}`,
					uploadedBy: validUploaderId ?? undefined,
				});
			} catch (err: any) {
				set.status = 400;
				return {
					success: false,
					message: err?.message || "Gagal mengunggah berkas",
				};
			}

			const filePath = `/files/${uploadResult.id}/download`;

			return {
				success: true,
				message: "Bukti transfer bank berhasil diunggah",
				data: {
					transferProofUrl: filePath,
					transferProofFileName: uploadResult.originalName,
				},
			};
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	// Segmen 13: Pencairan Fee Sharing Bertahap (Multi-Termin) oleh Finance
	.post(
		"/fee-sharing/recipients/:recipientId/disburse",
		async ({ params: { recipientId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya divisi Finance yang memiliki wewenang mencairkan fee sharing",
				};
			}
			const recipientIdInt = parseInt(recipientId, 10);
			const recipient = await db.query.feeShareRecipients.findFirst({
				where: eq(feeShareRecipients.id, recipientIdInt),
			});
			if (!recipient) {
				set.status = 404;
				return {
					success: false,
					message: "Data penerima fee sharing tidak ditemukan",
				};
			}

			const amount = Math.max(0, Number(body.amount) || 0);
			if (amount <= 0) {
				set.status = 400;
				return {
					success: false,
					message: "Nominal pencairan fee sharing harus lebih dari Rp 0",
				};
			}

			const existingLogs = await db.query.feeDisbursementLogs.findMany({
				where: eq(feeDisbursementLogs.recipientId, recipientIdInt),
			});

			const nextTermin = body.terminNumber
				? Number(body.terminNumber)
				: existingLogs.length + 1;
			const disbursedDate = body.disbursedAt
				? new Date(body.disbursedAt)
				: new Date();
			const validUserId = await getValidUserId(user);

			const [newLog] = await db
				.insert(feeDisbursementLogs)
				.values({
					recipientId: recipientIdInt,
					studentId: recipient.studentId,
					terminNumber: nextTermin,
					amount,
					transferProofUrl: body.transferProofUrl || null,
					transferProofFileName:
						body.transferProofFileName ||
						(body.transferProofUrl ? "Bukti_Transfer_Fee.pdf" : null),
					disbursedAt: disbursedDate,
					disbursedBy: validUserId,
					notes: body.notes || null,
				})
				.returning();

			// Recalculate total disbursed
			const allLogs = [...existingLogs, newLog];
			const totalDisbursed = allLogs.reduce(
				(sum, l) => sum + (l.amount || 0),
				0,
			);

			let newStatus = "belum_dibayarkan";
			const targetNominal = recipient.nominalFee || 0;
			if (totalDisbursed >= targetNominal && targetNominal > 0) {
				newStatus = "sudah_dibayarkan";
			} else if (totalDisbursed > 0) {
				newStatus = "cair_sebagian";
			}

			await db
				.update(feeShareRecipients)
				.set({
					statusPencairan: newStatus,
					tanggalCair: disbursedDate,
					updatedAt: new Date(),
				})
				.where(eq(feeShareRecipients.id, recipientIdInt));

			await invalidateFinanceCache(recipient.studentId);

			return {
				success: true,
				message: `Pencairan Termin ${nextTermin} sebesar Rp ${amount.toLocaleString("id-ID")} berhasil dicatat`,
				data: {
					log: newLog,
					statusPencairan: newStatus,
					totalDisbursed,
				},
			};
		},
		{
			body: t.Object({
				amount: t.Number(),
				terminNumber: t.Optional(t.Number()),
				disbursedAt: t.Optional(t.String()),
				notes: t.Optional(t.String()),
				transferProofUrl: t.Optional(t.String()),
				transferProofFileName: t.Optional(t.String()),
			}),
		},
	)
	// Segmen 13: Hapus / Batalkan Pencairan Termin Tertentu
	.delete(
		"/fee-sharing/disbursements/:logId",
		async ({ params: { logId }, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya divisi Finance yang memiliki wewenang membatalkan pencairan fee",
				};
			}
			const lId = parseInt(logId, 10);
			const log = await db.query.feeDisbursementLogs.findFirst({
				where: eq(feeDisbursementLogs.id, lId),
			});
			if (!log) {
				set.status = 404;
				return {
					success: false,
					message: "Riwayat pencairan tidak ditemukan",
				};
			}

			const recipientId = log.recipientId;
			const studentId = log.studentId;

			await db
				.delete(feeDisbursementLogs)
				.where(eq(feeDisbursementLogs.id, lId));

			// Recalculate recipient status
			const remainingLogs = await db.query.feeDisbursementLogs.findMany({
				where: eq(feeDisbursementLogs.recipientId, recipientId),
				orderBy: [desc(feeDisbursementLogs.disbursedAt)],
			});

			const recipient = await db.query.feeShareRecipients.findFirst({
				where: eq(feeShareRecipients.id, recipientId),
			});

			const totalDisbursed = remainingLogs.reduce(
				(sum, l) => sum + (l.amount || 0),
				0,
			);

			let newStatus = "belum_dibayarkan";
			const targetNominal = recipient?.nominalFee || 0;
			if (totalDisbursed >= targetNominal && targetNominal > 0) {
				newStatus = "sudah_dibayarkan";
			} else if (totalDisbursed > 0) {
				newStatus = "cair_sebagian";
			}

			await db
				.update(feeShareRecipients)
				.set({
					statusPencairan: newStatus,
					tanggalCair: remainingLogs[0]?.disbursedAt || null,
					updatedAt: new Date(),
				})
				.where(eq(feeShareRecipients.id, recipientId));

			await invalidateFinanceCache(studentId);

			return {
				success: true,
				message: "Riwayat pencairan termin berhasil dihapus",
				data: { statusPencairan: newStatus, totalDisbursed },
			};
		},
	)
	// Segmen 13: Edit / Update Pencairan Termin Tertentu
	.put(
		"/fee-sharing/disbursements/:logId",
		async ({ params: { logId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya divisi Finance yang memiliki wewenang mengedit pencairan fee",
				};
			}
			const lId = parseInt(logId, 10);
			const log = await db.query.feeDisbursementLogs.findFirst({
				where: eq(feeDisbursementLogs.id, lId),
			});
			if (!log) {
				set.status = 404;
				return {
					success: false,
					message: "Riwayat pencairan tidak ditemukan",
				};
			}

			const amount =
				body.amount !== undefined
					? Math.max(0, Number(body.amount) || 0)
					: log.amount;
			if (amount <= 0) {
				set.status = 400;
				return {
					success: false,
					message: "Nominal pencairan fee sharing harus lebih dari Rp 0",
				};
			}

			const updateValues: any = {
				amount,
				updatedAt: new Date(),
			};
			if (body.terminNumber !== undefined)
				updateValues.terminNumber = Number(body.terminNumber);
			if (body.disbursedAt !== undefined)
				updateValues.disbursedAt = new Date(body.disbursedAt);
			if (body.notes !== undefined) updateValues.notes = body.notes;
			if (body.transferProofUrl !== undefined)
				updateValues.transferProofUrl = body.transferProofUrl;
			if (body.transferProofFileName !== undefined)
				updateValues.transferProofFileName = body.transferProofFileName;

			await db
				.update(feeDisbursementLogs)
				.set(updateValues)
				.where(eq(feeDisbursementLogs.id, lId));

			// Recalculate recipient status
			const remainingLogs = await db.query.feeDisbursementLogs.findMany({
				where: eq(feeDisbursementLogs.recipientId, log.recipientId),
				orderBy: [desc(feeDisbursementLogs.disbursedAt)],
			});

			const recipient = await db.query.feeShareRecipients.findFirst({
				where: eq(feeShareRecipients.id, log.recipientId),
			});

			const totalDisbursed = remainingLogs.reduce(
				(sum, l) => sum + (l.amount || 0),
				0,
			);

			let newStatus = "belum_dibayarkan";
			const targetNominal = recipient?.nominalFee || 0;
			if (totalDisbursed >= targetNominal && targetNominal > 0) {
				newStatus = "sudah_dibayarkan";
			} else if (totalDisbursed > 0) {
				newStatus = "cair_sebagian";
			}

			await db
				.update(feeShareRecipients)
				.set({
					statusPencairan: newStatus,
					tanggalCair: remainingLogs[0]?.disbursedAt || null,
					updatedAt: new Date(),
				})
				.where(eq(feeShareRecipients.id, log.recipientId));

			await invalidateFinanceCache(log.studentId);

			return {
				success: true,
				message: "Data pencairan termin berhasil diperbarui",
				data: { statusPencairan: newStatus, totalDisbursed },
			};
		},
		{
			body: t.Object({
				amount: t.Optional(t.Number()),
				terminNumber: t.Optional(t.Number()),
				disbursedAt: t.Optional(t.String()),
				notes: t.Optional(t.String()),
				transferProofUrl: t.Optional(t.String()),
				transferProofFileName: t.Optional(t.String()),
			}),
		},
	);
