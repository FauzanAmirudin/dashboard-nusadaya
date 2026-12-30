import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { jwt } from "@elysiajs/jwt";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	academicData,
	auditLogs,
	crmData,
	files,
	finalDecision,
	financeData,
	internalNotes,
	internshipData,
	overseasProgramChecklists,
	paData,
	pmbData,
	students,
	users,
} from "../src/db/schema";
import { JWT_SECRET } from "../src/middleware/auth";
import { fileService } from "../src/modules/file/service/file.service";

const PANELS = [pmbData, crmData, financeData, academicData, internshipData];

describe("Direksi (evaluator): persetujuan Direktur, SK, dan cek Taiwan", () => {
	const tokens: Record<string, string> = {};
	let sid: number;
	let fileId: string | undefined;

	const call = (role: string, method: string, path: string, body?: unknown) =>
		app.handle(
			new Request(`http://localhost/students/${sid}${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${tokens[role]}`,
					...(body instanceof FormData
						? {}
						: { "Content-Type": "application/json" }),
				},
				body:
					body instanceof FormData ? body : body ? JSON.stringify(body) : null,
			}),
		);
	const approve = (role: string) =>
		call(role, "PATCH", "/final-decision/director-approval", {
			isApproved: true,
		});
	const skForm = () => {
		const f = new FormData();
		f.append(
			"file",
			new File(["%PDF-1.4\n%%EOF"], "sk.pdf", { type: "application/pdf" }),
		);
		return f;
	};
	const row = () =>
		db.query.finalDecision.findFirst({
			where: eq(finalDecision.studentId, sid),
		});

	beforeAll(async () => {
		await Bun.sleep(2000);
		const admin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		for (const role of ["evaluator", "crm", "superadmin"]) {
			// server lain belum tentu punya akun evaluator; id admin cukup untuk FK
			const signer = new Elysia()
				.use(jwt({ name: "jwt", secret: JWT_SECRET }))
				.get("/s", ({ jwt }: any) =>
					jwt.sign({ id: admin?.id, username: role, role, roles: [role] }),
				);
			tokens[role] = await (
				await signer.handle(new Request("http://localhost/s"))
			).text();
		}
		const [s] = await db
			.insert(students)
			.values({
				name: "TEST Direksi SK",
				program: "Hospitality",
				cohort: 16,
				destinationCountry: "Malaysia",
			})
			.returning();
		sid = s!.id;
		await db.insert(finalDecision).values({ studentId: sid });
		for (const t of PANELS)
			await db.insert(t).values({ studentId: sid, isAcc: t !== crmData });
	});

	afterAll(async () => {
		if (fileId) await fileService.deleteFile(fileId).catch(() => {});
		for (const t of PANELS) await db.delete(t).where(eq(t.studentId, sid));
		await db.delete(files).where(eq(files.studentId, sid));
		for (const entity of ["student", "final_decision"])
			await db
				.delete(auditLogs)
				.where(and(eq(auditLogs.entity, entity), eq(auditLogs.entityId, sid)));
		await db
			.delete(overseasProgramChecklists)
			.where(eq(overseasProgramChecklists.studentId, sid));
		await db.delete(finalDecision).where(eq(finalDecision.studentId, sid));
		await db.delete(students).where(eq(students.id, sid));
	});

	it("menolak divisi lain untuk persetujuan, unggah, dan hapus SK", async () => {
		expect((await approve("crm")).status).toBe(403);
		expect(
			(await call("crm", "POST", "/final-decision/sk-upload", skForm())).status,
		).toBe(403);
		expect(
			(await call("crm", "DELETE", "/final-decision/sk-document")).status,
		).toBe(403);
		expect((await row())?.isApprovedByDirector).toBe(false);
	});

	it("menolak persetujuan sebelum keputusan Layak Berangkat", async () => {
		expect((await approve("evaluator")).status).toBe(400);
	});

	it("menolak Layak Berangkat & persetujuan bila satu divisi belum ACC", async () => {
		const layak = () =>
			call("evaluator", "PATCH", "/final-decision", {
				evaluatorDecision: "layak_berangkat",
			});
		const res = await layak();
		expect(res.status).toBe(400);
		expect(((await res.json()) as any).message).toContain("CRM");
		expect((await row())?.evaluatorDecision).toBe("menunggu");

		// Belum Layak tetap boleh, tetapi wajib beralasan
		const remedial = (evaluatorNotes?: string) =>
			call("evaluator", "PATCH", "/final-decision", {
				evaluatorDecision: "remedial",
				evaluatorNotes,
			});
		expect((await remedial("  ")).status).toBe(400);
		expect((await remedial("Bahasa perlu diulang")).status).toBe(200);
		// pilihan lama tidak bisa ditetapkan lagi
		const lama = await call("evaluator", "PATCH", "/final-decision", {
			evaluatorDecision: "ttd_kontrak",
		});
		expect(lama.ok).toBe(false);
		expect((await row())?.evaluatorDecision).toBe("remedial");

		// data lama: sudah layak tetapi ACC CRM dicabut
		await db
			.update(finalDecision)
			.set({ evaluatorDecision: "layak_berangkat" })
			.where(eq(finalDecision.studentId, sid));
		const setuju = await approve("evaluator");
		expect(setuju.status).toBe(400);
		expect(((await setuju.json()) as any).message).toContain("CRM");

		await db
			.update(crmData)
			.set({ isAcc: true })
			.where(eq(crmData.studentId, sid));
		// M3: selama CRM belum ACC, ACC Magang ikut dicabut otomatis; pulihkan
		await db
			.update(internshipData)
			.set({ isAcc: true })
			.where(eq(internshipData.studentId, sid));
	});

	it("Layak Berangkat sekaligus persetujuan Direktur, Belum Layak mencabutnya", async () => {
		const putuskan = (evaluatorDecision: string, evaluatorNotes?: string) =>
			call("evaluator", "PATCH", "/final-decision", {
				evaluatorDecision,
				evaluatorNotes,
			});
		expect((await putuskan("layak_berangkat")).status).toBe(200);
		const pertama = await row();
		expect(pertama?.isApprovedByDirector).toBe(true);

		// mengubah catatan saja tidak menggeser tanggal penetapan di SK
		await putuskan("layak_berangkat", "Catatan baru");
		expect((await row())?.decidedAt).toEqual(pertama!.decidedAt);

		await db
			.update(finalDecision)
			.set({ skDocumentUrl: "/files/sk-lama/download" })
			.where(eq(finalDecision.studentId, sid));
		await putuskan("layak_berangkat", "Catatan lagi");
		expect((await row())?.skDocumentUrl).toBe("/files/sk-lama/download");

		await putuskan("remedial", "Paspor bermasalah");
		expect((await row())?.isApprovedByDirector).toBe(false);
		// M3: mahasiswa uji tidak memenuhi prasyarat Magang, jadi ACC Magang
		// dicabut otomatis setelah setiap perubahan; pulihkan sebelum Layak lagi
		await db
			.update(internshipData)
			.set({ isAcc: true })
			.where(eq(internshipData.studentId, sid));
		await putuskan("layak_berangkat");
		expect((await row())?.skDocumentUrl).toBeNull();
		expect((await approve("evaluator")).status).toBe(200);
	});

	it("direksi bisa mengunggah dan menghapus SK", async () => {
		const res = await call(
			"evaluator",
			"POST",
			"/final-decision/sk-upload",
			skForm(),
		);
		const body: any = await res.json();
		expect(body.success).toBe(true);
		fileId = body.fileUrl.split("/")[2];
		expect((await row())?.skDocumentUrl).toBe(body.fileUrl);
		await call("evaluator", "DELETE", "/final-decision/sk-document");
		expect((await row())?.skDocumentUrl).toBeNull();
	});

	it("Suhan hanya dihitung untuk Taiwan, dan centang Taiwan ikut terkirim", async () => {
		const kurang = async () =>
			(
				(await (await call("evaluator", "GET", "/progress")).json()) as any
			).data.incompleteIndicators.map((i: any) => i.name);
		expect(await kurang()).not.toContain("Suhan (Taiwan)");
		await db
			.update(students)
			.set({ destinationCountry: "Taiwan" })
			.where(eq(students.id, sid));
		expect(await kurang()).toContain("Suhan (Taiwan)");

		await db
			.insert(overseasProgramChecklists)
			.values({ studentId: sid, programType: "taiwan", pasFotoChecked: true });
		const fd: any = await (
			await call("evaluator", "GET", "/final-decision")
		).json();
		expect(fd.data.academicData.taiwanPasFotoChecked).toBe(true);
		expect(fd.data.academicData.taiwanCvChecked).toBe(false);
	});

	it("catatan rahasia hanya terkirim ke superadmin, juga dari cache", async () => {
		const rahasia = "RAHASIA-UJI";
		const simpan = await call(
			"superadmin",
			"PATCH",
			"/final-decision/confidential-notes",
			{ confidentialNotes: rahasia },
		);
		expect(simpan.status).toBe(200);
		await Bun.sleep(200); // cache dibersihkan setelah respons
		const daftar = async (role: string) =>
			(
				await app.handle(
					new Request("http://localhost/students?search=TEST%20Direksi%20SK", {
						headers: { Authorization: `Bearer ${tokens[role]}` },
					}),
				)
			).text();
		// superadmin dulu: respons berikutnya berasal dari cache yang sama
		for (const role of ["superadmin", "evaluator", "crm"]) {
			const boleh = role === "superadmin";
			for (const path of ["", "/final-decision"]) {
				const res = await call(role, "GET", path);
				expect(res.status).toBe(200);
				expect((await res.text()).includes(rahasia)).toBe(boleh);
			}
			const isi = await daftar(role);
			expect(isi).toContain("TEST Direksi SK");
			expect(isi.includes(rahasia)).toBe(boleh);
		}
	});

	it("data akun staf yang terkirim tidak memuat hash kata sandi", async () => {
		const admin = await db.query.users.findFirst({
			where: eq(users.role, "superadmin"),
		});
		await db.insert(paData).values({ studentId: sid, accBy: admin!.id });
		await db
			.insert(internalNotes)
			.values({ studentId: sid, authorId: admin!.id, note: "Uji" });
		try {
			for (const path of ["/final-decision", "/pa", "/internal-notes"]) {
				const isi = await (await call("superadmin", "GET", path)).text();
				expect(isi).toContain(admin!.fullName);
				expect(isi).not.toContain("passwordHash");
			}
		} finally {
			await db.delete(paData).where(eq(paData.studentId, sid));
			await db.delete(internalNotes).where(eq(internalNotes.studentId, sid));
		}
	});
});
