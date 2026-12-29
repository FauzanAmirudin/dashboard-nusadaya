import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	auditLogs,
	crmData,
	paData,
	paHafalanSessions,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import {
	type Change,
	changeBus,
	ensureRealtimeSubscriber,
} from "../src/lib/realtime";
import { JWT_SECRET } from "../src/middleware/auth";
import { syncAttendanceAggregate } from "../src/routes/attendance";

const run = Date.now();
const tokens: Record<string, string> = {};
const created: number[] = [];
let studentUserId = 0;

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
			name: `UJI CRM2 ${suffix} ${run}`,
			email: `crm2-${suffix}-${run}@contoh.test`,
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
const revokedFor = async (id: number) =>
	(
		await db.query.auditLogs.findMany({
			where: and(
				eq(auditLogs.studentId, id),
				eq(auditLogs.action, "CRM_ACC_REVOKED"),
			),
		})
	).map((a) => a.summary ?? "");

const ALL_DONE = {
	isMonitoringParent: true,
	isMonitoringIndustry: true,
	isVocabComplete: true,
	practiceAttendance: true,
	isOds1Report: true,
	isOds2Report: true,
	isOds3Report: true,
	isOds4Report: true,
	isOds5Report: true,
	isPrammagangReport: true,
	isMonthlyVideo: true,
	isTriDharma: true,
};

/** Semua 12 item lengkap dan ACC diberikan lewat API */
const grantAcc = async (id: number, extra: Record<string, unknown> = {}) => {
	await db
		.update(crmData)
		.set({ ...ALL_DONE, isAcc: false, ...extra })
		.where(eq(crmData.studentId, id));
	const res = await call("POST", `/students/${id}/crm/acc`, { as: "crm" });
	expect(res.status).toBe(200);
};

const capture = async (action: () => Promise<unknown>) => {
	ensureRealtimeSubscriber();
	await Bun.sleep(150);
	const seen: Change[] = [];
	const listener = (c: Change) => seen.push(c);
	changeBus.on("change", listener);
	try {
		await action();
		await Bun.sleep(300);
	} finally {
		changeBus.off("change", listener);
	}
	return seen;
};

let sid: number;
let paUserId = 0;

beforeAll(async () => {
	for (const role of ["superadmin", "pmb", "crm", "pa", "mahasiswa"]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `crm2_${role}_${run}`,
				passwordHash: "x",
				fullName: `CRM2 ${role}`,
				role: role as any,
			})
			.returning();
		tokens[role] = await sign({
			id: user.id,
			username: user.username,
			role,
			roles: [role],
		});
		if (role === "mahasiswa") studentUserId = user.id;
		if (role === "pa") paUserId = user.id;
	}
	sid = await makeStudent("a");
	// PA murni hanya boleh membuka mahasiswa bimbingannya (AKD-021)
	await db
		.update(students)
		.set({ studentUserId, paId: paUserId })
		.where(eq(students.id, sid));
});

afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

