import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { financeData, pmbData, students } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

describe("Rumah Juang: penempatan CRM & keputusan per 3 bulan Finance", () => {
	const tokens: Record<string, string> = {};
	let activeId: number;
	let waitingId: number;

	const call = (
		id: number,
		role: string,
		path: string,
		method: string,
		body: unknown,
	) =>
		app.handle(
			new Request(`http://localhost/students/${id}/rumah-juang/${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${tokens[role]}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
			}),
		);
	const patch = (id: number, role: string, tahap = "dicari") =>
		call(id, role, "penempatan", "PATCH", { tahap, tempat: "Rumah A" });
	const putusan = (id: number, role: string, keputusan: string) =>
		call(id, role, "keputusan", "POST", { keputusan });

	beforeAll(async () => {
		await Bun.sleep(2000); // tunggu DDL startup dari import `app`
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s/:role", ({ jwt, params }: any) =>
				jwt.sign({
					id: 1,
					username: params.role,
					role: params.role,
					roles: [params.role],
				}),
			);
		for (const role of ["crm", "pmb", "finance"]) {
			tokens[role] = await (
				await signer.handle(new Request(`http://localhost/s/${role}`))
			).text();
		}
		const [a] = await db
			.insert(students)
			.values({ name: "TEST RJ Aktif", program: "Indonesia", cohort: 17 })
			.returning();
		const [w] = await db
			.insert(students)
			.values({
				name: "TEST RJ Waiting",
				program: "Indonesia",
				cohort: 17,
				studentStatus: "menunggu_pembayaran",
			})
			.returning();
		activeId = a.id;
		waitingId = w.id;
	});

	afterAll(async () => {
		for (let attempt = 0; attempt < 5; attempt++) {
			try {
				for (const id of [activeId, waitingId]) {
					await db.delete(financeData).where(eq(financeData.studentId, id));
					await db.delete(pmbData).where(eq(pmbData.studentId, id));
					await db.delete(students).where(eq(students.id, id));
				}
				return;
			} catch {
				await Bun.sleep(1000);
			}
		}
	});

	it("PMB dan Finance tidak boleh mengatur penempatan (403)", async () => {
		expect((await patch(activeId, "pmb")).status).toBe(403);
		expect((await patch(activeId, "finance")).status).toBe(403);
	});

	it("CRM ditolak untuk mahasiswa waiting list (400)", async () => {
		expect((await patch(waitingId, "crm")).status).toBe(400);
	});

	it("CRM ditolak bila mahasiswa tidak memilih Rumah Juang (400)", async () => {
		await db.insert(pmbData).values({ studentId: activeId, rumahJuang: false });
		expect((await patch(activeId, "crm")).status).toBe(400);
	});

	it("CRM menyimpan penempatan untuk peserta", async () => {
		await db
			.update(pmbData)
			.set({ rumahJuang: true })
			.where(eq(pmbData.studentId, activeId));
		expect((await patch(activeId, "crm", "dimasukkan")).status).toBe(200);
		const row = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, activeId),
		});
		expect(row?.rumahJuangTahap).toBe("dimasukkan");
		expect(row?.rumahJuangTempat).toBe("Rumah A");
	});

	it("Keputusan: hanya Finance, perlu lunas, lanjut = periode berikutnya, berhenti = nonaktif", async () => {
		expect((await putusan(activeId, "crm", "lanjut")).status).toBe(403);
		await db.insert(financeData).values({
			studentId: activeId,
			rumahJuangAktif: true,
			rumahJuangStatus: false,
		});
		expect((await putusan(activeId, "finance", "lanjut")).status).toBe(400);
		await db
			.update(financeData)
			.set({ rumahJuangStatus: true })
			.where(eq(financeData.studentId, activeId));
		expect((await putusan(activeId, "finance", "lanjut")).status).toBe(200);
		let fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, activeId),
		});
		expect(fin?.rumahJuangPeriode).toBe(2);
		expect(fin?.rumahJuangStatus).toBe(false);
		await db
			.update(financeData)
			.set({ rumahJuangStatus: true })
			.where(eq(financeData.studentId, activeId));
		expect((await putusan(activeId, "finance", "berhenti")).status).toBe(200);
		fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, activeId),
		});
		expect(fin?.rumahJuangAktif).toBe(false);
		expect(fin?.rumahJuangKeputusan).toBe("berhenti");
	});
});
