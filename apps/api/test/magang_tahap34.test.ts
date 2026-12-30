import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	auditLogs,
	backupJobs,
	crmData,
	departureAssessmentNotes,
	financeData,
	internshipData,
	internshipInterviews,
	pmbData,
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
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
			name: `UJI MG34 ${suffix} ${run}`,
			email: `mg34-${suffix}-${run}@contoh.test`,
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
				username: `mg34_${role}_${run}`,
				passwordHash: "x",
				fullName: `MG34 ${role}`,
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

describe("K3: wawancara menunggu prasyarat Magang", () => {
	it("ditolak sebelum prasyarat lengkap; wawancara lama tetap bisa diubah", async () => {
		const id = await makeStudent("wawancara");
		const add = () =>
			call("POST", `/students/${id}/internship/interviews`, {
				as: "magang",
				body: { result: "menunggu", partnerName: "Hotel Uji" },
			});
		const early = await add();
		expect(early.status).toBe(400);
		expect(early.json.code).toBe("MAGANG_PREREQUISITES");
		expect(early.json.message).toContain("ACC PMB");
		expect(
			await db
				.select()
				.from(internshipInterviews)
				.where(eq(internshipInterviews.studentId, id)),
		).toHaveLength(0);

		await meetPrerequisites(id);
		const ok = await add();
		expect(ok.status).toBe(200);
		// Prasyarat gugur lagi: hasil wawancara yang sudah ada tetap bisa diisi
		await db
			.update(pmbData)
			.set({ isAcc: false })
			.where(eq(pmbData.studentId, id));
		const update = await call(
			"PATCH",
			`/students/${id}/internship/interviews/${ok.json.data.id}`,
			{ as: "magang", body: { result: "lulus" } },
		);
		expect(update.status).toBe(200);
		expect((await add()).status).toBe(400);
	});
});

describe("M6 + PR #4: buku pembayaran agensi dicatat Finance", () => {
	const setTotal = (id: number, total: number, as = "finance") =>
		call("PUT", `/students/${id}/finance/agency-ledger/total`, {
			as,
			body: { total },
		});
	const pay = (id: number, nominal: number, as = "finance") => {
		const form = new FormData();
		form.append("nominal", String(nominal));
		form.append("paidDate", "2026-11-01");
		form.append(
			"file",
			new File(["%PDF-1.4 bukti agensi"], "bukti.pdf", {
				type: "application/pdf",
			}),
		);
		return call("POST", `/students/${id}/finance/agency-ledger/payments`, {
			as,
			form,
		});
	};

	it("hanya Finance/superadmin; Magang ditolak 403; route termin lama hilang", async () => {
		const id = await makeStudent("agensi");
		expect((await patch(id, { agenDpPaid: true })).status).toBe(403);
		expect((await patch(id, { agenTotalNominal: 1 })).status).toBe(403);
		for (const as of ["magang", "dosen", "pmb"]) {
			expect((await setTotal(id, 10_000_000, as)).status).toBe(403);
		}
		// Route per termin (M6 lama) dan verifikasi lama sudah diganti buku pembayaran
		const old = await call("PATCH", `/students/${id}/finance/agency-payments`, {
			as: "finance",
			body: { agenDpPaid: true },
		});
		expect(old.status).toBe(404);
		const verify = await call(
			"POST",
			`/students/${id}/internship/agency-payment/dp/verify`,
			{ as: "finance" },
		);
		expect(verify.status).toBe(404);

		expect((await setTotal(id, 10_000_000)).status).toBe(200);
		expect(await auditsFor(id, "AGENCY_TOTAL_UPDATED")).toHaveLength(1);
	});

	it("pembayaran berbukti tercatat, menyalakan penanda DP/Lunas, dan diaudit", async () => {
		const id = await makeStudent("ledger");
		expect((await pay(id, 1_000_000)).status).toBe(400); // total belum diisi
		await setTotal(id, 10_000_000);

		const first = await pay(id, 4_000_000);
		expect(first.status).toBe(200);
		let row = await magang(id);
		expect([row?.agenDpPaid, row?.agenPelunasanPaid]).toEqual([true, false]);
		// Total tidak boleh di bawah yang sudah terbayar
		expect((await setTotal(id, 3_000_000)).status).toBe(400);

		const second = await pay(id, 6_000_000, "superadmin");
		expect(second.status).toBe(200);
		row = await magang(id);
		expect(row?.agenPelunasanPaid).toBe(true);
		const recorded = await auditsFor(id, "AGENCY_PAYMENT_RECORDED");
		expect(recorded).toHaveLength(2);

		const paymentId = second.json.data.payments.at(-1).id;
		const del = await call(
			"DELETE",
			`/students/${id}/finance/agency-ledger/payments/${paymentId}`,
			{ as: "finance" },
		);
		expect(del.status).toBe(200);
		expect((await magang(id))?.agenPelunasanPaid).toBe(false);
		expect(await auditsFor(id, "AGENCY_PAYMENT_DELETED")).toHaveLength(1);
	});
});

