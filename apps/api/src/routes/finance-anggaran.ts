import { eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	practicesBudgetRequests,
	practicesMaterialReports,
} from "../db/schema";
import { getValidUserId, hasRole } from "../lib/permissions";
import { fileService } from "../modules/file/service/file.service";

/** Anggaran praktik & laporan sisa bahan. Digabung ke financeRouter di finance.ts. */
export const financeAnggaranRouter = new Elysia()
	// Tab 3: Anggaran Praktik & Laporan Sisa Bahan Vokasi
	.get("/anggaran-praktik", async ({ user }: any) => {
		if (!hasRole(user, "finance"))
			return { success: false, message: "Forbidden" };

		const requests = await db.query.practicesBudgetRequests.findMany({
			with: {
				course: true,
				dosen: {
					columns: {
						id: true,
						fullName: true,
						username: true,
						email: true,
						phone: true,
					},
				},
				approvedBy: {
					columns: { id: true, fullName: true, username: true },
				},
				materialReports: true,
			},
			orderBy: (practicesBudgetRequests, { desc }) => [
				desc(practicesBudgetRequests.createdAt),
			],
		});
		return { success: true, data: requests };
	})
	.patch(
		"/anggaran-praktik/:requestId/approve",
		async ({ params: { requestId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const reqId = parseInt(requestId, 10);
			const existing = await db.query.practicesBudgetRequests.findFirst({
				where: eq(practicesBudgetRequests.id, reqId),
			});
			if (!existing) {
				set.status = 404;
				return {
					success: false,
					message: "Pengajuan anggaran tidak ditemukan",
				};
			}

			const validApproverId = await getValidUserId(user);

			const updateData: any = {
				status: "disetujui",
				approvedBy: validApproverId,
				approvedAt: new Date(),
				updatedAt: new Date(),
			};
			if (body?.buktiPencairanUrl) {
				updateData.buktiPencairanUrl = body.buktiPencairanUrl;
				updateData.buktiPencairanFileName =
					body.buktiPencairanFileName || "Bukti Pencairan Anggaran";
				updateData.tanggalPencairan = body.tanggalPencairan
					? new Date(body.tanggalPencairan)
					: new Date();
			}
			await db
				.update(practicesBudgetRequests)
				.set(updateData)
				.where(eq(practicesBudgetRequests.id, reqId));
			return {
				success: true,
				message: "Pengajuan anggaran berhasil disetujui",
			};
		},
		{
			body: t.Optional(
				t.Object({
					buktiPencairanUrl: t.Optional(t.String()),
					buktiPencairanFileName: t.Optional(t.String()),
					tanggalPencairan: t.Optional(t.String()),
				}),
			),
		},
	)
	.patch(
		"/anggaran-praktik/:requestId/bukti",
		async ({ params: { requestId }, body, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			await db
				.update(practicesBudgetRequests)
				.set({
					buktiPencairanUrl: body.buktiPencairanUrl || null,
					buktiPencairanFileName: body.buktiPencairanFileName || null,
					tanggalPencairan: body.tanggalPencairan
						? new Date(body.tanggalPencairan)
						: body.buktiPencairanUrl
							? new Date()
							: null,
					updatedAt: new Date(),
				})
				.where(eq(practicesBudgetRequests.id, parseInt(requestId)));
			return { success: true };
		},
		{
			body: t.Object({
				buktiPencairanUrl: t.Optional(t.Union([t.String(), t.Null()])),
				buktiPencairanFileName: t.Optional(t.Union([t.String(), t.Null()])),
				tanggalPencairan: t.Optional(t.Union([t.String(), t.Null()])),
			}),
		},
	)
	.post(
		"/anggaran-praktik/:requestId/upload-bukti",
		async ({ params: { requestId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const reqId = parseInt(requestId, 10);
			const file = body.file as File;
			if (!file || !file.name) {
				set.status = 400;
				return {
					success: false,
					message: "File bukti pencairan tidak ditemukan dalam request",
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
						"Format berkas tidak valid. Dokumen bukti pencairan anggaran wajib berformat PDF sesuai standar sistem.",
				};
			}

			const validUploaderId = await getValidUserId(user);

			let uploadResult;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					category: "finance",
					panel: "finance",
					documentKey: `bukti_anggaran_praktik_${reqId}`,
					uploadedBy: validUploaderId ?? undefined,
				});
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const filePath = `/files/${uploadResult.id}/download`;

			await db
				.update(practicesBudgetRequests)
				.set({
					buktiPencairanUrl: filePath,
					buktiPencairanFileName: uploadResult.originalName,
					tanggalPencairan: new Date(),
					updatedAt: new Date(),
				})
				.where(eq(practicesBudgetRequests.id, reqId));

			return {
				success: true,
				message: "Bukti pencairan anggaran berhasil diunggah",
				data: {
					buktiPencairanUrl: filePath,
					buktiPencairanFileName: uploadResult.originalName,
					tanggalPencairan: new Date().toISOString(),
				},
			};
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.delete(
		"/anggaran-praktik/:requestId/bukti",
		async ({ params: { requestId }, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const reqId = parseInt(requestId, 10);
			await db
				.update(practicesBudgetRequests)
				.set({
					buktiPencairanUrl: null,
					buktiPencairanFileName: null,
					tanggalPencairan: null,
					updatedAt: new Date(),
				})
				.where(eq(practicesBudgetRequests.id, reqId));

			return {
				success: true,
				message: "Bukti pencairan anggaran berhasil dihapus",
			};
		},
	)
	.patch(
		"/anggaran-praktik/:requestId/reject",
		async ({ params: { requestId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const reason = (body?.catatanFinance || "").trim();
			if (!reason) {
				set.status = 400;
				return {
					success: false,
					message: "Alasan penolakan tertulis wajib diisi",
				};
			}
			const reqId = parseInt(requestId, 10);
			const existing = await db.query.practicesBudgetRequests.findFirst({
				where: eq(practicesBudgetRequests.id, reqId),
			});
			if (!existing) {
				set.status = 404;
				return {
					success: false,
					message: "Pengajuan anggaran tidak ditemukan",
				};
			}
			await db
				.update(practicesBudgetRequests)
				.set({
					status: "ditolak",
					catatanFinance: reason,
					updatedAt: new Date(),
				})
				.where(eq(practicesBudgetRequests.id, reqId));
			return {
				success: true,
				message: "Pengajuan anggaran berhasil ditolak",
			};
		},
		{ body: t.Object({ catatanFinance: t.String() }) },
	)
	.patch(
		"/anggaran-praktik/:requestId/reset",
		async ({ params: { requestId }, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			await db
				.update(practicesBudgetRequests)
				.set({
					status: "menunggu",
					catatanFinance: null,
					approvedBy: null,
					approvedAt: null,
					buktiPencairanUrl: null,
					buktiPencairanFileName: null,
					tanggalPencairan: null,
					updatedAt: new Date(),
				})
				.where(eq(practicesBudgetRequests.id, parseInt(requestId)));
			return { success: true };
		},
	)

	.post(
		"/laporan-sisa-bahan",
		async ({ body, set, user }: any) => {
			if (!hasRole(user, "dosen", "akademik"))
				return { success: false, message: "Forbidden" };

			const reqId = parseInt(body.budgetRequestId, 10);
			const targetReq = await db.query.practicesBudgetRequests.findFirst({
				where: eq(practicesBudgetRequests.id, reqId),
			});
			if (!targetReq || targetReq.status !== "disetujui") {
				set.status = 400;
				return {
					success: false,
					message:
						"Laporan sisa bahan hanya dapat diunggah untuk pengajuan praktik yang telah disetujui (ACC) oleh Finance",
				};
			}

			await db.insert(practicesMaterialReports).values({
				budgetRequestId: reqId,
				dosenId: user.id,
				daftarSisaBahan: body.daftarSisaBahan,
				catatanDosen: body.catatanDosen,
				fileUrl: body.fileUrl,
				fileName: body.fileName,
			});
			return { success: true };
		},
		{
			body: t.Object({
				budgetRequestId: t.String(),
				daftarSisaBahan: t.Any(),
				catatanDosen: t.Optional(t.String()),
				fileUrl: t.Optional(t.String()),
				fileName: t.Optional(t.String()),
			}),
		},
	)

	.get("/laporan-sisa-bahan", async ({ user }: any) => {
		if (!hasRole(user, "finance"))
			return { success: false, message: "Forbidden" };
		const reports = await db.query.practicesMaterialReports.findMany({
			with: {
				dosen: {
					columns: {
						id: true,
						fullName: true,
						username: true,
						email: true,
						phone: true,
					},
				},
				budgetRequest: {
					with: {
						course: true,
					},
				},
			},
			orderBy: (practicesMaterialReports, { desc }) => [
				desc(practicesMaterialReports.createdAt),
			],
		});
		return { success: true, data: reports };
	});
