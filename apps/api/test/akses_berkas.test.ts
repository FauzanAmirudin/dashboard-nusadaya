/** Berkas pribadi hanya untuk pemiliknya, PA pembimbingnya, dan staf divisi. */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { files } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

let pemilik: Awaited<ReturnType<typeof buatMahasiswaUji>>;
let lain: typeof pemilik;
let ktp = "";
let foto = "";

const minta = async (
	siapa: [id: number, role: string] | null,
	path: string,
	body?: FormData,
) => {
	const headers: Record<string, string> = {};
	if (siapa) {
		const [id, role] = siapa;
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/t", ({ jwt }: any) =>
				jwt.sign({ id, username: "uji", role, roles: [role] }),
			);
		headers.Authorization = `Bearer ${await (await signer.handle(new Request("http://localhost/t"))).text()}`;
	}
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method: body ? "POST" : "GET",
			headers,
			body,
		}),
	);
	return res.status;
};
const pdf = () =>
	new File(["%PDF-1.4\n%%EOF"], "uji.pdf", { type: "application/pdf" });

beforeAll(async () => {
	pemilik = await buatMahasiswaUji();
	lain = await buatMahasiswaUji();
	const unggah = (visibility: "private" | "public") =>
		fileService.uploadFile({
			file: pdf(),
			studentId: pemilik.id,
			category: "identity",
			documentKey: "ktp",
			uploadedBy: pemilik.paId ?? undefined,
			visibility,
		});
	ktp = (await unggah("private")).id;
	foto = (await unggah("public")).id;
});

afterAll(async () => {
	for (const id of [ktp, foto]) {
		if (!id) continue;
		await fileService.deleteFile(id).catch(() => {});
		await db.delete(files).where(eq(files.id, id));
	}
	for (const m of [pemilik, lain]) if (m) await hapusMahasiswaUji(m.id);
});

describe("akses berkas", () => {
	it("berkas pribadi ditolak untuk orang lain, dibuka untuk yang berhak", async () => {
		const milik = pemilik.studentUserId as number;
		const asing = lain.studentUserId as number;
		for (const path of [
			`/files/${ktp}`,
			`/files/${ktp}/download`,
			`/students/${pemilik.id}/files`,
		]) {
			expect(await minta(null, path)).toBe(401);
			expect(await minta([asing, "mahasiswa"], path)).toBe(403);
			expect(await minta([asing, "pa"], path)).toBe(403);
			expect(await minta([milik, "mahasiswa"], path)).toBe(200);
			expect(await minta([pemilik.paId as number, "pa"], path)).toBe(200);
			expect(await minta([asing, "pmb"], path)).toBe(200);
		}
		expect(await minta(null, `/files/${foto}/download`)).toBe(200);
	});

	it("mahasiswa tidak bisa memakai unggah umum dan data staf", async () => {
		const saya: [number, string] = [lain.studentUserId as number, "mahasiswa"];
		const form = new FormData();
		form.append("file", pdf());
		form.append("category", "identity");
		form.append("studentId", String(pemilik.id));
		expect(await minta(saya, "/files/upload", form)).toBe(403);
		for (const path of ["/dashboard/summary", "/vocational/budget-requests"]) {
			expect(await minta(null, path)).toBe(401);
			expect(await minta(saya, path)).toBe(403);
			expect(await minta([saya[0], "dosen"], path)).toBe(200);
		}
	});
});
