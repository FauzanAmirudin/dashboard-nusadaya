import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	agencyPayments,
	financeDocuments,
	internshipData,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

describe("Buku pembayaran ke agensi mitra (Finance)", () => {
	let financeToken: string;
	let magangToken: string;
	let studentId: number;

	const sign = async (role: string) => {
		const u = await db.query.users.findFirst({
			where: eq(users.role, role as never),
		});
		const signer = new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: { jwt: { sign: (p: object) => Promise<string> } }) =>
				jwt.sign({
					id: u?.id || 1,
					username: u?.username || role,
					role,
					roles: [role],
				}),
			);
		return (await signer.handle(new Request("http://localhost/s"))).text();
	};

	const url = (p: string) =>
		`http://localhost/students/${studentId}/finance/agency-ledger${p}`;
	const json = (method: string, p: string, token: string, body?: object) =>
		app.handle(
			new Request(url(p), {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: body ? JSON.stringify(body) : undefined,
			}),
		);
	const pay = (
		token: string,
		nominal: number,
		opts: {
			withFile?: boolean;
			date?: string;
			name?: string;
			text?: string;
		} = {},
	) => {
		const { withFile = true, date = "2026-12-01", name = "bukti.pdf" } = opts;
		const fd = new FormData();
		fd.append("nominal", String(nominal));
		fd.append("paidDate", date);
		if (withFile) {
			fd.append(
				"file",
				new File(
					[new TextEncoder().encode(opts.text ?? "%PDF-1.4\n%%EOF\n")],
					name,
					{ type: "application/pdf" },
				),
			);
		}
		return app.handle(
			new Request(url("/payments"), {
				method: "POST",
				headers: { Authorization: `Bearer ${token}` },
				body: fd,
			}),
		);
	};
	const flags = () =>
		db.query.internshipData.findFirst({
			where: eq(internshipData.studentId, studentId),
		});

	beforeAll(async () => {
		await Bun.sleep(2000);
		financeToken = await sign("finance");
		magangToken = await sign("magang");
		studentId = (await buatMahasiswaUji()).id;
	});

	afterAll(async () => {
		const rows = await db
			.select()
			.from(agencyPayments)
			.where(eq(agencyPayments.studentId, studentId));
		for (const r of rows) {
			const docs = await db
				.select()
				.from(financeDocuments)
				.where(eq(financeDocuments.documentKey, `agen_bayar_${r.id}`));
			for (const d of docs) {
				const fid = d.fileUrl.match(/\/files\/([^/]+)\/download/)?.[1];
				if (fid) await fileService.deleteFile(fid).catch(() => {});
			}
		}
		await hapusMahasiswaUji(studentId);
	});

	it("menolak pembayaran sebelum total diisi", async () => {
		await json("PUT", "/total", financeToken, { total: 0 });
		expect((await pay(financeToken, 1000)).status).toBe(400);
	});

	it("menolak pembayaran tanpa bukti", async () => {
		await json("PUT", "/total", financeToken, { total: 1000 });
		expect(
			(await pay(financeToken, 500, { withFile: false })).status,
		).toBeGreaterThanOrEqual(400);
	});

	it("Magang tidak boleh menulis", async () => {
		expect(
			(await json("PUT", "/total", magangToken, { total: 5 })).status,
		).toBe(403);
		expect((await pay(magangToken, 100)).status).toBe(403);
	});

	it("menolak berkas yang bukan PDF asli dan tanggal yang tidak nyata", async () => {
		await json("PUT", "/total", financeToken, { total: 1000 });
		expect((await pay(financeToken, 100, { text: "bukan pdf" })).status).toBe(
			400,
		);
		expect((await pay(financeToken, 100, { date: "2026-02-31" })).status).toBe(
			400,
		);
	});

	it("Magang tidak boleh menghapus pembayaran", async () => {
		await json("PUT", "/total", financeToken, { total: 1000 });
		const ok = await pay(financeToken, 100);
		const id = ((await ok.json()) as { data: { payments: { id: number }[] } })
			.data.payments[0].id;
		expect((await json("DELETE", `/payments/${id}`, magangToken)).status).toBe(
			403,
		);
		expect((await json("DELETE", `/payments/${id}`, financeToken)).status).toBe(
			200,
		);
	});

	it("kunci asing agency_payments memakai ON DELETE CASCADE", async () => {
		const rows = (await db.execute(
			sql`SELECT confdeltype FROM pg_constraint WHERE conname = 'agency_payments_student_id_fkey'`,
		)) as unknown as { confdeltype: string }[];
		expect(rows[0]?.confdeltype).toBe("c");
	});

	it("belum lunas bila belum sesuai total, lunas otomatis bila sesuai", async () => {
		await json("PUT", "/total", financeToken, { total: 1000 });

		const r1 = await pay(financeToken, 400);
		expect(r1.status).toBe(200);
		let f = await flags();
		expect(f?.agenDpPaid).toBe(true);
		expect(f?.agenPelunasanPaid).toBe(false);

		expect((await pay(financeToken, 700)).status).toBe(400);

		const r2 = await pay(financeToken, 600);
		const body = (await r2.json()) as {
			data: { lunas: boolean; sisa: number; payments: { id: number }[] };
		};
		expect(body.data.lunas).toBe(true);
		expect(body.data.sisa).toBe(0);
		f = await flags();
		expect(f?.agenPelunasanPaid).toBe(true);

		// Total tidak boleh di bawah yang sudah terbayar.
		expect(
			(await json("PUT", "/total", financeToken, { total: 500 })).status,
		).toBe(400);

		// Menghapus satu pembayaran mengembalikan status ke belum lunas.
		const del = await json(
			"DELETE",
			`/payments/${body.data.payments[1].id}`,
			financeToken,
		);
		expect(del.status).toBe(200);
		f = await flags();
		expect(f?.agenPelunasanPaid).toBe(false);
	});
});
