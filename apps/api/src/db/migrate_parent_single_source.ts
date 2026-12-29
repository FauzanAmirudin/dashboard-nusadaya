/**
 * Satu sumber data orang tua (9 Des 2026): isi kolom lama students.parent_*
 * (dari halaman Profil) dipindah ke student_parents (data orang tua PMB),
 * lalu kolom lama dikosongkan agar tidak ada data ganda.
 * - Sudah ada orang tua utama (wali → ayah → ibu): hanya isian yang kosong diisi.
 * - Belum ada sama sekali: dibuat baris baru berjenis "wali".
 * Aman dijalankan ulang. Tidak mencetak data pribadi.
 *
 * Jalankan: bun run src/db/migrate_parent_single_source.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";
const sql = postgres(connectionString);

// Sama dengan INCOME_PROFIL_TO_PMB di modules/student-portal/parent-sync.ts
const INCOME_PROFIL_TO_PMB: Record<string, string> = {
	"< Rp 1.000.000": "< 1 juta",
	"Rp 1.000.000 - Rp 3.000.000": "1 - 3 juta",
	"Rp 3.000.000 - Rp 5.000.000": "3 - 5 juta",
	"Rp 5.000.000 - Rp 10.000.000": "5 - 10 juta",
	"> Rp 10.000.000": "> 10 juta",
};
const ORDER = ["wali", "ayah", "ibu"];
const blank = (v: string | null) => !v?.trim();

try {
	let filled = 0;
	let created = 0;
	await sql.begin(async (tx) => {
		const rows = await tx`
			SELECT id, parent_name, parent_job, parent_income, parent_phone
			FROM students
			WHERE coalesce(parent_name, '') <> '' OR coalesce(parent_job, '') <> ''
				OR coalesce(parent_income, '') <> '' OR coalesce(parent_phone, '') <> ''`;
		for (const s of rows) {
			const income = s.parent_income?.trim()
				? (INCOME_PROFIL_TO_PMB[s.parent_income.trim()] ??
					s.parent_income.trim())
				: null;
			const parents = (
				await tx`SELECT id, type, name, job, income, phone FROM student_parents WHERE student_id = ${s.id}`
			)
				.filter((p) => ORDER.includes(p.type))
				.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
			const p = parents.find((r) => !blank(r.name)) ?? parents[0];
			if (p) {
				await tx`UPDATE student_parents SET
					name = ${blank(p.name) ? s.parent_name : p.name},
					job = ${blank(p.job) ? s.parent_job : p.job},
					income = ${blank(p.income) ? income : p.income},
					phone = ${blank(p.phone) ? s.parent_phone : p.phone},
					updated_at = now()
					WHERE id = ${p.id}`;
				filled++;
			} else {
				await tx`INSERT INTO student_parents (student_id, type, name, job, income, phone)
					VALUES (${s.id}, 'wali', ${s.parent_name}, ${s.parent_job}, ${income}, ${s.parent_phone})`;
				created++;
			}
			await tx`UPDATE students SET parent_name = NULL, parent_job = NULL,
				parent_income = NULL, parent_phone = NULL WHERE id = ${s.id}`;
		}
	});
	console.log(
		`✅ orang tua satu sumber: ${filled} dilengkapi, ${created} dibuat baru`,
	);
} finally {
	await sql.end();
}
