/**
 * Kolom penolakan berkas unggahan mahasiswa (laporan CRM & berkas kepulangan).
 * Aman dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_document_rejections.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

try {
	await sql.begin(async (tx) => {
		for (const table of [
			"crm_documents",
			"post_internship_docs",
			"pmb_documents",
			"internship_documents",
			"academic_documents",
		]) {
			await tx.unsafe(`ALTER TABLE ${table}
				ADD COLUMN IF NOT EXISTS reject_note text,
				ADD COLUMN IF NOT EXISTS rejected_at timestamp,
				ADD COLUMN IF NOT EXISTS rejected_by integer REFERENCES users(id)`);
		}
	});
	console.log("✅ kolom penolakan berkas siap");
} finally {
	await sql.end();
}
