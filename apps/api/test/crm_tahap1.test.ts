import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	auditLogs,
	crmData,
	crmDocuments,
	crmLogs,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import { computeCrmChecklist } from "../src/lib/crm-checklist";
import { JWT_SECRET } from "../src/middleware/auth";

const run = Date.now();
const tokens: Record<string, string> = {};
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
			redirect: "manual",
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
	return { status: res.status, json, headers: res.headers };
};

const makeStudent = async (suffix: string) => {
	const token = (await call("POST", "/pmb/form-tokens", { as: "pmb" })).json
		.data.token as string;
	await call("POST", `/form/${token}/submit`, {
		body: {
			name: `UJI CRM ${suffix} ${run}`,
			email: `crm-${suffix}-${run}@contoh.test`,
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
	// Mahasiswa waiting list tidak bisa diubah di CRM; uji memakai mahasiswa aktif
	await db
		.update(students)
		.set({ studentStatus: "aktif" })
		.where(eq(students.id, id));
	return id;
};

const pdf = (name: string) =>
	new File(["%PDF-1.4 uji"], `${name}.pdf`, { type: "application/pdf" });

const upload = (as: string, studentId: number, documentKey: string) => {
	const form = new FormData();
	form.append("documentKey", documentKey);
	form.append("file", pdf(documentKey));
	return call("POST", `/students/${studentId}/crm/documents`, { as, form });
};

const crmRow = (id: number) =>
	db.query.crmData.findFirst({ where: eq(crmData.studentId, id) });
const auditOf = (id: number, action: string) =>
	db.query.auditLogs.findMany({
		where: and(eq(auditLogs.studentId, id), eq(auditLogs.action, action)),
	});

/** Isi semua 12 indikator langsung di DB (kecuali yang dikecualikan) */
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

let sid: number;
let other: number;

beforeAll(async () => {
	for (const role of [
		"superadmin",
		"pmb",
		"crm",
		"finance",
		"pa",
		"mahasiswa",
	]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `crm1_${role}_${run}`,
				passwordHash: "x",
				fullName: `CRM uji ${role}`,
				role: role as any,
			})
			.returning();
		tokens[role] = await sign({
			id: user.id,
			username: user.username,
			role,
			roles: [role],
		});
		if (role === "mahasiswa") (tokens as any).mahasiswaId = user.id;
		if (role === "pa") (tokens as any).paId = user.id;
	}
	sid = await makeStudent("a");
	other = await makeStudent("b");
	await db
		.update(students)
		// PA murni hanya boleh membuka mahasiswa bimbingannya (AKD-021)
		.set({
			studentUserId: Number((tokens as any).mahasiswaId),
			paId: Number((tokens as any).paId),
		})
		.where(eq(students.id, sid));
});

afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

describe("CRM: satu definisi checklist", () => {
	it("12 indikator, sama dengan panel web", () => {
		expect(computeCrmChecklist(ALL_DONE).isComplete).toBe(true);
		const { isComplete, missing } = computeCrmChecklist({
			...ALL_DONE,
			isMonthlyVideo: false,
			isTriDharma: false,
		});
		expect(isComplete).toBe(false);
		expect(missing).toEqual(["Video Konten Bulanan", "Kegiatan Tri Dharma"]);
	});

	it("ACC ditolak bila baru 10 item, diterima bila 12", async () => {
		await db
			.update(crmData)
			.set({ ...ALL_DONE, isMonthlyVideo: false, isTriDharma: false })
			.where(eq(crmData.studentId, sid));
		const rejected = await call("POST", `/students/${sid}/crm/acc`, {
			as: "crm",
		});
		expect(rejected.status).toBe(400);
		expect(rejected.json.code).toBe("CRM_CHECKLIST");
		expect(rejected.json.message).toContain("Video Konten Bulanan");

		await db.update(crmData).set(ALL_DONE).where(eq(crmData.studentId, sid));
		const ok = await call("POST", `/students/${sid}/crm/acc`, { as: "crm" });
		expect(ok.status).toBe(200);
		expect((await crmRow(sid))?.isAcc).toBe(true);
	});

	it("PATCH lain tidak mencabut ACC yang lengkap", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { caseNotes: "catatan" },
		});
		expect(res.status).toBe(200);
		const row = await crmRow(sid);
		expect([row?.isAcc, row?.status]).toEqual([true, "ACC"]);
	});

	it("checklist turun: ACC dicabut, status ikut turun, dan tercatat", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { isMonitoringParent: false },
		});
		expect(res.status).toBe(200);
		const row = await crmRow(sid);
		expect([row?.isAcc, row?.status]).toEqual([false, "PROSES"]);
		const [log] = await auditOf(sid, "CRM_ACC_REVOKED");
		expect(log.summary).toContain("Monitoring Orang Tua");
	});

	it("halaman Status memakai 12 indikator", async () => {
		const res = await call("GET", `/students/${sid}/progress`, {
			as: "crm",
		});
		const crm = res.json.data.panels.find((p: any) => p.id === "crm");
		expect([crm.total, crm.completed]).toEqual([12, 11]);
	});
});

