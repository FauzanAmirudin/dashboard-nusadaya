/**
 * Tabel profile_change_requests: pengajuan ubah tanggal lahir & nama orang tua
 * oleh mahasiswa yang menunggu ACC Akademik (keputusan P4). Aman dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_profile_change_requests.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

try {
	await sql.begin(async (tx) => {
		await tx`CREATE TABLE IF NOT EXISTS profile_change_requests (
			id serial PRIMARY KEY,
			student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
			field text NOT NULL,
			old_value text,
			new_value text NOT NULL,
			status text NOT NULL DEFAULT 'menunggu',
			note text,
			reviewed_by integer REFERENCES users(id),
			reviewed_at timestamp,
			created_at timestamp NOT NULL DEFAULT now()
		)`;
		await tx`CREATE INDEX IF NOT EXISTS idx_profile_requests_student ON profile_change_requests (student_id)`;
		await tx`CREATE INDEX IF NOT EXISTS idx_profile_requests_status ON profile_change_requests (status)`;
	});
	console.log("✅ profile_change_requests siap");
} finally {
	await sql.end();
}
