/**
 * Master gambar contoh pas foto: baca untuk semua, tulis hanya PMB/superadmin.
 * Gambar contoh asli disisihkan selama uji, lalu dikembalikan.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { pasFotoExamples } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const PNG = Uint8Array.from(
	atob(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	),
	(c) => c.charCodeAt(0),
);
const user = await db.query.users.findFirst();
const uid = user?.id ?? 0;
const KEY = "pas_foto_merah";
// Disisihkan dari tabel agar rute hapus tidak ikut menghapus berkas aslinya
const asli = await db
	.delete(pasFotoExamples)
	.where(eq(pasFotoExamples.typeKey, KEY))
	.returning();

const call = (token: string, method: string, path: string, body?: FormData) =>
	app.handle(
		new Request(`http://localhost/pas-foto-contoh${path}`, {
			method,
			headers: { Authorization: `Bearer ${token}` },
			body,
		}),
	);
const form = (file: File) => {
	const f = new FormData();
	f.append("file", file);
	return f;
};

afterAll(async () => {
	await call(await tokenFor("pmb", uid), "DELETE", `/${KEY}`);
	if (asli.length) await db.insert(pasFotoExamples).values(asli);
});

describe("master contoh pas foto", () => {
	it("mahasiswa boleh membaca 4 jenis, tapi tidak boleh mengubah", async () => {
		const t = await tokenFor("mahasiswa", uid);
		const r = await call(t, "GET", "");
		const j: any = await r.json();
		expect(j.data.length).toBe(4);
		const put = await call(
			t,
			"PUT",
			`/${KEY}`,
			form(new File([PNG], "a.png", { type: "image/png" })),
		);
		expect(put.status).toBe(403);
		expect((await call(t, "DELETE", `/${KEY}`)).status).toBe(403);
		const ak = await tokenFor("akademik", uid);
		const putAk = await call(
			ak,
			"PUT",
			`/${KEY}`,
			form(new File([PNG], "a.png", { type: "image/png" })),
		);
		expect(putAk.status).toBe(403);
	});

	it("pmb mengganti lalu mengembalikan ke bawaan", async () => {
		const t = await tokenFor("pmb", uid);
		const put = await call(
			t,
			"PUT",
			`/${KEY}`,
			form(new File([PNG], "contoh.png", { type: "image/png" })),
		);
		expect(put.status).toBe(200);
		let list: any = await (await call(t, "GET", "")).json();
		expect(list.data.find((x: any) => x.key === KEY).customUrl).toMatch(
			/^\/files\/.+\/download$/,
		);

		expect((await call(t, "DELETE", `/${KEY}`)).status).toBe(200);
		list = await (await call(t, "GET", "")).json();
		expect(list.data.find((x: any) => x.key === KEY).customUrl).toBeNull();
	});

	it("menolak berkas bukan gambar dan jenis tidak dikenal", async () => {
		const t = await tokenFor("pmb", uid);
		const pdf = await call(
			t,
			"PUT",
			`/${KEY}`,
			form(new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" })),
		);
		expect(pdf.status).toBeGreaterThanOrEqual(400);
		const bad = await call(
			t,
			"PUT",
			"/tidak_ada",
			form(new File([PNG], "a.png", { type: "image/png" })),
		);
		expect(bad.status).toBe(404);
	});
});
