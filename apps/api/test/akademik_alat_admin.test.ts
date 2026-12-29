/**
 * Alat admin Dashboard Akademik: hitung nilai massal, sinkron KHS ke Magang,
 * dan ekspor PDDIKTI hanya untuk Akademik/Superadmin (dosen ditolak).
 */
import { describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { Elysia } from "elysia";
import { app } from "../src";
import { JWT_SECRET } from "../src/middleware/auth";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const call = (token: string, method: string, path: string, body?: unknown) =>
	app.handle(
		new Request(`http://localhost/academic${path}`, {
			method,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: body ? JSON.stringify(body) : undefined,
		}),
	);

describe("Alat admin Dashboard Akademik", () => {
	it("dosen ditolak (403) di ketiga jalur; Akademik boleh ekspor", async () => {
		const dosen = await tokenFor("dosen", 43);
		const akademik = await tokenFor("akademik", 36);

		expect(
			(await call(dosen, "POST", "/calculate-all-grades", { cohort: 17 }))
				.status,
		).toBe(403);
		expect(
			(await call(dosen, "POST", "/sync-all-to-magang", { cohort: 17 })).status,
		).toBe(403);
		expect((await call(dosen, "GET", "/pddikti/export?type=khs")).status).toBe(
			403,
		);

		const exp = await call(
			akademik,
			"GET",
			"/pddikti/export?type=khs&cohort=17",
		);
		expect(exp.status).toBe(200);
		expect(exp.headers.get("content-type")).toContain("text/csv");
	});
});
