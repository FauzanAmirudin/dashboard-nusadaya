import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	attendanceRecords,
	attendanceSessions,
	auditLogs,
	crmData,
	crmDocuments,
	crmLogs,
	finalDecision,
	financeData,
	internshipData,
	odsAttendanceRecords,
	pmbData,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import { computeCrmChecklist } from "../src/lib/crm-checklist";
import { sanitizeNoteHtml } from "../src/lib/crm-content";
import { newlyBelowMinimum } from "../src/lib/crm-pembiasaan";
import { DEFAULT_CRM_RULES, setCrmRulesCache } from "../src/lib/crm-rules";
import { refreshCrmStatus } from "../src/lib/crm-store";
import { JWT_SECRET } from "../src/middleware/auth";
import { syncAttendanceAggregate } from "../src/routes/attendance";
import { CRM_ALL_DONE, ensureMonitoringLogs } from "./crm-acc-uji";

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
			name: `UJI CRM5 ${suffix} ${run}`,
			email: `crm5-${suffix}-${run}@contoh.test`,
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
		"pa",
		"dosen",
		"akademik",
		"evaluator",
		"mahasiswa",
	]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `crm5_${role}_${run}`,
				passwordHash: "x",
				fullName: `CRM5 ${role}`,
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
	// PA murni hanya boleh membuka mahasiswa bimbingannya (AKD-021)
	await db
		.update(students)
		.set({ studentUserId: userIds.mahasiswa, paId: userIds.pa })
		.where(eq(students.id, sid));
	await db.insert(crmData).values({ studentId: sid }).onConflictDoNothing();
});

// Hapus berurutan banyak mahasiswa uji: bisa >5 dtk saat suite penuh berjalan
const CLEANUP_TIMEOUT_MS = 30_000;
afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
}, CLEANUP_TIMEOUT_MS);

const COMPLETE = CRM_ALL_DONE;
/** Snapshot syarat ACC yang diberikan saat pembiasaan diwajibkan */
const ACC_KEYS_WITH_PEMBIASAAN = computeCrmChecklist(CRM_ALL_DONE, {
	pembiasaanWajib: true,
}).items.map((i) => i.key);
const setCrm = (id: number, values: Partial<typeof crmData.$inferInsert>) =>
	db.update(crmData).set(values).where(eq(crmData.studentId, id));
const done = async (id: number, name: string) =>
	computeCrmChecklist(await row(id)).items.find((i) => i.name === name)?.done;
const acad = (id: number) =>
	db.query.academicData.findFirst({ where: eq(academicData.studentId, id) });
const pdf = (documentKey: string) => {
	const form = new FormData();
	form.append("documentKey", documentKey);
	form.append(
		"file",
		new File(["%PDF-1.4 uji"], "laporan.pdf", { type: "application/pdf" }),
	);
	return form;
};
const thisYear = new Date().getFullYear();
const submitVideo = (body: Record<string, unknown>) =>
	call("POST", "/mahasiswa/panel/crm/monthly-video", { as: "mahasiswa", body });

