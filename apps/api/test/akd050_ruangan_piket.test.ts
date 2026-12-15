/**
 * AKD-050: ruangan (kelas, lab, area piket) dikelola Akademik (tambah, ubah nama, hapus).
 * Hanya akademik/superadmin yang boleh menulis; semua pengguna login boleh membaca.
 */
import { describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { dutyAreas } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const NAMA = "UJI Ruang Piket AKD-050";
const NAMA_BARU = "UJI Ruang Piket AKD-050 (ubah)";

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
		new Request(`http://localhost/scheduling${path}`, {
			method,
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
			body: body ? JSON.stringify(body) : undefined,
		}),
	);

describe("AKD-050 · ruangan piket dikelola Akademik", () => {
	it("tambah, tolak duplikat, ubah nama, hapus; peran lain ditolak", async () => {
		const akademik = await tokenFor("akademik", 1);
		const mahasiswa = await tokenFor("mahasiswa", 999999);
		try {
			const add = await call(akademik, "POST", "/duty-areas", { name: NAMA });
			expect(add.status).toBe(200);
			const created = (await add.json()).data;

			expect(
				(await call(akademik, "POST", "/duty-areas", { name: NAMA })).status,
			).toBe(409);
			expect(
				(await call(mahasiswa, "POST", "/duty-areas", { name: "Ruang Liar" }))
					.status,
			).toBe(403);

			const list = await (await call(mahasiswa, "GET", "/duty-areas")).json();
			expect(list.data.some((a: any) => a.name === NAMA)).toBe(true);

			const rename = await call(
				akademik,
				"PATCH",
				`/duty-areas/${created.id}`,
				{
					name: NAMA_BARU,
				},
			);
			expect(rename.status).toBe(200);
			expect((await rename.json()).data.name).toBe(NAMA_BARU);

			expect(
				(await call(mahasiswa, "DELETE", `/duty-areas/${created.id}`)).status,
			).toBe(403);
			expect(
				(await call(akademik, "DELETE", `/duty-areas/${created.id}`)).status,
			).toBe(200);
			const gone = await db.query.dutyAreas.findFirst({
				where: eq(dutyAreas.id, created.id),
			});
			expect(gone).toBeUndefined();
		} finally {
			await db
				.delete(dutyAreas)
				.where(inArray(dutyAreas.name, [NAMA, NAMA_BARU]));
		}
	});

	it("jenis ruangan: bawaan piket, bisa lab/kelas, jenis tak dikenal ditolak", async () => {
		const akademik = await tokenFor("akademik", 1);
		try {
			const bawaan = (
				await (
					await call(akademik, "POST", "/duty-areas", { name: NAMA })
				).json()
			).data;
			expect(bawaan.kind).toBe("piket");

			const lab = await call(akademik, "POST", "/duty-areas", {
				name: NAMA_BARU,
				kind: "lab",
			});
			expect((await lab.json()).data.kind).toBe("lab");

			const ubah = await call(akademik, "PATCH", `/duty-areas/${bawaan.id}`, {
				name: NAMA,
				kind: "kelas",
			});
			expect((await ubah.json()).data.kind).toBe("kelas");

			const salah = await call(akademik, "POST", "/duty-areas", {
				name: "UJI Ruang Jenis Salah",
				kind: "gudang",
			});
			expect(salah.status).toBeGreaterThanOrEqual(400);
		} finally {
			await db
				.delete(dutyAreas)
				.where(
					inArray(dutyAreas.name, [NAMA, NAMA_BARU, "UJI Ruang Jenis Salah"]),
				);
		}
	});
});
