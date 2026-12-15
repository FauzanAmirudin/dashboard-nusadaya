/**
 * Penolakan berkas unggahan mahasiswa (9 Des 2026): CRM menolak laporan ODS,
 * Magang menolak berkas kepulangan. Penanda selesai dibuka & mahasiswa
 * mendapat notifikasi. Menulis ke DB lokal (mahasiswa1), lalu memulihkannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, gte, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	crmData,
	crmDocuments,
	internshipData,
	notifications,
	postInternshipDocs,
	students,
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

const call = (token: string, path: string, body: unknown) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		}),
	);

const startedAt = new Date(Date.now() - 1000);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "250001"),
});
const sid = student?.id ?? 0;
const crmBefore = await db.query.crmData.findFirst({
	where: eq(crmData.studentId, sid),
});
const internBefore = await db.query.internshipData.findFirst({
	where: eq(internshipData.studentId, sid),
});
const staff = async (username: string) =>
	(await db.query.users.findFirst({ where: eq(users.username, username) }))?.id;
const crmDocIds: number[] = [];
const postDocIds: number[] = [];

afterAll(async () => {
	if (crmDocIds.length)
		await db.delete(crmDocuments).where(inArray(crmDocuments.id, crmDocIds));
	if (postDocIds.length)
		await db
			.delete(postInternshipDocs)
			.where(inArray(postInternshipDocs.id, postDocIds));
	await db.delete(notifications).where(gte(notifications.createdAt, startedAt));
	if (crmBefore) {
		const { id: _id, studentId: _sid, ...rest } = crmBefore;
		await db.update(crmData).set(rest).where(eq(crmData.studentId, sid));
	}
	if (internBefore) {
		const { id: _id, studentId: _sid, ...rest } = internBefore;
		await db
			.update(internshipData)
			.set(rest)
			.where(eq(internshipData.studentId, sid));
	} else {
		await db.delete(internshipData).where(eq(internshipData.studentId, sid));
	}
});

const addDoc = async (table: "crm" | "post", documentKey: string) => {
	const values = {
		studentId: sid,
		documentKey,
		fileName: "UJI.pdf",
		fileUrl: "/files/uji/download",
		uploadedBy: student!.studentUserId,
	};
	if (table === "crm") {
		const [d] = await db.insert(crmDocuments).values(values).returning();
		crmDocIds.push(d.id);
		return d.id;
	}
	const [d] = await db.insert(postInternshipDocs).values(values).returning();
	postDocIds.push(d.id);
	return d.id;
};

describe.skipIf(!student?.studentUserId || !crmBefore || crmBefore.isAcc)(
	"Berkas unggahan mahasiswa ditolak",
	() => {
		it("CRM menolak laporan ODS → penanda dibuka & notifikasi terkirim", async () => {
			await db
				.update(crmData)
				.set({ isOds2Report: true })
				.where(eq(crmData.studentId, sid));
			const docId = await addDoc("crm", "ods_2_report");
			const crm = await tokenFor("crm", (await staff("crm"))!);
			const path = `/students/${sid}/crm/documents/${docId}/reject`;

			const res = await call(crm, path, { note: "UJI tanda tangan kurang" });
			expect(res.status).toBe(200);
			const doc = await db.query.crmDocuments.findFirst({
				where: eq(crmDocuments.id, docId),
			});
			expect(doc?.rejectNote).toBe("UJI tanda tangan kurang");
			const after = await db.query.crmData.findFirst({
				where: eq(crmData.studentId, sid),
			});
			expect(after?.isOds2Report).toBe(false);
			const notif = await db.query.notifications.findMany({
				where: and(
					eq(notifications.userId, student!.studentUserId!),
					gte(notifications.createdAt, startedAt),
				),
			});
			expect(notif.map((n) => n.title)).toContain("Laporan ODS 2 ditolak");

			expect((await call(crm, path, { note: "lagi" })).status).toBe(409);
		});

		it("Peran salah, catatan kosong, atau berkas staf → ditolak", async () => {
			const docId = await addDoc("crm", "ods_3_report");
			const staffDoc = await addDoc("crm", "registrasi");
			const magang = await tokenFor("magang", (await staff("magang"))!);
			const crm = await tokenFor("crm", (await staff("crm"))!);
			const base = `/students/${sid}/crm/documents`;
			expect(
				(await call(magang, `${base}/${docId}/reject`, { note: "x" })).status,
			).toBe(403);
			expect(
				(await call(crm, `${base}/${docId}/reject`, { note: "" })).status,
			).toBe(400);
			expect(
				(await call(crm, `${base}/${staffDoc}/reject`, { note: "x" })).status,
			).toBe(400);
		});

		it("Magang menolak logbook → penanda kepulangan dibuka", async () => {
			const docId = await addDoc("post", "logbook");
			const magang = await tokenFor("magang", (await staff("magang"))!);
			const res = await call(
				magang,
				`/students/${sid}/post-internship/documents/${docId}/reject`,
				{ note: "UJI logbook belum ditandatangani" },
			);
			expect(res.status).toBe(200);
			const intern = await db.query.internshipData.findFirst({
				where: eq(internshipData.studentId, sid),
			});
			expect(intern?.logbookReady).toBe(false);
		});
	},
);
