import { eq } from "drizzle-orm";
import { client, db } from "../src/db";
import {
	crmData,
	financeData,
	pmbData,
	students,
	users,
} from "../src/db/schema";
import { todayIso } from "../src/modules/academic/krs.service";

/** Angkatan khusus uji, tidak dipakai mahasiswa asli. */
export const ANGKATAN_UJI = 99;

/** API memeriksa skema saat dinyalakan; menulis sebelum selesai bisa deadlock. */
export const apiSiap = Bun.sleep(2000);

/** Tanggal ISO relatif terhadap hari ini (WIB). */
export const hari = (selisih: number) =>
	todayIso(new Date(Date.now() + selisih * 86_400_000));

/** Mahasiswa + akun sementara. Wajib dihapus dengan `hapusMahasiswaUji`. */
export async function buatMahasiswaUji(
	ubah: Partial<typeof students.$inferInsert> = {},
) {
	await apiSiap;
	const tag = `UJI-${crypto.randomUUID()}`;
	const [akun] = await db
		.insert(users)
		.values({
			username: tag,
			passwordHash: "-",
			fullName: "Mahasiswa Uji",
			role: "mahasiswa",
			roles: ["mahasiswa"],
		})
		.returning({ id: users.id });
	const pa = await db.query.users.findFirst({
		where: eq(users.role, "pa"),
		columns: { id: true },
	});
	const [mhs] = await db
		.insert(students)
		.values({
			nim: tag,
			name: "Mahasiswa Uji",
			cohort: ANGKATAN_UJI,
			program: "D3 Perhotelan",
			rombel: "Kelas A",
			currentSemester: 1,
			studentStatus: "aktif",
			studentUserId: akun.id,
			paId: pa?.id,
			...ubah,
		})
		.returning();
	await db.insert(crmData).values({ studentId: mhs.id });
	await db.insert(pmbData).values({ studentId: mhs.id });
	await db.insert(financeData).values({ studentId: mhs.id });
	return mhs;
}

/** Hapus semua baris yang merujuk `id`, termasuk anak-cucunya. */
async function hapusBeserta(tabel: string, id: number): Promise<void> {
	const rujukan = await client<{ t: string; k: string }[]>`
		SELECT c.conrelid::regclass::text AS t, a.attname AS k
		FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
		WHERE c.contype = 'f' AND c.confdeltype = 'a'
			AND c.confrelid = ${tabel}::regclass
			AND EXISTS (SELECT 1 FROM pg_attribute i
				WHERE i.attrelid = c.conrelid AND i.attname = 'id')`;
	for (const { t, k } of rujukan) {
		const anak = await client<{ id: number }[]>`
			SELECT id FROM ${client(t)} WHERE ${client(k)} = ${id}`;
		for (const a of anak) await hapusBeserta(t, a.id);
	}
	await client`DELETE FROM ${client(tabel)} WHERE id = ${id}`;
}

/** Hanya menghapus mahasiswa buatan `buatMahasiswaUji`, tidak pernah data asli. */
export async function hapusMahasiswaUji(id: number) {
	const mhs = await db.query.students.findFirst({
		where: eq(students.id, id),
		columns: { nim: true, studentUserId: true },
	});
	if (!mhs?.nim?.startsWith("UJI-")) {
		throw new Error(`Mahasiswa ${id} bukan data uji, tidak dihapus`);
	}
	await client`DELETE FROM audit_logs
		WHERE entity ILIKE '%student%' AND entity_id = ${id}`;
	await hapusBeserta("students", id);
	await hapusBeserta("users", mhs.studentUserId as number);
}
