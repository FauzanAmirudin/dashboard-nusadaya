/**
 * Rumah Juang: penempatan oleh CRM (pmb_data) dan periode 3 bulan + keputusan
 * lanjut/berhenti oleh Finance (finance_data). Hanya menambah kolom; aman
 * dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_rumah_juang.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

async function main() {
	try {
		await sql.begin(async (tx) => {
			await tx`ALTER TABLE pmb_data
				ADD COLUMN IF NOT EXISTS rumah_juang_tahap text,
				ADD COLUMN IF NOT EXISTS rumah_juang_tempat text,
				ADD COLUMN IF NOT EXISTS rumah_juang_catatan text`;
			await tx`ALTER TABLE finance_data
				ADD COLUMN IF NOT EXISTS rumah_juang_periode integer NOT NULL DEFAULT 1,
				ADD COLUMN IF NOT EXISTS rumah_juang_keputusan text`;
		});
		console.log("Kolom Rumah Juang siap.");
	} finally {
		await sql.end();
	}
}

main();
