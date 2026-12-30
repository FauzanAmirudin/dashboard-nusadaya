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
	// Kolom berikut dulu hanya masuk lewat drizzle db:push, sehingga database
	// produksi yang tidak memakai db:push belum memilikinya.
	{
		name: "video pra-magang & bulanan CRM",
		sql: `
			ALTER TABLE IF EXISTS crm_data
				ADD COLUMN IF NOT EXISTS pramagang_video_status varchar(50) DEFAULT 'BELUM_DIUNGGAH',
				ADD COLUMN IF NOT EXISTS pramagang_video_notes text,
				ADD COLUMN IF NOT EXISTS pramagang_video_submitted_at timestamp,
				ADD COLUMN IF NOT EXISTS pramagang_video_reviewed_at timestamp,
				ADD COLUMN IF NOT EXISTS pramagang_video_reviewed_by integer,
				ADD COLUMN IF NOT EXISTS monthly_video_link text,
				ADD COLUMN IF NOT EXISTS monthly_video_title varchar(255),
				ADD COLUMN IF NOT EXISTS monthly_video_platform varchar(50),
				ADD COLUMN IF NOT EXISTS monthly_video_status varchar(50) DEFAULT 'BELUM_DIUNGGAH',
				ADD COLUMN IF NOT EXISTS monthly_video_notes text,
				ADD COLUMN IF NOT EXISTS monthly_video_submitted_at timestamp,
				ADD COLUMN IF NOT EXISTS monthly_video_reviewed_at timestamp,
				ADD COLUMN IF NOT EXISTS monthly_video_reviewed_by integer;
			DO $$ BEGIN
				IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_data_pramagang_video_reviewed_by_users_id_fk') THEN
					ALTER TABLE crm_data ADD CONSTRAINT crm_data_pramagang_video_reviewed_by_users_id_fk
						FOREIGN KEY (pramagang_video_reviewed_by) REFERENCES users(id);
				END IF;
				IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_data_monthly_video_reviewed_by_users_id_fk') THEN
					ALTER TABLE crm_data ADD CONSTRAINT crm_data_monthly_video_reviewed_by_users_id_fk
						FOREIGN KEY (monthly_video_reviewed_by) REFERENCES users(id);
				END IF;
			END $$;
		`,
	},
	{
		name: "MoU, Suhan, asesmen & pra-paspor magang",
		sql: `
			-- MOU menggantikan MOA, Asesmen menggantikan PDT. Data lama disalin sekali,
			-- hanya saat kolom barunya pertama kali dibuat (sama dengan migrate_magang_suhan_asesmen.ts).
			DO $$
			DECLARE
				kolom text[];
			BEGIN
				IF to_regclass('internship_data') IS NULL THEN
					RETURN;
				END IF;
				SELECT array_agg(column_name::text) INTO kolom
				FROM information_schema.columns
				WHERE table_schema = current_schema() AND table_name = 'internship_data';

				IF NOT ('mou_ready' = ANY (kolom)) THEN
					ALTER TABLE internship_data
						ADD COLUMN mou_ready boolean DEFAULT false,
						ADD COLUMN IF NOT EXISTS mou_date timestamp,
						ADD COLUMN IF NOT EXISTS mou_notes text;
					IF kolom @> ARRAY['moa_ready', 'moa_date', 'moa_notes'] THEN
						UPDATE internship_data
						SET mou_ready = coalesce(moa_ready, false), mou_date = moa_date, mou_notes = moa_notes
						WHERE moa_ready OR moa_date IS NOT NULL OR moa_notes IS NOT NULL;
					END IF;
				END IF;

				IF NOT ('asesmen_ready' = ANY (kolom)) THEN
					ALTER TABLE internship_data
						ADD COLUMN asesmen_ready boolean DEFAULT false,
						ADD COLUMN IF NOT EXISTS asesmen_date timestamp;
					IF kolom @> ARRAY['pdt_ready', 'pdt_date'] THEN
						UPDATE internship_data
						SET asesmen_ready = coalesce(pdt_ready, false), asesmen_date = pdt_date
						WHERE pdt_ready OR pdt_date IS NOT NULL;
					END IF;
				END IF;
			END $$;
			ALTER TABLE IF EXISTS internship_data
				ADD COLUMN IF NOT EXISTS mou_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS mou_date timestamp,
				ADD COLUMN IF NOT EXISTS mou_notes text,
				ADD COLUMN IF NOT EXISTS suhan_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS suhan_no text,
				ADD COLUMN IF NOT EXISTS suhan_date timestamp,
				ADD COLUMN IF NOT EXISTS suhan_notes text,
				ADD COLUMN IF NOT EXISTS asesmen_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS asesmen_date timestamp,
				ADD COLUMN IF NOT EXISTS asesmen_result text,
				ADD COLUMN IF NOT EXISTS asesmen_notes text,
				ADD COLUMN IF NOT EXISTS asesmen_pernyataan_ready boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS pra_paspor_los boolean DEFAULT false,
				ADD COLUMN IF NOT EXISTS mitra_penempatan_nama text;
		`,
	},
	{
		name: "tagihan pembayaran PMB",
		sql: `
			ALTER TABLE IF EXISTS pmb_payment_plan
				ADD COLUMN IF NOT EXISTS billing_type text DEFAULT 'va',
				ADD COLUMN IF NOT EXISTS billing_number text,
				ADD COLUMN IF NOT EXISTS billing_bank_name text,
				ADD COLUMN IF NOT EXISTS billing_account_holder text,
				ADD COLUMN IF NOT EXISTS billing_due_date timestamp,
				ADD COLUMN IF NOT EXISTS billing_issued_at timestamp,
				ADD COLUMN IF NOT EXISTS billing_issued_by integer;
			DO $$ BEGIN
				IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmb_payment_plan_billing_issued_by_users_id_fk') THEN
					ALTER TABLE pmb_payment_plan ADD CONSTRAINT pmb_payment_plan_billing_issued_by_users_id_fk
						FOREIGN KEY (billing_issued_by) REFERENCES users(id);
				END IF;
			END $$;
		`,
	},
	{
		// Langkah sendiri: nilai enum baru tidak boleh dipakai dalam transaksi yang sama
		name: "status mahasiswa menunggu_pembayaran",
		sql: `
			DO $$
			BEGIN
				IF to_regtype('student_status') IS NOT NULL THEN
					ALTER TYPE student_status ADD VALUE IF NOT EXISTS 'menunggu_pembayaran' AFTER 'lulus';
				END IF;
			END $$;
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
