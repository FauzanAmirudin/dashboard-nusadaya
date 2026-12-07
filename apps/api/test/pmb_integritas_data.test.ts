import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { jwt } from "@elysiajs/jwt";
import { eq, sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { app } from "../src";
import { db } from "../src/db";
import {
	backupJobs,
	feeDisbursementLogs,
	feeShareRecipients,
	financeData,
	pmbChecklistHistory,
	pmbData,
	pmbFormResponseRevisions,
	pmbFormResponses,
	pmbFormTokens,
	pmbPaymentPlan,
	studentHealth,
	studentParents,
	students,
	users,
} from "../src/db/schema";
import { applyRevisionLock } from "../src/lib/form-revision";
import { JWT_SECRET } from "../src/middleware/auth";
import { backupService } from "../src/modules/backup/service/backup.service";

const run = Date.now();
const tokens: Record<string, string> = {};
const accounts: Record<string, number> = {};
const createdStudents: number[] = [];

const sign = async (payload: Record<string, unknown>) => {
	const signer = new Elysia()
		.use(jwt({ name: "jwt", secret: JWT_SECRET }))
		.get("/s", ({ jwt }: any) => jwt.sign(payload));
	return (await signer.handle(new Request("http://localhost/s"))).text();
};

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
	return { status: res.status, json, text };
};

const formPayload = (suffix: string) => ({
	name: `UJI Integritas ${suffix} ${run}`,
	email: `uji-${suffix}-${run}@contoh.test`,
	phone: "081234567890",
	program: "Reguler",
	subProgram: "Indonesia-Reguler",
	birthDate: "2006-05-04",
	ayahName: "Ayah Uji",
	ayahBirthDate: "",
	colorBlindTest: "Tidak buta warna",
	hasTattoo: true,
	mcuConsentAgreed: true,
	extraData: {
		ayahIncome: "3 - 5 juta",
		hasBoneFracture: false,
		hasSurgery: false,
	},
	emergencyContacts: [
		{ name: "Kakak", phone: "081200000001", relation: "Kakak" },
	],
	friendContacts: [1, 2, 3].map((n) => ({
		name: `Teman ${n}`,
		phone: `08120000001${n}`,
		schoolOrRelation: "SMA",
	})),
	recommendedBy: "Media Sosial / Website / Brosur (Mandiri)",
});

const newToken = async () => {
	const res = await call("POST", "/pmb/form-tokens", { as: "pmb" });
	const token = res.json.data.token as string;
	const row = await db.query.pmbFormTokens.findFirst({
		where: eq(pmbFormTokens.token, token),
	});
	return { token, id: row!.id };
};

const responseOf = (tokenId: number) =>
	db.query.pmbFormResponses.findFirst({
		where: eq(pmbFormResponses.tokenId, tokenId),
	});

const approve = (responseId: number) =>
	call("PATCH", `/pmb/form-responses/${responseId}/approve`, {
		as: "pmb",
		body: { totalBiaya: 20_000_000, pendaftaranDp: 5_000_000 },
	});

const makeStudent = async (suffix: string) => {
	const { token, id } = await newToken();
	const submit = await call("POST", `/form/${token}/submit`, {
		body: formPayload(suffix),
	});
	expect(submit.status).toBe(200);
	const response = await responseOf(id);
	const res = await approve(response!.id);
	expect(res.status).toBe(200);
	createdStudents.push(res.json.data.id);
	return res.json.data.id as number;
};

const upload = (studentId: number, documentKey: string, as = "pmb") => {
	const form = new FormData();
	form.append(
		"file",
		new File(
			[
				new Uint8Array([
					0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
				]),
			],
			"foto.png",
			{ type: "image/png" },
		),
	);
	form.append("documentKey", documentKey);
	form.append("label", documentKey);
	return call("POST", `/students/${studentId}/pmb/documents`, { as, form });
};

