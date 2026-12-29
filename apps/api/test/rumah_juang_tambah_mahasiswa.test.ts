import { afterEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import {
	academicData,
	auditLogs,
	crmData,
	finalDecision,
	financeData,
	financeSemesters,
	internshipData,
	paData,
	pmbData,
	pmbPaymentPlan,
	studentHealth,
	studentParents,
	students,
	users,
} from "../src/db/schema";
import { createStudentPipeline } from "../src/routes/student/core";

/** Pilihan Rumah Juang dari Tambah Mahasiswa (panel PMB) harus tersimpan di pmb_data. */
describe("Rumah Juang lewat Tambah Mahasiswa", () => {
	const createdStudentIds: number[] = [];

	const bersihkan = async (studentId: number) => {
		const student = await db.query.students.findFirst({
			where: eq(students.id, studentId),
		});
		await db
			.delete(financeSemesters)
			.where(eq(financeSemesters.studentId, studentId));
		await db
			.delete(finalDecision)
			.where(eq(finalDecision.studentId, studentId));
		await db
			.delete(internshipData)
			.where(eq(internshipData.studentId, studentId));
		await db.delete(paData).where(eq(paData.studentId, studentId));
		await db.delete(academicData).where(eq(academicData.studentId, studentId));
		await db.delete(financeData).where(eq(financeData.studentId, studentId));
		await db.delete(crmData).where(eq(crmData.studentId, studentId));
		await db
			.delete(pmbPaymentPlan)
			.where(eq(pmbPaymentPlan.studentId, studentId));
		await db.delete(pmbData).where(eq(pmbData.studentId, studentId));
		await db
			.delete(studentParents)
			.where(eq(studentParents.studentId, studentId));
		await db
			.delete(studentHealth)
			.where(eq(studentHealth.studentId, studentId));
		await db.delete(auditLogs).where(eq(auditLogs.entityId, studentId));
		await db.delete(students).where(eq(students.id, studentId));
		if (student?.studentUserId) {
			await db.delete(users).where(eq(users.id, student.studentUserId));
		}
	};

	afterEach(async () => {
		while (createdStudentIds.length > 0) {
			const id = createdStudentIds.pop();
			if (id) await bersihkan(id);
		}
	});

	const payloadDasar = (nama: string) => ({
		name: nama,
		program: "Indonesia",
		subProgram: "Indonesia-Reguler",
		cohort: 17,
		birthDate: "2006-05-04T00:00:00.000Z",
		studentStatus: "menunggu_pembayaran",
	});

	const buat = async (extra: Record<string, unknown>) => {
		const admin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		const { student } = await createStudentPipeline(
			{
				name: `TEST Rumah Juang ${Date.now()}`,
				program: "Indonesia",
				subProgram: "Indonesia-Reguler",
				cohort: 17,
				birthDate: "2006-05-04T00:00:00.000Z",
				studentStatus: "menunggu_pembayaran",
				...extra,
			},
			admin?.id ?? 1,
		);
		createdStudentIds.push(student.id);
		return db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, student.id),
		});
	};

	it("rumahJuang true tersimpan", async () => {
		expect((await buat({ rumahJuang: true }))?.rumahJuang).toBe(true);
	});

	it("tanpa pilihan = tidak ikut", async () => {
		expect((await buat({}))?.rumahJuang).toBe(false);
	});
});