describe("CRM tahap 2: ACC dievaluasi ulang dari semua jalur", () => {
	it("review video pra-magang 'perlu revisi' mencabut ACC dan tercatat", async () => {
		await grantAcc(sid, { pramagangVideoStatus: "DISETUJUI" });
		const res = await call(
			"POST",
			`/students/${sid}/crm/review-pramagang-video`,
			{ as: "crm", body: { status: "PERLU_REVISI", notes: "Video terpotong" } },
		);
		expect(res.status).toBe(200);
		const r = await row(sid);
		// 11 dari 12 item: status kembali PROSES, bukan tertinggal "ACC"
		expect([r?.isAcc, r?.status]).toEqual([false, "PROSES"]);
		expect(
			(await revokedFor(sid)).some((s) =>
				s.includes("review video pra-magang"),
			),
		).toBe(true);
	});

	it("hapus kegiatan Tri Dharma yang membuat checklist turun mencabut ACC", async () => {
		await grantAcc(sid, {
			isTriDharma: false,
			triDharmaDetails: [{ id: "td_uji", status: "DISETUJUI", isDone: true }],
		});
		const res = await call("DELETE", `/students/${sid}/crm/tri-dharma/td_uji`, {
			as: "crm",
		});
		expect(res.status).toBe(200);
		expect((await row(sid))?.isAcc).toBe(false);
		expect(
			(await revokedFor(sid)).some((s) =>
				s.includes("penghapusan kegiatan Tri Dharma"),
			),
		).toBe(true);
	});

	it("hafalan PA turun di bawah target mencabut ACC CRM", async () => {
		await db
			.insert(paData)
			.values({ studentId: sid, vocabTarget: 10 })
			.onConflictDoNothing();
		await db
			.update(paData)
			.set({ vocabTarget: 10 })
			.where(eq(paData.studentId, sid));
		const add = await call("POST", `/students/${sid}/pa/hafalan`, {
			as: "pa",
			body: {
				language: "Mandarin",
				vocabCount: 12,
				sentenceCount: 1,
				date: "2026-11-01",
			},
		});
		expect(add.status).toBe(200);
		expect((await row(sid))?.isVocabComplete).toBe(true);
		await grantAcc(sid);

		const [session] = await db
			.select()
			.from(paHafalanSessions)
			.where(eq(paHafalanSessions.studentId, sid));
		const del = await call(
			"DELETE",
			`/students/${sid}/pa/hafalan/${session.id}`,
			{
				as: "pa",
			},
		);
		expect(del.status).toBe(200);
		const r = await row(sid);
		expect([r?.isVocabComplete, r?.isAcc]).toEqual([false, false]);
		expect(
			(await revokedFor(sid)).some((s) =>
				s.includes("perubahan hafalan di panel PA"),
			),
		).toBe(true);
	});

	it("perubahan yang tidak menurunkan checklist tidak mencabut ACC", async () => {
		await grantAcc(sid, { pramagangVideoStatus: "MENUNGGU_REVIEW" });
		await call("POST", `/students/${sid}/crm/review-pramagang-video`, {
			as: "crm",
			body: { status: "DISETUJUI" },
		});
		const r = await row(sid);
		expect([r?.isAcc, r?.status]).toEqual([true, "ACC"]);
	});
});

describe("CRM tahap 2: setoran tidak saling menimpa", () => {
	it("10 setoran video bulanan bersamaan tersimpan semua", async () => {
		await db
			.update(crmData)
			.set({ isAcc: false, monthlyVideos: [] })
			.where(eq(crmData.studentId, sid));
		const months = [
			"Januari",
			"Februari",
			"Maret",
			"April",
			"Mei",
			"Juni",
			"Juli",
			"Agustus",
			"September",
			"Oktober",
		];
		const results = await Promise.all(
			months.map((month, i) =>
				call("POST", "/mahasiswa/panel/crm/monthly-video", {
					as: "mahasiswa",
					body: {
						videoLink: `https://contoh.test/v-${run}-${i}`,
						month,
						year: 2026,
					},
				}),
			),
		);
		expect(results.map((r) => r.status)).toEqual(months.map(() => 200));
		expect(((await row(sid))?.monthlyVideos as any[]).length).toBe(10);
	});

	it("simpan ODS dari layar lama tidak menghapus tanda laporan mahasiswa", async () => {
		await db
			.update(crmData)
			.set({
				odsDetails: [
					{ date: "2026-10-01", industry: "Hotel A", isDone: false },
				],
				isOds1Report: false,
			})
			.where(eq(crmData.studentId, sid));
		// Layar CRM dibuka sebelum mahasiswa mengunggah
		const stale = [{ date: "2026-10-01", industry: "Hotel A", isDone: false }];

		const form = new FormData();
		form.append("documentKey", "ods_1_report");
		form.append(
			"file",
			new File(["%PDF-1.4"], "ods1.pdf", { type: "application/pdf" }),
		);
		const up = await call("POST", `/students/${sid}/crm/documents`, {
			as: "mahasiswa",
			form,
		});
		expect(up.status).toBe(200);
		let ods = (await row(sid))?.odsDetails as any[];
		// Unggahan mahasiswa: ada laporan, tetapi sesi belum selesai (menunggu review)
		expect([ods[0].hasReport, ods[0].isDone]).toEqual([true, false]);

		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { odsDetails: stale },
		});
		expect(res.status).toBe(200);
		ods = (await row(sid))?.odsDetails as any[];
		expect(ods[0].hasReport).toBe(true);

		// CRM mencentang sesi: baru selesai
		await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { odsDetails: [{ ...stale[0], isDone: true }] },
		});
		const r = await row(sid);
		expect([(r?.odsDetails as any[])[0].isDone, r?.isOds1Report]).toEqual([
			true,
			true,
		]);
	});
});

