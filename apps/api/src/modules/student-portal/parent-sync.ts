import { eq } from "drizzle-orm";
import { db } from "../../db";
import { studentParents } from "../../db/schema";
import { cacheDel } from "../../lib/cache";
import { captureProfileChanges } from "./profile-requests.service";

/**
 * Satu sumber data orang tua: `student_parents` (ayah/ibu/wali dari formulir
 * PMB). Profil mahasiswa membaca & menyimpan "orang tua utama" di sini;
 * kolom lama students.parent_* tidak dipakai lagi.
 * Orang tua utama: wali → ayah → ibu (yang bernama didahulukan).
 */
export const PARENT_RELATIONS = ["ayah", "ibu", "wali"] as const;
export type ParentRelation = (typeof PARENT_RELATIONS)[number];

export const INCOME_PMB_TO_PROFIL: Record<string, string> = {
	"< 1 juta": "< Rp 1.000.000",
	"1 - 3 juta": "Rp 1.000.000 - Rp 3.000.000",
	"3 - 5 juta": "Rp 3.000.000 - Rp 5.000.000",
	"5 - 10 juta": "Rp 5.000.000 - Rp 10.000.000",
	"> 10 juta": "> Rp 10.000.000",
};
export const INCOME_PROFIL_TO_PMB = Object.fromEntries(
	Object.entries(INCOME_PMB_TO_PROFIL).map(([pmb, profil]) => [profil, pmb]),
);

const ORDER = ["wali", "ayah", "ibu"];

export async function primaryParent(studentId: number) {
	const rows = await db.query.studentParents.findMany({
		where: eq(studentParents.studentId, studentId),
	});
	const sorted = rows
		.filter((r) => ORDER.includes(r.type))
		.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
	return sorted.find((r) => r.name?.trim()) ?? sorted[0] ?? null;
}

/** Orang tua utama dalam bentuk isian Profil. */
export async function getProfileParent(studentId: number) {
	const p = await primaryParent(studentId);
	const income = p?.income?.trim() || null;
	return {
		relation: (p?.type as ParentRelation | undefined) ?? null,
		parentName: p?.name ?? null,
		parentJob: p?.job ?? null,
		parentIncome: income ? (INCOME_PMB_TO_PROFIL[income] ?? income) : null,
		parentPhone: p?.phone ?? null,
	};
}

export class ParentInputError extends Error {}

const clean = (v?: string) => (v?.trim() ? v.trim() : null);

/**
 * Simpan isian orang tua dari Profil. Nama yang berubah menunggu ACC Akademik
 * (P4); data lain langsung tersimpan. Bila belum ada data orang tua sama
 * sekali, `relation` wajib diisi untuk membuat barisnya.
 */
export async function saveProfileParent(
	studentId: number,
	input: {
		relation?: ParentRelation;
		parentName?: string;
		parentJob?: string;
		parentIncome?: string;
		parentPhone?: string;
	},
) {
	let row = await primaryParent(studentId);
	const hasData = [
		input.parentName,
		input.parentJob,
		input.parentIncome,
		input.parentPhone,
	].some((v) => v?.trim());
	if (!row && !hasData) return { needsApproval: false };
	if (!row) {
		if (!input.relation) {
			throw new ParentInputError("Pilih hubungan: ayah, ibu, atau wali.");
		}
		[row] = await db
			.insert(studentParents)
			.values({ studentId, type: input.relation })
			.returning();
	}

	const income = clean(input.parentIncome);
	await db
		.update(studentParents)
		.set({
			job: clean(input.parentJob),
			phone: clean(input.parentPhone),
			income: income ? (INCOME_PROFIL_TO_PMB[income] ?? income) : null,
			updatedAt: new Date(),
		})
		.where(eq(studentParents.id, row.id));

	const submitted =
		input.parentName === undefined
			? []
			: await captureProfileChanges(
					{ id: studentId, birthDate: null, parentName: row.name },
					{ parentName: input.parentName },
				);
	await cacheDel(`cache:student:${studentId}`);
	return { needsApproval: submitted.length > 0 };
}

/** Nama orang tua yang disetujui Akademik disimpan ke orang tua utama. */
export async function applyApprovedParentName(studentId: number, name: string) {
	const row = await primaryParent(studentId);
	if (row) {
		await db
			.update(studentParents)
			.set({ name, updatedAt: new Date() })
			.where(eq(studentParents.id, row.id));
	} else {
		await db.insert(studentParents).values({ studentId, type: "wali", name });
	}
	await cacheDel(`cache:student:${studentId}`);
}
