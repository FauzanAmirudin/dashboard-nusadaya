import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { financeBankAccounts, users } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

describe("Master rekening tagihan DP (Panel Finance)", () => {
	let financeToken: string;
	let akademikToken: string;
	let originalDefaultId: number | undefined;
	const createdIds: number[] = [];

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

	const call = (
		method: string,
		path: string,
		token: string,
		body?: Record<string, unknown>,
	) =>
		app.handle(
			new Request(`http://localhost/finance/master/bank-accounts${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);

	const defaults = async () =>
		(await db.select().from(financeBankAccounts)).filter((a) => a.isDefault);

	beforeAll(async () => {
		await Bun.sleep(2000);
		financeToken = await sign("finance");
		akademikToken = await sign("akademik");
		originalDefaultId = (await defaults())[0]?.id;
	});

	afterAll(async () => {
		if (createdIds.length) {
			await db
				.delete(financeBankAccounts)
				.where(inArray(financeBankAccounts.id, createdIds));
		}
		// Kembalikan rekening utama asli bila ada
		if (originalDefaultId) {
			await db
				.update(financeBankAccounts)
				.set({ isDefault: true })
				.where(eq(financeBankAccounts.id, originalDefaultId));
		}
	});

	const sample = (n: string) => ({
		bankName: `TEST BCA ${n}`,
		accountNumber: `99900${n}`,
		accountHolder: "TEST Nusadaya",
	});

	it("role selain finance/superadmin ditolak 403", async () => {
		expect((await call("GET", "", akademikToken)).status).toBe(403);
		expect((await call("POST", "", akademikToken, sample("0"))).status).toBe(
			403,
		);
	});

	it("isian kosong ditolak", async () => {
		const res = await call("POST", "", financeToken, {
			...sample("1"),
			bankName: "",
		});
		expect(res.status).not.toBe(200);
	});

	it("hanya satu rekening utama setelah dijadikan utama", async () => {
		const a: any = await (
			await call("POST", "", financeToken, sample("1"))
		).json();
		const b: any = await (
			await call("POST", "", financeToken, sample("2"))
		).json();
		createdIds.push(a.data.id, b.data.id);
		const res = await call("PATCH", `/${b.data.id}`, financeToken, {
			isDefault: true,
		});
		expect(res.status).toBe(200);
		const now = await defaults();
		expect(now.length).toBe(1);
		expect(now[0].id).toBe(b.data.id);
	});

	it("ubah isi rekening tanpa mengubah status utama", async () => {
		const id = createdIds[0];
		const res = await call("PATCH", `/${id}`, financeToken, {
			accountHolder: "TEST Nama Baru",
		});
		expect(res.status).toBe(200);
		const row = await db.query.financeBankAccounts.findFirst({
			where: eq(financeBankAccounts.id, id),
		});
		expect(row?.accountHolder).toBe("TEST Nama Baru");
		expect(row?.isDefault).toBe(false);
	});
});
