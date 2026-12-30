import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import {
	academicAttitudeLogs,
	academicData,
	academicDocuments,
	academicKhsTranscripts,
	attendanceRecords,
	auditLogs,
	counselingLogs,
	courseEnrollments,
	courseGradeDocuments,
	courseGrades,
	courseMeetingAttendances,
	crmData,
	crmDocuments,
	crmLogs,
	departureAssessmentNotes,
	departureAssessments,
	entrepreneurshipRecords,
	feeShareRecipients,
	files,
	finalDecision,
	financeCustomFields,
	financeData,
	financeDocuments,
	financeSemesterInstallments,
	financeSemesters,
	financeTalanganInstallments,
	internalNotes,
	internshipData,
	internshipDocuments,
	internshipMonitoringSchedule,
	morningAssemblyRecords,
	odsAttendanceRecords,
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
	pmbFormResponses,
	pmbPaymentPlan,
	postInternshipDocs,
	pramagangAttendanceRecords,
	programFeeDefaults,
	selfieFraudFlags,
	studentFriendContacts,
	studentHealth,
	studentParents,
	students,
	users,
	vocabLogs,
	weeklyEvents,
} from "../../db/schema";
import {
	computeObjectDiff,
	recordAuditEvent,
	recordFileAudit,
	recordGraduationStatusAudit,
} from "../../lib/audit.service";
import {
	CACHE_TTL_DETAIL,
	cacheDel,
	cacheFetch,
	cacheInvalidatePattern,
} from "../../lib/cache";
import {
	academicYearFromCohort,
	cohortFromStartYear,
	isValidAcademicYear,
	startYearFromCohort,
} from "../../lib/cohort";
import { normalizeEmergencyContacts } from "../../lib/emergency-contacts";
import { redactInternshipFor } from "../../lib/internship-rules";
import { autoIssueStudentNim } from "../../lib/nim-helper";
import { hashPassword } from "../../lib/password.service";
import {
	getUserRoles,
	getValidUserId,
	hasRole,
	saringCatatanRahasia,
} from "../../lib/permissions";
import { notifyChange } from "../../lib/realtime";
import { denyStudentRead } from "../../lib/student-access";
import { checkWaitingStatusChange } from "../../lib/student-activation";
import { fileService } from "../../modules/file/service/file.service";
import {
	afterStudentCreated,
	createStudentPipeline,
	formatBirthDateToPassword,
} from "./create-student";
import { studentWriteRoutes } from "./create-update";
import { studentListRoutes } from "./list";

export {
	afterStudentCreated,
	createStudentPipeline,
	formatBirthDateToPassword,
};

