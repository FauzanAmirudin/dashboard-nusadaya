import { desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db";
import {
	dpPayments as dpPaymentsTable,
	financeCustomFields,
	financeData,
	financeDocuments,
	financeSemesters,
	financeTalanganInstallments,
	pmbData,
	pmbPaymentPlan,
	practicesBudgetRequests,
	students,
} from "../db/schema";
import { getFinancePaidFlags } from "../lib/finance-acc-requirements";
import { invalidateFinanceCache } from "../lib/finance-cache";
import { reconcileInternshipAcc } from "../lib/magang-prerequisites";
import { getValidUserId, hasRole } from "../lib/permissions";
import { lepasSemesterTalangan } from "../lib/semester-talangan";
import { kurangBayarDp, simpanRegistrasi } from "../lib/student-activation";
import { financeAnggaranRouter } from "./finance-anggaran";
import { financeFeeSharingRouter } from "./finance-fee-sharing";
import { financeProyeksiRouter } from "./finance-proyeksi";
import { financeWaitingListRouter } from "./finance-waiting-list";

export const financeRouter = new Elysia({ prefix: "/finance" })
	// Pembayaran registrasi & SPP 1 adalah prasyarat Magang: bila dikoreksi,
	// ACC Magang dievaluasi ulang sebelum respons dikirim. Dipasang sebelum
	// sub-router agar ikut berlaku untuk route waiting-list & fee-sharing.
	.onAfterHandle(async (context) => {
		const { request, set } = context;
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
		if ((typeof set.status === "number" ? set.status : 200) >= 400) return;
		const studentId = Number(
			new URL(request.url).pathname.match(
				/^\/finance\/(?:student|waiting-list|fee-sharing)\/(\d+)(?:\/|$)/,
			)?.[1],
		);
		if (!studentId) return;
		await reconcileInternshipAcc(studentId, {
			user: (context as any).user,
			request,
		}).catch((err) =>
			console.error("[Magang] Gagal mengevaluasi ulang ACC:", err),
		);
	})
	.use(financeWaitingListRouter)
	.use(financeProyeksiRouter)
	.use(financeFeeSharingRouter)
	.use(financeAnggaranRouter)
	// Dashboard: Requires finance or superadmin
	.get("/dashboard", async (context) => {
		const user = (context as any).user;
		if (!hasRole(user, "finance")) {
			context.set.status = 403;
			return { success: false, message: "Forbidden" };
		}

		const results = await db
			.select({ student: students, finance: financeData })
			.from(students)
			.leftJoin(financeData, eq(students.id, financeData.studentId))
			.orderBy(desc(students.createdAt));

		const mappedStudents = results.map(({ student, finance }) => ({
			id: student.id,
			nim: student.nim,
			name: student.name,
			program: student.program,
			status: finance?.status || "PERLU_PERHATIAN",
			isAcc: finance?.isAcc || false,
			registrationPaid: finance?.registrasiStatus || false,
			metodePembayaran: finance?.metodePembayaran || "-",
			totalBiaya: finance?.totalBiayaPendidikan || 0,
		}));

		// Pending praktik budgets
		const pendingBudgets = await db.query.practicesBudgetRequests.findMany({
			where: eq(practicesBudgetRequests.status, "menunggu"),
		});

		const kpi = {
			totalStudents: results.length,
			aman: mappedStudents.filter((s) => s.status === "AMAN").length,
			perhatian: mappedStudents.filter((s) => s.status === "PERLU_PERHATIAN")
				.length,
			tidakAman: mappedStudents.filter((s) => s.status === "TIDAK_AMAN").length,
			pendingBudgets: pendingBudgets.length,
		};

		return { success: true, data: { kpi, students: mappedStudents } };
	})

	// Get Student Finance Details (Read-only for multiple roles depending on access)
	.get(
		"/student/:studentId",
		async ({ params: { studentId }, set, user }: any) => {
			if (!hasRole(user, "finance", "pa", "magang", "crm", "pmb")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const sId = parseInt(studentId);

			const studentData = await db.query.students.findFirst({
				where: eq(students.id, sId),
			});
			if (!studentData) {
				set.status = 404;
				return { success: false, message: "Student not found" };
			}

			const [
				finance,
				pmb,
				paymentPlan,
				customFields,
				semesters,
				documents,
				talanganInstallments,
				dpPayments,
			] = await Promise.all([
				db.query.financeData.findFirst({
					where: eq(financeData.studentId, sId),
					// Nama pemberi ACC: tanpa ini UI memakai teks cadangan "Admin Finance"
					with: { accBy: { columns: { fullName: true } } },
				}),
				db.query.pmbData.findFirst({
					where: eq(pmbData.studentId, sId),
				}),
				db.query.pmbPaymentPlan.findFirst({
					where: eq(pmbPaymentPlan.studentId, sId),
				}),
				db.query.financeCustomFields.findMany({
					where: eq(financeCustomFields.studentId, sId),
				}),
				db.query.financeSemesters.findMany({
					where: eq(financeSemesters.studentId, sId),
					with: { installments: true },
					orderBy: (financeSemesters, { asc }) => [
						asc(financeSemesters.semesterNumber),
					],
				}),
				db.query.financeDocuments.findMany({
					where: eq(financeDocuments.studentId, sId),
					orderBy: (financeDocuments, { desc }) => [
						desc(financeDocuments.uploadedAt),
					],
				}),
				db.query.financeTalanganInstallments.findMany({
					where: eq(financeTalanganInstallments.studentId, sId),
					orderBy: (financeTalanganInstallments, { asc }) => [
						asc(financeTalanganInstallments.installmentNumber),
					],
				}),
				db.query.dpPayments.findMany({
					where: eq(dpPaymentsTable.studentId, sId),
					orderBy: (dp, { asc }) => [asc(dp.paidDate), asc(dp.id)],
				}),
			]);

			const isTalangan = finance?.metodePembayaran === "dana_talangan";
			const rawFinance = (finance || {}) as Record<string, any>;
			// Talangan 1 tahap: kontrak tetap dibayar sendiri
			const kontrakDitalangi =
				isTalangan && rawFinance.talanganTipe !== "1_tahap";

			const pmbDp =
				paymentPlan?.totalDp ||
				paymentPlan?.pendaftaranDp ||
				paymentPlan?.pembayaranAwalDp ||
				0;

			const effectiveRegistrasiNominal =
				rawFinance.registrasiNominal && rawFinance.registrasiNominal > 0
					? rawFinance.registrasiNominal
					: pmbDp;

			// 1. Dokumen Registrasi Awal
			const regDoc = documents.find(
				(d) =>
					d.documentKey === "registrasi" ||
					d.documentKey === "bukti_registrasi",
			);
			const registrasiBuktiBayarUrl =
				rawFinance.registrasiBuktiBayarUrl || regDoc?.fileUrl || null;

			// 2. Cicilan Biaya Pendidikan Semester 1 (Cicilan Bulanan Mandiri / Talangan)
			const sem1 = semesters.find((s) => s.semesterNumber === 1);
			const sem1Installments = sem1?.installments || [];
			const sem1TotalPaid = sem1Installments.reduce(
				(sum, inst) => sum + (inst.nominalPaid || 0),
				0,
			);
			const sem1TotalScheduled = sem1Installments.reduce(
				(sum, inst) =>
					sum +
					(Number(
						inst.nominalScheduled !== undefined &&
							inst.nominalScheduled !== null
							? inst.nominalScheduled
							: inst.nominalPaid,
					) || 0),
				0,
			);
			const sem1NominalPagu =
				(isTalangan
					? rawFinance.t1SemesterNominalTotal
					: rawFinance.mandiriSemesterNominal) ||
				sem1?.totalBilled ||
				0;

			let sem1StatusString: "LUNAS" | "SEBAGIAN" | "BELUM_BAYAR" =
				"BELUM_BAYAR";
			if (
				(sem1NominalPagu > 0 && sem1TotalPaid >= sem1NominalPagu) ||
				getFinancePaidFlags(rawFinance).semester
			) {
				sem1StatusString = "LUNAS";
			} else if (sem1TotalPaid > 0) {
				sem1StatusString = "SEBAGIAN";
			}

			const paidInstWithDoc = [...sem1Installments]
				.reverse()
				.find((inst) => (inst.nominalPaid || 0) > 0 && inst.buktiBayarUrl);
			const anyInstWithDoc = [...sem1Installments]
				.reverse()
				.find((inst) => inst.buktiBayarUrl);
			const sem1Doc = documents.find(
				(d) =>
					d.documentKey.startsWith("semester_1") ||
					d.documentKey === "spp_semester_1" ||
					d.documentKey === "semester_1_inst",
			);
			const sem1BuktiBayarUrl =
				paidInstWithDoc?.buktiBayarUrl ||
				anyInstWithDoc?.buktiBayarUrl ||
				rawFinance.mandiriSemesterBuktiBayarUrl ||
				sem1Doc?.fileUrl ||
				null;

			// 3. Kontrak Magang & Suhan
			const kontrakDoc = documents.find(
				(d) => d.documentKey === "kontrak_magang",
			);
			const suhanDoc = documents.find((d) => d.documentKey === "suhan");
			const kontrakBuktiBayarUrl =
				rawFinance.mandiriInterviewBuktiBayarUrl ??
				rawFinance.kontrakMagangBuktiBayarUrl ??
				kontrakDoc?.fileUrl ??
				null;
			const suhanBuktiBayarUrl =
				rawFinance.suhanBuktiBayarUrl ?? suhanDoc?.fileUrl ?? null;
			const termin3BuktiBayarUrl =
				kontrakBuktiBayarUrl ?? suhanBuktiBayarUrl ?? null;

			const isKontrakPaid = Boolean(
				rawFinance.kontrakMagangStatus ?? rawFinance.mandiriInterviewStatus,
			);
			const isSuhanPaid = Boolean(rawFinance.suhanStatus);
			const isTermin3Lunas = kontrakDitalangi
				? Boolean(rawFinance.t1InterviewStatus)
				: Boolean(rawFinance.mandiriInterviewStatus) ||
					(isKontrakPaid && isSuhanPaid);

			// 4. Penempatan Magang / Keberangkatan
			const kebDoc = documents.find(
				(d) =>
					d.documentKey === "keberangkatan" ||
					d.documentKey === "visa_tiket" ||
					d.documentKey === "mandiri_keberangkatan",
			);
			const termin4BuktiBayarUrl = isTalangan
				? (rawFinance.t2KeberangkatanBuktiBayarUrl ?? kebDoc?.fileUrl ?? null)
				: (rawFinance.mandiriKeberangkatanBuktiBayarUrl ??
					kebDoc?.fileUrl ??
					null);

			const safeFinance = {
				...rawFinance,
				registrasiNominal: effectiveRegistrasiNominal,
				registrasiBuktiBayarUrl,
				mandiriSemesterNominal: sem1NominalPagu,
				mandiriSemesterStatus: sem1StatusString === "LUNAS",
				mandiriSemesterStatusString: sem1StatusString,
				mandiriSemesterPaidTotal: sem1TotalPaid,
				kontrakMagangStatus: isKontrakPaid,
				kontrakMagangBuktiBayarUrl: kontrakBuktiBayarUrl,
				kontrakMagangPaidDate:
					rawFinance.kontrakMagangPaidDate ??
					rawFinance.mandiriInterviewPaidDate ??
					null,
				suhanStatus: isSuhanPaid,
				suhanBuktiBayarUrl,
				suhanPaidDate: rawFinance.suhanPaidDate ?? null,
				mandiriKeberangkatanBuktiBayarUrl: termin4BuktiBayarUrl,
				termin1: {
					name: "Registrasi Awal",
					nominal: effectiveRegistrasiNominal,
					status: Boolean(rawFinance.registrasiStatus || paymentPlan?.statusDp),
					paidDate: rawFinance.registrasiPaidDate ?? null,
					buktiBayarUrl: registrasiBuktiBayarUrl,
				},
				termin2: {
					name: "Cicilan Biaya Pendidikan Semester 1",
					nominal: sem1NominalPagu,
					totalPaid: sem1TotalPaid,
					totalScheduled: sem1TotalScheduled,
					status: sem1StatusString === "LUNAS",
					statusString: sem1StatusString,
					paidDate:
						(isTalangan ? rawFinance.t1SemesterPaidDate : null) ??
						rawFinance.mandiriSemesterPaidDate ??
						null,
					buktiBayarUrl: sem1BuktiBayarUrl,
					installments: sem1Installments.map((inst) => ({
						id: inst.id,
						installmentNumber: inst.installmentNumber,
						installmentMonth: inst.installmentMonth,
						nominalScheduled: inst.nominalScheduled,
						nominalPaid: inst.nominalPaid,
						status: inst.status,
						dueDate: inst.dueDate,
						paymentDate: inst.paymentDate,
						buktiBayarUrl: inst.buktiBayarUrl,
						notes: inst.notes,
					})),
				},
				termin3: {
					name: "Kontrak Magang / Suhan",
					nominal: kontrakDitalangi
						? (rawFinance.t1InterviewNominal ?? 0)
						: (rawFinance.mandiriInterviewNominal ?? 0),
					status: kontrakDitalangi
						? Boolean(rawFinance.t1InterviewStatus)
						: Boolean(
								rawFinance.kontrakMagangStatus ||
									rawFinance.suhanStatus ||
									rawFinance.mandiriInterviewStatus,
							),
					isLunas: isTermin3Lunas,
					paidDate: kontrakDitalangi
						? (rawFinance.t1InterviewPaidDate ?? null)
						: (rawFinance.kontrakMagangPaidDate ??
							rawFinance.mandiriInterviewPaidDate ??
							null),
					kontrakStatus: isKontrakPaid,
					suhanStatus: isSuhanPaid,
					buktiBayarUrl: termin3BuktiBayarUrl,
					kontrakBuktiBayarUrl,
					suhanBuktiBayarUrl,
				},
				termin4: {
					name: "Penempatan Magang Taiwan / Keberangkatan",
					nominal: isTalangan
						? (rawFinance.t2KeberangkatanNominal ?? 0)
						: (rawFinance.mandiriKeberangkatanNominal ?? 0),
					status: isTalangan
						? Boolean(rawFinance.t2KeberangkatanStatus)
						: Boolean(rawFinance.mandiriKeberangkatanStatus),
					paidDate: isTalangan
						? (rawFinance.t2KeberangkatanPaidDate ?? null)
						: (rawFinance.mandiriKeberangkatanPaidDate ?? null),
					buktiBayarUrl: termin4BuktiBayarUrl,
				},
			};

			return {
				success: true,
				data: {
					student: studentData,
					finance: safeFinance,
					paymentPlan: paymentPlan || null,
					pmbDp,
					rumahJuangAktif: pmb?.rumahJuang || false,
					customFields,
					semesters,
					documents,
					talanganInstallments,
					dpPayments,
				},
			};
		},
	)

	// Tab 1: Update Registrasi
	.patch(
		"/student/:studentId/registrasi",
		async ({ params: { studentId }, body, set, user }: any) => {
			if (!hasRole(user, "finance")) {
				set.status = 403;
				return { success: false, message: "Forbidden" };
			}

			const kurang =
				body.registrasiStatus &&
				(await kurangBayarDp(parseInt(studentId, 10), body.registrasiNominal));
			if (kurang) {
				set.status = 400;
				return { success: false, message: kurang };
			}

			const sId = parseInt(studentId, 10);
			// Nominal registrasi = DP di rencana pembayaran PMB
			if (body.registrasiNominal !== undefined) {
				await db
					.update(pmbPaymentPlan)
					.set({
						totalDp: body.registrasiNominal,
						pendaftaranDp: body.registrasiNominal,
						pembayaranAwalDp: body.registrasiNominal,
						updatedAt: new Date(),
					})
					.where(eq(pmbPaymentPlan.studentId, sId));
			}
			// Aktivasi mahasiswa + penerbitan NIM saat DP diverifikasi lunas (Segmen 5 & 12)
			const res = await simpanRegistrasi({
				studentId: sId,
				nominal: body.registrasiNominal,
				status: body.registrasiStatus,
				buktiUrl: body.registrasiBuktiBayarUrl,
				userId: (await getValidUserId(user)) ?? undefined,
			});
			return {
				success: true,
				nimIssued: res.nimIssued,
				studentStatus: res.statusChanged ?? undefined,
			};
		},
		{
			body: t.Object({
				registrasiNominal: t.Optional(t.Number()),
				registrasiStatus: t.Optional(t.Boolean()),
				registrasiBuktiBayarUrl: t.Optional(t.String()),
			}),
		},
	)

	// Set Metode Pembayaran
	.patch(
		"/student/:studentId/metode",
		async ({ params: { studentId }, body, user }: any) => {
			if (!user || (user.role !== "finance" && user.role !== "superadmin"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			const current = await db.query.financeData.findFirst({
				where: eq(financeData.studentId, sId),
			});
			const semester = await lepasSemesterTalangan(sId, current, body);
			await db
				.insert(financeData)
				.values({
					studentId: sId,
					metodePembayaran: body.metodePembayaran,
				})
				.onConflictDoUpdate({
					target: financeData.studentId,
					set: {
						metodePembayaran: body.metodePembayaran,
						...semester,
						updatedAt: new Date(),
					},
				});
			await invalidateFinanceCache(sId);
			return { success: true };
		},
		{ body: t.Object({ metodePembayaran: t.String() }) },
	)

	// Update Dana Mandiri
	.patch(
		"/student/:studentId/mandiri",
		async ({ params: { studentId }, body, user }: any) => {
			if (!user || (user.role !== "finance" && user.role !== "superadmin"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			const updates = { ...(body as Record<string, unknown>) };
			if (
				updates.kontrakMagangStatus !== undefined ||
				updates.suhanStatus !== undefined
			) {
				if (updates.mandiriInterviewStatus === undefined) {
					updates.mandiriInterviewStatus = Boolean(
						updates.kontrakMagangStatus || updates.suhanStatus,
					);
				}
			} else if (updates.mandiriInterviewStatus !== undefined) {
				if (updates.kontrakMagangStatus === undefined) {
					updates.kontrakMagangStatus = updates.mandiriInterviewStatus;
				}
			}
			if (
				updates.kontrakMagangBuktiBayarUrl &&
				!updates.mandiriInterviewBuktiBayarUrl
			) {
				updates.mandiriInterviewBuktiBayarUrl =
					updates.kontrakMagangBuktiBayarUrl;
			} else if (
				updates.mandiriInterviewBuktiBayarUrl &&
				!updates.kontrakMagangBuktiBayarUrl
			) {
				updates.kontrakMagangBuktiBayarUrl =
					updates.mandiriInterviewBuktiBayarUrl;
			}
			await db
				.insert(financeData)
				.values({
					studentId: sId,
					...updates,
				})
				.onConflictDoUpdate({
					target: financeData.studentId,
					set: { ...updates, updatedAt: new Date() },
				});
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	)

	// Update Dana Talangan
	.patch(
		"/student/:studentId/talangan",
		async ({ params: { studentId }, body, user }: any) => {
			if (!user || (user.role !== "finance" && user.role !== "superadmin"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			await db
				.insert(financeData)
				.values({
					studentId: sId,
					...body,
				})
				.onConflictDoUpdate({
					target: financeData.studentId,
					set: { ...body, updatedAt: new Date() },
				});
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	)

	// Update Biaya Tambahan (TOEIC, Paspor, Rumah Juang)
	.patch(
		"/student/:studentId/biaya-tambahan",
		async ({ params: { studentId }, body, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			await db
				.insert(financeData)
				.values({
					studentId: sId,
					...body,
				})
				.onConflictDoUpdate({
					target: financeData.studentId,
					set: { ...body, updatedAt: new Date() },
				});
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	)

	// Custom Fields
	.post(
		"/student/:studentId/custom-field",
		async ({ params: { studentId }, body, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			const safeBody = { ...body };
			if (safeBody.nominal !== undefined) {
				safeBody.nominal = Math.min(
					999999999,
					Math.max(0, Number(safeBody.nominal) || 0),
				);
			}
			await db.insert(financeCustomFields).values({
				studentId: sId,
				...safeBody,
			});
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	)
	.patch(
		"/student/:studentId/custom-field/:fieldId",
		async ({ params: { studentId, fieldId }, body, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			const safeBody = { ...body };
			if (safeBody.nominal !== undefined) {
				safeBody.nominal = Math.min(
					999999999,
					Math.max(0, Number(safeBody.nominal) || 0),
				);
			}
			await db
				.update(financeCustomFields)
				.set({ ...safeBody, updatedAt: new Date() })
				.where(eq(financeCustomFields.id, parseInt(fieldId)));
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	)
	.delete(
		"/student/:studentId/custom-field/:fieldId",
		async ({ params: { studentId, fieldId }, user }: any) => {
			if (!hasRole(user, "finance"))
				return { success: false, message: "Forbidden" };
			const sId = parseInt(studentId);
			await db
				.delete(financeCustomFields)
				.where(eq(financeCustomFields.id, parseInt(fieldId)));
			await invalidateFinanceCache(sId);
			return { success: true };
		},
	);
