import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db, ensureDatabaseSchema } from "../src/db";
import {
	auditLogs,
	feeShareRecipients,
	pmbData,
	pmbFormResponses,
	pmbFormTokens,
	users,
} from "../src/db/schema";
import { cacheGet, cacheSet } from "../src/lib/cache";
import { PMB_REQUIRED_DOC_FIELDS } from "../src/lib/pmb-acc-requirements";
import { computePmbStatus } from "../src/lib/pmb-checklist";
import {
	type Change,
	changeBus,
	ensureRealtimeSubscriber,
	notifyAfterMutation,
} from "../src/lib/realtime";
import { redis } from "../src/lib/redis";
import { createSession } from "../src/lib/session";
import { JWT_SECRET } from "../src/middleware/auth";

const run = Date.now();
const tokens: Record<string, string> = {};
const accounts: Record<string, number> = {};
const created: number[] = [];

const sign = async (payload: Record<string, unknown>) => {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s", ({ jwt }: any) => jwt.sign(payload));
	return (await signer.handle(new Request("http://localhost/s"))).text();
};

const call = async (
	method: string,
	path: string,
	options: {
		as?: string;
		body?: unknown;
		headers?: Record<string, string>;
	} = {},
) => {
	const headers: Record<string, string> = { ...options.headers };
	if (options.as) headers.Authorization = `Bearer ${tokens[options.as]}`;
	if (options.body !== undefined) headers["Content-Type"] = "application/json";
	const res = await app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers,
			body:
				options.body !== undefined ? JSON.stringify(options.body) : undefined,
		}),
	);
	const text = await res.text();
	let json: any = null;
	try {
		json = JSON.parse(text);
	} catch {}
	return { status: res.status, json };
};

/** Tangkap pemberitahuan real-time selama `action` berjalan */
const captureChanges = async (action: () => Promise<unknown>) => {
	ensureRealtimeSubscriber();
	await Bun.sleep(150);
	const seen: Change[] = [];
	const listener = (change: Change) => seen.push(change);
	changeBus.on("change", listener);
	try {
		await action();
		await Bun.sleep(300);
	} finally {
		changeBus.off("change", listener);
	}
	return seen;
};

