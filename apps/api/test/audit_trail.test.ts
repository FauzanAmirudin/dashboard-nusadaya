import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db, ensureDatabaseSchema } from "../src/db";
import {
	academicData,
	auditLogs,
	courseGrades,
	departureAssessments,
	files,
	finalDecision,
	pmbData,
	pmbDocuments,
	students,
	users,
} from "../src/db/schema";
import {
	computeObjectDiff,
	inferAuditCategory,
	recordAuditEvent,
	sanitizeCsvCell,
} from "../src/lib/audit.service";
import { hashPassword } from "../src/lib/password.service";
import { invalidateSession } from "../src/lib/session";
import { JWT_SECRET } from "../src/middleware/auth";
import { issueSessionAndToken } from "../src/modules/auth/service/auth.service";

describe("Segmen 25 Poin 3 — Modul Audit Trail (Nilai, Berkas, Status Kelulusan)", () => {
	let superToken = "";
	let mahasiswaToken = "";
	let staffUserId = 0;
	let mahasiswaUserId: number | null = null;
	let testStudentId: number | null = null;
	const createdSessions: string[] = [];
	const testMarker = `audit_test_${Date.now()}`;

	beforeAll(async () => {
		await ensureDatabaseSchema();
		const superAdmin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		if (!superAdmin) throw new Error("Superadmin tidak ditemukan");
		staffUserId = superAdmin.id;

		// Buat user mahasiswa sementara untuk uji RBAC 403
		const [mhsUser] = await db
			.insert(users)
			.values({
				username: `${testMarker}_mhs`,
				passwordHash: await hashPassword("MhsTest#2026!"),
				fullName: "Mahasiswa Uji Audit",
				role: "mahasiswa",
			})
			.returning();
		mahasiswaUserId = mhsUser.id;

		// Buat mahasiswa sementara untuk seluruh mutasi nilai, berkas, dan status
		const [studentRow] = await db
			.insert(students)
			.values({
				nim: `AUD${Date.now().toString().slice(-7)}`,
				name: `Mahasiswa Audit ${testMarker}`,
				cohort: 2026,
				program: "D3 Perhotelan",
				studentStatus: "aktif",
				studentUserId: mhsUser.id,
			})
			.returning();
		testStudentId = studentRow.id;
		await db.insert(pmbData).values({ studentId: studentRow.id });

		const jwtApp = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET, exp: "7d" }))
			.get("/issue/:kind", async ({ params, jwt }: any) => {
				const targetUser = params.kind === "mhs" ? mhsUser : superAdmin;
				return issueSessionAndToken({
					user: targetUser,
					ip: "127.0.0.1",
					userAgent: "BunAuditTest/1.0",
					jwt,
					cookieAuth: { set: () => {} },
				});
			});

		const superRes = await jwtApp.handle(
			new Request("http://localhost/issue/super"),
		);
		const superJson = (await superRes.json()) as any;
		superToken = superJson.token;
		createdSessions.push(superJson.sessionId);

		const mhsRes = await jwtApp.handle(
			new Request("http://localhost/issue/mhs"),
		);
		const mhsJson = (await mhsRes.json()) as any;
		mahasiswaToken = mhsJson.token;
		createdSessions.push(mhsJson.sessionId);
	});

	afterAll(async () => {
		for (const sid of createdSessions) {
			await invalidateSession(sid, "logout");
		}
		if (testStudentId) {
			await db.delete(auditLogs).where(eq(auditLogs.studentId, testStudentId));
			await db.delete(files).where(eq(files.studentId, testStudentId));
			await db
				.delete(pmbDocuments)
				.where(eq(pmbDocuments.studentId, testStudentId));
			await db
				.delete(courseGrades)
				.where(eq(courseGrades.studentId, testStudentId));
			await db
				.delete(departureAssessments)
				.where(eq(departureAssessments.studentId, testStudentId));
			await db
				.delete(finalDecision)
				.where(eq(finalDecision.studentId, testStudentId));
			await db
				.delete(academicData)
				.where(eq(academicData.studentId, testStudentId));
			await db.delete(pmbData).where(eq(pmbData.studentId, testStudentId));
			await db.delete(students).where(eq(students.id, testStudentId));
		}
		if (mahasiswaUserId) {
			await db
				.delete(auditLogs)
				.where(inArray(auditLogs.userId, [mahasiswaUserId]));
			await db.delete(users).where(eq(users.id, mahasiswaUserId));
		}
	});

	it("Helper audit service (inferCategory, computeObjectDiff, sanitizeCsvCell) bekerja akurat", () => {
		expect(inferAuditCategory("COURSE_GRADE_UPDATED", "course_grade")).toBe(
			"grade",
		);
		expect(inferAuditCategory("DOCUMENT_VERIFIED", "pmb_document")).toBe(
			"file",
		);
		expect(inferAuditCategory("STUDENT_STATUS_UPDATED", "student_status")).toBe(
			"graduation_status",
		);

		const diff = computeObjectDiff(
			{ practicalScore: 75, theoryScore: 80, unchanged: 10 },
			{ practicalScore: 90, theoryScore: 80, unchanged: 10 },
		);
		expect(diff.changed).toBe(true);
		expect(diff.changedKeys).toEqual(["practicalScore"]);
		expect(diff.beforeData).toEqual({ practicalScore: 75 });
		expect(diff.afterData).toEqual({ practicalScore: 90 });

		expect(sanitizeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
		expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
		expect(sanitizeCsvCell(`Nilai "bagus"`)).toBe(`"Nilai ""bagus"""`);
	});

	it("Mencatat audit perubahan nilai (course grade + departure assessment)", async () => {
		if (!testStudentId) throw new Error("Student test belum dibuat");

		// 1. Tambah course grade
		const addGradeRes = await app.handle(
			new Request(`http://localhost/students/${testStudentId}/course-grades`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${superToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					courseCode: "AUD101",
					courseName: "Audit Hospitality",
					dosenId: staffUserId,
				}),
			}),
		);
		expect(addGradeRes.status).toBe(200);

		const createdGrade = await db.query.courseGrades.findFirst({
			where: eq(courseGrades.studentId, testStudentId),
		});
		expect(createdGrade).toBeTruthy();

		// 2. Ubah nilai MK
		const updateGradeRes = await app.handle(
			new Request(
				`http://localhost/students/${testStudentId}/course-grades/${createdGrade?.id}`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${superToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						practicalScore: 88,
						theoryScore: 84,
						attitudeNote: "Baik",
						attendancePresent: 16,
						totalMeetings: 16,
					}),
				},
			),
		);
		expect(updateGradeRes.status).toBe(200);

		// 3. Ubah nilai assessment keberangkatan
		const assessRes = await app.handle(
			new Request(
				`http://localhost/students/${testStudentId}/departure-assessment`,
				{
					method: "PATCH",
					headers: {
						Authorization: `Bearer ${superToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						score: 91,
						notes: "Lulus ujian lisan",
					}),
				},
			),
		);
		expect(assessRes.status).toBe(200);
	});

	it("Mencatat audit perubahan berkas (upload, verifikasi, hapus dokumen PMB)", async () => {
		if (!testStudentId) throw new Error("Student test belum dibuat");

		const formData = new FormData();
		const pdfBytes = new Uint8Array([
			0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34,
		]); // %PDF-1.4 header
		formData.append(
			"file",
			new File([pdfBytes], "KTP_Audit_Test.pdf", { type: "application/pdf" }),
		);

		const uploadRes = await app.handle(
			new Request(`http://localhost/students/${testStudentId}/pmb/upload/ktp`, {
				method: "POST",
				headers: { Authorization: `Bearer ${superToken}` },
				body: formData,
			}),
		);
		expect(uploadRes.status).toBe(200);

		const docRow = await db.query.pmbDocuments.findFirst({
			where: eq(pmbDocuments.studentId, testStudentId),
		});
		expect(docRow).toBeTruthy();

		const verifyRes = await app.handle(
			new Request(
				`http://localhost/students/${testStudentId}/pmb/documents/${docRow?.id}/verify`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${superToken}` },
				},
			),
		);
		expect(verifyRes.status).toBe(200);

		const deleteRes = await app.handle(
			new Request(
				`http://localhost/students/${testStudentId}/pmb/documents/${docRow?.id}`,
				{
					method: "DELETE",
					headers: { Authorization: `Bearer ${superToken}` },
				},
			),
		);
		expect(deleteRes.status).toBe(200);
	});

	it("Mencatat audit perubahan status kelulusan, evaluator decision, dan arsip", async () => {
		if (!testStudentId) throw new Error("Student test belum dibuat");

		const statusRes = await app.handle(
			new Request(`http://localhost/students/${testStudentId}/student-status`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${superToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					studentStatus: "lulus",
					reason: "Yudisium tahap 1 selesai",
				}),
			}),
		);
		expect(statusRes.status).toBe(200);

		const decRes = await app.handle(
			new Request(`http://localhost/students/${testStudentId}/final-decision`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${superToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					// Keputusan satu langkah (PR #4): hanya layak_berangkat/remedial;
					// "layak_berangkat" butuh ACC semua panel (diuji di crm_tahap5)
					evaluatorDecision: "remedial",
					evaluatorNotes: "Perlu remedial bahasa sebelum interview",
				}),
			}),
		);
		expect(decRes.status).toBe(200);

		const archRes = await app.handle(
			new Request(`http://localhost/students/${testStudentId}/archive`, {
				method: "PATCH",
				headers: { Authorization: `Bearer ${superToken}` },
			}),
		);
		expect(archRes.status).toBe(200);
	});

	it("RBAC, query filter, stats, & ekspor CSV dengan sanitasi formula berjalan akurat", async () => {
		if (!testStudentId) throw new Error("Student test belum dibuat");

		// Inject log dengan potensi formula injection untuk menguji sanitasi CSV
		await recordAuditEvent({
			userId: staffUserId,
			actorName: "Superadmin Audit",
			actorRole: "superadmin",
			studentId: testStudentId,
			category: "grade",
			panel: "akademik",
			action: "CSV_SECURITY_PROBE",
			entity: "course_grade",
			targetLabel: "=SUM(1+1)",
			summary: "Pengujian sanitasi CSV",
		});

		// 1. Unauthenticated -> 401
		const unauthRes = await app.handle(
			new Request("http://localhost/audit-logs"),
		);
		expect(unauthRes.status).toBe(401);

		// 2. Mahasiswa -> 403 Forbidden
		const mhsGlobalRes = await app.handle(
			new Request("http://localhost/audit-logs", {
				headers: { Authorization: `Bearer ${mahasiswaToken}` },
			}),
		);
		expect(mhsGlobalRes.status).toBe(403);

		const mhsStudentRes = await app.handle(
			new Request(`http://localhost/audit-logs/students/${testStudentId}`, {
				headers: { Authorization: `Bearer ${mahasiswaToken}` },
			}),
		);
		expect(mhsStudentRes.status).toBe(403);

		// 3. Superadmin GET student audit trail
		const studentAuditRes = await app.handle(
			new Request(`http://localhost/audit-logs/students/${testStudentId}`, {
				headers: { Authorization: `Bearer ${superToken}` },
			}),
		);
		expect(studentAuditRes.status).toBe(200);
		const studentAuditJson = (await studentAuditRes.json()) as any;
		expect(studentAuditJson.success).toBe(true);
		expect(studentAuditJson.data.summary.gradeCount).toBeGreaterThanOrEqual(3);
		expect(studentAuditJson.data.summary.fileCount).toBeGreaterThanOrEqual(3);
		expect(
			studentAuditJson.data.summary.graduationStatusCount,
		).toBeGreaterThanOrEqual(3);

		// Pastikan log status lulus memiliki beforeData & afterData yang tepat
		const statusLog = studentAuditJson.data.items.find(
			(i: any) => i.action === "STUDENT_STATUS_UPDATED",
		);
		expect(statusLog).toBeTruthy();
		expect(statusLog.beforeData.studentStatus).toBe("aktif");
		expect(statusLog.afterData.studentStatus).toBe("lulus");
		expect(statusLog.reason).toBe("Yudisium tahap 1 selesai");

		// 4. Global filter category=file
		const fileFilterRes = await app.handle(
			new Request(
				`http://localhost/audit-logs?studentId=${testStudentId}&category=file`,
				{
					headers: { Authorization: `Bearer ${superToken}` },
				},
			),
		);
		expect(fileFilterRes.status).toBe(200);
		const fileFilterJson = (await fileFilterRes.json()) as any;
		expect(fileFilterJson.data.items.length).toBeGreaterThanOrEqual(3);
		expect(
			fileFilterJson.data.items.every((i: any) => i.category === "file"),
		).toBe(true);

		// 5. Stats
		const statsRes = await app.handle(
			new Request("http://localhost/audit-logs/stats", {
				headers: { Authorization: `Bearer ${superToken}` },
			}),
		);
		expect(statsRes.status).toBe(200);
		const statsJson = (await statsRes.json()) as any;
		expect(statsJson.data.summary.total).toBeGreaterThanOrEqual(9);

		// 6. Export CSV + sanitasi formula injection
		const csvRes = await app.handle(
			new Request(
				`http://localhost/audit-logs/export?studentId=${testStudentId}`,
				{
					headers: { Authorization: `Bearer ${superToken}` },
				},
			),
		);
		expect(csvRes.status).toBe(200);
		expect(csvRes.headers.get("content-type")).toContain("text/csv");
		const csvText = await csvRes.text();
		expect(csvText.includes("STUDENT_STATUS_UPDATED")).toBe(true);
		expect(csvText.includes(`"'=SUM(1+1)"`)).toBe(true);
	});
});
