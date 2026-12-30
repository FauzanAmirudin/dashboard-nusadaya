import { afterEach, beforeAll, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	financeData,
	financeSemesterInstallments,
	financeSemesters,
	users,
} from "../src/db/schema";
import { getFinancePaidFlags } from "../src/lib/finance-acc-requirements";
import { JWT_SECRET } from "../src/middleware/auth";
import { buatMahasiswaUji, hapusMahasiswaUji } from "./mahasiswa-uji";

const JT = 1_000_000;
let token = "";
let id = 0;

const patch = async (path: string, body: unknown) => {
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method: "PATCH",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		}),
	);
	expect(res.status).toBe(200);
};
const keuangan = async () =>
	(await db.query.financeData.findFirst({
		where: eq(financeData.studentId, id),
	}))!;
const semester = () =>
	db.query.financeSemesters.findMany({
		where: eq(financeSemesters.studentId, id),
		orderBy: (s, { asc }) => [asc(s.semesterNumber)],
	});

/** Mahasiswa talangan dengan 2 semester; semester 1 ditagih 6 juta. */
const siapkan = async (dialihkan: boolean, dibayar = 0) => {
	id = (await buatMahasiswaUji()).id;
	await db
		.update(financeData)
		.set({
			metodePembayaran: "dana_talangan",
			mandiriSemesterNominal: 6 * JT,
			mandiriSemesterStatus: true,
			t1SemesterStatus: dialihkan,
			t1SemesterNominalTotal: dialihkan ? 6 * JT : 0,
		})
		.where(eq(financeData.studentId, id));
	const [sem1] = await db
		.insert(financeSemesters)
		.values(
			[1, 2].map((n) => ({
				studentId: id,
				semesterNumber: n,
				totalBilled: n === 1 ? 6 * JT : 0,
				isTalangan: dialihkan,
				status: "LUNAS" as const,
			})),
		)
		.returning();
	if (dibayar > 0) {
		await db.insert(financeSemesterInstallments).values({
			semesterId: sem1.id,
			installmentNumber: 1,
			nominalPaid: dibayar,
			paymentDate: new Date(),
		});
	}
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

afterEach(() => hapusMahasiswaUji(id));

const jalur = {
	// Formulir mengirim balik tanda yang tersimpan
	"simpan Pembayaran Utama": async () => {
		const { t1SemesterStatus, mandiriSemesterStatus } = await keuangan();
		await patch(`/students/${id}/finance`, {
			metodePembayaran: "mandiri",
			t1SemesterStatus,
			mandiriSemesterStatus,
		});
	},
	"rute metode": () =>
		patch(`/finance/student/${id}/metode`, { metodePembayaran: "mandiri" }),
};

it("alih semester lalu batal memakai talangan dalam satu simpanan", async () => {
	await siapkan(false);
	await db
		.update(financeData)
		.set({ metodePembayaran: "mandiri", mandiriSemesterStatus: false })
		.where(eq(financeData.studentId, id));
	await patch(`/students/${id}/finance`, {
		metodePembayaran: "mandiri",
		t1SemesterStatus: true,
		mandiriSemesterStatus: true,
	});
	expect(getFinancePaidFlags(await keuangan()).semester).toBe(false);
});

for (const [nama, gantiKeMandiri] of Object.entries(jalur)) {
	it(`${nama}: semester yang dialihkan kembali belum lunas`, async () => {
		await siapkan(true);
		await gantiKeMandiri();
		const f = await keuangan();
		expect(getFinancePaidFlags(f).semester).toBe(false);
		expect(f.t1SemesterStatus).toBe(false);
		expect(f.t1SemesterNominalTotal).toBe(0);
		for (const s of await semester()) {
			expect(s).toMatchObject({ isTalangan: false, status: "BELUM_BAYAR" });
		}
	});

	it(`${nama}: tetap lunas bila cicilannya memang sudah penuh`, async () => {
		await siapkan(true, 6 * JT);
		await gantiKeMandiri();
		expect(getFinancePaidFlags(await keuangan()).semester).toBe(true);
		expect((await semester())[0].status).toBe("LUNAS");
	});

	it(`${nama}: semester yang tidak dialihkan tidak disentuh`, async () => {
		await siapkan(false);
		await gantiKeMandiri();
		expect(getFinancePaidFlags(await keuangan()).semester).toBe(true);
		expect((await semester())[0].status).toBe("LUNAS");
	});
}
