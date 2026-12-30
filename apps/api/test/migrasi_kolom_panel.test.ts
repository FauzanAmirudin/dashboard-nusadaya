/** Kolom panel dibuat otomatis saat API start, tanpa menimpa perubahan admin. */
import { expect, it } from "bun:test";
import { client } from "../src/db";
import { runKolomPanelSteps } from "../src/db/migrate_kolom_panel";

const BATAL = new Error("batalkan transaksi uji");

it("melengkapi skema lama dan aman diulang", async () => {
	// Skema sementara di dalam transaksi yang selalu dibatalkan: data asli tidak tersentuh.
	const uji = client.begin(async (tx) => {
		await tx.unsafe(`
			CREATE SCHEMA uji_kolom_panel;
			SET LOCAL search_path TO uji_kolom_panel;
			CREATE TABLE users (id serial PRIMARY KEY);
			CREATE TABLE students (id serial PRIMARY KEY);
			CREATE TABLE pmb_data (id serial PRIMARY KEY);
			CREATE TABLE finance_data (id serial PRIMARY KEY);
			CREATE TABLE internship_data (id serial PRIMARY KEY);
			CREATE TABLE crm_documents (id serial PRIMARY KEY);
			CREATE TABLE crm_data (id serial PRIMARY KEY);
			CREATE TABLE post_internship_docs (id serial PRIMARY KEY);
			CREATE TABLE pmb_documents (id serial PRIMARY KEY);
			CREATE TABLE internship_documents (id serial PRIMARY KEY);
			CREATE TABLE academic_documents (id serial PRIMARY KEY);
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
