/** Kolom panel dibuat otomatis saat API start, tanpa menimpa perubahan admin. */
import { expect, it } from "bun:test";
import { client } from "../src/db";
import { runKolomPanelSteps } from "../src/db/migrate_kolom_panel";

const BATAL = new Error("batalkan transaksi uji");

// Tabel minimal yang disentuh langkah-langkah migrasi (selain internship_data)
const TABEL_DASAR = [
	"users",
	"students",
	"pmb_data",
	"finance_data",
	"crm_documents",
	"crm_data",
	"post_internship_docs",
	"pmb_documents",
	"internship_documents",
	"academic_documents",
	"pmb_payment_plan",
]
	.map((t) => `CREATE TABLE ${t} (id serial PRIMARY KEY);`)
	.join("\n");

it("melengkapi skema lama dan aman diulang", async () => {
	// Skema sementara di dalam transaksi yang selalu dibatalkan: data asli tidak tersentuh.
	const uji = client.begin(async (tx) => {
		await tx.unsafe(`
			CREATE SCHEMA uji_kolom_panel;
			SET LOCAL search_path TO uji_kolom_panel;
			${TABEL_DASAR}
			CREATE TABLE internship_data (id serial PRIMARY KEY);
			CREATE TABLE duty_areas (id serial PRIMARY KEY, name text NOT NULL UNIQUE);
			INSERT INTO duty_areas (name) VALUES ('Kantin'), ('Laboratorium Komputer');
		`);
		await runKolomPanelSteps(tx);
		await tx`SELECT rumah_juang_tahap FROM pmb_data`;
		await tx`SELECT rumah_juang_periode, rumah_juang_keputusan FROM finance_data`;
		await tx`SELECT ahli_waris_kontak, asuransi_btn_bpjs_no FROM internship_data`;
		await tx`SELECT reject_note, rejected_by FROM crm_documents`;
		await tx`SELECT is_default FROM finance_bank_accounts`;
		await tx`SELECT read_at FROM notifications`;
		await tx`SELECT status FROM profile_change_requests`;
		await tx`SELECT key, value, updated_by FROM app_settings`;
		await tx`SELECT acc_checklist_keys FROM crm_data`;
		// Kolom yang dulu hanya dibuat lewat db:push
		await tx`SELECT pramagang_video_status, monthly_video_reviewed_by FROM crm_data`;
		await tx`SELECT mou_ready, suhan_no, asesmen_result, pra_paspor_los, mitra_penempatan_nama FROM internship_data`;
		await tx`SELECT billing_type, billing_issued_by FROM pmb_payment_plan`;
		const jenis = async () =>
			Object.fromEntries(
				(await tx`SELECT name, kind FROM duty_areas`).map((r) => [
					r.name,
					r.kind,
				]),
			);
		expect(await jenis()).toMatchObject({
			Kantin: "piket",
			"Laboratorium Komputer": "lab",
			"Ruang Kelas 1": "kelas",
		});

		await tx`DELETE FROM duty_areas WHERE name = 'Ruang Kelas 1'`;
		await runKolomPanelSteps(tx);
		expect(await jenis()).not.toHaveProperty("Ruang Kelas 1");
		throw BATAL;
	});
	expect(await uji.catch((e) => e)).toBe(BATAL);
});

it("menyalin MOA ke MOU dan PDT ke Asesmen sekali saja", async () => {
	const uji = client.begin(async (tx) => {
		await tx.unsafe(`
			CREATE SCHEMA uji_mou_asesmen;
			SET LOCAL search_path TO uji_mou_asesmen;
			${TABEL_DASAR}
			CREATE TABLE duty_areas (id serial PRIMARY KEY, name text NOT NULL UNIQUE);
			CREATE TABLE internship_data (
				id serial PRIMARY KEY,
				moa_ready boolean DEFAULT false, moa_date timestamp, moa_notes text,
				pdt_ready boolean DEFAULT false, pdt_date timestamp
			);
			INSERT INTO internship_data (id, moa_ready, moa_date, moa_notes, pdt_ready, pdt_date) VALUES
				(1, true, '2026-10-01', 'moa', true, '2026-10-05'),
				(2, false, NULL, NULL, NULL, NULL);
		`);
		await runKolomPanelSteps(tx);
		const baris = async () =>
			tx`SELECT id, mou_ready, mou_notes, asesmen_ready FROM internship_data ORDER BY id`;
		expect(await baris()).toMatchObject([
			{ id: 1, mou_ready: true, mou_notes: "moa", asesmen_ready: true },
			{ id: 2, mou_ready: false, mou_notes: null, asesmen_ready: false },
		]);

		// Centang yang dilepas admin tidak dikembalikan saat API start lagi
		await tx`UPDATE internship_data SET mou_ready = false, asesmen_ready = false WHERE id = 1`;
		await runKolomPanelSteps(tx);
		expect((await baris())[0]).toMatchObject({
			mou_ready: false,
			asesmen_ready: false,
		});
		throw BATAL;
	});
	expect(await uji.catch((e) => e)).toBe(BATAL);
});
