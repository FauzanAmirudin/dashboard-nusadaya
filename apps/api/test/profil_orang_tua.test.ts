/**
 * Orang tua di Profil mahasiswa tersambung ke data orang tua formulir PMB
 * (9 Des 2026). Menulis ke DB lokal (mahasiswa1), lalu mengembalikannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, gte } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	notifications,
	profileChangeRequests,
	studentParents,
	students,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const call = (token: string, method: string, path: string, body?: unknown) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
	);

const startedAt = new Date(Date.now() - 1000);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "250001"),
});
const sid = student?.id ?? 0;
const original = student
	? {
			parentName: student.parentName,
			parentJob: student.parentJob,
			parentIncome: student.parentIncome,
			parentPhone: student.parentPhone,
			updatedAt: student.updatedAt,
		}
	: null;
// Data orang tua asli disisihkan selama uji, lalu dikembalikan (id sama).
const stash = await db.query.studentParents.findMany({
	where: eq(studentParents.studentId, sid),
});
if (stash.length) {
	await db.delete(studentParents).where(eq(studentParents.studentId, sid));
}

afterAll(async () => {
	await db.delete(studentParents).where(eq(studentParents.studentId, sid));
	if (stash.length) await db.insert(studentParents).values(stash);
	if (original) {
		await db.update(students).set(original).where(eq(students.id, sid));
	}
	await db
		.delete(profileChangeRequests)
		.where(eq(profileChangeRequests.studentId, sid));
	await db.delete(notifications).where(gte(notifications.createdAt, startedAt));
});

const parentRows = () =>
	db.query.studentParents.findMany({
		where: eq(studentParents.studentId, sid),
	});

describe.skipIf(!student?.studentUserId)("Orang tua Profil = data PMB", () => {
	it("belum ada data: wajib pilih hubungan, nama menunggu ACC", async () => {
		const mhs = await tokenFor("mahasiswa", student!.studentUserId!);
		const shown = await (
			await call(mhs, "GET", "/mahasiswa/profil/orang-tua")
		).json();
		expect(shown.data.relation).toBeNull();

		const tanpa = await call(mhs, "POST", "/mahasiswa/profil/orang-tua", {
			parentJob: "Petani",
		});
		expect(tanpa.status).toBe(400);

		const res = await call(mhs, "POST", "/mahasiswa/profil/orang-tua", {
			relation: "ibu",
			parentName: "UJI Ibu",
			parentJob: "Petani",
			parentIncome: "Rp 1.000.000 - Rp 3.000.000",
		});
		expect((await res.json()).data.needsApproval).toBe(true);
		let rows = await parentRows();
		expect(rows.map((r) => [r.type, r.name, r.job, r.income])).toEqual([
			["ibu", null, "Petani", "1 - 3 juta"],
		]);

		const req = await db.query.profileChangeRequests.findFirst({
			where: and(
				eq(profileChangeRequests.studentId, sid),
				eq(profileChangeRequests.status, "menunggu"),
			),
		});
		const akd = await tokenFor("akademik", 36);
		const review = await call(
			akd,
			"POST",
			`/profile-change-requests/${req!.id}/review`,
			{ approve: true },
		);
		expect(review.status).toBe(200);
		rows = await parentRows();
		expect(rows[0].name).toBe("UJI Ibu");
		const after = await db.query.students.findFirst({
			where: eq(students.id, sid),
		});
		expect(after?.parentName).toBeNull();
	});

	it("data PMB ada: tampil di Profil, simpan langsung ke data PMB", async () => {
		await db.delete(studentParents).where(eq(studentParents.studentId, sid));
		await db.insert(studentParents).values([
			{ studentId: sid, type: "ibu", name: "UJI Ibu PMB" },
			{
				studentId: sid,
				type: "ayah",
				name: "UJI Ayah PMB",
				job: "Petani",
				income: "3 - 5 juta",
				phone: "081100000001",
			},
		]);
		const mhs = await tokenFor("mahasiswa", student!.studentUserId!);
		const shown = await (
			await call(mhs, "GET", "/mahasiswa/profil/orang-tua")
		).json();
		expect(shown.data).toEqual({
			relation: "ayah",
			parentName: "UJI Ayah PMB",
			parentJob: "Petani",
			parentIncome: "Rp 3.000.000 - Rp 5.000.000",
			parentPhone: "081100000001",
		});

		const res = await call(mhs, "POST", "/mahasiswa/profil/orang-tua", {
			parentName: "UJI Ayah PMB",
			parentJob: "Pedagang",
			parentIncome: "Rp 5.000.000 - Rp 10.000.000",
			parentPhone: "081100000001",
		});
		expect((await res.json()).data.needsApproval).toBe(false);
		const ayah = (await parentRows()).find((r) => r.type === "ayah");
		expect([ayah?.job, ayah?.income]).toEqual(["Pedagang", "5 - 10 juta"]);

		// Jalur lama tidak lagi menulis kolom orang tua di data mahasiswa
		await call(mhs, "PATCH", "/mahasiswa/profil", { parentJob: "UJI lama" });
		const after = await db.query.students.findFirst({
			where: eq(students.id, sid),
		});
		expect(after?.parentJob).toBeNull();
	});
});
