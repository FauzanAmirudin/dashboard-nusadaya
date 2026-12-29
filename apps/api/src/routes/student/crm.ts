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
	internalNotes,
	internshipData,
	internshipDocuments,
	paData,
	paDocuments,
	paHafalanSessions,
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
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import {
	canTakePraMagang,
	countOdsDone,
	ODS_MIN_PRAMAGANG,
	ODS_TOTAL,
	praMagangMaxEnd,
} from "../../lib/crm-checklist";
import { syncCrmStatus } from "../../lib/crm-sync";
import { hasRole } from "../../lib/permissions";
import { syncStudentDerived } from "../../lib/student-sync";
import { requireRole } from "../../middleware/rbac";
import { fileService } from "../../modules/file/service/file.service";
import { syncAttendanceAggregate } from "../attendance";

export async function invalidateCrmCaches(studentId: number) {
	await Promise.all([
		cacheDel(`cache:student:${studentId}`),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
		cacheInvalidatePattern("cache:dashboard:*"),
	]);
}

export async function crmWaitingPaymentGuard({ request, params, set }: any) {
	if (request.method === "GET") return;
	if (new URL(request.url).pathname.endsWith("/crm/kehadiran/sync")) return;
	const id = Number(params?.id);
	if (!id) return;
	const st = await db.query.students.findFirst({
		where: eq(students.id, id),
		columns: { studentStatus: true },
	});
	if (st?.studentStatus === "menunggu_pembayaran") {
		set.status = 400;
		// `as never`: respons penolakan tidak boleh mengubah tipe respons route CRM (Eden)
		return {
			success: false,
			message:
				"Data CRM baru bisa diubah setelah pembayaran awal (DP) diverifikasi Finance.",
		} as never;
	}
}

