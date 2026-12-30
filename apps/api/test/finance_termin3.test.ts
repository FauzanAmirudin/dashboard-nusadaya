import { afterAll, beforeAll, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { financeData, users } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

let id = 0;
let token = "";

const call = async (path: string, init: RequestInit = {}) => {
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			...init,
			headers: { Authorization: `Bearer ${token}` },
		}),
	);
	return (await res.json()) as any;
};
const termin3 = async () =>
	(await call(`/finance/student/${id}`)).data.finance.termin3;

beforeAll(async () => {
	id = (await buatMahasiswaUji()).id;
	await db
		.update(financeData)
		.set({ metodePembayaran: "mandiri", mandiriInterviewNominal: 5_000_000 })
		.where(eq(financeData.studentId, id));
	const u = await db.query.users.findFirst({
		where: eq(users.role, "finance"),
	});
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s", ({ jwt }: any) =>
			jwt.sign({ id: u?.id, username: u?.username, role: "finance" }),
		);
	token = await (await signer.handle(new Request("http://localhost/s"))).text();
});

afterAll(() => hapusMahasiswaUji(id));

it("termin 3 lunas cukup dengan bukti bayar, tanpa dokumen kontrak dan suhan", async () => {
	expect((await termin3()).isLunas).toBe(false);

	const form = new FormData();
	form.append("documentKey", "mandiri_interview");
	form.append("file", new File(["%PDF-1.4\n%%EOF"], "bukti.pdf"));
	const up = await call(`/students/${id}/finance/documents`, {
		method: "POST",
		body: form,
	});
	expect(up.success).toBe(true);

	const lunas = await termin3();
	expect(lunas.isLunas).toBe(true);
	expect(lunas.suhanStatus).toBe(false);
	expect(lunas.buktiBayarUrl).toContain("/files/");

	// Hapus berkas fisik; barisnya ikut terhapus bersama mahasiswa uji
	await fileService.deleteFile(lunas.buktiBayarUrl.split("/")[2]);
});
