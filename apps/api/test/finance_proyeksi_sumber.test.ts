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
	financeTalanganInstallments,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import {
	ANGKATAN_UJI,
	buatMahasiswaUji,
	hapusMahasiswaUji,
} from "./mahasiswa-uji";

const JT = 1_000_000;
const SEPT = new Date("2026-09-10T05:00:00Z");
const OKT = new Date("2026-10-10T05:00:00Z");
let token = "";
let id = 0;

/** Mahasiswa uji Taiwan dengan data keuangan tertentu. */
const siapkan = async (fin: Partial<typeof financeData.$inferInsert>) => {
	id = (await buatMahasiswaUji({ destinationCountry: "Taiwan" })).id;
	await db.update(financeData).set(fin).where(eq(financeData.studentId, id));
};
const cicilTalangan = (stage: string, nominal: number, tanggal: Date, no = 1) =>
	db.insert(financeTalanganInstallments).values({
		studentId: id,
		stage,
		installmentNumber: no,
		nominalPaid: nominal,
		paymentDate: tanggal,
	});
/** Realisasi per sumber (hanya yang tidak nol) angkatan uji. */
const masuk = async (rentang = "") => {
	const res = await app.handle(
		new Request(
			`http://localhost/finance/projections?cohort=${ANGKATAN_UJI}${rentang}`,
			{ headers: { Authorization: `Bearer ${token}` } },
		),
	);
	const { data } = (await res.json()) as any;
	const isi = Object.fromEntries(
		data.streams
			.filter((s: any) => s.realisasi > 0)
			.map((s: any) => [s.category, s.realisasi / JT]),
	);
	const angkatan = data.cohortBreakdown.find(
		(c: any) => c.cohort === ANGKATAN_UJI,
	);
	expect(angkatan.total).toBe(data.total.realisasi);
	return isi;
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

it("mandiri: kontrak dan penempatan keluar dari SPP", async () => {
	await siapkan({
		metodePembayaran: "mandiri",
		mandiriSemesterStatus: true,
		mandiriSemesterNominal: 6 * JT,
		mandiriInterviewStatus: true,
		mandiriInterviewNominal: 5 * JT,
		mandiriKeberangkatanStatus: true,
		mandiriKeberangkatanNominal: 9 * JT,
	});
	expect(await masuk()).toEqual({
		spp_taiwan: 6,
		kontrak_suhan: 5,
		visa_penempatan: 9,
	});
});

it("talangan 2 tahap: uang Tahap 1 menutup semester yang dialihkan dulu", async () => {
	await siapkan({
		metodePembayaran: "dana_talangan",
		talanganTipe: "2_tahap",
		t1SemesterStatus: true,
		t1SemesterNominalTotal: 6 * JT,
	});
	// Dicatat tidak berurutan: tanggal yang menentukan
	await cicilTalangan("tahap_1", 7 * JT, OKT, 2);
	await cicilTalangan("tahap_1", 4 * JT, SEPT);
	await cicilTalangan("tahap_2", 9 * JT, OKT);
	expect(await masuk()).toEqual({
		spp_taiwan: 6,
		kontrak_suhan: 5,
		visa_penempatan: 9,
	});
	expect(await masuk("&startDate=2026-10-01&endDate=2026-10-31")).toEqual({
		spp_taiwan: 2,
		kontrak_suhan: 5,
		visa_penempatan: 9,
	});
});

it("talangan 1 tahap: kontrak dibayar sendiri, talangan ke penempatan", async () => {
	await siapkan({
		metodePembayaran: "dana_talangan",
		talanganTipe: "1_tahap",
		mandiriInterviewStatus: true,
		mandiriInterviewNominal: 5 * JT,
	});
	await cicilTalangan("tahap_2", 9 * JT, OKT);
	expect(await masuk()).toEqual({ kontrak_suhan: 5, visa_penempatan: 9 });
});

it("semester dialihkan tetapi talangan belum cair: tidak dihitung uang masuk", async () => {
	await siapkan({
		metodePembayaran: "dana_talangan",
		t1SemesterStatus: true,
		t1SemesterNominalTotal: 6 * JT,
		mandiriSemesterStatus: true,
		mandiriSemesterNominal: 6 * JT,
	});
	expect(await masuk()).toEqual({});
});

it("cicilan bulan lalu tidak dihitung lagi saat semester ditandai lunas bulan ini", async () => {
	await siapkan({
		metodePembayaran: "mandiri",
		mandiriSemesterStatus: true,
		mandiriSemesterNominal: 6 * JT,
		mandiriSemesterPaidDate: OKT,
	});
	const [sem] = await db
		.insert(financeSemesters)
		.values({ studentId: id, semesterNumber: 1, totalBilled: 6 * JT })
		.returning();
	await db.insert(financeSemesterInstallments).values({
		semesterId: sem.id,
		installmentNumber: 1,
		nominalPaid: 6 * JT,
		paymentDate: SEPT,
	});
	expect(await masuk("&startDate=2026-10-01&endDate=2026-10-31")).toEqual({});
	expect(await masuk()).toEqual({ spp_taiwan: 6 });
});
