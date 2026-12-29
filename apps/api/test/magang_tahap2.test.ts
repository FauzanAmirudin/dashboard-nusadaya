import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	auditLogs,
	crmData,
	financeData,
	internshipData,
	pmbData,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const run = Date.now();
const tokens: Record<string, string> = {};
const userIds: Record<string, number> = {};
const created: number[] = [];

const sign = async (payload: Record<string, unknown>) =>
	(
		await new Elysia()
			.use(jwt({ name: "jwt", secret: JWT_SECRET }))
			.get("/s", ({ jwt }: any) => jwt.sign(payload))
			.handle(new Request("http://localhost/s"))
	).text();

const call = async (
	method: string,
	path: string,
	options: { as?: string; body?: unknown; form?: FormData } = {},
) => {
	const headers: Record<string, string> = {};
	if (options.as) headers.Authorization = `Bearer ${tokens[options.as]}`;
	if (options.body !== undefined) headers["Content-Type"] = "application/json";
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers,
			body:
				options.form ??
				(options.body !== undefined ? JSON.stringify(options.body) : undefined),
		}),
	);
	const text = await res.text();
	let json: any = null;
	try {
		json = JSON.parse(text);
	} catch {}
	return { status: res.status, json };
};

const makeStudent = async (suffix: string) => {
	const token = (await call("POST", "/pmb/form-tokens", { as: "pmb" })).json
		.data.token as string;
	await call("POST", `/form/${token}/submit`, {
		body: {
			name: `UJI MG2 ${suffix} ${run}`,
			email: `mg2-${suffix}-${run}@contoh.test`,
			phone: "081234567890",
			program: "Reguler",
			colorBlindTest: "Tidak buta warna",
			mcuConsentAgreed: true,
			emergencyContacts: [
				{ name: "Kakak", phone: "081200000001", relation: "Kakak" },
			],
			friendContacts: [1, 2, 3].map((n) => ({
				name: `Teman ${n}`,
				phone: `08120000001${n}`,
				schoolOrRelation: "SMA",
			})),
			recommendedBy: "Media Sosial / Website / Brosur (Mandiri)",
		},
	});
	const tokenRow = await db.query.pmbFormTokens.findFirst({
		where: eq(pmbFormTokens.token, token),
	});
	const response = await db.query.pmbFormResponses.findFirst({
		where: eq(pmbFormResponses.tokenId, tokenRow!.id),
	});
	const approved = await call(
		"PATCH",
		`/pmb/form-responses/${response!.id}/approve`,
		{ as: "pmb", body: { totalBiaya: 20_000_000, pendaftaranDp: 5_000_000 } },
	);
	const id = approved.json.data.id as number;
	created.push(id);
	await db
		.update(students)
		.set({ studentStatus: "aktif" })
		.where(eq(students.id, id));
	return id;
};

const row = (id: number) =>
	db.query.crmData.findFirst({ where: eq(crmData.studentId, id) });
const auditsFor = (id: number, action: string) =>
	db.query.auditLogs.findMany({
		where: and(eq(auditLogs.studentId, id), eq(auditLogs.action, action)),
	});

let sid: number;

beforeAll(async () => {
	for (const role of [
		"superadmin",
		"pmb",
		"crm",
		"finance",
		"akademik",
		"dosen",
		"evaluator",
		"magang",
		"pa",
		"mahasiswa",
	]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `mg2_${role}_${run}`,
				passwordHash: "x",
				fullName: `MG2 ${role}`,
				role: role as any,
			})
			.returning();
		userIds[role] = user.id;
		tokens[role] = await sign({
			id: user.id,
			username: user.username,
			role,
			roles: [role],
		});
	}
	sid = await makeStudent("a");
	await db
		.update(students)
		.set({ studentUserId: userIds.mahasiswa })
		.where(eq(students.id, sid));
});

afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

const PRA_PASPOR = {
	praPasporPasFoto: true,
	praPasporKtm: true,
	praPasporKtp: true,
	praPasporKk: true,
	praPasporAktaKelahiran: true,
	praPasporSuratIzinOrtu: true,
	praPasporSl21: true,
	praPasporSkma: true,
	praPasporRekomendasiDisdik: true,
	praPasporKhs: true,
	praPasporKrs: true,
	praPasporTranskrip: true,
	praPasporIjazah: true,
};
const KEBERANGKATAN = {
	passportReady: true,
	interviewReady: true,
	mouReady: true,
	loaConfirmed: true,
	contractReady: true,
	suhanReady: true,
	mcuReady: true,
	visaReady: true,
	ticketReady: true,
	asesmenReady: true,
	dokumentasiReady: true,
	agenReady: true,
	asuransiBtnBpjsReady: true,
	asuransiPenempatanReady: true,
	ahliWarisReady: true,
};
const magang = (id: number) =>
	db.query.internshipData.findFirst({
		where: eq(internshipData.studentId, id),
	});
const patch = (id: number, body: unknown, as = "magang") =>
	call("PATCH", `/students/${id}/internship`, { as, body });

/** Prasyarat Magang terpenuhi: ACC PMB, CRM, Akademik, registrasi & SPP 1 */
async function meetPrerequisites(id: number) {
	for (const table of [pmbData, academicData, crmData]) {
		await db
			.insert(table as typeof pmbData)
			.values({ studentId: id })
			.onConflictDoNothing();
		await db
			.update(table as typeof pmbData)
			.set({ isAcc: true })
			.where(eq(table.studentId, id));
	}
	await db.insert(financeData).values({ studentId: id }).onConflictDoNothing();
	await db
		.update(financeData)
		.set({ registrasiStatus: true, mandiriSemesterStatus: true, isAcc: true })
		.where(eq(financeData.studentId, id));
	await db
		.update(students)
		.set({ destinationCountry: "Taiwan" })
		.where(eq(students.id, id));
}

