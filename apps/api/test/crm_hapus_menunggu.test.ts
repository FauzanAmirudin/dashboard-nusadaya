/**
 * Mahasiswa menghapus laporan CRM & video pra-magang selama masih menunggu
 * diperiksa (9 Des 2026). Setelah diverifikasi/disetujui, hapus ditolak.
 * Menulis ke DB lokal (mahasiswa 250001), lalu memulihkannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq, inArray, ne } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import { auditLogs, crmData, crmDocuments, students } from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const del = (token: string, path: string) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			method: "DELETE",
			headers: { Authorization: `Bearer ${token}` },
		}),
	);

const student = await db.query.students.findFirst({
	where: eq(students.nim, "250001"),
});
const sid = student?.id ?? 0;
const uid = student?.studentUserId ?? 0;
const other = await db.query.students.findFirst({
	where: ne(students.id, sid),
});
const crmBefore = await db.query.crmData.findFirst({
	where: eq(crmData.studentId, sid),
});
const docIds: number[] = [];

/** Jejak audit penghapusan oleh mahasiswa (aksi + pelaku) */
const auditOf = (action: string, entityId: number) =>
	db.query.auditLogs.findFirst({
		where: and(
			eq(auditLogs.action, action),
			eq(auditLogs.studentId, sid),
			eq(auditLogs.entityId, entityId),
		),
	});

afterAll(async () => {
	if (docIds.length)
		await db.delete(crmDocuments).where(inArray(crmDocuments.id, docIds));
	if (crmBefore) {
		const { id: _id, studentId: _sid, ...rest } = crmBefore;
		await db.update(crmData).set(rest).where(eq(crmData.studentId, sid));
	}
});

const addDoc = async (studentId: number, isVerified: boolean) => {
	const [row] = await db
		.insert(crmDocuments)
		.values({
			studentId,
			documentKey: "ods_5_report",
			fileName: "UJI.pdf",
			fileUrl: "/uji/UJI.pdf",
			isVerified,
		})
		.returning({ id: crmDocuments.id });
	docIds.push(row.id);
	return row.id;
};

describe("Mahasiswa hapus laporan CRM yang menunggu", async () => {
	const token = await tokenFor("mahasiswa", uid);
	await db
		.update(crmData)
		.set({ isAcc: false, isOds5Report: false } as any)
		.where(eq(crmData.studentId, sid));

	it("menunggu diperiksa: berhasil dihapus", async () => {
		const id = await addDoc(sid, false);
		const res = await del(token, `/students/${sid}/crm/documents/${id}`);
		expect(res.status).toBe(200);
		const left = await db.query.crmDocuments.findFirst({
			where: eq(crmDocuments.id, id),
		});
		expect(left).toBeUndefined();
		const audit = await auditOf("DOCUMENT_DELETED", id);
		expect(audit?.userId).toBe(uid);
		expect(audit?.panel).toBe("crm");
	});

	it("sudah diverifikasi: ditolak", async () => {
		const id = await addDoc(sid, true);
		const res = await del(token, `/students/${sid}/crm/documents/${id}`);
		expect(res.status).toBe(403);
	});

	it("berkas mahasiswa lain: ditolak", async () => {
		expect(other).toBeDefined();
		const id = await addDoc(other!.id, false);
		const res = await del(token, `/students/${other!.id}/crm/documents/${id}`);
		expect(res.status).toBe(403);
	});
});

describe("Mahasiswa hapus video pra-magang", async () => {
	const token = await tokenFor("mahasiswa", uid);
	const setVideo = (status: string) =>
		db
			.update(crmData)
			.set({
				isAcc: false,
				pramagangVideoLink: "https://example.com/uji",
				pramagangVideoStatus: status,
			})
			.where(eq(crmData.studentId, sid));

	it("menunggu review: berhasil dihapus", async () => {
		await setVideo("MENUNGGU_REVIEW");
		const res = await del(token, "/mahasiswa/panel/crm/pramagang-video");
		expect(res.status).toBe(200);
		const row = await db.query.crmData.findFirst({
			where: eq(crmData.studentId, sid),
		});
		expect(row?.pramagangVideoLink).toBeNull();
		expect(row?.pramagangVideoStatus).toBe("BELUM_DIUNGGAH");
		const audit = await auditOf("CRM_VIDEO_DELETED", sid);
		expect(audit?.userId).toBe(uid);
	});

	it("sudah disetujui: ditolak", async () => {
		await setVideo("DISETUJUI");
		const res = await del(token, "/mahasiswa/panel/crm/pramagang-video");
		expect(res.status).toBe(403);
	});
});
