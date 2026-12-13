import { unlink } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { and, asc, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	departureAssessmentNotes,
	departureAssessments,
	students,
	users,
} from "../../db/schema";
import {
	recordAuditEvent,
	recordFileAudit,
	recordGradeAudit,
} from "../../lib/audit.service";
import { resolveLegacyUploadsPath } from "../../lib/paths";
import { hasRole } from "../../lib/permissions";
import { fileService } from "../../modules/file/service/file.service";

function computeStatus(
	score: number | null | undefined,
	fileUrl: string | null | undefined,
): string {
	const hasScore = score !== null && score !== undefined;
	const hasFile = Boolean(fileUrl);
	if (hasScore && hasFile) return "selesai";
	if (hasFile) return "pdf_diunggah";
	if (hasScore) return "nilai_diisi";
	return "belum_dimulai";
}

/**
 * Catatan asesmen milik mahasiswa di URL. Catatan mahasiswa lain dianggap
 * tidak ada (dulu bisa diubah lewat alamat mahasiswa mana pun).
 */
async function findOwnNote(studentId: number, noteId: number) {
	const [row] = await db
		.select({ note: departureAssessmentNotes })
		.from(departureAssessmentNotes)
		.innerJoin(
			departureAssessments,
			eq(departureAssessments.id, departureAssessmentNotes.assessmentId),
		)
		.where(
			and(
				eq(departureAssessmentNotes.id, noteId),
				eq(departureAssessments.studentId, studentId),
			),
		);
	return row?.note ?? null;
}

async function auditNote(
	context: any,
	studentId: number,
	action: string,
	before: string | null,
	after: string | null,
	noteId: number,
) {
	await recordAuditEvent({
		user: context.user,
		request: context.request,
		studentId,
		category: "student",
		panel: "akademik",
		action,
		entity: "departure_assessment_note",
		entityId: noteId,
		targetLabel: "Catatan asesmen keberangkatan",
		beforeData: before === null ? null : { content: before },
		afterData: after === null ? null : { content: after },
		summary:
			action === "DEPARTURE_NOTE_CREATED"
				? "Menambah catatan asesmen keberangkatan"
				: action === "DEPARTURE_NOTE_DELETED"
					? "Menghapus catatan asesmen keberangkatan"
					: "Mengubah catatan asesmen keberangkatan",
	});
}

