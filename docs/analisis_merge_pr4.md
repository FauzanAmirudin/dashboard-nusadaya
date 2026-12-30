# Analisis Merge PR #4 ke `main`

PR #4 `feat/panel-akademik-mahasiswa-update` (Kizker), head `a8e9e16`, 3 commit:

- `1b46064` feat(api): selaraskan akademik, CRM, finance, magang, portal mahasiswa
- `c03fadd` feat(web): perbarui panel divisi, portal mahasiswa, dokumen cetak
- `a8e9e16` test: tambah dan perbarui tes API serta web

Dianalisis 30 Des 2026 terhadap `main` = `72fd3ac`. Simulasi merge dijalankan di worktree terpisah; `main` belum diubah.

## 1. Akar masalah

1. **Titik cabang PR = `5789202`.** Itu head akademik yang kemarin kita gabungkan. Semua pekerjaan `main` sesudahnya tidak ada di PR, yaitu:
   - audit trail, realtime, `authFetch`, perbaikan PMB, CRM Tahap 1–5, Magang Tahap 1–4;
   - hasil merge M1–M6.

   Ukuran perubahan sejak `5789202`: PR 233 file (+27.633 / −29.560), `main` 221 file (+29.956 / −5.688).
2. **PR memecah file besar menjadi modul kecil.** Perubahan `main` di dalam blok yang dipindah tampil sebagai konflik di file lama. Kalau diselesaikan dengan "ambil versi PR", perbaikan `main` hilang tanpa terlihat.

   | File lama | Modul baru di PR |
   |---|---|
   | `mahasiswa.ts` | `mahasiswa-crm.ts`, `mahasiswa-panel.ts` |
   | `student/crm.ts` | `crm-acc.ts`, `crm-documents.ts`, `crm-kehadiran.ts` |
   | `student/finance.ts` | `agency-payments.ts`, `finance-semesters.ts`, `rumah-juang.ts` |
   | halaman web besar | `_components/*`, `evaluasi/*`, `fee/*`, `final-decision/*` |
3. **Modul baru PR disalin dari kode `5789202`.** Karena itu modul-modul tersebut belum memakai:
   - `recordGraduationStatusAudit`, `recordFileAudit`, `withCrmRow`, `reconcileCrmStatus`, `validateCrmPatch`;
   - `useRealtime`, `authFetch`, `sanitizeHtml`.

Hasil simulasi: **41 file konflik, 136 blok.** Rinciannya:
- 37 file konflik isi;
- 1 file ditambahkan di kedua sisi (`lib/crm-checklist.ts`);
- 2 file dihapus PR tetapi diubah `main` (`lib/crm-pembiasaan.ts`, `panels/crm/TabKehadiran.tsx`);
- 1 file dihapus `main` tetapi diubah PR (`student/director-approval.ts`).

## 2. Prinsip penyelesaian

Mengikuti catatan di PR:
- tampilan dan alur panel memakai versi PR;
- perbaikan keamanan, audit, realtime, dan aturan ACC dari `main` dipertahankan.

Dalam praktiknya:

- **Ambil struktur dan modul PR**, lalu porting perbaikan `main` ke modul baru tempat kode itu sekarang berada.
- **Tidak ada fitur yang hilang dari kedua sisi.** Satu-satunya pengecualian adalah keputusan D1 di bawah.
- Setiap route tulis di modul baru PR wajib mencatat audit, dengan pola yang sama seperti `main`.

## 3. Keputusan

### D1 — Syarat "Kehadiran & Pembiasaan ≥ 80%" untuk ACC CRM (PERLU KEPUTUSAN)

PR **sengaja menghapus** syarat ini:
- `crm-pembiasaan.ts`, tab Kehadiran CRM, validasi `PEMBIASAAN_NOT_ELIGIBLE`, dan butir checklist `practiceAttendance` dihapus;
- tidak ada lagi bagian yang mengisi `practiceAttendance`.

Syarat ini sudah ada di cabang akademik sebelumnya (`5789202`), lalu diperkuat di `main`:
- pencabutan otomatis bila kehadiran turun, dengan notifikasi (M3);
- Baris Pagi dikeluarkan dari perhitungan (M2).

Catatan PR justru meminta "aturan ACC CRM yang sudah ada di main" dipertahankan, jadi kedua sinyal bertentangan.

| Opsi | Akibat |
|---|---|
| A. Ikuti PR (hapus syarat) | Checklist CRM 16 butir. Yang harus dibuang juga: `revokePracticeApprovalIfDropped`, notifikasi M3 CRM, dan tes terkait. |
| B. Pertahankan syarat (rekomendasi, sesuai "tanpa mengurangi fungsi") | Checklist CRM 17 butir (16 PR + Kehadiran & Pembiasaan). Tab Kehadiran CRM dipasang kembali di `CrmPanel` versi PR. `crm-kehadiran.ts` dibersihkan dari Baris Pagi. |

Sebaiknya dikonfirmasi ke Kizker.

### D2 — Keputusan akhir satu langkah (ikut PR)

Alurnya:
- "Layak Berangkat" sekaligus menjadi persetujuan Direktur;
- pilihan keputusan hanya `layak_berangkat` atau `remedial`;
- alasan wajib diisi untuk Remedial;
- SK dikosongkan bila status batal.

