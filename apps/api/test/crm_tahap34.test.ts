import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	auditLogs,
	backupJobs,
	crmData,
	crmLogs,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import { buildMonthlyRecap, normalizeMonth } from "../src/lib/crm-content";
import { alignCrmStatus } from "../src/lib/crm-maintenance";
import { JWT_SECRET } from "../src/middleware/auth";
import { backupService } from "../src/modules/backup/service/backup.service";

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
			name: `UJI CRM34 ${suffix} ${run}`,
			email: `crm34-${suffix}-${run}@contoh.test`,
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
	for (const role of ["superadmin", "pmb", "crm", "finance", "mahasiswa"]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `crm34_${role}_${run}`,
				passwordHash: "x",
				fullName: `CRM34 ${role}`,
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
	await db.insert(crmData).values({ studentId: sid }).onConflictDoNothing();
});

afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

describe("Tahap 3: audit perubahan data CRM", () => {
	it("PATCH CRM mencatat nilai sebelum dan sesudah", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			// Monitoring kini otomatis dari catatan; pakai kolom form lain
			body: { isVocabComplete: true },
		});
		expect(res.status).toBe(200);
		const audits = await auditsFor(sid, "CRM_DATA_UPDATED");
		const last = audits.at(-1)!;
		expect(last.beforeData).toMatchObject({ isVocabComplete: false });
		expect(last.afterData).toMatchObject({ isVocabComplete: true });
		// Kolom status/ACC punya audit sendiri, tidak ikut di sini
		expect(Object.keys(last.afterData as object)).not.toContain("updatedAt");
	});

	it("setoran portal dan review CRM tercatat dengan aksinya masing-masing", async () => {
		const submit = await call("POST", "/mahasiswa/panel/crm/pramagang-video", {
			as: "mahasiswa",
			body: { videoLink: `https://contoh.test/pramagang-${run}` },
		});
		expect(submit.status).toBe(200);
		const review = await call(
			"POST",
			`/students/${sid}/crm/review-pramagang-video`,
			{
				as: "crm",
				body: { status: "PERLU_REVISI", notes: "Suara kurang jelas" },
			},
		);
		expect(review.status).toBe(200);
		const submitted = await auditsFor(sid, "CRM_VIDEO_SUBMITTED");
		const reviewed = await auditsFor(sid, "CRM_VIDEO_REVIEWED");
		expect(submitted.at(-1)?.userId).toBe(userIds.mahasiswa);
		expect(reviewed.at(-1)?.afterData).toMatchObject({
			pramagangVideoStatus: "PERLU_REVISI",
		});
	});
});

describe("Tahap 3: rekap orang tua, backup, dan status", () => {
	it("membuat rekap PDF untuk orang tua tercatat sebagai catatan dan audit", async () => {
		const denied = await call("POST", `/students/${sid}/crm/rekap-orang-tua`, {
			as: "finance",
			body: { format: "pdf" },
		});
		expect(denied.status).toBe(403);
		const res = await call("POST", `/students/${sid}/crm/rekap-orang-tua`, {
			as: "crm",
			body: { format: "pdf", notes: "Mohon dukung <b>hafalan</b> di rumah" },
		});
		expect(res.status).toBe(200);
		const log = await db.query.crmLogs.findFirst({
			where: eq(crmLogs.id, res.json.data.logId),
		});
		expect(log?.logType).toBe("orang_tua_komunikasi");
		expect(log?.logText).toContain("&lt;b&gt;hafalan");
		expect((await auditsFor(sid, "CRM_PARENT_REPORT_CREATED")).length).toBe(1);
	});

	it("backup per mahasiswa menulis 00_Data/crm.json termasuk catatan arsip", async () => {
		const log = await call("POST", `/students/${sid}/crm/log`, {
			as: "crm",
			body: { logText: "Catatan untuk diarsip", logType: "orang_tua_masalah" },
		});
		expect(log.status).toBe(200);
		const [latest] = await db
			.select()
			.from(crmLogs)
			.where(eq(crmLogs.studentId, sid))
			.orderBy(crmLogs.id);
		const archived = await call(
			"DELETE",
			`/students/${sid}/crm/log/${latest.id}`,
			{ as: "crm" },
		);
		expect(archived.status).toBe(200);

		const jobId = `UJICRM${run}`;
		await db.insert(backupJobs).values({
			id: jobId,
			type: "student",
			status: "queued",
			filters: { studentId: sid },
			createdBy: userIds.superadmin,
		});
		await backupService.executeBackup(jobId, "student", { studentId: sid });
		const job = (await db.query.backupJobs.findFirst({
			where: eq(backupJobs.id, jobId),
		}))!;
		expect(job.status).toBe("completed");
		const manifest = JSON.parse(
			await readFile(join(job.outputPath!, "manifest.json"), "utf-8"),
		);
		const entry = manifest.data_files.find((f: any) =>
			f.path.endsWith("00_Data/crm.json"),
		);
		expect(entry).toBeDefined();
		// pmb.json tetap file data pertama (dipakai tes PMB)
		expect(manifest.data_files[0].path).toEndWith("00_Data/pmb.json");
		const snapshot = JSON.parse(
			await readFile(join(job.outputPath!, entry.path), "utf-8"),
		);
		expect(snapshot.data.crmData.studentId).toBe(sid);
		expect(
			snapshot.data.logs.some(
				(l: any) => l.id === latest.id && l.archivedAt !== null,
			),
		).toBe(true);
		expect(snapshot.data.logs[0].authorName).toBe("CRM34 crm");
		await db.delete(backupJobs).where(eq(backupJobs.id, jobId));
	});

	it("penyelarasan status: ACC tidak dicabut, status mengikuti checklist", async () => {
		await db
			.update(crmData)
			.set({ isAcc: true, status: "AMAN" })
			.where(eq(crmData.studentId, sid));
		await alignCrmStatus();
		let r = await row(sid);
		expect([r?.isAcc, r?.status]).toEqual([true, "ACC"]);

		await db
			.update(crmData)
			.set({ isAcc: false, status: "ACC" })
			.where(eq(crmData.studentId, sid));
		await alignCrmStatus();
		r = await row(sid);
		expect(r?.isAcc).toBe(false);
		expect(r?.status).toBe("BUTUH_PERHATIAN");
		const aligned = await auditsFor(sid, "CRM_STATUS_ALIGNED");
		expect(aligned.length).toBe(2);
		expect(await alignCrmStatus()).toBe(0);
	});

	it("ringkasan dashboard menghitung status yang ditulis CRM", async () => {
		const res = await call("GET", "/dashboard/summary", { as: "superadmin" });
		expect(res.status).toBe(200);
		const crm = JSON.stringify(res.json);
		expect(crm).toContain('"butuhPerhatian"');
		expect(crm).toContain('"proses"');
	});
});

