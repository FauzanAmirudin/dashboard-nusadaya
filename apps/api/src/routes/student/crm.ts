import { and, desc, eq, isNull } from "drizzle-orm";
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
import {
	recordAuditEvent,
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { computeCrmChecklist, crmStatusFor } from "../../lib/crm-checklist";
import {
	buildMonthlyRecap,
	isHttpUrl,
	isSafeAttachmentLink,
} from "../../lib/crm-content";
import { checkPembiasaanEligible } from "../../lib/crm-pembiasaan";
import {
	computePaVocabComplete,
	refreshCrmStatus,
	withCrmRow,
} from "../../lib/crm-store";
import { hasRole } from "../../lib/permissions";
import { notifyChange } from "../../lib/realtime";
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

async function cancelCrmAcc(context: any) {
	const { params, set } = context;
	const user = context.user;
	if (!user) {
		set.status = 401;
		return {
			success: false,
			message: "Sesi login berakhir. Silakan login kembali.",
		};
	}
	if (!hasRole(user, "crm", "superadmin")) {
		set.status = 403;
		return {
			success: false,
			message:
				"Akses ditolak: Hanya role CRM dan Superadmin yang diizinkan membatalkan ACC CRM.",
		};
	}
	const id = Number(params.id);
	const currentCrm = await db.query.crmData.findFirst({
		where: eq(crmData.studentId, id),
	});
	const checklist = computeCrmChecklist(currentCrm);
	const fallbackStatus = crmStatusFor(
		false,
		checklist.completed,
		checklist.total,
	);

	await db
		.update(crmData)
		.set({ isAcc: false, accAt: null, accBy: null, status: fallbackStatus })
		.where(eq(crmData.studentId, id));

	await recordGraduationStatusAudit({
		user,
		studentId: id,
		panel: "crm",
		action: "CRM_ACC_REVOKED",
		entity: "crm_data",
		entityId: id,
		targetLabel: "Persetujuan (ACC) Panel CRM",
		beforeData: {
			isAcc: Boolean(currentCrm?.isAcc),
			status: currentCrm?.status ?? null,
		},
		afterData: { isAcc: false, status: fallbackStatus },
		summary: `Membatalkan ACC panel CRM (status kembali menjadi ${fallbackStatus})`,
		request: context.request,
	});

	await invalidateCrmCaches(id);
	return { success: true };
}

/**
 * Gabungkan ODS dari layar CRM dengan data tersimpan per sesi. Sesi yang tidak
 * dikirim tetap seperti semula, dan tanda `hasReport` (milik unggahan berkas)
 * tidak tertimpa oleh layar yang dibuka sebelum mahasiswa mengunggah.
 * Sesi dianggap selesai hanya bila dicentang, bertanggal, dan ada nama industri.
 * Kolom review (status, catatan, peninjau) hanya diatur server: centang selesai
 * berarti DISETUJUI; batal centang kembali MENUNGGU_REVIEW bila ada laporan.
 */
const ODS_SERVER_FIELDS = [
	"hasReport",
	"reviewStatus",
	"reviewNotes",
	"reviewedAt",
	"reviewedBy",
];

function mergeOdsDetails(
	stored: unknown,
	incoming: unknown[],
	reviewerId?: number,
) {
	const saved = Array.isArray(stored) ? (stored as any[]) : [];
	const list: any[] = [];
	const flags: Record<string, boolean> = {};
	const length = Math.min(5, Math.max(saved.length, incoming.length));
	for (let i = 0; i < length; i++) {
		const prev = saved[i] && typeof saved[i] === "object" ? saved[i] : {};
		const next = incoming[i];
		if (!next || typeof next !== "object") {
			list.push(saved[i] ?? { date: "", industry: "", isDone: false });
			continue;
		}
		const clientFields = { ...(next as any) };
		for (const key of ODS_SERVER_FIELDS) delete clientFields[key];
		const item: any = { ...prev, ...clientFields };
		if (prev.hasReport === undefined && (next as any).hasReport !== undefined) {
			item.hasReport = (next as any).hasReport;
		}
		item.isDone =
			Boolean(item.isDone) &&
			Boolean(item.date) &&
			String(item.industry ?? "").trim() !== "";
		if (item.isDone && !prev.isDone) {
			item.reviewStatus = "DISETUJUI";
			item.reviewNotes = null;
			item.reviewedAt = new Date().toISOString();
			item.reviewedBy = reviewerId ?? null;
		} else if (!item.isDone && prev.isDone) {
			item.reviewStatus = item.hasReport ? "MENUNGGU_REVIEW" : null;
		}
		flags[`isOds${i + 1}Report`] = item.isDone;
		list.push(item);
	}
	return { list, flags };
}

const CRM_LOG_WRITERS = ["crm", "superadmin", "pa", "magang"];
const CRM_LOG_TYPES = [
	"modul_crm",
	"orang_tua_masalah",
	"orang_tua_komunikasi",
	"industri_masalah",
	// Sudah ditawarkan layar CRM sejak awal, tetapi sempat ditolak validasi Tahap 1
	"industri_komunikasi",
];

/** Kolom yang boleh diubah lewat PATCH /students/:id/crm, beserta tipenya */
const CRM_EDITABLE_FIELDS: Record<string, "boolean" | "text" | "date" | "ods"> =
	{
		isMonitoringParent: "boolean",
		isMonitoringIndustry: "boolean",
		isVocabComplete: "boolean",
		practiceAttendance: "boolean",
		// Persetujuan berkas laporan pra-magang oleh tim CRM
		isPrammagangReport: "boolean",
		hasActiveCase: "boolean",
		caseNotes: "text",
		pramagangIndustry: "text",
		pramagangVideoLink: "text",
		pramagangStartDate: "date",
		pramagangEndDate: "date",
		odsDetails: "ods",
	};

function validateCrmPatch(body: Record<string, unknown>): string | null {
	const keys = Object.keys(body ?? {});
	if (keys.length === 0) return "Tidak ada data yang diubah.";
	const blocked = keys.filter((k) => !(k in CRM_EDITABLE_FIELDS));
	if (blocked.length > 0) {
		return `Kolom berikut tidak dapat diubah lewat form CRM: ${blocked.join(", ")}.`;
	}
	for (const key of keys) {
		const value = body[key];
		const kind = CRM_EDITABLE_FIELDS[key];
		const ok =
			kind === "boolean"
				? typeof value === "boolean"
				: kind === "ods"
					? Array.isArray(value) &&
						value.length <= 5 &&
						value.every((v) => v === null || typeof v === "object")
					: kind === "date"
						? value === null ||
							value === "" ||
							(typeof value === "string" && !Number.isNaN(Date.parse(value)))
						: value === null || typeof value === "string";
		if (!ok) return `Format kolom ${key} tidak valid.`;
		if (key === "pramagangVideoLink" && value && !isHttpUrl(value)) {
			return "Tautan video harus diawali http:// atau https://.";
		}
	}
	return null;
}

export const crmRoutes = new Elysia()
	// Mahasiswa waiting list (DP belum diverifikasi Finance): CRM boleh melihat, belum boleh mengubah data
	.onBeforeHandle(async ({ request, params, set }: any) => {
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
	})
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
			where: and(eq(crmLogs.studentId, id), isNull(crmLogs.archivedAt)),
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
				// Rekap video konten per bulan sejak data mahasiswa masuk sistem
				monthlyRecap: buildMonthlyRecap(
					crm?.monthlyVideos,
					(
						await db.query.students.findFirst({
							where: eq(students.id, id),
							columns: { createdAt: true },
						})
					)?.createdAt,
				),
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
			where: and(eq(crmLogs.studentId, id), isNull(crmLogs.archivedAt)),
			with: { author: { columns: { fullName: true } } },
			orderBy: (crmLogs, { desc }) => [desc(crmLogs.createdAt)],
			limit: limit,
			offset: (page - 1) * limit,
		});

		return { success: true, data: logs };
	})
	.get("/:id/crm/kehadiran", async ({ params, set }) => {
		const id = Number(params.id);

		let academic = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, id),
		});

		const courses = await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, id),
			with: {
				dosen: { columns: { fullName: true } },
			},
		});

		// Auto sync jika attendanceTotal di academicData masih 0 padahal ada mata kuliah
		if (
			(!academic || (academic.attendanceTotal ?? 0) === 0) &&
			courses.length > 0
		) {
			try {
				await syncAttendanceAggregate(id);
				academic = await db.query.academicData.findFirst({
					where: eq(academicData.studentId, id),
				});
			} catch (err) {
				console.error(
					`Gagal auto sync attendance aggregate student ${id}:`,
					err,
				);
			}
		}

		const crm = await db.query.crmData.findFirst({
			where: eq(crmData.studentId, id),
		});

		// Kalkulasi agregat perkuliahan
		const lectureTotal = courses.reduce(
			(acc, c) => acc + (c.totalMeetings || 16),
			0,
		);
		const lecturePresent = courses.reduce(
			(acc, c) => acc + (c.attendancePresent || 0),
			0,
		);
		const lectureRate =
			lectureTotal > 0 ? Math.round((lecturePresent / lectureTotal) * 100) : 0;
		const isLectureEligible = lectureRate >= 90;

		const piketTotal = academic?.attendancePiketTotal ?? 0;
		const piketPresent = academic?.attendancePiketPresent ?? 0;
		const piketRate =
			piketTotal > 0 ? Math.round((piketPresent / piketTotal) * 100) : 0;

		const barisTotal = academic?.attendanceBarisTotal ?? 0;
		const barisPresent = academic?.attendanceBarisPresent ?? 0;
		const barisLate = academic?.attendanceBarisLate ?? 0;
		const barisRate =
			barisTotal > 0 ? Math.round((barisPresent / barisTotal) * 100) : 100;

		const odsTotal = academic?.attendanceOdsTotal ?? 0;
		const odsPresent = academic?.attendanceOdsPresent ?? 0;
		const odsRate =
			odsTotal > 0 ? Math.round((odsPresent / odsTotal) * 100) : 0;

		const pramagangTotal = academic?.attendancePramagangTotal ?? 0;
		const pramagangPresent = academic?.attendancePramagangPresent ?? 0;
		const pramagangRate =
			pramagangTotal > 0
				? Math.round((pramagangPresent / pramagangTotal) * 100)
				: 0;

		const practiceDaysTotal =
			crm?.practiceDaysTotal ?? odsTotal + pramagangTotal;
		const practiceDaysPresent =
			crm?.practiceDaysPresent ?? odsPresent + pramagangPresent;
		const practiceDaysRate =
			practiceDaysTotal > 0
				? Math.round((practiceDaysPresent / practiceDaysTotal) * 100)
				: 0;

		return {
			success: true,
			data: {
				academic: academic || {
					attendanceTotal: lectureTotal,
					attendancePresent: lecturePresent,
					attendanceAlphaNote: null,
					attendancePiketTotal: 0,
					attendancePiketPresent: 0,
					attendanceOdsTotal: 0,
					attendanceOdsPresent: 0,
					attendancePramagangTotal: 0,
					attendancePramagangPresent: 0,
					attendanceBarisTotal: 0,
					attendanceBarisPresent: 0,
					attendanceBarisLate: 0,
				},
				courses: courses.map((c) => {
					const total = c.totalMeetings || 16;
					const present = c.attendancePresent || 0;
					const rate =
						c.attendanceRate ||
						(total > 0 ? Math.round((present / total) * 100) : 0);
					return {
						id: c.id,
						courseName: c.courseName,
						courseCode: c.courseCode,
						sks: c.sks || 2,
						totalMeetings: total,
						attendancePresent: present,
						attendanceRate: rate,
						attitudeNote: c.attitudeNote,
						grade: c.grade,
						status: c.status,
						dosen: c.dosen,
					};
				}),
				crm: crm || {
					practiceAttendance: false,
					practiceDaysPresent: 0,
					practiceDaysTotal: 0,
				},
				summary: {
					lectureTotal,
					lecturePresent,
					lectureRate,
					isLectureEligible,
					piketTotal,
					piketPresent,
					piketRate,
					barisTotal,
					barisPresent,
					barisLate,
					barisRate,
					odsTotal,
					odsPresent,
					odsRate,
					pramagangTotal,
					pramagangPresent,
					pramagangRate,
					practiceDaysTotal,
					practiceDaysPresent,
					practiceDaysRate,
					isApproved: Boolean(crm?.practiceAttendance),
				},
			},
		};
	})
	.post("/:id/crm/kehadiran/sync", async (context) => {
		const { params, set } = context;
		// S7: hanya tim yang mengelola kehadiran/CRM yang memicu hitung ulang
		if (!hasRole((context as any).user, "crm", "superadmin", "akademik")) {
			set.status = 403;
			return {
				success: false,
				message: "Sinkron kehadiran hanya untuk tim CRM dan Akademik.",
			} as never;
		}
		const id = Number(params.id);
		await syncAttendanceAggregate(id);
		await invalidateCrmCaches(id);
		return { success: true, message: "Data kehadiran berhasil disinkronkan" };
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
			// Hanya kolom isian form CRM. ACC, status, hasil review, dan daftar
			// setoran mahasiswa punya endpoint sendiri dan tidak boleh ditimpa di sini.
			const invalid = validateCrmPatch(body as Record<string, unknown>);
			if (invalid) {
				set.status = 400;
				return { success: false, code: "CRM_FIELD_INVALID", message: invalid };
			}
			const updates: Record<string, any> = { ...(body as Record<string, any>) };

			// Persetujuan Kehadiran & Pembiasaan: tiap jenis pembiasaan wajib punya
			// sesi tercatat dan kehadiran >= 80%. Dulu bisa di-ACC walau 0/0 sesi.
			if (updates.practiceAttendance === true) {
				const acad = await db.query.academicData.findFirst({
					where: eq(academicData.studentId, id),
				});
				const eligibility = checkPembiasaanEligible([
					{
						label: "Piket",
						total: acad?.attendancePiketTotal ?? 0,
						present: acad?.attendancePiketPresent ?? 0,
					},
					{
						label: "Baris Pagi",
						total: acad?.attendanceBarisTotal ?? 0,
						present: acad?.attendanceBarisPresent ?? 0,
					},
					{
						label: "ODS",
						total: acad?.attendanceOdsTotal ?? 0,
						present: acad?.attendanceOdsPresent ?? 0,
					},
					{
						label: "Pra-Magang",
						total: acad?.attendancePramagangTotal ?? 0,
						present: acad?.attendancePramagangPresent ?? 0,
					},
				]);
				if (!eligibility.ok) {
					set.status = 400;
					return {
						success: false,
						code: "PEMBIASAAN_NOT_ELIGIBLE",
						message: `Kehadiran & pembiasaan belum memenuhi syarat: ${eligibility.blockers.join("; ")}.`,
					};
				}
			}

			for (const key of ["pramagangStartDate", "pramagangEndDate"]) {
				if (key in updates && !updates[key]) updates[key] = null;
			}

			await withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "perubahan data CRM",
					audit: Array.isArray(updates.odsDetails)
						? { action: "CRM_ODS_UPDATED", label: "Data ODS CRM" }
						: { action: "CRM_DATA_UPDATED", label: "Isian Panel CRM" },
				},
				async (tx, current) => {
					if (Array.isArray(updates.odsDetails)) {
						const { list, flags } = mergeOdsDetails(
							current.odsDetails,
							updates.odsDetails,
							user.id,
						);
						updates.odsDetails = list;
						Object.assign(updates, flags);
					}
					// Status hafalan bersumber dari PA. Keputusan CRM yang berbeda
					// dari hitungan PA dicatat sebagai keputusan manual (dispensasi)
					// agar tidak ditimpa sinkron PA; yang sama dengan hitungan PA
					// kembali mengikuti PA.
					let vocabAudit: Record<string, unknown> | null = null;
					if (typeof updates.isVocabComplete === "boolean") {
						const pa = await computePaVocabComplete(id, tx);
						const manual = updates.isVocabComplete !== pa.isComplete;
						updates.vocabOverrideBy = manual ? user.id : null;
						updates.vocabOverrideAt = manual ? new Date() : null;
						if (Boolean(current.isVocabComplete) !== updates.isVocabComplete) {
							vocabAudit = {
								isVocabComplete: updates.isVocabComplete,
								manual,
								paTotal: pa.total,
								paTarget: pa.target,
							};
						}
					}
					await tx
						.update(crmData)
						.set({ ...updates, updatedAt: new Date() })
						.where(eq(crmData.studentId, id));
					if (vocabAudit) {
						await recordAuditEvent({
							user,
							studentId: id,
							panel: "crm",
							action: "CRM_VOCAB_DECIDED",
							entity: "crm_data",
							entityId: id,
							targetLabel: "Kendali Vocab/Bahasa",
							beforeData: { isVocabComplete: Boolean(current.isVocabComplete) },
							afterData: vocabAudit,
							summary: `${vocabAudit.isVocabComplete ? "Menyetujui" : "Membatalkan"} checklist hafalan${vocabAudit.manual ? " secara manual (berbeda dari hitungan PA" : " (sesuai hitungan PA"} ${vocabAudit.paTotal}/${vocabAudit.paTarget} kata)`,
							request: context.request,
						});
					}
				},
			);

			await invalidateCrmCaches(id);

			return { success: true };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	// Review per sesi ODS: disetujui (sesi selesai) atau perlu revisi dengan
	// catatan yang tampil di portal mahasiswa.
	.post(
		"/:id/crm/review-ods",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "crm", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const index = body.session - 1;
			const notes = body.notes?.trim() || null;
			if (body.status === "PERLU_REVISI" && !notes) {
				set.status = 400;
				return {
					success: false,
					message:
						"Catatan revisi wajib diisi agar mahasiswa tahu yang perlu diperbaiki.",
				};
			}
			return withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "review sesi ODS",
					audit: {
						action: "CRM_ODS_REVIEWED",
						label: `Review ODS sesi ${body.session}`,
					},
				},
				async (tx, current) => {
					const list: any[] = Array.isArray(current.odsDetails)
						? [...(current.odsDetails as any[])]
						: [];
					while (list.length < 5) {
						list.push({ date: "", industry: "", isDone: false });
					}
					const session = { ...(list[index] ?? {}) };
					const approved = body.status === "DISETUJUI";
					if (
						approved &&
						(!session.date || !String(session.industry ?? "").trim())
					) {
						set.status = 400;
						return {
							success: false,
							message:
								"Isi tanggal pelaksanaan dan nama industri sesi ini sebelum menyetujui.",
						};
					}
					list[index] = {
						...session,
						isDone: approved,
						reviewStatus: body.status,
						reviewNotes: notes,
						reviewedAt: new Date().toISOString(),
						reviewedBy: user.id,
					};
					await tx
						.update(crmData)
						.set({
							odsDetails: list,
							[`isOds${body.session}Report`]: approved,
							updatedAt: new Date(),
						})
						.where(eq(crmData.studentId, id));
					await invalidateCrmCaches(id);
					return { success: true, data: list[index] };
				},
			);
		},
		{
			body: t.Object({
				session: t.Integer({ minimum: 1, maximum: 5 }),
				status: t.Union([t.Literal("DISETUJUI"), t.Literal("PERLU_REVISI")]),
				notes: t.Optional(t.String({ maxLength: 2000 })),
			}),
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

			return withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "review video pra-magang",
					audit: {
						action: "CRM_VIDEO_REVIEWED",
						label: "Review video pra-magang",
					},
				},
				async (tx, current) => {
					if (!current) {
						await tx
							.insert(crmData)
							.values({ studentId: id, ...updatePayload });
					} else {
						await tx
							.update(crmData)
							.set(updatePayload)
							.where(eq(crmData.studentId, id));
					}

					await invalidateCrmCaches(id);

					return {
						success: true,
						message: isApproved
							? "Video Pra-Magang berhasil disetujui (ACC Laporan Pra-Magang)"
							: "Status video pra-magang diubah menjadi Perlu Revisi",
						data: updatePayload,
					};
				},
			);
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

			return withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "review video konten bulanan",
					audit: {
						action: "CRM_VIDEO_REVIEWED",
						label: "Review video konten bulanan",
					},
				},
				async (tx, current) => {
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
						await tx
							.insert(crmData)
							.values({ studentId: id, ...updatePayload });
					} else {
						await tx
							.update(crmData)
							.set(updatePayload)
							.where(eq(crmData.studentId, id));
					}

					await invalidateCrmCaches(id);

					return {
						success: true,
						message: isApproved
							? "Video Konten Bulanan berhasil disetujui (ACC Segmen 10)"
							: "Status video konten bulanan diubah menjadi Perlu Revisi",
						data: updatePayload,
					};
				},
			);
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
			const links = body as any;
			if (
				!isSafeAttachmentLink(links?.reportUrl) ||
				!isSafeAttachmentLink(links?.documentationUrl)
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Tautan laporan/dokumentasi harus berupa berkas yang diunggah atau tautan http(s).",
				};
			}

			return withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "perubahan kegiatan Tri Dharma",
					audit: {
						action: "CRM_TRI_DHARMA_SAVED",
						label: "Kegiatan Tri Dharma",
					},
				},
				async (tx, current) => {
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
							payload.status ||
							(payload.isDone ? "DISETUJUI" : "MENUNGGU_REVIEW"),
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
						await tx
							.update(crmData)
							.set({
								triDharmaDetails: existingList,
								isTriDharma: hasAnyDone,
								updatedAt: new Date(),
							})
							.where(eq(crmData.studentId, id));
					} else {
						await tx.insert(crmData).values({
							studentId: id,
							triDharmaDetails: existingList,
							isTriDharma: hasAnyDone,
						});
					}

					await invalidateCrmCaches(id);

					return {
						success: true,
						message: "Data kegiatan Tri Dharma berhasil disimpan",
						data: existingList,
					};
				},
			);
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

			return withCrmRow(
				id,
				{
					user,
					request: context.request,
					reason: "review kegiatan Tri Dharma",
					audit: {
						action: "CRM_TRI_DHARMA_REVIEWED",
						label: "Review kegiatan Tri Dharma",
					},
				},
				async (tx, current) => {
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

					await tx
						.update(crmData)
						.set({
							triDharmaDetails: existingList,
							isTriDharma: hasAnyDone,
							updatedAt: new Date(),
						})
						.where(eq(crmData.studentId, id));

					await invalidateCrmCaches(id);

					return {
						success: true,
						message: isApproved
							? "Kegiatan Tri Dharma berhasil disetujui"
							: "Status kegiatan Tri Dharma diubah menjadi Perlu Revisi",
						data: existingList,
					};
				},
			);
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

		return withCrmRow(
			id,
			{
				user,
				request: context.request,
				reason: "penghapusan kegiatan Tri Dharma",
				audit: {
					action: "CRM_TRI_DHARMA_DELETED",
					label: "Hapus kegiatan Tri Dharma",
				},
			},
			async (tx, current) => {
				const existingList: any[] = Array.isArray(current?.triDharmaDetails)
					? (current.triDharmaDetails as any[])
					: [];

				const updatedList = existingList.filter(
					(item) => item.id !== activityId,
				);
				const hasAnyDone = updatedList.some(
					(item) => Boolean(item.isDone) || item.status === "DISETUJUI",
				);

				await tx
					.update(crmData)
					.set({
						triDharmaDetails: updatedList,
						isTriDharma: hasAnyDone,
						updatedAt: new Date(),
					})
					.where(eq(crmData.studentId, id));

				await invalidateCrmCaches(id);

				return {
					success: true,
					message: "Kegiatan Tri Dharma berhasil dihapus",
				};
			},
		);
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
			// Catatan orang tua/industri: tim CRM, PA, dan Magang (pendamping mahasiswa)
			if (!hasRole(user, ...CRM_LOG_WRITERS)) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya tim CRM, PA, dan Magang yang dapat menulis catatan ini.",
				};
			}
			if (payload.logType && !CRM_LOG_TYPES.includes(payload.logType)) {
				set.status = 400;
				return { success: false, message: "Jenis catatan tidak dikenal." };
			}
			if (!String(payload.logText ?? "").trim()) {
				set.status = 400;
				return { success: false, message: "Isi catatan wajib diisi." };
			}

			const [createdLog] = await db
				.insert(crmLogs)
				.values({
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
				})
				.returning();

			await recordAuditEvent({
				user,
				studentId: id,
				category: "student",
				panel: "crm",
				action: "CRM_LOG_CREATED",
				entity: "crm_log",
				entityId: createdLog.id,
				targetLabel: `Catatan CRM (${createdLog.logType})`,
				afterData: {
					logType: createdLog.logType,
					topic: createdLog.topic,
					logText: createdLog.logText,
				},
				summary: `Menambah catatan CRM (${createdLog.logType})`,
				request: context.request,
			});

			// Menyimpan catatan tidak menandai monitoring selesai: tim CRM menandainya
			// sendiri lewat tombol "Tandai Selesai" (sama dengan perilaku layar web)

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
	// "Hapus" catatan = arsip: baris dan foto tetap tersimpan untuk riwayat & backup
	// Jejak rekap perkembangan untuk orang tua: dibuat di browser (PDF/cetak),
	// lalu dicatat di sini sebagai catatan komunikasi orang tua dan audit.
	.post(
		"/:id/crm/rekap-orang-tua",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			const id = Number(params.id);
			if (!hasRole(user, ...CRM_LOG_WRITERS)) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const crm = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, id),
			});
			const checklist = computeCrmChecklist(crm ?? {});
			const format = body.format === "print" ? "dicetak" : "diunduh (PDF)";
			const notes = body.notes?.trim();
			const logText = [
				`<p>Rekap perkembangan mahasiswa untuk orang tua/wali ${format}.</p>`,
				`<p>Progres CRM saat itu: ${checklist.completed}/${checklist.total}${crm?.isAcc ? " (sudah ACC)" : ""}.</p>`,
				notes ? `<p>Catatan untuk orang tua: ${Bun.escapeHTML(notes)}</p>` : "",
			].join("");

			const [createdLog] = await db
				.insert(crmLogs)
				.values({
					studentId: id,
					authorId: user.id,
					logType: "orang_tua_komunikasi",
					topic: "Rekap perkembangan untuk orang tua",
					media: body.format === "print" ? "Cetak" : "PDF",
					logText,
				})
				.returning();

			await recordAuditEvent({
				user,
				studentId: id,
				category: "student",
				panel: "crm",
				action: "CRM_PARENT_REPORT_CREATED",
				entity: "crm_log",
				entityId: createdLog.id,
				targetLabel: "Rekap perkembangan untuk orang tua",
				afterData: {
					format: body.format,
					notes: notes ?? null,
					completed: checklist.completed,
					total: checklist.total,
					missing: checklist.missing,
					isAcc: Boolean(crm?.isAcc),
				},
				summary: `Membuat rekap perkembangan untuk orang tua (${format})`,
				request: context.request,
			});
			await invalidateCrmCaches(id);
			notifyChange("crm", id);
			return { success: true, data: { logId: createdLog.id } };
		},
		{
			body: t.Object({
				format: t.Union([t.Literal("pdf"), t.Literal("print")]),
				notes: t.Optional(t.String({ maxLength: 2000 })),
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
		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message: "Hanya tim CRM yang dapat menghapus catatan.",
			};
		}

		const id = Number(params.id);
		const logId = Number(params.logId);

		const log = await db.query.crmLogs.findFirst({
			where: and(
				eq(crmLogs.id, logId),
				eq(crmLogs.studentId, id),
				isNull(crmLogs.archivedAt),
			),
		});

		if (!log) {
			set.status = 404;
			return { success: false, message: "Log tidak ditemukan" };
		}

		await db
			.update(crmLogs)
			.set({ archivedAt: new Date(), archivedBy: user.id })
			.where(eq(crmLogs.id, logId));

		await recordAuditEvent({
			user,
			studentId: id,
			category: "student",
			panel: "crm",
			action: "CRM_LOG_ARCHIVED",
			entity: "crm_log",
			entityId: logId,
			targetLabel: `Catatan CRM (${log.logType})`,
			beforeData: {
				logType: log.logType,
				topic: log.topic,
				logText: log.logText,
				authorId: log.authorId,
				createdAt: log.createdAt,
			},
			afterData: null,
			summary: `Menghapus (mengarsipkan) catatan CRM (${log.logType})`,
			request: context.request,
		});

		await invalidateCrmCaches(id);

		return { success: true };
	})
	.post("/:id/crm/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		if (!user) {
			set.status = 401;
			return {
				success: false,
				message: "Sesi login berakhir. Silakan login kembali.",
			};
		}
		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Akses ditolak: Hanya role CRM dan Superadmin yang diizinkan memberikan ACC CRM.",
			};
		}

		const currentCrm = await db.query.crmData.findFirst({
			where: eq(crmData.studentId, id),
		});
		// Syarat ACC sama dengan checklist yang tampil di panel (12 indikator)
		const checklist = computeCrmChecklist(currentCrm);
		if (!currentCrm || !checklist.isComplete) {
			set.status = 400;
			return {
				success: false,
				code: "CRM_CHECKLIST",
				message: `Semua checklist (${checklist.total} item) harus selesai sebelum ACC. Belum selesai: ${checklist.missing.join(", ")}.`,
			};
		}

		await db
			.update(crmData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
			})
			.where(eq(crmData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "crm",
			action: "CRM_ACC_GRANTED",
			entity: "crm_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel CRM",
			beforeData: {
				isAcc: Boolean(currentCrm.isAcc),
				status: currentCrm.status ?? null,
			},
			afterData: { isAcc: true, status: "ACC" },
			summary: "Memberikan ACC kelayakan pada panel CRM",
			request: context.request,
		});

		await invalidateCrmCaches(id);

		return { success: true };
	})
	// DELETE /crm/acc dan POST /crm/cancel-acc (cadangan di web) melakukan hal yang sama
	.delete("/:id/crm/acc", (context) => cancelCrmAcc(context))
	.post("/:id/crm/cancel-acc", (context) => cancelCrmAcc(context))

	// --- CRM DOCUMENTS ---
	.get("/:id/crm/documents", async ({ params }) => {
		const id = Number(params.id);
		const docs = await db.query.crmDocuments.findMany({
			where: eq(crmDocuments.studentId, id),
			orderBy: [desc(crmDocuments.uploadedAt)],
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
	// Route upload lama (F5): tidak dipakai web, dan dulu mencentang checklist
	// tanpa review serta memakai aturan berkas berbeda (10 MB, ZIP, kategori
	// "identity"). Semua unggahan CRM memakai POST /students/:id/crm/documents.
	.post("/:id/crm/upload/:documentKey", ({ set }) => {
		set.status = 410;
		return {
			success: false,
			code: "CRM_UPLOAD_ROUTE_MOVED",
			message:
				"Route ini sudah tidak dipakai. Unggah berkas CRM lewat POST /students/:id/crm/documents (field documentKey dan file).",
		};
	})
	// Berkas tersimpan lewat FileService: arahkan ke route unduh berkas resmi
	.get("/:id/crm/documents/:docId/download", async ({ params, set }) => {
		const doc = await db.query.crmDocuments.findFirst({
			where: and(
				eq(crmDocuments.id, Number(params.docId)),
				eq(crmDocuments.studentId, Number(params.id)),
			),
		});
		if (!doc?.fileUrl?.startsWith("/files/")) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}
		set.status = 302;
		set.headers.location = doc.fileUrl;
		return { success: true };
	})
	.patch("/:id/crm/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);
		const docId = Number(params.docId);
		const prevDoc = await db.query.crmDocuments.findFirst({
			where: and(eq(crmDocuments.id, docId), eq(crmDocuments.studentId, id)),
		});
		if (!prevDoc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db
			.update(crmDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(crmDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: id,
			panel: "crm",
			action: "DOCUMENT_VERIFIED",
			entity: "crm_document",
			entityId: docId,
			targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (crm${prevDoc?.documentKey ? ` / ${prevDoc.documentKey}` : ""})`,
			beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
			afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
			summary: `Memverifikasi berkas CRM "${prevDoc?.fileName || `#${docId}`}"`,
			request: context.request,
		});

		await invalidateCrmCaches(id);

		return { success: true };
	})
	.delete("/:id/crm/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "crm", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);
		const docId = Number(params.docId);

		const doc = await db.query.crmDocuments.findFirst({
			where: and(eq(crmDocuments.id, docId), eq(crmDocuments.studentId, id)),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(crmDocuments).where(eq(crmDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: id,
			panel: "crm",
			action: "DOCUMENT_DELETED",
			entity: "crm_document",
			entityId: docId,
			targetLabel: `${doc.fileName} (crm / ${doc.documentKey})`,
			beforeData: {
				documentKey: doc.documentKey,
				fileName: doc.fileName,
				fileUrl: doc.fileUrl,
			},
			afterData: null,
			summary: `Menghapus berkas CRM "${doc.fileName}" (${doc.documentKey})`,
			request: context.request,
		});

		if (doc.fileUrl) {
			const match = doc.fileUrl.match(/\/files\/([^/]+)\/download/);
			if (match?.[1]) {
				await fileService.deleteFile(match[1]).catch(() => {});
			}
		}

		// Check if any documents with the same documentKey remain for this student
		const remainingDocs = await db.query.crmDocuments.findMany({
			where: and(
				eq(crmDocuments.studentId, id),
				eq(crmDocuments.documentKey, doc.documentKey),
			),
		});

		if (remainingDocs.length === 0) {
			const flagMap: Record<string, string> = {
				ods_report: "isOds1Report",
				ods_1_report: "isOds1Report",
				ods_1: "isOds1Report",
				ods_2_report: "isOds2Report",
				ods_2: "isOds2Report",
				ods_3_report: "isOds3Report",
				ods_3: "isOds3Report",
				ods_4_report: "isOds4Report",
				ods_4: "isOds4Report",
				ods_5_report: "isOds5Report",
				ods_5: "isOds5Report",
				ods_documentation: "odsDocumentation",
				pramagang_report: "isPrammagangReport",
				pramagang_documentation: "isPrammagangDocumentation",
			};
			const crmUpdate: Record<string, any> = { updatedAt: new Date() };
			if (flagMap[doc.documentKey]) {
				crmUpdate[flagMap[doc.documentKey]] = false;
			}
			const odsIdxMap: Record<string, number> = {
				ods_1_report: 0,
				ods_1: 0,
				ods_report: 0,
				ods_2_report: 1,
				ods_2: 1,
				ods_3_report: 2,
				ods_3: 2,
				ods_4_report: 3,
				ods_4: 3,
				ods_5_report: 4,
				ods_5: 4,
			};
			if (odsIdxMap[doc.documentKey] !== undefined) {
				const crmRow = await db.query.crmData.findFirst({
					where: eq(crmData.studentId, id),
				});
				let odsList: any[] = [];
				if (crmRow?.odsDetails) {
					try {
						odsList =
							typeof crmRow.odsDetails === "string"
								? JSON.parse(crmRow.odsDetails)
								: (crmRow.odsDetails as any[]);
						if (!Array.isArray(odsList)) odsList = [];
					} catch {}
				}
				const idx = odsIdxMap[doc.documentKey];
				if (odsList[idx]) {
					odsList[idx] = { ...odsList[idx], isDone: false };
					crmUpdate.odsDetails = odsList;
				}
			}
			await db.update(crmData).set(crmUpdate).where(eq(crmData.studentId, id));
		}

		// Re-evaluate isOdsReport
		const allCrmDocs = await db.query.crmDocuments.findMany({
			where: eq(crmDocuments.studentId, id),
		});
		const has1 = allCrmDocs.some(
			(d) =>
				d.documentKey === "ods_1_report" ||
				d.documentKey === "ods_1" ||
				d.documentKey === "ods_report",
		);
		const has2 = allCrmDocs.some(
			(d) => d.documentKey === "ods_2_report" || d.documentKey === "ods_2",
		);
		const has3 = allCrmDocs.some(
			(d) => d.documentKey === "ods_3_report" || d.documentKey === "ods_3",
		);
		const has4 = allCrmDocs.some(
			(d) => d.documentKey === "ods_4_report" || d.documentKey === "ods_4",
		);
		const has5 = allCrmDocs.some(
			(d) => d.documentKey === "ods_5_report" || d.documentKey === "ods_5",
		);
		await db
			.update(crmData)
			.set({
				isOdsReport: has1 && has2 && has3 && has4 && has5,
				updatedAt: new Date(),
			})
			.where(eq(crmData.studentId, id));

		await refreshCrmStatus(id, {
			user,
			request: context.request,
			reason: "hapus berkas CRM",
		});
		await invalidateCrmCaches(id);
		return { success: true };
	});
