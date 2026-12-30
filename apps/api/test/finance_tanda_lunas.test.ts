import { afterEach, beforeAll, beforeEach, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	dpPayments,
	financeData,
	financeSemesters,
	internshipData,
	pmbPaymentPlan,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

const JT = 1_000_000;
let token = "";
let id = 0;

const call = async (method: string, path: string, body?: unknown) => {
	const berkas = body instanceof FormData;
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				...(body && !berkas ? { "Content-Type": "application/json" } : {}),
			},
			body: berkas ? body : body ? JSON.stringify(body) : undefined,
		}),
	);
	return { status: res.status, json: (await res.json()) as any };
};
const keuangan = async () =>
	(await db.query.financeData.findFirst({
		where: eq(financeData.studentId, id),
	}))!;
const atur = (nilai: Partial<typeof financeData.$inferInsert>) =>
	db.update(financeData).set(nilai).where(eq(financeData.studentId, id));
const talangan = (stage: string, nominalPaid: number) =>
	call("POST", `/students/${id}/finance/talangan-installments`, {
		stage,
		nominalPaid,
	});
const SEMUA_LUNAS = {
	totalBiayaPendidikan: 30 * JT,
	registrasiStatus: true,
	mandiriSemesterStatus: true,
	mandiriInterviewStatus: true,
	mandiriKeberangkatanStatus: true,
	toeicStatus: true,
	pasporStatus: true,
};

beforeAll(async () => {
	const u = await db.query.users.findFirst({
		where: eq(users.role, "finance"),
	});
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s", ({ jwt }: any) => jwt.sign({ id: u?.id, role: "finance" }));
	token = await (await signer.handle(new Request("http://localhost/s"))).text();
});
beforeEach(async () => {
	id = (await buatMahasiswaUji()).id;
});
afterEach(() => hapusMahasiswaUji(id));

it("termin 3 talangan lunas saat pembayarannya penuh, lepas saat dihapus", async () => {
	await atur({
		metodePembayaran: "dana_talangan",
		talanganTipe: "2_tahap",
		t1InterviewNominal: 8 * JT,
	});
	await talangan("tahap_1", 5 * JT);
	expect((await keuangan()).t1InterviewStatus).toBe(false);
	const kedua = await talangan("tahap_1", 3 * JT);
	expect((await keuangan()).t1InterviewStatus).toBe(true);
	const url = `/students/${id}/finance/talangan-installments/${kedua.json.data.id}`;
	await call("PATCH", url, { nominalPaid: 2 * JT });
	expect((await keuangan()).t1InterviewStatus).toBe(false);
	await call("PATCH", url, { nominalPaid: 3 * JT });
	expect((await keuangan()).t1InterviewStatus).toBe(true);
	await call("DELETE", url);
	expect(await keuangan()).toMatchObject({
		t1InterviewStatus: false,
		t1InterviewPaidDate: null,
	});
});

it("semester 1 yang dialihkan ikut dihitung di tahap 1", async () => {
	await atur({
		metodePembayaran: "dana_talangan",
		talanganTipe: "2_tahap",
		t1InterviewNominal: 8 * JT,
		t1SemesterStatus: true,
	});
	await db.insert(financeSemesters).values({
		studentId: id,
		semesterNumber: 1,
		totalBilled: 12 * JT,
		isTalangan: true,
		status: "LUNAS",
	});
	await talangan("tahap_1", 8 * JT);
	expect((await keuangan()).t1InterviewStatus).toBe(false);
	await talangan("tahap_1", 12 * JT);
	expect((await keuangan()).t1InterviewStatus).toBe(true);
});

it("tanda lunas yang dicentang manual tidak dilepas oleh pembayaran sebagian", async () => {
	await atur({
		metodePembayaran: "dana_talangan",
		talanganTipe: "2_tahap",
		t1InterviewNominal: 8 * JT,
		t1InterviewStatus: true,
	});
	await talangan("tahap_1", 1 * JT);
	expect((await keuangan()).t1InterviewStatus).toBe(true);
});