const makeStudent = async (suffix: string) => {
	const res = await call("POST", "/pmb/form-tokens", { as: "pmb" });
	const token = res.json.data.token as string;
	const submit = await call("POST", `/form/${token}/submit`, {
		body: {
			name: `UJI Lanjutan ${suffix} ${run}`,
			email: `lanjutan-${suffix}-${run}@contoh.test`,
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
	expect(submit.status).toBe(200);
	const tokenRow = await db.query.pmbFormTokens.findFirst({
		where: eq(pmbFormTokens.token, token),
	});
	const response = await db.query.pmbFormResponses.findFirst({
		where: eq(pmbFormResponses.tokenId, tokenRow!.id),
	});
	return response!.id;
};

const approve = async (responseId: number) => {
	const res = await call("PATCH", `/pmb/form-responses/${responseId}/approve`, {
		as: "pmb",
		body: { totalBiaya: 20_000_000, pendaftaranDp: 5_000_000 },
	});
	expect(res.status).toBe(200);
	created.push(res.json.data.id);
	return res.json.data.id as number;
};

const auditOf = (studentId: number, action: string) =>
	db.query.auditLogs.findMany({
		where: and(
			eq(auditLogs.studentId, studentId),
			eq(auditLogs.action, action),
		),
	});

let studentId: number;

beforeAll(async () => {
	for (const role of ["superadmin", "pmb", "finance"]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `lanjutan_${role}_${run}`,
				passwordHash: "x",
				fullName: `Lanjutan ${role}`,
				role: role as any,
			})
			.returning();
		accounts[role] = user.id;
		tokens[role] = await sign({
			id: user.id,
			username: user.username,
			role,
			roles: [role],
		});
	}
	studentId = await approve(await makeStudent("utama"));
});

afterAll(async () => {
	for (const id of created) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

describe("N5: ACC formulir memperbarui dashboard", () => {
	it("cache dashboard & portal dibersihkan dan layar lain diberi tahu", async () => {
		const responseId = await makeStudent("n5");
		await cacheSet("cache:dashboard:uji-n5", { lama: true }, 300);
		await cacheSet("cache:mahasiswa:uji-n5", { lama: true }, 300);
		let newId = 0;
		const seen = await captureChanges(async () => {
			newId = await approve(responseId);
		});
		expect(await cacheGet("cache:dashboard:uji-n5")).toBeNull();
		expect(await cacheGet("cache:mahasiswa:uji-n5")).toBeNull();
		expect(
			seen.some((c) => c.topic === "student" && c.studentId === newId),
		).toBe(true);
	});
});

describe("Audit: perubahan fee dari panel Finance", () => {
	it("tercatat dengan panel finance", async () => {
		const [recipient] = await db
			.insert(feeShareRecipients)
			.values({
				studentId,
				namaReferral: "Mitra Finance",
				kategori: "Mitra",
				nominalFee: 50_000,
			})
			.returning();
		const res = await call(
			"PATCH",
			`/finance/fee-sharing/recipients/${recipient.id}`,
			{
				as: "finance",
				body: { nominalFee: 70_000 },
			},
		);
		expect(res.status).toBe(200);
		const [log] = (await auditOf(studentId, "FEE_RECIPIENT_UPDATED")).filter(
			(l) => l.entityId === recipient.id,
		);
		expect([log.panel, log.beforeData, log.afterData]).toEqual([
			"finance",
			{ nominalFee: 50_000 },
			{ nominalFee: 70_000 },
		]);
	});
});

describe("N7: request latar belakang tidak memperpanjang sesi", () => {
	it("X-Background tidak menggeser aktivitas, request biasa menggeser", async () => {
		const sessionId = await createSession({
			id: accounts.pmb,
			username: `lanjutan_pmb_${run}`,
			role: "pmb",
			roles: ["pmb"],
		});
		tokens.sesi = await sign({
			id: accounts.pmb,
			username: `lanjutan_pmb_${run}`,
			role: "pmb",
			roles: ["pmb"],
			sessionId,
		});
		const key = `session:${sessionId}`;
		const setIdle = async (ms: number) => {
			const session = JSON.parse((await redis.get(key))!);
			session.lastActivity = Date.now() - ms;
			await redis.set(key, JSON.stringify(session), "EX", 3600);
			return session.lastActivity as number;
		};
		const lastActivity = async () =>
			JSON.parse((await redis.get(key))!).lastActivity as number;

		const before = await setIdle(60_000);
		const bg = await call("GET", `/students/${studentId}/pmb`, {
			as: "sesi",
			headers: { "X-Background": "1" },
		});
		expect(bg.status).toBe(200);
		expect(await lastActivity()).toBe(before);

		const active = await call("GET", `/students/${studentId}/pmb`, {
			as: "sesi",
		});
		expect(active.status).toBe(200);
		expect(await lastActivity()).toBeGreaterThan(before);
	});
});

describe("N9: perubahan fee dari Finance membersihkan cache", () => {
	it("ubah penerima dan total promosi: cache bersih dan layar diberi tahu", async () => {
		const [recipient] = await db
			.insert(feeShareRecipients)
			.values({
				studentId,
				namaReferral: "Mitra N9",
				kategori: "Mitra",
				nominalFee: 100_000,
			})
			.returning();
		for (const [path, body] of [
			[
				`/finance/fee-sharing/recipients/${recipient.id}`,
				{ nominalFee: 150_000 },
			],
			[
				`/finance/fee-sharing/${studentId}/total-promosi`,
				{ totalBiayaPromosi: 2_000_000 },
			],
		] as const) {
			await cacheSet("cache:dashboard:uji-n9", { lama: true }, 300);
			await cacheSet(`cache:student:${studentId}`, { lama: true }, 300);
			const seen = await captureChanges(async () => {
				const res = await call("PATCH", path, { as: "finance", body });
				expect([path, res.status]).toEqual([path, 200]);
			});
			expect([path, await cacheGet("cache:dashboard:uji-n9")]).toEqual([
				path,
				null,
			]);
			expect([path, await cacheGet(`cache:student:${studentId}`)]).toEqual([
				path,
				null,
			]);
			expect([
				path,
				seen.some((c) => c.topic === "finance" && c.studentId === studentId),
			]).toEqual([path, true]);
		}
	});
});

describe("N10: status ACC tidak turun ke AMAN", () => {
	const complete = Object.fromEntries(
		PMB_REQUIRED_DOC_FIELDS.map((k) => [k, true]),
	);

	it("berkas opsional dicentang setelah ACC: tetap ACC", () => {
		expect(computePmbStatus({ ...complete, isAcc: true, docMcu: true })).toBe(
			"ACC",
		);
		expect(computePmbStatus({ ...complete, isAcc: false })).toBe("AMAN");
		expect(computePmbStatus({ ...complete, docSla: false, isAcc: true })).toBe(
			"PROSES",
		);
	});

	it("data lama dibetulkan sekali saat start, is_acc tidak disentuh", async () => {
		const lengkap = await approve(await makeStudent("n10a"));
		const belum = await approve(await makeStudent("n10b"));
		await db
			.update(pmbData)
			.set({ ...complete, isAcc: true, status: "AMAN" })
			.where(eq(pmbData.studentId, lengkap));
		await db
			.update(pmbData)
			.set({ isAcc: true, status: "AMAN" })
			.where(eq(pmbData.studentId, belum));
		await db.execute(
			sql`DELETE FROM app_migrations WHERE name = 'pmb_status_acc_v1'`,
		);

		await ensureDatabaseSchema();

		const rowOf = (id: number) =>
			db.query.pmbData.findFirst({ where: eq(pmbData.studentId, id) });
		expect([
			(await rowOf(lengkap))?.status,
			(await rowOf(lengkap))?.isAcc,
		]).toEqual(["ACC", true]);
		// Berkas belum lengkap: tidak diubah, diputuskan manusia
		expect([(await rowOf(belum))?.status, (await rowOf(belum))?.isAcc]).toEqual(
			["AMAN", true],
		);
	});
});

describe("Audit trail perubahan PMB", () => {
	it("isian teks PMB tercatat dengan nilai sebelum dan sesudah", async () => {
		const base = {
			formReceived: false,
			documentsComplete: false,
			dataInputted: false,
			initialFollowUp: false,
		};
		await call("PUT", `/students/${studentId}/pmb`, {
			as: "pmb",
			body: { ...base, notes: "Catatan awal", koordinator: "Bu Sari" },
		});
		await call("PUT", `/students/${studentId}/pmb`, {
			as: "pmb",
			body: { ...base, notes: "Catatan baru" },
		});
		const logs = await auditOf(studentId, "PMB_DATA_UPDATED");
		expect(logs.length).toBe(2);
		const last = logs.sort((a, b) => a.id - b.id)[1];
		expect(last.beforeData).toEqual({ notes: "Catatan awal" });
		expect(last.afterData).toEqual({ notes: "Catatan baru" });
		expect(last.userId).toBe(accounts.pmb);

		// Tanpa perubahan: tidak ada catatan baru
		await call("PUT", `/students/${studentId}/pmb`, {
			as: "pmb",
			body: { ...base, notes: "Catatan baru" },
		});
		expect((await auditOf(studentId, "PMB_DATA_UPDATED")).length).toBe(2);
	});

	it("skema biaya tercatat", async () => {
		const res = await call("PUT", `/students/${studentId}/pmb/payment-plan`, {
			as: "pmb",
			body: { totalBiaya: 21_000_000 },
		});
		expect(res.status).toBe(200);
		const [log] = await auditOf(studentId, "PMB_PAYMENT_PLAN_UPDATED");
		expect(log.beforeData).toEqual({ totalBiaya: 20_000_000 });
		expect(log.afterData).toEqual({ totalBiaya: 21_000_000 });
	});

	it("penerima fee: tambah, ubah, hapus tercatat", async () => {
		const add = await call(
			"POST",
			`/students/${studentId}/pmb/fee-share-recipients`,
			{
				as: "pmb",
				body: {
					kategori: "Mitra",
					namaReferral: "Mitra Audit",
					noHp: "0812",
					nominalFee: 300_000,
				},
			},
		);
		expect(add.status).toBe(200);
		const id = add.json.data.id;
		const path = `/students/${studentId}/pmb/fee-share-recipients/${id}`;
		expect(
			(await call("PATCH", path, { as: "pmb", body: { nominalFee: 350_000 } }))
				.status,
		).toBe(200);
		expect((await call("DELETE", path, { as: "pmb" })).status).toBe(200);

		const ofRecipient = async (action: string) =>
			(await auditOf(studentId, action)).filter((log) => log.entityId === id);
		expect((await ofRecipient("FEE_RECIPIENT_CREATED")).length).toBe(1);
		const [updated] = await ofRecipient("FEE_RECIPIENT_UPDATED");
		expect(updated.beforeData).toEqual({ nominalFee: 300_000 });
		expect(updated.afterData).toEqual({ nominalFee: 350_000 });
		const [removed] = await ofRecipient("FEE_RECIPIENT_DELETED");
		expect((removed.beforeData as any).namaReferral).toBe("Mitra Audit");
	});
});

describe("Pemberitahuan dari router di luar /students", () => {
	const mini = new Elysia()
		.onAfterResponse(notifyAfterMutation("courses"))
		.post("/courses/:id/mahasiswa/:sid/nilai", () => ({ success: true }))
		.post("/courses/:id/gagal", ({ set }) => {
			set.status = 400;
			return { success: false };
		})
		.get("/courses/:id", () => ({ success: true }));

	it("mutasi berhasil memberi tahu, baca dan mutasi gagal tidak", async () => {
		const seen = await captureChanges(async () => {
			await mini.handle(
				new Request("http://localhost/courses/3/mahasiswa/77/nilai", {
					method: "POST",
				}),
			);
			await mini.handle(
				new Request("http://localhost/courses/3/gagal", { method: "POST" }),
			);
			await mini.handle(new Request("http://localhost/courses/3"));
		});
		const courses = seen.filter((c) => c.topic === "courses");
		expect(courses).toEqual([{ topic: "courses", studentId: 77 }]);
	});
});
