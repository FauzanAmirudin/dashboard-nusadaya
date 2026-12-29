import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	feeDisbursementLogs,
	feeShareRecipients,
	financeData,
	pmbChecklistHistory,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbPaymentPlan,
	students,
	users,
} from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import {
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { deleteFeeRecipient, updateFeeRecipient } from "../../lib/fee-sharing";
import { partitionError, talanganError } from "../../lib/finance-limits";
import { syncPmbIdentityToMagang } from "../../lib/magang-sync";
import { getValidUserId, hasRole } from "../../lib/permissions";
import {
	getPmbAccRequirements,
	PMB_REQUIRED_DOC_FIELDS,
} from "../../lib/pmb-acc-requirements";
import {
	FEE_RECIPIENT_FIELDS,
	PAYMENT_PLAN_FIELDS,
	PMB_TEXT_FIELDS,
	recordPmbChange,
} from "../../lib/pmb-audit";
import {
	applyPmbChecklist,
	uncheckPmbItemIfNoFile,
} from "../../lib/pmb-checklist";
import { denyStudentRead } from "../../lib/student-access";
import { applyDpVerification } from "../../lib/student-activation";
import { fileService } from "../../modules/file/service/file.service";
import { invalidateFinanceCaches } from "./finance";

export const invalidatePmbCache = async (studentId: number) => {
	await Promise.all([
		cacheDel(`cache:student:${studentId}`),
		cacheInvalidatePattern("cache:students:list:*"),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
	]);
};

export const pmbRoutes = new Elysia()
	.put(
		"/:id/pmb",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const before = await db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
			});

			// Data teks: hanya kolom yang dikirim yang berubah
			await db
				.update(pmbData)
				.set({
					notes: body.notes,
					rekomendasi: body.rekomendasi,
					timVisit: body.timVisit,
					timSosialisasi: body.timSosialisasi,
					roReferral: body.roReferral,
					mitraSponsor: body.mitraSponsor,
					koordinator: body.koordinator,
					// rumahJuang tidak lagi diubah dari PMB: dikelola CRM setelah DP lunas
					updatedAt: new Date(),
				})
				.where(eq(pmbData.studentId, id));

			// Checklist, riwayat, status, dan reset ACC dikelola satu jalur
			await applyPmbChecklist({
				studentId: id,
				changes: body,
				source: "manual",
				userId: await getValidUserId(user),
			});

			const sent = Object.fromEntries(
				PMB_TEXT_FIELDS.filter((key) => (body as any)[key] !== undefined).map(
					(key) => [key, (body as any)[key]],
				),
			);
			await recordPmbChange({
				user,
				request: context.request,
				studentId: id,
				action: "PMB_DATA_UPDATED",
				entity: "pmb_data",
				entityId: id,
				label: "Data PMB",
				before: before as Record<string, unknown> | undefined,
				after: { ...before, ...sent },
				fields: PMB_TEXT_FIELDS,
			});

			await invalidatePmbCache(id);

			return { success: true };
		},
		{
			body: t.Object({
				formReceived: t.Boolean(),
				documentsComplete: t.Boolean(),
				dataInputted: t.Boolean(),
				initialFollowUp: t.Boolean(),
				pasFoto: t.Optional(t.Boolean()),
				pasFotoMerah: t.Optional(t.Boolean()),
				pasFotoPutih: t.Optional(t.Boolean()),
				pasFotoBadan: t.Optional(t.Boolean()),
				pasFotoSenyum: t.Optional(t.Boolean()),
				docKtp: t.Optional(t.Boolean()),
				docKk: t.Optional(t.Boolean()),
				docCv: t.Optional(t.Boolean()),
				docIjazah: t.Optional(t.Boolean()),
				docTranskrip: t.Optional(t.Boolean()),
				docPassportDepan: t.Optional(t.Boolean()),
				docPassportVisa: t.Optional(t.Boolean()),
				docSkbm: t.Optional(t.Boolean()),
				docPreMcu: t.Optional(t.Boolean()),
				docMcu: t.Optional(t.Boolean()),
				docBpjs: t.Optional(t.Boolean()),
				docSla: t.Optional(t.Boolean()),
				docSertifikasiBahasa: t.Optional(t.Boolean()),
				notes: t.Optional(t.String()),
				rekomendasi: t.Optional(t.String()),
				timVisit: t.Optional(t.String()),
				timSosialisasi: t.Optional(t.String()),
				roReferral: t.Optional(t.String()),
				mitraSponsor: t.Optional(t.String()),
				koordinator: t.Optional(t.String()),
				rumahJuang: t.Optional(t.Boolean()),
				isGapYear: t.Optional(t.Boolean()),
			}),
		},
	)
	// Ubah sebagian checklist: dua pengguna tidak saling menimpa centang lain
	.patch(
		"/:id/pmb/checklist",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			await applyPmbChecklist({
				studentId: id,
				changes: { ...body.changes, isGapYear: body.isGapYear },
				source: "manual",
				userId: await getValidUserId(user),
			});
			await invalidatePmbCache(id);
			return { success: true };
		},
		{
			body: t.Object({
				changes: t.Optional(t.Record(t.String(), t.Boolean())),
				isGapYear: t.Optional(t.Boolean()),
			}),
		},
	)
	.get("/:id/pmb/checklist-history", async (context) => {
		const id = Number(context.params.id);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const history = await db
			.select({
				id: pmbChecklistHistory.id,
				field: pmbChecklistHistory.field,
				value: pmbChecklistHistory.value,
				source: pmbChecklistHistory.source,
				changedAt: pmbChecklistHistory.changedAt,
				changedByName: users.fullName,
			})
			.from(pmbChecklistHistory)
			.leftJoin(users, eq(users.id, pmbChecklistHistory.changedBy))
			.where(eq(pmbChecklistHistory.studentId, id))
			.orderBy(desc(pmbChecklistHistory.changedAt))
			.limit(200);
		return { success: true, data: history };
	})
	.patch(
		"/:id/pmb/rumah-juang",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			// Fasilitas Rumah Juang dikelola CRM (bukan PMB/Finance/Akademik)
			if (!hasRole(user, "crm")) {
				set.status = 403;
				return {
					success: false,
					message: "Fasilitas Rumah Juang hanya dapat diubah oleh tim CRM.",
				};
			}
			const id = parseInt(params.id, 10);

			// Hanya untuk mahasiswa yang sudah aktif (DP diverifikasi lunas oleh Finance)
			const student = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { studentStatus: true },
			});
			if (!student) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}
			if (student.studentStatus === "menunggu_pembayaran") {
				set.status = 400;
				return {
					success: false,
					message:
						"Fasilitas Rumah Juang tersedia setelah pembayaran awal diverifikasi Finance.",
				};
			}

			const existingPmb = await db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
			});

			if (!existingPmb) {
				await db.insert(pmbData).values({
					studentId: id,
					rumahJuang: body.rumahJuang,
				});
			} else {
				await db
					.update(pmbData)
					.set({ rumahJuang: body.rumahJuang, updatedAt: new Date() })
					.where(eq(pmbData.studentId, id));
			}

			await recordPmbChange({
				user,
				request: context.request,
				studentId: id,
				panel: "crm",
				action: "RUMAH_JUANG_UPDATED",
				entity: "pmb_data",
				entityId: id,
				label: "Fasilitas Rumah Juang",
				before: { rumahJuang: existingPmb?.rumahJuang ?? null },
				after: { rumahJuang: body.rumahJuang },
				fields: ["rumahJuang"],
			});

			await invalidatePmbCache(id);

			return {
				success: true,
				message: "Status fasilitas Rumah Juang berhasil diperbarui",
			};
		},
		{
			body: t.Object({
				rumahJuang: t.Boolean(),
			}),
		},
	)
	// Syarat ACC PMB per tab (dipakai badge tab & ringkasan di Panel PMB)
	.get("/:id/pmb/acc-requirements", async (context) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		return { success: true, data: await getPmbAccRequirements(id) };
	})
	.post("/:id/pmb/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pmb", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);

		// Syarat ACC: semua tab Panel PMB lengkap (Dokumen, Skema Keuangan, Fee Sharing)
		const req = await getPmbAccRequirements(id);
		if (!req.ok) {
			set.status = 400;
			return {
				success: false,
				message: `ACC PMB belum bisa diberikan. Lengkapi: ${req.missing.join("; ")}.`,
				data: req,
			};
		}

		const prevPmb = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, id),
			columns: { isAcc: true, status: true },
		});

		await db
			.update(pmbData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
			})
			.where(eq(pmbData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "pmb",
			action: "PMB_ACC_GRANTED",
			entity: "pmb_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel PMB",
			beforeData: {
				isAcc: Boolean(prevPmb?.isAcc),
				status: prevPmb?.status ?? null,
			},
			afterData: { isAcc: true, status: "ACC" },
			summary: "Memberikan ACC kelayakan pada panel PMB",
			request: context.request,
		});

		await syncPmbIdentityToMagang(id);
		await invalidatePmbCache(id);

		return { success: true };
	})
	.post("/:id/pmb/cancel-acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pmb")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const revoked = await beforeAccRevoke({
			studentId: id,
			panel: "pmb",
			user,
			reason: ((context as any).query?.alasan ?? "") as string,
		});
		if (revoked) {
			set.status = revoked.status;
			return { success: false, message: revoked.message };
		}

		const currentPmb = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, id),
		});

		const checkedCount = PMB_REQUIRED_DOC_FIELDS.filter((k) =>
			Boolean((currentPmb as Record<string, unknown> | undefined)?.[k]),
		).length;
		const newStatus =
			checkedCount === PMB_REQUIRED_DOC_FIELDS.length
				? "AMAN"
				: checkedCount >= 4
					? "PROSES"
					: "BUTUH_PERHATIAN";

		await db
			.update(pmbData)
			.set({
				isAcc: false,
				accAt: null,
				accBy: null,
				status: newStatus,
			})
			.where(eq(pmbData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "pmb",
			action: "PMB_ACC_REVOKED",
			entity: "pmb_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel PMB",
			beforeData: {
				isAcc: Boolean(currentPmb?.isAcc),
				status: currentPmb?.status ?? null,
			},
			afterData: { isAcc: false, status: newStatus },
			summary: `Membatalkan ACC panel PMB (status kembali menjadi ${newStatus})`,
			request: context.request,
		});

		await invalidatePmbCache(id);

		return { success: true };
	})
	.get("/:id/pmb", async (context) => {
		const { params, set } = context;
		const id = Number(params.id);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const pmb = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, id),
			with: {
				accBy: { columns: { fullName: true } },
			},
		});

		const paymentPlan = await db.query.pmbPaymentPlan.findFirst({
			where: eq(pmbPaymentPlan.studentId, id),
		});

		const finance = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, id),
		});

		if (!pmb) {
			set.status = 404;
			return { success: false, message: "PMB data not found" };
		}

		const { accBy: accByUser, ...rest } = pmb as any;
		return {
			success: true,
			data: { ...rest, accByUser, paymentPlan, finance },
		};
	})
	.get("/:id/pmb/documents", async (context) => {
		const id = Number(context.params.id);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const docs = await db.query.pmbDocuments.findMany({
			where: eq(pmbDocuments.studentId, id),
			orderBy: [desc(pmbDocuments.uploadedAt)],
			with: {
				uploadedBy: { columns: { fullName: true } },
				verifiedBy: { columns: { fullName: true } },
			},
		});

		const grouped = docs.reduce(
			(acc, doc) => {
				if (!acc[doc.documentKey]) acc[doc.documentKey] = [];
				acc[doc.documentKey].push(doc);
				return acc;
			},
			{} as Record<string, typeof docs>,
		);

		return { success: true, data: grouped };
	})
	.post(
		"/:id/pmb/upload/:documentKey",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const documentKey = params.documentKey;

			const allowedKeys = [
				"form_received",
				"documents_complete",
				"data_inputted",
				"initial_follow_up",
				"ktp",
				"kk",
				"cv",
				"ijazah",
				"transkrip",
				"passport_depan",
				"passport_visa",
				"skbm",
				"mcu",
				"sertifikasi_bahasa",
			];
			if (!allowedKeys.includes(documentKey)) {
				set.status = 400;
				return { success: false, message: "Document key tidak valid" };
			}

			const file = body.file as File;
			if (!file) {
				set.status = 400;
				return { success: false, message: "File tidak ditemukan" };
			}

			const MAX_SIZE = 10 * 1024 * 1024; // 10MB
			const allowedTypes = [
				"application/pdf",
				"image/jpeg",
				"image/png",
				"application/zip",
				"application/x-zip-compressed",
			];
			if (file.size > MAX_SIZE) {
				set.status = 400;
				return {
					success: false,
					message: "File terlalu besar (maksimal 10MB)",
				};
			}
			if (!allowedTypes.includes(file.type)) {
				set.status = 400;
				return {
					success: false,
					message: "Tipe file tidak diizinkan (PDF, JPG, PNG, ZIP)",
				};
			}

			// Upload via FileService — tidak boleh akses filesystem langsung
			let uploadResult: { id: string } | null = null;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					studentId: id,
					category: "identity",
					panel: "pmb",
					documentKey,
					uploadedBy: user.id,
				});
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const fileUrl = `/files/${uploadResult.id}/download`;

			await db.insert(pmbDocuments).values({
				studentId: id,
				documentKey,
				fileName: file.name,
				fileUrl,
				fileSize: file.size,
				mimeType: file.type,
				uploadedBy: user.id,
			});

			await recordFileAudit({
				user,
				studentId: id,
				panel: "pmb",
				action: "DOCUMENT_UPLOADED",
				entity: "pmb_document",
				entityId: id,
				targetLabel: `${file.name} (pmb / ${documentKey})`,
				afterData: {
					documentKey,
					fileName: file.name,
					fileUrl,
					fileSize: file.size,
					mimeType: file.type,
				},
				summary: `Mengunggah berkas PMB "${file.name}" (${documentKey})`,
				request: context.request,
			});

			await invalidatePmbCache(id);

			return { success: true, message: "File berhasil diupload" };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.get("/:id/pmb/documents/:docId/download", async (context) => {
		const { params, set } = context;
		const denied = await denyStudentRead(context, Number(params.id));
		if (denied) return denied;
		const docId = Number(params.docId);
		const doc = await db.query.pmbDocuments.findFirst({
			where: eq(pmbDocuments.id, docId),
		});

		if (!doc || doc.studentId !== Number(params.id)) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		const file = Bun.file(doc.fileUrl);
		if (!(await file.exists())) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan di server" };
		}

		return new Response(file, {
			headers: {
				"Content-Type": doc.mimeType || "application/octet-stream",
				"Content-Disposition": `inline; filename="${doc.fileName}"`,
			},
		});
	})
	.post("/:id/pmb/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pmb")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const prevDoc = await db.query.pmbDocuments.findFirst({
			where: eq(pmbDocuments.id, docId),
		});
		if (!prevDoc || prevDoc.studentId !== Number(params.id)) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db
			.update(pmbDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(pmbDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "pmb",
			action: "DOCUMENT_VERIFIED",
			entity: "pmb_document",
			entityId: docId,
			targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (pmb${prevDoc?.documentKey ? ` / ${prevDoc.documentKey}` : ""})`,
			beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
			afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
			summary: `Memverifikasi berkas PMB "${prevDoc?.fileName || `#${docId}`}"`,
			request: context.request,
		});

		await invalidatePmbCache(Number(params.id));

		return { success: true };
	})
	.delete("/:id/pmb/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "pmb")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);

		const doc = await db.query.pmbDocuments.findFirst({
			where: eq(pmbDocuments.id, docId),
		});

		if (!doc || doc.studentId !== Number(params.id)) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(pmbDocuments).where(eq(pmbDocuments.id, docId));
		await uncheckPmbItemIfNoFile(
			doc.studentId,
			doc.documentKey,
			await getValidUserId(user),
		);
		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "pmb",
			action: "DOCUMENT_DELETED",
			entity: "pmb_document",
			entityId: docId,
			targetLabel: `${doc.fileName} (pmb / ${doc.documentKey})`,
			beforeData: {
				documentKey: doc.documentKey,
				fileName: doc.fileName,
				fileUrl: doc.fileUrl,
			},
			afterData: null,
			summary: `Menghapus berkas PMB "${doc.fileName}" (${doc.documentKey})`,
			request: context.request,
		});
		await invalidatePmbCache(Number(params.id));
		return { success: true };
	})
	.get("/:id/pmb/payment-plan", async (context) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const plan = await db.query.pmbPaymentPlan.findFirst({
			where: eq(pmbPaymentPlan.studentId, id),
		});
		if (!plan) return { success: false, message: "Not found" };
		const effectiveDp =
			plan.totalDp || plan.pendaftaranDp || plan.pembayaranAwalDp || 0;
		return {
			success: true,
			data: {
				...plan,
				totalDp: effectiveDp,
				pendaftaranDp: effectiveDp,
			},
		};
	})
	.put(
		"/:id/pmb/payment-plan",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pmb", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			// Verifikasi lunas DP hanya boleh dilakukan Finance (waiting list)
			let prevPaid = false;
			if (body.statusDp !== undefined) {
				const [prevPlan, prevFin] = await Promise.all([
					db.query.pmbPaymentPlan.findFirst({
						where: eq(pmbPaymentPlan.studentId, id),
						columns: { statusDp: true },
					}),
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, id),
						columns: { registrasiStatus: true },
					}),
				]);
				prevPaid = Boolean(prevPlan?.statusDp || prevFin?.registrasiStatus);
				if (body.statusDp !== prevPaid && !hasRole(user, "finance")) {
					set.status = 403;
					return {
						success: false,
						message:
							"Status lunas DP hanya dapat diverifikasi oleh tim Finance.",
					};
				}
			}

			// Validasi Total Biaya
			if (body.totalBiaya !== undefined && body.totalBiaya !== null) {
				if (
					!Number.isInteger(body.totalBiaya) ||
					body.totalBiaya < 0 ||
					body.totalBiaya > 999_999_999
				) {
					set.status = 400;
					return {
						success: false,
						message:
							"Total Biaya Pendidikan harus berupa bilangan bulat (integer) dan maksimal 9 digit (Rp 999.999.999)",
					};
				}
			}

			// Normalisasi & Validasi DP Pendaftaran / Total DP
			const rawDp =
				body.totalDp !== undefined && body.totalDp !== null
					? body.totalDp
					: body.pendaftaranDp !== undefined && body.pendaftaranDp !== null
						? body.pendaftaranDp
						: body.pembayaranAwalDp;

			if (rawDp !== undefined && rawDp !== null) {
				if (!Number.isInteger(rawDp) || rawDp < 0 || rawDp > 999_999_999) {
					set.status = 400;
					return {
						success: false,
						message:
							"Nominal DP Pendaftaran / Total DP harus berupa bilangan bulat (integer) dan maksimal 9 digit (Rp 999.999.999)",
					};
				}
			}

			const effectiveDp =
				rawDp !== undefined && rawDp !== null
					? Math.max(0, Math.floor(rawDp))
					: undefined;

			// Update / Insert pmbPaymentPlan
			const existingPlan = await db.query.pmbPaymentPlan.findFirst({
				where: eq(pmbPaymentPlan.studentId, id),
			});

			const effectiveTotalBiaya = Number(
				body.totalBiaya !== undefined
					? body.totalBiaya
					: (existingPlan?.totalBiaya ?? 0),
			);

			// Tolak bila data sudah diubah orang lain sejak form dibuka
			if (
				body.expectedUpdatedAt &&
				existingPlan &&
				existingPlan.updatedAt.toISOString() !== body.expectedUpdatedAt
			) {
				set.status = 409;
				return {
					success: false,
					code: "STALE_DATA",
					message:
						"Data biaya sudah diubah pengguna lain. Muat ulang data lalu ulangi perubahan.",
				};
			}

			const existingFin = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			});

			// DP yang sudah diverifikasi lunas hanya boleh diubah Finance
			const dpPaid = Boolean(
				existingPlan?.statusDp || existingFin?.registrasiStatus,
			);
			const currentDp =
				existingPlan?.totalDp ||
				existingPlan?.pendaftaranDp ||
				existingPlan?.pembayaranAwalDp ||
				0;
			if (
				dpPaid &&
				effectiveDp !== undefined &&
				effectiveDp !== currentDp &&
				effectiveDp !== (existingFin?.registrasiNominal ?? currentDp) &&
				!hasRole(user, "finance")
			) {
				set.status = 409;
				return {
					success: false,
					code: "DP_LOCKED",
					message:
						"DP sudah diverifikasi lunas. Perubahan nominal DP hanya dapat dilakukan tim Finance.",
				};
			}

			if (
				effectiveTotalBiaya > 0 &&
				effectiveDp !== undefined &&
				effectiveDp > effectiveTotalBiaya
			) {
				set.status = 400;
				return {
					success: false,
					message: `Nominal DP Pendaftaran (Rp ${effectiveDp.toLocaleString("id-ID")}) tidak boleh melebihi Total Biaya Pendidikan (Rp ${effectiveTotalBiaya.toLocaleString("id-ID")}).`,
				};
			}

			// Jangan sampai total / DP baru merusak pembagian termin yang sudah dibuat Finance
			if (existingFin) {
				const oldTotal = existingFin.totalBiayaPendidikan || 0;
				const totalLowered =
					body.totalBiaya !== undefined &&
					body.totalBiaya !== oldTotal &&
					(oldTotal === 0 || body.totalBiaya < oldTotal);
				const dpRaised =
					effectiveDp !== undefined &&
					effectiveDp > (existingFin.registrasiNominal || 0);
				if (totalLowered || dpRaised) {
					const limitError =
						partitionError({
							total: effectiveTotalBiaya,
							registrasi: effectiveDp ?? (existingFin.registrasiNominal || 0),
							semester: existingFin.mandiriSemesterNominal || 0,
							interview: existingFin.mandiriInterviewNominal || 0,
							keberangkatan: existingFin.mandiriKeberangkatanNominal || 0,
						}) ??
						(totalLowered
							? talanganError(
									effectiveTotalBiaya,
									existingFin.talanganTotalPengajuan || 0,
								)
							: null);
					if (limitError) {
						set.status = 400;
						return { success: false, message: limitError };
					}
				}
			}

			if (existingPlan) {
				await db
					.update(pmbPaymentPlan)
					.set({
						totalBiaya:
							body.totalBiaya !== undefined
								? body.totalBiaya
								: existingPlan.totalBiaya,
						pendaftaranDp:
							effectiveDp !== undefined
								? effectiveDp
								: existingPlan.pendaftaranDp,
						totalDp:
							effectiveDp !== undefined ? effectiveDp : existingPlan.totalDp,
						pembayaranAwalDp:
							effectiveDp !== undefined
								? effectiveDp
								: existingPlan.pembayaranAwalDp,
						statusDp:
							body.statusDp !== undefined
								? body.statusDp
								: existingPlan.statusDp,
						// tidak dikirim: tetap; dikirim kosong: dihapus
						janjiTahap2:
							body.janjiTahap2 === undefined
								? existingPlan.janjiTahap2
								: body.janjiTahap2
									? new Date(body.janjiTahap2)
									: null,
						janjiTahap2Nominal:
							body.janjiTahap2Nominal !== undefined
								? body.janjiTahap2Nominal
								: existingPlan.janjiTahap2Nominal,
						janjiTahap2Notes:
							body.janjiTahap2Notes !== undefined
								? body.janjiTahap2Notes
								: existingPlan.janjiTahap2Notes,
						// tidak dikirim: tetap; dikirim kosong: dihapus
						janjiTahap3:
							body.janjiTahap3 === undefined
								? existingPlan.janjiTahap3
								: body.janjiTahap3
									? new Date(body.janjiTahap3)
									: null,
						janjiTahap3Nominal:
							body.janjiTahap3Nominal !== undefined
								? body.janjiTahap3Nominal
								: existingPlan.janjiTahap3Nominal,
						janjiTahap3Notes:
							body.janjiTahap3Notes !== undefined
								? body.janjiTahap3Notes
								: existingPlan.janjiTahap3Notes,
						pengajuanDanaTalangan:
							body.pengajuanDanaTalangan !== undefined
								? body.pengajuanDanaTalangan
								: existingPlan.pengajuanDanaTalangan,
						updatedAt: new Date(),
					})
					.where(eq(pmbPaymentPlan.studentId, id));
			} else {
				await db.insert(pmbPaymentPlan).values({
					studentId: id,
					totalBiaya: body.totalBiaya || 0,
					pendaftaranDp: effectiveDp || 0,
					totalDp: effectiveDp || 0,
					pembayaranAwalDp: effectiveDp || 0,
					statusDp: body.statusDp || false,
					janjiTahap2: body.janjiTahap2 ? new Date(body.janjiTahap2) : null,
					janjiTahap2Nominal: body.janjiTahap2Nominal || 0,
					janjiTahap2Notes: body.janjiTahap2Notes || null,
					janjiTahap3: body.janjiTahap3 ? new Date(body.janjiTahap3) : null,
					janjiTahap3Nominal: body.janjiTahap3Nominal || 0,
					janjiTahap3Notes: body.janjiTahap3Notes || null,
					pengajuanDanaTalangan: body.pengajuanDanaTalangan || null,
				});
			}

			// Sinkronisasi Langsung ke financeData (Panel Finance Registrasi & Total Biaya)
			if (existingFin) {
				const finUpdates: Record<string, any> = {
					updatedAt: new Date(),
				};
				if (body.totalBiaya !== undefined && body.totalBiaya !== null) {
					finUpdates.totalBiayaPendidikan = body.totalBiaya;
				}
				if (effectiveDp !== undefined && effectiveDp !== null) {
					finUpdates.registrasiNominal = effectiveDp;
				}
				if (body.statusDp !== undefined && body.statusDp !== null) {
					finUpdates.registrasiStatus = body.statusDp;
					if (body.statusDp && !existingFin.registrasiPaidDate) {
						finUpdates.registrasiPaidDate = new Date();
					}
				}
				await db
					.update(financeData)
					.set(finUpdates)
					.where(eq(financeData.studentId, id));
			} else {
				await db.insert(financeData).values({
					studentId: id,
					totalBiayaPendidikan: body.totalBiaya || 0,
					registrasiNominal: effectiveDp || 0,
					registrasiStatus: Boolean(body.statusDp),
					registrasiPaidDate: body.statusDp ? new Date() : null,
				});
			}

			const planAfter = await db.query.pmbPaymentPlan.findFirst({
				where: eq(pmbPaymentPlan.studentId, id),
			});
			await recordPmbChange({
				user,
				request: context.request,
				studentId: id,
				action: "PMB_PAYMENT_PLAN_UPDATED",
				entity: "pmb_payment_plan",
				entityId: planAfter?.id ?? null,
				label: "Skema biaya PMB",
				before: existingPlan as Record<string, unknown> | undefined,
				after: planAfter as Record<string, unknown> | undefined,
				fields: PAYMENT_PLAN_FIELDS,
			});

			if (body.statusDp !== undefined && body.statusDp !== prevPaid) {
				await applyDpVerification({
					studentId: id,
					paid: body.statusDp,
					wasPaid: prevPaid,
					userId: (await getValidUserId(user)) ?? undefined,
				});
			}

			// Invalidate Cache PMB dan Finance secara bersamaan
			await invalidatePmbCache(id);
			await invalidateFinanceCaches(id);

			return { success: true };
		},
		{
			body: t.Object({
				totalBiaya: t.Optional(t.Number()),
				pendaftaranDp: t.Optional(t.Number()),
				totalDp: t.Optional(t.Number()),
				pembayaranAwalDp: t.Optional(t.Number()),
				statusDp: t.Optional(t.Boolean()),
				janjiTahap2: t.Optional(t.String()),
				janjiTahap2Nominal: t.Optional(t.Number()),
				janjiTahap2Notes: t.Optional(t.String()),
				janjiTahap3: t.Optional(t.String()),
				janjiTahap3Nominal: t.Optional(t.Number()),
				janjiTahap3Notes: t.Optional(t.String()),
				pengajuanDanaTalangan: t.Optional(t.String()),
				// updatedAt saat form dibuka (opsional) untuk mencegah saling timpa
				expectedUpdatedAt: t.Optional(t.String()),
			}),
		},
	)
	// Fee Share Recipients Routes (Table: feeShareRecipients)
	.get("/:id/pmb/fee-share-recipients", async (context) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const recipients = await db.query.feeShareRecipients.findMany({
			where: eq(feeShareRecipients.studentId, id),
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
		return { success: true, data: recipients };
	})
	.post(
		"/:id/pmb/fee-share-recipients",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pmb", "superadmin", "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			const [newRecipient] = await db
				.insert(feeShareRecipients)
				.values({
					studentId: id,
					kategori: body.kategori,
					namaReferral: body.namaReferral,
					namaInstitusi: body.namaInstitusi || null,
					noHp: body.noHp,
					noRekening: body.noRekening || null,
					namaBank: body.namaBank || null,
					nominalFee: body.nominalFee || 0,
					// Status awal selain "belum" hanya boleh ditetapkan Finance
					statusPencairan:
						(hasRole(user, "finance") && body.statusPencairan) ||
						"belum_dibayarkan",
					createdBy: user.id,
				})
				.returning();

			await recordPmbChange({
				user,
				request: context.request,
				studentId: id,
				action: "FEE_RECIPIENT_CREATED",
				entity: "fee_share_recipient",
				entityId: newRecipient.id,
				label: `Penerima fee ${newRecipient.namaReferral}`,
				before: null,
				after: newRecipient as Record<string, unknown>,
				fields: FEE_RECIPIENT_FIELDS,
			});

			await invalidatePmbCache(id);

			return { success: true, data: newRecipient };
		},
		{
			body: t.Object({
				kategori: t.String(),
				namaReferral: t.String(),
				namaInstitusi: t.Optional(t.String()),
				noHp: t.String(),
				noRekening: t.Optional(t.String()),
				namaBank: t.Optional(t.String()),
				nominalFee: t.Optional(t.Number()),
				statusPencairan: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id/pmb/fee-share-recipients/:recipientId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "pmb", "finance", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const result = await updateFeeRecipient({
				recipientId: parseInt(params.recipientId, 10),
				studentId: parseInt(params.id, 10),
				body,
				user,
				request: context.request,
			});
			if (!result.ok) {
				set.status = result.status;
				return { success: false, message: result.message };
			}

			await invalidatePmbCache(parseInt(params.id, 10));

			return { success: true };
		},
		{
			body: t.Object({
				kategori: t.Optional(t.String()),
				namaReferral: t.Optional(t.String()),
				namaInstitusi: t.Optional(t.String()),
				noHp: t.Optional(t.String()),
				noRekening: t.Optional(t.String()),
				namaBank: t.Optional(t.String()),
				nominalFee: t.Optional(t.Number()),
				statusPencairan: t.Optional(t.String()),
				tanggalCair: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.delete("/:id/pmb/fee-share-recipients/:recipientId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "pmb", "superadmin", "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const result = await deleteFeeRecipient({
			recipientId: parseInt(params.recipientId, 10),
			studentId: parseInt(params.id, 10),
			user,
			request: context.request,
		});
		if (!result.ok) {
			set.status = result.status;
			return { success: false, message: result.message };
		}
		await invalidatePmbCache(parseInt(params.id, 10));
		return { success: true };
	})
	.post(
		"/:id/pmb/fee-share-recipients/:recipientId/upload-invoice",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance", "superadmin")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya divisi Finance yang memiliki wewenang mengunggah bukti transfer fee sharing",
				};
			}

			const recipientId = parseInt(params.recipientId, 10);
			const studentId = parseInt(params.id, 10);
			const file = body.file as File;

			if (!file) {
				set.status = 400;
				return { success: false, message: "File tidak ditemukan" };
			}

			const owned = await db.query.feeShareRecipients.findFirst({
				where: and(
					eq(feeShareRecipients.id, recipientId),
					eq(feeShareRecipients.studentId, studentId),
				),
				columns: { id: true },
			});
			if (!owned) {
				set.status = 404;
				return { success: false, message: "Penerima fee tidak ditemukan" };
			}

			// Upload invoice via FileService
			let uploadResult: { id: string } | null = null;
			try {
				uploadResult = await fileService.uploadFile({
					file,
					studentId,
					category: "finance",
					panel: "pmb",
					documentKey: `fee_invoice_${recipientId}`,
					uploadedBy: user.id,
				});
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const filePath = `/files/${uploadResult.id}/download`;

			await db
				.update(feeShareRecipients)
				.set({
					invoiceFileUrl: filePath,
					updatedAt: new Date(),
				})
				.where(eq(feeShareRecipients.id, recipientId));

			await recordFileAudit({
				user,
				studentId,
				panel: "finance",
				action: "FEE_INVOICE_UPLOADED",
				entity: "fee_share_recipient",
				entityId: recipientId,
				targetLabel: `Invoice Fee Share #${recipientId} — ${file.name}`,
				afterData: {
					recipientId,
					fileName: file.name,
					invoiceFileUrl: filePath,
				},
				summary: `Mengunggah invoice fee sharing "${file.name}" (Penerima #${recipientId})`,
				request: context.request,
			});

			await invalidatePmbCache(studentId);

			return { success: true, message: "Invoice berhasil diupload" };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.get(
		"/:id/pmb/fee-share-recipients/:recipientId/invoice",
		async (context) => {
			const { params, set } = context;
			const studentId = parseInt(params.id, 10);
			const denied = await denyStudentRead(context, studentId);
			if (denied) return denied;
			const recipientId = parseInt(params.recipientId, 10);
			const recipient = await db.query.feeShareRecipients.findFirst({
				where: and(
					eq(feeShareRecipients.id, recipientId),
					eq(feeShareRecipients.studentId, studentId),
				),
			});

			if (!recipient?.invoiceFileUrl) {
				set.status = 404;
				return { success: false, message: "Invoice belum diunggah" };
			}

			let file: ReturnType<typeof Bun.file> | null = null;
			let originalName = `invoice-${recipient.id}.pdf`;

			// 1. Coba resolve via fileService jika tersimpan sebagai /files/{id}/download
			if (recipient.invoiceFileUrl.includes("/files/")) {
				const fileId = recipient.invoiceFileUrl
					.split("/files/")[1]
					?.split("/")[0];
				if (fileId) {
					const record = await fileService.getFileMetadata(fileId);
					if (record) {
						const absolutePath = fileService.getAbsolutePath(
							record.storagePath,
						);
						file = Bun.file(absolutePath);
						if (record.originalName) {
							originalName = record.originalName;
						}
					}
				}
			}

			// 2. Fallback jika tersimpan sebagai direct absolute path
			if (!file || !(await file.exists())) {
				const directFile = Bun.file(recipient.invoiceFileUrl);
				if (await directFile.exists()) {
					file = directFile;
				}
			}

			if (!file || !(await file.exists())) {
				set.status = 404;
				return {
					success: false,
					message: "File fisik invoice tidak ditemukan di server",
				};
			}

			return new Response(file, {
				headers: {
					"Content-Type": "application/pdf",
					"Content-Disposition": `inline; filename="${encodeURIComponent(originalName)}"`,
				},
			});
		},
	);