describe("CRM: PATCH hanya kolom form", () => {
	it("kolom ACC, review, dan setoran mahasiswa ditolak", async () => {
		for (const body of [
			{ isAcc: true },
			{ accBy: 1 },
			{ status: "ACC" },
			{ monthlyVideos: [] },
			{ triDharmaDetails: [] },
			{ isMonthlyVideo: true },
			{ pramagangVideoStatus: "DISETUJUI" },
			{ studentId: other },
		]) {
			const res = await call("PATCH", `/students/${sid}/crm`, {
				as: "crm",
				body,
			});
			expect([Object.keys(body)[0], res.status]).toEqual([
				Object.keys(body)[0],
				400,
			]);
		}
	});

	it("tipe data salah ditolak", async () => {
		for (const body of [
			{ isMonitoringParent: "ya" },
			{ odsDetails: "x" },
			{ pramagangStartDate: "bukan-tanggal" },
		]) {
			const res = await call("PATCH", `/students/${sid}/crm`, {
				as: "crm",
				body,
			});
			expect(res.status).toBe(400);
		}
	});

	it("kolom form tetap bisa disimpan", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: {
				pramagangIndustry: "Hotel Uji",
				pramagangStartDate: "2026-10-01",
				pramagangEndDate: "",
				isMonitoringParent: true,
			},
		});
		expect(res.status).toBe(200);
		const row = await crmRow(sid);
		expect([row?.pramagangIndustry, row?.pramagangEndDate]).toEqual([
			"Hotel Uji",
			null,
		]);
	});

	it("peran lain tidak bisa mengubah", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "finance",
			body: { caseNotes: "x" },
		});
		expect(res.status).toBe(403);
	});
});

describe("CRM: unggahan mahasiswa menunggu review", () => {
	it("laporan pra-magang dan Tri Dharma dari mahasiswa tidak mencentang", async () => {
		await db
			.update(crmData)
			.set({ isAcc: false, isPrammagangReport: false, isTriDharma: false })
			.where(eq(crmData.studentId, other));
		await db
			.update(students)
			.set({ studentUserId: null })
			.where(eq(students.id, other));
		await db
			.update(crmData)
			.set({ isAcc: false, isPrammagangReport: false, isTriDharma: false })
			.where(eq(crmData.studentId, sid));
		for (const key of ["pramagang_report", "tri_dharma_td_1_report"]) {
			expect((await upload("mahasiswa", sid, key)).status).toBe(200);
		}
		const row = await crmRow(sid);
		expect([row?.isPrammagangReport, row?.isTriDharma]).toEqual([false, false]);
	});

	it("unggahan tim CRM tetap mencentang seperti sebelumnya", async () => {
		expect((await upload("crm", other, "pramagang_report")).status).toBe(200);
		expect((await crmRow(other))?.isPrammagangReport).toBe(true);
	});

	it("berkas CRM dari staf: hanya tim CRM, jenis dokumen resmi", async () => {
		expect((await upload("finance", other, "ods_1_report")).status).toBe(403);
		expect((await upload("crm", other, "apa_saja")).status).toBe(400);
		const doc = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.studentId, other),
		});
		const del = await call(
			"DELETE",
			`/students/${other}/crm/documents/${doc!.id}`,
			{ as: "pmb" },
		);
		expect(del.status).toBe(403);
	});
});

