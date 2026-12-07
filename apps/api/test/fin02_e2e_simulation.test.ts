import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	financeData,
	financeSemesterInstallments,
	financeSemesters,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

/**
 * Tes ini membuat mahasiswa uji sendiri (tidak memakai ID data seed) dan
 * memanggil endpoint keuangan dengan token staf Keuangan.
 */
const run = Date.now();
let studentId: number;
let financeToken: string;

beforeAll(async () => {
	const [financeUser] = await db
		.insert(users)
		.values({
			username: `fin02_finance_${run}`,
			passwordHash: "x",
			fullName: "FIN02 Keuangan Uji",
			role: "finance",
		})
		.returning();
	financeToken = await (
		await new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) =>
				jwt.sign({
					id: financeUser.id,
					username: financeUser.username,
					role: "finance",
					roles: ["finance"],
				}),
			)
			.handle(new Request("http://localhost/s"))
	).text();

	const [student] = await db
		.insert(students)
		.values({
			name: `Mahasiswa FIN02 Uji ${run}`,
			cohort: 14,
			program: "D3 Perhotelan",
		})
		.returning();
	studentId = student.id;
});

afterAll(async () => {
	if (!studentId) return;
	const semesters = await db
		.select({ id: financeSemesters.id })
		.from(financeSemesters)
		.where(eq(financeSemesters.studentId, studentId));
	for (const semester of semesters) {
		await db
			.delete(financeSemesterInstallments)
			.where(eq(financeSemesterInstallments.semesterId, semester.id));
	}
	await db
		.delete(financeSemesters)
		.where(eq(financeSemesters.studentId, studentId));
	await db.delete(financeData).where(eq(financeData.studentId, studentId));
	await db.delete(students).where(eq(students.id, studentId));
});

describe("FIN-02 E2E Simulation & Cross-Module Verification", () => {
	it("TC-FIN02-SIM-01: Partition setup, monthly installment, separate Kontrak vs Suhan, & 4-termin sync", async () => {
		// 1. Mahasiswa uji dibuat di beforeAll
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});
		expect(student).toBeDefined();

		// Siapkan data keuangan awal mahasiswa uji
		await db
			.insert(financeData)
			.values({
				studentId,
				totalBiayaPendidikan: 20000000,
				registrasiNominal: 2000000,
				registrasiStatus: true,
				registrasiPaidDate: new Date(),
				mandiriSemesterNominal: 8000000,
				mandiriSemesterStatus: true,
				mandiriSemesterPaidDate: new Date(),
				mandiriInterviewNominal: 5000000,
				mandiriInterviewStatus: false,
				kontrakMagangStatus: false,
				suhanStatus: false,
				mandiriKeberangkatanNominal: 5000000,
				mandiriKeberangkatanStatus: false,
				metodePembayaran: "mandiri",
			})
			.onConflictDoUpdate({
				target: financeData.studentId,
				set: {
					totalBiayaPendidikan: 20000000,
					registrasiNominal: 2000000,
					registrasiStatus: true,
					mandiriSemesterNominal: 8000000,
					mandiriSemesterStatus: true,
					mandiriInterviewNominal: 5000000,
					mandiriInterviewStatus: false,
					kontrakMagangStatus: false,
					suhanStatus: false,
					mandiriKeberangkatanNominal: 5000000,
					mandiriKeberangkatanStatus: false,
					metodePembayaran: "mandiri",
				},
			});

		// 2. Simulate flexible installment on Semester 1 with installmentMonth
		let sem1 = await db.query.financeSemesters.findFirst({
			where: eq(financeSemesters.studentId, studentId),
		});
		if (!sem1) {
			const [inserted] = await db
				.insert(financeSemesters)
				.values({
					studentId,
					semesterNumber: 1,
					totalBilled: 8000000,
					status: "BELUM_BAYAR",
				})
				.returning();
			sem1 = inserted;
		}

		// Insert monthly installment
		const [inst] = await db
			.insert(financeSemesterInstallments)
			.values({
				semesterId: sem1.id,
				installmentNumber: 1,
				nominalPaid: 2000000,
				installmentMonth: "Cicilan Bulan Agustus",
				periodNotes: "Cicilan awal perkuliahan persiapan",
				paymentDate: new Date(),
			})
			.returning();

		expect(inst.installmentMonth).toBe("Cicilan Bulan Agustus");
		expect(inst.periodNotes).toBe("Cicilan awal perkuliahan persiapan");

		// 3. Simulate separate approval of Kontrak Magang (Slot A) and Suhan (Slot B)
		// Update Kontrak Magang first
		await db
			.update(financeData)
			.set({
				kontrakMagangStatus: true,
				kontrakMagangPaidDate: new Date(),
				kontrakMagangBuktiBayarUrl: "/files/test_kontrak.pdf",
				// Backward compatibility sync
				mandiriInterviewStatus: true,
			})
			.where(eq(financeData.studentId, studentId));

		let fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
		});
		expect(fin?.kontrakMagangStatus).toBe(true);
		expect(fin?.suhanStatus).toBe(false);
		expect(fin?.mandiriInterviewStatus).toBe(true);

		// Now update Suhan (Slot B)
		await db
			.update(financeData)
			.set({
				suhanStatus: true,
				suhanPaidDate: new Date(),
				suhanBuktiBayarUrl: "/files/test_suhan.pdf",
			})
			.where(eq(financeData.studentId, studentId));

		fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
		});
		expect(fin?.kontrakMagangStatus).toBe(true);
		expect(fin?.suhanStatus).toBe(true);

		// 4. Simulate Termin 4 Penempatan Magang / Keberangkatan
		await db
			.update(financeData)
			.set({
				mandiriKeberangkatanStatus: true,
				mandiriKeberangkatanPaidDate: new Date(),
				mandiriKeberangkatanBuktiBayarUrl: "/files/test_keberangkatan.pdf",
			})
			.where(eq(financeData.studentId, studentId));

		fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
		});
		expect(fin?.mandiriKeberangkatanStatus).toBe(true);

		// 5. GET /students/:id/finance (sebagai staf Keuangan) mengembalikan seluruh field terbaru
		const getRes = await app.handle(
			new Request(`http://localhost/students/${studentId}/finance`, {
				method: "GET",
				headers: { Authorization: `Bearer ${financeToken}` },
			}),
		);
		expect(getRes.status).toBe(200);
		const getJson = (await getRes.json()) as any;
		expect(getJson.success).toBe(true);
		expect(getJson.data.kontrakMagangStatus).toBe(true);
		expect(getJson.data.suhanStatus).toBe(true);
		expect(getJson.data.mandiriKeberangkatanStatus).toBe(true);
		expect(getJson.data.mandiriSemesterStatus).toBe(true);
		expect(getJson.data.registrasiStatus).toBe(true);
	});
});