describe("Tahap 4: video konten bulanan", () => {
	it("bulan harus dari daftar baku; tautan harus http(s)", async () => {
		const badMonth = await call("POST", "/mahasiswa/panel/crm/monthly-video", {
			as: "mahasiswa",
			body: {
				videoLink: "https://contoh.test/a",
				month: "Bulan 13",
				year: 2026,
			},
		});
		expect(badMonth.status).toBe(400);
		const badLink = await call("POST", "/mahasiswa/panel/crm/monthly-video", {
			as: "mahasiswa",
			body: { videoLink: "javascript:alert(1)", month: "Maret", year: 2026 },
		});
		expect(badLink.status).toBe(400);
		const ok = await call("POST", "/mahasiswa/panel/crm/monthly-video", {
			as: "mahasiswa",
			body: {
				videoLink: `https://contoh.test/v-${run}`,
				month: "maret",
				year: 2026,
			},
		});
		expect(ok.status).toBe(200);
		const videos = (await row(sid))?.monthlyVideos as any[];
		expect(videos[0].month).toBe("Maret");
	});

	it("rekap per bulan menandai bulan yang belum disetor", () => {
		const recap = buildMonthlyRecap(
			[
				{ id: "a", month: "Januari", year: 2026, status: "DISETUJUI" },
				{ id: "b", month: "Februari", year: 2026, status: "PERLU_REVISI" },
				{ id: "c", month: "Februari", year: 2026, status: "MENUNGGU_REVIEW" },
			],
			new Date("2026-01-15T00:00:00+07:00"),
			new Date("2026-04-10T00:00:00+07:00"),
		);
		expect(recap.items.map((i) => `${i.month}:${i.status}`)).toEqual([
			"Januari:DISETUJUI",
			"Februari:MENUNGGU_REVIEW",
			"Maret:BELUM",
			"April:BELUM",
		]);
		expect(recap.summary.belum).toBe(2);
		expect(normalizeMonth(" juni ")).toBe("Juni");
	});

	it("rekap tampil di respons CRM dan portal", async () => {
		const staff = await call("GET", `/students/${sid}/crm`, { as: "crm" });
		expect(staff.json.data.monthlyRecap.items.length).toBeGreaterThan(0);
		const portal = await call("GET", "/mahasiswa/panel/crm", {
			as: "mahasiswa",
		});
		expect(portal.status).toBe(200);
		expect(JSON.stringify(portal.json)).toContain("monthlyRecap");
	});
});