describe("R1/R2: catatan monitoring", () => {
	it("skrip dibuang saat disimpan, format teks tetap", async () => {
		const res = await call("POST", `/students/${sid}/crm/log`, {
			as: "pa",
			body: {
				logType: "orang_tua_masalah",
				topic: "Kasus lama",
				logText:
					'<p>Isi <strong>tebal</strong><img src=x onerror="alert(1)"></p><script>alert(2)</script>',
			},
		});
		expect(res.status).toBe(200);
		const [log] = await db
			.select()
			.from(crmLogs)
			.where(eq(crmLogs.studentId, sid));
		expect(log.logText).toBe("<p>Isi <strong>tebal</strong></p>");
	});

	it("penyaring menahan variasi serangan dan menjaga isi biasa", () => {
		for (const bad of [
			"<title><img src=x onerror=alert(1)></title>",
			"<svg onload=alert(1)>x</svg>",
			"<scr<script>ipt>alert(1)</script>",
			'<a href="javascript:alert(1)">x</a>',
			'<p onclick="alert(1)" style="position:fixed">x</p>',
			'<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
			"<iframe srcdoc='<script>alert(1)</script>'></iframe>",
			"<textarea><img src=x onerror=alert(1)></textarea>",
		]) {
			expect(sanitizeNoteHtml(bad)).not.toMatch(
				/<[^>]*(onerror|onload|onclick|javascript:|style=)|<(script|svg|img|iframe)/i,
			);
		}
		const fine =
			"<h2>Judul</h2><ul><li><p>5 &lt; 6 &amp; <em>baik</em></p></li></ul><blockquote><p>kutip</p></blockquote>";
		expect(sanitizeNoteHtml(fine)).toBe(fine);
		expect(sanitizeNoteHtml("teks biasa")).toBe("teks biasa");
	});

	it("lampiran hanya berkas di server sendiri", async () => {
		const send = (url: string) =>
			call("POST", `/students/${sid}/crm/log`, {
				as: "crm",
				body: { logText: "x", attachments: [{ id: "1", url, name: "f" }] },
			});
		expect((await send("javascript:alert(1)")).status).toBe(400);
		expect((await send("https://jahat.test/a.png")).status).toBe(400);
		expect((await send("/files/01ABC/download")).status).toBe(200);
	});

	it("seluruh riwayat dikirim, bukan 5 terbaru", async () => {
		for (let i = 0; i < 6; i++) {
			await call("POST", `/students/${sid}/crm/log`, {
				as: "crm",
				body: { logText: "i", topic: `I${i}`, logType: "industri_komunikasi" },
			});
		}
		const res = await call("GET", `/students/${sid}/crm`, { as: "crm" });
		const topics = res.json.data.logs.map((l: any) => l.topic);
		expect(topics.length).toBeGreaterThan(6);
		expect(topics).toContain("Kasus lama");
	});
});

