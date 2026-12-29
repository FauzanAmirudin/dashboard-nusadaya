import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { students, users } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";

describe("Waiting list: unggah bukti pembayaran DP (opsional)", () => {
	let financeToken: string;
	let akademikToken: string;
	let waitingId: number;
	let activeId: number;

	const sign = async (role: string) => {
		const u = await db.query.users.findFirst({
			where: eq(users.role, role as any),
		});
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) =>
				jwt.sign({
					id: u?.id || 1,
					username: u?.username || role,
					role,
					roles: [role],
				}),
			);
		return (await signer.handle(new Request("http://localhost/s"))).text();
	};

	const upload = (id: number, token: string, name: string, bytes: BlobPart) => {
		const form = new FormData();
		form.append("file", new File([bytes], name));
		return app.handle(
			new Request(`http://localhost/finance/waiting-list/${id}/bukti`, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}` },
				body: form,
			}),
		);
	};

	beforeAll(async () => {
		await Bun.sleep(2000);
		financeToken = await sign("finance");
		akademikToken = await sign("akademik");
		const [w] = await db
			.insert(students)
			.values({
				name: "TEST Bukti DP",
				program: "Indonesia",
				cohort: 17,
				studentStatus: "menunggu_pembayaran",
			})
			.returning();
		const [a] = await db
			.insert(students)
			.values({
				name: "TEST Bukti Aktif",
				program: "Indonesia",
				cohort: 17,
				studentStatus: "aktif",
			})
			.returning();
		waitingId = w.id;
		activeId = a.id;
	});

	afterAll(async () => {
		for (let attempt = 0; attempt < 5; attempt++) {
			try {
				await db.delete(students).where(eq(students.id, waitingId));
				await db.delete(students).where(eq(students.id, activeId));
				return;
			} catch {
				await Bun.sleep(1000);
			}
		}
	});

	it("role selain finance ditolak 403", async () => {
		const res = await upload(waitingId, akademikToken, "bukti.pdf", "%PDF-1.4");
		expect(res.status).toBe(403);
	});

	it("mahasiswa yang bukan waiting list ditolak 400", async () => {
		const res = await upload(activeId, financeToken, "bukti.pdf", "%PDF-1.4");
		expect(res.status).toBe(400);
	});

	it("format selain PDF/JPG/PNG ditolak 400", async () => {
		const res = await upload(waitingId, financeToken, "bukti.exe", "MZ");
		expect(res.status).toBe(400);
	});

	it("finance + waiting list + PDF valid: sukses dan mengembalikan URL berkas", async () => {
		const res = await upload(
			waitingId,
			financeToken,
			"bukti.pdf",
			"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF",
		);
		expect(res.status).toBe(200);
		const json: any = await res.json();
		expect(json.data.url).toMatch(/^\/files\/.+\/download$/);
		await fileService.deleteFile(json.data.url.split("/")[2]);
	});
});
