import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { crmData, crmLogs, students, users } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const lengkap12 = {
	isMonitoringParent: true,
	isMonitoringIndustry: true,
	isVocabComplete: true,
	practiceAttendance: true,
	odsDetails: Array.from({ length: 10 }, () => ({ isDone: true })),
	pramagangVideoStatus: "DISETUJUI",
};

describe("ACC CRM wajib 16 indikator & monitoring otomatis dari catatan", () => {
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

	beforeAll(async () => {
		await Bun.sleep(2000);
		const crmUser = await db.query.users.findFirst({
			where: eq(users.role, "crm"),
		});
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) =>
				jwt.sign({
					id: crmUser?.id,
					username: crmUser?.username || "crm",
					role: "crm",
					roles: ["crm"],
				}),
			);
		token = await (
			await signer.handle(new Request("http://localhost/s"))
		).text();
		const [s] = await db
			.insert(students)
			.values({
				name: "TEST CRM Checklist",
				program: "Indonesia",
				cohort: 17,
				studentStatus: "aktif",
			})
			.returning();
		sid = s.id;
		// 10 indikator terpenuhi; Video Bulanan & Tri Dharma belum
		await db.insert(crmData).values({ studentId: sid, ...lengkap12 });
	});

	afterAll(async () => {
		for (let attempt = 0; attempt < 5; attempt++) {
			try {
				await db.delete(crmLogs).where(eq(crmLogs.studentId, sid));
				await db.delete(crmData).where(eq(crmData.studentId, sid));
				await db.delete(students).where(eq(students.id, sid));
				return;
			} catch {
				await Bun.sleep(500);
			}
		}
	});

	it("ACC ditolak server saat baru 14/16, pesan menyebut yang belum", async () => {
		const res = await call("POST", "/crm/acc");
		expect(res.status).toBe(400);
		const json: any = await res.json();
		expect(json.message).toContain("Video Konten Bulanan");
		expect(json.message).toContain("Kegiatan Tri Dharma");
		expect((await crmRow())?.isAcc).toBe(false);
	});

	it("ACC berhasil saat 16/16, dan dicabut otomatis bila indikator turun", async () => {
		await db
			.update(crmData)
			.set({ isMonthlyVideo: true, isTriDharma: true })
			.where(eq(crmData.studentId, sid));
		// Flag monitoring tanpa catatan ditolak
		const tolak = await call("POST", "/crm/acc");
		expect(tolak.status).toBe(400);
		expect(((await tolak.json()) as any).message).toContain("catatan");
		for (const logType of ["orang_tua_komunikasi", "industri_komunikasi"])
			await call("POST", "/crm/log", { logText: "x", logType });
		expect((await call("POST", "/crm/acc")).status).toBe(200);
		expect((await crmRow())?.isAcc).toBe(true);

		// ODS 10 dibatalkan lewat PATCH -> ACC dicabut. Server menggabungkan
		// odsDetails per butir (data laporan/review tidak tertimpa), jadi
		// pembatalan dikirim sebagai butir ke-10 dengan isDone false.
		const res = await call("PATCH", "/crm", {
			odsDetails: Array.from({ length: 10 }, (_, i) => ({
				isDone: i < 9,
				date: "2026-12-01",
				industry: "Hotel X",
			})),
		});
		expect(res.status).toBe(200);
		const row = await crmRow();
		expect(row?.isAcc).toBe(false);
		expect(row?.status).not.toBe("ACC");
	});

	it("Monitoring Industri otomatis dari catatan (semua jenis industri_*), dicabut saat catatan terakhir dihapus", async () => {
		await db.delete(crmLogs).where(eq(crmLogs.studentId, sid));
		await db
			.update(crmData)
			.set({ isMonitoringIndustry: false })
			.where(eq(crmData.studentId, sid));
		const add = await call("POST", "/crm/log", {
			logText: "Kunjungan industri",
			logType: "industri_komunikasi",
		});
		expect(add.status).toBe(200);
		expect((await crmRow())?.isMonitoringIndustry).toBe(true);

		const log = await db.query.crmLogs.findFirst({
			where: eq(crmLogs.studentId, sid),
		});
		const del = await call("DELETE", `/crm/log/${log?.id}`);
		expect(del.status).toBe(200);
		expect((await crmRow())?.isMonitoringIndustry).toBe(false);
	});

	it("PATCH tidak bisa mencentang monitoring secara manual", async () => {
		await db
			.update(crmData)
			.set({ isMonitoringParent: false })
			.where(eq(crmData.studentId, sid));
		await call("PATCH", "/crm", { isMonitoringParent: true });
		expect((await crmRow())?.isMonitoringParent).toBe(false);
	});
});