describe("R3/R11: presensi", () => {
	let id: number;
	const records: number[] = [];
	const ods = (method: string, path: string, body: unknown, as = "crm") =>
		call(method, `/attendance/mahasiswa/${path}`, { as, body });

	beforeAll(async () => {
		id = await makeStudent("presensi");
	});

	it("koreksi presensi menurunkan angka dan tercatat di audit", async () => {
		for (let day = 1; day <= 5; day++) {
			const res = await ods("POST", `${id}/ods`, {
				date: `2026-10-0${day}`,
				status: "hadir",
			});
			expect(res.status).toBe(200);
			records.push(res.json.data.id);
		}
		expect((await row(id))?.practiceDaysPresent).toBe(5);
		for (const recordId of records.slice(0, 2)) {
			await ods("PATCH", `${id}/ods/${recordId}`, { status: "alpha" });
		}
		const crm = await row(id);
		expect([crm?.practiceDaysPresent, crm?.practiceDaysTotal]).toEqual([3, 5]);
		const audits = await auditsFor(id, "PRACTICE_PRESENCE_UPDATED");
		expect(audits).toHaveLength(2);
		expect(audits[0].beforeData).toMatchObject({ status: "hadir" });
		expect(audits[0].afterData).toMatchObject({ status: "alpha" });
	});

	it("presensi mahasiswa lain, tanggal, dan status salah ditolak", async () => {
		const path = `${sid}/ods/${records[4]}`;
		expect((await ods("PATCH", path, { status: "alpha" })).status).toBe(404);
		const kept = await db.query.odsAttendanceRecords.findFirst({
			where: eq(odsAttendanceRecords.id, records[4]),
		});
		expect(kept?.status).toBe("hadir");
		const post = (body: unknown) => ods("POST", `${id}/pramagang`, body);
		expect((await post({ date: "2026-02-31", status: "hadir" })).status).toBe(
			400,
		);
		expect((await post({ date: "2026-02-01", status: "asal" })).status).toBe(
			400,
		);
		expect(
			(
				await ods(
					"POST",
					`${id}/ods`,
					{ date: "2026-10-09", status: "hadir" },
					"dosen",
				)
			).status,
		).toBe(403);
	});

	it("isian manual lama yang lebih besar dari catatan tidak hilang", async () => {
		const manual = await makeStudent("manual");
		await db
			.insert(academicData)
			.values({ studentId: manual })
			.onConflictDoNothing();
		await db
			.update(academicData)
			.set({ attendancePiketTotal: 20, attendancePiketPresent: 18 })
			.where(eq(academicData.studentId, manual));
		await syncAttendanceAggregate(manual);
		await syncAttendanceAggregate(manual);
		const a = await acad(manual);
		expect([a?.attendancePiketPresent, a?.attendancePiketTotal]).toEqual([
			18, 20,
		]);
	});

	it("menghapus sesi piket ikut menurunkan angka", async () => {
		const sessions = await db
			.insert(attendanceSessions)
			.values(
				["2026-10-01", "2026-10-02"].map((sessionDate) => ({
					sessionType: "piket",
					cohort: 99,
					subject: "Piket uji",
					room: "Lobi",
					sessionDate,
					startTime: "07:00",
					endTime: "08:00",
					createdBy: userIds.superadmin,
				})) as any,
			)
			.returning();
		await db.insert(attendanceRecords).values(
			sessions.map((s) => ({
				sessionId: s.id,
				studentId: id,
				status: "hadir",
				recordedBy: userIds.superadmin,
			})) as any,
		);
		await syncAttendanceAggregate(id);
		expect((await acad(id))?.attendancePiketTotal).toBe(2);
		for (const [i, s] of sessions.entries()) {
			const res = await call("DELETE", `/attendance/sessions/${s.id}`, {
				as: "superadmin",
			});
			expect(res.status).toBe(200);
			expect((await acad(id))?.attendancePiketTotal).toBe(1 - i);
		}
	});

	it("turun di bawah 80% mencabut persetujuan dan ACC, tercatat sebagai Sistem", async () => {
		for (const recordId of records) {
			await ods("PATCH", `${id}/ods/${recordId}`, { status: "hadir" });
		}
		// Pembiasaan hanya mencabut ACC bila diwajibkan saat ACC diberikan
		setCrmRulesCache({ pembiasaanWajib: true });
		await setCrm(id, {
			...COMPLETE,
			isAcc: true,
			status: "ACC",
			accChecklistKeys: ACC_KEYS_WITH_PEMBIASAAN,
		});
		await ods("PATCH", `${id}/ods/${records[0]}`, { status: "izin" });
		expect((await row(id))?.isAcc).toBe(true);
		await ods("PATCH", `${id}/ods/${records[0]}`, { status: "alpha" });
		expect((await row(id))?.practiceAttendance).toBe(true); // 4/5 = 80%
		await ods("PATCH", `${id}/ods/${records[1]}`, { status: "alpha" });
		const crm = await row(id);
		expect([crm?.practiceAttendance, crm?.isAcc, crm?.status]).toEqual([
			false,
			false,
			"PROSES",
		]);
		const [audit] = await auditsFor(id, "CRM_ACC_REVOKED");
		expect(audit.actorName).toBe("Sistem");
		expect(await auditsFor(id, "CRM_ATTENDANCE_APPROVAL_REVOKED")).toHaveLength(
			1,
		);
		setCrmRulesCache(DEFAULT_CRM_RULES);
	});

	it("bawaan (pembiasaan tidak wajib): pembiasaan turun tidak mencabut ACC", async () => {
		const other = await makeStudent("pembiasaan-bebas");
		await setCrm(other, {
			...COMPLETE,
			isAcc: true,
			status: "ACC",
			accChecklistKeys: computeCrmChecklist(COMPLETE).items.map((i) => i.key),
		});
		await setCrm(other, { practiceAttendance: false });
		await refreshCrmStatus(other, { reason: "uji" });
		expect((await row(other))?.isAcc).toBe(true);
	});

	it("persetujuan lama tidak dicabut hanya karena sinkron ulang", async () => {
		// Sudah di bawah 80% sebelum sinkron (data sebelum aturan ini)
		await setCrm(id, { ...COMPLETE, isAcc: true, status: "ACC" });
		await syncAttendanceAggregate(id);
		expect((await row(id))?.isAcc).toBe(true);
		const g = (present: number, total: number) => [
			{ label: "ODS", present, total },
		];
		expect(newlyBelowMinimum(g(0, 0), g(0, 0))).toHaveLength(0);
		expect(newlyBelowMinimum(g(1, 5), g(1, 6))).toHaveLength(0);
		expect(newlyBelowMinimum(g(4, 5), g(4, 6))).toHaveLength(1);
	});
});

