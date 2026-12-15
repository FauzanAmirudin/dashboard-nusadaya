/**
 * P4 (9 Des 2026): tanggal lahir & nama orang tua yang diubah mahasiswa
 * menunggu ACC Akademik; data lain tetap langsung tersimpan.
 * Menulis ke DB lokal (mahasiswa1), lalu mengembalikan nilai awalnya.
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
	students,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { normalizeValue } from "../src/modules/student-portal/profile-requests.service";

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
const original = student
	? {
			birthDate: student.birthDate,
			parentName: student.parentName,
			birthPlace: student.birthPlace,
			updatedAt: student.updatedAt,
		}
	: null;

afterAll(async () => {
	if (!student || !original) return;
	await db.update(students).set(original).where(eq(students.id, student.id));
	await db
		.delete(profileChangeRequests)
		.where(eq(profileChangeRequests.studentId, student.id));
	if (student.studentUserId) {
		await db
			.delete(notifications)
			.where(
				and(
					eq(notifications.userId, student.studentUserId),
					gte(notifications.createdAt, startedAt),
				),
			);
	}
});

describe("Normalisasi nilai pembanding", () => {
	it("tanggal → YYYY-MM-DD, teks dipangkas, kosong → null", () => {
		expect(normalizeValue("birthDate", "2001-02-03")).toBe("2001-02-03");
		expect(normalizeValue("parentName", "  Budi ")).toBe("Budi");
		expect(normalizeValue("parentName", "")).toBeNull();
		expect(normalizeValue("birthDate", "bukan tanggal")).toBeNull();
	});
});

describe.skipIf(!student?.studentUserId)("Alur pengajuan profil", () => {
	it("simpan profil → tgl lahir & ortu jadi pengajuan, data lain langsung", async () => {
		const mhs = await tokenFor("mahasiswa", student!.studentUserId!);
		const akd = await tokenFor("akademik", 36);

		const res = await call(mhs, "PATCH", "/mahasiswa/profil", {
			birthDate: "2001-02-03",
			parentName: "UJI Orang Tua",
			birthPlace: "UJI Kota",
		});
		expect(res.status).toBe(200);

		const after = await db.query.students.findFirst({
			where: eq(students.id, student!.id),
		});
		expect(after?.birthPlace).toBe("UJI Kota");
		expect(normalizeValue("birthDate", after?.birthDate)).toBe(
			normalizeValue("birthDate", original!.birthDate),
		);
		expect(after?.parentName).toBe(original!.parentName);

		const own = await (
			await call(mhs, "GET", "/mahasiswa/profil/pengajuan")
		).json();
		const pending = own.data.filter((r: any) => r.status === "menunggu");
		expect(pending.map((r: any) => r.field).sort()).toEqual([
			"birthDate",
			"parentName",
		]);

		// Mahasiswa tidak boleh memutuskan sendiri
		const byId = (f: string) => pending.find((r: any) => r.field === f).id;
		expect(
			(
				await call(
					mhs,
					"POST",
					`/profile-change-requests/${byId("birthDate")}/review`,
					{ approve: true },
				)
			).status,
		).toBe(403);

		// Tolak wajib beralasan; ditolak → data tetap
		expect(
			(
				await call(
					akd,
					"POST",
					`/profile-change-requests/${byId("parentName")}/review`,
					{ approve: false },
				)
			).status,
		).toBe(400);
		expect(
			(
				await call(
					akd,
					"POST",
					`/profile-change-requests/${byId("parentName")}/review`,
					{ approve: false, note: "Tidak sesuai KK" },
				)
			).status,
		).toBe(200);

		// Setujui → data mahasiswa berubah; keputusan kedua ditolak
		const approve = () =>
			call(
				akd,
				"POST",
				`/profile-change-requests/${byId("birthDate")}/review`,
				{
					approve: true,
				},
			);
		expect((await approve()).status).toBe(200);
		expect((await approve()).status).toBe(409);

		const final = await db.query.students.findFirst({
			where: eq(students.id, student!.id),
		});
		expect(normalizeValue("birthDate", final?.birthDate)).toBe("2001-02-03");
		expect(final?.parentName).toBe(original!.parentName);
	});
});
