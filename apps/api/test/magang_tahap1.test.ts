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
			name: `UJI MG1 ${suffix} ${run}`,
			email: `mg1-${suffix}-${run}@contoh.test`,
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
				username: `mg1_${role}_${run}`,
				passwordHash: "x",
				fullName: `MG1 ${role}`,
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

describe("M1: PATCH Magang hanya menerima kolom isian", () => {
	it("ACC, status, dan pemilik baris tidak bisa diubah lewat PATCH", async () => {
		for (const body of [
			{ isAcc: true },
			{ status: "ACC" },
			{ accBy: 1 },
			{ studentId: 1, notes: "pindah" },
			{ id: 1 },
		]) {
			const res = await patch(sid, body);
			expect(res.status).toBe(400);
			expect(res.json.code).toBe("INTERNSHIP_FIELD_INVALID");
		}
		const row = await magang(sid);
		expect(row?.isAcc).toBeFalsy();
		expect(row?.studentId).toBe(sid);
	});

	it("tipe salah, angka negatif, dan mahasiswa tidak ada ditolak", async () => {
		expect((await patch(sid, { visaReady: "ya" })).status).toBe(400);
		expect((await patch(sid, { danaTahap1Amount: -5 })).status).toBe(400);
		expect((await patch(sid, { passportExp: "bukan-tanggal" })).status).toBe(
			400,
		);
		expect((await patch(sid, {})).status).toBe(400);
		expect((await patch(99999999, { notes: "x" })).status).toBe(404);
	});

	it("isian valid tersimpan; tanggal kosong menjadi null; kolom lama disamakan", async () => {
		const res = await patch(sid, {
			passportNo: "X1234567",
			passportExp: "2030-01-31",
			mouReady: true,
			ticketDate: "",
		});
		expect(res.status).toBe(200);
		const row = await magang(sid);
		expect(row?.passportNo).toBe("X1234567");
		expect(row?.passportExp?.toISOString().slice(0, 10)).toBe("2030-01-31");
		expect([row?.mouReady, row?.moaReady]).toEqual([true, true]);
		expect(row?.ticketDate).toBeNull();
		// Termin agensi hanya lewat Finance (M6)
		expect((await patch(sid, { agenDpNominal: 5_000_000 })).status).toBe(403);
	});
});

describe("M2/K1: ACC Magang = siap berangkat", () => {
	it("berkas kepulangan tidak menghalangi ACC dan layak berangkat", async () => {
		const id = await makeStudent("berangkat");
		await meetPrerequisites(id);
		await patch(id, { ...PRA_PASPOR, ...KEBERANGKATAN });
		const acc = await call("POST", `/students/${id}/internship/acc`, {
			as: "magang",
		});
		expect(acc.status).toBe(200);
		const row = await magang(id);
		expect([row?.isAcc, row?.status, row?.logbookReady]).toEqual([
			true,
			"ACC",
			false,
		]);
		const decision = await call("PATCH", `/students/${id}/final-decision`, {
			as: "evaluator",
			body: { evaluatorDecision: "layak_berangkat" },
		});
		expect(decision.status).toBe(200);
	});

	it("tujuan non-Taiwan tidak butuh Suhan; prasyarat tetap wajib", async () => {
		const id = await makeStudent("malaysia");
		await patch(id, { ...PRA_PASPOR, ...KEBERANGKATAN, suhanReady: false });
		const noPrereq = await call("POST", `/students/${id}/internship/acc`, {
			as: "magang",
		});
		expect(noPrereq.json.code).toBe("MAGANG_PREREQUISITES");
		await meetPrerequisites(id);
		await db
			.update(students)
			.set({ destinationCountry: "Malaysia" })
			.where(eq(students.id, id));
		expect(
			(await call("POST", `/students/${id}/internship/acc`, { as: "magang" }))
				.status,
		).toBe(200);
	});
});

describe("K2/B2: ACC dievaluasi ulang dan diaudit akurat", () => {
	it("checklist turun mencabut ACC; ACC/batal ulang tidak dicatat dua kali", async () => {
		const id = await makeStudent("cabut");
		await meetPrerequisites(id);
		await patch(id, { ...PRA_PASPOR, ...KEBERANGKATAN });
		const grant = () =>
			call("POST", `/students/${id}/internship/acc`, { as: "magang" });
		expect((await grant()).status).toBe(200);
		expect((await grant()).status).toBe(200);
		expect(await auditsFor(id, "INTERNSHIP_ACC_GRANTED")).toHaveLength(1);

		const dropped = await patch(id, { visaReady: false });
		expect(dropped.json.accRevoked).toBe(true);
		const row = await magang(id);
		expect([row?.isAcc, row?.accBy, row?.status]).toEqual([
			false,
			null,
			"PROSES",
		]);
		const cancel = () =>
			call("DELETE", `/students/${id}/internship/acc`, { as: "magang" });
		expect((await cancel()).status).toBe(200);
		expect(await auditsFor(id, "INTERNSHIP_ACC_REVOKED")).toHaveLength(1);

		const [noRow] = await db
			.insert(students)
			.values({ name: `Tanpa Magang ${run}`, cohort: 14, program: "D3" })
			.returning();
		created.push(noRow.id);
		const missing = await call(
			"DELETE",
			`/students/${noRow.id}/internship/acc`,
			{ as: "magang" },
		);
		expect(missing.status).toBe(404);
		expect(await auditsFor(noRow.id, "INTERNSHIP_ACC_REVOKED")).toHaveLength(0);
	});
});