export const coreRoutes = new Elysia()
	.use(studentListRoutes)
	.use(studentWriteRoutes)
	.patch(
		"/:id",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			// If nim changed, validate unique
			if (body.nim) {
				const existing = await db.query.students.findFirst({
					where: eq(students.nim, body.nim),
				});
				if (existing && existing.id !== id) {
					set.status = 400;
					return { success: false, message: "NIM sudah terdaftar" };
				}
			}

			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
			});

			await db
				.update(students)
				.set({
					...body,
					updatedAt: new Date(),
				})
				.where(eq(students.id, id));

			if (prevStudent) {
				if (
					body.studentStatus !== undefined &&
					body.studentStatus !== prevStudent.studentStatus
				) {
					await recordGraduationStatusAudit({
						user,
						studentId: id,
						panel: "akademik",
						action: "STUDENT_STATUS_UPDATED",
						entity: "student_status",
						entityId: id,
						targetLabel: `Status Mahasiswa — ${prevStudent.name}`,
						beforeData: { studentStatus: prevStudent.studentStatus },
						afterData: { studentStatus: body.studentStatus },
						summary: `Mengubah status mahasiswa ${prevStudent.name} dari "${prevStudent.studentStatus || "-"}" menjadi "${body.studentStatus}"`,
						request,
					});
				}
				const profileDiff = computeObjectDiff(
					prevStudent as unknown as Record<string, unknown>,
					body as unknown as Record<string, unknown>,
					[
						"nim",
						"name",
						"cohort",
						"rombel",
						"program",
						"subProgram",
						"paId",
						"destinationCountry",
						"period",
					].filter((k) => body[k] !== undefined),
				);
				if (profileDiff.changed) {
					await recordAuditEvent({
						user,
						studentId: id,
						category: "student",
						panel: "akademik",
						action: "STUDENT_PROFILE_UPDATED",
						entity: "student",
						entityId: id,
						targetLabel: `Profil Mahasiswa — ${body.name || prevStudent.name}`,
						beforeData: profileDiff.beforeData,
						afterData: profileDiff.afterData,
						summary: `Memperbarui data mahasiswa (${profileDiff.changedKeys.join(", ")})`,
						request,
					});
				}
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true };
		},
		{
			body: t.Object({
				nim: t.Optional(t.String()),
				name: t.Optional(t.String()),
				cohort: t.Optional(t.Number()),
				rombel: t.Optional(t.String()),
				program: t.Optional(t.String()),
				subProgram: t.Optional(t.String()),
				phone: t.Optional(t.String()),
				parentName: t.Optional(t.String()),
				paId: t.Optional(t.Number()),
				studentStatus: t.Optional(t.String()),
				destinationCountry: t.Optional(t.String()),
				period: t.Optional(t.String()),
			}),
		},
	)
	.patch(
		"/:id/rombel",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const targetRombel = (body.rombel || "Kelas A").trim();

			await db
				.update(students)
				.set({
					rombel: targetRombel,
					updatedAt: new Date(),
				})
				.where(eq(students.id, id));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return {
				success: true,
				message: `Rombel berhasil diubah menjadi ${targetRombel}`,
			};
		},
		{
			body: t.Object({
				rombel: t.String(),
			}),
		},
	)
	.post(
		"/:id/profile-photo",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const file = body.file as File;

			if (!file) {
				set.status = 400;
				return { success: false, message: "Tidak ada file yang diupload" };
			}

			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: {
					id: true,
					name: true,
					studentUserId: true,
					profilePhotoUrl: true,
				},
			});

			// Upload foto profil via FileService
			let fileUrl: string;
			try {
				const uploadResult = await fileService.uploadFile({
					file,
					studentId: id,
					category: "profile",
					panel: "pmb",
					documentKey: "profile_photo",
					uploadedBy: user.id,
					visibility: "public",
				});
				fileUrl = `/files/${uploadResult.id}/download`;
			} catch (err) {
				const error = err as Error;
				set.status = 400;
				return { success: false, message: error.message };
			}

			await db
				.update(students)
				.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
				.where(eq(students.id, id));

			if (prevStudent?.studentUserId) {
				await db
					.update(users)
					.set({ profilePhotoUrl: fileUrl, updatedAt: new Date() })
					.where(eq(users.id, prevStudent.studentUserId));
			}

			await recordFileAudit({
				user,
				studentId: id,
				panel: "pmb",
				action: "PROFILE_PHOTO_UPDATED",
				entity: "student",
				entityId: id,
				targetLabel: `Foto Profil — ${file.name}`,
				beforeData: prevStudent?.profilePhotoUrl
					? { profilePhotoUrl: prevStudent.profilePhotoUrl }
					: null,
				afterData: {
					profilePhotoUrl: fileUrl,
					fileName: file.name,
					fileSize: file.size,
				},
				summary: `Mengunggah foto profil "${file.name}"`,
				request,
			});

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:*"),
				cacheInvalidatePattern("cache:mahasiswa:*"),
				cacheInvalidatePattern("cache:dashboard:*"),
			]);

			return { success: true, url: fileUrl };
		},
		{
			body: t.Object({
				file: t.File(),
			}),
		},
	)
	.patch("/:id/archive", async ({ params, set, user, request }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const prevStudent = await db.query.students.findFirst({
			where: eq(students.id, id),
			columns: { id: true, name: true, nim: true, isArchived: true },
		});
		await db
			.update(students)
			.set({ isArchived: true, updatedAt: new Date() })
			.where(eq(students.id, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "STUDENT_ARCHIVED",
			entity: "student_status",
			entityId: id,
			targetLabel: `Arsip Mahasiswa — ${prevStudent?.name || id}`,
			beforeData: { isArchived: Boolean(prevStudent?.isArchived) },
			afterData: { isArchived: true },
			summary: `Mengarsipkan mahasiswa ${prevStudent?.name || `#${id}`}`,
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return { success: true, message: "Berhasil mengarsipkan mahasiswa" };
	})
	.post("/:id/generate-account", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);

		const studentData = await db.query.students.findFirst({
			where: eq(students.id, id),
		});

		if (!studentData) {
			set.status = 404;
			return { success: false, message: "Mahasiswa tidak ditemukan" };
		}

		if (studentData.studentUserId) {
			set.status = 400;
			return { success: false, message: "Mahasiswa sudah memiliki akun" };
		}

		// Generate account (Default password: DDMMYYYY tanggal lahir, wajib diganti saat pertama masuk)
		const defaultPassword = formatBirthDateToPassword(studentData.birthDate);
		const passwordHash = await hashPassword(defaultPassword);

		const [newUser] = await db
			.insert(users)
			.values({
				username:
					studentData.nim || studentData.email || `mhs_${studentData.id}`,
				passwordHash,
				fullName: studentData.name,
				role: "mahasiswa",
				mustChangePassword: true,
			})
			.returning();

		await db
			.update(students)
			.set({ studentUserId: newUser.id, updatedAt: new Date() })
			.where(eq(students.id, id));

		return {
			success: true,
			message: `Akun mahasiswa berhasil dibuat dengan password default: ${defaultPassword}`,
		};
	})
	.patch("/:id/unarchive", async ({ params, set, user, request }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const prevStudent = await db.query.students.findFirst({
			where: eq(students.id, id),
			columns: { id: true, name: true, nim: true, isArchived: true },
		});
		await db
			.update(students)
			.set({ isArchived: false, updatedAt: new Date() })
			.where(eq(students.id, id));

		await recordGraduationStatusAudit({
			user,
			studentId: id,
			panel: "akademik",
			action: "STUDENT_UNARCHIVED",
			entity: "student_status",
			entityId: id,
			targetLabel: `Pemulihan Arsip — ${prevStudent?.name || id}`,
			beforeData: { isArchived: Boolean(prevStudent?.isArchived) },
			afterData: { isArchived: false },
			summary: `Memulihkan mahasiswa ${prevStudent?.name || `#${id}`} dari arsip`,
			request,
		});

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return {
			success: true,
			message: "Berhasil memulihkan mahasiswa dari arsip",
		};
	})
	.delete("/:id", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin")) {
			set.status = 403;
			return {
				success: false,
				message:
					"Forbidden: Hanya Superadmin yang memiliki izin menghapus data mahasiswa secara permanen",
			};
		}
		const id = parseInt(params.id, 10);

		const student = await db.query.students.findFirst({
			where: eq(students.id, id),
		});

		if (!student) {
			set.status = 404;
			return {
				success: false,
				message: "Mahasiswa tidak ditemukan",
			};
		}

		// Hapus seluruh data relasional dalam transaksi database
		try {
			await db.transaction(async (tx) => {
				// 1. PMB Relations
				await tx
					.delete(pmbFeeDisbursements)
					.where(eq(pmbFeeDisbursements.studentId, id));
				await tx
					.delete(feeShareRecipients)
					.where(eq(feeShareRecipients.studentId, id));
				await tx.delete(pmbPaymentPlan).where(eq(pmbPaymentPlan.studentId, id));
				await tx.delete(pmbDocuments).where(eq(pmbDocuments.studentId, id));
				await tx.delete(pmbData).where(eq(pmbData.studentId, id));

				// 2. Personal & Health & Parents
				await tx.delete(studentHealth).where(eq(studentHealth.studentId, id));
				await tx.delete(studentParents).where(eq(studentParents.studentId, id));

				// 3. CRM Relations
				await tx.delete(crmDocuments).where(eq(crmDocuments.studentId, id));
				await tx.delete(crmLogs).where(eq(crmLogs.studentId, id));
				await tx.delete(crmData).where(eq(crmData.studentId, id));

				// 4. Finance Relations
				await tx
					.delete(financeDocuments)
					.where(eq(financeDocuments.studentId, id));
				const sems = await tx
					.select({ id: financeSemesters.id })
					.from(financeSemesters)
					.where(eq(financeSemesters.studentId, id));
				if (sems.length > 0) {
					await tx.delete(financeSemesterInstallments).where(
						inArray(
							financeSemesterInstallments.semesterId,
							sems.map((s) => s.id),
						),
					);
				}
				await tx
					.delete(financeSemesters)
					.where(eq(financeSemesters.studentId, id));
				await tx
					.delete(financeCustomFields)
					.where(eq(financeCustomFields.studentId, id));
				await tx
					.delete(financeTalanganInstallments)
					.where(eq(financeTalanganInstallments.studentId, id));
				await tx.delete(financeData).where(eq(financeData.studentId, id));

				// 5. Academic & Grades Relations
				await tx
					.delete(academicAttitudeLogs)
					.where(eq(academicAttitudeLogs.studentId, id));
				await tx
					.delete(courseGradeDocuments)
					.where(eq(courseGradeDocuments.studentId, id));
				await tx.delete(courseGrades).where(eq(courseGrades.studentId, id));
				await tx
					.delete(academicDocuments)
					.where(eq(academicDocuments.studentId, id));
				await tx.delete(academicData).where(eq(academicData.studentId, id));

				// 6. PA Relations
				await tx.delete(vocabLogs).where(eq(vocabLogs.studentId, id));
				await tx.delete(counselingLogs).where(eq(counselingLogs.studentId, id));
				await tx
					.delete(paInterviewLogs)
					.where(eq(paInterviewLogs.studentId, id));
				await tx
					.delete(paTripartiteLogs)
					.where(eq(paTripartiteLogs.studentId, id));
				await tx.delete(paDocuments).where(eq(paDocuments.studentId, id));
				await tx.delete(paData).where(eq(paData.studentId, id));

				// 7. Magang / Internship & Decisions Relations
				await tx
					.delete(postInternshipDocs)
					.where(eq(postInternshipDocs.studentId, id));
				await tx
					.delete(entrepreneurshipRecords)
					.where(eq(entrepreneurshipRecords.studentId, id));
				await tx
					.delete(internshipDocuments)
					.where(eq(internshipDocuments.studentId, id));
				await tx.delete(internshipData).where(eq(internshipData.studentId, id));
				await tx.delete(finalDecision).where(eq(finalDecision.studentId, id));
				await tx.delete(internalNotes).where(eq(internalNotes.studentId, id));
				// Pertahankan jejak audit historis dengan melepaskan FK studentId agar tidak error saat hard delete
				await tx
					.update(auditLogs)
					.set({
						studentId: null,
						targetLabel: `${student.name}${student.nim ? ` (${student.nim})` : ""} [Dihapus]`,
					})
					.where(
						or(
							eq(auditLogs.studentId, id),
							and(eq(auditLogs.entity, "student"), eq(auditLogs.entityId, id)),
						),
					);

				// Relasi lain yang juga merujuk mahasiswa
				const assessments = await tx
					.select({ id: departureAssessments.id })
					.from(departureAssessments)
					.where(eq(departureAssessments.studentId, id));
				if (assessments.length > 0) {
					await tx.delete(departureAssessmentNotes).where(
						inArray(
							departureAssessmentNotes.assessmentId,
							assessments.map((a) => a.id),
						),
					);
				}
				for (const table of [
					departureAssessments,
					overseasProgramChecklists,
					academicKhsTranscripts,
					weeklyEvents,
					courseMeetingAttendances,
					courseEnrollments,
					internshipMonitoringSchedule,
					paHafalanSessions,
					paStudentNotes,
					selfieFraudFlags,
					attendanceRecords,
					odsAttendanceRecords,
					pramagangAttendanceRecords,
					morningAssemblyRecords,
				]) {
					await tx.delete(table).where(eq(table.studentId, id));
				}

				// Formulir pendaftaran & berkas disimpan sebagai arsip: lepas relasinya
				await tx
					.update(pmbFormResponses)
					.set({ studentId: null })
					.where(eq(pmbFormResponses.studentId, id));
				await tx
					.update(files)
					.set({ studentId: null, updatedAt: new Date() })
					.where(eq(files.studentId, id));

				// 8. Hapus data utama mahasiswa
				await tx.delete(students).where(eq(students.id, id));

				// 9. Hapus user login mahasiswa jika ada
				if (student.studentUserId) {
					await tx.delete(users).where(eq(users.id, student.studentUserId));
				}
			});
		} catch (dbErr: any) {
			console.error("[DELETE /students/:id] Transaction error:", dbErr);
			set.status = 500;
			return {
				success: false,
				message: `Gagal menghapus mahasiswa: ${dbErr?.message || "Kesalahan database"}`,
			};
		}

		await Promise.all([
			cacheDel(`cache:student:${id}`),
			cacheInvalidatePattern("cache:students:list:*"),
			cacheInvalidatePattern(`cache:mahasiswa:*`),
		]);

		return {
			success: true,
			message: "Berhasil menghapus mahasiswa beserta seluruh data terkait",
		};
	})
	.get("/cohorts", async () => {
		const cohortsResult = await db
			.selectDistinct({ cohort: students.cohort })
			.from(students)
			.where(
				and(
					eq(students.isArchived, false),
					sql`${students.cohort} IS NOT NULL`,
				),
			)
			.orderBy(sql`${students.cohort} desc`);

		const cohortList = cohortsResult
			.map((c) => c.cohort)
			.filter((c): c is number => typeof c === "number" && !Number.isNaN(c));

		return { success: true, data: cohortList };
	})
	.get("/:id", async (context) => {
		const { params, set } = context;
		const id = parseInt(params.id, 10);
		if (Number.isNaN(id)) {
			set.status = 400;
			return { success: false, message: "Invalid ID" };
		}
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;

		const cacheKey = `cache:student:${id}`;
		const responseData = await cacheFetch(
			cacheKey,
			async () => {
				const student = await db.query.students.findFirst({
					where: eq(students.id, id),
					with: {
						pa: { columns: { id: true, fullName: true, username: true } },
					},
				});

				if (!student) {
					return null;
				}

				const [
					pmb,
					pmbPayment,
					crm,
					finance,
					academic,
					pa,
					internship,
					decision,
					grades,
					parents,
					friendContacts,
					health,
				] = await Promise.all([
					db.query.pmbData.findFirst({
						where: eq(pmbData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.pmbPaymentPlan.findFirst({
						where: eq(pmbPaymentPlan.studentId, id),
					}),
					db.query.crmData.findFirst({
						where: eq(crmData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.academicData.findFirst({
						where: eq(academicData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.paData.findFirst({
						where: eq(paData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.internshipData.findFirst({
						where: eq(internshipData.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.finalDecision.findFirst({
						where: eq(finalDecision.studentId, id),
					}),
					db.query.courseGrades.findMany({
						where: eq(courseGrades.studentId, id),
						with: { accBy: { columns: { fullName: true } } },
					}),
					db.query.studentParents.findMany({
						where: eq(studentParents.studentId, id),
					}),
					db.query.studentFriendContacts.findMany({
						where: eq(studentFriendContacts.studentId, id),
					}),
					db.query.studentHealth.findFirst({
						where: eq(studentHealth.studentId, id),
					}),
				]);

				return {
					student,
					pmb: pmb ? { ...pmb, paymentPlan: pmbPayment, finance } : null,
					crm,
					finance,
					academic,
					pa,
					internship,
					decision,
					courseGrades: grades,
					parents,
					friendContacts,
					health,
				};
			},
			CACHE_TTL_DETAIL,
		);

		if (!responseData) {
			set.status = 404;
			return { success: false, message: "Student not found" };
		}

		// Data pribadi Magang (ahli waris, paspor) hanya untuk tim Magang dan
		// mahasiswa itu sendiri (akses mahasiswa sudah dibatasi ke datanya)
		const viewer = (context as any).user;
		const isStudentViewer = getUserRoles(viewer).every(
			(role) => role === "mahasiswa",
		);
		const internship =
			responseData.internship && !isStudentViewer
				? redactInternshipFor(responseData.internship, viewer)
				: responseData.internship;

		return {
			success: true,
			data: {
				...responseData,
				internship,
				decision: saringCatatanRahasia(viewer, responseData.decision),
			},
		};
	})
	.get("/:id/health", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const data = await db.query.studentHealth.findFirst({
			where: eq(studentHealth.studentId, id),
		});
		return { success: true, data };
	})
	.get("/:id/parents", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const data = await db.query.studentParents.findMany({
			where: eq(studentParents.studentId, id),
		});
		return { success: true, data };
	})
	// GET list of all PA users (for dropdown)
	.get("/pa-list", async ({ set, user }: any) => {
		if (!hasRole(user, "superadmin", "pmb", "akademik", "pa")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		// Hanya role PA. Dulu role "dosen" ikut terdaftar sehingga Dosen Pengajar
		// tercampur di dropdown Dosen PA dan mudah salah pilih.
		const paUsers = await db
			.select({ id: users.id, fullName: users.fullName })
			.from(users)
			.where(or(eq(users.role, "pa"), sql`${users.roles} @> '["pa"]'::jsonb`)!)
			.orderBy(users.fullName);
		return { success: true, data: paUsers };
	})
	// PATCH student status (Hanya Akademik & Superadmin - Task L-1)
	.patch(
		"/:id/student-status",
		async ({ params, body, set, user, request }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya Akademik dan Superadmin yang berhak mengubah status mahasiswa",
				};
			}
			const id = parseInt(params.id, 10);
			const waitingErr = await checkWaitingStatusChange(
				id,
				body.studentStatus,
				user,
			);
			if (waitingErr) {
				set.status = 400;
				return { success: false, message: waitingErr };
			}
			const prevStudent = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { id: true, name: true, nim: true, studentStatus: true },
			});
			await db
				.update(students)
				.set({ studentStatus: body.studentStatus, updatedAt: new Date() })
				.where(eq(students.id, id));

			if (!prevStudent || prevStudent.studentStatus !== body.studentStatus) {
				await recordGraduationStatusAudit({
					user,
					studentId: id,
					panel: "akademik",
					action: "STUDENT_STATUS_UPDATED",
					entity: "student_status",
					entityId: id,
					targetLabel: `Status Mahasiswa — ${prevStudent?.name || `#${id}`}`,
					beforeData: { studentStatus: prevStudent?.studentStatus ?? null },
					afterData: { studentStatus: body.studentStatus },
					reason: body.reason || null,
					summary: `Mengubah status mahasiswa ${prevStudent?.name || `#${id}`} dari "${prevStudent?.studentStatus || "-"}" menjadi "${body.studentStatus}"`,
					request,
				});
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "Status mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				studentStatus: t.String(),
				reason: t.Optional(t.String()),
			}),
		},
	)
	// PATCH student NIM
	.patch(
		"/:id/nim",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "akademik")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);

			// Jika body.generateAuto true atau body.nim kosong, gunakan penerbitan otomatis
			if (body.generateAuto || !body.nim) {
				const validUserId = await getValidUserId(user);
				const autoRes = await autoIssueStudentNim(id, validUserId ?? undefined);
				if (!autoRes.success) {
					set.status = 400;
					return autoRes;
				}
				return autoRes;
			}

			// Check clearance (Wajib Registrasi Awal / DP Lunas dan Terverifikasi Finance)
			if (body.nim && !hasRole(user, "superadmin")) {
				const [finRecord, planRecord] = await Promise.all([
					db.query.financeData.findFirst({
						where: eq(financeData.studentId, id),
					}),
					db.query.pmbPaymentPlan.findFirst({
						where: eq(pmbPaymentPlan.studentId, id),
					}),
				]);
				const isFinanceLunas = Boolean(
					finRecord?.registrasiStatus ||
						(finRecord as any)?.registrationPaid ||
						planRecord?.statusDp,
				);
				if (!isFinanceLunas) {
					set.status = 400;
					return {
						success: false,
						message:
							"NIM mahasiswa tidak dapat di-input atau diedit: Pembayaran registrasi awal (DP) belum lunas dan belum diverifikasi oleh Finance.",
					};
				}
			}

			// Check for duplicate NIM (exclude self)
			if (body.nim) {
				const existing = await db.query.students.findFirst({
					where: eq(students.nim, body.nim),
				});
				if (existing && existing.id !== id) {
					set.status = 400;
					return {
						success: false,
						message: "NIM sudah digunakan oleh mahasiswa lain",
					};
				}
			}
			await db
				.update(students)
				.set({ nim: body.nim || null, updatedAt: new Date() })
				.where(eq(students.id, id));

			// Sinkronisasi username user mahasiswa jika ada
			const studentRec = await db.query.students.findFirst({
				where: eq(students.id, id),
				columns: { studentUserId: true },
			});
			if (studentRec?.studentUserId && body.nim) {
				await db
					.update(users)
					.set({ username: body.nim, updatedAt: new Date() })
					.where(eq(users.id, studentRec.studentUserId));
			}

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "NIM mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				nim: t.Optional(t.String()),
				generateAuto: t.Optional(t.Boolean()),
			}),
		},
	)
	// POST trigger generate NIM otomatis setelah clearance registrasi awal (Segmen 5 & 12)
	.post("/:id/generate-nim", async ({ params, set, user }: any) => {
		if (!hasRole(user, "superadmin", "akademik", "finance")) {
			set.status = 403;
			return { success: false, message: "Forbidden" };
		}
		const id = parseInt(params.id, 10);
		const validUserId = await getValidUserId(user);
		const result = await autoIssueStudentNim(id, validUserId ?? undefined);
		if (!result.success) {
			set.status = 400;
		}
		return result;
	})
	// PATCH student PA assignment (Hanya Akademik & Superadmin - Task L-2)
	.patch(
		"/:id/pa",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "akademik")) {
				set.status = 403;
				return {
					success: false,
					message:
						"Hanya Akademik dan Superadmin yang berhak menentukan Dosen PA",
				};
			}
			const id = parseInt(params.id, 10);
			await db
				.update(students)
				.set({ paId: body.paId ?? null, updatedAt: new Date() })
				.where(eq(students.id, id));

			await Promise.all([
				cacheDel(`cache:student:${id}`),
				cacheInvalidatePattern("cache:students:list:*"),
				cacheInvalidatePattern(`cache:mahasiswa:*`),
			]);

			return { success: true, message: "PA mahasiswa berhasil diperbarui" };
		},
		{
			body: t.Object({
				paId: t.Optional(t.Nullable(t.Number())),
			}),
		},
	)
	// GET clearance status untuk Gatekeeper Rilis NIM (Task M-1)
	.get("/:id/clearance-status", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const [pmb, fin, plan] = await Promise.all([
			db.query.pmbData.findFirst({
				where: eq(pmbData.studentId, id),
				columns: { isAcc: true, status: true },
			}),
			db.query.financeData.findFirst({
				where: eq(financeData.studentId, id),
				columns: { registrasiStatus: true },
			}),
			db.query.pmbPaymentPlan.findFirst({
				where: eq(pmbPaymentPlan.studentId, id),
				columns: { statusDp: true },
			}),
		]);

		const pmbCleared = Boolean(pmb?.isAcc || pmb?.status === "ACC");
		const financeCleared = Boolean(
			fin?.registrasiStatus || (fin as any)?.registrationPaid || plan?.statusDp,
		);
		const canReleaseNim = financeCleared;

		return {
			success: true,
			data: {
				pmbCleared,
				financeCleared,
				canReleaseNim,
			},
		};
	})
	// GET student friend contacts (Task N-4, P-2)
	.get("/:id/friend-contacts", async (context: any) => {
		const id = parseInt(context.params.id, 10);
		const denied = await denyStudentRead(context, id);
		if (denied) return denied;
		const contacts = await db.query.studentFriendContacts.findMany({
			where: eq(studentFriendContacts.studentId, id),
			orderBy: [desc(studentFriendContacts.createdAt)],
		});
		return { success: true, data: contacts };
	})
	// POST add friend contact (Task N-2)
	.post(
		"/:id/friend-contacts",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "pmb", "crm")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const id = parseInt(params.id, 10);
			const items = Array.isArray(body) ? body : [body];
			const recordsToInsert = items
				.filter((i: any) => i && i.name && i.phone)
				.map((i: any) => ({
					studentId: id,
					name: i.name,
					phone: i.phone,
					schoolOrRelation: i.schoolOrRelation || null,
					followUpStatus: i.followUpStatus || "Belum Dihubungi",
				}));

			if (recordsToInsert.length > 0) {
				await db.insert(studentFriendContacts).values(recordsToInsert);
			}
			return { success: true, message: "Kontak teman berhasil ditambahkan" };
		},
		{
			body: t.Any(),
		},
	)
	// PATCH update follow-up status per contact (Task P-3)
	.patch(
		"/:id/friend-contacts/:contactId",
		async ({ params, body, set, user }: any) => {
			if (!hasRole(user, "superadmin", "crm", "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}
			const contactId = parseInt(params.contactId, 10);
			const updated = await db
				.update(studentFriendContacts)
				.set({ followUpStatus: body.followUpStatus })
				.where(
					and(
						eq(studentFriendContacts.id, contactId),
						eq(studentFriendContacts.studentId, parseInt(params.id, 10)),
					),
				)
				.returning({ id: studentFriendContacts.id });
			if (updated.length === 0) {
				set.status = 404;
				return { success: false, message: "Kontak teman tidak ditemukan" };
			}

			return { success: true, message: "Status follow-up berhasil diperbarui" };
		},
		{
			body: t.Object({
				followUpStatus: t.String(),
			}),
		},
	);