describe("R4: keputusan akhir memeriksa ACC panel", () => {
	it("menolak tanpa ACC, menerima bila lengkap, dan tetap bisa dicabut", async () => {
		const id = await makeStudent("final");
		const evaluate = (evaluatorDecision: string, evaluatorNotes?: string) =>
			call("PATCH", `/students/${id}/final-decision`, {
				as: "evaluator",
				body: { evaluatorDecision, evaluatorNotes },
			});
		const approve = (isApproved: boolean) =>
			call("PATCH", `/students/${id}/final-decision/director-approval`, {
				as: "superadmin",
				body: { isApproved },
			});
		const denied = await evaluate("layak_berangkat");
		expect(denied.status).toBe(400);
		expect(denied.json.message).toContain("CRM");
		// Keputusan satu langkah (PR #4): Belum Layak (remedial) boleh sebelum
		// semua ACC, tetapi wajib beralasan
		expect((await evaluate("remedial")).status).toBe(400);
		expect((await evaluate("remedial", "Bahasa perlu diulang")).status).toBe(
			200,
		);

		for (const table of [pmbData, financeData, academicData, internshipData]) {
			await db
				.insert(table as typeof pmbData)
				.values({ studentId: id })
				.onConflictDoNothing();
			await db
				.update(table as typeof pmbData)
				.set({ isAcc: true })
				.where(eq(table.studentId, id));
		}
		// ACC Magang yang sah: checklist keberangkatan lengkap dan pembayaran
		// prasyarat lunas (ACC yang tidak memenuhi syarat dicabut otomatis)
		await db
			.update(internshipData)
			.set(
				Object.fromEntries(
					[
						"praPasporPasFoto",
						"praPasporKtm",
						"praPasporKtp",
						"praPasporKk",
						"praPasporAktaKelahiran",
						"praPasporSuratIzinOrtu",
						"praPasporSl21",
						"praPasporSkma",
						"praPasporRekomendasiDisdik",
						"praPasporKhs",
						"praPasporKrs",
						"praPasporTranskrip",
						"praPasporIjazah",
						"passportReady",
						"interviewReady",
						"mouReady",
						"loaConfirmed",
						"contractReady",
						"mcuReady",
						"visaReady",
						"ticketReady",
						"asesmenReady",
						"dokumentasiReady",
						"agenReady",
						"asuransiBtnBpjsReady",
						"asuransiPenempatanReady",
						"ahliWarisReady",
					].map((key) => [key, true]),
				),
			)
			.where(eq(internshipData.studentId, id));
		await db
			.update(financeData)
			.set({ registrasiStatus: true, mandiriSemesterStatus: true })
			.where(eq(financeData.studentId, id));
		const onlyCrm = await evaluate("layak_berangkat");
		expect(onlyCrm.json.message).toEndWith("belum ACC: CRM.");

		await setCrm(id, COMPLETE);
		await ensureMonitoringLogs(id);
		expect(
			(await call("POST", `/students/${id}/crm/acc`, { as: "crm" })).status,
		).toBe(200);
		expect((await evaluate("layak_berangkat")).status).toBe(200);
		// Keputusan satu langkah: Layak Berangkat = sekaligus persetujuan Direktur
		const decided = await db.query.finalDecision.findFirst({
			where: eq(finalDecision.studentId, id),
		});
		expect(decided?.isApprovedByDirector).toBe(true);
		// Persetujuan bisa dicabut, dan tidak bisa disetujui ulang selama
		// ACC panel belum lengkap
		expect((await approve(false)).status).toBe(200);
		await setCrm(id, { isAcc: false });
		expect((await approve(true)).status).toBe(400);
		await setCrm(id, { isAcc: true });
		expect((await approve(true)).status).toBe(200);
	});
});

describe("R5: checklist video butuh video", () => {
	it("video yang tidak ada tidak bisa disetujui", async () => {
		const id = await makeStudent("video");
		const review = (path: string, body: unknown) =>
			call("POST", `/students/${id}/crm/${path}`, { as: "crm", body });
		const approved = { status: "DISETUJUI" };
		expect(
			(await review("review-monthly-video", { ...approved, videoId: "palsu" }))
				.status,
		).toBe(404);
		expect((await review("review-monthly-video", approved)).status).toBe(404);
		expect((await review("review-pramagang-video", approved)).status).toBe(400);
		expect(await done(id, "Video Konten Bulanan")).toBe(false);
		expect(await done(id, "Laporan Pra-Magang")).toBe(false);

		// Setoran lama (satu tautan tanpa daftar) tetap bisa direview
		await setCrm(id, {
			monthlyVideoLink: "https://contoh.test/lama",
			pramagangVideoLink: "https://contoh.test/pm",
		});
		expect(
			(await review("review-monthly-video", { ...approved, videoId: "legacy" }))
				.status,
		).toBe(200);
		expect(await done(id, "Video Konten Bulanan")).toBe(true);
		expect((await review("review-pramagang-video", approved)).status).toBe(200);

		// Membatalkan laporan benar-benar membatalkan checklist
		await call("PATCH", `/students/${id}/crm`, {
			as: "crm",
			body: { isPrammagangReport: false },
		});
		expect(await done(id, "Laporan Pra-Magang")).toBe(false);
		expect((await row(id))?.pramagangVideoStatus).toBe("MENUNGGU_REVIEW");
	});
});

