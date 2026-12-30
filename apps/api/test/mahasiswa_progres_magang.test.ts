/**
 * Progres Magang di portal mahasiswa memakai aturan yang sama dengan ACC Magang:
 * Suhan hanya untuk Taiwan, surat gap year hanya untuk mahasiswa gap year.
 * Hanya membaca DB lokal.
 */
import { describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, ilike, isNotNull, not } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { students } from "../src/db/schema";
import { getInternshipChecks } from "../src/lib/magang-sync";
import { JWT_SECRET } from "../src/middleware/auth";

describe("Jumlah syarat Magang", () => {
	it.each([
		["Taiwan", false, 13, 15],
		["Taiwan", true, 14, 15],
		["Malaysia", false, 13, 14],
		["Malaysia", true, 14, 14],
	] as const)("%s, gap year %p", (negara, gapYear, praPaspor, dokumen) => {
		const r = getInternshipChecks({ suhanReady: true }, gapYear, negara);
		expect(r.praPaspor).toEqual({ completed: 0, total: praPaspor });
		expect(r.dokumen).toEqual({
			completed: negara === "Taiwan" ? 1 : 0,
			total: dokumen,
		});
		expect(r.total).toBe(praPaspor + dokumen);
	});
});

describe("Portal mahasiswa mengirim jumlah & negara tujuan yang benar", () => {
	const taiwan = ilike(students.destinationCountry, "%taiwan%");
	it.each([
		["Taiwan", taiwan, 15],
		["selain Taiwan", not(taiwan), 14],
	] as const)("%s", async (_nama, filter, total) => {
		const mhs = await db.query.students.findFirst({
			where: and(isNotNull(students.studentUserId), filter),
		});
		if (!mhs) throw new Error("Tidak ada mahasiswa contoh di DB lokal");
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/t", ({ jwt }) =>
				jwt.sign({ id: mhs.studentUserId as number, role: "mahasiswa" }),
			);
		const token = await (
			await signer.handle(new Request("http://localhost/t"))
		).text();
		const get = async (path: string) =>
			(
				await app.handle(
					new Request(`http://localhost/mahasiswa${path}`, {
						headers: { Authorization: `Bearer ${token}` },
					}),
				)
			).json();

		expect((await get("/progress")).data.internship.mainTotal).toBe(total);
		expect((await get("/panel/magang")).data.destinationCountry).toBe(
			mhs.destinationCountry,
		);
	});
});
