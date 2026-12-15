/**
 * P3 (9 Des 2026): notifikasi di aplikasi.
 * - Keputusan CRM (berkas route > 1000 baris) dikirim lewat pengamat.
 * - Pengumuman Akademik dikirim ke mahasiswa aktif angkatan sasaran.
 * - Mahasiswa melihat & menandai notifikasinya sendiri.
 * Menulis ke DB lokal (mahasiswa1, crm_data, pengumuman), lalu memulihkannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, gt, gte, sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	announcements,
	auditLogs,
	crmData,
	notifications,
	students,
	studentWarnings,
	users,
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
const crmBefore = student
	? await db.query.crmData.findFirst({
			where: eq(crmData.studentId, student.id),
		})
	: undefined;
const staff = async (username: string) =>
	(await db.query.users.findFirst({ where: eq(users.username, username) }))?.id;
let announcementId: number | null = null;
let warningId: number | null = null;
const [{ maxId: auditMaxId }] = await db
	.select({ maxId: sql<number>`coalesce(max(${auditLogs.id}), 0)` })
	.from(auditLogs);

afterAll(async () => {
	if (warningId) {
		await db.delete(studentWarnings).where(eq(studentWarnings.id, warningId));
		await db
			.delete(auditLogs)
			.where(
				and(
					eq(auditLogs.action, "WARNING_LETTER_ISSUED"),
					eq(auditLogs.entityId, student!.id),
					gt(auditLogs.id, auditMaxId),
				),
			);
	}
	await db.delete(notifications).where(gte(notifications.createdAt, startedAt));
	if (announcementId) {
		await db.delete(announcements).where(eq(announcements.id, announcementId));
	}
	if (student && crmBefore) {
		const { id: _id, studentId: _sid, ...rest } = crmBefore;
		await db.update(crmData).set(rest).where(eq(crmData.studentId, student.id));
	}
});

describe.skipIf(!student?.studentUserId || !crmBefore)("Notifikasi P3", () => {
	it("CRM minta revisi → mahasiswa mendapat notifikasi", async () => {
		const crm = await tokenFor("crm", (await staff("crm"))!);
		const res = await call(
			crm,
			"POST",
			`/students/${student!.id}/crm/review-pramagang-video`,
			{ status: "PERLU_REVISI", notes: "UJI tautan tidak bisa dibuka" },
		);
		expect(res.status).toBe(200);

		const rows = await db.query.notifications.findMany({
			where: and(
				eq(notifications.userId, student!.studentUserId!),
				gte(notifications.createdAt, startedAt),
			),
		});
		expect(rows.map((r) => r.title)).toContain("Video pra-magang perlu revisi");
		expect(rows.find((r) => r.title.startsWith("Video"))?.body).toBe(
			"UJI tautan tidak bisa dibuka",
		);
	});

	it("Pengumuman angkatan → dikirim ke mahasiswa aktif angkatan itu saja", async () => {
		const akd = await tokenFor("akademik", (await staff("akademik"))!);
		const res = await call(akd, "POST", "/scheduling/announcements", {
			title: "UJI Pengumuman",
			description: "<p>uji</p>",
			targetCohort: String(student!.cohort),
			publishedAt: new Date().toISOString(),
		});
		expect(res.status).toBe(200);
		announcementId = (await res.json()).data.id;

		const sent = await db.query.notifications.findMany({
			where: and(
				eq(notifications.title, "Pengumuman: UJI Pengumuman"),
				gte(notifications.createdAt, startedAt),
			),
		});
		const audience = await db.query.students.findMany({
			where: and(
				eq(students.cohort, student!.cohort),
				eq(students.studentStatus, "aktif"),
			),
			columns: { studentUserId: true },
		});
		const expected = audience.filter((s) => s.studentUserId).length;
		expect(sent.length).toBe(expected);
		expect(sent.map((n) => n.userId)).toContain(student!.studentUserId!);
	});

	it("Surat peringatan → mahasiswa mendapat notifikasi", async () => {
		const akd = await tokenFor("akademik", (await staff("akademik"))!);
		const res = await call(akd, "POST", "/student-status/warnings", {
			studentId: student!.id,
			letterNumber: "UJI/SP/1",
			level: 1,
			issuedAt: "2026-12-09",
			reason: "UJI alpa 3 kali",
		});
		expect(res.status).toBe(200);
		warningId = (await res.json()).data.id;
		const rows = await db.query.notifications.findMany({
			where: and(
				eq(notifications.userId, student!.studentUserId!),
				gte(notifications.createdAt, startedAt),
			),
		});
		expect(rows.map((r) => r.title)).toContain(
			"Surat peringatan 1 dari Bagian Akademik",
		);
	});

	it("mahasiswa melihat notifikasinya & menandai sudah dibaca", async () => {
		const mhs = await tokenFor("mahasiswa", student!.studentUserId!);
		const list = await (await call(mhs, "GET", "/mahasiswa/notifikasi")).json();
		expect(list.data.unread).toBeGreaterThanOrEqual(2);
		expect(
			list.data.items.every((n: any) => n.userId === student!.studentUserId),
		).toBe(true);

		const one = list.data.items[0].id;
		await call(mhs, "POST", "/mahasiswa/notifikasi/baca", { id: one });
		const after1 = await (
			await call(mhs, "GET", "/mahasiswa/notifikasi")
		).json();
		expect(after1.data.unread).toBe(list.data.unread - 1);

		await call(mhs, "POST", "/mahasiswa/notifikasi/baca", {});
		const after = await (
			await call(mhs, "GET", "/mahasiswa/notifikasi")
		).json();
		expect(after.data.unread).toBe(0);

		// Staf tidak bisa membuka jalur notifikasi mahasiswa
		const akd = await tokenFor("akademik", (await staff("akademik"))!);
		expect((await call(akd, "GET", "/mahasiswa/notifikasi")).status).toBe(403);
	});
});