Yang dipertahankan dari `main`:
- audit `recordGraduationStatusAudit` (bukan `insert(auditLogs)` mentah);
- kode error `PANEL_ACC_REQUIRED`.

`panelsWithoutAcc` diganti `divisiBelumAcc` dari PR, karena isinya sama.

### D3 — `director-approval.ts` (dihapus, isi dipindah)

Di `main`, route `PATCH /:id/final-decision/director-approval` sudah ada di `final-decision.ts`, lengkap dengan audit. Penyelesaiannya:
- file `director-approval.ts` tetap dihapus;
- `.use(directorApprovalRoutes)` dibuang dari `documents.ts` supaya route tidak terdaftar dua kali;
- perbaikan PR dipindah ke `final-decision.ts`: role `evaluator` boleh menyetujui, dan memakai `divisiBelumAcc`.

### D4 — Pembayaran agensi: buku transaksi PR menggantikan termin M6

PR membuat:
- tabel `agency_payments`, `agenTotalNominal`, dan `useAgencyLedger`;
- aturan: pembayaran baru dihitung bila ada bukti.

Prinsipnya sama dengan M6: hanya Finance yang mencatat, dan Magang tetap ditolak (403; PR juga menambahkan `agenTotalNominal` ke daftar tolak). Penyelesaiannya:
- pakai buku transaksi PR;
- route `PATCH /finance/agency-payments` dari `main` dibuang, karena web PR tidak memakainya lagi;
- semua route buku transaksi (`PUT` total, `POST` pembayaran, `DELETE` pembayaran) wajib mencatat audit `AGENCY_PAYMENT_RECORDED`/`DELETED`;
- kolom `agen*VerifiedAt/By` dibiarkan sebagai kolom lama; `syncAgencyFlags` bisa mengisinya dari `createdBy` supaya tampilan lama tetap benar;
- tes M6 di `magang_tahap34` ditulis ulang ke buku transaksi.

### D5 — ODS 10 sesi dan checklist CRM 16 butir (ikut PR)

`crm-checklist.ts` digabung:
- dari PR: daftar butir, `key`, `ODS_TOTAL`, `countOdsDone`, `canTakePraMagang`, `praMagangMaxEnd`, `allOdsReportsUploaded`;
- dari `main`: `reconcileCrmStatus` (cabut ACC otomatis dan audit) serta field `missing`.

Kedua nama field dipertahankan (`completed`/`completedCount`, `total`/`totalChecks`, `isComplete`/`isAllChecksDone`) supaya pemanggil di kedua sisi tidak rusak.

Urutan parameter `crmStatusFor` disamakan. `main` memakai `(isAcc, completed, total)`, PR memakai `(completed, total, isAcc)`; tsc akan menangkap pemanggil yang salah urutan.

## 4. Rincian per file (41)

Keterangan: **M** = isi `main` yang wajib dipertahankan, **P** = isi PR, **S** = solusi.