describe("CRM: catatan orang tua & industri", () => {
	it("hanya CRM, PA, Magang yang menulis; tipe divalidasi", async () => {
		const body = { logText: "Wali dihubungi", logType: "orang_tua_komunikasi" };
		expect(
			(await call("POST", `/students/${sid}/crm/log`, { as: "finance", body }))
				.status,
		).toBe(403);
		expect(
			(await call("POST", `/students/${sid}/crm/log`, { as: "pa", body }))
				.status,
		).toBe(200);
		expect(
			(
				await call("POST", `/students/${sid}/crm/log`, {
					as: "crm",
					body: { logText: "x", logType: "apa_saja" },
				})
			).status,
		).toBe(400);
		expect((await auditOf(sid, "CRM_LOG_CREATED")).length).toBe(1);
		// Catatan tidak menandai monitoring selesai (ditandai manual oleh CRM)
		await db
			.update(crmData)
			.set({ isMonitoringParent: false })
			.where(eq(crmData.studentId, sid));
		await call("POST", `/students/${sid}/crm/log`, {
			as: "crm",
			body: { logText: "Telepon wali", logType: "orang_tua_masalah" },
		});
		expect((await crmRow(sid))?.isMonitoringParent).toBe(false);
	});

	it("hapus = arsip: baris tetap ada, tersembunyi, dan tercatat", async () => {
		const [log] = await db
			.select()
			.from(crmLogs)
			.where(
				and(eq(crmLogs.studentId, sid), eq(crmLogs.logText, "Wali dihubungi")),
			);
		const path = `/students/${sid}/crm/log/${log.id}`;
		expect((await call("DELETE", path, { as: "pmb" })).status).toBe(403);
		expect((await call("DELETE", path, { as: "crm" })).status).toBe(200);
		expect((await call("DELETE", path, { as: "crm" })).status).toBe(404);

		const kept = await db.query.crmLogs.findFirst({
			where: eq(crmLogs.id, log.id),
		});
		expect(kept?.archivedAt).not.toBeNull();
		const list = await call("GET", `/students/${sid}/crm/logs`, { as: "crm" });
		expect(list.json.data.some((l: any) => l.id === log.id)).toBe(false);
		const portal = await call("GET", "/mahasiswa/panel/crm", {
			as: "mahasiswa",
		});
		expect(portal.json.data.logs.some((l: any) => l.id === log.id)).toBe(false);
		const [audit] = await auditOf(sid, "CRM_LOG_ARCHIVED");
		expect((audit.beforeData as any).logText).toBe("Wali dihubungi");
	});
});

describe("CRM: akses mahasiswa", () => {
	it("tidak membaca endpoint staf berisi catatan internal", async () => {
		for (const path of [`/students/${sid}/crm`, `/students/${sid}/crm/logs`]) {
			expect([
				path,
				(await call("GET", path, { as: "mahasiswa" })).status,
			]).toEqual([path, 403]);
		}
	});

	it("portal dan daftar berkasnya tetap bisa dibuka", async () => {
		expect(
			(await call("GET", "/mahasiswa/panel/crm", { as: "mahasiswa" })).status,
		).toBe(200);
		expect(
			(await call("GET", `/students/${sid}/crm/documents`, { as: "mahasiswa" }))
				.status,
		).toBe(200);
		expect(
			(await call("GET", `/students/${sid}/crm/kehadiran`, { as: "mahasiswa" }))
				.status,
		).toBe(200);
	});
});

describe("CRM: berkas dicocokkan dengan mahasiswa", () => {
	it("verifikasi, hapus, unduh lewat id mahasiswa lain ditolak", async () => {
		const doc = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.studentId, other),
		});
		const base = `/students/${sid}/crm/documents/${doc!.id}`;
		expect((await call("PATCH", `${base}/verify`, { as: "crm" })).status).toBe(
			404,
		);
		expect((await call("DELETE", base, { as: "crm" })).status).toBe(404);
		expect((await call("GET", `${base}/download`, { as: "crm" })).status).toBe(
			404,
		);
	});

	it("unduh berkas sendiri diarahkan ke route berkas", async () => {
		const doc = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.studentId, other),
		});
		const res = await call(
			"GET",
			`/students/${other}/crm/documents/${doc!.id}/download`,
			{ as: "crm" },
		);
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe(doc!.fileUrl);
	});
});