export const departureAssessmentRoutes = new Elysia()
	// GET /students/departure-assessments — daftar semua mahasiswa + assessment
	.get("/departure-assessments", async (context) => {
		const { set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const allStudents = await db.query.students
			.findMany({
				where: eq(students.isArchived, false),
				columns: {
					id: true,
					name: true,
					nim: true,
					program: true,
					cohort: true,
					academicYear: true,
					subProgram: true,
					period: true,
				},
				with: {
					departureAssessment: true,
				},
				orderBy: [asc(students.name)],
			})
			.catch(async (err) => {
				console.error(
					"Drizzle Query API failed for allStudents, falling back:",
					err,
				);
				// Standard select fallback
				const baseStudents = await db
					.select()
					.from(students)
					.where(eq(students.isArchived, false));
				const assessments = await db.select().from(departureAssessments);

				return baseStudents.map((s) => ({
					...s,
					departureAssessment:
						assessments.find((a) => a.studentId === s.id) || null,
				}));
			});

		return { success: true, data: allStudents };
	})

	// GET /students/:id/departure-assessment — detail assessment per mahasiswa
	.get("/:id/departure-assessment", async (context) => {
		const { params, set } = context;
		try {
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const id = Number(params.id);
			if (Number.isNaN(id)) {
				set.status = 400;
				return { success: false, message: "ID Mahasiswa tidak valid" };
			}

			const student = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: {
					id: true,
					name: true,
					nim: true,
					program: true,
					subProgram: true,
					cohort: true,
					academicYear: true,
					period: true,
					phone: true,
					email: true,
				},
			});

			if (!student) {
				set.status = 404;
				return { success: false, message: "Mahasiswa tidak ditemukan" };
			}

			// Fallback to select if query api fails
			let assessment: any = null;
			try {
				assessment = await db.query.departureAssessments.findFirst({
					where: eq(departureAssessments.studentId, id),
					with: {
						assessedByUser: { columns: { fullName: true, username: true } },
					},
				});
			} catch (qErr) {
				console.error(
					"Drizzle Query API failed, falling back to select:",
					qErr,
				);
				const results = await db
					.select()
					.from(departureAssessments)
					.where(eq(departureAssessments.studentId, id))
					.limit(1);
				assessment = results[0] || null;
			}

			return {
				success: true,
				data: { student, assessment: assessment ?? null },
			};
		} catch (error: any) {
			console.error("GET departure-assessment error:", error);
			set.status = 500;
			return {
				success: false,
				message: error.message || "Internal Server Error",
			};
		}
	})

	// PATCH /students/:id/departure-assessment — simpan/update nilai & catatan
	.patch(
		"/:id/departure-assessment",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const { score, notes } = body;

			// Nilai bilangan bulat 0-100 (kolomnya integer; desimal dulu membuat error 500)
			if (score !== null && score !== undefined) {
				if (!Number.isInteger(score) || score < 0 || score > 100) {
					set.status = 400;
					return {
						success: false,
						message: "Nilai harus bilangan bulat antara 0-100",
					};
				}
			}

			const existing = await db.query.departureAssessments.findFirst({
				where: eq(departureAssessments.studentId, id),
			});

			const newStatus = computeStatus(
				score !== undefined ? score : existing?.score,
				existing?.resultFileUrl,
			);

			if (existing) {
				await db
					.update(departureAssessments)
					.set({
						...(score !== undefined && { score }),
						...(notes !== undefined && { notes }),
						status: newStatus,
						assessedBy: user.id,
						assessedAt: new Date(),
						updatedAt: new Date(),
					})
					.where(eq(departureAssessments.studentId, id));
			} else {
				await db.insert(departureAssessments).values({
					studentId: id,
					score: score ?? null,
					notes: notes ?? null,
					status: newStatus,
					assessedBy: user.id,
					assessedAt: new Date(),
				});
			}

			const updated = await db.query.departureAssessments.findFirst({
				where: eq(departureAssessments.studentId, id),
				with: {
					assessedByUser: { columns: { fullName: true } },
				},
			});

			const prevScore = existing?.score ?? null;
			const nextScore = updated?.score ?? null;
			if (
				prevScore !== nextScore ||
				(notes !== undefined && notes !== existing?.notes)
			) {
				await recordGradeAudit({
					user,
					studentId: id,
					panel: "akademik",
					action: "DEPARTURE_ASSESSMENT_UPDATED",
					entity: "departure_assessment",
					entityId: id,
					targetLabel: "Nilai Assessment Keberangkatan",
					beforeData: {
						score: prevScore,
						notes: existing?.notes ?? null,
						status: existing?.status ?? null,
					},
					afterData: {
						score: nextScore,
						notes: updated?.notes ?? null,
						status: updated?.status ?? newStatus,
					},
					reason: notes ?? null,
					summary: `Memperbarui nilai assessment keberangkatan${prevScore !== nextScore ? ` (${prevScore ?? "-"} → ${nextScore ?? "-"})` : ""}`,
					request: context.request,
				});
			}

			return { success: true, data: updated };
		},
		{
			body: t.Object({
				score: t.Optional(t.Nullable(t.Number())),
				notes: t.Optional(t.Nullable(t.String())),
			}),
		},
	)

	// POST /students/:id/departure-assessment/upload — upload PDF hasil assessment
	.post(
		"/:id/departure-assessment/upload",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const file = body.file as File;

			if (!file || file.size === 0) {
				set.status = 400;
				return { success: false, message: "File tidak ditemukan" };
			}

			const ext = extname(file.name).toLowerCase();
			if (ext !== ".pdf" && file.type !== "application/pdf") {
				set.status = 400;
				return { success: false, message: "Hanya file PDF yang diizinkan" };
			}

			const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
			if (file.size > MAX_FILE_SIZE) {
				set.status = 400;
				return { success: false, message: "Ukuran file maksimal 10MB" };
			}

			// Hapus file lama jika ada (baik FileService maupun legacy uploads/)
			const existing = await db.query.departureAssessments.findFirst({
				where: eq(departureAssessments.studentId, id),
			});

			if (existing?.resultFileUrl) {
				const match = existing.resultFileUrl.match(
					/\/files\/([A-Za-z0-9]+)\/download/,
				);
				if (match?.[1]) {
					try {
						await fileService.deleteFile(match[1]);
					} catch {
						// File lama mungkin sudah terhapus, lanjutkan
					}
				} else {
					try {
						const legacyBase = resolve(resolveLegacyUploadsPath());
						const oldPath = resolve(legacyBase, existing.resultFileUrl);
						if (oldPath.startsWith(legacyBase)) {
							await unlink(oldPath);
						}
					} catch (_) {
						// File lama mungkin tidak ada, lanjutkan
					}
				}
			}

			// Simpan file baru lewat FileService agar terindeks & ikut di-backup
			let relativeUrl: string;
			try {
				const uploadResult = await fileService.uploadFile({
					file,
					studentId: id,
					category: "academic",
					panel: "akademik",
					documentKey: "departure_assessment",
					uploadedBy: user.id,
				});
				relativeUrl = `/files/${uploadResult.id}/download`;
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			const newStatus = computeStatus(existing?.score, relativeUrl);

			if (existing) {
				await db
					.update(departureAssessments)
					.set({
						resultFileUrl: relativeUrl,
						resultFileName: file.name,
						resultFileSize: file.size,
						status: newStatus,
						assessedBy: user.id,
						assessedAt: new Date(),
						updatedAt: new Date(),
					})
					.where(eq(departureAssessments.studentId, id));
			} else {
				await db.insert(departureAssessments).values({
					studentId: id,
					resultFileUrl: relativeUrl,
					resultFileName: file.name,
					resultFileSize: file.size,
					status: newStatus,
					assessedBy: user.id,
					assessedAt: new Date(),
				});
			}

			const updated = await db.query.departureAssessments.findFirst({
				where: eq(departureAssessments.studentId, id),
				with: { assessedByUser: { columns: { fullName: true } } },
			});

			await recordFileAudit({
				user,
				studentId: id,
				panel: "akademik",
				action: "DOCUMENT_UPLOADED",
				entity: "departure_assessment",
				entityId: id,
				targetLabel: `PDF Assessment Keberangkatan — ${file.name}`,
				beforeData: existing?.resultFileUrl
					? {
							resultFileUrl: existing.resultFileUrl,
							resultFileName: existing.resultFileName,
						}
					: null,
				afterData: {
					resultFileUrl: relativeUrl,
					resultFileName: file.name,
					resultFileSize: file.size,
				},
				summary: `Mengunggah PDF hasil assessment keberangkatan "${file.name}"`,
				request: context.request,
			});

			return { success: true, data: updated };
		},
		{
			body: t.Object({ file: t.File() }),
		},
	)

	// GET /students/:id/departure-assessment/file-view — serve PDF untuk iframe viewer
	.get("/:id/departure-assessment/file-view", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return "Unauthorized";
		}

		const id = Number(params.id);
		if (Number.isNaN(id)) {
			set.status = 400;
			return "ID tidak valid";
		}

		const assessment = await db.query.departureAssessments.findFirst({
			where: eq(departureAssessments.studentId, id),
		});

		if (!assessment?.resultFileUrl) {
			set.status = 404;
			return "File tidak ditemukan";
		}

		const fileMatch = assessment.resultFileUrl.match(
			/\/files\/([A-Za-z0-9]+)\/download/,
		);
		if (fileMatch?.[1]) {
			const record = await fileService.getFileMetadata(fileMatch[1]);
			if (!record) {
				set.status = 404;
				return "File metadata tidak ditemukan";
			}
			const file = Bun.file(fileService.getAbsolutePath(record.storagePath));
			if (!(await file.exists())) {
				set.status = 404;
				return "File fisik tidak ditemukan";
			}
			set.headers["Content-Type"] = record.mimeType || "application/pdf";
			set.headers["Content-Disposition"] =
				`inline; filename="${encodeURIComponent(record.originalName)}"`;
			return file;
		}

		const legacyBase = resolve(resolveLegacyUploadsPath());
		const filePath = resolve(legacyBase, assessment.resultFileUrl);
		if (!filePath.startsWith(legacyBase)) {
			set.status = 400;
			return "Path file tidak valid";
		}
		const file = Bun.file(filePath);

		if (!(await file.exists())) {
			set.status = 404;
			return "File fisik tidak ditemukan";
		}

		return file;
	})

	// DELETE /students/:id/departure-assessment/file — hapus file PDF
	.delete("/:id/departure-assessment/file", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const id = Number(params.id);

		const existing = await db.query.departureAssessments.findFirst({
			where: eq(departureAssessments.studentId, id),
		});

		if (!existing?.resultFileUrl) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		const fileMatch = existing.resultFileUrl.match(
			/\/files\/([A-Za-z0-9]+)\/download/,
		);
		if (fileMatch?.[1]) {
			try {
				await fileService.deleteFile(fileMatch[1]);
			} catch (_) {
				// lanjutkan meski file fisik tidak ada
			}
		} else {
			try {
				const legacyBase = resolve(resolveLegacyUploadsPath());
				const filePath = resolve(legacyBase, existing.resultFileUrl);
				if (filePath.startsWith(legacyBase)) {
					await unlink(filePath);
				}
			} catch (_) {
				// lanjutkan meski file fisik tidak ada
			}
		}

		const newStatus = computeStatus(existing.score, null);

		await db
			.update(departureAssessments)
			.set({
				resultFileUrl: null,
				resultFileName: null,
				resultFileSize: null,
				status: newStatus,
				updatedAt: new Date(),
			})
			.where(eq(departureAssessments.studentId, id));

		await recordFileAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "DOCUMENT_DELETED",
			entity: "departure_assessment",
			entityId: id,
			targetLabel: `PDF Assessment Keberangkatan — ${existing.resultFileName || existing.resultFileUrl}`,
			beforeData: {
				resultFileUrl: existing.resultFileUrl,
				resultFileName: existing.resultFileName,
			},
			afterData: { resultFileUrl: null, status: newStatus },
			summary: `Menghapus PDF hasil assessment keberangkatan "${existing.resultFileName || existing.resultFileUrl}"`,
			request: context.request,
		});

		return { success: true, message: "File berhasil dihapus" };
	})

	// GET /students/:id/departure-assessment/notes — list catatan
	.get("/:id/departure-assessment/notes", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const id = Number(params.id);
		if (Number.isNaN(id)) {
			set.status = 400;
			return { success: false, message: "ID tidak valid" };
		}

		const assessment = await db.query.departureAssessments.findFirst({
			where: eq(departureAssessments.studentId, id),
		});

		if (!assessment) {
			return { success: true, data: [] };
		}

		const notes = await db.query.departureAssessmentNotes.findMany({
			where: eq(departureAssessmentNotes.assessmentId, assessment.id),
			with: {
				author: { columns: { fullName: true, username: true } },
			},
			orderBy: [desc(departureAssessmentNotes.createdAt)],
		});

		return { success: true, data: notes };
	})

	// POST /students/:id/departure-assessment/notes — tambah catatan
	.post(
		"/:id/departure-assessment/notes",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const { content } = body;

			if (!content?.trim()) {
				set.status = 400;
				return { success: false, message: "Konten catatan tidak boleh kosong" };
			}

			// Pastikan assessment ada, buat jika belum ada
			let assessment = await db.query.departureAssessments.findFirst({
				where: eq(departureAssessments.studentId, id),
			});

			if (!assessment) {
				const inserted = await db
					.insert(departureAssessments)
					.values({
						studentId: id,
						status: "belum_dimulai",
						assessedBy: user.id,
						assessedAt: new Date(),
					})
					.returning();
				assessment = inserted[0];
			}

			const inserted = await db
				.insert(departureAssessmentNotes)
				.values({
					assessmentId: assessment.id,
					content: content.trim(),
					createdBy: user.id,
				})
				.returning();

			await auditNote(
				context,
				id,
				"DEPARTURE_NOTE_CREATED",
				null,
				inserted[0].content,
				inserted[0].id,
			);

			const note = await db.query.departureAssessmentNotes.findFirst({
				where: eq(departureAssessmentNotes.id, inserted[0].id),
				with: {
					author: { columns: { fullName: true, username: true } },
				},
			});

			return { success: true, data: note };
		},
		{
			body: t.Object({
				content: t.String(),
			}),
		},
	)

	// PATCH /students/:id/departure-assessment/notes/:noteId — edit catatan
	.patch(
		"/:id/departure-assessment/notes/:noteId",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const noteId = Number(params.noteId);
			const { content } = body;

			if (!content?.trim()) {
				set.status = 400;
				return { success: false, message: "Konten catatan tidak boleh kosong" };
			}

			const existing = await findOwnNote(Number(params.id), noteId);

			if (!existing) {
				set.status = 404;
				return { success: false, message: "Catatan tidak ditemukan" };
			}

			await db
				.update(departureAssessmentNotes)
				.set({ content: content.trim(), updatedAt: new Date() })
				.where(eq(departureAssessmentNotes.id, noteId));
			if (existing.content !== content.trim()) {
				await auditNote(
					context,
					Number(params.id),
					"DEPARTURE_NOTE_UPDATED",
					existing.content,
					content.trim(),
					noteId,
				);
			}

			const updated = await db.query.departureAssessmentNotes.findFirst({
				where: eq(departureAssessmentNotes.id, noteId),
				with: {
					author: { columns: { fullName: true, username: true } },
				},
			});

			return { success: true, data: updated };
		},
		{
			body: t.Object({
				content: t.String(),
			}),
		},
	)

	// DELETE /students/:id/departure-assessment/notes/:noteId — hapus catatan
	.delete("/:id/departure-assessment/notes/:noteId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const noteId = Number(params.noteId);

		const existing = await findOwnNote(Number(params.id), noteId);

		if (!existing) {
			set.status = 404;
			return { success: false, message: "Catatan tidak ditemukan" };
		}

		await db
			.delete(departureAssessmentNotes)
			.where(eq(departureAssessmentNotes.id, noteId));
		// Isi catatan yang dihapus tetap tersimpan di audit trail
		await auditNote(
			context,
			Number(params.id),
			"DEPARTURE_NOTE_DELETED",
			existing.content,
			null,
			noteId,
		);

		return { success: true, message: "Catatan berhasil dihapus" };
	});
