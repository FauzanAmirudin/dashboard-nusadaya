/**
 * Unggah pas foto wajib gambar JPG/JPEG/PNG (PDF ditolak); berkas lain tetap PDF.
 * Menulis ke DB lokal (mahasiswa 250001) lalu memulihkannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { pmbData, pmbDocuments, students, users } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";

const PNG = Uint8Array.from(
	atob(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	),
	(c) => c.charCodeAt(0),
);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "250001"),
});
const sid = student?.id ?? 0;
const staff = await db.query.users.findFirst({
	where: eq(users.role, "pmb"),
});
const before = await db.query.pmbData.findFirst({
	where: eq(pmbData.studentId, sid),
});

async function pmbToken() {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({
				id: staff?.id,
				username: "pmb_uji",
				role: "pmb",
				roles: ["pmb"],
			}),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const upload = async (file: File, documentKey: string) => {
	const f = new FormData();
	f.append("file", file);
	f.append("documentKey", documentKey);
	return app.handle(
		new Request(`http://localhost/students/${sid}/pmb/documents`, {
			method: "POST",
			headers: { Authorization: `Bearer ${await pmbToken()}` },
			body: f,
		}),
	);
};

afterAll(async () => {
	const docs = await db
		.select()
		.from(pmbDocuments)
		.where(eq(pmbDocuments.studentId, sid));
	const mine = docs.filter((d) => d.documentKey === "pas_foto_merah");
	for (const d of mine) {
		const m = d.fileUrl?.match(/\/files\/([^/]+)\/download/);
		if (m) await fileService.deleteFile(m[1]).catch(() => {});
	}
	if (mine.length)
		await db.delete(pmbDocuments).where(
			inArray(
				pmbDocuments.id,
				mine.map((d) => d.id),
			),
		);
	if (before) {
		const { id: _i, studentId: _s, ...rest } = before;
		await db.update(pmbData).set(rest).where(eq(pmbData.studentId, sid));
	}
});

describe("unggah pas foto", () => {
	it("menolak PDF untuk pas foto", async () => {
		const r = await upload(
			new File(["%PDF-1.4"], "foto.pdf", { type: "application/pdf" }),
			"pas_foto_merah",
		);
		expect(r.status).toBe(400);
	});

	it("menerima PNG untuk pas foto dan menandai jenisnya", async () => {
		const r = await upload(
			new File([PNG], "foto.png", { type: "image/png" }),
			"pas_foto_merah",
		);
		expect(r.status).toBe(200);
		const row = await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, sid),
		});
		expect(row?.pasFotoMerah).toBe(true);
		const doc = (
			await db
				.select()
				.from(pmbDocuments)
				.where(eq(pmbDocuments.studentId, sid))
		).find((d) => d.documentKey === "pas_foto_merah");
		expect(doc?.isVerified).toBe(true); // unggahan staf PMB langsung terverifikasi
	});

	it("berkas non-foto tetap wajib PDF", async () => {
		// KTP & KK PMB boleh foto (perbaikan PMB); berkas lain seperti ijazah tetap PDF
		const r = await upload(
			new File([PNG], "ijazah.png", { type: "image/png" }),
			"ijazah",
		);
		expect(r.status).toBe(400);
	});
});
