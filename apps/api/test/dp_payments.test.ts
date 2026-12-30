import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { financeData, pmbPaymentPlan, students, users } from "../src/db/schema";
import { archiveOverdueWaitingStudents } from "../src/lib/waiting-list";
import { JWT_SECRET } from "../src/middleware/auth";
import {
	ANGKATAN_UJI,
	buatMahasiswaUji,
	hapusMahasiswaUji,
} from "./mahasiswa-uji";

const NIM_UJI = `UJI-${crypto.randomUUID()}`;
const TANGGAL = "2026-12-01";
let id = 0;
const token: Record<string, string> = {};

const call = async (
	method: string,
	path: string,
	body?: unknown,
	role = "finance",
) => {
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token[role]}`,
				...(body ? { "Content-Type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		}),
	);
	return { status: res.status, json: (await res.json()) as any };
};
const bayar = (nominal: number, extra = {}, role = "finance") =>
	call(
		"POST",
		`/finance/waiting-list/${id}/payments`,
		{ nominal, paidDate: TANGGAL, method: "tunai", ...extra },
		role,
	);
const mhs = async () =>
	(await db.query.students.findFirst({ where: eq(students.id, id) }))!;
const plan = async () =>
	(await db.query.pmbPaymentPlan.findFirst({
		where: eq(pmbPaymentPlan.studentId, id),
	}))!;
const antrean = async () =>
	(await call("GET", "/finance/waiting-list?archived=false")).json.data.find(
		(r: any) => r.id === id,
	);
const tampil = async (mode: string) =>
	(
		await call(
			"GET",
			`/students?all=true&cohort=${ANGKATAN_UJI}${mode}`,
			undefined,
			"pmb",
		)
	).json.data.some((r: any) => r.student.id === id);
const realisasiDp = async () =>
	(
		await call(
			"GET",
			`/finance/projections?cohort=${ANGKATAN_UJI}&startDate=2026-12-01&endDate=2026-12-31`,
		)
	).json.data.streams.find((s: any) => s.category === "pmb").realisasi;

beforeAll(async () => {
	id = (
		await buatMahasiswaUji({ nim: null, studentStatus: "menunggu_pembayaran" })
	).id;
	await db.insert(pmbPaymentPlan).values({
		studentId: id,
		pendaftaranDp: 10_000_000,
		totalDp: 10_000_000,
	});
	await db
		.update(financeData)
		.set({ registrasiNominal: 10_000_000 })
		.where(eq(financeData.studentId, id));
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s/:id/:role", ({ jwt, params }: any) =>
			jwt.sign({ id: Number(params.id), username: "uji", role: params.role }),
		);
	for (const role of ["finance", "pmb"] as const) {
		const u = await db.query.users.findFirst({ where: eq(users.role, role) });
		const res = await signer.handle(
			new Request(`http://localhost/s/${u?.id}/${role}`),
		);
		token[role] = await res.text();
	}
});

afterAll(async () => {
	await db.update(students).set({ nim: NIM_UJI }).where(eq(students.id, id));
	await hapusMahasiswaUji(id);
});

describe("DP dicicil di antrean Finance", () => {
	it("belum bayar: tidak tampil di PMB; selain Finance ditolak", async () => {
		expect(await tampil("&includeWaiting=dp")).toBe(false);
		expect((await bayar(1_000_000, {}, "pmb")).status).toBe(403);
	});

	it("cicilan pertama: tampil di PMB, tetap di antrean, belum aktif", async () => {
		const res = await bayar(1_000_000, { dueDate: "2027-01-15" });
		expect(res.json).toMatchObject({ lunas: false, sisa: 9_000_000 });
		const s = await mhs();
		expect(s.studentStatus).toBe("menunggu_pembayaran");
		expect(s.nim).toBeNull();
		expect(await tampil("&includeWaiting=dp")).toBe(true);
		expect(await tampil("")).toBe(false);
		expect(await antrean()).toMatchObject({ totalPaid: 1_000_000 });
		expect((await plan()).billingDueDate?.toLocaleDateString("sv-SE")).toBe(
			"2027-01-15",
		);
		expect(await realisasiDp()).toBe(1_000_000);
	});

	it("batas bayar sisa lewat: tidak diarsipkan; ubah tagihan tidak mengatur ulang batas", async () => {
		const lewat = new Date(Date.now() - 86_400_000);
		await db
			.update(pmbPaymentPlan)
			.set({ billingDueDate: lewat })
			.where(eq(pmbPaymentPlan.studentId, id));
		await archiveOverdueWaitingStudents();
		expect((await mhs()).isArchived).toBe(false);
		expect(await antrean()).toMatchObject({ isOverdue: true });
		await call("PATCH", `/finance/waiting-list/${id}/billing`, {
			billingType: "tunai",
			nominal: 10_000_000,
		});
		expect((await plan()).billingDueDate?.getTime()).toBe(lewat.getTime());
	});

	it("salah catat bisa dihapus, lalu hilang lagi dari PMB", async () => {
		const [p] = (await antrean()).payments;
		const url = `/finance/waiting-list/${id}/payments/${p.id}`;
		expect((await call("DELETE", url)).status).toBe(200);
		expect((await call("DELETE", url)).status).toBe(404);
		expect(await tampil("&includeWaiting=dp")).toBe(false);
	});

	it("melebihi sisa atau tanggal tidak sah ditolak", async () => {
		await bayar(3_000_000, { method: "rekening" });
		await bayar(2_000_000);
		expect((await bayar(5_000_001)).status).toBe(400);
		expect((await bayar(1, { paidDate: "2026-02-31" })).status).toBe(400);
		expect((await bayar(1, { paidDate: "2026-13-45" })).status).toBe(400);
		expect((await bayar(1, { proofUrl: "javascript:x" })).status).toBe(400);
	});

	it("dua pelunasan bersamaan: satu diterima, lalu lunas dan aktif", async () => {
		const hasil = await Promise.all([bayar(5_000_000), bayar(5_000_000)]);
		expect(hasil.map((h) => h.status).sort()).toEqual([200, 400]);
		const s = await mhs();
		expect(s.studentStatus).toBe("aktif");
		expect(s.nim).toBeTruthy();
		expect((await plan()).statusDp).toBe(true);
		expect(await antrean()).toBeUndefined();
		const detail = await call("GET", `/finance/student/${id}`);
		expect(detail.json.data.dpPayments).toHaveLength(3);
		expect(detail.json.data.finance.termin1.status).toBe(true);
		expect(await realisasiDp()).toBe(10_000_000);
	});

	it("sesudah lunas: tidak bisa mencatat atau menghapus pembayaran", async () => {
		const [p] = (await call("GET", `/finance/student/${id}`)).json.data
			.dpPayments;
		expect((await bayar(1)).status).toBe(400);
		const res = await call(
			"DELETE",
			`/finance/waiting-list/${id}/payments/${p.id}`,
		);
		expect(res.status).toBe(400);
	});
});