### API — CRM
| File | Isi | Solusi |
|---|---|---|
| `lib/crm-checklist.ts` (AA) | M: 12 butir, `reconcileCrmStatus`, `missing`. P: 16 butir (ODS 10), helper pra-magang. | S: gabung sesuai D5, plus butir Pembiasaan bila D1 = B. |
| `lib/crm-pembiasaan.ts` (UD) | M: 3 kelompok (tanpa Baris). P: dihapus. | S: tergantung D1 (B = pertahankan versi `main`, A = hapus). |
| `routes/student/crm.ts` (16 blok) | M: `withCrmRow` (kunci baris dan audit), `validateCrmPatch` (`CRM_FIELD_INVALID`), audit `CRM_ODS_UPDATED`/`CRM_DATA_UPDATED`/`CRM_VOCAB_DECIDED`/`CRM_VIDEO_REVIEWED`, `cancelCrmAcc` + `beforeAccRevoke`. P: blok ACC (#15) pindah ke `crm-acc.ts`, dokumen dan verifikasi (#15, #16) ke `crm-documents.ts`, kehadiran (#5) ke `crm-kehadiran.ts`; PATCH tidak lagi menerima flag monitoring. | S: ambil kerangka PR. Porting dari `main` ke modul barunya: ke `crm-acc.ts` audit `CRM_ACC_GRANTED`, `reconcileCrmStatus`, dan pesan `missing`; ke `crm-documents.ts` audit `DOCUMENT_VERIFIED` dan `withCrmRow`; tetap di `crm.ts` `validateCrmPatch` dan `withCrmRow`. Gabungkan PATCH: whitelist `main` plus penghapusan flag monitoring dari PR. |
| `routes/student/crm-kehadiran.ts` (baru, tanpa konflik) | P: masih memuat Baris Pagi (`attendanceBaris*`, `barisRate`). | S: hapus Baris Pagi (M2), sama seperti di `main`. |
| `routes/attendance-helpers.ts` | M: `notifyStudent` (M3). P: `pilihPercobaanTerbaik`. | S: pakai kedua import dan kedua logika. |
| `routes/student/pa.ts` | M: sinkron vocab inline dihapus, diganti helper yang mencatat audit `CRM_VOCAB_SYNCED`. P: mengubah sedikit blok lama. | S: pakai versi `main`; cek apakah perubahan kecil PR perlu dipindah ke helper. |

### API — Portal mahasiswa
| File | Isi | Solusi |
|---|---|---|
| `routes/mahasiswa.ts` (7 blok, 3.159 baris) | M: route CRM portal memakai `withCrmRow` dan audit `CRM_VIDEO_SUBMITTED`/`CRM_VIDEO_DELETED`/`CRM_TRI_DHARMA_*`, menolak video bulan yang belum dimulai, invalidasi cache, `computeCrmChecklist`, `ahliWarisPhone`. P: `GET /panel/:panelKey` pindah ke `mahasiswa-panel.ts`, route CRM ke `mahasiswa-crm.ts`. | S: kerangka PR. Porting ke `mahasiswa-crm.ts`: `withCrmRow` dan audit di 5 route tulis, plus validasi bulan. Porting ke `mahasiswa-panel.ts`: checklist dari `main`. |
| `routes/mahasiswa-panel.ts` (baru) | P: memakai `ahliWarisKontak`, kolom yang diganti di M1. | S: ganti ke `ahliWarisPhone` dan tambahkan kolom M1 (NIK, alamat, bank, rekening, atas nama); kalau tidak, akan muncul error tipe. |

### API — Keputusan akhir, status, dokumen
| File | Isi | Solusi |
|---|---|---|
| `routes/student/final-decision.ts` | M: audit terstruktur, `PANEL_ACC_REQUIRED`, route director-approval (#5). P: alur satu langkah, `saringCatatanRahasia`, ceklis Taiwan, nilai terbaik untuk ACC Dosen. | S: sesuai D2 dan D3; seluruh tambahan PR diambil. |
| `routes/student/director-approval.ts` (DU) | — | S: tetap dihapus (D3). |
| `routes/student/status.ts` | Kedua sisi memakai satu sumber checklist. | S: pakai versi `main` (`getInternshipChecks`), disesuaikan dengan API `crm-checklist` hasil gabungan. |
| `routes/student/documents.ts` | M: `recordFileAudit`, `withCrmRow`. P: `ODS_TOTAL`, `.use(directorApprovalRoutes)`. | S: keduanya dipakai, kecuali mount director-approval yang dibuang. |
| `routes/student/core.ts` | M: pemeriksaan 401/403 (mahasiswa ditolak) dan perubahan besar CRUD. P: parameter `user`, sinkron `student-sync`. | S: gabung per blok; pemeriksaan akses `main` wajib tetap ada. |

### API — Finance, PMB, Magang, Akademik
| File | Isi | Solusi |
|---|---|---|
| `routes/student/finance.ts` | M: `PATCH /finance/agency-payments` (M6) dan `finance-limits`. P: kode pindah ke modul baru. | S: sesuai D4; `finance-limits` tetap ada (pemakaiannya tidak bentrok). |
| `routes/student/agency-payments.ts`, `rumah-juang.ts`, `finance-master.ts` (baru) | P: belum mencatat audit. | S: tambahkan audit pada setiap route tulis. |
| `routes/student/pmb.ts` | M: `PATCH /pmb/checklist` (`applyPmbChecklist`), `GET /pmb/checklist-history`, audit `RUMAH_JUANG_UPDATED`. P: `PATCH /pmb/rumah-juang` dihapus, diganti `rumah-juang.ts`. | S: route checklist dan riwayat dari `main` **wajib tetap**. `PATCH /pmb/rumah-juang` boleh dibuang karena web PR tidak memakainya lagi. |
| `routes/student/internship.ts` | M: `PATCH /internship/schedule` dihapus (celah di luar kunci baris dan audit). P: mengubah route itu dan berhenti menyalin `agenPeminatan` ke `subProgram`. | S: route tetap dihapus. Aturan `subProgram` dari PR diterapkan di PATCH `main`, dan `agenTotalNominal` ditambahkan ke daftar kolom milik server. |
| `db/schema/internship.ts` | M: kolom M1 dan `agen*Verified*`. P: `agenTotalNominal`. | S: pakai keduanya. |
| `lib/magang-sync.ts` | M: dipindah ke `internship-rules.ts`, dan rincian `praPaspor`/`dokumen` sudah ada. P: menambah rincian yang sama. | S: pakai versi `main`. |
| `modules/academic/grade-calculation.service.ts` | M: loop hybrid (yang belum dinilai dilewati, bobot tersimpan didahulukan). P: `pilihPercobaanTerbaik` (MK ulang dihitung sekali). | S: pakai loop `main`, lalu jalankan `pilihPercobaanTerbaik` sebelum menjumlah SKS dan IPK. |
| `routes/student/academic.ts` | M: `context.user` untuk audit. P: role akademik wajib. | S: keduanya dipakai. |

### Web
| File | Solusi |
|---|---|
| `students/page.tsx`, `students/[id]/page.tsx`, `profile/page.tsx` | Ambil komponen pecahan PR (`SuperadminStudentsView`, `DivisionStudentsView`, `profile/_components/*`, `StudentHeader`). Porting `useRealtime`, `authFetch`, `toast.error`, dan isian M1 ke komponen barunya. |
| `transkrip/page.tsx` | Tampilan cetak dari PR (`DokumenAkademik`). Pertahankan alur nilai hybrid `main` dan penanganan error. |
| `EvaluasiFinalisasiDashboard.tsx`, `FinalDecisionPanel.tsx` | Ambil pecahan PR (`evaluasi/*`, `final-decision/*`). Porting `useRealtime`, dialog konfirmasi, `toast.error`, dan alasan ACC. |
| `CrmPanel.tsx`, `crm/TabOds.tsx`, `TabHafalan.tsx`, `TabPraMagang.tsx`, `StudentProgressReportSheet.tsx` | Tampilan PR (ODS 10, `CrmAccSummary`, `OdsTriDharma`, `PraMagangVideoReview`). Porting `useRealtime`, `authFetch`, `canEdit` (hanya baca untuk non-CRM), dan `toast.error`. Bila D1 = B, pasang kembali tab Kehadiran. |
| `crm/TabMonitoring.tsx` | **Keamanan:** versi PR merender `log.logText` mentah (XSS). `sanitizeHtml` dari `main` **wajib** dipertahankan. |
| `crm/TabKehadiran.tsx` (UD) | Tergantung D1. |
| `finance/TabFeeSharing.tsx`, `FinancePanel.tsx`, `WaitingListSection.tsx` | Pecahan PR (`fee/*`, bukti waiting list). Porting `useRealtime`. |
| `layout/Sidebar.tsx`, `ui/DocumentUpload.tsx` | Gabungan kecil: menu baru PR (rekening), plus `refreshKey` dan `className` dari `main`. |

### Tes (6 file konflik)
- `panel-logic.test.ts`: angka CRM mengikuti D5 dan D1.
- `magang_prasyarat_wawancara_agensi`, `fin02_e2e_simulation`, `e2e_findings_fixes`, `academic_period_curriculum_krs`: gabung per blok, dengan fixture `main` (data uji mandiri) dan aturan PR.

## 5. Masalah tersembunyi di luar konflik

Bagian ini tidak akan terlihat saat menyelesaikan konflik, jadi wajib dicek terpisah.

1. `crm-kehadiran.ts` memunculkan lagi Baris Pagi.
2. `mahasiswa-panel.ts` memakai `ahliWarisKontak`.
3. Modul baru PR tanpa audit: `crm-acc`, `crm-documents`, `mahasiswa-crm`, `agency-payments`, `rumah-juang`, `finance-master`, `finance-semesters`.
4. XSS di `TabMonitoring` versi PR.
5. Migrasi PR (`runKolomPanelSteps`) dipanggil di awal `ensureDatabaseSchema` dan memakai `IF NOT EXISTS`, jadi aman bersama migrasi M1. Kolom `ahli_waris_kontak` ikut dibuat ulang bila belum ada; itu tidak berbahaya.
6. Polling: file yang tidak diubah PR (misalnya `TabNilaiKhs`) tetap memakai realtime versi `main`.
7. OTP lupa sandi (M5) tidak muncul kembali.

## 6. Tes yang perlu diperbarui sesudah merge

- Tes CRM `main` (`crm_tahap1/2/5`, `crm_hapus_menunggu`, skenario E2E CRM "Progres: 12/12") berubah ke 16 atau 17 butir.
- Tes M6 `magang_tahap34` dan backup diganti ke buku transaksi agensi.
- `final-decision`: keputusan `menunggu`/`interview` tidak berlaku lagi (D2).
- E2E Magang: langkah 6 (pembayaran agensi) memakai buku transaksi.
- Tes baru PR (19 file API dan 8 web) memakai fixture mandiri (`mahasiswa-uji.ts`, angkatan 99), jadi bisa dijalankan di lingkungan uji terisolasi.

## 7. Uji kehilangan: bila konflik diselesaikan dengan "pilih versi PR"

Dicek ulang 30 Des: `main` = `72fd3ac` dan PR = `a8e9e16`, keduanya masih versi terbaru. Simulasi memakai `merge -X theirs`, yaitu versi PR dipilih hanya di blok yang bentrok. Hasilnya dibandingkan dengan `main` lewat empat cara: inventaris route, penanda fitur, typecheck, dan `grep`.

- **Kode rusak:** syntax error di `documents.ts`, `grade-calculation.service.ts`, dan `crm.ts`, sehingga API tidak bisa jalan.
- **Route hilang:**
  - `PATCH /pmb/checklist` dan `GET /pmb/checklist-history`. `TabChecklist` PMB (tidak diubah PR) masih memanggilnya, jadi centang checklist PMB rusak.
  - `PATCH /finance/agency-payments` dan `PATCH /pmb/rumah-juang` memang sengaja diganti PR (D4, Rumah Juang).
- **Audit hilang:** `CRM_ACC_GRANTED`, `CRM_ACC_REVOKED`, `CRM_DATA_UPDATED`, `CRM_ODS_UPDATED`, `CRM_VIDEO_SUBMITTED`, `CRM_TRI_DHARMA_SUBMITTED`, `CRM_VOCAB_DECIDED`, `AGENCY_PAYMENT_RECORDED`, `RUMAH_JUANG_UPDATED`. `recordGraduationStatusAudit` turun dari 38 menjadi 31 pemakaian.
- **Pengaman hilang:**
  - `validateCrmPatch` (2 → 0), sehingga form CRM bisa menimpa `isAcc`/status;
  - `withCrmRow` (24 → 12), kunci baris saat dua orang menyimpan bersamaan;
  - XSS di `TabMonitoring` kembali.
- **Realtime:** `useRealtime` turun dari 56 menjadi 43 pemakaian, jadi 13 tempat tidak lagi diperbarui otomatis.
- **Fitur lain:**
  - review ODS ("Perlu revisi" + catatan): route-nya tersisa di API, tetapi tombolnya hilang dari `TabOds`;
  - Baris Pagi muncul lagi (8 rujukan di `crm-kehadiran.ts`);
  - `ahliWarisKontak` di `mahasiswa-panel.ts`;
  - syarat Pembiasaan (D1) hilang.

Bila file PR diambil utuh (lebih buruk lagi), ikut hilang juga:
- `afterStudentCreated` (invalidasi cache dan realtime setelah daftar lewat formulir);
- `MANUAL_ATTENDANCE_PAIRS` (rekap kehadiran manual khusus Akademik);
- kolom ahli waris M1;
- audit Akademik, PMB, Finance, dan Magang.

Kesimpulan: semua butir di atas wajib dipertahankan atau diporting sesuai bagian 3–5. Setelah merge, inventaris yang sama dijalankan ulang; target hasilnya tidak ada penanda `main` yang berkurang, kecuali yang memang diganti PR (D2, D4, dan D1 bila dipilih A).

## 7a. Keputusan final (dikonfirmasi pengguna, kecuali butir 6: Baris Pagi mengikuti PR)

1. **Syarat Kehadiran & Pembiasaan (D1): opsi C2.** Bawaannya tidak wajib untuk ACC CRM (mengikuti PR). Superadmin bisa mewajibkannya lewat Pengaturan (aturan `main`). Tab Kehadiran CRM, notifikasi, dan audit tetap ada. Bila syarat dinyalakan, ACC yang sudah ada tidak dicabut massal.
2. **Keputusan akhir (D2):** alur satu langkah dari PR. Audit dan syarat ACC 5 divisi dari `main` tetap berlaku.
3. **Pembayaran agensi (D4):** buku transaksi PR menggantikan centang per termin. Data lama tidak dihapus, dan audit ditambahkan.
4. **Rumah Juang:** route baru PR (penempatan oleh CRM, keputusan oleh Finance), ditambah audit.
5. **ODS 10 sesi:** ACC CRM yang sudah ada tidak dicabut otomatis. Daftar mahasiswa ACC yang ODS-nya belum 10 diserahkan ke tim CRM.
6. **Tetap dari `main`:**
   - Baris Pagi dihapus;
   - kolom ahli waris M1;
   - route jadwal magang dihapus;
   - review ODS, rekap PDF orang tua, checklist PMB;
   - realtime, `authFetch`, sanitasi XSS;
   - `validateCrmPatch` dan `withCrmRow`;
   - seluruh audit trail.
7. **Tampilan:** mengikuti PR.
8. **Proses:** branch `merge/pr4-ke-main` dan tag `backup/main-sebelum-pr4`. Tidak ada push sebelum diminta, dan Kizker diminta me-review.

## 8. Rencana eksekusi

1. Tag cadangan `backup/main-sebelum-pr4`. Merge di branch `merge/pr4-ke-main`.
2. Selesaikan konflik per domain dengan urutan API dulu: `crm-checklist`, CRM, portal, final-decision dan status, finance, PMB, magang, akademik. Setelah itu web, lalu tes.
3. Porting audit dan keamanan ke modul baru PR (bagian 5).
4. Verifikasi:
   - tsc API dan web;
   - Biome;
   - tes web;
   - tes API penuh di container terisolasi;
   - E2E CRM dan Magang;
   - build image web.

   Semua kegagalan dibandingkan dengan baseline PR asli dan `main` asli.
5. Commit merge, push branch, fast-forward `main`, lalu minta review Kizker.

## 9. Hasil pelaksanaan (branch `merge/pr4-ke-main`, belum di-commit)

Konfirmasi pengguna: "6. baris pagi ikuti yang ada di pr / sisanya mengikuti saran anda".

### Perubahan desain dibanding 7a

- **Baris Pagi mengikuti PR:**
  - data, selfie, agregasi kehadiran, dan monitoring tetap ada (`attendance-helpers.ts`, `attendance.ts` dengan bobot 25%, `crm-kehadiran.ts`, serta seed checkpoint `baris_pagi`);
  - tidak ada halaman atau tab UI khusus Baris Pagi, sama seperti di PR.
- **C2: aturan ACC CRM di Pengaturan.**
  - Disimpan di tabel `app_settings`, kunci `crm_rules` = `{ pembiasaanWajib }`. Bawaannya `false`, sehingga checklist CRM berisi 16 butir.
  - `crm_data.acc_checklist_keys` menyimpan daftar syarat saat ACC diberikan. Pencabutan otomatis hanya terjadi bila salah satu syarat dalam daftar itu turun.
  - Akibatnya, menyalakan aturan tidak mencabut ACC lama. ACC lama yang tidak punya daftar syarat memakai 11 syarat lama, tanpa pembiasaan.
  - Halaman superadmin: **Pengaturan → Aturan ACC CRM** (`/dashboard/settings/aturan-crm`). API: `GET/PUT /settings/crm-rules`. Setiap perubahan dicatat di audit dan disebar lewat realtime topik `settings`.
  - Web memakai aturan yang sama lewat `useCrmRules()` di Panel CRM, Dashboard CRM, Data Mahasiswa, Evaluasi & Finalisasi, dan Dashboard Eksekutif. Tab Kehadiran CRM dipasang kembali.
- **Monitoring Orang Tua/Industri otomatis** dari catatan komunikasi aktif (`orang_tua_*` / `industri_*`):
  - PATCH manual untuk kedua tanda ini diabaikan;
  - ACC CRM ditolak dengan kode `CRM_MONITORING_NOTES` bila catatannya belum ada.

### Fungsi `main` yang dipasang ulang di modul PR

| Area | Yang dipasang ulang |
|---|---|
| Tab Monitoring CRM | sanitasi HTML catatan (XSS), URL berkas via `getFileUrl` (tanpa token di URL), kartu Catatan Kasus |
| Tab ODS | status review per sesi, catatan revisi, dialog **Minta Revisi** (`POST /crm/review-ods`) |
| Tab Hafalan | keterangan dispensasi manual CRM (`vocabOverrideBy`) |
| Video Pra-Magang | rekap video bulanan (`MonthlyVideoRecap`) |
| Keputusan Final | realtime, pesan error dari server, unggah SK via `authFetch`, peringatan **"Keputusan perlu ditinjau ulang"** bila ACC divisi dicabut setelah keputusan dibuat (M3), dokumen Taiwan LOA & Suhan (kunci lama `taiwan_suhhan` tetap terbaca) |
| Fee Sharing | realtime, nominal yang ditolak server dikembalikan |
| Profil mahasiswa | realtime, simpan hanya field yang berubah (`changedPayload`), `authFetch` |
| Transkrip | tampilan cetak PR (`DokumenAkademik`), kembali ke Panel Magang/Akademik sesuai `?from=`, `autoPrint`, hanya MK yang sudah dinilai, ekspor CSV |
| Data Mahasiswa & Evaluasi | progres CRM/Magang memakai logika bersama (`calculateCrmChecklist`, `getInternshipProgress`), bukan hitungan tetap 10/6 |
| API | peran Akademik untuk `calculate-grades`, catatan rahasia keputusan disaring, semua audit trail `main` |

**Tidak dipasang ulang:** QR code verifikasi di transkrip. Tautannya menuju halaman dashboard yang butuh login, jadi tidak berfungsi sebagai verifikasi publik.

### Inventaris

- **Route API:**
  - semua route `main` ada, kecuali 2 yang memang diganti PR: `PATCH /:id/finance/agency-payments` (diganti buku transaksi `/finance/agency-ledger/*`) dan `PATCH /:id/pmb/rumah-juang` (diganti `/rumah-juang/penempatan` dan `/rumah-juang/keputusan`);
  - semua route PR ada, kecuali `PATCH /:id/internship/schedule` (dihapus di `main`) dan `DELETE /:id/crm/documents/:docId`. Fungsi DELETE itu dilayani route umum `DELETE /:id/:panel/documents/:docId` serta penjaga hapus milik mahasiswa.
- **Penanda fitur web `main`:** `useRealtime`, `authFetch`, `getFileUrl`, `sanitizeHtml`, ahli waris M1, review ODS, rekap orang tua, `changedPayload`. Semuanya ada di setiap file yang memakainya di `main`.
- **File yang terhapus:**
  - `routes/student/director-approval.ts` (keputusan satu langkah);
  - `routes/magang.ts` (sudah dihapus `main`, tidak diubah PR).

### Verifikasi

| Pemeriksaan | Hasil |
|---|---|
| tsc API | bersih (kecuali 4 error lama `scripts/seed-multi-country-students.ts`, sama dengan `main`) |
| tsc web | bersih |
| Biome (file yang berubah) | bersih (1 catatan info) |
| Tes web | 146 unit + 34 tes sumber lulus |
| E2E CRM (browser, container E2E terpisah) | 31/31 lulus. Skenario diperbarui untuk alur PR: monitoring otomatis, 16/17 indikator, ODS 10, keputusan satu langkah, aturan pembiasaan lewat Pengaturan |
| E2E Magang | 26/26 lulus. Langkah agensi memakai buku transaksi PR |
| Build image web (`next build` di Docker) | berhasil |
| Tes API penuh (container terisolasi) | 525 lulus / 9 gagal. 7 juga gagal di `main` asli dengan DB yang sama (butuh data seed: `akademik_*` ×4, `akd05`, `lupa_kata_sandi`, sinkron ACC Akademik di `magang_prasyarat`). 1 tes PR butuh contoh mahasiswa Taiwan di DB. 1 timeout pembersihan `crm_tahap5` sudah diperbaiki (`afterAll` 30 dtk), dan file itu lulus 31/31 saat dijalankan ulang. |

### Tindak lanjut untuk tim

1. **ODS 10 sesi:** jalankan query berikut (hanya membaca) di DB produksi, lalu serahkan hasilnya ke tim CRM. ACC yang ada tidak dicabut otomatis.

```sql
SELECT s.id, s.nim, s.name, s.cohort, c.acc_at,
       (SELECT count(*) FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(c.ods_details) = 'array' THEN c.ods_details ELSE '[]'::jsonb END) e
        WHERE (e->>'isDone')::boolean IS TRUE) AS ods_selesai
FROM crm_data c
JOIN students s ON s.id = c.student_id
WHERE c.is_acc = true
  AND (SELECT count(*) FROM jsonb_array_elements(
         CASE WHEN jsonb_typeof(c.ods_details) = 'array' THEN c.ods_details ELSE '[]'::jsonb END) e
       WHERE (e->>'isDone')::boolean IS TRUE) < 10
ORDER BY s.cohort, s.name;
```

2. **Pembayaran agensi lama (termin M6) tidak dipindahkan ke buku transaksi.**
   - Kolomnya tetap ada.
   - Begitu Finance mengisi total biaya agensi, `syncAgencyFlags` menghitung ulang status DP/pelunasan dari buku transaksi. Mahasiswa yang dulu dicentang lunas bisa tampil belum lunas sampai pembayarannya dicatat ulang.
   - Periksa data produksi sebelum rilis.
3. **Konsekuensi keputusan satu langkah (D2):** "Layak Berangkat" kini sekaligus persetujuan Direktur. Akibatnya, setelah keputusan itu tim divisi (misalnya CRM) tidak bisa lagi membuka ACC panelnya sendiri; hanya Superadmin yang bisa (aturan `main` untuk ACC setelah persetujuan Direktur). Di `main`, divisi masih bisa membuka ACC selama Direktur belum menyetujui.
4. **Hapus data akademik** (`DELETE academic-data`) kini hanya untuk peran Akademik (aturan `main` yang lebih ketat).
5. **ODS memakai penggabungan per indeks dari `main`:** array yang dikirim lebih pendek tidak menghapus sesi yang ada.
6. Kizker diminta me-review hasil merge sebelum dirilis.

## 10. Pembaruan PR #4 (4 commit Finance, head `bde39f7`)

Konfirmasi pengguna: "tidak apa, intinya semua aturan finance yang baru harus tetap di pertahankan karena ini versi final".

Ketiga commit baru (`edab3d3`, `f2aa9b0`, `088d203`) melanjutkan `a8e9e16` langsung, tanpa force-push. Isinya 79 file, semuanya Finance:

- cicilan DP (tabel baru `dp_payments`);
- aturan dana talangan dan Termin 3;
- sumber proyeksi baru;
- tampilan Finance, tagihan mahasiswa, dan Skema Keuangan PMB yang ditulis ulang;
- pemecahan `routes/finance.ts` menjadi 5 file dan `routes/student/core.ts` menjadi 4 file.

### Aturan Finance baru (dipertahankan apa adanya)

1. **Semester 1:** lunas hanya bila benar-benar dibayar sendiri atau dialihkan Finance ke talangan (`getFinancePaidFlags`, cermin web `getFinancePaymentStatus`). Talangan 1 tahap tidak lagi otomatis dianggap lunas.
2. **Termin 3 (Kontrak/Suhan):**
   - talangan 2 tahap: ditanggung talangan Tahap 1;
   - talangan 1 tahap: dibayar sendiri;
   - mandiri: lunas cukup dengan bukti bayar.
   - Slot dokumen Kontrak/Suhan di Panel Finance dihapus PR. File lama tetap tersimpan.
3. **Ganti metode dari talangan:** semester yang dialihkan kembali menjadi bayar sendiri (`lepasSemesterTalangan`).
4. **DP bisa dicicil:**
   - cicilan pertama: mahasiswa tampil di PMB, tetap di antrean, belum aktif;
   - lunas: mahasiswa aktif dan NIM terbit;
   - nominal yang melebihi sisa ditolak;
   - salah catat bisa dihapus selama DP belum lunas;
   - mahasiswa yang sudah mencicil tidak diarsipkan otomatis.
5. **Tagihan DP:**
   - ada metode Tunai;
   - nominal pada VA ikut mengubah DP;
   - setelah mulai mencicil, batas bayar tidak direset.
6. **Proyeksi:**
   - 7 sumber (tambah Kontrak/Suhan dan Visa/Penempatan);
   - SPP tidak lagi memuat kontrak dan penempatan;
   - semester yang dialihkan tapi talangannya belum cair tidak dihitung sebagai uang masuk.
7. **Istilah:** "SPP Semester 1" menjadi "Cicilan Biaya Pendidikan Semester 1".
8. **Isian "Nomor / Catatan Akad" talangan** tidak lagi ditampilkan (ikut PR). Kolom `talangan_notes` tetap ada.

### Commit lanjutan `bde39f7` ("samakan tanda lunas di layar dengan server dan jaga ACC")

Commit ini masuk ke PR sesudah analisis di atas. Isinya ikut digabung apa adanya:

- **`kurangBayarDp`:** DP yang dicicil baru boleh ditandai lunas setelah cicilannya penuh. Berlaku di registrasi Finance, PATCH data Finance, status DP di PMB, dan upload bukti registrasi.
- **`lib/status-keuangan.ts`:**
  - `hitungStatusAcc` dan `simpanTandaLunas`: status panel dan ACC Finance dihitung ulang setiap kali tanda lunas berubah, termasuk dari cicilan semester. ACC batal bila syarat tidak lagi terpenuhi.
  - `ubahPembayaranTalangan`: termin talangan otomatis lunas saat pembayarannya penuh. Tahap 2 baru lunas setelah visa turun.
- **Web:** perhitungan lunas di layar memakai hasil server.

Dua konflik dengan `main` diselesaikan:
- Di `PATCH /finance/student/:id/registrasi`, validasi `kurangBayarDp` dijalankan dulu, baru sinkronisasi DP ke PMB dari `main`.
- Import di `student/pmb.ts` digabung.

Hook ACC Magang dan audit dari `main` tetap berjalan di route yang sama.

### Fungsi `main` yang dipasang ulang di file hasil pemecahan

| Fungsi `main` | Lokasi baru |
|---|---|
| Realtime Finance (`notifyChange("finance")`) | `lib/finance-cache.ts` (`invalidateFinanceCache`), sehingga berlaku di semua sub-router |
| Hook evaluasi ulang ACC Magang | `routes/finance.ts`, dipasang **sebelum** `.use()` sub-router agar berlaku juga untuk waiting-list dan fee-sharing |
| Audit penerima fee, aturan status pencairan hanya Finance (`updateFeeRecipient`), invalidasi cache, `studentId` pada upload bukti | `routes/finance-fee-sharing.ts` |
| Tanggal lunas registrasi tidak terhapus bila status tidak dikirim | `simpanRegistrasi` (`lib/student-activation.ts`) |
| Nominal registrasi tersinkron ke DP PMB | route `PATCH /finance/student/:id/registrasi`. Sengaja tidak dipasang di `simpanRegistrasi` agar alur cicilan DP baru tidak berubah |
| M1 ahli waris, `mergeParents`, `afterStudentCreated`, audit dan validasi tambah/ubah mahasiswa | `routes/student/create-student.ts`, `create-update.ts` |
| Pembatasan akses daftar mahasiswa, kolom progres tambahan, `passportNo` tidak dikirim | `routes/student/list.ts` (perubahan filter `includeWaiting=dp` dari PR ikut diterapkan) |
| Kunci DP setelah lunas, realtime, `authFetch` di Skema Keuangan PMB | `TabSkemaKeuangan.tsx` |
| Tes Magang dan T-16 dari `main` | `__tests__/unit/panel-logic-magang.test.ts` |
| Audit pencatatan cicilan DP (baru, melengkapi `DELETE_DP_PAYMENT` dari PR) | `CREATE_DP_PAYMENT` di `routes/finance-waiting-list.ts` |

### Verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Inventaris PR baru dibanding hasil merge | Route yang tidak ada hanya dua yang sudah diputuskan (`PATCH /:id/internship/schedule`, `DELETE /:id/crm/documents/:docId`). Endpoint yang dipanggil web: 0 hilang |
| Inventaris `main` dibanding hasil merge | Route yang tidak ada hanya dua route lama yang diganti (agency PATCH, rumah-juang PATCH). Yang hilang di putaran ini hanya `isSemester1Paid` dan dua tes lama yang diganti aturan baru |
| Penanda fitur `main` (realtime, audit, ahli waris, review ODS, `authFetch`, dll.) | Tidak ada yang berkurang |
| `tsc` API / web | Bersih (API hanya 4 error lama di `scripts/seed-multi-country-students.ts`) |
| Biome (file yang diubah) | Bersih |
| Tes web | 211 + 34 lulus |
| Tes API penuh | 553 lulus / 7 gagal. Ketujuhnya kegagalan lama yang butuh data seed atau contoh mahasiswa Taiwan, tidak ada yang baru |
| Tes Finance, PMB, CRM, Magang, audit per file (31 file) | Semua lulus, kecuali kegagalan lama yang sama (butuh data seed / contoh mahasiswa) |

### Tindak lanjut tambahan

7. **Talangan 1 tahap:** jalankan query berikut (hanya membaca) di produksi sebelum rilis. Mahasiswa yang muncul akan kehilangan ACC Finance/Magang otomatis saat datanya disimpan berikutnya, kecuali Finance melengkapi centang lunasnya lebih dulu.

```sql
SELECT s.id, s.nim, s.name,
       f.is_acc AS acc_finance,
       COALESCE(i.is_acc, false) AS acc_magang,
       COALESCE(f.mandiri_semester_status OR f.t1_semester_status, false) AS semester1_lunas_baru,
       COALESCE(f.mandiri_interview_status, false) AS kontrak_lunas_baru
FROM finance_data f
JOIN students s ON s.id = f.student_id
LEFT JOIN internship_data i ON i.student_id = s.id
WHERE f.metode_pembayaran = 'dana_talangan'
  AND f.talangan_tipe = '1_tahap'
  AND (f.is_acc OR COALESCE(i.is_acc, false))
  AND (NOT COALESCE(f.mandiri_semester_status OR f.t1_semester_status, false)
       OR NOT COALESCE(f.mandiri_interview_status, false))
ORDER BY s.name;
```

8. **Deploy:** tabel `dp_payments` dibuat oleh `ensureDatabaseSchema` (langkah "pembayaran DP" di `migrate_kolom_panel.ts`) saat API start. Tidak ada data lama yang diubah.
9. **Laporan proyeksi:**
   - angka SPP mahasiswa mandiri turun karena kontrak dan penempatan pindah ke sumbernya sendiri; total tetap;
   - dua sumber baru tertulis "belum diisi" sampai Finance mengisi targetnya.