/** Mahasiswa siap berangkat dan sudah ACC Magang */
async function accReadyStudent(tag: string, country = "Taiwan") {
	const id = await makeStudent(tag);
	await meetPrerequisites(id);
	await db
		.update(students)
		.set({ destinationCountry: country })
		.where(eq(students.id, id));
	await patch(id, {
		...PRA_PASPOR,
		...KEBERANGKATAN,
		suhanReady: country === "Taiwan",
	});
	const acc = await call("POST", `/students/${id}/internship/acc`, {
		as: "magang",
	});
	expect(acc.status).toBe(200);
	return id;
}
const revokedReasons = async (id: number) =>
	(await auditsFor(id, "INTERNSHIP_ACC_REVOKED")).map((a) => a.summary ?? "");

describe("Butir 7/K2: prasyarat batal mencabut ACC Magang", () => {
	it("ACC CRM dibatalkan → ACC Magang ikut dicabut dengan alasannya", async () => {
		const id = await accReadyStudent("crm");
		const res = await call("DELETE", `/students/${id}/crm/acc`, { as: "crm" });
		expect(res.status).toBe(200);
		const row = await magang(id);
		expect([row?.isAcc, row?.status]).toEqual([false, "AMAN"]);
		const reasons = await revokedReasons(id);
		expect(reasons).toHaveLength(1);
		expect(reasons[0]).toContain("ACC CRM");
		const [audit] = await auditsFor(id, "INTERNSHIP_ACC_REVOKED");
		expect(audit.userId).toBe(userIds.crm);
	});

	it("koreksi pembayaran registrasi di Finance mencabut ACC Magang", async () => {
		const id = await accReadyStudent("finance");
		const res = await call("PATCH", `/finance/student/${id}/registrasi`, {
			as: "finance",
			body: { registrasiStatus: false },
		});
		expect(res.status).toBe(200);
		expect((await magang(id))?.isAcc).toBe(false);
		expect((await revokedReasons(id))[0]).toContain("Registrasi lunas");
	});

	it("perubahan lain yang tidak menggugurkan syarat tidak mencabut ACC", async () => {
		const id = await accReadyStudent("aman");
		// Perubahan yang tidak menyentuh prasyarat maupun checklist keberangkatan
		await patch(id, { notes: "catatan magang", destinationCity: "Taipei" });
		await call("POST", `/students/${id}/internship/interviews`, {
			as: "magang",
			body: { result: "lulus" },
		});
		expect((await magang(id))?.isAcc).toBe(true);
		expect(await revokedReasons(id)).toHaveLength(0);
	});

	it("pencabutan dari sistem tercatat atas nama Sistem", async () => {
		const id = await accReadyStudent("sistem");
		await db
			.update(pmbData)
			.set({ isAcc: false })
			.where(eq(pmbData.studentId, id));
		const { reconcileInternshipAcc } = await import(
			"../src/lib/magang-prerequisites"
		);
		expect(await reconcileInternshipAcc(id)).toBe(true);
		expect(await reconcileInternshipAcc(id)).toBe(false);
		const [audit] = await auditsFor(id, "INTERNSHIP_ACC_REVOKED");
		expect(audit.actorName).toBe("Sistem");
	});
});

describe("Butir 6: satu definisi progres Magang", () => {
	it("status akhir: mahasiswa Malaysia lengkap = 100% (Suhan tidak diminta)", async () => {
		const id = await accReadyStudent("malaysia", "Malaysia");
		const res = await call("GET", `/students/${id}/progress`, {
			as: "superadmin",
		});
		const panel = res.json.data.panels.find((p: any) => p.id === "magang");
		expect(panel.completed).toBe(panel.total);
		expect(panel.total).toBe(27);
		expect(panel.status).toBe("ACC");
		const names = res.json.data.incompleteIndicators
			.filter((i: any) => i.panel === "Tim Magang")
			.map((i: any) => i.name);
		expect(names).toHaveLength(0);
	});

	it("portal mahasiswa memakai jumlah syarat yang sama", async () => {
		await db
			.update(students)
			.set({ destinationCountry: "Malaysia" })
			.where(eq(students.id, sid));
		const summary = await call("GET", "/mahasiswa/progress", {
			as: "mahasiswa",
		});
		const internship = summary.json.data.internship;
		expect([internship.praPasporTotal, internship.mainTotal]).toEqual([13, 14]);
		const panel = await call("GET", "/mahasiswa/panel/magang", {
			as: "mahasiswa",
		});
		const items = panel.json.data.accChecklist;
		expect(items).toHaveLength(27);
		expect(items.some((i: any) => i.key === "suhanReady")).toBe(false);
	});

	it("daftar mahasiswa: kolom syarat lengkap, nomor paspor tidak dikirim", async () => {
		await patch(sid, { passportNo: "X7654321", praPasporLos: true });
		const res = await call(
			"GET",
			`/students?search=${encodeURIComponent(`mg2 a ${run}`)}&limit=50`,
			{ as: "pmb" },
		);
		const list = res.json.data?.data ?? res.json.data;
		const item = list.find((s: any) => s.student.id === sid);
		expect(item.internship.passportNo).toBeUndefined();
		expect(item.internship.praPasporLos).toBe(true);
		expect(typeof item.pmb.isGapYear).toBe("boolean");
	});
});