beforeAll(async () => {
	for (const role of ["superadmin", "pmb", "finance"]) {
		const [user] = await db
			.insert(users)
			.values({
				username: `uji_${role}_${run}`,
				passwordHash: "x",
				fullName: `Uji ${role}`,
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
});

afterAll(async () => {
	// Hapus lewat route agar sekaligus menguji penghapusan permanen
	for (const id of createdStudents) {
		await call("DELETE", `/students/${id}`, { as: "superadmin" });
	}
});

describe("PMB: kunci revisi Pra-MCU", () => {
	const editable = new Set(["name"]);

	it("jawaban Pra-MCU bisa diisi bila respons lama belum pernah ditanya", () => {
		const result = applyRevisionLock(
			{ colorBlindTest: "Tidak Buta Warna", hasTattoo: true },
			{ colorBlindTest: null, hasTattoo: false },
			editable,
		);
		expect(result.hasTattoo).toBe(true);
		expect(result.colorBlindTest).toBe("Tidak Buta Warna");
	});

	it("jawaban Pra-MCU yang sudah pernah diisi tetap terkunci", () => {
		const result = applyRevisionLock(
			{ colorBlindTest: "Buta Warna Total", hasTattoo: true },
			{ colorBlindTest: "Tidak Buta Warna", hasTattoo: false },
			editable,
		);
		expect(result).toEqual({});
	});
});

describe("PMB: formulir online", () => {
	it("menolak kiriman tanpa data wajib", async () => {
		const { token } = await newToken();
		const res = await call("POST", `/form/${token}/submit`, {
			body: {
				...formPayload("wajib"),
				friendContacts: [],
				emergencyContacts: [],
			},
		});
		expect(res.status).toBe(400);
		expect(res.json.message).toContain("Kontak darurat");
	});

	it("revisi hanya mengubah kolom bertanda merah dan menyimpan riwayat", async () => {
		const { token, id } = await newToken();
		const original = formPayload("revisi");
		await call("POST", `/form/${token}/submit`, { body: original });
		const first = (await responseOf(id))!;
		await db
			.update(pmbFormResponses)
			.set({ profilePhotoUrl: "/files/FOTOLAMA/download" })
			.where(eq(pmbFormResponses.id, first.id));

		const reject = await call(
			"PATCH",
			`/pmb/form-responses/${first.id}/reject`,
			{
				as: "pmb",
				body: {
					rejectionNotes: "Perbaiki nomor HP",
					rejectedTabs: [0],
					rejectedFields: [
						{ fieldKey: "phone", fieldLabel: "HP", tabIndex: 0 },
					],
				},
			},
		);
		expect(reject.status).toBe(200);

		const view = await call("GET", `/form/${token}`);
		expect(view.json.editableKeys).toEqual(["phone"]);

		const again = await call("POST", `/form/${token}/submit`, {
			body: {
				...original,
				name: "Nama Diganti Diam-diam",
				phone: "089999999999",
				profilePhotoUrl: "",
			},
		});
		expect(again.status).toBe(200);
		const after = (await responseOf(id))!;
		expect(after.phone).toBe("089999999999");
		expect(after.name).toBe(original.name);
		expect(after.profilePhotoUrl).toBe("/files/FOTOLAMA/download");
		expect(after.status).toBe("PENDING");

		const history = await db.query.pmbFormResponseRevisions.findMany({
			where: eq(pmbFormResponseRevisions.responseId, first.id),
		});
		expect(history.length).toBe(1);
		expect((history[0].snapshot as any).phone).toBe(original.phone);
	});

	it("menghapus link yang sudah diisi hanya mencabut link, data tetap ada", async () => {
		const { token, id } = await newToken();
		await call("POST", `/form/${token}/submit`, { body: formPayload("cabut") });
		const del = await call("DELETE", `/pmb/form-tokens/${id}`, { as: "pmb" });
		expect(del.status).toBe(200);
		expect((await responseOf(id))?.status).toBe("REJECTED");
		expect((await call("GET", `/form/${token}`)).status).toBe(404);
		const submit = await call("POST", `/form/${token}/submit`, {
			body: formPayload("cabut"),
		});
		expect(submit.status).toBe(400);
	});

	it("ACC ganda hanya membuat satu mahasiswa dan Pra-MCU ikut tersimpan", async () => {
		const { token, id } = await newToken();
		const payload = formPayload("ganda");
		await call("POST", `/form/${token}/submit`, { body: payload });
		const response = (await responseOf(id))!;
		const results = await Promise.all([
			approve(response.id),
			approve(response.id),
		]);
		expect(results.filter((r) => r.status === 200).length).toBe(1);

		const created = await db.query.students.findMany({
			where: eq(students.email, payload.email),
		});
		expect(created.length).toBe(1);
		createdStudents.push(created[0].id);
		const health = await db.query.studentHealth.findFirst({
			where: eq(studentHealth.studentId, created[0].id),
		});
		expect(health?.colorBlindTest).toBe("Tidak buta warna");
		expect(health?.hasTattoo).toBe(true);
		expect(health?.mcuConsentAgreed).toBe(true);
	});

	it("ACC yang gagal di tengah tidak meninggalkan akun dan respons tetap PENDING", async () => {
		const { token, id } = await newToken();
		const payload = formPayload("gagal");
		await call("POST", `/form/${token}/submit`, { body: payload });
		const response = (await responseOf(id))!;
		// Paksa gagal sesudah akun, mahasiswa, kesehatan, dan orang tua tersimpan
		await db.execute(sql`
			CREATE OR REPLACE FUNCTION uji_gagal() RETURNS trigger LANGUAGE plpgsql
			AS 'BEGIN IF NEW.rekomendasi = ''UJI-GAGAL'' THEN RAISE EXCEPTION ''uji gagal''; END IF; RETURN NEW; END'`);
		await db.execute(
			sql`CREATE OR REPLACE TRIGGER uji_gagal BEFORE INSERT ON pmb_data FOR EACH ROW EXECUTE FUNCTION uji_gagal()`,
		);
		await db
			.update(pmbFormResponses)
			.set({ rekomendasi: "UJI-GAGAL" })
			.where(eq(pmbFormResponses.id, response.id));
		const res = await approve(response.id);
		await db.execute(sql`DROP TRIGGER uji_gagal ON pmb_data`);
		await db.execute(sql`DROP FUNCTION uji_gagal()`);
		expect(res.status).toBe(500);
		expect(
			await db.query.students.findFirst({
				where: eq(students.email, payload.email),
			}),
		).toBeUndefined();
		expect((await responseOf(id))?.status).toBe("PENDING");
		const leftovers = await db.query.users.findMany({
			where: eq(users.email, payload.email),
		});
		expect(leftovers.length).toBe(0);
	});
});

describe("PMB: data mahasiswa", () => {
	let studentId: number;
	beforeAll(async () => {
		studentId = await makeStudent("edit");
	});

	const load = async () => ({
		student: (await db.query.students.findFirst({
			where: eq(students.id, studentId),
		}))!,
		parents: await db.query.studentParents.findMany({
			where: eq(studentParents.studentId, studentId),
		}),
		health: (await db.query.studentHealth.findFirst({
			where: eq(studentHealth.studentId, studentId),
		}))!,
	});
	const put = (extra: Record<string, unknown>) =>
		load().then(({ student }) =>
			call("PUT", `/students/${studentId}`, {
				as: "pmb",
				body: {
					name: student.name,
					program: student.program,
					cohort: student.cohort,
					...extra,
				},
			}),
		);

	it("simpan sebagian tidak menghapus isian lain", async () => {
		await db
			.update(students)
			.set({ nim: `UJI${run}`, nickname: "Panggilan" })
			.where(eq(students.id, studentId));
		await db
			.update(studentHealth)
			.set({ hasBoneFracture: true, boneFractureLocation: "Tangan" })
			.where(eq(studentHealth.studentId, studentId));

		const res = await put({
			parents: [{ type: "ayah", name: "Ayah Baru" }],
		});
		expect(res.status).toBe(200);
		const { student, parents, health } = await load();
		expect(student.nim).toBe(`UJI${run}`);
		expect(student.birthDate).not.toBeNull();
		expect(student.nickname).toBe("Panggilan");
		expect(health.hasBoneFracture).toBe(true);
		expect(health.boneFractureLocation).toBe("Tangan");
		expect(parents[0].name).toBe("Ayah Baru");
		// Pendapatan tidak dikirim halaman Profil: harus bertahan
		expect(parents[0].income).toBe("3 - 5 juta");
	});

	it("null mengosongkan isian", async () => {
		const res = await put({ nickname: null, paId: null, parents: [] });
		expect(res.status).toBe(200);
		const { student, parents } = await load();
		expect(student.nickname).toBeNull();
		expect(parents.length).toBe(0);
	});

	it("akun login mengikuti perubahan nama dan email", async () => {
		const before = (await load()).student;
		const email = `ganti-${run}@contoh.test`;
		const res = await put({ name: `UJI Ganti ${run}`, email });
		expect(res.status).toBe(200);
		const account = await db.query.users.findFirst({
			where: eq(users.id, before.studentUserId!),
		});
		expect(account?.fullName).toBe(`UJI Ganti ${run}`);
		expect(account?.email).toBe(email);
		expect(account?.username).toBe(email);
	});

	it("data PMB tidak bisa dibaca tanpa login atau oleh mahasiswa lain", async () => {
		for (const path of [
			`/students/${studentId}`,
			`/students/${studentId}/health`,
			`/students/${studentId}/parents`,
			`/students/${studentId}/friend-contacts`,
			`/students/${studentId}/pmb`,
			`/students/${studentId}/pmb/documents`,
			`/students/${studentId}/pmb/payment-plan`,
			"/students",
		]) {
			expect([path, (await call("GET", path)).status]).toEqual([path, 401]);
		}
		tokens.lain = await sign({
			id: 987654,
			username: "mhs-lain",
			role: "mahasiswa",
			roles: ["mahasiswa"],
		});
		expect(
			(await call("GET", `/students/${studentId}`, { as: "lain" })).status,
		).toBe(403);
		expect(
			(await call("GET", `/students/${studentId}`, { as: "pmb" })).status,
		).toBe(200);
	});
});

describe("PMB: checklist, dokumen, biaya, fee", () => {
	let studentId: number;
	beforeAll(async () => {
		studentId = await makeStudent("biaya");
	});

	const checklist = async () =>
		(await db.query.pmbData.findFirst({
			where: eq(pmbData.studentId, studentId),
		}))!;

	it("setiap perubahan checklist tercatat dan tidak menimpa kolom lain", async () => {
		await call("PATCH", `/students/${studentId}/pmb/checklist`, {
			as: "pmb",
			body: { changes: { docCv: true } },
		});
		await call("PATCH", `/students/${studentId}/pmb/checklist`, {
			as: "pmb",
			body: { changes: { docSla: true }, isGapYear: true },
		});
		const row = await checklist();
		expect([row.docCv, row.docSla, row.isGapYear]).toEqual([true, true, true]);
		const history = await db.query.pmbChecklistHistory.findMany({
			where: eq(pmbChecklistHistory.studentId, studentId),
		});
		expect(history.map((h) => h.field).sort()).toEqual([
			"docCv",
			"docSla",
			"isGapYear",
		]);
		expect(
			history.find((h) => h.field === "isGapYear")?.changedBy,
		).toBeTruthy();
	});

	it("gap year tercatat di riwayat tanpa mengubah status atau ACC", async () => {
		await db
			.update(pmbData)
			.set({ isAcc: true, status: "ACC" })
			.where(eq(pmbData.studentId, studentId));
		const res = await call("PATCH", `/students/${studentId}/pmb/checklist`, {
			as: "pmb",
			body: { isGapYear: false },
		});
		expect(res.status).toBe(200);
		const row = await checklist();
		expect([row.isGapYear, row.isAcc, row.status]).toEqual([
			false,
			true,
			"ACC",
		]);
		const history = await db.query.pmbChecklistHistory.findMany({
			where: eq(pmbChecklistHistory.studentId, studentId),
		});
		expect(
			history
				.filter((h) => h.field === "isGapYear")
				.map((h) => h.value)
				.sort(),
		).toEqual([false, true]);
		await db
			.update(pmbData)
			.set({ isAcc: false, status: "BUTUH_PERHATIAN" })
			.where(eq(pmbData.studentId, studentId));
	});

	it("pas foto boleh gambar, centang otomatis, dan terbuka lagi saat dihapus", async () => {
		const res = await upload(studentId, "pas_foto");
		expect(res.status).toBe(200);
		expect((await checklist()).pasFoto).toBe(true);
		const docs = await call("GET", `/students/${studentId}/pmb/documents`, {
			as: "pmb",
		});
		const doc = docs.json.data.pas_foto[0];
		const del = await call(
			"DELETE",
			`/students/${studentId}/pmb/documents/${doc.id}`,
			{ as: "pmb" },
		);
		expect(del.status).toBe(200);
		expect((await checklist()).pasFoto).toBe(false);
	});

	it("gambar tetap ditolak untuk dokumen lain, dan staf non-PMB tidak boleh unggah", async () => {
		expect((await upload(studentId, "cv")).status).toBe(400);
		expect((await upload(studentId, "pas_foto", "finance")).status).toBe(403);
	});

	const plan = (body: Record<string, unknown>, as = "pmb") =>
		call("PUT", `/students/${studentId}/pmb/payment-plan`, { as, body });

	it("form basi ditolak, DP lunas terkunci, total tidak boleh merusak termin", async () => {
		const stale = await plan({
			totalBiaya: 21_000_000,
			expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
		});
		expect([stale.status, stale.json.code]).toEqual([409, "STALE_DATA"]);

		await db
			.update(financeData)
			.set({ mandiriSemesterNominal: 12_000_000 })
			.where(eq(financeData.studentId, studentId));
		expect((await plan({ totalBiaya: 10_000_000 })).status).toBe(400);

		await db
			.update(pmbPaymentPlan)
			.set({ statusDp: true })
			.where(eq(pmbPaymentPlan.studentId, studentId));
		const locked = await plan({ totalDp: 1_000_000, pendaftaranDp: 1_000_000 });
		expect([locked.status, locked.json.code]).toEqual([409, "DP_LOCKED"]);
		expect((await plan({ totalBiaya: 22_000_000 })).status).toBe(200);
		const fin = await db.query.financeData.findFirst({
			where: eq(financeData.studentId, studentId),
		});
		expect(fin?.totalBiayaPendidikan).toBe(22_000_000);
	});

	it("fee: status hanya Finance, nominal tidak di bawah cair, riwayat tidak hilang", async () => {
		const [recipient] = await db
			.insert(feeShareRecipients)
			.values({
				studentId,
				namaReferral: "Sekolah Uji",
				kategori: "Sekolah",
				nominalFee: 1_000_000,
			})
			.returning();
		const patch = (body: Record<string, unknown>, as = "pmb") =>
			call(
				"PATCH",
				`/students/${studentId}/pmb/fee-share-recipients/${recipient.id}`,
				{ as, body },
			);

		expect((await patch({ statusPencairan: "sudah_dibayarkan" })).status).toBe(
			403,
		);
		await db.insert(feeDisbursementLogs).values({
			recipientId: recipient.id,
			studentId,
			terminNumber: 1,
			amount: 600_000,
		});
		expect((await patch({ nominalFee: 500_000 })).status).toBe(400);
		expect((await patch({ nominalFee: 600_000 })).status).toBe(200);
		const updated = await db.query.feeShareRecipients.findFirst({
			where: eq(feeShareRecipients.id, recipient.id),
		});
		expect(updated?.statusPencairan).toBe("sudah_dibayarkan");
		const del = await call(
			"DELETE",
			`/students/${studentId}/pmb/fee-share-recipients/${recipient.id}`,
			{ as: "pmb" },
		);
		expect(del.status).toBe(400);
	});

	it("fee yang ditandai dibayar tanpa termin: nominal terkunci sampai dibatalkan", async () => {
		const [recipient] = await db
			.insert(feeShareRecipients)
			.values({
				studentId,
				namaReferral: "Mitra Uji",
				kategori: "Mitra",
				nominalFee: 750_000,
				statusPencairan: "sudah_dibayarkan",
			})
			.returning();
		const path = `/students/${studentId}/pmb/fee-share-recipients/${recipient.id}`;
		const patch = (body: Record<string, unknown>, as: string) =>
			call("PATCH", path, { as, body });

		expect((await patch({ nominalFee: 900_000 }, "pmb")).status).toBe(400);
		expect((await patch({ nominalFee: 900_000 }, "finance")).status).toBe(400);
		// Data lain tetap bisa dilengkapi selama nominal tidak berubah
		expect(
			(await patch({ nominalFee: 750_000, namaBank: "BCA" }, "pmb")).status,
		).toBe(200);
		expect(
			(await patch({ statusPencairan: "belum_dibayarkan" }, "finance")).status,
		).toBe(200);
		expect((await patch({ nominalFee: 900_000 }, "pmb")).status).toBe(200);
	});

	it("backup menyertakan data isian PMB tanpa password", async () => {
		const jobId = `UJIPMB${run}`;
		await db.insert(backupJobs).values({
			id: jobId,
			type: "student",
			status: "queued",
			filters: { studentId },
			createdBy: accounts.superadmin,
		});
		await backupService.executeBackup(jobId, "student", { studentId });
		const job = (await db.query.backupJobs.findFirst({
			where: eq(backupJobs.id, jobId),
		}))!;
		expect(job.status).toBe("completed");
		const manifest = JSON.parse(
			await readFile(join(job.outputPath!, "manifest.json"), "utf-8"),
		);
		expect(manifest.total_files).toBe(manifest.files.length);
		const entry = manifest.data_files[0];
		const text = await readFile(join(job.outputPath!, entry.path), "utf-8");
		const snapshot = JSON.parse(text);
		expect(snapshot.data.student.id).toBe(studentId);
		expect(snapshot.data.health.colorBlindTest).toBe("Tidak buta warna");
		expect(snapshot.data.friendContacts.length).toBe(3);
		expect(snapshot.data.checklistHistory.length).toBeGreaterThan(0);
		expect(snapshot.data.feeDisbursementLogs.length).toBe(1);
		expect(snapshot.data.formResponses.length).toBe(1);
		expect(text).not.toContain("passwordHash");
		await db.delete(backupJobs).where(eq(backupJobs.id, jobId));
	});

	it("hapus permanen berhasil walau ada kawan, berkas, formulir, dan fee", async () => {
		await upload(studentId, "pas_foto");
		const res = await call("DELETE", `/students/${studentId}`, {
			as: "superadmin",
		});
		expect(res.status).toBe(200);
		createdStudents.splice(createdStudents.indexOf(studentId), 1);
	});
});

describe("PMB: pemberitahuan perubahan", () => {
	// app.handle memberi potongan string; lewat HTTP asli berupa byte
	const read = async (reader: ReadableStreamDefaultReader<any>) => {
		const { value } = await reader.read();
		return typeof value === "string" ? value : new TextDecoder().decode(value);
	};

	it("butuh login", async () => {
		expect((await call("GET", "/realtime/events")).status).toBe(401);
	});

	it("mengalirkan perubahan ke staf", async () => {
		const abort = new AbortController();
		const res = await app.handle(
			new Request("http://localhost/realtime/events", {
				headers: { Authorization: `Bearer ${tokens.pmb}` },
				signal: abort.signal,
			}),
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("text/event-stream");
		const reader = res.body!.getReader();
		expect(await read(reader)).toContain("ready");
		const next = read(reader);
		const { notifyChange } = await import("../src/lib/realtime");
		await Bun.sleep(200);
		notifyChange("pmb", 4242);
		// Pemberitahuan dari test sebelumnya bisa tiba lebih dulu
		let received = await next;
		for (let i = 0; i < 10 && !received.includes("4242"); i++) {
			received += await read(reader);
		}
		expect(received).toContain("4242");
		abort.abort();
		await reader.cancel().catch(() => {});
	});
});
