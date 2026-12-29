/**
 * Pengelolaan akun mahasiswa oleh akademik (8 Des 2026).
 * Akademik boleh melihat & mengubah username/email/WA/password akun mahasiswa;
 * nama, peran, tambah, dan hapus ditolak. Uji integrasi dengan DB lokal:
 * data asli akun uji disimpan dulu dan dipulihkan di akhir.
 */
import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { usersRoutes } from "../src/routes/users";

const appAs = (actor: unknown) =>
	new Elysia().derive(() => ({ user: actor })).use(usersRoutes);

const call = (
	app: ReturnType<typeof appAs>,
	method: string,
	path: string,
	body?: unknown,
) =>
	app
		.handle(
			new Request(`http://localhost/manage-users${path}`, {
				method,
				headers: { "content-type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body),
			}),
		)
		.then(async (r) => ({ status: r.status, json: (await r.json()) as any }));

describe("Akademik mengelola akun mahasiswa", () => {
	it("lihat & ubah boleh; nama, peran, tambah, hapus ditolak", async () => {
		const akd = (await db.query.users.findFirst({
			where: eq(users.role, "akademik"),
		}))!;
		const mhs = (await db.query.users.findFirst({
			where: eq(users.role, "mahasiswa"),
		}))!;
		expect(akd).toBeTruthy();
		expect(mhs).toBeTruthy();
		const orig = { phone: mhs.phone, updatedAt: mhs.updatedAt };
		const app = appAs(akd);

		try {
			const list = await call(app, "GET", "/");
			expect(list.status).toBe(200);
			const row = list.json.data.find((u: any) => u.id === mhs.id);
			expect(row).toBeTruthy();
			expect("nim" in row).toBe(true);

			const ok = await call(app, "PATCH", `/${mhs.id}`, {
				phone: "081200000999",
			});
			expect(ok.status).toBe(200);

			const role = await call(app, "PATCH", `/${mhs.id}`, { role: "pa" });
			expect(role.status).toBe(403);

			const name = await call(app, "PATCH", `/${mhs.id}`, {
				fullName: `${mhs.fullName} X`,
			});
			expect(name.status).toBe(400);

			const del = await call(app, "DELETE", `/${mhs.id}`);
			expect(del.status).toBe(403);

			const add = await call(app, "POST", "/", {
				username: "uji_mhs_baru_x",
				password: "Rahasia123!",
				fullName: "Uji",
				role: "mahasiswa",
			});
			expect(add.status).toBe(403);
		} finally {
			await db
				.update(users)
				.set({ phone: orig.phone, updatedAt: orig.updatedAt })
				.where(eq(users.id, mhs.id));
		}
	});
});
