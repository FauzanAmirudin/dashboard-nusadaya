/**
 * Skenario E2E Panel Magang lewat browser: prasyarat → checklist → ACC (siap
 * berangkat) → layak berangkat → pencabutan otomatis → real-time dan isian
 * yang belum disimpan → data pribadi per peran.
 * Dijalankan oleh `bash scripts/e2e/run.sh magang`.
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

// biome-ignore format: daftar kolom lebih mudah dibaca sebaris
const PRA_PASPOR = ["praPasporPasFoto", "praPasporKtm", "praPasporKtp", "praPasporKk", "praPasporAktaKelahiran", "praPasporSuratIzinOrtu", "praPasporSl21", "praPasporSkma", "praPasporRekomendasiDisdik", "praPasporKhs", "praPasporKrs", "praPasporTranskrip", "praPasporIjazah"];
// biome-ignore format: daftar kolom lebih mudah dibaca sebaris
const KEBERANGKATAN = ["passportReady", "interviewReady", "mouReady", "loaConfirmed", "contractReady", "suhanReady", "mcuReady", "visaReady", "ticketReady", "asesmenReady", "dokumentasiReady", "agenReady", "asuransiBtnBpjsReady", "asuransiPenempatanReady", "ahliWarisReady"];
const allTrue = (keys: string[]) =>
	Object.fromEntries(keys.map((key) => [key, true]));

const browser = await launchBrowser();
let current: Page | undefined;

try {
	const sid = Number(sql("select min(id) from students"));
	sql(`
		insert into users(username,email,password_hash,full_name,role)
			select 'e2e_admin','e2e-admin@contoh.test',password_hash,'Superadmin E2E','superadmin'
			from users where email='magang@nusadaya.ac.id';
		update students set student_status='aktif', destination_country='Taiwan' where id=${sid};
		insert into internship_data(student_id) values (${sid}) on conflict do nothing;
	`);
	const magang = await login("magang@nusadaya.ac.id");
	const admin = await login("e2e-admin@contoh.test");
	const dosen = await login("dosen@nusadaya.ac.id");
	const panelUrl = `${WEB}/dashboard/students/${sid}?tab=magang`;
	const accState = () =>
		sql(
			`select is_acc||'/'||status from internship_data where student_id=${sid}`,
		);

	console.log("\n1. Prasyarat dan checklist");
	const staff = await openAs(browser, magang);
	current = staff.page;
	await staff.page.goto(panelUrl);
	await staff.page.getByText("Prasyarat belum terpenuhi").first().waitFor();
	check("ACC terkunci selama prasyarat belum terpenuhi", true);

	const earlyInterview = await magang.request(
		"POST",
		`/students/${sid}/internship/interviews`,
		{ result: "menunggu" },
	);
	check(
		"wawancara ditolak sebelum prasyarat lengkap (K3)",
		earlyInterview.status === 400,
		earlyInterview.json,
	);

	// Prasyarat dari panel lain: ACC PMB, CRM, Akademik + registrasi & SPP 1
	sql(`
		insert into pmb_data(student_id) values (${sid}) on conflict do nothing;
		insert into crm_data(student_id) values (${sid}) on conflict do nothing;
		insert into academic_data(student_id) values (${sid}) on conflict do nothing;
		insert into finance_data(student_id) values (${sid}) on conflict do nothing;
		update pmb_data set is_acc=true where student_id=${sid};
		update crm_data set is_acc=true where student_id=${sid};
		update academic_data set is_acc=true where student_id=${sid};
		update finance_data set is_acc=true, registrasi_status=true,
			mandiri_semester_status=true where student_id=${sid};
	`);
	const filled = await magang.request("PATCH", `/students/${sid}/internship`, {
		...allTrue(PRA_PASPOR),
		...allTrue(KEBERANGKATAN),
	});
	check("isian checklist tersimpan", filled.status === 200, filled.json);
	const forged = await magang.request("PATCH", `/students/${sid}/internship`, {
		isAcc: true,
	});
	check("ACC tidak bisa dipalsukan lewat PATCH", forged.status === 400);

	console.log("\n2. ACC siap berangkat");
	await staff.page.reload();
	const accButton = staff.page.getByRole("button", { name: "Beri ACC Magang" });
	await accButton.waitFor();
	// Prasyarat dimuat bersamaan dengan data Magang: tunggu sampai tombol aktif
	let accEnabled = false;
	for (let i = 0; i < 20 && !accEnabled; i++) {
		accEnabled = await accButton.isEnabled();
		if (!accEnabled) await staff.page.waitForTimeout(500);
	}
	check("tombol ACC aktif walau berkas kepulangan belum ada", accEnabled);
	await staff.page
		.getByText(/Berkas kepulangan 0\/3/)
		.first()
		.waitFor();
	check("berkas kepulangan tampil sebagai info, bukan syarat", true);
	await accButton.click();
	await staff.page.getByText("Sudah ACC").first().waitFor();
	check("ACC tersimpan", accState() === "true/ACC", accState());

	const decide = await admin.request(
		"PATCH",
		`/students/${sid}/final-decision`,
		{ evaluatorDecision: "layak_berangkat" },
	);
	check(
		"Keputusan Akhir tidak lagi tertahan oleh Magang",
		decide.status === 200,
		decide.json,
	);

	console.log("\n3. Real-time dan pencabutan otomatis");
	await staff.page.getByRole("tab", { name: /Penempatan/ }).click();
	const city = staff.page.locator("#f-destinationCity");
	await city.fill("Taichung (belum disimpan)");
	// Fokus pindah dari kotak teks: penundaan "sedang mengetik" tidak lagi berlaku
	await staff.page.locator("h1, h2, h3").first().click();
	const other = await magang.request("PATCH", `/students/${sid}/internship`, {
		visaReady: false,
	});
	check(
		"membatalkan visa mencabut ACC",
		other.json.accRevoked === true && accState() === "false/PROSES",
		accState(),
	);
	await staff.page.waitForTimeout(4000);
	check(
		"isian yang belum disimpan tidak tertimpa pembaruan real-time",
		(await city.inputValue()) === "Taichung (belum disimpan)",
		await city.inputValue(),
	);
	await staff.page.getByRole("button", { name: "Simpan Perubahan" }).click();
	await staff.page
		.getByText("Detail penempatan berhasil disimpan")
		.first()
		.waitFor();
	check(
		"isian kota tersimpan",
		sql(
			`select destination_city from internship_data where student_id=${sid}`,
		) === "Taichung (belum disimpan)",
	);
	await staff.page
		.getByText("Sudah ACC")
		.first()
		.waitFor({ state: "detached" });
	check(
		"setelah disimpan, layar memuat perubahan staf lain (ACC hilang)",
		true,
	);
	check("layar Magang tanpa error", staff.errors.length === 0, staff.errors);
	await staff.close();

	console.log("\n4. Data pribadi dan berkas per peran");
	await magang.request("PATCH", `/students/${sid}/internship`, {
		ahliWarisNik: "3201000000000001",
		passportNo: "X1234567",
	});
	const seen = (await dosen.request("GET", `/students/${sid}/internship`)).json
		.data;
	check(
		"dosen tidak menerima NIK ahli waris dan nomor paspor",
		seen.ahliWarisNik === null && seen.passportNo === null,
	);
	const form = new FormData();
	form.append("documentKey", "visa");
	form.append(
		"file",
		new File(["%PDF-1.4 uji"], "visa.pdf", { type: "application/pdf" }),
	);
	const upload = await fetch(`${API}/students/${sid}/magang/documents`, {
		method: "POST",
		headers: { Authorization: `Bearer ${dosen.token}` },
		body: form,
	});
	check("dosen tidak bisa mengunggah berkas Magang", upload.status === 403);

	console.log("\n5. Prasyarat panel lain batal");
	const crm = await login("crm@nusadaya.ac.id");
	await magang.request("PATCH", `/students/${sid}/internship`, {
		visaReady: true,
	});
	const regrant = await magang.request(
		"POST",
		`/students/${sid}/internship/acc`,
	);
	check("ACC Magang diberikan lagi", accState() === "true/ACC", regrant.json);
	// "Layak Berangkat" (langkah 2) kini sekaligus persetujuan Direktur, jadi
	// ACC panel hanya bisa dibuka Superadmin
	const crmBlocked = await crm.request("DELETE", `/students/${sid}/crm/acc`);
	check(
		"setelah disetujui Direktur, tim CRM tidak bisa membuka ACC",
		crmBlocked.status === 403,
		crmBlocked.status,
	);
	const cancelCrm = await admin.request("DELETE", `/students/${sid}/crm/acc`);
	check(
		"ACC CRM dibatalkan Superadmin → ACC Magang ikut dicabut",
		cancelCrm.status === 200 && accState().startsWith("false/"),
		accState(),
	);
	const reason = sql(
		`select summary from audit_logs where student_id=${sid} and action='INTERNSHIP_ACC_REVOKED' order by id desc limit 1`,
	);
	check(
		"alasan pencabutan menyebut ACC CRM",
		reason.includes("ACC CRM"),
		reason,
	);
	const progress = await admin.request("GET", `/students/${sid}/progress`);
	const magangPanel = progress.json.data.panels.find(
		(p: { id: string }) => p.id === "magang",
	);
	check(
		"status akhir memakai syarat ACC yang sama (Taiwan: 28 butir)",
		magangPanel?.total === 28 && magangPanel?.completed === 28,
		magangPanel,
	);

	console.log("\n6. Termin agensi: dicatat Finance (catatan = verifikasi)");
	const blocked = await magang.request("PATCH", `/students/${sid}/internship`, {
		agenDpPaid: true,
	});
	check(
		"Magang tidak bisa mengisi termin agensi",
		blocked.status === 403,
		blocked.status,
	);
	const finance = await openAs(browser, await login("finance@nusadaya.ac.id"));
	current = finance.page;
	await finance.page.goto(`${WEB}/dashboard/students/${sid}?tab=finance`);
	const agency = finance.page.locator("section", {
		hasText: "Pembayaran ke Agensi Mitra",
	});
	await agency.waitFor();
	// Buku transaksi (PR #4): isi total biaya agensi, lalu catat pembayaran + bukti
	await finance.page.locator("#agency-total").fill("10000000");
	await agency.getByRole("button", { name: "Simpan Total" }).click();
	await finance.page.getByText("Total biaya agensi disimpan").first().waitFor();
	// Pembayaran pertama: formulirnya langsung terbuka tanpa tombol "Catat pembayaran"
	await finance.page.locator("#agency-nominal").waitFor();
	await finance.page.locator("#agency-nominal").fill("5000000");
	await finance.page.locator("#agency-date").fill("2026-11-01");
	await finance.page.locator("#agency-proof").setInputFiles({
		name: "bukti-dp-agensi.pdf",
		mimeType: "application/pdf",
		buffer: Buffer.from("%PDF-1.4 uji e2e"),
	});
	await agency
		.getByRole("button", { name: "Catat Pembayaran", exact: true })
		.click();
	await finance.page.getByText("Pembayaran dicatat").first().waitFor();
	const recordedBy = sql(
		`select u.role from agency_payments a join users u on u.id=a.created_by where a.student_id=${sid}`,
	);
	check(
		"pembayaran tercatat atas nama Finance",
		recordedBy === "finance",
		recordedBy,
	);
	const dpPaid = sql(
		`select agen_dp_paid from internship_data where student_id=${sid}`,
	);
	check(
		"status DP agensi ikut terisi dari buku transaksi",
		dpPaid === "t",
		dpPaid,
	);
	check(
		"layar Finance tanpa error",
		finance.errors.length === 0,
		finance.errors,
	);
	await finance.close();

	const actions = sql(
		`select string_agg(distinct action, ',') from audit_logs where student_id=${sid}`,
	);
	// biome-ignore format: daftar aksi
	const expected = ["INTERNSHIP_DATA_UPDATED", "INTERNSHIP_ACC_GRANTED", "INTERNSHIP_ACC_REVOKED", "AGENCY_TOTAL_UPDATED", "AGENCY_PAYMENT_RECORDED"];
	const missing = expected.filter((a) => !actions.split(",").includes(a));
	check(
		"seluruh langkah tercatat di audit trail",
		missing.length === 0,
		missing,
	);
	const leaked = sql(
		`select count(*) from audit_logs where student_id=${sid} and after_data::text like '%3201000000000001%'`,
	);
	check("NIK tidak tersimpan utuh di audit", leaked === "0", leaked);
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
