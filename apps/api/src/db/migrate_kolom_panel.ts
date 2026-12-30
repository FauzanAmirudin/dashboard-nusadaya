/**
 * Kolom & tabel panel yang dulu hanya dibuat lewat skrip manual migrate_*.ts.
 * Dijalankan otomatis saat API start (lihat `ensureDatabaseSchema` di ./index.ts)
 * dan aman diulang. Satu langkah gagal tidak menghentikan langkah lain.
 */
const KOLOM_PANEL_STEPS: { name: string; sql: string }[] = [
	{
		name: "rumah juang",
		sql: `
			ALTER TABLE pmb_data
				ADD COLUMN IF NOT EXISTS rumah_juang_tahap text,
				ADD COLUMN IF NOT EXISTS rumah_juang_tempat text,
				ADD COLUMN IF NOT EXISTS rumah_juang_catatan text;
			ALTER TABLE finance_data
				ADD COLUMN IF NOT EXISTS rumah_juang_periode integer NOT NULL DEFAULT 1,
				ADD COLUMN IF NOT EXISTS rumah_juang_keputusan text;
		`,
	},
	{
		name: "rekening pembayaran",
		sql: `
			CREATE TABLE IF NOT EXISTS finance_bank_accounts (
				id serial PRIMARY KEY,
				bank_name text NOT NULL,
				account_number text NOT NULL,
				account_holder text NOT NULL,
				is_default boolean NOT NULL DEFAULT false,
				created_at timestamp NOT NULL DEFAULT now(),
				updated_at timestamp NOT NULL DEFAULT now()
			);
			CREATE UNIQUE INDEX IF NOT EXISTS uq_finance_bank_accounts_one_default
				ON finance_bank_accounts (is_default) WHERE is_default;
		`,
	},
	{
		name: "pembayaran DP",
		sql: `
			CREATE TABLE IF NOT EXISTS dp_payments (
				id serial PRIMARY KEY,
				student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
				nominal integer NOT NULL,
				paid_date date NOT NULL,
				method text NOT NULL,
				proof_url text,
				created_by integer REFERENCES users(id),
				created_at timestamp NOT NULL DEFAULT now()
			);
			CREATE INDEX IF NOT EXISTS idx_dp_payments_student_id ON dp_payments (student_id);
		`,
	},
	...[
		"crm_documents",
		"post_internship_docs",
		"pmb_documents",
		"internship_documents",
		"academic_documents",
	].map((tabel) => ({
		name: `penolakan berkas ${tabel}`,
		sql: `
			ALTER TABLE ${tabel}
				ADD COLUMN IF NOT EXISTS reject_note text,
				ADD COLUMN IF NOT EXISTS rejected_at timestamp,
				ADD COLUMN IF NOT EXISTS rejected_by integer REFERENCES users(id);
		`,
	})),
	{
		name: "asuransi & ahli waris",
		sql: `
			ALTER TABLE internship_data
				ADD COLUMN IF NOT EXISTS asuransi_btn_bpjs_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS asuransi_btn_bpjs_no text,
				ADD COLUMN IF NOT EXISTS asuransi_btn_bpjs_date timestamp,
				ADD COLUMN IF NOT EXISTS asuransi_penempatan_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS asuransi_penempatan_provider text,
				ADD COLUMN IF NOT EXISTS asuransi_penempatan_no text,
				ADD COLUMN IF NOT EXISTS asuransi_penempatan_date timestamp,
				ADD COLUMN IF NOT EXISTS ahli_waris_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS ahli_waris_nama text,
				ADD COLUMN IF NOT EXISTS ahli_waris_hubungan text,
				ADD COLUMN IF NOT EXISTS ahli_waris_kontak text,
				ADD COLUMN IF NOT EXISTS ahli_waris_notes text;
		`,
	},
	{
		name: "notifikasi",
		sql: `
			CREATE TABLE IF NOT EXISTS notifications (
				id serial PRIMARY KEY,
				user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
				title text NOT NULL,
				body text,
				link text,
				read_at timestamp,
				created_at timestamp NOT NULL DEFAULT now()
			);
			CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at);
		`,
	},
	{
		name: "pengajuan ubah profil",
		sql: `
			CREATE TABLE IF NOT EXISTS profile_change_requests (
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
			);
			CREATE INDEX IF NOT EXISTS idx_profile_requests_student ON profile_change_requests (student_id);
			CREATE INDEX IF NOT EXISTS idx_profile_requests_status ON profile_change_requests (status);
		`,
	},
	{
		// Isi ruangan hanya sekali, saat kolom dibuat: ruangan yang dihapus atau
		// diubah admin tidak boleh kembali setiap API start.
		name: "jenis ruangan",
		sql: `
			CREATE TABLE IF NOT EXISTS duty_areas (
				id serial PRIMARY KEY,
				name text NOT NULL UNIQUE,
				created_at timestamp NOT NULL DEFAULT now()
			);
			DO $$
			BEGIN
				IF NOT EXISTS (
					SELECT 1 FROM information_schema.columns
					WHERE table_schema = current_schema()
						AND table_name = 'duty_areas' AND column_name = 'kind'
				) THEN
					ALTER TABLE duty_areas ADD COLUMN kind text NOT NULL DEFAULT 'piket';
					INSERT INTO duty_areas (name, kind) VALUES
						('Ruang Kelas 1', 'kelas'),
						('Ruang Kelas 2', 'kelas'),
						('Ruang Kelas 3', 'kelas'),
						('Ruang Kelas 4', 'kelas'),
						('Ruang Kelas 5', 'kelas'),
						('Ruang Kelas 6', 'kelas'),
						('Lantai 4 Rapat Utama', 'kelas'),
						('Lantai 2 Asosiasi Barista', 'kelas'),
						('Lab F&B Service', 'lab'),
						('Lab Front Office', 'lab'),
						('Lab Housekeeping', 'lab'),
						('Lab Kitchen & Pastry', 'lab'),
						('Laboratorium Komputer', 'lab')
					ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind;
				END IF;
			END $$;
		`,
	},
	{
		name: "pengaturan sistem & syarat ACC CRM",
		sql: `
			CREATE TABLE IF NOT EXISTS app_settings (
				key text PRIMARY KEY,
				value jsonb NOT NULL,
				updated_at timestamp NOT NULL DEFAULT now(),
				updated_by integer REFERENCES users(id)
			);
			-- Snapshot butir syarat saat ACC CRM diberikan (lib/crm-checklist)
			ALTER TABLE IF EXISTS crm_data
				ADD COLUMN IF NOT EXISTS acc_checklist_keys jsonb;
		`,
	},
];

export async function runKolomPanelSteps(sql: {
	unsafe: (query: string) => PromiseLike<unknown>;
}) {
	for (const step of KOLOM_PANEL_STEPS) {
		try {
			await sql.unsafe(step.sql);
		} catch (err) {
			console.error(`[Database] Langkah "${step.name}" gagal:`, err);
		}
	}
}
