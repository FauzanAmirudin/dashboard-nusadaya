/**
 * Tabel notifications: notifikasi di aplikasi untuk mahasiswa (keputusan P3).
 * Aman dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_notifications.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

try {
	await sql.begin(async (tx) => {
		await tx`CREATE TABLE IF NOT EXISTS notifications (
			id serial PRIMARY KEY,
			user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			title text NOT NULL,
			body text,
			link text,
			read_at timestamp,
			created_at timestamp NOT NULL DEFAULT now()
		)`;
		await tx`CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at)`;
	});
	console.log("✅ notifications siap");
} finally {
	await sql.end();
}
