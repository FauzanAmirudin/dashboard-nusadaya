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
	courses,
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
	overseasProgramChecklists,
	paData,
	paDocuments,
	paHafalanSessions,
	paInterviewLogs,
	paStudentNotes,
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
	getAcademicAccRequirements,
	getAcademicAccRequirementsBulk,
} from "../../lib/academic-acc-requirements";
import { beforeAccRevoke } from "../../lib/acc-revoke";
import {
	computeObjectDiff,
	recordFileAudit,
	recordGradeAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { recalculateInternshipStatus } from "../../lib/magang-sync";
import { hasRole } from "../../lib/permissions";
import { requireRole } from "../../middleware/rbac";
import { listCompletedSemesters } from "../../modules/academic/completed-semesters";
import { GradeCalculationService } from "../../modules/academic/grade-calculation.service";
import { fileService } from "../../modules/file/service/file.service";

export const academicRoutes = new Elysia()
	// AKD-143: 8 syarat ACC Akademik untuk satu mahasiswa
	.get("/:id/academic/acc-requirements", async ({ params, set }) => {
		const data = await getAcademicAccRequirements(Number(params.id));
		if (!data) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}
		return { success: true, data };
	})
	// AKD-146: syarat ACC Akademik banyak mahasiswa sekaligus (untuk tabel)
	.post(
		"/acc-requirements/batch",
		async ({ body }) => {
			const map = await getAcademicAccRequirementsBulk(
				body.studentIds.slice(0, 500),
			);
			return { success: true, data: Object.fromEntries(map) };
		},
		{ body: t.Object({ studentIds: t.Array(t.Number()) }) },
	)
	.get("/:id/academic", async ({ params }) => {
		const id = Number(params.id);
		const academic = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, id),
			with: {
				accBy: { columns: { fullName: true } },
			},
		});
		return { success: true, data: academic };
	})
	.patch(
		"/:id/academic",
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
			const updates = body as Record<string, any>;

			// utsPassed & uasPassed dihitung GradeCalculationService dari nilai ujian
			// sebenarnya. Dulu bisa dicentang manual sehingga gerbang ACC Akademik
			// bisa dilewati tanpa nilai.
			const autoFields = ["utsPassed", "uasPassed"];
			const manualAuto = autoFields.filter((f) => f in updates);
			if (manualAuto.length > 0) {
				set.status = 400;
				return {
					success: false,
					code: "AUTO_FIELD_READONLY",
					message: `Status ${manualAuto.join(" & ")} mengikuti nilai ujian dan tidak dapat diubah manual. Input nilai UTS/UAS pada mata kuliah terkait.`,
				};
			}

			const [current, overseasChecklist] = await Promise.all([
				db.query.academicData.findFirst({
					where: eq(academicData.studentId, id),
				}),
				db.query.overseasProgramChecklists.findFirst({
					where: eq(overseasProgramChecklists.studentId, id),
				}),
			]);

			const merged = { ...(current || {}), ...updates };

			let checked = 0;
			let totalRequired = 7;

			if (merged.pddiktiInput) checked++;
			if (merged.utsPassed) checked++;
			if (merged.uasPassed) checked++;
			if (merged.attitudeIndicator) checked++;
			if (merged.assignmentsCompleted) checked++;
			if (merged.academicCommunication) checked++;
			if (merged.assessmentCompleted) checked++;

			if (overseasChecklist && overseasChecklist.programType === "taiwan") {
				totalRequired += 12;
				if (overseasChecklist.pasFotoChecked) checked++;
				if (overseasChecklist.cvChecked) checked++;
				if (overseasChecklist.ktmChecked) checked++;
				if (overseasChecklist.khsChecked) checked++;
				if (overseasChecklist.sl21Checked) checked++;
				if (overseasChecklist.aktifChecked) checked++;
				if (overseasChecklist.gapYearChecked) checked++;
				if (overseasChecklist.pddiktiChecked) checked++;
				if (overseasChecklist.pribadiChecked) checked++;
				if (overseasChecklist.lolChecked) checked++;
				if (overseasChecklist.loaChecked) checked++;
				if (overseasChecklist.suhhanChecked) checked++;
			}

			let status: "ACC" | "AMAN" | "PROSES" | "BUTUH_PERHATIAN" =
				"BUTUH_PERHATIAN";
			if (merged.isAcc) status = "ACC";
			else if (checked === totalRequired) status = "AMAN";
			else if ((checked / totalRequired) * 100 > 30) status = "PROSES";

			const cleanUpdates: Record<string, any> = {
				...updates,
				status,
				updatedAt: new Date(),
			};

			// Centang lama "Terdaftar PDDIKTI" tetap sinkron dengan status PDDIKTI (AKD-035)
			if ("pddiktiInput" in updates) {
				if (updates.pddiktiInput) {
					cleanUpdates.pddiktiStatus = "terdaftar";
					cleanUpdates.pddiktiReported = true;
				} else if (current?.pddiktiStatus === "terdaftar") {
					cleanUpdates.pddiktiStatus = "menunggu";
					cleanUpdates.pddiktiReported = false;
				}
			}

			if (merged.isAcc && checked < totalRequired) {
				cleanUpdates.isAcc = false;
				cleanUpdates.accAt = null;
				cleanUpdates.accBy = null;
			}

			if (!current) {
				await db.insert(academicData).values({
					studentId: id,
					...cleanUpdates,
				});
			} else {
				await db
					.update(academicData)
					.set(cleanUpdates)
					.where(eq(academicData.studentId, id));
			}

			const academicWatchedKeys = [
				"pddiktiInput",
				"attitudeIndicator",
				"assignmentsCompleted",
				"academicCommunication",
				"assessmentCompleted",
				"status",
				"isAcc",
			];
			const diff = computeObjectDiff(
				current as unknown as Record<string, unknown>,
				{ ...(current || {}), ...cleanUpdates } as unknown as Record<
					string,
					unknown
				>,
				academicWatchedKeys.filter(
					(k) => k === "status" || k in updates || k in cleanUpdates,
				),
			);
			if (diff.changed) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "akademik",
					action: "ACADEMIC_INDICATOR_UPDATED",
					entity: "academic_data",
					entityId: id,
					targetLabel: "Indikator Kelulusan Panel Akademik",
					beforeData: diff.beforeData,
					afterData: diff.afterData,
					summary: `Memperbarui indikator kelulusan Akademik (${diff.changedKeys.join(", ")})`,
					request: context.request,
				});
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	.post("/:id/academic/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const id = Number(params.id);
		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		// Keadaan sebelum ACC, untuk audit trail
		const current = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, id),
		});

		// AKD-143/145: satu aturan 8 syarat ACC Akademik (sama dengan semua halaman)
		const requirements = await getAcademicAccRequirements(id);
		if (!requirements?.allMet) {
			set.status = 400;
			return {
				success: false,
				code: "ACC_REQUIREMENTS_NOT_MET",
				message: `Syarat ACC Akademik belum lengkap: ${(requirements?.missing || ["data mahasiswa tidak ditemukan"]).join(", ")}.`,
				missing: requirements?.missing ?? [],
			};
		}

		await db
			.update(academicData)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
				status: "ACC",
			})
			.where(eq(academicData.studentId, id));

		try {
			await GradeCalculationService.syncKhsToMagang(id, user.id);
			await recalculateInternshipStatus(id);
		} catch (err) {
			console.warn("[Academic ACC] Auto-sync to Magang warning:", err);
		}

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "ACADEMIC_ACC_GRANTED",
			entity: "academic_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel Akademik",
			beforeData: {
				isAcc: Boolean(current?.isAcc),
				status: current?.status ?? null,
			},
			afterData: { isAcc: true, status: "ACC" },
			summary: "Memberikan ACC kelulusan akademik mahasiswa",
			request: context.request,
		});

		return { success: true };
	})
	.delete("/:id/academic/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = Number(params.id);
		const revoked = await beforeAccRevoke({
			studentId: id,
			panel: "akademik",
			user,
			reason: ((context as any).query?.alasan ?? "") as string,
		});
		if (revoked) {
			set.status = revoked.status;
			return { success: false, message: revoked.message };
		}

		const current = await db.query.academicData.findFirst({
			where: eq(academicData.studentId, id),
		});
		let checked = 0;
		const totalRequired = 7;
		if (current) {
			if (current.pddiktiInput) checked++;
			if (current.utsPassed) checked++;
			if (current.uasPassed) checked++;
			if (current.attitudeIndicator) checked++;
			if (current.assignmentsCompleted) checked++;
			if (current.academicCommunication) checked++;
			if (current.assessmentCompleted) checked++;
		}
		const fallbackStatus =
			checked === totalRequired
				? "AMAN"
				: (checked / totalRequired) * 100 > 30
					? "PROSES"
					: "BUTUH_PERHATIAN";

		await db
			.update(academicData)
			.set({
				isAcc: false,
				accAt: null,
				accBy: null,
				status: fallbackStatus,
			})
			.where(eq(academicData.studentId, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "ACADEMIC_ACC_REVOKED",
			entity: "academic_data",
			entityId: id,
			targetLabel: "Persetujuan (ACC) Panel Akademik",
			beforeData: {
				isAcc: Boolean(current?.isAcc),
				status: current?.status ?? null,
			},
			afterData: { isAcc: false, status: fallbackStatus },
			summary: `Membatalkan ACC panel Akademik (status kembali menjadi ${fallbackStatus})`,
			request: context.request,
		});

		return { success: true };
	})
	.get("/:id/academic/documents", async ({ params }) => {
		const id = Number(params.id);
		const docs = await db.query.academicDocuments.findMany({
			where: eq(academicDocuments.studentId, id),
			orderBy: (t, { desc }) => [desc(t.uploadedAt)],
			with: {
				uploadedBy: { columns: { fullName: true } },
				verifiedBy: { columns: { fullName: true } },
			},
		});

		// Kelompokkan berdasarkan documentKey
		const grouped: Record<string, any[]> = {};
		for (const doc of docs) {
			if (!grouped[doc.documentKey]) grouped[doc.documentKey] = [];
			grouped[doc.documentKey].push(doc);
		}

		return { success: true, data: grouped };
	})
	.get("/:id/academic/documents/:docId/download", async ({ params, set }) => {
		const docId = Number(params.docId);
		const doc = await db.query.academicDocuments.findFirst({
			where: eq(academicDocuments.id, docId),
		});
		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}
		const file = Bun.file(doc.fileUrl);
		return new Response(file, {
			headers: {
				"Content-Type": doc.mimeType || "application/octet-stream",
				"Content-Disposition": `inline; filename="${doc.fileName}"`,
			},
		});
	})
	.patch("/:id/academic/documents/:docId/verify", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const prevDoc = await db.query.academicDocuments.findFirst({
			where: eq(academicDocuments.id, docId),
		});

		await db
			.update(academicDocuments)
			.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
			.where(eq(academicDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "akademik",
			action: "DOCUMENT_VERIFIED",
			entity: "academic_document",
			entityId: docId,
			targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (akademik${prevDoc?.documentKey ? ` / ${prevDoc.documentKey}` : ""})`,
			beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
			afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
			summary: `Memverifikasi berkas Akademik "${prevDoc?.fileName || `#${docId}`}"`,
			request: context.request,
		});

		return { success: true };
	})
	.delete("/:id/academic/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const doc = await db.query.academicDocuments.findFirst({
			where: eq(academicDocuments.id, docId),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db.delete(academicDocuments).where(eq(academicDocuments.id, docId));
		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "akademik",
			action: "DOCUMENT_DELETED",
			entity: "academic_document",
			entityId: docId,
			targetLabel: `${doc.fileName} (akademik / ${doc.documentKey})`,
			beforeData: {
				documentKey: doc.documentKey,
				fileName: doc.fileName,
				fileUrl: doc.fileUrl,
			},
			afterData: null,
			summary: `Menghapus berkas Akademik "${doc.fileName}" (${doc.documentKey})`,
			request: context.request,
		});
		return { success: true };
	})

	// --- DOSEN ROUTES ---
	.get("/:id/course-grades", async ({ params }) => {
		const id = Number(params.id);
		const grades = await db.query.courseGrades.findMany({
			where: eq(courseGrades.studentId, id),
			orderBy: (grades, { asc }) => [asc(grades.id)],
			with: {
				accBy: { columns: { fullName: true } },
				course: true, // Mengambil data relasi dari tabel courses
			},
		});

		// Map hasilnya agar kompatibel dengan frontend yang masih membaca courseCode dan courseName
		const mappedGrades = grades.map((g) => ({
			...g,
			courseCode: g.course?.code || g.courseCode,
			courseName: g.course?.name || g.courseName,
		}));

		return { success: true, data: mappedGrades };
	})
	.post(
		"/:id/course-grades",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			if (!hasRole(user, "dosen", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const id = Number(params.id);
			const input = body as {
				courseCode: string;
				courseName: string;
				dosenId: number;
				hasKwu?: boolean;
			};

			// Cari courseId jika ada di master courses
			const matchingCourse = await db.query.courses.findFirst({
				where: eq(courses.code, input.courseCode),
			});

			// Satu baris per (mahasiswa, kode MK, percobaan): tambah mata kuliah yang
			// sudah ada hanya memperbarui datanya, tidak membuat baris nilai ganda.
			await db
				.insert(courseGrades)
				.values({
					studentId: id,
					courseId: matchingCourse?.id || null, // Hubungkan dengan master course
					courseCode: input.courseCode,
					courseName: input.courseName,
					dosenId: input.dosenId,
					hasKwu: input.hasKwu ?? false,
				})
				.onConflictDoUpdate({
					target: [
						courseGrades.studentId,
						courseGrades.courseCode,
						courseGrades.attempt,
					],
					set: {
						courseId: matchingCourse?.id || null,
						courseName: input.courseName,
						dosenId: input.dosenId,
						hasKwu: input.hasKwu ?? false,
						updatedAt: new Date(),
					},
				});

			await recordGradeAudit({
				user,
				studentId: id,
				action: "COURSE_GRADE_ASSIGNED",
				entity: "course_grade",
				entityId: id,
				targetLabel: `${input.courseCode} — ${input.courseName}`,
				afterData: {
					courseCode: input.courseCode,
					courseName: input.courseName,
					dosenId: input.dosenId,
					hasKwu: input.hasKwu ?? false,
				},
				summary: `Menambahkan/memperbarui mata kuliah nilai ${input.courseCode} (${input.courseName})`,
				request: context.request,
			});

			return { success: true };
		},
		{
			body: t.Object({
				courseCode: t.String(),
				courseName: t.String(),
				dosenId: t.Number(),
				hasKwu: t.Optional(t.Boolean()),
			}),
		},
	)
	.delete("/:id/course-grades/:courseId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (user?.role !== "superadmin" && user?.role !== "akademik") {
			set.status = 403;
			return {
				success: false,
				message: "Forbidden: Hanya Superadmin yang bisa menghapus MK",
			};
		}

		const courseId = Number(params.courseId);
		const prevCourse = await db.query.courseGrades.findFirst({
			where: eq(courseGrades.id, courseId),
		});
		await db.delete(courseGrades).where(eq(courseGrades.id, courseId));

		if (prevCourse) {
			await recordGradeAudit({
				user,
				studentId: prevCourse.studentId,
				action: "COURSE_GRADE_DELETED",
				entity: "course_grade",
				entityId: courseId,
				targetLabel: `${prevCourse.courseCode} — ${prevCourse.courseName}`,
				beforeData: {
					courseCode: prevCourse.courseCode,
					courseName: prevCourse.courseName,
					practicalScore: prevCourse.practicalScore,
					theoryScore: prevCourse.theoryScore,
					utsScore: prevCourse.utsScore,
					uasScore: prevCourse.uasScore,
					finalScore: prevCourse.finalScore,
					grade: prevCourse.grade,
				},
				afterData: null,
				summary: `Menghapus entri nilai mata kuliah ${prevCourse.courseCode} (${prevCourse.courseName})`,
				request: context.request,
			});
		}

		return { success: true };
	})
	.patch(
		"/:id/course-grades/:courseId",
		async (context) => {
			const { params, body, set } = context;
			const id = Number(params.id);
			const courseId = Number(params.courseId);
			const user = (context as any).user;
			const updates = body as Record<string, any>;

			if (!user) {
				set.status = 401;
				return { success: false, message: "Unauthorized" };
			}

			const current = await db.query.courseGrades.findFirst({
				where: eq(courseGrades.id, courseId),
			});

			if (!current) {
				set.status = 404;
				return { success: false, message: "Course not found" };
			}

			// Only superadmin, akademik, or the assigned dosen can edit
			if (!hasRole(user, "akademik") && current.dosenId !== user.id) {
				set.status = 403;
				return {
					success: false,
					message: "Forbidden: Not assigned to this course",
				};
			}

			// AKD-161: nilai semester yang sudah dikunci tidak bisa diubah
			if (current.isLocked) {
				set.status = 403;
				return {
					success: false,
					code: "GRADE_LOCKED",
					message:
						"Nilai semester ini sudah terkunci. Minta Bagian Akademik membuka kunci sementara.",
				};
			}

			// Hanya komponen nilai mentah yang boleh diubah dari sini; huruf, IPS
			// & IPK dihitung ulang oleh satu mesin nilai (AKD-121).
			const EDITABLE = [
				"theoryScore",
				"practicalScore",
				"utsScore",
				"uasScore",
				"kwuScore",
				"hasKwu",
				"attitudeNote",
				"attendancePresent",
				"notes",
				"remedialScore",
				"lecturerSemesterNote",
			];
			const cleanUpdates: Record<string, unknown> = { updatedAt: new Date() };
			for (const key of EDITABLE) {
				if (key in updates) cleanUpdates[key] = updates[key];
			}
			// Remedial hanya untuk C-, D, E (AKD-125)
			if (
				"remedialScore" in cleanUpdates &&
				cleanUpdates.remedialScore !== null &&
				!["C-", "D", "E"].includes(current.grade || "")
			) {
				set.status = 400;
				return {
					success: false,
					message:
						"Nilai remedial hanya untuk mata kuliah dengan nilai C-, D, atau E.",
				};
			}

			await db
				.update(courseGrades)
				.set(cleanUpdates)
				.where(eq(courseGrades.id, courseId));

			await GradeCalculationService.calculateStudentGrades(
				id,
				current.semester ?? undefined,
			);

			const finalGradeRow = await db.query.courseGrades.findFirst({
				where: eq(courseGrades.id, courseId),
			});
			const gradeDiff = computeObjectDiff(
				current as unknown as Record<string, unknown>,
				(finalGradeRow || cleanUpdates) as unknown as Record<string, unknown>,
				[
					"practicalScore",
					"theoryScore",
					"kwuScore",
					"utsScore",
					"uasScore",
					"finalScore",
					"grade",
					"status",
					"attitudeNote",
					"attendancePresent",
					"attendanceRate",
					"entrepreneurScore",
				],
			);
			if (gradeDiff.changed) {
				await recordGradeAudit({
					user,
					studentId: id,
					action: "COURSE_GRADE_UPDATED",
					entity: "course_grade",
					entityId: courseId,
					targetLabel: `${current.courseCode} — ${current.courseName}`,
					beforeData: gradeDiff.beforeData,
					afterData: gradeDiff.afterData,
					summary: `Mengubah nilai MK ${current.courseCode} (${current.courseName}): ${gradeDiff.changedKeys.join(", ")}`,
					request: context.request,
				});
			}

			return { success: true };
		},
		{
			body: t.Record(t.String(), t.Any()),
		},
	)
	.post("/:id/course-grades/:courseId/acc", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const courseId = Number(params.courseId);

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const current = await db.query.courseGrades.findFirst({
			where: eq(courseGrades.id, courseId),
		});

		if (!current) {
			set.status = 404;
			return { success: false, message: "Course not found" };
		}

		if (!hasRole(user, "akademik") && current.dosenId !== user.id) {
			set.status = 403;
			return {
				success: false,
				message: "Forbidden: Not assigned to this course",
			};
		}

		await db
			.update(courseGrades)
			.set({
				isAcc: true,
				accAt: new Date(),
				accBy: user.id,
			})
			.where(eq(courseGrades.id, courseId));

		await recordGraduationStatusAudit({
			user,
			studentId: current.studentId,
			panel: "akademik",
			action: "COURSE_GRADE_ACC_GRANTED",
			entity: "course_grade",
			entityId: courseId,
			targetLabel: `ACC MK ${current.courseCode} — ${current.courseName}`,
			beforeData: { isAcc: Boolean(current.isAcc), grade: current.grade },
			afterData: { isAcc: true, grade: current.grade },
			summary: `Menyetujui (ACC) nilai akhir MK ${current.courseCode} (${current.courseName})`,
			request: context.request,
		});

		return { success: true };
	})
	.post("/:id/course-grades/:courseId/unlock", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		const courseId = Number(params.courseId);

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return {
				success: false,
				message: "Only Superadmin or Akademik can unlock courses",
			};
		}

		const current = await db.query.courseGrades.findFirst({
			where: eq(courseGrades.id, courseId),
		});

		if (!current) {
			set.status = 404;
			return { success: false, message: "Course not found" };
		}

		await db
			.update(courseGrades)
			.set({
				isAcc: false,
				accAt: null,
				accBy: null,
			})
			.where(eq(courseGrades.id, courseId));

		await recordGraduationStatusAudit({
			user,
			studentId: current.studentId,
			panel: "akademik",
			action: "COURSE_GRADE_UNLOCKED",
			entity: "course_grade",
			entityId: courseId,
			targetLabel: `Buka Kunci MK ${current.courseCode} — ${current.courseName}`,
			beforeData: { isAcc: Boolean(current.isAcc), grade: current.grade },
			afterData: { isAcc: false, grade: current.grade },
			summary: `Membuka kunci (Unlock) nilai MK ${current.courseCode} (${current.courseName})`,
			request: context.request,
		});

		return { success: true };
	})
	.post("/:id/course-grades/:courseId/upload/:documentKey", async (context) => {
		const { params, request, set } = context;
		const user = (context as any).user;

		if (!user) {
			set.status = 401;
			return { success: false, message: "Unauthorized" };
		}

		const id = Number(params.id);
		const courseId = Number(params.courseId);
		const documentKey = params.documentKey;

		const allowedKeys = [
			"attendance_proof",
			"grade_card",
			"dispensation",
			"product_photo",
		];
		if (!allowedKeys.includes(documentKey)) {
			set.status = 400;
			return { success: false, message: "Document key tidak valid" };
		}

		const formData = await request.formData();
		const file = formData.get("file") as File | null;

		if (!file) {
			set.status = 400;
			return { success: false, message: "File tidak ditemukan" };
		}

		const MAX_SIZE = 10 * 1024 * 1024;
		const allowedTypes = [
			"application/pdf",
			"image/jpeg",
			"image/png",
			"application/zip",
		];

		if (file.size > MAX_SIZE) {
			set.status = 400;
			return { success: false, message: "File terlalu besar (maks 10MB)" };
		}

		if (!allowedTypes.includes(file.type)) {
			set.status = 400;
			return { success: false, message: "Tipe file tidak diizinkan" };
		}

		// Upload via FileService
		let filePath: string;
		try {
			const uploadResult = await fileService.uploadFile({
				file,
				studentId: id,
				category: "academic",
				panel: "akademik",
				documentKey,
				uploadedBy: user.id,
			});
			filePath = `/files/${uploadResult.id}/download`;
		} catch (err) {
			const error = err as Error;
			set.status = 400;
			return { success: false, message: error.message };
		}

		await db.insert(courseGradeDocuments).values({
			studentId: id,
			courseGradeId: courseId,
			documentKey,
			fileName: file.name,
			fileUrl: filePath,
			fileSize: file.size,
			mimeType: file.type,
			uploadedBy: user.id,
		});

		if (documentKey === "product_photo") {
			await db
				.update(courseGrades)
				.set({ productPhotoUrl: filePath })
				.where(eq(courseGrades.id, courseId));
		}

		await recordFileAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "DOCUMENT_UPLOADED",
			entity: "course_grade_document",
			entityId: courseId,
			targetLabel: `${file.name} (MK #${courseId} / ${documentKey})`,
			afterData: {
				courseGradeId: courseId,
				documentKey,
				fileName: file.name,
				fileUrl: filePath,
				fileSize: file.size,
			},
			summary: `Mengunggah berkas nilai MK "${file.name}" (${documentKey})`,
			request: context.request,
		});

		return {
			success: true,
			message: "File berhasil diunggah",
			fileUrl: filePath,
		};
	})
	.get("/:id/course-grades/:courseId/documents", async ({ params }) => {
		const courseId = Number(params.courseId);
		const docs = await db.query.courseGradeDocuments.findMany({
			where: eq(courseGradeDocuments.courseGradeId, courseId),
			orderBy: (t, { desc }) => [desc(t.uploadedAt)],
			with: {
				uploadedBy: { columns: { fullName: true } },
				verifiedBy: { columns: { fullName: true } },
			},
		});

		const grouped: Record<string, any[]> = {};
		for (const doc of docs) {
			if (!grouped[doc.documentKey]) grouped[doc.documentKey] = [];
			grouped[doc.documentKey].push(doc);
		}

		return { success: true, data: grouped };
	})
	.get(
		"/:id/course-grades/:courseId/documents/:docId/download",
		async ({ params, set }) => {
			const docId = Number(params.docId);
			const doc = await db.query.courseGradeDocuments.findFirst({
				where: eq(courseGradeDocuments.id, docId),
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
		},
	)
	.patch(
		"/:id/course-grades/:courseId/documents/:docId/verify",
		async (context) => {
			const { params, set } = context;
			const user = (context as any).user;

			if (!hasRole(user, "dosen", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const docId = Number(params.docId);
			const prevDoc = await db.query.courseGradeDocuments.findFirst({
				where: eq(courseGradeDocuments.id, docId),
			});

			await db
				.update(courseGradeDocuments)
				.set({ isVerified: true, verifiedAt: new Date(), verifiedBy: user.id })
				.where(eq(courseGradeDocuments.id, docId));

			await recordFileAudit({
				user,
				studentId: Number(params.id),
				panel: "akademik",
				action: "DOCUMENT_VERIFIED",
				entity: "course_grade_document",
				entityId: docId,
				targetLabel: `${prevDoc?.fileName || `Doc #${docId}`} (course_grade / ${prevDoc?.documentKey || "-"})`,
				beforeData: { isVerified: Boolean(prevDoc?.isVerified) },
				afterData: { isVerified: true, documentKey: prevDoc?.documentKey },
				summary: `Memverifikasi berkas MK "${prevDoc?.fileName || `#${docId}`}"`,
				request: context.request,
			});

			return { success: true };
		},
	)
	.delete("/:id/course-grades/:courseId/documents/:docId", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;

		if (!hasRole(user, "dosen", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const docId = Number(params.docId);
		const doc = await db.query.courseGradeDocuments.findFirst({
			where: eq(courseGradeDocuments.id, docId),
		});

		if (!doc) {
			set.status = 404;
			return { success: false, message: "File tidak ditemukan" };
		}

		await db
			.delete(courseGradeDocuments)
			.where(eq(courseGradeDocuments.id, docId));

		await recordFileAudit({
			user,
			studentId: Number(params.id),
			panel: "akademik",
			action: "DOCUMENT_DELETED",
			entity: "course_grade_document",
			entityId: docId,
			targetLabel: `${doc.fileName} (course_grade / ${doc.documentKey})`,
			beforeData: {
				documentKey: doc.documentKey,
				fileName: doc.fileName,
				fileUrl: doc.fileUrl,
			},
			afterData: null,
			summary: `Menghapus berkas MK "${doc.fileName}" (${doc.documentKey})`,
			request: context.request,
		});

		return { success: true };
	})
	.get("/:id/attitude-logs", async ({ params }) => {
		const id = Number(params.id);
		const logs = await db.query.academicAttitudeLogs.findMany({
			where: eq(academicAttitudeLogs.studentId, id),
			with: { dosenId: { columns: { fullName: true } } },
			orderBy: (t, { desc }) => [desc(t.date)],
		});
		return { success: true, data: logs };
	})
	.post(
		"/:id/attitude-logs",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "dosen", "akademik")) {
				set.status = 403;
				return {
					success: false,
					message: "Only dosen or superadmin can post attitude logs",
				};
			}
			const input = body as any;
			await db.insert(academicAttitudeLogs).values({
				studentId: Number(params.id),
				courseGradeId: Number(input.courseGradeId),
				dosenId: user.id,
				disciplineScore: Number(input.disciplineScore),
				activenessScore: Number(input.activenessScore),
				date: new Date(input.date),
				notes: input.notes,
			});
			await recordGradeAudit({
				user,
				studentId: Number(params.id),
				action: "ATTITUDE_SCORE_RECORDED",
				entity: "academic_attitude_log",
				entityId: Number(input.courseGradeId),
				targetLabel: `Nilai Sikap MK #${input.courseGradeId}`,
				afterData: {
					courseGradeId: Number(input.courseGradeId),
					disciplineScore: Number(input.disciplineScore),
					activenessScore: Number(input.activenessScore),
					notes: input.notes ?? null,
				},
				summary: `Mencatat nilai sikap (Disiplin: ${input.disciplineScore}, Keaktifan: ${input.activenessScore})`,
				request: context.request,
			});
			return { success: true };
		},
		{
			body: t.Object({
				courseGradeId: t.Any(),
				disciplineScore: t.Any(),
				activenessScore: t.Any(),
				date: t.Any(),
				notes: t.Optional(t.Any()),
			}),
		},
	)
	.get("/:id/entrepreneurship", async ({ params }) => {
		const id = Number(params.id);
		const logs = await db.query.entrepreneurshipRecords.findMany({
			where: eq(entrepreneurshipRecords.studentId, id),
			orderBy: (t, { desc }) => [desc(t.weekDate)],
		});
		return { success: true, data: logs };
	})
	.post(
		"/:id/entrepreneurship",
		async (context) => {
			const { params, body, set } = context;
			const input = body as any;

			// Auto calculate profit sharing (simplified logic as per UI plan)
			const revenue = Number(input.revenueTotal || 0);
			const share = Math.floor(revenue / 3);

			await db.insert(entrepreneurshipRecords).values({
				studentId: Number(params.id),
				courseGradeId: Number(input.courseGradeId),
				businessType: input.businessType,
				productionQty: Number(input.productionQty),
				revenueTotal: revenue,
				profitSharingStudent: share,
				profitSharingDosen: share,
				profitSharingLembaga: share,
				weekDate: new Date(input.weekDate),
				notes: input.notes,
			});

			// Calculate total kwu score for course grade
			const records = await db.query.entrepreneurshipRecords.findMany({
				where: eq(entrepreneurshipRecords.courseGradeId, input.courseGradeId),
			});

			// Sum up total revenue for the PKWU score
			const totalRevenue = records.reduce(
				(sum, r) => sum + (r.revenueTotal || 0),
				0,
			);

			await db
				.update(courseGrades)
				.set({ entrepreneurScore: totalRevenue })
				.where(eq(courseGrades.id, input.courseGradeId));

			return { success: true };
		},
		{
			body: t.Object({
				courseGradeId: t.Any(),
				businessType: t.Any(),
				productionQty: t.Any(),
				revenueTotal: t.Any(),
				weekDate: t.Any(),
				notes: t.Optional(t.Any()),
			}),
		},
	)
	.get("/:id/weekly-events", async ({ params }) => {
		const id = Number(params.id);
		const logs = await db.query.weeklyEvents.findMany({
			where: eq(weeklyEvents.studentId, id),
			orderBy: (t, { desc }) => [desc(t.eventDate)],
		});
		return { success: true, data: logs };
	})
	.post(
		"/:id/weekly-events",
		async (context) => {
			const { params, body } = context;
			const input = body as any;
			await db.insert(weeklyEvents).values({
				studentId: Number(params.id),
				eventType: input.eventType,
				eventDate: new Date(input.eventDate),
				description: input.description,
				documentUrl: input.documentUrl,
			});
			return { success: true };
		},
		{
			body: t.Object({
				eventType: t.Any(),
				eventDate: t.Any(),
				description: t.Optional(t.Any()),
				documentUrl: t.Optional(t.Any()),
			}),
		},
	)

	// Semester yang tampil di tab Nilai: KRS sudah diambil & nilai lengkap
	.get("/:id/academic/semesters", async ({ params }) => {
		const data = await listCompletedSemesters(Number(params.id));
		return { success: true, data };
	})

	// AKD-06: 1. Detail KHS & Rincian Komponen Nilai Otomatis
	.get("/:id/academic/khs", async ({ params, query, set }) => {
		try {
			const id = Number(params.id);
			const semester = (query as any)?.semester
				? Number((query as any).semester)
				: 1;
			const summary = await GradeCalculationService.calculateStudentGrades(
				id,
				semester,
			);
			return { success: true, data: summary };
		} catch (err: any) {
			set.status = 500;
			return { success: false, message: err.message || "Gagal memuat KHS" };
		}
	})

	// AKD-06: 1a. Download / Redirect Cetak KHS PDF Resmi
	.get("/:id/academic/khs/download", async ({ params, query, set }) => {
		const id = Number(params.id);
		const semester = (query as any)?.semester || 1;
		const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
		set.redirect = `${frontendUrl}/dashboard/students/${id}/khs?semester=${semester}&autoPrint=true`;
	})
	// AKD-06: 1b. Transkrip Nilai Kumulatif Keseluruhan Masa Studi Mahasiswa
	.get("/:id/academic/transcript", async ({ params, set }) => {
		try {
			const id = Number(params.id);
			const transcript =
				await GradeCalculationService.calculateStudentTranscript(id);
			return { success: true, data: transcript };
		} catch (err: any) {
			set.status = 500;
			return {
				success: false,
				message: err.message || "Gagal memuat transkrip nilai",
			};
		}
	})

	// AKD-06: 1c. Download / Redirect Cetak Transkrip Nilai PDF Resmi
	.get("/:id/academic/transcript/download", async ({ params, set }) => {
		const id = Number(params.id);
		const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
		set.redirect = `${frontendUrl}/dashboard/students/${id}/transkrip?autoPrint=true`;
	})
	// AKD-06: 2. Pemicu Kalkulasi Ulang Nilai Mahasiswa
	.post(
		"/:id/academic/calculate-grades",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			// Kalkulasi ulang nilai hanya oleh tim Akademik (temuan PR #4)
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			try {
				const id = Number(params.id);
				const semester = (body as any)?.semester
					? Number((body as any).semester)
					: 1;
				const summary = await GradeCalculationService.calculateStudentGrades(
					id,
					semester,
				);
				if (user) {
					await recordGradeAudit({
						user,
						studentId: id,
						action: "CALCULATE_GRADES",
						entity: "academic_data",
						entityId: id,
						targetLabel: `Kalkulasi Nilai Semester ${semester}`,
						afterData: {
							semester,
							gpaDisplay: summary.gpaDisplay,
							totalSksPassed: summary.totalSksPassed,
							utsStatus: summary.utsStatus,
							uasStatus: summary.uasStatus,
						},
						summary: `Menjalankan kalkulasi nilai Semester ${semester} (IPK ${summary.gpaDisplay}, UTS ${summary.utsStatus}, UAS ${summary.uasStatus})`,
						request: context.request,
					});
				}
				return {
					success: true,
					message: `Kalkulasi nilai otomatis berhasil! IPK: ${summary.gpaDisplay}, SKS Lulus: ${summary.totalSksPassed}`,
					data: summary,
				};
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: err.message || "Gagal menghitung nilai",
				};
			}
		},
		{
			body: t.Optional(
				t.Object({
					semester: t.Optional(t.Any()),
				}),
			),
		},
	)

	// AKD-06: 3. Penerbitan KHS Resmi Ber-nomor Dokumen
	.post(
		"/:id/academic/publish-khs",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			try {
				const id = Number(params.id);
				const semester = (body as any)?.semester
					? Number((body as any).semester)
					: 1;
				const result = await GradeCalculationService.publishKhsDocument(
					id,
					semester,
					user?.id,
				);
				return {
					success: true,
					message: `KHS resmi berhasil diterbitkan dengan nomor: ${result.documentNumber}`,
					data: result,
				};
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: err.message || "Gagal menerbitkan KHS",
				};
			}
		},
		{
			body: t.Optional(
				t.Object({
					semester: t.Optional(t.Any()),
				}),
			),
		},
	)

	// AKD-06: 4. Sinkronisasi KHS, KRS & Transkrip ke Modul Magang (Segmen 19)
	.post("/:id/academic/sync-to-magang", async (context) => {
		const { params, set } = context;
		const user = (context as any).user;
		if (!hasRole(user, "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		try {
			const id = Number(params.id);
			const result = await GradeCalculationService.syncKhsToMagang(
				id,
				user?.id,
			);
			return {
				success: true,
				message:
					"KHS & Transkrip berhasil disinkronkan ke modul Magang (Pra-Paspor otomatis terverifikasi)",
				data: result,
			};
		} catch (err: any) {
			set.status = 500;
			return {
				success: false,
				message: err.message || "Gagal sinkronisasi ke Magang",
			};
		}
	})

	// AKD-06: 5. Tandai Pelaporan Status Feeder PDDIKTI (Segmen 14)
	.post(
		"/:id/academic/pddikti-report",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			try {
				const id = Number(params.id);
				const { regNo, isReported = true } = (body as any) || {};
				const prevAcad = await db.query.academicData.findFirst({
					where: eq(academicData.studentId, id),
					columns: { pddiktiReported: true, pddiktiRegNo: true },
				});

				await db
					.update(academicData)
					.set({
						pddiktiInput: isReported,
						pddiktiReported: isReported,
						pddiktiReportedAt: isReported ? new Date() : null,
						pddiktiStatus: isReported ? "terdaftar" : "belum_diajukan",
						pddiktiRegNo: regNo || null,
						updatedAt: new Date(),
					})
					.where(eq(academicData.studentId, id));

				if (user) {
					await recordGraduationStatusAudit({
						user,
						studentId: id,
						panel: "akademik",
						action: "PDDIKTI_REPORT_UPDATED",
						entity: "academic_data",
						entityId: id,
						targetLabel: "Pelaporan Feeder PDDIKTI",
						beforeData: {
							pddiktiReported: Boolean(prevAcad?.pddiktiReported),
							pddiktiRegNo: prevAcad?.pddiktiRegNo ?? null,
						},
						afterData: {
							pddiktiReported: isReported,
							pddiktiRegNo: regNo || null,
						},
						summary: isReported
							? `Menandai mahasiswa telah dilaporkan ke PDDIKTI${regNo ? ` (No. Reg: ${regNo})` : ""}`
							: "Membatalkan status pelaporan PDDIKTI",
						request: context.request,
					});
				}

				await Promise.all([
					cacheDel(`cache:student:${id}`),
					cacheInvalidatePattern("cache:students:list:*"),
					cacheInvalidatePattern("cache:mahasiswa:*"),
				]);

				return {
					success: true,
					message: isReported
						? "Status mahasiswa berhasil ditandai telah dilaporkan ke PDDIKTI"
						: "Status pelaporan PDDIKTI dibatalkan",
				};
			} catch (err: any) {
				set.status = 500;
				return {
					success: false,
					message: err.message || "Gagal memproses status PDDIKTI",
				};
			}
		},
		{
			body: t.Optional(
				t.Object({
					isReported: t.Optional(t.Boolean()),
					regNo: t.Optional(t.String()),
				}),
			),
		},
	)

	// AKD-035/036: Catat status pendataan PDDIKTI secara manual oleh Akademik.
	// Alur: belum_diajukan → menunggu → terdaftar | ditolak → (perbaiki) menunggu
	.post(
		"/:id/academic/pddikti-status",
		async (context) => {
			const { params, body, set } = context;
			const user = (context as any).user;
			if (!hasRole(user, "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = Number(params.id);
			const { status, note, regNo } = body;
			if (status === "ditolak" && !note?.trim()) {
				set.status = 400;
				return {
					success: false,
					message: "Tulis alasan penolakan PDDIKTI agar data bisa diperbaiki.",
				};
			}
			const current = await db.query.academicData.findFirst({
				where: eq(academicData.studentId, id),
				columns: { id: true },
			});
			if (!current) {
				set.status = 404;
				return { success: false, message: "Data akademik tidak ditemukan" };
			}
			const isRegistered = status === "terdaftar";
			await db
				.update(academicData)
				.set({
					pddiktiStatus: status,
					pddiktiInput: isRegistered,
					pddiktiReported: isRegistered,
					pddiktiReportedAt: isRegistered ? new Date() : null,
					...(status === "menunggu" ? { pddiktiSubmittedAt: new Date() } : {}),
					pddiktiRejectionNote: status === "ditolak" ? note!.trim() : null,
					...(regNo !== undefined ? { pddiktiRegNo: regNo || null } : {}),
					updatedAt: new Date(),
				})
				.where(eq(academicData.studentId, id));

			await db.insert(auditLogs).values({
				userId: user.id,
				action: "PDDIKTI_STATUS_CHANGED",
				entity: "academic_data",
				entityId: id,
				details: { status, note: note || null },
			});
			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
			]);
			return { success: true, message: "Status PDDIKTI diperbarui" };
		},
		{
			body: t.Object({
				status: t.Union([
					t.Literal("belum_diajukan"),
					t.Literal("menunggu"),
					t.Literal("terdaftar"),
					t.Literal("ditolak"),
				]),
				note: t.Optional(t.String()),
				regNo: t.Optional(t.String()),
			}),
		},
	);