export const crmRoutes = new Elysia()
	// Mahasiswa waiting list (DP belum diverifikasi Finance): CRM boleh melihat, belum boleh mengubah data
	.onBeforeHandle(crmWaitingPaymentGuard)
	.get("/:id/crm", async ({ params, set }) => {
		set.headers["cache-control"] = "no-store, no-cache, must-revalidate";
		const id = Number(params.id);
		const crm = await db.query.crmData.findFirst({
			where: eq(crmData.studentId, id),
			with: {
				accBy: { columns: { fullName: true } },
			},
		});

		// Check real physical existence of uploaded documents
		const docs = await db.query.crmDocuments.findMany({
			where: eq(crmDocuments.studentId, id),
		});
		const logs = await db.query.crmLogs.findMany({
			where: eq(crmLogs.studentId, id),
			with: { author: { columns: { fullName: true } } },
			orderBy: (crmLogs, { desc }) => [desc(crmLogs.createdAt)],
			limit: 5,
		});

		const [finance, pmb, pa, hafalanSessions, vLogs] = await Promise.all([
			db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
			}),
			db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
				with: {
					accBy: { columns: { fullName: true } },
				},
			}),
			db.query.paData.findFirst({
				where: eq(paData.studentId, id),
				with: {
					accBy: { columns: { fullName: true } },
				},
			}),
			db.query.paHafalanSessions
				.findMany({
					where: eq(paHafalanSessions.studentId, id),
					with: {
						createdByUser: { columns: { fullName: true, username: true } },
					},
					orderBy: (sessions, { desc }) => [
						desc(sessions.date),
						desc(sessions.createdAt),
					],
				})
				.catch(() =>
					db
						.select()
						.from(paHafalanSessions)
						.where(eq(paHafalanSessions.studentId, id))
						.orderBy(
							desc(paHafalanSessions.date),
							desc(paHafalanSessions.createdAt),
						)
						.catch(() => [] as any[]),
				),
			db.query.vocabLogs
				.findMany({
					where: eq(vocabLogs.studentId, id),
					orderBy: (logs, { desc }) => [desc(logs.date)],
				})
				.catch(() => [] as any[]),
		]);

		return {
			success: true,
			data: {
				crm,
				logs,
				finance,
				pmb,
				pa,
				hafalanSessions,
				vocabLogs: vLogs,
			},
		};
	})
	.get("/:id/crm/logs", async ({ params, query }) => {
		const id = Number(params.id);
		const limit = Number(query?.limit) || 20;
		const page = Number(query?.page) || 1;

		const logs = await db.query.crmLogs.findMany({
			where: eq(crmLogs.studentId, id),
			with: { author: { columns: { fullName: true } } },
			orderBy: (crmLogs, { desc }) => [desc(crmLogs.createdAt)],
			limit: limit,
			offset: (page - 1) * limit,
		});

		return { success: true, data: logs };
	})
	.patch(
		"/:id/crm",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const updates = { ...(body as Record<string, any>) };
			// Monitoring Ortu/Industri otomatis dari catatan komunikasi (crm_logs)
			delete updates.isMonitoringParent;
			delete updates.isMonitoringIndustry;

			if ("pramagangStartDate" in updates) {
				if (!updates.pramagangStartDate || updates.pramagangStartDate === "") {
					updates.pramagangStartDate = null;
				}
			}

			if ("pramagangEndDate" in updates) {
				if (!updates.pramagangEndDate || updates.pramagangEndDate === "") {
					updates.pramagangEndDate = null;
				}
			}

			// Sesi ODS dianggap selesai hanya bila laporan, tanggal, dan nama
			// industri lengkap. Dulu cukup unggah laporan tanpa tanggal/industri.
			if ("odsDetails" in updates && Array.isArray(updates.odsDetails)) {
				for (let i = 0; i < ODS_TOTAL; i++) {
					const num = i + 1;
					const item = updates.odsDetails[i];
					const isDone =
						Boolean(item?.isDone) &&
						Boolean(item?.date) &&
						String(item?.industry ?? "").trim() !== "";
					// Kolom flag hanya ada untuk ODS 1–5
					if (num <= 5) (updates as any)[`isOds${num}Report`] = isDone;
					if (item && typeof item === "object") {
						(updates.odsDetails as any[])[i] = { ...item, isDone };
					}
				}
			}

			const current = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});

			// Pra magang: syarat ODS >= 5 dan durasi maksimal 1 bulan. Hanya berlaku
			// bila tanggal berubah, agar data lama tetap bisa diedit (industri, video).
			const day = (v?: string | null) => (v ?? "").split(/[T ]/)[0];
			const startDate = updates.pramagangStartDate;
			const startChanged =
				Boolean(startDate) &&
				day(startDate) !== day(current?.pramagangStartDate);
			const endChanged =
				Boolean(updates.pramagangEndDate) &&
				day(updates.pramagangEndDate) !== day(current?.pramagangEndDate);
			if (startChanged) {
				const odsDone = countOdsDone({ ...current, ...updates });
				if (!canTakePraMagang(odsDone)) {
					set.status = 400;
					return {
						success: false,
						code: "PRAMAGANG_ODS_BELUM_CUKUP",
						message: `Pra magang baru bisa diambil setelah ODS selesai minimal ${ODS_MIN_PRAMAGANG} sesi (saat ini ${odsDone}).`,
					};
				}
			}
			const endDate = updates.pramagangEndDate;
			if (startDate && endDate && (startChanged || endChanged)) {
				if (
					day(endDate) < day(startDate) ||
					(praMagangMaxEnd(startDate) !== "" &&
						day(endDate) > praMagangMaxEnd(startDate))
				) {
					set.status = 400;
					return {
						success: false,
						code: "PRAMAGANG_DURASI",
						message: "Masa pra magang maksimal 1 bulan sejak tanggal mulai.",
					};
				}
			}

			if (!current) {
				await db.insert(crmData).values({ studentId: id, ...updates });
			} else {
				await db
					.update(crmData)
					.set({ ...updates, updatedAt: new Date() })
					.where(eq(crmData.studentId, id));
			}

			// Hitung ulang status dari 12 indikator (ACC dicabut bila ada yang turun)
			await syncCrmStatus(id);

			await invalidateCrmCaches(id);

			return { success: true };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	.post(
		"/:id/crm/review-pramagang-video",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const payload = body as {
				status: "DISETUJUI" | "PERLU_REVISI";
				notes?: string;
			};
			const isApproved = payload.status === "DISETUJUI";

			const updatePayload: any = {
				pramagangVideoStatus: payload.status,
				pramagangVideoNotes:
					payload.notes ||
					(isApproved
						? "Disetujui oleh admin CRM"
						: "Perlu perbaikan tautan video"),
				pramagangVideoReviewedAt: new Date(),
				pramagangVideoReviewedBy: user.id,
				isPrammagangReport: isApproved,
				updatedAt: new Date(),
			};

			const current = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});

			if (!current) {
				await db.insert(crmData).values({ studentId: id, ...updatePayload });
			} else {
				await db
					.update(crmData)
					.set(updatePayload)
					.where(eq(crmData.studentId, id));
			}

			await await syncStudentDerived(id, ["crm"]);
			await invalidateCrmCaches(id);

			return {
				success: true,
				message: isApproved
					? "Video Pra-Magang berhasil disetujui (ACC Laporan Pra-Magang)"
					: "Status video pra-magang diubah menjadi Perlu Revisi",
				data: updatePayload,
			};
		},
		{
			body: t.Object({
				status: t.Union([t.Literal("DISETUJUI"), t.Literal("PERLU_REVISI")]),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/:id/crm/review-monthly-video",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const payload = body as {
				status: "DISETUJUI" | "PERLU_REVISI";
				notes?: string;
				videoId?: string;
			};
			const isApproved = payload.status === "DISETUJUI";

			const current = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});

			let existingVideos: any[] = [];
			if (current?.monthlyVideos) {
				try {
					existingVideos =
						typeof current.monthlyVideos === "string"
							? JSON.parse(current.monthlyVideos)
							: (current.monthlyVideos as any[]);
					if (!Array.isArray(existingVideos)) existingVideos = [];
				} catch {
					existingVideos = [];
				}
			}

			if (payload.videoId) {
				existingVideos = existingVideos.map((v: any) =>
					v.id === payload.videoId
						? {
								...v,
								status: payload.status,
								notes:
									payload.notes ||
									(isApproved
										? "Disetujui oleh admin CRM"
										: "Perlu perbaikan video konten"),
								reviewedAt: new Date().toISOString(),
								reviewedBy: user.id,
							}
						: v,
				);
			}

			const hasAnyApproved = existingVideos.some(
				(v: any) => v.status === "DISETUJUI",
			);

			const updatePayload: any = {
				monthlyVideoStatus: payload.videoId
					? hasAnyApproved
						? "DISETUJUI"
						: payload.status
					: payload.status,
				monthlyVideoNotes:
					payload.notes ||
					(isApproved
						? "Disetujui oleh admin CRM"
						: "Perlu perbaikan video konten"),
				monthlyVideoReviewedAt: new Date(),
				monthlyVideoReviewedBy: user.id,
				isMonthlyVideo: payload.videoId ? hasAnyApproved : isApproved,
				monthlyVideos: existingVideos,
				updatedAt: new Date(),
			};

			if (!current) {
				await db.insert(crmData).values({ studentId: id, ...updatePayload });
			} else {
				await db
					.update(crmData)
					.set(updatePayload)
					.where(eq(crmData.studentId, id));
			}

			await await syncStudentDerived(id, ["crm"]);
			await invalidateCrmCaches(id);

			return {
				success: true,
				message: isApproved
					? "Video Konten Bulanan berhasil disetujui (ACC Segmen 10)"
					: "Status video konten bulanan diubah menjadi Perlu Revisi",
				data: updatePayload,
			};
		},
		{
			body: t.Object({
				status: t.Union([t.Literal("DISETUJUI"), t.Literal("PERLU_REVISI")]),
				notes: t.Optional(t.String()),
				videoId: t.Optional(t.String()),
			}),
		},
	)
	// --- SEGMEN 9: INTEGRASI TRI DHARMA PERGURUAN TINGGI (PKM & PENELITIAN) ---
	.post(
		"/:id/crm/tri-dharma",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const current = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});

			const existingList: any[] = Array.isArray(current?.triDharmaDetails)
				? (current.triDharmaDetails as any[])
				: [];

			const payload = body as any;
			const activityId =
				payload.id ||
				`td_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

			const updatedEntry = {
				id: activityId,
				category: payload.category || "pkm", // "pkm" | "penelitian"
				locationType: payload.locationType || "sekolah_mitra", // "sekolah_mitra" | "desa_binaan"
				locationName: payload.locationName?.trim() || "",
				title: payload.title?.trim() || "",
				date: payload.date || "",
				lecturerName: payload.lecturerName?.trim() || "",
				description: payload.description?.trim() || "",
				reportUrl: payload.reportUrl || null,
				reportName: payload.reportName || null,
				documentationUrl: payload.documentationUrl || null,
				status:
					payload.status || (payload.isDone ? "DISETUJUI" : "MENUNGGU_REVIEW"),
				isDone: Boolean(payload.isDone),
				reviewNotes: payload.reviewNotes || null,
				updatedAt: new Date().toISOString(),
			};

			const targetIndex = existingList.findIndex(
				(item) => item.id === activityId,
			);
			if (targetIndex >= 0) {
				existingList[targetIndex] = {
					...existingList[targetIndex],
					...updatedEntry,
				};
			} else {
				existingList.push({
					...updatedEntry,
					submittedAt: new Date().toISOString(),
				});
			}

			const hasAnyDone = existingList.some(
				(item) => Boolean(item.isDone) || item.status === "DISETUJUI",
			);

			if (current) {
				await db
					.update(crmData)
					.set({
						triDharmaDetails: existingList,
						isTriDharma: hasAnyDone,
						updatedAt: new Date(),
					})
					.where(eq(crmData.studentId, id));
			} else {
				await db.insert(crmData).values({
					studentId: id,
					triDharmaDetails: existingList,
					isTriDharma: hasAnyDone,
				});
			}

			await await syncStudentDerived(id, ["crm"]);
			await invalidateCrmCaches(id);

			return {
				success: true,
				message: "Data kegiatan Tri Dharma berhasil disimpan",
				data: existingList,
			};
		},
		{
			body: t.Object({
				id: t.Optional(t.String()),
				category: t.Optional(
					t.Union([t.Literal("pkm"), t.Literal("penelitian")]),
				),
				locationType: t.Optional(
					t.Union([t.Literal("sekolah_mitra"), t.Literal("desa_binaan")]),
				),
				locationName: t.Optional(t.String()),
				title: t.Optional(t.String()),
				date: t.Optional(t.String()),
				lecturerName: t.Optional(t.String()),
				description: t.Optional(t.String()),
				reportUrl: t.Optional(t.Nullable(t.String())),
				reportName: t.Optional(t.Nullable(t.String())),
				documentationUrl: t.Optional(t.Nullable(t.String())),
				status: t.Optional(t.String()),
				isDone: t.Optional(t.Boolean()),
				reviewNotes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)
	.post(
		"/:id/crm/review-tri-dharma",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const current = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});

			const existingList: any[] = Array.isArray(current?.triDharmaDetails)
				? (current.triDharmaDetails as any[])
				: [];

			const targetIndex = existingList.findIndex(
				(item) => item.id === body.activityId,
			);
			if (targetIndex < 0) {
				set.status = 404;
				return {
					success: false,
					message: "Data kegiatan Tri Dharma tidak ditemukan",
				};
			}

			const isApproved = body.action === "APPROVE";
			existingList[targetIndex] = {
				...existingList[targetIndex],
				status: isApproved ? "DISETUJUI" : "PERLU_REVISI",
				isDone: isApproved,
				reviewNotes:
					body.notes?.trim() ||
					(isApproved ? "Disetujui oleh tim CRM" : "Perlu perbaikan"),
				reviewedAt: new Date().toISOString(),
				reviewedBy: user.id,
			};

			const hasAnyDone = existingList.some(
				(item) => Boolean(item.isDone) || item.status === "DISETUJUI",
			);

			await db
				.update(crmData)
				.set({
					triDharmaDetails: existingList,
					isTriDharma: hasAnyDone,
					updatedAt: new Date(),
				})
				.where(eq(crmData.studentId, id));

			await await syncStudentDerived(id, ["crm"]);
			await invalidateCrmCaches(id);

			return {
				success: true,
				message: isApproved
					? "Kegiatan Tri Dharma berhasil disetujui"
					: "Status kegiatan Tri Dharma diubah menjadi Perlu Revisi",
				data: existingList,
			};
		},
		{
			body: t.Object({
				activityId: t.String(),
				action: t.Union([t.Literal("APPROVE"), t.Literal("REVISE")]),
				notes: t.Optional(t.String()),
			}),
		},
	)
	.delete("/:id/crm/tri-dharma/:activityId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		const activityId = params.activityId;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const current = await db.query.crmData.findFirst({
			where: eq(crmData.studentId, id),
		});

		const existingList: any[] = Array.isArray(current?.triDharmaDetails)
			? (current.triDharmaDetails as any[])
			: [];

		const updatedList = existingList.filter((item) => item.id !== activityId);
		const hasAnyDone = updatedList.some(
			(item) => Boolean(item.isDone) || item.status === "DISETUJUI",
		);

		await db
			.update(crmData)
			.set({
				triDharmaDetails: updatedList,
				isTriDharma: hasAnyDone,
				updatedAt: new Date(),
			})
			.where(eq(crmData.studentId, id));

		await await syncStudentDerived(id, ["crm"]);
		await invalidateCrmCaches(id);

		return {
			success: true,
			message: "Kegiatan Tri Dharma berhasil dihapus",
		};
	})
	.post(
		"/:id/crm/log",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);
			const payload = body as any;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			await db.insert(crmLogs).values({
				studentId: id,
				authorId: user.id,
				startTime: payload.startTime,
				endTime: payload.endTime,
				media: payload.media,
				location: payload.location,
				topic: payload.topic,
				logText: payload.logText,
				logType: payload.logType || "modul_crm",
				attachments: payload.attachments || [],
				agreements: payload.agreements || [],
				followUps: payload.followUps || [],
			});

			// Auto update parent/industry monitoring flag if appropriate
			if (
				payload.logType === "orang_tua_masalah" ||
				payload.logType === "orang_tua_komunikasi"
			) {
				await db
					.update(crmData)
					.set({ isMonitoringParent: true, updatedAt: new Date() })
					.where(eq(crmData.studentId, id));
			} else if (String(payload.logType).startsWith("industri_")) {
				await db
					.update(crmData)
					.set({ isMonitoringIndustry: true, updatedAt: new Date() })
					.where(eq(crmData.studentId, id));
			}

			await syncCrmStatus(id);
			await invalidateCrmCaches(id);

			return { success: true };
		},
		{
			body: t.Object({
				startTime: t.Optional(t.String()),
				endTime: t.Optional(t.String()),
				media: t.Optional(t.String()),
				location: t.Optional(t.String()),
				topic: t.Optional(t.String()),
				logText: t.String(),
				logType: t.Optional(t.String()),
				attachments: t.Optional(
					t.Array(
						t.Object({
							id: t.String(),
							url: t.String(),
							name: t.String(),
						}),
					),
				),
				agreements: t.Optional(t.Array(t.String())),
				followUps: t.Optional(t.Array(t.Any())),
			}),
		},
	)
	.delete("/:id/crm/log/:logId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const id = Number(params.id);
		const logId = Number(params.logId);

		const log = await db.query.crmLogs.findFirst({
			where: and(eq(crmLogs.id, logId), eq(crmLogs.studentId, id)),
		});

		if (!log) {
			set.status = 404;
			return { success: false, message: "Log tidak ditemukan" };
		}

		// Hapus file fisik & metadata gambar yang terlampir
		if (log.attachments && Array.isArray(log.attachments)) {
			for (const attachment of log.attachments as any[]) {
				if (attachment.id) {
					try {
						await fileService.deleteFile(attachment.id);
					} catch (e) {
						console.error(`Gagal menghapus lampiran ${attachment.id}:`, e);
					}
				}
			}
		}

		await db
			.delete(crmLogs)
			.where(and(eq(crmLogs.id, logId), eq(crmLogs.studentId, id)));

		// Monitoring otomatis: flag dicabut bila tidak ada lagi catatan di grupnya
		const group = log.logType?.startsWith("orang_tua_")
			? "orang_tua_"
			: log.logType?.startsWith("industri_")
				? "industri_"
				: null;
		if (group) {
			const sisa = await db.query.crmLogs.findMany({
				where: eq(crmLogs.studentId, id),
				columns: { logType: true },
			});
			if (!sisa.some((l) => l.logType?.startsWith(group))) {
				await db
					.update(crmData)
					.set(
						group === "orang_tua_"
							? { isMonitoringParent: false, updatedAt: new Date() }
							: { isMonitoringIndustry: false, updatedAt: new Date() },
					)
					.where(eq(crmData.studentId, id));
				await syncCrmStatus(id);
			}
		}

		await invalidateCrmCaches(id);

		return { success: true };
	});
