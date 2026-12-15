import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { profileChangeRequests, students } from "../../db/schema";
import { cacheDel, cacheInvalidatePattern } from "../../lib/cache";
import { notifyStudent } from "../notifications/notify.service";
import { applyApprovedParentName } from "./parent-sync";

/**
 * Data profil yang perubahannya butuh ACC Akademik (keputusan P4):
 * tanggal lahir dipakai sebagai sandi awal & dikirim ke PDDIKTI.
 */
export const APPROVAL_FIELDS = ["birthDate", "parentName"] as const;
export type ApprovalField = (typeof APPROVAL_FIELDS)[number];

export const FIELD_LABEL: Record<ApprovalField, string> = {
	birthDate: "Tanggal lahir",
	parentName: "Nama orang tua / wali",
};

/** Nilai pembanding: tanggal → "YYYY-MM-DD", teks → dipangkas. Kosong → null. */
export function normalizeValue(
	field: ApprovalField,
	value: unknown,
): string | null {
	if (value == null || value === "") return null;
	if (field === "birthDate") {
		const d = value instanceof Date ? value : new Date(String(value));
		return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
	}
	const text = String(value).trim();
	return text || null;
}

/**
 * Pisahkan perubahan yang butuh ACC dari isian profil: nilai baru dicatat
 * sebagai pengajuan "menunggu" dan dihapus dari `body`, sehingga handler
 * simpan profil hanya menyimpan data lain. Mengembalikan field yang diajukan.
 */
export async function captureProfileChanges(
	student: { id: number; birthDate: Date | null; parentName: string | null },
	body: Record<string, unknown>,
): Promise<ApprovalField[]> {
	const submitted: ApprovalField[] = [];
	for (const field of APPROVAL_FIELDS) {
		if (!(field in body)) continue;
		const next = normalizeValue(field, body[field]);
		const prev = normalizeValue(field, student[field]);
		delete body[field];
		if (!next || next === prev) continue;
		await db.transaction(async (tx) => {
			// Satu pengajuan aktif per field: yang lama diganti yang terbaru.
			await tx
				.delete(profileChangeRequests)
				.where(
					and(
						eq(profileChangeRequests.studentId, student.id),
						eq(profileChangeRequests.field, field),
						eq(profileChangeRequests.status, "menunggu"),
					),
				);
			await tx.insert(profileChangeRequests).values({
				studentId: student.id,
				field,
				oldValue: prev,
				newValue: next,
				createdAt: new Date(), // jangan now() Postgres (WIB dibaca sebagai UTC)
			});
		});
		submitted.push(field);
	}
	return submitted;
}

/** Pengajuan milik mahasiswa: yang masih menunggu + 5 keputusan terakhir. */
export async function listOwnRequests(studentId: number) {
	const rows = await db.query.profileChangeRequests.findMany({
		where: eq(profileChangeRequests.studentId, studentId),
		orderBy: [desc(profileChangeRequests.createdAt)],
		limit: 20,
	});
	const pending = rows.filter((r) => r.status === "menunggu");
	const decided = rows.filter((r) => r.status !== "menunggu").slice(0, 5);
	return [...pending, ...decided].map((r) => ({
		id: r.id,
		field: r.field,
		label: FIELD_LABEL[r.field as ApprovalField] ?? r.field,
		oldValue: r.oldValue,
		newValue: r.newValue,
		status: r.status,
		note: r.note,
		createdAt: r.createdAt,
		reviewedAt: r.reviewedAt,
	}));
}

/** Daftar untuk Bagian Akademik, beserta nama & NIM mahasiswa. */
export async function listRequests(status: string) {
	const rows = await db.query.profileChangeRequests.findMany({
		where: eq(profileChangeRequests.status, status),
		orderBy: [desc(profileChangeRequests.createdAt)],
		limit: 200,
	});
	const ids = [...new Set(rows.map((r) => r.studentId))];
	const people = ids.length
		? await db.query.students.findMany({
				where: inArray(students.id, ids),
				columns: { id: true, name: true, nim: true, cohort: true },
			})
		: [];
	const byId = new Map(people.map((p) => [p.id, p]));
	return rows.map((r) => ({
		...r,
		label: FIELD_LABEL[r.field as ApprovalField] ?? r.field,
		student: byId.get(r.studentId) ?? null,
	}));
}

export class ReviewError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
	}
}

/** Setujui (terapkan ke data mahasiswa) atau tolak satu pengajuan. */
export async function reviewRequest(
	id: number,
	approve: boolean,
	reviewerId: number | null,
	note?: string,
) {
	const req = await db.query.profileChangeRequests.findFirst({
		where: eq(profileChangeRequests.id, id),
	});
	if (!req) throw new ReviewError(404, "Pengajuan tidak ditemukan");
	if (req.status !== "menunggu") {
		throw new ReviewError(409, "Pengajuan ini sudah diputuskan");
	}
	if (!approve && !note?.trim()) {
		throw new ReviewError(400, "Alasan penolakan wajib diisi");
	}
	const field = req.field as ApprovalField;
	if (!APPROVAL_FIELDS.includes(field)) {
		throw new ReviewError(400, "Jenis data tidak dikenal");
	}

	const student = await db.transaction(async (tx) => {
		// Nama orang tua disimpan di data orang tua PMB (bukan kolom students).
		if (approve && field === "birthDate") {
			await tx
				.update(students)
				.set({ birthDate: new Date(req.newValue), updatedAt: new Date() })
				.where(eq(students.id, req.studentId));
		}
		await tx
			.update(profileChangeRequests)
			.set({
				status: approve ? "disetujui" : "ditolak",
				note: note?.trim() || null,
				reviewedBy: reviewerId,
				reviewedAt: new Date(),
			})
			.where(eq(profileChangeRequests.id, id));
		return tx.query.students.findFirst({
			where: eq(students.id, req.studentId),
			columns: { id: true, studentUserId: true },
		});
	});

	if (approve && field === "parentName") {
		await applyApprovedParentName(req.studentId, req.newValue);
	}
	if (approve && student) {
		await Promise.all([
			student.studentUserId
				? cacheInvalidatePattern(`cache:mahasiswa:${student.studentUserId}:*`)
				: Promise.resolve(),
			cacheDel(`cache:student:${student.id}`),
			cacheInvalidatePattern("cache:students:list:*"),
		]);
	}
	await notifyStudent(req.studentId, {
		title: `${FIELD_LABEL[field]} ${approve ? "diperbarui" : "tidak disetujui"}`,
		body: approve ? undefined : note?.trim(),
		link: "/mahasiswa/profil",
	});
	return { status: approve ? "disetujui" : "ditolak" };
}