describe("Perapian: kolom dan route lama", () => {
	it("dana talangan lama tidak bisa diubah; route lama sudah tidak ada", async () => {
		expect((await patch(sid, { isDanaTahap1Disbursed: true })).status).toBe(
			400,
		);
		expect((await patch(sid, { danaTahap2Amount: 1000 })).status).toBe(400);
		const schedule = await call(
			"PATCH",
			`/students/${sid}/internship/schedule`,
			{ as: "magang", body: { destinationCity: "Taipei" } },
		);
		expect(schedule.status).toBe(404);
		expect(
			(await call("GET", "/magang/dashboard", { as: "magang" })).status,
		).toBe(404);
		const portal = await call("GET", "/mahasiswa/panel/magang", {
			as: "mahasiswa",
		});
		expect("danaTahap1Amount" in portal.json.data).toBe(false);
	});

	it("detail mahasiswa menyembunyikan data pribadi Magang dari peran lain", async () => {
		await patch(sid, {
			ahliWarisNik: "3201000000000002",
			passportNo: "Y1111111",
		});
		const read = async (as: string) =>
			(await call("GET", `/students/${sid}`, { as })).json.data.internship;
		const dosen = await read("dosen");
		expect([dosen.ahliWarisNik, dosen.passportNo]).toEqual([null, null]);
		expect((await read("magang")).ahliWarisNik).toBe("3201000000000002");
		expect((await read("mahasiswa")).passportNo).toBe("Y1111111");
	});
});

describe("Asesmen keberangkatan: nilai dan catatan", () => {
	const assessment = (id: number) => `/students/${id}/departure-assessment`;

	it("nilai desimal ditolak 400, bukan error server", async () => {
		const res = await call("PATCH", assessment(sid), {
			as: "akademik",
			body: { score: 87.5 },
		});
		expect(res.status).toBe(400);
		expect(
			(
				await call("PATCH", assessment(sid), {
					as: "akademik",
					body: { score: 88 },
				})
			).status,
		).toBe(200);
	});

	it("catatan hanya lewat mahasiswanya sendiri, dan setiap perubahan diaudit", async () => {
		const other = await makeStudent("asesmen");
		const created = await call("POST", `${assessment(sid)}/notes`, {
			as: "akademik",
			body: { content: "Perlu latihan wawancara" },
		});
		const noteId = created.json.data.id;
		const viaOther = `${assessment(other)}/notes/${noteId}`;
		expect(
			(
				await call("PATCH", viaOther, {
					as: "akademik",
					body: { content: "x" },
				})
			).status,
		).toBe(404);
		expect((await call("DELETE", viaOther, { as: "akademik" })).status).toBe(
			404,
		);

		const own = `${assessment(sid)}/notes/${noteId}`;
		await call("PATCH", own, {
			as: "akademik",
			body: { content: "Sudah latihan, siap" },
		});
		await call("DELETE", own, { as: "akademik" });
		expect(
			await db
				.select()
				.from(departureAssessmentNotes)
				.where(eq(departureAssessmentNotes.id, noteId)),
		).toHaveLength(0);
		const [createdAudit] = await auditsFor(sid, "DEPARTURE_NOTE_CREATED");
		const [updated] = await auditsFor(sid, "DEPARTURE_NOTE_UPDATED");
		const [deleted] = await auditsFor(sid, "DEPARTURE_NOTE_DELETED");
		expect(createdAudit.afterData).toEqual({
			content: "Perlu latihan wawancara",
		});
		expect(updated.beforeData).toEqual({ content: "Perlu latihan wawancara" });
		expect(updated.afterData).toEqual({ content: "Sudah latihan, siap" });
		// Isi catatan yang dihapus tetap ada di audit
		expect(deleted.beforeData).toEqual({ content: "Sudah latihan, siap" });
	});
});

describe("Tahap 3: backup magang.json", () => {
	it("backup per mahasiswa berisi isian, wawancara, asesmen, dan catatannya", async () => {
		await meetPrerequisites(sid);
		await patch(sid, { passportNo: "Z2222222" });
		// Total biaya agensi dicatat Finance di buku pembayaran (PR #4)
		await call("PUT", `/students/${sid}/finance/agency-ledger/total`, {
			as: "finance",
			body: { total: 4_000_000 },
		});
		await call("POST", `/students/${sid}/internship/interviews`, {
			as: "magang",
			body: { result: "lulus", partnerName: "Hotel Arsip" },
		});
		await call("POST", `/students/${sid}/departure-assessment/notes`, {
			as: "akademik",
			body: { content: "Catatan arsip" },
		});
		const jobId = `UJIMG${run}`;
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
			f.path.endsWith("00_Data/magang.json"),
		);
		expect(entry).toBeDefined();
		const snapshot = JSON.parse(
			await readFile(join(job.outputPath!, entry.path), "utf-8"),
		);
		expect(snapshot.data.internshipData.passportNo).toBe("Z2222222");
		expect(snapshot.data.internshipData.agenTotalNominal).toBe(4_000_000);
		expect(
			snapshot.data.interviews.some(
				(i: any) => i.partnerName === "Hotel Arsip",
			),
		).toBe(true);
		expect(snapshot.data.departureAssessment.score).toBe(88);
		expect(
			snapshot.data.assessmentNotes.some(
				(n: any) =>
					n.content === "Catatan arsip" && n.authorName === "MG34 akademik",
			),
		).toBe(true);
		await db.delete(backupJobs).where(eq(backupJobs.id, jobId));
	});
});
