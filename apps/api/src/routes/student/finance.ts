import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicAttitudeLogs,
	academicData,
	academicDocuments,
	auditLogs,
	counselingLogs,
	courseGradeDocuments,
	courseGrades,
	crmData,
	crmDocuments,
	crmLogs,
	entrepreneurshipRecords,
	feeShareRecipients,
	finalDecision,
	financeData,
	financeDocuments,
	financeSemesterInstallments,
	financeSemesters,
	financeTalanganInstallments,
	internalNotes,
	internshipData,
	internshipDocuments,
	paData,
	paDocuments,
	paInterviewLogs,
	paTripartiteLogs,
	pmbData,
	pmbDocuments,
	pmbFeeDisbursements,
	pmbPaymentPlan,
	postInternshipDocs,
	students,
	users,
	vocabLogs,
	weeklyEvents,
} from "../../db/schema";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import {
	computeObjectDiff,
	recordAuditEvent,
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import {
	computeFinanceAccRequirements,
	parseTidakBerlaku,
} from "../../lib/finance-acc-requirements";
import { partitionError, talanganError } from "../../lib/finance-limits";
import { AGENCY_TERMS } from "../../lib/internship-rules";
import { type AuthUser, getValidUserId, hasRole } from "../../lib/permissions";
import { applyDpVerification } from "../../lib/student-activation";
import { requireRole } from "../../middleware/rbac";

export async function invalidateFinanceCaches(studentId: number) {
	await Promise.all([
		cacheDel(`cache:student:${studentId}`),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
	]);
}

export const financeRoutes = new Elysia()
	.get("/:id/finance", async ({ params }) => {
		const id = Number(params.id);
		const finance = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, id),
			with: {
				accBy: { columns: { fullName: true } },
			},
		});
		const paymentPlan = await db.query.pmbPaymentPlan.findFirst({
			where: eq(pmbPaymentPlan.studentId, id),
		});
		const pmbDp =
			paymentPlan?.totalDp ||
			paymentPlan?.pendaftaranDp ||
			paymentPlan?.pembayaranAwalDp ||
			0;

		if (finance) {
			if (
				(!finance.registrasiNominal || finance.registrasiNominal === 0) &&
				pmbDp > 0
			) {
				finance.registrasiNominal = pmbDp;
			}
			// Backward compatibility: fallback Termin 3 to legacy interview fields if null
			if (
				finance.kontrakMagangStatus === null ||
				finance.kontrakMagangStatus === undefined
			) {
				finance.kontrakMagangStatus = finance.mandiriInterviewStatus ?? false;
			}
			if (!finance.kontrakMagangBuktiBayarUrl) {
				finance.kontrakMagangBuktiBayarUrl =
					finance.mandiriInterviewBuktiBayarUrl;
			}
			if (!finance.kontrakMagangPaidDate) {
				finance.kontrakMagangPaidDate = finance.mandiriInterviewPaidDate;
			}
		}
		return {
			success: true,
			data: finance,
			paymentPlan: paymentPlan || null,
			pmbDp,
		};
	})
	.patch(
		"/:id/finance",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			// AUTH CHECK
			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const isFinance = hasRole(user, "finance");
			const isPmb = hasRole(user, "pmb");
			const isSuper = user.role === "superadmin";

			if (!isFinance && !isPmb && !isSuper) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const updates = body as Record<string, any>;

			// Total Biaya Pendidikan hanya bisa di-edit oleh PMB / Superadmin
			if (!hasRole(user, "pmb")) {
				delete updates.totalBiayaPendidikan;
			}

			// Only validate if they are actively trying to set Tahap 2 as disbursed / paid
			const isDisbursingTahap2 =
				updates.t2KeberangkatanStatus === true ||
				(updates.t2KeberangkatanPaidDate &&
					typeof updates.t2KeberangkatanPaidDate === "string" &&
					updates.t2KeberangkatanPaidDate.trim() !== "");

			if (isDisbursingTahap2) {
				const internship = await db.query.internshipData.findFirst({
					where: eq(internshipData.studentId, id),
				});
				if (!internship?.visaReady) {
					set.status = 400;
					return {
						success: false,
						message:
							"Pencairan Tahap 2 hanya dapat dilakukan setelah Visa dinyatakan 'Turun' di Panel Magang.",
					};
				}
			}

			const current = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			});

			const cleanUpdates: Record<string, any> = {
				...updates,
				updatedAt: new Date(),
			};

			const intFields = [
				"totalBiayaPendidikan",
				"registrasiNominal",
				"mandiriSemesterNominalPerSem",
				"mandiriSemesterNominalTotal",
				"mandiriInterviewNominal",
				"mandiriKeberangkatanNominal",
				"t1SemesterNominalTotal",
				"t1InterviewNominal",
				"t2KeberangkatanNominal",
				"adminTalaganNominal",
				"talanganTotalPengajuan",
				"toeicNominal",
				"pasporNominal",
				"rumahJuangNominal",
			];
			for (const field of intFields) {
				if (cleanUpdates[field] !== undefined && cleanUpdates[field] !== null) {
					cleanUpdates[field] = Math.min(
						999999999,
						Math.max(0, Number(cleanUpdates[field]) || 0),
					);
				}
			}

			// Validasi batas atas: Pembagian termin & pengajuan talangan tidak boleh melebihi Total Biaya Pendidikan
			const totalBiayaPendidikan =
				cleanUpdates.totalBiayaPendidikan !== undefined
					? Number(cleanUpdates.totalBiayaPendidikan)
					: (current?.totalBiayaPendidikan ?? 0);

			if (totalBiayaPendidikan > 0) {
				const isPartitionUpdate =
					cleanUpdates.registrasiNominal !== undefined ||
					cleanUpdates.mandiriSemesterNominal !== undefined ||
					cleanUpdates.mandiriSemesterNominalTotal !== undefined ||
					cleanUpdates.mandiriInterviewNominal !== undefined ||
					cleanUpdates.mandiriKeberangkatanNominal !== undefined;

				if (isPartitionUpdate) {
					const reg =
						cleanUpdates.registrasiNominal !== undefined
							? Number(cleanUpdates.registrasiNominal)
							: (current?.registrasiNominal ?? 0);
					const sem =
						cleanUpdates.mandiriSemesterNominal !== undefined
							? Number(cleanUpdates.mandiriSemesterNominal)
							: cleanUpdates.mandiriSemesterNominalTotal !== undefined
								? Number(cleanUpdates.mandiriSemesterNominalTotal)
								: (current?.mandiriSemesterNominal ?? 0);
					const intv =
						cleanUpdates.mandiriInterviewNominal !== undefined
							? Number(cleanUpdates.mandiriInterviewNominal)
							: (current?.mandiriInterviewNominal ?? 0);
					const keb =
						cleanUpdates.mandiriKeberangkatanNominal !== undefined
							? Number(cleanUpdates.mandiriKeberangkatanNominal)
							: (current?.mandiriKeberangkatanNominal ?? 0);

					const limitError = partitionError({
						total: totalBiayaPendidikan,
						registrasi: reg,
						semester: sem,
						interview: intv,
						keberangkatan: keb,
					});
					if (limitError) {
						set.status = 400;
						return { success: false, message: limitError };
					}
				}

				if (
					cleanUpdates.talanganTotalPengajuan !== undefined &&
					cleanUpdates.talanganTotalPengajuan !== null
				) {
					const limitError = talanganError(
						totalBiayaPendidikan,
						Number(cleanUpdates.talanganTotalPengajuan),
					);
					if (limitError) {
						set.status = 400;
						return { success: false, message: limitError };
					}
				}
			}

			if (cleanUpdates.registrasiPaidDate)
				cleanUpdates.registrasiPaidDate = new Date(
					cleanUpdates.registrasiPaidDate,
				);
			if (cleanUpdates.mandiriSemesterPaidDate)
				cleanUpdates.mandiriSemesterPaidDate = new Date(
					cleanUpdates.mandiriSemesterPaidDate,
				);
			if (cleanUpdates.mandiriInterviewPaidDate)
				cleanUpdates.mandiriInterviewPaidDate = new Date(
					cleanUpdates.mandiriInterviewPaidDate,
				);
			if (cleanUpdates.mandiriKeberangkatanPaidDate)
				cleanUpdates.mandiriKeberangkatanPaidDate = new Date(
					cleanUpdates.mandiriKeberangkatanPaidDate,
				);
			if (cleanUpdates.kontrakMagangPaidDate)
				cleanUpdates.kontrakMagangPaidDate = new Date(
					cleanUpdates.kontrakMagangPaidDate,
				);
			if (cleanUpdates.suhanPaidDate)
				cleanUpdates.suhanPaidDate = new Date(cleanUpdates.suhanPaidDate);
			if (cleanUpdates.toeicPaidDate)
				cleanUpdates.toeicPaidDate = new Date(cleanUpdates.toeicPaidDate);
			if (cleanUpdates.pasporPaidDate)
				cleanUpdates.pasporPaidDate = new Date(cleanUpdates.pasporPaidDate);
			if (cleanUpdates.t1SemesterPaidDate)
				cleanUpdates.t1SemesterPaidDate = new Date(
					cleanUpdates.t1SemesterPaidDate,
				);
			if (cleanUpdates.t1InterviewPaidDate)
				cleanUpdates.t1InterviewPaidDate = new Date(
					cleanUpdates.t1InterviewPaidDate,
				);
			if (cleanUpdates.t2KeberangkatanPaidDate)
				cleanUpdates.t2KeberangkatanPaidDate = new Date(
					cleanUpdates.t2KeberangkatanPaidDate,
				);

			// Backward compatibility sync for Termin 3
			if (
				cleanUpdates.kontrakMagangStatus !== undefined ||
				cleanUpdates.suhanStatus !== undefined
			) {
				if (cleanUpdates.mandiriInterviewStatus === undefined) {
					cleanUpdates.mandiriInterviewStatus = Boolean(
						cleanUpdates.kontrakMagangStatus ??
							current?.kontrakMagangStatus ??
							cleanUpdates.suhanStatus ??
							current?.suhanStatus,
					);
				}
			} else if (cleanUpdates.mandiriInterviewStatus !== undefined) {
				if (cleanUpdates.kontrakMagangStatus === undefined) {
					cleanUpdates.kontrakMagangStatus =
						cleanUpdates.mandiriInterviewStatus;
				}
			}
			if (
				cleanUpdates.kontrakMagangBuktiBayarUrl &&
				!cleanUpdates.mandiriInterviewBuktiBayarUrl
			) {
				cleanUpdates.mandiriInterviewBuktiBayarUrl =
					cleanUpdates.kontrakMagangBuktiBayarUrl;
			} else if (
				cleanUpdates.mandiriInterviewBuktiBayarUrl &&
				!cleanUpdates.kontrakMagangBuktiBayarUrl
			) {
				cleanUpdates.kontrakMagangBuktiBayarUrl =
					cleanUpdates.mandiriInterviewBuktiBayarUrl;
			}
			const merged = { ...(current || {}), ...cleanUpdates };

			// Hitung checklist keuangan dari 6 field aktual (mendukung kedua metode pembayaran)
			let checked = 0;
			const isTalangan = merged.metodePembayaran === "dana_talangan";

			if (merged.registrasiStatus) checked++;
			if (
				isTalangan
					? merged.t1SemesterStatus || merged.mandiriSemesterStatus
					: merged.mandiriSemesterStatus
			)
				checked++;
			const isT3Done = isTalangan
				? merged.t1InterviewStatus
				: Boolean(
						merged.kontrakMagangStatus ||
							merged.suhanStatus ||
							merged.mandiriInterviewStatus,
					);
			if (isT3Done) checked++;
			if (
				isTalangan
					? merged.t2KeberangkatanStatus
					: merged.mandiriKeberangkatanStatus
			)
				checked++;
			if (merged.toeicStatus) checked++;
			if (merged.pasporStatus) checked++;

			let status: "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" =
				"BUTUH_PERHATIAN";
			if (merged.isAcc) status = "ACC";
			else if (checked === 6) status = "AMAN";
			else if (checked > 0) status = "PROSES";

			cleanUpdates.status = status;

			if (merged.isAcc && checked < 6) {
				cleanUpdates.isAcc = false;
				cleanUpdates.accAt = null;
				cleanUpdates.accBy = null;
			}

			const prevPlanForDp = await db.query.pmbPaymentPlan.findFirst({
				where: eq(pmbPaymentPlan.studentId, id),
				columns: { statusDp: true },
			});
			const wasPaid = Boolean(
				current?.registrasiStatus || prevPlanForDp?.statusDp,
			);

			if (!current) {
				await db.insert(financeData).values({
					studentId: id,
					...cleanUpdates,
				});
			} else {
				await db
					.update(financeData)
					.set(cleanUpdates)
					.where(eq(financeData.studentId, id));
			}

			// Sinkronisasi balik ke pmbPaymentPlan jika nominal registrasi / DP diubah oleh Finance
			if (
				cleanUpdates.registrasiNominal !== undefined &&
				cleanUpdates.registrasiNominal !== null
			) {
				const plan = await db.query.pmbPaymentPlan.findFirst({
					where: eq(pmbPaymentPlan.studentId, id),
				});
				if (plan) {
					await db
						.update(pmbPaymentPlan)
						.set({
							totalDp: cleanUpdates.registrasiNominal,
							pendaftaranDp: cleanUpdates.registrasiNominal,
							statusDp:
								cleanUpdates.registrasiStatus !== undefined
									? cleanUpdates.registrasiStatus
									: plan.statusDp,
							updatedAt: new Date(),
						})
						.where(eq(pmbPaymentPlan.studentId, id));
				}
			}

			// Total biaya yang diubah lewat route ini juga harus tampil di Panel PMB
			if (
				cleanUpdates.totalBiayaPendidikan !== undefined &&
				cleanUpdates.totalBiayaPendidikan !== null
			) {
				await db
					.update(pmbPaymentPlan)
					.set({
						totalBiaya: cleanUpdates.totalBiayaPendidikan,
						updatedAt: new Date(),
					})
					.where(eq(pmbPaymentPlan.studentId, id));
			}

			// Aktivasi mahasiswa + penerbitan NIM saat DP diverifikasi lunas (Segmen 5 & 12)
			let nimIssued: string | undefined;
			let studentStatus: string | undefined;
			if (typeof cleanUpdates.registrasiStatus === "boolean") {
				const validUploaderId = await getValidUserId(user);
				const res = await applyDpVerification({
					studentId: id,
					paid: cleanUpdates.registrasiStatus,
					wasPaid,
					userId: validUploaderId ?? undefined,
				});
				nimIssued = res.nimIssued;
				studentStatus = res.statusChanged ?? undefined;
			}

			await invalidateFinanceCaches(id);

			return { success: true, nimIssued, studentStatus };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	// Tandai / batalkan pos tagihan yang tidak berlaku bagi mahasiswa ini.
	// Pos ini dilewati saat ACC Keuangan, jadi tidak perlu nominal dummy.
	.put(
		"/:id/finance/tidak-berlaku",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "finance", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const { key, notApplicable, note } = body;

			const current = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			});
			if (!current) {
				set.status = 404;
				return { success: false, message: "Data keuangan tidak ditemukan" };
			}

			const existing = parseTidakBerlaku(
				current as unknown as Record<string, unknown>,
			);
			if (notApplicable) {
				const trimmed = (note || "").trim();
				if (!trimmed) {
					set.status = 400;
					return {
						success: false,
						message: "Catatan alasan wajib diisi saat menandai tidak berlaku.",
					};
				}
				existing.set(key, trimmed);
			} else {
				existing.delete(key);
			}

			const items = Array.from(existing.entries()).map(([k, n]) => ({
				key: k,
				note: n ?? null,
			}));

			await db
				.update(financeData)
				.set({ tidakBerlakuItems: items, updatedAt: new Date() })
				.where(eq(financeData.studentId, id));
			await invalidateFinanceCaches(id);

			return { success: true, data: items };
		},
		{
			body: t.Object({
				// Literal ditulis eksplisit: t.Union atas hasil .map() tidak bisa
				// disimpulkan TypeScript sehingga tipe Eden jadi salah.
				key: t.Union([
					t.Literal("registrasi"),
					t.Literal("semester"),
					t.Literal("interview"),
					t.Literal("keberangkatan"),
					t.Literal("toeic"),
					t.Literal("paspor"),
				]),
				notApplicable: t.Boolean(),
				note: t.Optional(t.String({ maxLength: 300 })),
			}),
		},
	)
	.post("/:id/finance/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const currentFinance = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, id),
		});

		if (!currentFinance || (currentFinance.totalBiayaPendidikan || 0) <= 0) {
			set.status = 400;
			return {
				success: false,
				message:
					"Total Biaya Pendidikan belum ditentukan oleh PMB (Rp 0). ACC Keuangan tidak dapat diberikan.",
			};
		}

		// Pos yang ditandai "Tidak berlaku" dilewati (lihat lib/finance-acc-requirements)
		const req = computeFinanceAccRequirements(
			currentFinance as unknown as Record<string, unknown>,
		);
		if (!req.ok) {
			set.status = 400;
			return {
				success: false,
				code: "FINANCE_CHECKLIST",
				message: `Checklist keuangan belum lengkap (${req.done}/${req.required}). Belum lunas: ${req.missing.join(", ")}.`,
			};
		}

		await db
			.update(financeData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
			})
			.where(eq(financeData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "finance",
			action: "FINANCE_ACC_GRANTED",
			entity: "finance_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel Finance",
			beforeData: {
				isAcc: Boolean(currentFinance?.isAcc),
				status: currentFinance?.status ?? null,
			},
			afterData: { isAcc: true, status: "ACC" },
			summary: "Memberikan ACC kelayakan pada panel Keuangan",
			request: context.request,
		});

		await invalidateFinanceCaches(id);

		return { success: true };
	})
	.delete("/:id/finance/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const revoked = await beforeAccRevoke({
			studentId: id,
			panel: "finance",
			user,
			reason: ((context as any).query?.alasan ?? "") as string,
		});
		if (revoked) {
			set.status = revoked.status;
			return { success: false, message: revoked.message };
		}

		const currentFinance = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, id),
		});
		let checked = 0;
		if (currentFinance) {
			const isTalangan = currentFinance.metodePembayaran === "dana_talangan";
			const isTalanganSatuTahap =
				isTalangan && currentFinance.talanganTipe === "1_tahap";
			if (currentFinance.registrasiStatus) checked++;
			if (
				isTalangan
					? isTalanganSatuTahap ||
						currentFinance.t1SemesterStatus ||
						currentFinance.mandiriSemesterStatus
					: currentFinance.mandiriSemesterStatus
			)
				checked++;
			if (
				isTalangan
					? isTalanganSatuTahap || currentFinance.t1InterviewStatus
					: currentFinance.mandiriInterviewStatus
			)
				checked++;
			if (
				isTalangan
					? currentFinance.t2KeberangkatanStatus
					: currentFinance.mandiriKeberangkatanStatus
			)
				checked++;
			if (currentFinance.toeicStatus) checked++;
			if (currentFinance.pasporStatus) checked++;
		}
		const fallbackStatus =
			checked === 6 ? "AMAN" : checked > 0 ? "PROSES" : "BUTUH_PERHATIAN";

		await db
			.update(financeData)
			.set({
				isAcc: false,
				accAt: null,
				accBy: null,
				status: fallbackStatus,
			})
			.where(eq(financeData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "finance",
			action: "FINANCE_ACC_REVOKED",
			entity: "finance_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel Finance",
			beforeData: {
				isAcc: Boolean(currentFinance?.isAcc),
				status: currentFinance?.status ?? null,
			},
			afterData: { isAcc: false, status: fallbackStatus },
			summary: `Membatalkan ACC panel Keuangan (status kembali menjadi ${fallbackStatus})`,
			request: context.request,
		});

		await invalidateFinanceCaches(id);

		return { success: true };
	})
	.get("/:id/finance/documents", async ({ params }) => {
		const id = Number(params.id);

		const docs = await db.query.financeDocuments.findMany({
			where: eq(financeDocuments.studentId, id),
			orderBy: [desc(financeDocuments.uploadedAt)],
			with: {
				uploadedBy: { columns: { fullName: true } },
				verifiedBy: { columns: { fullName: true } },
			},
		});

		// Group by documentKey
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
	.get("/:id/finance/documents/:docId/download", async ({ params, set }) => {
		const docId = Number(params.docId);
		const doc = await db.query.financeDocuments.findFirst({
			where: eq(financeDocuments.id, docId),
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
	.patch("/:id/finance/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const prevDoc = await db.query.financeDocuments.findFirst({
			where: eq(financeDocuments.id, docId),
		});

		await db
			.update(financeDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(financeDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "finance",
			action: "DOCUMENT_VERIFIED",
			entity: "finance_document",
			entityId: docId,
			targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (finance${prevDoc?.documentKey ? ` / ${prevDoc.documentKey}` : ""})`,
			beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
			afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
			summary: `Memverifikasi berkas Keuangan "${prevDoc?.fileName || `#${docId}`}"`,
			request: context.request,
		});

		return { success: true };
	})
	.delete("/:id/finance/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const doc = await db.query.financeDocuments.findFirst({
			where: eq(financeDocuments.id, docId),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(financeDocuments).where(eq(financeDocuments.id, docId));
		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "finance",
			action: "DOCUMENT_DELETED",
			entity: "finance_document",
			entityId: docId,
			targetLabel: `${doc.fileName} (finance / ${doc.documentKey})`,
			beforeData: {
				documentKey: doc.documentKey,
				fileName: doc.fileName,
				fileUrl: doc.fileUrl,
			},
			afterData: null,
			summary: `Menghapus berkas Keuangan "${doc.fileName}" (${doc.documentKey})`,
			request: context.request,
		});
		return { success: true };
	})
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
	)
	.get("/:id/finance/talangan-installments", async ({ params }) => {
		const id = Number(params.id);
		const installments = await db.query.financeTalanganInstallments.findMany({
			where: eq(financeTalanganInstallments.studentId, id),
			orderBy: (financeTalanganInstallments, { asc }) => [
				asc(financeTalanganInstallments.stage),
				asc(financeTalanganInstallments.installmentNumber),
			],
		});
		return { success: true, data: installments };
	})
	.post(
		"/:id/finance/talangan-installments",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!user || (user.role !== "finance" && user.role !== "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const studentId = Number(params.id);
			const b = body as any;

			const existing = await db.query.financeTalanganInstallments.findMany({
				where: and(
					eq(financeTalanganInstallments.studentId, studentId),
					eq(financeTalanganInstallments.stage, b.stage),
				),
			});

			const installmentNumber = existing.length + 1;
			const safeTalanganNominal = Math.min(
				999999999,
				Math.max(0, Number(b.nominalPaid) || 0),
			);

			const [inserted] = await db
				.insert(financeTalanganInstallments)
				.values({
					studentId,
					stage: b.stage,
					installmentNumber,
					nominalPaid: safeTalanganNominal,
					paymentDate: b.paymentDate ? new Date(b.paymentDate) : new Date(),
					buktiBayarUrl: b.buktiBayarUrl,
					notes: b.notes,
				})
				.returning();

			await invalidateFinanceCaches(studentId);

			return { success: true, data: inserted };
		},
		{
			body: t.Object({
				stage: t.String(),
				nominalPaid: t.Number(),
				paymentDate: t.Optional(t.Nullable(t.String())),
				buktiBayarUrl: t.Optional(t.Nullable(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.patch(
		"/:id/finance/talangan-installments/:installmentId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!user || (user.role !== "finance" && user.role !== "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const installmentId = Number(params.installmentId);
			const b = body as any;

			const updateData: any = { updatedAt: new Date() };
			if (b.nominalPaid !== undefined)
				updateData.nominalPaid = Math.min(
					999999999,
					Math.max(0, Number(b.nominalPaid) || 0),
				);
			if (b.paymentDate !== undefined)
				updateData.paymentDate = b.paymentDate ? new Date(b.paymentDate) : null;
			if (b.buktiBayarUrl !== undefined)
				updateData.buktiBayarUrl = b.buktiBayarUrl;
			if (b.notes !== undefined) updateData.notes = b.notes;

			await db
				.update(financeTalanganInstallments)
				.set(updateData)
				.where(eq(financeTalanganInstallments.id, installmentId));

			const studentId = Number(params.id);
			await invalidateFinanceCaches(studentId);

			return { success: true };
		},
		{
			body: t.Object({
				nominalPaid: t.Optional(t.Number()),
				paymentDate: t.Optional(t.Nullable(t.String())),
				buktiBayarUrl: t.Optional(t.Nullable(t.String())),
				notes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.delete(
		"/:id/finance/talangan-installments/:installmentId",
		async (context) => {
			const { params, set } = context;
			const user = (context as any).user;
			if (!user || (user.role !== "finance" && user.role !== "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const installmentId = Number(params.installmentId);

			await db
				.delete(financeTalanganInstallments)
				.where(eq(financeTalanganInstallments.id, installmentId));

			const studentId = Number(params.id);
			await invalidateFinanceCaches(studentId);

			return { success: true };
		},
	)
	.patch(
		"/:id/finance/agency-payments",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as { user?: AuthUser }).user ?? null;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "finance", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const studentId = Number(params.id);
			if (!Number.isInteger(studentId) || studentId <= 0) {
				set.status = 400;
				return { success: false, message: "ID mahasiswa tidak valid" };
			}

			const updates: Partial<typeof internshipData.$inferInsert> = {
				updatedAt: new Date(),
			};

			if (body.agenDpPaid !== undefined) {
				updates.agenDpPaid = body.agenDpPaid;
			}
			if (body.agenDpDate !== undefined) {
				if (body.agenDpDate === null || body.agenDpDate === "") {
					updates.agenDpDate = null;
				} else {
					const parsed = new Date(body.agenDpDate);
					if (Number.isNaN(parsed.getTime())) {
						set.status = 400;
						return {
							success: false,
							message: "Tanggal DP agensi tidak valid",
						};
					}
					updates.agenDpDate = parsed;
				}
			}
			if (body.agenDpNominal !== undefined) {
				updates.agenDpNominal = body.agenDpNominal;
			}

			if (body.agenPelunasanPaid !== undefined) {
				updates.agenPelunasanPaid = body.agenPelunasanPaid;
			}
			if (body.agenPelunasanDate !== undefined) {
				if (body.agenPelunasanDate === null || body.agenPelunasanDate === "") {
					updates.agenPelunasanDate = null;
				} else {
					const parsed = new Date(body.agenPelunasanDate);
					if (Number.isNaN(parsed.getTime())) {
						set.status = 400;
						return {
							success: false,
							message: "Tanggal pelunasan agensi tidak valid",
						};
					}
					updates.agenPelunasanDate = parsed;
				}
			}
			if (body.agenPelunasanNominal !== undefined) {
				updates.agenPelunasanNominal = body.agenPelunasanNominal;
			}

			const existing = await db.query.internshipData.findFirst({
				where: eq(internshipData.studentId, studentId),
			});

			// Finance sendiri yang mencatat, jadi catatan itu sekaligus verifikasinya:
			// termin lunas bernominal ditandai terverifikasi oleh Finance yang menyimpan.
			// Termin yang isiannya tidak berubah mempertahankan verifikasi sebelumnya.
			const now = new Date();
			const before: Record<string, unknown> = existing ?? {};
			const merged: Record<string, unknown> = { ...before, ...updates };
			const sameValue = (a: unknown, b: unknown) =>
				(a instanceof Date ? a.getTime() : (a ?? null)) ===
				(b instanceof Date ? b.getTime() : (b ?? null));
			for (const term of Object.values(AGENCY_TERMS)) {
				const isSettled =
					Boolean(merged[term.paid]) && Number(merged[term.nominal]) > 0;
				const unchanged = [term.paid, term.date, term.nominal].every((key) =>
					sameValue(before[key], merged[key]),
				);
				if (isSettled && unchanged && before[term.verifiedAt]) continue;
				Object.assign(updates, {
					[term.verifiedAt]: isSettled ? now : null,
					[term.verifiedBy]: isSettled ? user.id : null,
				});
			}

			let saved: typeof internshipData.$inferSelect | undefined;
			if (!existing) {
				[saved] = await db
					.insert(internshipData)
					.values({
						studentId,
						...updates,
					})
					.returning();
			} else {
				[saved] = await db
					.update(internshipData)
					.set(updates)
					.where(eq(internshipData.studentId, studentId))
					.returning();
			}

			// Jejak audit pembayaran ke agensi (dulu tercatat saat tombol verifikasi K4)
			const watched = Object.values(AGENCY_TERMS).flatMap((term) => [
				term.paid,
				term.date,
				term.nominal,
				term.verifiedAt,
				term.verifiedBy,
			]);
			const diff = computeObjectDiff(
				(existing ?? {}) as Record<string, unknown>,
				(saved ?? {}) as Record<string, unknown>,
				watched,
			);
			if (diff.changed) {
				await recordAuditEvent({
					user,
					studentId,
					category: "student",
					panel: "finance",
					action: "AGENCY_PAYMENT_RECORDED",
					entity: "internship_data",
					entityId: studentId,
					targetLabel: "Pembayaran kampus ke agensi mitra",
					beforeData: diff.beforeData,
					afterData: diff.afterData,
					summary: `Finance mencatat pembayaran agensi (${diff.changedKeys.join(", ")})`,
					request: context.request,
				});
			}

			await invalidateFinanceCaches(studentId);

			return {
				success: true,
				data: {
					agenDpPaid: Boolean(saved?.agenDpPaid),
					agenDpDate: saved?.agenDpDate ?? null,
					agenDpNominal: saved?.agenDpNominal ?? null,
					agenPelunasanPaid: Boolean(saved?.agenPelunasanPaid),
					agenPelunasanDate: saved?.agenPelunasanDate ?? null,
					agenPelunasanNominal: saved?.agenPelunasanNominal ?? null,
				},
			};
		},
		{
			body: t.Object({
				agenDpPaid: t.Optional(t.Boolean()),
				agenDpDate: t.Optional(t.Union([t.String(), t.Null()])),
				agenDpNominal: t.Optional(
					t.Union([t.Integer({ minimum: 0 }), t.Null()]),
				),
				agenPelunasanPaid: t.Optional(t.Boolean()),
				agenPelunasanDate: t.Optional(t.Union([t.String(), t.Null()])),
				agenPelunasanNominal: t.Optional(
					t.Union([t.Integer({ minimum: 0 }), t.Null()]),
				),
			}),
		},
	);
