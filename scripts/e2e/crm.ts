/**
 * Skenario E2E Panel CRM lewat browser: portal mahasiswa → review CRM → ACC →
 * presensi → Magang/Keputusan Akhir. Dijalankan oleh `bash scripts/e2e/run.sh crm`.
 */
import type { Page } from "playwright-core";
import {
	API,
	check,
	finish,
	launchBrowser,
	login,
	OUT,
	openAs,
	sql,
	WEB,
} from "./lib";

const browser = await launchBrowser();
let current: Page | undefined;

try {
	// Mahasiswa uji = mahasiswa pertama dari seed, dengan akun portal sendiri
	const sid = Number(sql("select min(id) from students"));
	const studentName = sql(`select name from students where id=${sid}`);
	sql(`
		insert into users(username,email,password_hash,full_name,role)
			select 'e2e_mhs','e2e-mhs@contoh.test',password_hash,'Mahasiswa E2E','mahasiswa'
			from users where email='crm@nusadaya.ac.id';
		insert into users(username,email,password_hash,full_name,role)
			select 'e2e_admin','e2e-admin@contoh.test',password_hash,'Superadmin E2E','superadmin'
			from users where email='crm@nusadaya.ac.id';
		update students set student_status='aktif',
			student_user_id=(select id from users where username='e2e_mhs') where id=${sid};
		delete from crm_logs where student_id=${sid};
		delete from crm_documents where student_id=${sid};
		delete from crm_data where student_id=${sid};
		insert into crm_data(student_id) values (${sid});
	`);
	const crm = await login("crm@nusadaya.ac.id");
	const mahasiswa = await login("e2e-mhs@contoh.test");
	const admin = await login("e2e-admin@contoh.test");
	const year = new Date().getFullYear();
	const crmUrl = `${WEB}/dashboard/students/${sid}?tab=crm`;

	console.log("\n1. Portal mahasiswa");
	const portal = await openAs(browser, mahasiswa);
	current = portal.page;
	await portal.page.goto(`${WEB}/mahasiswa/panel/crm`);
	{
		const { page } = portal;
		const form = page
			.locator("form")
			.filter({ has: page.getByText("Pilih Bulan:") });
		// Portal baru (akademik): bagian Video berbentuk buka-tutup
		await page.locator("summary", { hasText: "Video" }).first().click();
		await page
			.getByRole("heading", { name: "Video konten bulanan" })
			.locator("xpath=ancestor::div[contains(@class,'justify-between')][1]")
			.getByRole("button", { name: "Setor", exact: true })
			.click();
		const fill = async (month: string, y: number, link: string) => {
			await form.locator("select").first().selectOption(month);
			await form.locator('input[type="number"]').fill(String(y));
			await form
				.getByPlaceholder(/https?:/)
				.first()
				.fill(link);
			await form.getByRole("button", { name: "Kirim Video Bulanan" }).click();
		};
		await fill("Desember", year + 1, "https://contoh.test/nanti");
		await page
			.getByText(/bulannya belum dimulai/)
			.first()
			.waitFor();
		check("setoran untuk bulan mendatang ditolak dengan pesan jelas", true);
		await fill("Januari", year, "https://contoh.test/konten-januari");
		await page
			.getByText(/berhasil disetor/)
			.first()
			.waitFor();
		check(
			"video bulanan tersimpan di database",
			sql(
				`select monthly_videos->0->>'status' from crm_data where student_id=${sid}`,
			) === "MENUNGGU_REVIEW",
		);

		// Unggah lalu hapus laporan ODS sendiri
		await page.getByRole("button", { name: "Unggah laporan" }).click();
		await page
			.locator('input[type="file"]')
			.first()
			.setInputFiles({
				name: "laporan-ods.pdf",
				mimeType: "application/pdf",
				buffer: Buffer.from("%PDF-1.4 uji e2e"),
			});
		await page.getByText("laporan-ods.pdf").first().waitFor();
		const docs = () =>
			Number(sql(`select count(*) from crm_documents where student_id=${sid}`));
		check("laporan ODS terunggah", docs() === 1, docs());
		await page.getByTitle("Hapus Dokumen").first().click();
		await page.getByRole("button", { name: "Ya, Hapus" }).click();
		await page.getByText("Dokumen dihapus").first().waitFor();
		check("mahasiswa bisa menghapus laporannya sendiri", docs() === 0, docs());
	}
	const portalErrors = portal.errors.filter(
		(e) => !e.startsWith("400 POST /mahasiswa/panel/crm/monthly-video"),
	);
	check("portal tanpa error", portalErrors.length === 0, portalErrors);
	await portal.close();

	console.log("\n2. Catatan monitoring");
	// Catatan berisi skrip yang tersimpan sebelum penyaring ada
	sql(`
		insert into crm_logs(student_id,author_id,log_type,topic,log_text,created_at)
		select ${sid}, id, 'orang_tua_masalah', 'KASUS LAMA',
			'<p>Isi <strong>lama</strong></p><img src=x onerror="window.__skrip=1">', now() - interval '90 days'
		from users where email='crm@nusadaya.ac.id';
	`);
	for (let i = 1; i <= 6; i++) {
		await crm.request("POST", `/students/${sid}/crm/log`, {
			logType: "industri_komunikasi",
			topic: `Kunjungan ${i}`,
			logText: "<p>Rutin</p>",
		});
	}
	const staff = await openAs(browser, crm);
	current = staff.page;
	await staff.page.goto(crmUrl);
	{
		const { page } = staff;
		await page.getByRole("tab", { name: /Monitoring/ }).click();
		await page.getByText("KASUS LAMA").first().waitFor();
		check("catatan lama tetap terlihat walau ada 6 catatan lebih baru", true);
		await page.waitForTimeout(1000);
		check(
			"skrip di dalam catatan tidak berjalan",
			await page.evaluate(() => (window as any).__skrip === undefined),
		);
		check(
			"format teks catatan tetap tampil",
			(await page.locator(".prose strong", { hasText: "lama" }).count()) === 1,
		);
		// Monitoring Orang Tua belum selesai: catatan lama di atas dimasukkan lewat SQL
		check(
			"monitoring orang tua belum terpenuhi sebelum ada catatan baru",
			sql(
				`select is_monitoring_parent from crm_data where student_id=${sid}`,
			) !== "t",
		);
		const panel = page
			.locator("section")
			.filter({ has: page.getByRole("heading", { name: "Catatan Orang Tua" }) })
			.first();
		await panel.getByRole("button", { name: "Tambah catatan" }).click();
		await panel
			.locator('input:not([type="file"]):not([type="checkbox"])')
			.last()
			.fill("Telepon wali E2E");
		await panel.locator('[contenteditable="true"]').first().click();
		await page.keyboard.type("Wali mendukung program.");
		await panel
			.getByRole("button", { name: "Simpan Catatan", exact: true })
			.click();
		await page.getByText("Telepon wali E2E").first().waitFor();
		check(
			"catatan baru dari editor tersimpan utuh",
			sql(
				`select log_text from crm_logs where student_id=${sid} and topic='Telepon wali E2E'`,
			) === "<p>Wali mendukung program.</p>",
		);
		// Monitoring kini otomatis dari catatan komunikasi (tidak ada tombol tandai)
		check(
			"monitoring orang tua & industri terpenuhi otomatis dari catatan",
			sql(
				`select is_monitoring_parent||'/'||is_monitoring_industry from crm_data where student_id=${sid}`,
			) === "true/true",
		);
		await page.getByText("Selesai.").first().waitFor();

		console.log("\n3. Review, ACC, dan progres");
		await page.getByRole("tab", { name: /Pra Magang/ }).click();
		await page
			.getByRole("button", { name: "Setujui video ini", exact: true })
			.click();
		await page
			.getByText(/Video Konten Bulanan disetujui/)
			.first()
			.waitFor();
		check(
			"persetujuan video tersimpan",
			sql(`select is_monthly_video from crm_data where student_id=${sid}`) ===
				"t",
		);
		const early = await crm.request("POST", `/students/${sid}/crm/acc`);
		check("ACC ditolak sebelum checklist lengkap", early.status === 400);

		// Superadmin mewajibkan Kehadiran & Pembiasaan (Pengaturan → Aturan ACC CRM)
		const rule = await admin.request("PUT", "/settings/crm-rules", {
			pembiasaanWajib: true,
		});
		check(
			"superadmin bisa mewajibkan pembiasaan",
			rule.status === 200,
			rule.json,
		);
		const odsDone = JSON.stringify(
			Array.from({ length: 10 }, (_, i) => ({
				date: `${year}-02-${String(i + 1).padStart(2, "0")}`,
				industry: `Industri ${i + 1}`,
				isDone: true,
			})),
		);
		sql(`
			update crm_data set is_vocab_complete=true, practice_attendance=true,
				ods_details='${odsDone}'::jsonb,
				is_pramagang_report=true, is_tri_dharma=true where student_id=${sid};
		`);
		await page.reload();
		await page.getByText("Semua indikator lengkap. Siap diberi ACC.").waitFor();
		check("panel menampilkan semua 17 indikator lengkap", true);
		const acc = await crm.request("POST", `/students/${sid}/crm/acc`);
		check("ACC diterima saat checklist lengkap", acc.status === 200, acc.json);
		await page
			.getByText(/17\/17 indikator/)
			.first()
			.waitFor();
		check("panel menampilkan ACC 17/17", true);

		await page.goto(`${WEB}/dashboard`);
		const listRow = page.getByRole("row").filter({ hasText: studentName });
		await listRow.first().waitFor();
		const rowText = (await listRow.first().innerText()).replace(/\s+/g, " ");
		check("dasbor CRM juga 17/17", rowText.includes("17/17"), rowText);
	}

	console.log("\n4. Presensi → CRM → Keputusan Akhir");
	sql(`
		update pmb_data set is_acc=true where student_id=${sid};
		insert into pmb_data(student_id,is_acc) select ${sid},true where not exists (select 1 from pmb_data where student_id=${sid});
		insert into finance_data(student_id) values (${sid}) on conflict do nothing;
		update finance_data set is_acc=true, registrasi_status=true, mandiri_semester_status=true where student_id=${sid};
		update academic_data set is_acc=true where student_id=${sid};
		insert into academic_data(student_id,is_acc) select ${sid},true where not exists (select 1 from academic_data where student_id=${sid});
		insert into internship_data(student_id) values (${sid}) on conflict do nothing;
		update internship_data set is_acc=true, pra_paspor_pas_foto=true, pra_paspor_ktm=true,
			pra_paspor_ktp=true, pra_paspor_kk=true, pra_paspor_akta_kelahiran=true,
			pra_paspor_surat_izin_ortu=true, pra_paspor_sl21=true, pra_paspor_skma=true,
			pra_paspor_rekomendasi_disdik=true, pra_paspor_khs=true, pra_paspor_krs=true,
			pra_paspor_transkrip=true, pra_paspor_ijazah=true, passport_ready=true,
			interview_ready=true, mou_ready=true, loa_confirmed=true, contract_ready=true,
			suhan_ready=true, mcu_ready=true, visa_ready=true, ticket_ready=true,
			asesmen_ready=true, dokumentasi_ready=true, agen_ready=true,
			asuransi_btn_bpjs_ready=true, asuransi_penempatan_ready=true, ahli_waris_ready=true
			where student_id=${sid};
	`);
	const decide = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision`,
		{
			evaluatorDecision: "layak_berangkat",
		},
	);
	check("layak berangkat diterima saat semua ACC", decide.status === 200);
	// Keputusan satu langkah: "Layak Berangkat" sekaligus persetujuan Direktur
	check(
		"layak berangkat tercatat sebagai persetujuan direktur",
		sql(
			`select is_approved_by_director from final_decision where student_id=${sid}`,
		) === "t",
	);

	const presence = `/attendance/mahasiswa/${sid}/ods`;
	const ids: number[] = [];
	for (let day = 1; day <= 5; day++) {
		const r = await crm.request("POST", presence, {
			date: `${year}-01-0${day}`,
			status: "hadir",
		});
		ids.push(r.json.data.id);
	}
	const progress = () =>
		sql(
			`select practice_days_present||'/'||practice_days_total||' acc='||is_acc from crm_data where student_id=${sid}`,
		);
	check(
		"5 presensi ODS masuk ke CRM",
		progress() === "5/5 acc=true",
		progress(),
	);

	await staff.page.goto(crmUrl);
	await staff.page
		.getByText(/17\/17 indikator/)
		.first()
		.waitFor();
	for (const id of ids.slice(0, 2)) {
		await crm.request("PATCH", `${presence}/${id}`, { status: "alpha" });
	}
	check(
		"koreksi presensi menurunkan angka dan mencabut ACC",
		progress() === "3/5 acc=false",
		progress(),
	);
	await staff.page
		.getByText("16 dari 17 indikator lengkap", { exact: false })
		.first()
		.waitFor();
	check("layar CRM yang terbuka ikut berubah tanpa dimuat ulang", true);
	check("layar CRM tanpa error", staff.errors.length === 0, staff.errors);
	await staff.close();

	const director = await openAs(browser, admin);
	current = director.page;
	await director.page.goto(
		`${WEB}/dashboard/students/${sid}?tab=final-decision`,
	);
	await director.page.getByText("Keputusan perlu ditinjau ulang.").waitFor();
	check("Keputusan Akhir memberi peringatan bahwa ACC CRM batal", true);
	check(
		"layar Keputusan Akhir tanpa error",
		director.errors.length === 0,
		director.errors,
	);
	await director.close();
	const remedial = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision`,
		{ evaluatorDecision: "remedial", evaluatorNotes: "ACC CRM batal" },
	);
	check("keputusan bisa diubah ke remedial", remedial.status === 200);
	const again = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision`,
		{ evaluatorDecision: "layak_berangkat" },
	);
	check(
		"layak berangkat ditolak selama CRM belum ACC",
		again.status === 400 && again.json.message.includes("CRM"),
		again.json,
	);
	await admin.request("PUT", "/settings/crm-rules", { pembiasaanWajib: false });

	console.log("\n5. Peran lain");
	const dosen = await login("dosen@nusadaya.ac.id");
	const view = (await dosen.request("GET", `/students/${sid}/crm`)).json.data;
	check(
		"dosen tidak menerima keuangan, PMB, dan catatan",
		!view.finance && !view.pmb && view.logs.length === 0,
	);
	const akademik = await openAs(
		browser,
		await login("akademik@nusadaya.ac.id"),
	);
	current = akademik.page;
	await akademik.page.goto(`${WEB}/dashboard/students/${sid}?tab=akademik`);
	await akademik.page
		.locator("main")
		.getByRole("tab", { name: /Kehadiran/ })
		.first()
		.click();
	for (const tab of ["One Day Service", "Pra-Magang"]) {
		await akademik.page.getByRole("tab", { name: tab }).first().click();
		await akademik.page.waitForTimeout(2500);
	}
	const serverErrors = akademik.errors.filter((e) => !e.startsWith("404"));
	check(
		"layar Kehadiran (Akademik) tanpa error",
		serverErrors.length === 0,
		serverErrors,
	);
	await akademik.close();

	const actions = sql(
		`select string_agg(distinct action, ',') from audit_logs where student_id=${sid}`,
	);
	// biome-ignore format: daftar aksi
	const expected = ["CRM_VIDEO_SUBMITTED", "CRM_VIDEO_REVIEWED", "CRM_LOG_CREATED", "CRM_ACC_GRANTED", "CRM_ACC_REVOKED", "PRACTICE_PRESENCE_UPDATED", "DOCUMENT_DELETED"];
	const missing = expected.filter((a) => !actions.split(",").includes(a));
	check(
		"seluruh langkah tercatat di audit trail",
		missing.length === 0,
		missing,
	);
} catch (error) {
	check(
		"skenario selesai",
		false,
		String((error as Error).message).slice(0, 600),
	);
	await current
		?.screenshot({ path: `${OUT}/gagal.png`, fullPage: true })
		.catch(() => {});
	console.log(`  Tangkapan layar: ${OUT}/gagal.png`);
} finally {
	await browser.close();
}

finish();
