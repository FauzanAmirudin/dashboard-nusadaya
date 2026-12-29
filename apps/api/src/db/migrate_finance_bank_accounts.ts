/**
 * Master rekening tujuan tagihan DP (Panel Finance > Rekening Pembayaran).
 * Hanya membuat tabel; tidak menyentuh data lain. Aman dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_finance_bank_accounts.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

async function main() {
	try {
		await sql`
			CREATE TABLE IF NOT EXISTS finance_bank_accounts (
				id serial PRIMARY KEY,
				bank_name text NOT NULL,
				account_number text NOT NULL,
				account_holder text NOT NULL,
				is_default boolean NOT NULL DEFAULT false,
				created_at timestamp NOT NULL DEFAULT now(),
				updated_at timestamp NOT NULL DEFAULT now()
			)`;
		await sql`
			CREATE UNIQUE INDEX IF NOT EXISTS uq_finance_bank_accounts_one_default
			ON finance_bank_accounts (is_default) WHERE is_default`;
		const [r] = await sql`SELECT count(*)::int AS n FROM finance_bank_accounts`;
		console.log(`finance_bank_accounts siap (${r.n} rekening).`);
	} catch (err) {
		console.error("Migrasi gagal:", err);
		process.exitCode = 1;
	} finally {
		await sql.end();
	}
}

main();
