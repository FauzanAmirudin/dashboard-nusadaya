/**
 * Data master ruangan Penjadwalan: tambah kolom duty_areas.kind (kelas | lab | piket)
 * dan isi ruang kelas + lab yang sebelumnya ditulis tetap di kode web
 * (STANDARDIZED_ROOMS) atau diketik manual. Aman dijalankan ulang.
 *
 * Jalankan: bun run src/db/migrate_room_kinds.ts
 */
import postgres from "postgres";

const connectionString =
	process.env.DATABASE_URL ||
	"postgresql://postgres:postgres@localhost:5432/nusadaya";

const sql = postgres(connectionString);

const KELAS = [
	"Ruang Kelas 1",
	"Ruang Kelas 2",
	"Ruang Kelas 3",
	"Ruang Kelas 4",
	"Ruang Kelas 5",
	"Ruang Kelas 6",
	"Lantai 4 Rapat Utama",
	"Lantai 2 Asosiasi Barista",
];

const LAB = [
	"Lab F&B Service",
	"Lab Front Office",
	"Lab Housekeeping",
	"Lab Kitchen & Pastry",
	"Laboratorium Komputer",
];

async function main() {
	try {
		await sql.begin(async (tx) => {
			await tx`ALTER TABLE duty_areas ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'piket'`;
			for (const [kind, names] of [
				["kelas", KELAS],
				["lab", LAB],
			] as const) {
				for (const name of names) {
					await tx`
						INSERT INTO duty_areas (name, kind) VALUES (${name}, ${kind})
						ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind`;
				}
			}
		});
		const rows =
			await sql`SELECT kind, count(*)::int AS n FROM duty_areas GROUP BY kind ORDER BY kind`;
		console.log(
			"Ruangan per jenis:",
			rows.map((r) => `${r.kind} ${r.n}`).join(", "),
		);
	} catch (err) {
		console.error("Migrasi gagal:", err);
		process.exitCode = 1;
	} finally {
		await sql.end();
	}
}

main();