describe("CRM tahap 2: real-time dari portal mahasiswa", () => {
	it("setoran Tri Dharma dari portal memberi tahu layar CRM", async () => {
		const seen = await capture(() =>
			call("POST", "/mahasiswa/panel/crm/tri-dharma", {
				as: "mahasiswa",
				body: {
					category: "pkm",
					locationType: "desa_binaan",
					locationName: "Desa Uji",
					title: "PKM Uji",
					date: "2026-11-02",
				},
			}),
		);
		expect(seen.some((c) => c.topic === "crm" && c.studentId === sid)).toBe(
			true,
		);
	});
});

describe("CRM tahap 2: hari praktik", () => {
	it("tanpa sesi presensi, angka lama tidak ditimpa", async () => {
		await db
			.update(crmData)
			.set({ practiceDaysTotal: 7, practiceDaysPresent: 6 })
			.where(eq(crmData.studentId, sid));
		await syncAttendanceAggregate(sid);
		const r = await row(sid);
		expect([r?.practiceDaysTotal, r?.practiceDaysPresent]).toEqual([7, 6]);
	});
});

describe("CRM tahap 2: kepemilikan status hafalan", () => {
	const addSession = (vocabCount: number) =>
		call("POST", `/students/${sid}/pa/hafalan`, {
			as: "pa",
			body: {
				language: "Mandarin",
				vocabCount,
				sentenceCount: 1,
				date: "2026-11-03",
			},
		});

	it("dispensasi CRM (di bawah target PA) tidak ditimpa sinkron PA", async () => {
		await db
			.delete(paHafalanSessions)
			.where(eq(paHafalanSessions.studentId, sid));
		await db
			.update(paData)
			.set({ vocabTarget: 100 })
			.where(eq(paData.studentId, sid));
		await db
			.update(crmData)
			.set({ isAcc: false, isVocabComplete: false, vocabOverrideBy: null })
			.where(eq(crmData.studentId, sid));

		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { isVocabComplete: true },
		});
		expect(res.status).toBe(200);
		let r = await row(sid);
		expect(r?.isVocabComplete).toBe(true);
		expect(r?.vocabOverrideBy).not.toBeNull();

		// PA menambah setoran yang masih di bawah target: dispensasi tetap
		expect((await addSession(5)).status).toBe(200);
		r = await row(sid);
		expect(r?.isVocabComplete).toBe(true);

		const audit = await db.query.auditLogs.findMany({
			where: and(
				eq(auditLogs.studentId, sid),
				eq(auditLogs.action, "CRM_VOCAB_DECIDED"),
			),
		});
		expect(audit.some((a) => (a.summary ?? "").includes("manual"))).toBe(true);
	});

	it("keputusan CRM yang sama dengan hitungan PA kembali mengikuti PA", async () => {
		await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { isVocabComplete: false },
		});
		let r = await row(sid);
		// 5 dari 100 kata: sama dengan hitungan PA, jadi bukan keputusan manual
		expect([r?.isVocabComplete, r?.vocabOverrideBy]).toEqual([false, null]);

		expect((await addSession(100)).status).toBe(200);
		r = await row(sid);
		expect(r?.isVocabComplete).toBe(true);
	});
});
