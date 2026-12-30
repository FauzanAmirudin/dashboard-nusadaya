/** Jalur tulis divisi hanya untuk peran divisinya (temuan 30 Des 2026). */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { Elysia } from "elysia";
import { app } from "../src";
import { JWT_SECRET } from "../src/middleware/auth";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

let mhs: Awaited<ReturnType<typeof buatMahasiswaUji>>;
beforeAll(async () => {
	mhs = await buatMahasiswaUji();
});
afterAll(async () => {
	if (mhs) await hapusMahasiswaUji(mhs.id);
});

async function status(role: string, method: string, path: string) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id: 999999, username: "uji", role, roles: [role] }),
		);
	const token = await (
		await signer.handle(new Request("http://localhost/t"))
	).text();
	const res = await app.handle(
		new Request(`http://localhost${path.replace(":id", String(mhs.id))}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: method === "DELETE" ? undefined : "{}",
		}),
	);
	return res.status;
}

describe("hak tulis per divisi", () => {
	// [method, path, peran yang boleh]. ID 0 tidak ada: yang boleh tidak mengubah apa pun.
	const JALUR: [string, string, string[]][] = [
		["POST", "/students/:id/finance/acc", ["finance"]],
		["POST", "/students/:id/academic/publish-khs", ["akademik"]],
		["POST", "/students/:id/academic/calculate-grades", ["akademik"]],
		["POST", "/students/:id/academic/sync-to-magang", ["akademik"]],
		["DELETE", "/attendance/sessions/0", ["akademik", "dosen"]],
		// Rekap kehadiran = syarat persetujuan pembiasaan CRM: reset hanya Akademik
		// (aturan main, lebih ketat dari guard umum presensi akademik+dosen)
		["DELETE", "/attendance/academic-data/:id", ["akademik"]],
		["DELETE", "/courses/0/meetings/0/activities/0", ["akademik", "dosen"]],
	];
	for (const [method, path, boleh] of JALUR) {
		it(`${method} ${path}`, async () => {
			for (const role of ["finance", "akademik", "dosen", "crm", "magang"]) {
				const s = await status(role, method, path);
				if (boleh.includes(role)) expect(s).not.toBe(403);
				else expect(s).toBe(403);
			}
		});
	}
	it("ODS tetap untuk CRM", async () => {
		const path = "/attendance/mahasiswa/:id/ods/0";
		expect(await status("crm", "PATCH", path)).not.toBe(403);
		expect(await status("finance", "PATCH", path)).toBe(403);
	});
});
