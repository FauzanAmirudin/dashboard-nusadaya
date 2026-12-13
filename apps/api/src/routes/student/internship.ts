import { and, asc, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicData,
	academicDocuments,
	internshipData,
	internshipDocuments,
	internshipInterviews,
	pmbData,
	pmbDocuments,
	students,
	users,
} from "../../db/schema";
import {
	computeObjectDiff,
	recordAuditEvent,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import {
	AGENCY_TERMS,
	type AgencyTerm,
	agencyVerificationResets,
	canManageInternship,
	getInternshipChecks,
	internshipStatusFor,
	maskForAudit,
	parseInternshipPatch,
	redactInternshipFor,
} from "../../lib/internship-rules";
import { getMagangPrerequisites } from "../../lib/magang-prerequisites";

import { hasRole } from "../../lib/permissions";

const interviewBody = t.Object({
	interviewDate: t.Optional(
		t.Union([
			t.String({ format: "date-time" }),
			t.String({ format: "date" }),
			t.Null(),
		]),
	),
	partnerName: t.Optional(t.Union([t.String({ maxLength: 200 }), t.Null()])),
	result: t.Optional(
		t.Union([
			t.Literal("lulus"),
			t.Literal("menunggu"),
			t.Literal("tidak_lulus"),
		]),
	),
});

async function invalidateInternshipCaches(studentId: number) {
	await Promise.all([
		cacheDel(`cache:student:${studentId}`),
		cacheInvalidatePattern("cache:students:*"),
		cacheInvalidatePattern("cache:mahasiswa:*"),
	]);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function isGapYearStudent(
	studentId: number,
	executor: Tx | typeof db = db,
) {
	const [row] = await executor
		.select({ isGapYear: pmbData.isGapYear })
		.from(pmbData)
		.where(eq(pmbData.studentId, studentId));
	return Boolean(row?.isGapYear);
}

/** Checklist ACC (siap berangkat) untuk baris Magang yang sudah dibaca */
async function checksFor(
	studentId: number,
	row: typeof internshipData.$inferSelect,
	executor: Tx | typeof db = db,
) {
	const [student] = await executor
		.select({ destinationCountry: students.destinationCountry })
		.from(students)
		.where(eq(students.id, studentId));
	return getInternshipChecks(
		row,
		await isGapYearStudent(studentId, executor),
		student?.destinationCountry,
	);
}

/** Kunci baris Magang selama transaksi agar ACC dan isian tidak saling timpa */
async function lockInternshipRow(tx: Tx, studentId: number) {
	const [row] = await tx
		.select()
		.from(internshipData)
		.where(eq(internshipData.studentId, studentId))
		.for("update");
	return row;
}

async function studentExists(studentId: number) {
	if (!Number.isInteger(studentId) || studentId <= 0) return false;
	const row = await db.query.students.findFirst({
		where: eq(students.id, studentId),
		columns: { id: true },
	});
	return Boolean(row);
}

/** Wawancara tercatat di audit (data dari mitra penempatan) */
async function auditInterview(
	context: any,
	studentId: number,
	action: string,
	before: Record<string, unknown> | null,
	after: Record<string, unknown> | null,
) {
	const pick = (r: Record<string, unknown> | null) =>
		r
			? {
					interviewDate: r.interviewDate ?? null,
					partnerName: r.partnerName ?? null,
					result: r.result ?? null,
				}
			: null;
	await recordAuditEvent({
		user: context.user,
		request: context.request,
		studentId,
		category: "student",
		panel: "magang",
		action,
		entity: "internship_interview",
		entityId: Number((after ?? before)?.id) || studentId,
		targetLabel: "Wawancara mitra penempatan",
		beforeData: pick(before),
		afterData: pick(after),
		summary:
			action === "INTERNSHIP_INTERVIEW_CREATED"
				? "Menambah jadwal wawancara"
				: action === "INTERNSHIP_INTERVIEW_DELETED"
					? "Menghapus jadwal wawancara"
					: "Mengubah jadwal/hasil wawancara",
	});
}

/** Finance memverifikasi (atau membatalkan verifikasi) satu termin agensi */
async function setAgencyVerification(context: any, verify: boolean) {
	const { params, set, request } = context;
	const user = context.user;
	if (!hasRole(user, "finance", "superadmin")) {
		set.status = 403;
		return {
			success: false,
			message: "Hanya Finance yang dapat memverifikasi pembayaran agensi.",
		};
	}
	const term = AGENCY_TERMS[params.term as AgencyTerm];
	if (!term) {
		set.status = 404;
		return { success: false, message: "Termin tidak dikenal" };
	}
	const id = Number(params.id);
	const result = await db.transaction(async (tx) => {
		const row = await lockInternshipRow(tx, id);
		if (!row) return { code: 404 as const };
		const data = row as Record<string, unknown>;
		if (verify && !(data[term.paid] && Number(data[term.nominal]) > 0)) {
			return { code: 400 as const };
		}
		if (Boolean(data[term.verifiedAt]) === verify) {
			return { code: 200 as const, changed: false };
		}
		await tx
			.update(internshipData)
			.set({
				[term.verifiedAt]: verify ? new Date() : null,
				[term.verifiedBy]: verify ? user.id : null,
				updatedAt: new Date(),
			})
			.where(eq(internshipData.studentId, id));
		return {
			code: 200 as const,
			changed: true,
			nominal: data[term.nominal],
			date: data[term.date],
		};
	});
	if (result.code === 404) {
		set.status = 404;
		return { success: false, message: "Data magang mahasiswa tidak ditemukan" };
	}
	if (result.code === 400) {
		set.status = 400;
		return {
			success: false,
			message: `${term.label} belum ditandai lunas dengan nominal oleh tim Magang.`,
		};
	}
	if (result.changed) {
		await recordAuditEvent({
			user,
			request,
			studentId: id,
			category: "student",
			panel: "finance",
			action: verify
				? "AGENCY_PAYMENT_VERIFIED"
				: "AGENCY_PAYMENT_VERIFICATION_CANCELLED",
			entity: "internship_data",
			entityId: id,
			targetLabel: `Verifikasi ${term.label}`,
			beforeData: { verified: !verify },
			afterData: {
				verified: verify,
				nominal: result.nominal ?? null,
				date: result.date ?? null,
			},
			summary: verify
				? `Memverifikasi ${term.label}`
				: `Membatalkan verifikasi ${term.label}`,
		});
	}
	return { success: true };
}

export const internshipRoutes = new Elysia()
	.get("/:id/internship", async (context) => {
		const { params } = context;
		const id = Number(params.id);
		const info = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, id),
			with: {
				accBy: { columns: { fullName: true } },
			},
		});

		// NIK/rekening ahli waris dan nomor paspor hanya untuk tim Magang
		return {
			success: true,
			data: info ? redactInternshipFor(info, (context as any).user) : null,
		};
	})
	// Prasyarat diproses Panel Magang (ACC PMB, CRM, Akademik + Registrasi & SPP Sem 1)
	.get("/:id/internship/prerequisites", async ({ params }) => {
		const data = await getMagangPrerequisites(Number(params.id));
		return { success: true, data };
	})
	// Wawancara user (bisa lebih dari satu): tanggal + hotel/agent + hasil
	.get("/:id/internship/interviews", async ({ params }) => {
		const rows = await db
			.select()
			.from(internshipInterviews)
			.where(eq(internshipInterviews.studentId, Number(params.id)))
			.orderBy(
				asc(internshipInterviews.interviewDate),
				asc(internshipInterviews.id),
			);
		return { success: true, data: rows };
	})
	.post(
		"/:id/internship/interviews",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "magang", "internship", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const studentId = Number(params.id);
			// Wawancara mitra baru boleh dijadwalkan setelah prasyarat Magang
			// lengkap (keputusan K3). Wawancara lama tetap bisa diubah/dihapus.
			const prereq = await getMagangPrerequisites(studentId);
			if (!prereq.ok) {
				set.status = 400;
				return {
					success: false,
					code: "MAGANG_PREREQUISITES",
					message: `Wawancara belum bisa dicatat: prasyarat Magang belum terpenuhi (${prereq.missing.join(", ")}).`,
				};
			}
			const [row] = await db
				.insert(internshipInterviews)
				.values({
					studentId,
					interviewDate: body.interviewDate
						? new Date(body.interviewDate)
						: null,
					partnerName: body.partnerName?.trim() || null,
					result: body.result ?? "menunggu",
				})
				.returning();
			await auditInterview(
				context,
				studentId,
				"INTERNSHIP_INTERVIEW_CREATED",
				null,
				row,
			);
			await invalidateInternshipCaches(studentId);
			return { success: true, data: row };
		},
		{ body: interviewBody },
	)
	.patch(
		"/:id/internship/interviews/:interviewId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "magang", "internship", "superadmin")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const studentId = Number(params.id);
			const updates: Partial<typeof internshipInterviews.$inferInsert> = {
				updatedAt: new Date(),
			};
			if (body.interviewDate !== undefined)
				updates.interviewDate = body.interviewDate
					? new Date(body.interviewDate)
					: null;
			if (body.partnerName !== undefined)
				updates.partnerName = body.partnerName?.trim() || null;
			if (body.result !== undefined) updates.result = body.result;
			const [before] = await db
				.select()
				.from(internshipInterviews)
				.where(
					and(
						eq(internshipInterviews.id, Number(params.interviewId)),
						eq(internshipInterviews.studentId, studentId),
					),
				);
			const [row] = await db
				.update(internshipInterviews)
				.set(updates)
				.where(
					and(
						eq(internshipInterviews.id, Number(params.interviewId)),
						eq(internshipInterviews.studentId, studentId),
					),
				)
				.returning();
			if (!row) {
				set.status = 404;
				return { success: false, message: "Data wawancara tidak ditemukan" };
			}
			await auditInterview(
				context,
				studentId,
				"INTERNSHIP_INTERVIEW_UPDATED",
				before ?? null,
				row,
			);
			await invalidateInternshipCaches(studentId);
			return { success: true, data: row };
		},
		{ body: interviewBody },
	)
	.delete("/:id/internship/interviews/:interviewId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "magang", "internship", "superadmin")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const studentId = Number(params.id);
		const [row] = await db
			.delete(internshipInterviews)
			.where(
				and(
					eq(internshipInterviews.id, Number(params.interviewId)),
					eq(internshipInterviews.studentId, studentId),
				),
			)
			.returning();
		if (!row) {
			set.status = 404;
			return { success: false, message: "Data wawancara tidak ditemukan" };
		}
		await auditInterview(
			context,
			studentId,
			"INTERNSHIP_INTERVIEW_DELETED",
			row,
			null,
		);
		await invalidateInternshipCaches(studentId);
		return { success: true };
	})
	.get("/:id/passport-clearance", async ({ params }) => {
		const id = Number(params.id);

		const pmbDocs = await db
			.select()
			.from(pmbDocuments)
			.where(eq(pmbDocuments.studentId, id));
		const internshipDocs = await db
			.select()
			.from(internshipDocuments)
			.where(eq(internshipDocuments.studentId, id));
		const academicDocs = await db
			.select()
			.from(academicDocuments)
			.where(eq(academicDocuments.studentId, id));

		const pmbDataRow = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, id),
		});
		const academicDataRow = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, id),
		});

		const hasValidDoc = (docs: any[], key: string) =>
			docs.some((d) => d.documentKey === key && d.isVerified === true);

		const checks = {
			pasFoto:
				hasValidDoc(pmbDocs, "pas_foto") ||
				hasValidDoc(internshipDocs, "pas_foto"),
			ktm: hasValidDoc(pmbDocs, "ktm") || hasValidDoc(internshipDocs, "ktm"),
			ktp: hasValidDoc(pmbDocs, "ktp") || hasValidDoc(internshipDocs, "ktp"),
			kk: hasValidDoc(pmbDocs, "kk") || hasValidDoc(internshipDocs, "kk"),
			aktaKelahiran:
				hasValidDoc(pmbDocs, "akta_kelahiran") ||
				hasValidDoc(internshipDocs, "akta_kelahiran"),
			suratIzinOrtu:
				hasValidDoc(pmbDocs, "surat_izin_ortu") ||
				hasValidDoc(internshipDocs, "surat_izin_ortu"),
			sl21: hasValidDoc(pmbDocs, "sl21") || hasValidDoc(internshipDocs, "sl21"),
			skma:
				hasValidDoc(pmbDocs, "skma") ||
				hasValidDoc(internshipDocs, "skma") ||
				hasValidDoc(pmbDocs, "los") ||
				hasValidDoc(internshipDocs, "los"),
			los:
				hasValidDoc(pmbDocs, "skma") ||
				hasValidDoc(internshipDocs, "skma") ||
				hasValidDoc(pmbDocs, "los") ||
				hasValidDoc(internshipDocs, "los"),
			rekomendasiDisdik:
				hasValidDoc(pmbDocs, "rekomendasi_disdik") ||
				hasValidDoc(internshipDocs, "rekomendasi_disdik"),
			khs:
				hasValidDoc(academicDocs, "khs") || hasValidDoc(internshipDocs, "khs"),
			krs:
				hasValidDoc(academicDocs, "krs") || hasValidDoc(internshipDocs, "krs"),
			transkrip:
				hasValidDoc(pmbDocs, "transkrip") ||
				hasValidDoc(internshipDocs, "transkrip"),
			ijazah:
				hasValidDoc(pmbDocs, "ijazah") || hasValidDoc(internshipDocs, "ijazah"),
			gapYear: pmbDataRow?.isGapYear
				? hasValidDoc(pmbDocs, "gap_year") ||
					hasValidDoc(internshipDocs, "gap_year")
				: true,
			pddikti: academicDataRow?.pddiktiInput === true,
		};

		const mandatoryChecks = [
			checks.pasFoto,
			checks.ktm,
			checks.ktp,
			checks.kk,
			checks.aktaKelahiran,
			checks.suratIzinOrtu,
			checks.sl21,
			checks.skma,
			checks.rekomendasiDisdik,
			checks.khs,
			checks.krs,
			checks.transkrip,
			checks.ijazah,
			...(pmbDataRow?.isGapYear ? [checks.gapYear] : []),
		];

		const isAllClear = mandatoryChecks.every((v) => v === true);

		return {
			success: true,
			checks,
			isAllClear,
			isGapYear: pmbDataRow?.isGapYear || false,
		};
	})
	.patch(
		"/:id/internship",
		async (context) => {
			const { params, body, set } = context;
			const id = Number(params.id);
			const user = (context as any).user;

			if (!canManageInternship(user)) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			// Hanya kolom isian: ACC, status, dan pemilik baris diatur server
			const parsed = parseInternshipPatch(body);
			if ("error" in parsed) {
				set.status = 400;
				return {
					success: false,
					code: "INTERNSHIP_FIELD_INVALID",
					message: parsed.error,
				};
			}
			if (!(await studentExists(id))) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}
			const updates: Record<string, unknown> = { ...parsed.updates };

			// Kolom lama tetap disamakan (MOU/MOA, Asesmen/PDT, LOS/SKMA)
			const legacyPairs: [string, string][] = [
				["praPasporLos", "praPasporSkma"],
				["praPasporSkma", "praPasporLos"],
				["mouReady", "moaReady"],
				["mouDate", "moaDate"],
				["mouNotes", "moaNotes"],
				["asesmenReady", "pdtReady"],
				["asesmenDate", "pdtDate"],
			];
			for (const [from, to] of legacyPairs) {
				if (updates[from] !== undefined && updates[to] === undefined) {
					updates[to] = updates[from];
				}
			}

			const result = await db.transaction(async (tx) => {
				await tx
					.insert(internshipData)
					.values({ studentId: id })
					.onConflictDoNothing({ target: internshipData.studentId });
				const before = await lockInternshipRow(tx, id);

				// Termin agensi yang diubah perlu diverifikasi ulang oleh Finance
				const resets = agencyVerificationResets(before, updates);
				await tx
					.update(internshipData)
					.set({ ...updates, ...resets, updatedAt: new Date() })
					.where(eq(internshipData.studentId, id));
				const after = await lockInternshipRow(tx, id);

				// ACC Magang = siap berangkat. Bila checklist turun, ACC dicabut.
				const { completed, total, isAllCompleted } = await checksFor(
					id,
					after,
					tx,
				);
				const keepAcc = Boolean(after.isAcc) && isAllCompleted;
				const status = internshipStatusFor(keepAcc, completed, total);
				const revoked = Boolean(after.isAcc) && !keepAcc;
				await tx
					.update(internshipData)
					.set({
						status,
						...(revoked ? { isAcc: false, accAt: null, accBy: null } : {}),
					})
					.where(eq(internshipData.studentId, id));
				return { before, after, revoked, status, completed, total };
			});

			// Negara tujuan dan peminatan disamakan ke profil, termasuk saat dikosongkan
			const studentUpdates: Record<string, unknown> = {};
			// Hanya bila nilainya benar-benar berubah: form Penempatan selalu
			// mengirim semua kolom, termasuk negara yang memang belum diisi
			const countryBefore = result.before.agenNegaraTujuan || null;
			const countryAfter = (updates.agenNegaraTujuan as string | null) || null;
			if ("agenNegaraTujuan" in updates && countryBefore !== countryAfter) {
				studentUpdates.destinationCountry = countryAfter;
			}
			if ("agenPeminatan" in updates && updates.agenPeminatan) {
				studentUpdates.subProgram = updates.agenPeminatan;
			}
			if (Object.keys(studentUpdates).length > 0) {
				await db
					.update(students)
					.set({ ...studentUpdates, updatedAt: new Date() })
					.where(eq(students.id, id));
			}

			const diff = computeObjectDiff(
				result.before as Record<string, unknown>,
				result.after as Record<string, unknown>,
				Object.keys(parsed.updates),
			);
			if (diff.changed) {
				await recordAuditEvent({
					user,
					request: context.request,
					studentId: id,
					category: "student",
					panel: "magang",
					action: "INTERNSHIP_DATA_UPDATED",
					entity: "internship_data",
					entityId: id,
					targetLabel: "Isian Panel Magang",
					beforeData: maskForAudit(diff.beforeData),
					afterData: maskForAudit(diff.afterData),
					summary: `Isian Panel Magang: ${diff.changedKeys.join(", ")}`,
				});
			}
			if (result.revoked) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "magang",
					action: "INTERNSHIP_ACC_REVOKED",
					entity: "internship_data",
					entityId: id,
					targetLabel: "Persetujuan (ACC) Panel Magang",
					beforeData: { isAcc: true, status: result.before.status ?? null },
					afterData: { isAcc: false, status: result.status },
					summary: `ACC Magang dicabut otomatis: checklist keberangkatan tidak lengkap lagi (${result.completed}/${result.total})`,
					request: context.request,
				});
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true, accRevoked: result.revoked };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	// Verifikasi Finance atas termin pembayaran kampus ke agensi (keputusan K4)
	.post("/:id/internship/agency-payment/:term/verify", (context) =>
		setAgencyVerification(context, true),
	)
	.delete("/:id/internship/agency-payment/:term/verify", (context) =>
		setAgencyVerification(context, false),
	)
	.post("/:id/internship/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);

		if (!canManageInternship(user)) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const prereq = await getMagangPrerequisites(id);
		const result = await db.transaction(async (tx) => {
			const row = await lockInternshipRow(tx, id);
			if (!row) return { code: 404 as const };
			if (row.isAcc) return { code: 200 as const, changed: false, row };
			if (!prereq.ok) return { code: 400 as const, prereq: true };
			const { completed, total, isAllCompleted } = await checksFor(id, row, tx);
			if (!isAllCompleted) {
				return { code: 400 as const, remaining: total - completed, total };
			}
			await tx
				.update(internshipData)
				.set({
					isAcc: true,
					accAt: new Date(),
					accBy: user.id,
					status: "ACC",
					updatedAt: new Date(),
				})
				.where(eq(internshipData.studentId, id));
			return { code: 200 as const, changed: true, row };
		});

		if (result.code === 404) {
			set.status = 404;
			return {
				success: false,
				message: "Data magang mahasiswa tidak ditemukan",
			};
		}
		if (result.code === 400) {
			set.status = 400;
			return "prereq" in result
				? {
						success: false,
						code: "MAGANG_PREREQUISITES",
						message: `Gagal memberikan ACC: mahasiswa belum memenuhi prasyarat Magang (${prereq.missing.join(", ")}).`,
					}
				: {
						success: false,
						message: `Gagal memberikan ACC: Masih ada ${result.remaining} dari ${result.total} checklist keberangkatan yang belum selesai.`,
					};
		}

		// ACC ulang untuk yang sudah ACC tidak dicatat lagi
		if (result.changed) {
			await recordGraduationStatusAudit({
				user,
				studentId: id,
				panel: "magang",
				action: "INTERNSHIP_ACC_GRANTED",
				entity: "internship_data",
				entityId: id,
				targetLabel: "Persetujuan (ACC) Panel Magang",
				beforeData: { isAcc: false, status: result.row.status ?? null },
				afterData: { isAcc: true, status: "ACC" },
				summary: "Memberikan ACC kesiapan keberangkatan pada panel Magang",
				request: context.request,
			});
		}

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	})
	.delete("/:id/internship/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);

		if (!canManageInternship(user)) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const result = await db.transaction(async (tx) => {
			const row = await lockInternshipRow(tx, id);
			if (!row) return null;
			if (!row.isAcc) return { changed: false as const };
			const { completed, total } = await checksFor(id, row, tx);
			const status = internshipStatusFor(false, completed, total);
			await tx
				.update(internshipData)
				.set({
					isAcc: false,
					accAt: null,
					accBy: null,
					status,
					updatedAt: new Date(),
				})
				.where(eq(internshipData.studentId, id));
			return { changed: true as const, before: row.status, status };
		});

		if (!result) {
			set.status = 404;
			return {
				success: false,
				message: "Data magang mahasiswa tidak ditemukan",
			};
		}
		// Membatalkan ACC yang memang belum ada tidak dicatat
		if (result.changed) {
			await recordGraduationStatusAudit({
				user,
				studentId: id,
				panel: "magang",
				action: "INTERNSHIP_ACC_REVOKED",
				entity: "internship_data",
				entityId: id,
				targetLabel: "Persetujuan (ACC) Panel Magang",
				beforeData: { isAcc: true, status: result.before ?? null },
				afterData: { isAcc: false, status: result.status },
				summary: `Membatalkan ACC panel Magang (status kembali menjadi ${result.status})`,
				request: context.request,
			});
		}

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:*"),
			cacheInvalidatePattern("cache:mahasiswa:*"),
			cacheInvalidatePattern("cache:dashboard:*"),
		]);

		return { success: true };
	});
