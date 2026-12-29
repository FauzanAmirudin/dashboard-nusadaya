/**
 * Migrasi Update Alur Baru Akademik (pm-docs/Rencana_Final_Update_Akademik.md).
 *
 * Semua langkah aman dijalankan berulang (idempotent). Langkah ini:
 * - dijalankan otomatis saat API start (lihat `ensureDatabaseSchema` di ./index.ts);
 * - bisa juga dijalankan manual dari apps/api:
 *     bun run src/db/migrate_akademik_alur_baru.ts
 */
export const AKADEMIK_ALUR_BARU_STEPS: { name: string; sql: string }[] = [
	{
		name: "AKD-016 wajib ganti sandi",
		sql: `
			ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;
		`,
	},
	{
		name: "AKD-035 status PDDIKTI",
		sql: `
			ALTER TABLE academic_data ADD COLUMN IF NOT EXISTS pddikti_status TEXT NOT NULL DEFAULT 'belum_diajukan';
			ALTER TABLE academic_data ADD COLUMN IF NOT EXISTS pddikti_submitted_at TIMESTAMP;
			ALTER TABLE academic_data ADD COLUMN IF NOT EXISTS pddikti_rejection_note TEXT;
			-- Data lama: yang sudah tercentang dianggap terdaftar
			UPDATE academic_data SET pddikti_status = 'terdaftar'
				WHERE (pddikti_input = true OR pddikti_reported = true) AND pddikti_status = 'belum_diajukan';
			-- Satukan kunci berkas bukti PDDIKTI (dulu 'pddikti_bukti' vs 'pddikti_input')
			UPDATE academic_documents SET document_key = 'pddikti_input' WHERE document_key = 'pddikti_bukti';
		`,
	},
	{
		name: "AKD-040 tiga masa KRS per periode",
		sql: `
			ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS krs_review_end_date DATE;
			ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS krs_revision_end_date DATE;
		`,
	},
	{
		name: "AKD-043 mode KRS per kurikulum & semester",
		sql: `
			CREATE TABLE IF NOT EXISTS curriculum_semester_settings (
				id SERIAL PRIMARY KEY,
				curriculum_id INTEGER NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
				semester INTEGER NOT NULL,
				krs_mode TEXT NOT NULL DEFAULT 'paket',
				created_at TIMESTAMP NOT NULL DEFAULT now(),
				updated_at TIMESTAMP NOT NULL DEFAULT now(),
				CONSTRAINT uq_curriculum_semester_setting UNIQUE (curriculum_id, semester)
			);
		`,
	},
	{
		name: "AKD-044 jumlah pertemuan per mata kuliah",
		sql: `
			ALTER TABLE master_courses ADD COLUMN IF NOT EXISTS meeting_count INTEGER NOT NULL DEFAULT 16;
			ALTER TABLE courses ADD COLUMN IF NOT EXISTS meeting_count INTEGER NOT NULL DEFAULT 16;
		`,
	},
	{
		name: "AKD-046 kode MK unik per periode, angkatan & rombel",
		sql: `
			ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_code_unique;
			DO $$
			BEGIN
				IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_courses_code_term_cohort_rombel') THEN
					ALTER TABLE courses ADD CONSTRAINT uq_courses_code_term_cohort_rombel UNIQUE (code, term_id, cohort, rombel);
				END IF;
			END $$;
		`,
	},
	{
		name: "AKD-060/061 status KRS & item KRS",
		sql: `
			ALTER TABLE student_semester_registrations ADD COLUMN IF NOT EXISTS krs_rejection_note TEXT;
			ALTER TABLE student_semester_registrations ADD COLUMN IF NOT EXISTS krs_submitted_at TIMESTAMP;
			ALTER TABLE student_semester_registrations ADD COLUMN IF NOT EXISTS krs_reviewed_by INTEGER REFERENCES users(id);
			ALTER TABLE student_semester_registrations ADD COLUMN IF NOT EXISTS krs_reviewed_at TIMESTAMP;
			ALTER TABLE student_semester_registrations ALTER COLUMN krs_status SET DEFAULT 'draf';
			-- Petakan status lama ke 5 status baru
			UPDATE student_semester_registrations SET krs_status = 'draf' WHERE krs_status = 'draft';
			UPDATE student_semester_registrations SET krs_status = 'disetujui_pa' WHERE krs_status = 'disetujui';
			UPDATE student_semester_registrations SET krs_status = 'final' WHERE krs_status = 'terkunci';

			CREATE TABLE IF NOT EXISTS krs_items (
				id SERIAL PRIMARY KEY,
				registration_id INTEGER NOT NULL REFERENCES student_semester_registrations(id) ON DELETE CASCADE,
				course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
				master_course_id INTEGER REFERENCES master_courses(id),
				is_repeat BOOLEAN NOT NULL DEFAULT false,
				status TEXT NOT NULL DEFAULT 'dipilih',
				created_at TIMESTAMP NOT NULL DEFAULT now(),
				CONSTRAINT uq_krs_item_course UNIQUE (registration_id, course_id)
			);
			CREATE INDEX IF NOT EXISTS idx_krs_items_registration ON krs_items(registration_id);

			-- AKD-092: KRS yang sudah ada dibentuk dari peserta kelas aktif periode itu
			INSERT INTO krs_items (registration_id, course_id, master_course_id, is_repeat)
			SELECT r.id, e.course_id, c.master_course_id, (e.source = 'mengulang')
			FROM student_semester_registrations r
			JOIN course_enrollments e ON e.student_id = r.student_id AND e.term_id = r.term_id AND e.status = 'aktif'
			JOIN courses c ON c.id = e.course_id
			ON CONFLICT (registration_id, course_id) DO NOTHING;
		`,
	},
	{
		name: "AKD-122/124/125/127 bobot per MK, catatan dosen, remedial",
		sql: `
			ALTER TABLE courses ADD COLUMN IF NOT EXISTS grade_weights JSONB;
			ALTER TABLE course_grades ADD COLUMN IF NOT EXISTS remedial_score INTEGER;
			ALTER TABLE course_grades ADD COLUMN IF NOT EXISTS lecturer_semester_note TEXT;
			ALTER TABLE course_grades ADD COLUMN IF NOT EXISTS must_repeat BOOLEAN NOT NULL DEFAULT false;
		`,
	},
	{
		name: "AKD-050 daftar ruangan piket",
		sql: `
			CREATE TABLE IF NOT EXISTS duty_areas (
				id SERIAL PRIMARY KEY,
				name TEXT NOT NULL UNIQUE,
				created_at TIMESTAMP NOT NULL DEFAULT NOW()
			);
			INSERT INTO duty_areas (name) VALUES
				('Seluruh Lantai 1 & Lobby'),
				('Lantai 2 & Selasar'),
				('Lantai 3 & Area Belajar'),
				('Perpustakaan & Ruang Baca'),
				('Laboratorium Komputer'),
				('Halaman & Area Parkir Depan'),
				('Kantin & Selasar Belakang')
			ON CONFLICT (name) DO NOTHING;
		`,
	},
	{
		name: "AKD-180/191 pengajuan status mahasiswa & surat peringatan",
		sql: `
			CREATE TABLE IF NOT EXISTS student_status_requests (
				id SERIAL PRIMARY KEY,
				student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
				type TEXT NOT NULL,
				status TEXT NOT NULL,
				reason TEXT NOT NULL,
				semesters INTEGER,
				parent_consent TEXT,
				evidence TEXT,
				term_id INTEGER REFERENCES academic_terms(id),
				pa_recommendation TEXT,
				pa_note TEXT,
				pa_by INTEGER REFERENCES users(id),
				pa_at TIMESTAMP,
				akademik_note TEXT,
				akademik_by INTEGER REFERENCES users(id),
				akademik_at TIMESTAMP,
				fee INTEGER,
				clearance_finance BOOLEAN NOT NULL DEFAULT false,
				clearance_items BOOLEAN NOT NULL DEFAULT false,
				decision_note TEXT,
				decided_by INTEGER REFERENCES users(id),
				decided_at TIMESTAMP,
				pddikti_reported BOOLEAN NOT NULL DEFAULT false,
				created_by INTEGER REFERENCES users(id),
				created_at TIMESTAMP NOT NULL DEFAULT now(),
				updated_at TIMESTAMP NOT NULL DEFAULT now()
			);
			CREATE INDEX IF NOT EXISTS idx_status_requests_student ON student_status_requests(student_id);
			CREATE INDEX IF NOT EXISTS idx_status_requests_status ON student_status_requests(status);

			CREATE TABLE IF NOT EXISTS student_warnings (
				id SERIAL PRIMARY KEY,
				student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
				letter_number TEXT NOT NULL,
				level INTEGER NOT NULL DEFAULT 1,
				issued_at DATE NOT NULL,
				reason TEXT NOT NULL,
				evidence TEXT,
				consideration_note TEXT,
				created_by INTEGER REFERENCES users(id),
				created_at TIMESTAMP NOT NULL DEFAULT now()
			);
			CREATE INDEX IF NOT EXISTS idx_student_warnings_student ON student_warnings(student_id);
		`,
	},
];

/** Jalankan semua langkah memakai koneksi `postgres` yang diberikan. */
export async function runAkademikAlurBaruSteps(sql: {
	unsafe: (query: string) => PromiseLike<unknown>;
}) {
	for (const step of AKADEMIK_ALUR_BARU_STEPS) {
		await sql.unsafe(step.sql);
	}
}

if (process.argv[1]?.includes("migrate_akademik_alur_baru")) {
	const { default: postgres } = await import("postgres");
	const sql = postgres(
		process.env.DATABASE_URL ||
			"postgresql://postgres:postgres@127.0.0.1:5454/nusadaya",
		{ onnotice: () => {} },
	);
	try {
		console.log("Running migrasi alur baru akademik...");
		await runAkademikAlurBaruSteps(sql);
		console.log("Migrasi alur baru akademik selesai.");
		await sql.end();
		process.exit(0);
	} catch (err) {
		console.error("Migrasi alur baru akademik gagal:", err);
		await sql.end();
		process.exit(1);
	}
}