describe("R6: progres di daftar mahasiswa", () => {
	it("sama dengan panel, termasuk Tri Dharma yang hanya ada di daftar kegiatan", async () => {
		const id = await makeStudent("daftar");
		await setCrm(id, {
			...COMPLETE,
			isTriDharma: false,
			triDharmaDetails: [{ id: "td", status: "DISETUJUI" }],
		});
		const res = await call(
			"GET",
			`/students?search=${encodeURIComponent(`daftar ${run}`)}&limit=50`,
			{ as: "crm" },
		);
		const list = res.json.data?.data ?? res.json.data;
		const item = list.find((s: any) => s.student.id === id);
		expect(computeCrmChecklist(item.crm).completed).toBe(16);
	});
});

describe("R7/R12/R14: setoran portal", () => {
	it("menyunting video yang tidak ada tidak dibalas berhasil", async () => {
		const res = await submitVideo({
			videoLink: "https://contoh.test/hilang",
			month: "Januari",
			year: thisYear,
			editId: "sudah-dihapus",
		});
		expect(res.status).toBe(404);
		expect((await row(sid))?.monthlyVideoLink).toBeNull();
	});

	it("satu setoran per bulan saat disunting, dan bulan mendatang ditolak", async () => {
		const year = thisYear - 1;
		for (const month of ["April", "Mei"]) {
			const res = await submitVideo({
				videoLink: `https://contoh.test/${month}`,
				month,
				year,
			});
			expect(res.status).toBe(200);
		}
		const mei = ((await row(sid))?.monthlyVideos as any[]).find(
			(v) => v.month === "Mei",
		);
		const edit = (month: string) =>
			submitVideo({
				videoLink: "https://contoh.test/mei-baru",
				month,
				year,
				editId: mei.id,
			});
		expect((await edit("April")).status).toBe(400);
		expect((await edit("Mei")).status).toBe(200);
		expect((await edit("Juni")).status).toBe(200);
		expect((await row(sid))?.monthlyVideos).toHaveLength(2);
		const future = await submitVideo({
			videoLink: "https://contoh.test/nanti",
			month: "Desember",
			year: thisYear + 1,
		});
		expect(future.status).toBe(400);
	});

	it("setoran lama tanpa daftar bisa disunting dari portal", async () => {
		await setCrm(sid, {
			monthlyVideos: [],
			monthlyVideoLink: "https://contoh.test/lama",
		});
		const res = await submitVideo({
			videoLink: "https://contoh.test/lama-baru",
			month: "Januari",
			year: thisYear,
			editId: "legacy",
		});
		expect(res.status).toBe(200);
		expect((await row(sid))?.monthlyVideos).toHaveLength(1);
	});

	it("Tri Dharma kosong atau berstatus sembarang ditolak", async () => {
		const portal = (body: Record<string, unknown>) =>
			call("POST", "/mahasiswa/panel/crm/tri-dharma", {
				as: "mahasiswa",
				body: {
					category: "pkm",
					locationType: "desa_binaan",
					locationName: "Desa",
					title: "PKM",
					date: "",
					...body,
				},
			});
		expect((await portal({ title: " " })).status).toBe(400);
		expect((await portal({ date: "bukan-tanggal" })).status).toBe(400);
		expect((await portal({})).status).toBe(200);
		const staff = (body: Record<string, unknown>) =>
			call("POST", `/students/${sid}/crm/tri-dharma`, {
				as: "crm",
				body: { locationName: "Desa", title: "PKM Staf", ...body },
			});
		expect((await staff({ status: "ASAL" })).status).toBeGreaterThanOrEqual(
			400,
		);
		expect((await staff({ title: "" })).status).toBe(400);
		const saved = await staff({ status: "PERLU_REVISI", isDone: true });
		expect(saved.json.data.at(-1)).toMatchObject({
			status: "PERLU_REVISI",
			isDone: false,
		});
	});
});

