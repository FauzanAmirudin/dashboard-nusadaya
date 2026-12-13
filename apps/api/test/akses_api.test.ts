import { beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	pmbFormResponses,
	pmbFormTokens,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const run = Date.now();
const tokens: Record<string, string> = {};
let own: number;
let other: number;

const sign = async (payload: Record<string, unknown>) => {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s", ({ jwt }: any) => jwt.sign(payload));
	return (await signer.handle(new Request("http://localhost/s"))).text();
};

const call = async (
	method: string,
	path: string,
	options: { as?: string; body?: unknown } = {},
) => {
	const headers: Record<string, string> = {};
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

const account = async (role: string) => {
	const [user] = await db
		.insert(users)
		.values({
			username: `akses_${role}_${run}`,
			passwordHash: "x",
			fullName: `Akses ${role}`,
			role: role as any,
		})
		.returning();
	tokens[role] = await sign({
		id: user.id,
		username: user.username,
		role,
		roles: [role],
	});
	return user.id;
};

const makeStudent = async (suffix: string) => {
	const created = await call("POST", "/pmb/form-tokens", { as: "pmb" });
	const token = created.json.data.token as string;
	const submit = await call("POST", `/form/${token}/submit`, {
		body: {
			name: `UJI Akses ${suffix} ${run}`,
			email: `akses-${suffix}-${run}@contoh.test`,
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
	const approved = await call(
		"PATCH",
		`/pmb/form-responses/${response!.id}/approve`,
		{
			as: "pmb",
			body: { totalBiaya: 20_000_000, pendaftaranDp: 5_000_000 },
		},
	);
	expect(approved.status).toBe(200);
	return approved.json.data.id as number;
};

beforeAll(async () => {
	for (const role of [
		"superadmin",
		"pmb",
		"finance",
		"magang",
		"akademik",
		"pa",
	]) {
		await account(role);
	}
	own = await makeStudent("sendiri");
	other = await makeStudent("lain");
	const studentUser = await account("mahasiswa");
	await db
		.update(students)
		.set({ studentUserId: studentUser })
		.where(eq(students.id, own));
});

describe("Akses API: tanpa login", () => {
	it("data mahasiswa dan rekap staf tidak bisa dibaca", async () => {
		const paths = [
			`/students/${own}/finance`,
			`/students/${own}/finance/documents`,
			`/students/${own}/crm`,
			`/students/${own}/academic`,
			`/students/${own}/academic/khs`,
			`/students/${own}/internship`,
			`/students/${own}/pa`,
			`/students/${own}/progress`,
			`/students/${own}/final-decision`,
			`/students/${own}/files`,
			`/attendance/mahasiswa/${own}/piket`,
			`/krs/student/${own}`,
			"/students/cohorts",
			"/dashboard/summary",
			"/pa/dashboard",
			"/courses/1/grades",
			"/attendance/piket/daily-board",
			"/attendance/sessions",
			"/scheduling/class-schedules",
			"/settings/program-fee-defaults",
			"/academic/published-documents",
		];
		for (const path of paths) {
			expect([path, (await call("GET", path)).status]).toEqual([path, 401]);
		}
	});

	it("data tidak bisa diubah atau dihapus", async () => {
		for (const path of [
			"/scheduling/announcements/999999",
			"/scheduling/class-schedules/999999",
			"/academic-calendars/999999",
			"/attendance/sessions/999999",
			"/attendance/baris-pagi/sessions/999999",
		]) {
			expect([path, (await call("DELETE", path)).status]).toEqual([path, 401]);
		}
	});

	it("halaman publik tetap terbuka", async () => {
		expect((await call("GET", "/health")).status).not.toBe(401);
		expect((await call("GET", "/form/token-tidak-ada")).status).not.toBe(401);
		expect((await call("GET", "/files/tidak-ada/download")).status).toBe(404);
	});
});

describe("Akses API: akun mahasiswa", () => {
	it("hanya data miliknya sendiri", async () => {
		expect(
			(await call("GET", `/students/${own}/finance`, { as: "mahasiswa" }))
				.status,
		).toBe(200);
		expect(
			(await call("GET", `/students/${other}/finance`, { as: "mahasiswa" }))
				.status,
		).toBe(403);
		expect(
			(await call("GET", `/students/${other}/crm`, { as: "mahasiswa" })).status,
		).toBe(403);
		expect(
			(
				await call("GET", `/attendance/mahasiswa/${other}/piket`, {
					as: "mahasiswa",
				})
			).status,
		).toBe(403);
	});

	it("tidak membaca rekap staf", async () => {
		for (const path of [
			"/students",
			"/dashboard/summary",
			"/courses/1/grades",
			"/attendance/piket/daily-board",
			"/finance/waiting-list",
		]) {
			expect([
				path,
				(await call("GET", path, { as: "mahasiswa" })).status,
			]).toEqual([path, 403]);
		}
	});

	it("endpoint portal tetap bisa dipakai", async () => {
		for (const path of [
			"/mahasiswa/me",
			"/attendance/baris-pagi/today",
			"/attendance/baris-pagi/my-records",
			"/scheduling/class-schedules",
		]) {
			const res = await call("GET", path, { as: "mahasiswa" });
			expect([path, [401, 403].includes(res.status)]).toEqual([path, false]);
		}
		// Dokumen sendiri lolos penjaga (route dokumen yang memeriksa isinya)
		const doc = await call("DELETE", `/students/${own}/crm/documents/999999`, {
			as: "mahasiswa",
		});
		expect(doc.json?.message).not.toBe(
			"Akun mahasiswa tidak dapat mengubah data ini.",
		);
	});

	it("tidak bisa mengubah data staf", async () => {
		for (const path of [
			"/scheduling/announcements/999999",
			"/academic-calendars/999999",
			"/attendance/sessions/999999",
			`/students/${own}/pmb/fee-share-recipients/999999`,
		]) {
			expect([
				path,
				(await call("DELETE", path, { as: "mahasiswa" })).status,
			]).toEqual([path, 403]);
		}
	});
});

describe("Akses API: peran staf", () => {
	it("staf tetap bisa membaca data mahasiswa", async () => {
		for (const role of ["pmb", "finance", "akademik", "magang"]) {
			expect([
				role,
				(await call("GET", `/students/${other}/finance`, { as: role })).status,
			]).toEqual([role, 200]);
		}
	});

	it("requireRole benar-benar membatasi router", async () => {
		// Router PA memakai requireRole(["pa", "superadmin"])
		expect((await call("GET", "/pa/dashboard", { as: "pmb" })).status).toBe(
			403,
		);
		expect((await call("GET", "/pa/dashboard", { as: "pa" })).status).toBe(200);
		expect(
			(await call("GET", "/pa/dashboard", { as: "superadmin" })).status,
		).toBe(200);
		expect(
			(await call("GET", "/academic/published-documents", { as: "finance" }))
				.status,
		).toBe(403);
		expect(
			(await call("GET", "/academic/published-documents", { as: "akademik" }))
				.status,
		).toBe(200);
	});
});
