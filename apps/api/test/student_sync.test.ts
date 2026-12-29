import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	crmData,
	internshipData,
	paData,
	paHafalanSessions,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const crm12 = {
	isMonitoringParent: true,
	isMonitoringIndustry: true,
	isVocabComplete: true,
	practiceAttendance: true,
	odsDetails: Array.from({ length: 10 }, () => ({ isDone: true })),
	pramagangVideoStatus: "DISETUJUI",
	isMonthlyVideo: true,
	monthlyVideoStatus: "DISETUJUI",
	isTriDharma: true,
	isAcc: true,
	status: "ACC" as const,
};

describe("Sinkron data turunan lintas panel", () => {
	let token: string;
	let sid: number;

	const call = (method: string, path: string, body?: unknown) =>
		app.handle(
			new Request(`http://localhost/students/${sid}${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);
	const crmRow = () =>
		db.query.crmData.findFirst({ where: eq(crmData.studentId, sid) });
	const resetAcc = () =>
		db
			.update(crmData)
			.set({ ...crm12 })
			.where(eq(crmData.studentId, sid));

	beforeAll(async () => {
		await Bun.sleep(2000);
		const admin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) =>
				jwt.sign({
					id: admin?.id,
					username: admin?.username || "admin",
					role: "superadmin",
					roles: ["superadmin"],
				}),
			);
		token = await (
			await signer.handle(new Request("http://localhost/s"))
		).text();
		const [s] = await db
			.insert(students)
			.values({
				name: "TEST Sync Turunan",
				program: "Hospitality",
				subProgram: "Taiwan-Hospitality",
				destinationCountry: "Taiwan",
				cohort: 17,
				studentStatus: "aktif",
			})
			.returning();
		sid = s.id;
		await db.insert(crmData).values({ studentId: sid, ...crm12 });
		await db.insert(paData).values({ studentId: sid, vocabTarget: 10 });
	});

	afterAll(async () => {
		for (let attempt = 0; attempt < 5; attempt++) {
			try {
				await db
					.delete(paHafalanSessions)
					.where(eq(paHafalanSessions.studentId, sid));
				await db.delete(paData).where(eq(paData.studentId, sid));
				await db
					.delete(internshipData)
					.where(eq(internshipData.studentId, sid));
				await db.delete(crmData).where(eq(crmData.studentId, sid));
				await db.delete(students).where(eq(students.id, sid));
				return;
			} catch {
				await Bun.sleep(500);
			}
		}
	});

	it("Magang mengubah departemen TIDAK menimpa peminatan PMB, negara tujuan tetap sinkron", async () => {
		const res = await call("PATCH", "/internship", {
			agenPeminatan: "HK",
			agenNegaraTujuan: "Malaysia",
		});
		expect(res.status).toBe(200);
		const s = await db.query.students.findFirst({
			where: eq(students.id, sid),
		});
		expect(s?.subProgram).toBe("Taiwan-Hospitality");
		expect(s?.destinationCountry).toBe("Malaysia");
		const m = await db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, sid),
		});
		expect(m?.agenPeminatan).toBe("HK");
	});

	it("Video bulanan dibatalkan CRM -> ACC dicabut otomatis", async () => {
		await resetAcc();
		const res = await call("POST", "/crm/review-monthly-video", {
			status: "PERLU_REVISI",
		});
		expect(res.status).toBe(200);
		const row = await crmRow();
		expect(row?.isMonthlyVideo).toBe(false);
		expect(row?.isAcc).toBe(false);
		expect(row?.status).not.toBe("ACC");
	});

	it("Sesi hafalan PA dihapus -> vocab turun -> CRM ikut dihitung ulang & ACC dicabut", async () => {
		await resetAcc();
		const [h] = await db
			.insert(paHafalanSessions)
			.values({ studentId: sid, language: "inggris", vocabCount: 10 })
			.returning();
		const del = await call("DELETE", `/pa/hafalan/${h.id}`);
		expect(del.status).toBe(200);
		const row = await crmRow();
		expect(row?.isVocabComplete).toBe(false);
		expect(row?.isAcc).toBe(false);
	});
});