describe("R8: waiting list", () => {
	it("portal dan berkas CRM terkunci sebelum DP diverifikasi", async () => {
		const setStatus = (studentStatus: "aktif" | "menunggu_pembayaran") =>
			db.update(students).set({ studentStatus }).where(eq(students.id, sid));
		const video = {
			videoLink: "https://contoh.test/w",
			month: "Maret",
			year: thisYear - 1,
		};
		await setStatus("menunggu_pembayaran");
		const docs = `/students/${sid}/crm/documents`;
		expect((await submitVideo(video)).status).toBe(400);
		for (const as of ["mahasiswa", "crm"]) {
			const res = await call("POST", docs, { as, form: pdf("ods_1_report") });
			expect(res.status).toBe(400);
			expect(res.json.message).toContain("DP");
		}
		await setStatus("aktif");
		expect((await submitVideo(video)).status).toBe(200);
	});
});

describe("R9/R15: ACC", () => {
	it("ACC dan perubahan checklist bersamaan tidak menghasilkan ACC yang tidak lengkap", async () => {
		const id = await makeStudent("balapan");
		for (let i = 0; i < 40; i++) {
			await setCrm(id, { ...COMPLETE, isAcc: false, status: "AMAN" });
			// Monitoring otomatis: checklist turun karena catatan orang tua diarsipkan
			const logId = await ensureMonitoringLogs(id);
			await Promise.all([
				call("POST", `/students/${id}/crm/acc`, { as: "crm" }),
				call("DELETE", `/students/${id}/crm/log/${logId}`, { as: "crm" }),
			]);
			const crm = await row(id);
			expect([crm?.isAcc, crm?.status]).toEqual([false, "PROSES"]);
		}
	}, 60_000);

	it("batal ACC yang belum ada tidak menulis audit, mahasiswa tidak ada = 404", async () => {
		const id = await makeStudent("batal");
		const cancel = () =>
			call("DELETE", `/students/${id}/crm/acc`, { as: "crm" });
		expect((await cancel()).status).toBe(200);
		expect(await auditsFor(id, "CRM_ACC_REVOKED")).toHaveLength(0);
		await setCrm(id, COMPLETE);
		await ensureMonitoringLogs(id);
		await call("POST", `/students/${id}/crm/acc`, { as: "crm" });
		expect((await row(id))?.accBy).toBe(userIds.crm);
		expect((await cancel()).status).toBe(200);
		const crm = await row(id);
		expect([crm?.isAcc, crm?.accBy, crm?.status]).toEqual([
			false,
			null,
			"AMAN",
		]);
		expect(await auditsFor(id, "CRM_ACC_REVOKED")).toHaveLength(1);
		const missing = await call("PATCH", "/students/99999999/crm", {
			as: "crm",
			body: { isMonitoringParent: true },
		});
		expect(missing.status).toBe(404);
	});
});

describe("R10: data yang dikirim per peran", () => {
	it("dosen tidak menerima keuangan, PMB, dan catatan; CRM tetap lengkap", async () => {
		const read = async (as: string) =>
			(await call("GET", `/students/${sid}/crm`, { as })).json.data;
		const dosen = await read("dosen");
		expect(dosen.crm.studentId).toBe(sid);
		expect([dosen.finance, dosen.pmb, dosen.logs]).toEqual([
			undefined,
			undefined,
			[],
		]);
		const pa = await read("pa");
		expect(pa.logs.length).toBeGreaterThan(0);
		expect(pa.finance).toBeUndefined();
		const crm = await read("crm");
		expect(crm.pmb.studentId).toBe(sid);
		expect("finance" in crm).toBe(true);
		const logs = (as: string) =>
			call("GET", `/students/${sid}/crm/logs`, { as });
		expect((await logs("dosen")).status).toBe(403);
		expect((await logs("crm")).status).toBe(200);
	});
});