describe("S1: data pribadi hanya untuk tim Magang", () => {
	it("peran lain tidak menerima NIK/rekening ahli waris dan nomor paspor", async () => {
		await patch(sid, {
			ahliWarisNik: "3201000000000001",
			ahliWarisRekening: "1234567890",
			passportNo: "X1234567",
			visaReady: true,
		});
		for (const as of ["dosen", "finance", "pmb", "crm", "akademik"]) {
			const data = (await call("GET", `/students/${sid}/internship`, { as }))
				.json.data;
			expect([
				data.ahliWarisNik,
				data.ahliWarisRekening,
				data.passportNo,
			]).toEqual([null, null, null]);
			expect(data.visaReady).toBe(true);
		}
		const own = (
			await call("GET", `/students/${sid}/internship`, { as: "magang" })
		).json.data;
		expect(own.ahliWarisNik).toBe("3201000000000001");
	});
});

describe("S2: berkas Magang hanya untuk tim Magang", () => {
	const pdf = (documentKey: string) => {
		const form = new FormData();
		form.append("documentKey", documentKey);
		form.append(
			"file",
			new File(["%PDF-1.4 uji"], "berkas.pdf", { type: "application/pdf" }),
		);
		return form;
	};

	it("peran lain ditolak mengunggah dan menghapus; tim Magang boleh", async () => {
		for (const panel of ["magang", "post-internship"]) {
			for (const as of ["dosen", "finance", "pmb", "akademik"]) {
				const res = await call("POST", `/students/${sid}/${panel}/documents`, {
					as,
					form: pdf("visa"),
				});
				expect(res.status).toBe(403);
			}
			const ok = await call("POST", `/students/${sid}/${panel}/documents`, {
				as: "magang",
				form: pdf("visa"),
			});
			expect(ok.status).toBe(200);
			const docs = (
				await call("GET", `/students/${sid}/${panel}/documents`, {
					as: "dosen",
				})
			).json.data;
			const path = `/students/${sid}/${panel}/documents/${docs.at(-1).id}`;
			expect((await call("DELETE", path, { as: "dosen" })).status).toBe(403);
			expect((await call("DELETE", path, { as: "magang" })).status).toBe(200);
		}
	});
});

describe("B1 (sebagian): perubahan data dan wawancara diaudit", () => {
	it("nilai sebelum/sesudah tercatat, data pribadi disamarkan", async () => {
		const id = await makeStudent("audit");
		await patch(id, { ahliWarisNik: "3201000000009999", visaStatus: "Proses" });
		const [audit] = await auditsFor(id, "INTERNSHIP_DATA_UPDATED");
		expect(audit.afterData).toEqual({
			ahliWarisNik: "***9999",
			visaStatus: "Proses",
		});
		// Wawancara baru butuh prasyarat Magang lengkap (keputusan K3)
		await meetPrerequisites(id);
		const iv = await call("POST", `/students/${id}/internship/interviews`, {
			as: "magang",
			body: { result: "menunggu", partnerName: "Hotel Uji" },
		});
		await call(
			"PATCH",
			`/students/${id}/internship/interviews/${iv.json.data.id}`,
			{ as: "magang", body: { result: "lulus" } },
		);
		await call(
			"DELETE",
			`/students/${id}/internship/interviews/${iv.json.data.id}`,
			{ as: "magang" },
		);
		for (const action of [
			"INTERNSHIP_INTERVIEW_CREATED",
			"INTERNSHIP_INTERVIEW_UPDATED",
			"INTERNSHIP_INTERVIEW_DELETED",
		]) {
			expect(await auditsFor(id, action)).toHaveLength(1);
		}
	});
});

describe("M6: negara tujuan di profil", () => {
	it("form Penempatan yang mengirim negara kosong tidak menghapus negara di profil", async () => {
		const id = await makeStudent("negara");
		await db
			.update(students)
			.set({ destinationCountry: "Taiwan" })
			.where(eq(students.id, id));
		// Data Magang belum punya negara; form mengirim semua kolom apa adanya
		await patch(id, { destinationCity: "Taipei", agenNegaraTujuan: "" });
		await patch(id, { destinationCity: "Taichung", agenNegaraTujuan: null });
		const s = await db.query.students.findFirst({
			where: eq(students.id, id),
			columns: { destinationCountry: true },
		});
		expect(s?.destinationCountry).toBe("Taiwan");
	});

	it("negara yang dikosongkan dengan sengaja ikut kosong di profil", async () => {
		await patch(sid, { agenNegaraTujuan: "Taiwan" });
		await patch(sid, { agenNegaraTujuan: "" });
		const s = await db.query.students.findFirst({
			where: eq(students.id, sid),
			columns: { destinationCountry: true },
		});
		expect(s?.destinationCountry).toBeNull();
	});
});
