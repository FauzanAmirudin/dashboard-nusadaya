/**
 * Skenario E2E Panel CRM lewat browser: portal mahasiswa → review CRM → ACC →
 * presensi → Magang/Keputusan Akhir. Dijalankan oleh scripts/e2e/run-crm.sh.
 */
import { execFileSync } from "node:child_process";
import { type Browser, chromium, type Page } from "playwright-core";

const env = (name: string) => {
	const value = process.env[name];
	if (!value) throw new Error(`${name} kosong. Jalankan lewat run-crm.sh`);
	return value;
};
const API = env("E2E_API");
const WEB = env("E2E_WEB");
const OUT = env("E2E_OUT");
const PASSWORD = "password";

const sql = (query: string) =>
	execFileSync(
		"docker",
		// biome-ignore format: argumen perintah lebih mudah dibaca sebaris
		["exec", "-i", env("E2E_PG_CONTAINER"), "psql", "-U", "postgres", "-d", env("E2E_DB"), "-v", "ON_ERROR_STOP=1", "-qtA"],
		{ input: query },
	)
		.toString()
		.trim();

let failed = 0;
let total = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => {
	total++;
	if (!ok) failed++;
	console.log(
		`${ok ? "  OK   " : "  GAGAL"} ${name}${ok || detail === "" ? "" : ` (${JSON.stringify(detail)})`}`,
	);
};

async function login(email: string) {
	const res = await fetch(`${API}/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, password: PASSWORD }),
	});
	const json = (await res.json()) as any;
	if (!json.token) throw new Error(`Login ${email}: ${JSON.stringify(json)}`);
	const request = async (method: string, path: string, body?: unknown) => {
		const r = await fetch(`${API}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${json.token}`,
				...(body ? { "Content-Type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
		return { status: r.status, json: (await r.json()) as any };
	};
	return { ...json, request };
}

/** Buka browser sebagai satu akun; kesalahan server/JS dikumpulkan */
async function openAs(browser: Browser, auth: any) {
	const context = await browser.newContext({
		viewport: { width: 1366, height: 900 },
	});
	await context.addInitScript((a) => {
		if (localStorage.getItem("auth-storage")) return;
		localStorage.setItem(
			"auth-storage",
			JSON.stringify({
				state: {
					user: a.user,
					token: a.token,
					fileToken: a.fileToken ?? null,
					isAuthenticated: true,
				},
				version: 0,
			}),
		);
	}, auth);
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	const errors: string[] = [];
	page.on("response", (r) => {
		if (r.url().startsWith(API) && r.status() >= 400) {
			errors.push(
				`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`,
			);
		}
	});
	page.on("pageerror", (e) => errors.push(`JS ${e.message.split("\n")[0]}`));
	return { page, errors, close: () => context.close() };
}

const browser = await chromium
	.launch({ channel: "chrome" })
	.catch(() => chromium.launch({ channel: "msedge" }));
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
		const openForm = () =>
			page.getByRole("button", { name: "Setor Video", exact: true }).click();
		await openForm();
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
		await page.getByRole("button", { name: "Edit Data ODS" }).click();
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
		await page.getByText("+ Tambah Catatan Baru").first().click();
		const panel = page
			.getByRole("tabpanel")
			.filter({ hasText: "Riwayat Catatan Orang Tua" })
			.last();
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
		await page
			.getByRole("button", { name: "Tandai Monitoring Selesai" })
			.first()
			.click();
		await page.getByText("Selesai (Terpenuhi)").first().waitFor();

		console.log("\n3. Review, ACC, dan progres");
		await page.getByRole("tab", { name: /Pra Magang/ }).click();
		await page.getByRole("button", { name: "Setujui Video Ini" }).click();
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

		sql(`
			update crm_data set is_monitoring_industry=true, is_vocab_complete=true,
				practice_attendance=true, is_ods_1_report=true, is_ods_2_report=true,
				is_ods_3_report=true, is_ods_4_report=true, is_ods_5_report=true,
				is_pramagang_report=true, is_tri_dharma=true where student_id=${sid};
		`);
		await page.reload();
		await page.getByText("Progres: 12/12").waitFor();
		check("panel menampilkan 12/12", true);
		const acc = await crm.request("POST", `/students/${sid}/crm/acc`);
		check("ACC diterima saat checklist lengkap", acc.status === 200, acc.json);

		await page.goto(`${WEB}/dashboard`);
		const listRow = page.getByRole("row").filter({ hasText: studentName });
		await listRow.first().waitFor();
		const rowText = (await listRow.first().innerText()).replace(/\s+/g, " ");
		check("dasbor CRM juga 12/12", rowText.includes("12/12"), rowText);
	}

	console.log("\n4. Presensi → CRM → Keputusan Akhir");
	sql(`
		update pmb_data set is_acc=true where student_id=${sid};
		insert into pmb_data(student_id,is_acc) select ${sid},true where not exists (select 1 from pmb_data where student_id=${sid});
		update finance_data set is_acc=true where student_id=${sid};
		insert into finance_data(student_id,is_acc) select ${sid},true where not exists (select 1 from finance_data where student_id=${sid});
		update academic_data set is_acc=true where student_id=${sid};
		insert into academic_data(student_id,is_acc) select ${sid},true where not exists (select 1 from academic_data where student_id=${sid});
		update internship_data set is_acc=true where student_id=${sid};
		insert into internship_data(student_id,is_acc) select ${sid},true where not exists (select 1 from internship_data where student_id=${sid});
	`);
	const decide = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision`,
		{
			evaluatorDecision: "layak_berangkat",
		},
	);
	check("layak berangkat diterima saat semua ACC", decide.status === 200);
	const approve = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision/director-approval`,
		{ isApproved: true },
	);
	check("persetujuan direktur diterima", approve.status === 200, approve.json);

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
	await staff.page.getByText("Progres: 12/12").waitFor();
	for (const id of ids.slice(0, 2)) {
		await crm.request("PATCH", `${presence}/${id}`, { status: "alpha" });
	}
	check(
		"koreksi presensi menurunkan angka dan mencabut ACC",
		progress() === "3/5 acc=false",
		progress(),
	);
	await staff.page.getByText("Progres: 11/12").waitFor();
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
	await director.page
		.getByRole("button", { name: "Cabut Persetujuan Direktur" })
		.first()
		.waitFor();
	check("persetujuan direktur masih bisa dicabut", true);
	check(
		"layar Keputusan Akhir tanpa error",
		director.errors.length === 0,
		director.errors,
	);
	await director.close();
	await admin.request(
		"PATCH",
		`/students/${sid}/final-decision/director-approval`,
		{
			isApproved: false,
		},
	);
	const again = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision/director-approval`,
		{ isApproved: true },
	);
	check(
		"persetujuan baru ditolak selama CRM belum ACC",
		again.status === 400 && again.json.message.includes("CRM"),
		again.json,
	);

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
		.getByRole("button", { name: "Manajemen Kehadiran" })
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

console.log(`\n${total - failed}/${total} lulus`);
process.exit(failed ? 1 : 0);
