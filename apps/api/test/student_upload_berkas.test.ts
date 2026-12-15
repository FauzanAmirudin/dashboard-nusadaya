/**
 * Mahasiswa mengunggah berkas sendiri (PMB/Magang/Akademik), staf menyetujui
 * atau menolak. Hanya PDF/PNG/JPG; ekstensi yang sekadar diganti ditolak.
 * Menulis ke DB lokal (mahasiswa 260001) lalu memulihkannya.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { eq, gte, inArray } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	academicDocuments,
	internshipData,
	internshipDocuments,
	notifications,
	pmbData,
	pmbDocuments,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";

const PNG = Uint8Array.from(
	atob(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	),
	(c) => c.charCodeAt(0),
);
const PDF = () =>
	new File(["%PDF-1.4\n%uji"], "a.pdf", { type: "application/pdf" });

async function tokenFor(role: string, id: number) {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/t", ({ jwt }: any) =>
			jwt.sign({ id, username: `${role}_uji`, role, roles: [role] }),
		);
	return (await signer.handle(new Request("http://localhost/t"))).text();
}

const startedAt = new Date(Date.now() - 1000);
const student = await db.query.students.findFirst({
	where: eq(students.nim, "260001"),
});
const sid = student?.id ?? 0;
const studentUserId = student?.studentUserId ?? 0;
const uid = async (role: string) =>
	(await db.query.users.findFirst({ where: eq(users.role, role as never) }))
		?.id ?? 0;
const pmbBefore = await db.query.pmbData.findFirst({
	where: eq(pmbData.studentId, sid),
});
const internBefore = await db.query.internshipData.findFirst({
	where: eq(internshipData.studentId, sid),
});
const acadBefore = await db.query.academicData.findFirst({
	where: eq(academicData.studentId, sid),
});

const upload = async (
	panel: string,
	key: string,
	file: File,
	token?: string,
) => {
	const f = new FormData();
	f.append("file", file);
	f.append("documentKey", key);
	return app.handle(
		new Request(`http://localhost/students/${sid}/${panel}/documents`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token ?? (await tokenFor("mahasiswa", studentUserId))}`,
			},
			body: f,
		}),
	);
};
const review = async (
	role: string,
	panel: string,
	docId: number,
	action: string,
	body?: unknown,
) =>
	app.handle(
		new Request(
			`http://localhost/students/${sid}/${panel}/documents/${docId}/${action}`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${await tokenFor(role, await uid(role))}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body ?? {}),
			},
		),
	);

afterAll(async () => {
	await db.delete(pmbDocuments).where(eq(pmbDocuments.studentId, sid));
	await db
		.delete(internshipDocuments)
		.where(eq(internshipDocuments.studentId, sid));
	await db
		.delete(academicDocuments)
		.where(eq(academicDocuments.studentId, sid));
	await db.delete(notifications).where(gte(notifications.createdAt, startedAt));
	for (const [tbl, col, before] of [
		[pmbData, pmbData.studentId, pmbBefore],
		[internshipData, internshipData.studentId, internBefore],
		[academicData, academicData.studentId, acadBefore],
	] as const) {
		if (before) {
			const { id: _i, studentId: _s, ...rest } = before as any;
			await db
				.update(tbl as any)
				.set(rest)
				.where(eq(col as any, sid));
		}
	}
});

describe("unggah berkas oleh mahasiswa", () => {
	it("punya akun mahasiswa uji", () => {
		expect(studentUserId).toBeGreaterThan(0);
	});

	it("menolak kunci yang bukan hak mahasiswa", async () => {
		expect((await upload("pmb", "form_received", PDF())).status).toBe(403);
		expect((await upload("akademik", "attitude_indicator", PDF())).status).toBe(
			403,
		);
		expect((await upload("finance", "bukti_dp", PDF())).status).toBe(403);
	});

	it("menolak ekstensi yang sekadar diganti", async () => {
		const fake = new File(["bukan pdf sungguhan"], "ktp.pdf", {
			type: "application/pdf",
		});
		expect((await upload("pmb", "ktp", fake)).status).toBe(400);
		const fakeImg = new File(["%PDF-1.4"], "foto.png", { type: "image/png" });
		expect((await upload("pmb", "pas_foto_merah", fakeImg)).status).toBe(400);
	});

	it("menolak format selain PDF/PNG/JPG", async () => {
		const doc = new File(["x"], "ktp.docx", {
			type: "application/vnd.openxmlformats",
		});
		expect((await upload("pmb", "ktp", doc)).status).toBe(400);
	});

	it("unggah PMB menunggu diperiksa, setuju memasang penanda, tolak membukanya", async () => {
		const r = await upload("pmb", "ktp", PDF());
		expect(r.status).toBe(200);
		const doc = (
			await db
				.select()
				.from(pmbDocuments)
				.where(eq(pmbDocuments.studentId, sid))
		).find((d) => d.documentKey === "ktp");
		expect(doc?.isVerified).toBe(false);
		expect(
			(await db.query.pmbData.findFirst({ where: eq(pmbData.studentId, sid) }))
				?.docKtp,
		).toBeFalsy();

		expect((await review("pmb", "pmb", doc!.id, "approve")).status).toBe(200);
		expect(
			(await db.query.pmbData.findFirst({ where: eq(pmbData.studentId, sid) }))
				?.docKtp,
		).toBe(true);
		// Berkas yang sudah disetujui tidak bisa diganti mahasiswa
		expect((await upload("pmb", "ktp", PDF())).status).toBe(403);

		expect(
			(await review("pmb", "pmb", doc!.id, "reject", { note: "Buram" })).status,
		).toBe(200);
		expect(
			(await db.query.pmbData.findFirst({ where: eq(pmbData.studentId, sid) }))
				?.docKtp,
		).toBe(false);
		// Setelah ditolak, mahasiswa boleh mengunggah ulang
		expect((await upload("pmb", "ktp", PDF())).status).toBe(200);
	});

	it("peran lain tidak boleh memeriksa", async () => {
		const doc = (
			await db
				.select()
				.from(pmbDocuments)
				.where(eq(pmbDocuments.studentId, sid))
		)[0];
		expect((await review("finance", "pmb", doc.id, "approve")).status).toBe(
			403,
		);
	});

	it("pas foto gambar diterima, Akademik & Magang punya jalur sendiri", async () => {
		expect(
			(
				await upload(
					"pmb",
					"pas_foto_merah",
					new File([PNG], "f.png", { type: "image/png" }),
				)
			).status,
		).toBe(200);
		expect((await upload("magang", "ktm", PDF())).status).toBe(200);
		expect((await upload("akademik", "tugas_perbaikan", PDF())).status).toBe(
			200,
		);
		const m = (
			await db
				.select()
				.from(internshipDocuments)
				.where(eq(internshipDocuments.studentId, sid))
		).find((d) => d.documentKey === "ktm");
		expect((await review("magang", "magang", m!.id, "approve")).status).toBe(
			200,
		);
		expect(
			(
				await db.query.internshipData.findFirst({
					where: eq(internshipData.studentId, sid),
				})
			)?.praPasporKtm,
		).toBe(true);
		const a = (
			await db
				.select()
				.from(academicDocuments)
				.where(eq(academicDocuments.studentId, sid))
		)[0];
		expect((await review("akademik", "akademik", a.id, "approve")).status).toBe(
			200,
		);
	});
});
