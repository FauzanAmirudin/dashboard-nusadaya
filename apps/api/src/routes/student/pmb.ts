import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	feeDisbursementLogs,
	feeShareRecipients,
	financeData,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbPaymentPlan,
	students,
	users,
} from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { syncPmbIdentityToMagang } from "../../lib/magang-sync";
import { getValidUserId, hasRole } from "../../lib/permissions";
import {
	getPmbAccRequirements,
	PMB_REQUIRED_DOC_FIELDS,
} from "../../lib/pmb-acc-requirements";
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

			// Update pmbData
			await db
				.update(pmbData)
				.set({
					formReceived: body.formReceived,
					documentsComplete: body.documentsComplete,
					dataInputted: body.dataInputted,
					initialFollowUp: body.initialFollowUp,
					pasFoto: body.pasFoto ?? false,
					pasFotoMerah: body.pasFotoMerah,
					pasFotoPutih: body.pasFotoPutih,
					pasFotoBadan: body.pasFotoBadan,
					pasFotoSenyum: body.pasFotoSenyum,
					docKtp: body.docKtp ?? false,
					docKk: body.docKk ?? false,
					docCv: body.docCv ?? false,
					docIjazah: body.docIjazah ?? false,
					docTranskrip: body.docTranskrip ?? false,
					docPassportDepan: body.docPassportDepan ?? false,
					docPassportVisa: body.docPassportVisa ?? false,
					docSkbm: body.docSkbm ?? false,
					docPreMcu: body.docPreMcu ?? false,
					docMcu: body.docMcu ?? false,
					docBpjs: body.docBpjs ?? false,
					docSla: body.docSla ?? false,
					docSertifikasiBahasa: body.docSertifikasiBahasa ?? false,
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

			// Status otomatis dari 13 berkas wajib (berkas opsional tidak dihitung).
			// ACC hanya direset jika ada berkas WAJIB yang belum lengkap.
			const requiredCount = PMB_REQUIRED_DOC_FIELDS.length;
			const checkedCount = PMB_REQUIRED_DOC_FIELDS.filter((k) =>
				Boolean((body as Record<string, unknown>)[k]),
			).length;

			let newStatus: "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" =
				"BUTUH_PERHATIAN";
			if (checkedCount === requiredCount) newStatus = "AMAN";
			else if (checkedCount >= 4) newStatus = "PROSES";

			await db
				.update(pmbData)
				.set({
					status: newStatus,
					...(checkedCount < requiredCount
						? { isAcc: false, accAt: null, accBy: null }
						: {}),
				})
				.where(eq(pmbData.studentId, id));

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
			}),
		},
	)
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
	.get("/:id/pmb/acc-requirements", async ({ params }) => {
		const id = parseInt(params.id, 10);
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

		await db
			.update(pmbData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
			})
			.where(eq(pmbData.studentId, id));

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

		await invalidatePmbCache(id);

		return { success: true };
	})
	.get("/:id/pmb", async ({ params, set }) => {
		const id = Number(params.id);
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
	.get("/:id/pmb/documents", async ({ params }) => {
		const id = Number(params.id);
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

			await invalidatePmbCache(id);

			return { success: true, message: "File berhasil diupload" };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.get("/:id/pmb/documents/:docId/download", async ({ params, set }) => {
		const docId = Number(params.docId);
		const doc = await db.query.pmbDocuments.findFirst({
			where: eq(pmbDocuments.id, docId),
		});

		if (!doc) {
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

		await db
			.update(pmbDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(pmbDocuments.id, Number(params.docId)));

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

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(pmbDocuments).where(eq(pmbDocuments.id, docId));
		await invalidatePmbCache(Number(params.id));
		return { success: true };
	})
	.get("/:id/pmb/payment-plan", async ({ params }) => {
		const id = parseInt(params.id, 10);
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
						janjiTahap2: body.janjiTahap2
							? new Date(body.janjiTahap2)
							: existingPlan.janjiTahap2,
						janjiTahap2Nominal:
							body.janjiTahap2Nominal !== undefined
								? body.janjiTahap2Nominal
								: existingPlan.janjiTahap2Nominal,
						janjiTahap2Notes:
							body.janjiTahap2Notes !== undefined
								? body.janjiTahap2Notes
								: existingPlan.janjiTahap2Notes,
						janjiTahap3: body.janjiTahap3
							? new Date(body.janjiTahap3)
							: existingPlan.janjiTahap3,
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
			const existingFin = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			});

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
			}),
		},
	)
	// Fee Share Recipients Routes (Table: feeShareRecipients)
	.get("/:id/pmb/fee-share-recipients", async ({ params }) => {
		const id = parseInt(params.id, 10);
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
					statusPencairan: body.statusPencairan || "belum_dibayarkan",
					createdBy: user.id,
				})
				.returning();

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

			const recipientId = parseInt(params.recipientId, 10);
			const updatePayload: any = {
				updatedAt: new Date(),
			};
			if (body.kategori !== undefined) updatePayload.kategori = body.kategori;
			if (body.namaReferral !== undefined)
				updatePayload.namaReferral = body.namaReferral;
			if (body.namaInstitusi !== undefined)
				updatePayload.namaInstitusi = body.namaInstitusi;
			if (body.noHp !== undefined) updatePayload.noHp = body.noHp;
			if (body.noRekening !== undefined)
				updatePayload.noRekening = body.noRekening;
			if (body.namaBank !== undefined) updatePayload.namaBank = body.namaBank;
			if (body.nominalFee !== undefined)
				updatePayload.nominalFee = body.nominalFee;
			if (body.statusPencairan !== undefined) {
				updatePayload.statusPencairan = body.statusPencairan;
				if (body.statusPencairan === "sudah_dibayarkan") {
					updatePayload.tanggalCair = body.tanggalCair
						? new Date(body.tanggalCair)
						: new Date();
				} else {
					updatePayload.tanggalCair = null;
				}
			}

			await db
				.update(feeShareRecipients)
				.set(updatePayload)
				.where(eq(feeShareRecipients.id, recipientId));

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
		const recipientId = parseInt(params.recipientId, 10);

		const recipient = await db.query.feeShareRecipients.findFirst({
			where: eq(feeShareRecipients.id, recipientId),
		});

		if (recipient?.invoiceFileUrl) {
			try {
				const fileId = recipient.invoiceFileUrl
					.split("/files/")[1]
					?.split("/")[0];
				if (fileId) {
					await fileService.deleteFile(fileId);
				}
			} catch (_) {
				// Abaikan error jika file tidak ditemukan
			}
		}

		await db
			.delete(feeShareRecipients)
			.where(eq(feeShareRecipients.id, recipientId));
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
		async ({ params, set }) => {
			const recipientId = parseInt(params.recipientId, 10);
			const recipient = await db.query.feeShareRecipients.findFirst({
				where: eq(feeShareRecipients.id, recipientId),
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