describe("R13/R16: hapus berkas CRM", () => {
	const docs = () => `/students/${sid}/crm/documents`;
	const lastDoc = async () =>
		(
			await db
				.select()
				.from(crmDocuments)
				.where(eq(crmDocuments.studentId, sid))
		).at(-1)!;

	it("mahasiswa bisa menghapus laporannya sendiri selama belum disetujui", async () => {
		await setCrm(sid, { isAcc: false });
		const up = await call("POST", docs(), {
			as: "mahasiswa",
			form: pdf("ods_2_report"),
		});
		expect(up.status).toBe(200);
		const doc = await lastDoc();
		const path = `${docs()}/${doc.id}`;
		await setCrm(sid, { isOds2Report: true });
		expect((await call("DELETE", path, { as: "mahasiswa" })).status).toBe(403);
		await setCrm(sid, { isOds2Report: false });
		expect((await call("DELETE", path, { as: "mahasiswa" })).status).toBe(200);
		expect((await call("DELETE", path, { as: "crm" })).status).toBe(404);
	});

	it("menghapus laporan ODS membersihkan status review sesinya", async () => {
		await call("PATCH", `/students/${sid}/crm`, {
			as: "crm",
			body: {
				odsDetails: [{ date: "2026-10-01", industry: "Hotel", isDone: false }],
			},
		});
		await call("POST", docs(), { as: "crm", form: pdf("ods_1_report") });
		expect(((await row(sid))?.odsDetails as any[])[0].isDone).toBe(true);
		const doc = await lastDoc();
		expect(
			(await call("DELETE", `${docs()}/${doc.id}`, { as: "dosen" })).status,
		).toBe(403);
		expect(
			(await call("DELETE", `${docs()}/${doc.id}`, { as: "crm" })).status,
		).toBe(200);
		expect(((await row(sid))?.odsDetails as any[])[0]).toMatchObject({
			date: "2026-10-01",
			industry: "Hotel",
			isDone: false,
			hasReport: false,
			reviewStatus: null,
		});
		expect(await done(sid, "Laporan ODS 1")).toBe(false);
	});
});

describe("Rekap kehadiran manual (academic-data)", () => {
	it("hanya Akademik, angka divalidasi, tercatat di audit, dan bertahan setelah sinkron", async () => {
		const id = await makeStudent("rekap");
		const patch = (as: string, body: unknown) =>
			call("PATCH", `/attendance/academic-data/${id}`, { as, body });
		const piket = { attendancePiketTotal: 10, attendancePiketPresent: 9 };
		for (const as of ["dosen", "crm", "pa"]) {
			expect((await patch(as, piket)).status).toBe(403);
		}
		expect(
			(
				await patch("akademik", {
					attendancePiketTotal: 5,
					attendancePiketPresent: 6,
				})
			).status,
		).toBe(400);
		expect((await patch("akademik", { attendancePiketTotal: -1 })).status).toBe(
			400,
		);
		expect(
			(await patch("akademik", { attendancePiketTotal: "10" })).status,
		).toBe(400);
		expect((await patch("akademik", {})).status).toBe(400);
		expect(
			(
				await call("PATCH", "/attendance/academic-data/99999999", {
					as: "akademik",
					body: piket,
				})
			).status,
		).toBe(404);

		const ok = await patch("akademik", piket);
		expect(ok.status).toBe(200);
		await syncAttendanceAggregate(id);
		const a = await acad(id);
		expect([a?.attendancePiketPresent, a?.attendancePiketTotal]).toEqual([
			9, 10,
		]);
		const [audit] = await auditsFor(id, "ATTENDANCE_SUMMARY_EDITED");
		expect(audit.afterData).toEqual(piket);
		expect(audit.userId).toBe(userIds.akademik);

		expect(
			(await call("DELETE", `/attendance/academic-data/${id}`, { as: "dosen" }))
				.status,
		).toBe(403);
		expect(
			(
				await call("DELETE", `/attendance/academic-data/${id}`, {
					as: "akademik",
				})
			).status,
		).toBe(200);
		expect((await acad(id))?.attendancePiketTotal).toBe(0);
		expect(await auditsFor(id, "ATTENDANCE_SUMMARY_RESET")).toHaveLength(1);
	});

	it("isian manual yang menurunkan kehadiran ikut mencabut persetujuan CRM", async () => {
		const id = await makeStudent("rekap2");
		const patch = (body: unknown) =>
			call("PATCH", `/attendance/academic-data/${id}`, {
				as: "akademik",
				body,
			});
		await patch({ attendancePiketTotal: 10, attendancePiketPresent: 10 });
		setCrmRulesCache({ pembiasaanWajib: true });
		await setCrm(id, {
			...COMPLETE,
			isAcc: true,
			status: "ACC",
			accChecklistKeys: ACC_KEYS_WITH_PEMBIASAAN,
		});
		await patch({ attendancePiketPresent: 5 });
		const crm = await row(id);
		setCrmRulesCache(DEFAULT_CRM_RULES);
		expect([crm?.practiceAttendance, crm?.isAcc]).toEqual([false, false]);
	});
});