it("termin 4 talangan penuh baru lunas bila visa sudah turun", async () => {
	await atur({
		metodePembayaran: "dana_talangan",
		talanganTipe: "1_tahap",
		talanganTotalPengajuan: 9 * JT,
	});
	const bayar = await talangan("tahap_2", 9 * JT);
	expect((await keuangan()).t2KeberangkatanStatus).toBe(false);
	await call(
		"DELETE",
		`/students/${id}/finance/talangan-installments/${bayar.json.data.id}`,
	);
	await db.insert(internshipData).values({ studentId: id, visaReady: true });
	await talangan("tahap_2", 9 * JT);
	expect((await keuangan()).t2KeberangkatanStatus).toBe(true);
});

it("ACC batal saat cicilan semester yang melunasi dihapus", async () => {
	const [sem] = await db
		.insert(financeSemesters)
		.values({ studentId: id, semesterNumber: 1, totalBilled: 6 * JT })
		.returning();
	await atur({
		...SEMUA_LUNAS,
		metodePembayaran: "mandiri",
		mandiriSemesterStatus: false,
	});
	const url = `/students/${id}/finance/semesters/${sem.id}/installments`;
	const cicilan = await call("POST", url, {
		nominalPaid: 6 * JT,
		status: "LUNAS",
	});
	expect((await keuangan()).status).toBe("AMAN");
	expect((await call("POST", `/students/${id}/finance/acc`)).status).toBe(200);

	await call("PATCH", `${url}/${cicilan.json.data.id}`, { notes: "cek" });
	expect(await keuangan()).toMatchObject({ isAcc: true, status: "ACC" });
	await call("DELETE", `${url}/${cicilan.json.data.id}`);
	expect(await keuangan()).toMatchObject({
		isAcc: false,
		accAt: null,
		status: "PROSES",
		mandiriSemesterStatus: false,
	});
});

it("ACC batal dan label statusnya ikut turun saat centang dilepas", async () => {
	await atur({
		...SEMUA_LUNAS,
		metodePembayaran: "mandiri",
		isAcc: true,
		status: "ACC",
	});
	await call("PATCH", `/students/${id}/finance`, { toeicStatus: false });
	expect(await keuangan()).toMatchObject({ isAcc: false, status: "PROSES" });
});

it("DP yang masih dicicil tidak bisa ditandai lunas lewat jalur mana pun", async () => {
	await db
		.update(students)
		.set({ studentStatus: "menunggu_pembayaran" })
		.where(eq(students.id, id));
	await db
		.insert(pmbPaymentPlan)
		.values({ studentId: id, pendaftaranDp: 10 * JT, totalDp: 10 * JT });
	await atur({ registrasiNominal: 10 * JT });
	const cicil = (nominal: number) =>
		db.insert(dpPayments).values({
			studentId: id,
			nominal,
			paidDate: "2026-12-01",
			method: "tunai",
		});
	await cicil(3 * JT);

	for (const [method, path, body] of [
		["PATCH", `/students/${id}/finance`, { registrasiStatus: true }],
		["PATCH", `/finance/student/${id}/registrasi`, { registrasiStatus: true }],
	] as const) {
		const res = await call(method, path, body);
		expect(res.status).toBe(400);
		expect(res.json.message).toContain("Rp 3.000.000 dari Rp 10.000.000");
	}
	const fd = new FormData();
	fd.append("documentKey", "registrasi");
	fd.append(
		"file",
		new File(["%PDF-1.4\n%%EOF"], "bukti.pdf", { type: "application/pdf" }),
	);
	expect(
		(await call("POST", `/students/${id}/finance/documents`, fd)).status,
	).toBe(200);
	expect((await keuangan()).registrasiStatus).toBe(false);

	await cicil(7 * JT);
	expect(
		(await call("PATCH", `/students/${id}/finance`, { registrasiStatus: true }))
			.status,
	).toBe(200);
	expect((await keuangan()).registrasiStatus).toBe(true);
});