describe("Tahap 4: review ODS per sesi", () => {
	it("unggahan mahasiswa menunggu review; revisi wajib bercatatan dan tampil di portal", async () => {
		await db
			.update(crmData)
			.set({ odsDetails: [], isOds2Report: false })
			.where(eq(crmData.studentId, sid));
		const form = new FormData();
		form.append("documentKey", "ods_2_report");
		form.append(
			"file",
			new File(["%PDF-1.4"], "ods2.pdf", { type: "application/pdf" }),
		);
		const up = await call("POST", `/students/${sid}/crm/documents`, {
			as: "mahasiswa",
			form,
		});
		expect(up.status).toBe(200);
		let ods = (await row(sid))?.odsDetails as any[];
		expect(ods[1].reviewStatus).toBe("MENUNGGU_REVIEW");

		const noNotes = await call("POST", `/students/${sid}/crm/review-ods`, {
			as: "crm",
			body: { session: 2, status: "PERLU_REVISI" },
		});
		expect(noNotes.status).toBe(400);
		const revise = await call("POST", `/students/${sid}/crm/review-ods`, {
			as: "crm",
			body: {
				session: 2,
				status: "PERLU_REVISI",
				notes: "Lampirkan foto kegiatan",
			},
		});
		expect(revise.status).toBe(200);
		ods = (await row(sid))?.odsDetails as any[];
		expect([ods[1].reviewStatus, ods[1].isDone]).toEqual([
			"PERLU_REVISI",
			false,
		]);
		expect((await auditsFor(sid, "CRM_ODS_REVIEWED")).length).toBe(1);

		const portal = await call("GET", "/mahasiswa/panel/crm", {
			as: "mahasiswa",
		});
		expect(JSON.stringify(portal.json)).toContain("Lampirkan foto kegiatan");
	});

	it("setujui butuh tanggal & industri; layar CRM tidak bisa memalsukan status review", async () => {
		const early = await call("POST", `/students/${sid}/crm/review-ods`, {
			as: "crm",
			body: { session: 2, status: "DISETUJUI" },
		});
		expect(early.status).toBe(400);

		const ods = (await row(sid))?.odsDetails as any[];
		const edited = ods.map((o: any, i: number) =>
			i === 1
				? {
						...o,
						date: "2026-10-02",
						industry: "Hotel B",
						reviewStatus: "DISETUJUI",
					}
				: o,
		);
		await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { odsDetails: edited },
		});
		let r = await row(sid);
		// Status review dari klien diabaikan: masih perlu revisi sampai dicentang/disetujui
		expect((r?.odsDetails as any[])[1].reviewStatus).toBe("PERLU_REVISI");

		const approve = await call("POST", `/students/${sid}/crm/review-ods`, {
			as: "crm",
			body: { session: 2, status: "DISETUJUI" },
		});
		expect(approve.status).toBe(200);
		r = await row(sid);
		expect([(r?.odsDetails as any[])[1].isDone, r?.isOds2Report]).toEqual([
			true,
			true,
		]);
	});
});

describe("Tahap 4: catatan, tautan, dan route lama", () => {
	it("catatan komunikasi industri diterima", async () => {
		const res = await call("POST", `/students/${sid}/crm/log`, {
			as: "crm",
			body: {
				logText: "Kunjungan rutin ke hotel",
				logType: "industri_komunikasi",
			},
		});
		expect(res.status).toBe(200);
	});

	it("catatan kasus tersimpan dan terlihat di portal", async () => {
		const res = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { hasActiveCase: true, caseNotes: "Didampingi soal jadwal ODS" },
		});
		expect(res.status).toBe(200);
		const portal = await call("GET", "/mahasiswa/panel/crm", {
			as: "mahasiswa",
		});
		expect(JSON.stringify(portal.json)).toContain("Didampingi soal jadwal ODS");
	});

	it("tautan selain http(s) ditolak", async () => {
		const patch = await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: { pramagangVideoLink: "javascript:alert(1)" },
		});
		expect(patch.status).toBe(400);
		const tri = await call("POST", "/mahasiswa/panel/crm/tri-dharma", {
			as: "mahasiswa",
			body: {
				category: "pkm",
				locationType: "desa_binaan",
				locationName: "Desa Uji",
				title: "PKM Uji",
				date: "2026-11-02",
				reportUrl: "javascript:alert(1)",
			},
		});
		expect(tri.status).toBe(400);
	});

	it("route upload lama mengembalikan 410", async () => {
		const form = new FormData();
		form.append(
			"file",
			new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" }),
		);
		const res = await call("POST", `/students/${sid}/crm/upload/ods_report`, {
			as: "crm",
			form,
		});
		expect(res.status).toBe(410);
		expect(res.json.code).toBe("CRM_UPLOAD_ROUTE_MOVED");
	});
});

describe("Celah S7: sinkron kehadiran", () => {
	it("hanya CRM, superadmin, dan akademik yang bisa memicu sinkron", async () => {
		const finance = await call("POST", `/students/${sid}/crm/kehadiran/sync`, {
			as: "finance",
		});
		expect(finance.status).toBe(403);
		const crm = await call("POST", `/students/${sid}/crm/kehadiran/sync`, {
			as: "crm",
		});
		expect(crm.status).toBe(200);
	});
});

describe("Celah S6: tautan Tri Dharma dari staf", () => {
	it("form Tri Dharma staf menolak tautan selain http(s) atau berkas internal", async () => {
		const res = await call("POST", `/students/${sid}/crm/tri-dharma`, {
			as: "crm",
			body: {
				category: "pkm",
				locationType: "desa_binaan",
				locationName: "Desa Uji",
				title: "PKM Staf",
				date: "2026-11-05",
				documentationUrl: "javascript:alert(1)",
			},
		});
		expect(res.status).toBe(400);
	});
});
