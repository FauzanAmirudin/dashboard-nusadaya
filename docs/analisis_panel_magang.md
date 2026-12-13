# Analisis Panel Magang

Tanggal: 13 Desember 2026
Cakupan: penyimpanan data dan backup, keamanan, integrasi dengan panel lain, real-time, dan kesesuaian dengan transkrip rapat (Segmen 19–25).
Sifat: analisis, lalu Tahap 1–4 diterapkan 13 Desember 2026 (lihat tracker dan bagian "Hasil penerapan"). Bagian 0–9 adalah analisis awal sebelum perbaikan.

Metode:
- Membaca kode API, web, skema, dan backup yang menyentuh `internship_data`, `internship_interviews`, `internship_documents`, `post_internship_docs`, dan `departure_assessments`.
- Menjalankan probe ke API di database uji terpisah (bukan data dev atau production). Hasil probe ditandai **[terbukti]**.
- Menjalankan `/code-review` pada kode Panel Magang. Temuannya ditandai **[code-review]** dan sudah diverifikasi ulang dengan membaca kode.

---

## Status penerapan (tracker)

Diperbarui: 13 Desember 2026. Tanda `[x]` selesai, `[ ]` belum. Rincian tiap butir ada di bagian 7.

### Tahap 1 (P0): Tutup celah keamanan dan buntu keberangkatan

- [x] 1. `PATCH /internship` hanya menerima kolom isian, dengan validasi tipe (M1)
- [x] 2. Buntu "layak berangkat" ↔ ACC Magang (M2): K1 = ACC Magang berarti siap berangkat; berkas kepulangan jadi penanda "magang selesai"
- [x] 3. Data sensitif (NIK/rekening ahli waris, nomor paspor, nomor visa, polis) hanya untuk tim Magang dan superadmin (S1)
- [x] 4. Berkas Magang dan pasca-magang hanya diunggah/dihapus tim Magang (S2)
- [x] 5. ACC dan batal ACC memakai kunci baris dan hanya diaudit bila benar berubah (B2)

### Tahap 2 (P1): Satu definisi, integrasi, dan real-time

- [x] 6. Satu definisi checklist Magang untuk ACC, status akhir, portal, daftar mahasiswa, dashboard Magang, dan dashboard Evaluator (M4)
- [x] 7. ACC Magang dievaluasi ulang (M3, K2 = dicabut otomatis): checklist turun dan prasyarat panel lain batal
- [x] 8. Real-time Panel Magang: topik lengkap, isian belum tersimpan tidak tertimpa, toggle tidak berbalik (F1–F3), hak ubah web = server (F3b)
- [x] 9. Negara tujuan dikosongkan ikut ke profil mahasiswa (M6)

### Tahap 3 (P1): Audit trail dan backup

- [x] 10. Audit perubahan data Magang, wawancara, dan catatan asesmen (B1, B4)
- [x] 11. Backup per mahasiswa menulis `00_Data/magang.json` (B3)

### Tahap 4 (P2): Penyempurnaan sesuai rapat

- [x] 12. Termin pembayaran agensi diisi Magang, diverifikasi Finance (I4, K4 = b)
- [x] 13. Asesmen keberangkatan: tetap terpisah dari checklist Magang (K5 = a); nilai desimal dan catatan lintas mahasiswa diperbaiki (M12, M13)
- [x] 14. ~~Urutan 6 berkas Taiwan dan label~~: dilewati sesuai keputusan K6
- [x] 15a. Wawancara baru ditolak sampai prasyarat Magang lengkap (M8, K3 = c)
- [x] 15. Rapikan kode yang tidak dipakai: `/magang/dashboard`, `/internship/schedule`, kolom dana talangan lama (F4, M5, M7)

---

## Hasil penerapan Tahap 1 (13 Desember 2026)

Keputusan yang dipakai: **K1** ACC Magang = siap berangkat; **K2** ACC dicabut otomatis bila checklist turun.

| Butir | Perubahan | Berkas |
|---|---|---|
| M1 | Daftar kolom isian diturunkan dari skema; `isAcc`, `accAt`, `accBy`, `status`, `studentId`, `id` ditolak 400; tipe divalidasi (boolean, tanggal, bilangan bulat ≥ 0, teks ≤ 5000); tanggal kosong → null; mahasiswa tidak ada → 404 | `lib/internship-rules.ts`, `routes/student/internship.ts` |
| M2/K1 | Syarat ACC = pra-paspor + dokumen keberangkatan. Berkas kepulangan ditampilkan sebagai "magang selesai" dan tidak memengaruhi ACC | `lib/internship-rules.ts`, `utils/panel-logic.ts`, `InternshipPanel.tsx` |
| K2 | PATCH yang membuat checklist tidak lengkap mencabut ACC (audit `INTERNSHIP_ACC_REVOKED`) | `routes/student/internship.ts` |
| S1 | `GET /:id/internship` mengosongkan data pribadi untuk peran selain Magang/superadmin | `lib/internship-rules.ts` |
| S2 | Unggah/hapus berkas `magang` dan `post-internship` hanya Magang/superadmin | `routes/student/documents.ts` |
| B2 | ACC/batal ACC dalam transaksi dengan kunci baris; ACC ulang dan batal yang tidak mengubah apa pun tidak dicatat; data Magang belum ada → 404 | `routes/student/internship.ts` |
| B1 (sebagian) | Audit `INTERNSHIP_DATA_UPDATED` (sebelum/sesudah, data pribadi `***1234`) dan audit tambah/ubah/hapus wawancara | `routes/student/internship.ts` |
| M6 | Negara tujuan dikosongkan ikut mengosongkan profil | `routes/student/internship.ts` |
| F1–F3, F3b | Topik real-time `crm`, `academic`, `internship` ditambahkan; isian yang belum disimpan tidak ditimpa; respons lama diabaikan; Akademik hanya melihat | `InternshipPanel.tsx` |

Uji:

- `test/magang_tahap1.test.ts` (11 tes) dan dua tes Magang lama lulus. Seluruh tes API 340 lulus, tes web 208 lulus.
- E2E lewat browser: `bash scripts/e2e/run.sh magang` (16 pemeriksaan) lulus; E2E CRM (`bash scripts/e2e/run.sh crm`, 27 pemeriksaan) tetap lulus.

Perilaku yang berubah:

- ACC Magang bisa diberikan tanpa berkas kepulangan; "layak berangkat" tidak lagi buntu.
- ACC Magang yang sudah ada **dicabut otomatis** bila dokumen keberangkatan dibatalkan.
- Akademik tidak lagi melihat tombol ubah di Panel Magang.
- Peran selain Magang melihat kolom ahli waris, nomor paspor, nomor visa, dan polis kosong.

## Hasil penerapan Tahap 2 (13 Desember 2026)

| Butir | Perubahan | Berkas |
|---|---|---|
| 6 (M4) | Satu definisi butir syarat ACC (`getInternshipItems`/`getInternshipChecks`, 24–26 butir tergantung negara dan gap year) dipakai ACC, status akhir (`/progress`), dan portal mahasiswa. Web memakai cerminnya (`getInternshipProgress`) di daftar mahasiswa, dashboard Evaluator, dan status Dashboard Magang. Ringkasan 6 tahap di Dashboard Magang tetap sebagai tampilan | `lib/internship-rules.ts`, `routes/student/status.ts`, `routes/mahasiswa.ts`, `utils/panel-logic.ts`, `MagangDashboard.tsx`, `students/page.tsx`, `EvaluasiFinalisasiDashboard.tsx`, portal Magang |
| 7 (M3/K2) | `reconcileInternshipAcc` mencabut ACC Magang bila prasyarat (ACC PMB/CRM/Akademik, registrasi, SPP 1) atau checklist gugur. Dijalankan sebelum respons setiap perubahan sukses di `/students/:id/*` dan `/finance/(student|waiting-list|fee-sharing)/:id`, serta setelah presensi mencabut ACC CRM. Audit menyebut alasannya; tanpa pengguna dicatat sebagai "Sistem" | `lib/magang-prerequisites.ts`, `routes/student/index.ts`, `routes/finance.ts`, `routes/attendance.ts` |
| S1 (lanjutan) | Daftar mahasiswa (`GET /students`) tidak lagi mengirim nomor paspor; kini mengirim kolom syarat yang kurang (LOS, SL21, dokumentasi, mitra) dan `pmb.isGapYear` | `routes/student/core.ts` |

Ditemukan dan diperbaiki saat pengujian E2E: perbaikan M6 sempat membuat tombol Simpan di form Penempatan menghapus negara tujuan di profil (form selalu mengirim kolom negara walau kosong). Kini profil hanya disamakan bila negara di Magang benar-benar berubah.

Uji: `test/magang_tahap2.test.ts` (7 tes), `magang_tahap1` (12 tes); seluruh tes API 348 lulus, tes web 209 lulus; E2E `run.sh magang` 20/20 dan `run.sh crm` 27/27.

Perilaku yang berubah:

- Membatalkan ACC PMB, CRM, atau Akademik, atau mengoreksi pembayaran registrasi/SPP 1, **langsung mencabut ACC Magang** mahasiswa itu.
- Status Magang di Status Akhir, portal, daftar mahasiswa, dan dashboard kini menghitung pra-paspor juga (24–26 butir). Mahasiswa yang dulu tampil AMAN dengan 6 tahap bisa tampil PROSES bila berkas pra-paspor belum lengkap.

Catatan di luar Magang: `GET /students` juga mengirim `confidentialNotes` (catatan rahasia direktur) ke semua staf.

## Hasil penerapan Tahap 3 dan 4 (13 Desember 2026)

Keputusan PM: **K3 = c** (wawancara menunggu prasyarat), **K4 = b** (Magang mengisi, Finance memverifikasi), **K5 = a** (asesmen tetap manual), **K6** dilewati.

| Butir | Perubahan | Berkas |
|---|---|---|
| 10 (B1/B4) | Tambah/ubah/hapus catatan asesmen diaudit dengan isi sebelum/sesudah; isi catatan yang dihapus tetap ada di audit | `routes/student/departure-assessment.ts` |
| 11 (B3) | Backup per mahasiswa menulis `00_Data/magang.json`: isian Magang, wawancara, jadwal monitoring, asesmen, dan catatannya (dengan nama penulis) | `modules/backup/service/magang-snapshot.ts`, `backup.service.ts` |
| 12 (K4) | Kolom baru `agen{Dp,Pelunasan}Verified{At,By}`. `POST/DELETE /students/:id/internship/agency-payment/:term/verify` hanya Finance/superadmin, hanya bila termin ditandai lunas dengan nominal; diaudit. Mengubah lunas/tanggal/nominal termin membatalkan verifikasinya. Panel Finance: status "Menunggu Verifikasi Finance" dan tombol Verifikasi/Batalkan; tab Pembayaran Magang menampilkan status verifikasi | `db/schema/internship.ts`, `db/index.ts`, `lib/internship-rules.ts`, `routes/student/internship.ts`, `TabKeuangan.tsx`, `TabDanaTalangan.tsx`, `utils/panel-logic.ts` |
| 13 (M12/M13) | Nilai asesmen harus bilangan bulat 0–100 (desimal → 400, bukan 500); ubah/hapus catatan hanya lewat mahasiswa pemiliknya (selain itu 404) | `routes/student/departure-assessment.ts` |
| 15a (K3) | Wawancara baru ditolak 400 (`MAGANG_PREREQUISITES`, menyebut syarat yang kurang). Wawancara lama tetap bisa diubah/dihapus. Tombol "Tambah wawancara" nonaktif dengan alasannya | `routes/student/internship.ts`, `InterviewList.tsx`, `TabDokumen.tsx`, `InternshipPanel.tsx` |
| 15 | Dihapus: `GET /magang/dashboard` dan `PATCH /internship/schedule` (tidak dipakai web). Kolom dana talangan lama tidak bisa diubah lewat API dan tidak dikirim ke portal | `routes/magang.ts` (dihapus), `index.ts`, `lib/internship-rules.ts`, `routes/mahasiswa.ts` |
| S1 (lanjutan) | `GET /students/:id` (detail mahasiswa) menyembunyikan data pribadi Magang dari peran selain Magang/superadmin; mahasiswa tetap melihat datanya sendiri | `routes/student/core.ts` |

Uji: `test/magang_tahap34.test.ts` (8 tes); tes lama yang mencatat wawancara tanpa prasyarat dan tes akses yang memakai `/magang/dashboard` disesuaikan. Seluruh tes API lulus kecuali 2 tes wilayah (`regions_proxy`) dan 1 tes web wilayah yang bergantung pada situs data wilayah di internet; situs itu merespons 6–15 detik (batas tes 5 detik) saat pengujian, dan berkas wilayah tidak diubah. E2E `run.sh magang` 25/25 (dua kali berturut-turut), `run.sh crm` 27/27.

Perilaku yang berubah:

- Tim Magang tidak bisa mencatat wawancara baru sebelum prasyarat lengkap.
- Pembayaran DP/pelunasan agensi yang ditandai lunas oleh Magang tampil "Menunggu Verifikasi Finance" sampai Finance memverifikasi. Mengubah nominal/tanggal sesudahnya membatalkan verifikasi.
- Nilai asesmen desimal ditolak dengan pesan, tidak lagi membuat error.

## 0. Ringkasan

Panel Magang sudah mencakup hampir semua yang disepakati di rapat: pra-paspor, alur 6 berkas Taiwan, Suhan khusus Taiwan, MCU Full, asesmen dua slot, ahli waris dan asuransi, form penempatan, dokumen tambahan mitra, pengingat termin agensi, dan berkas kepulangan. Prasyarat masuk Magang (ACC PMB, CRM, Akademik, plus registrasi dan SPP semester 1) juga sudah dicek server sebelum ACC.

Masalah utamanya ada di empat hal:

1. **Celah tulis.** `PATCH /students/:id/internship` menerima kolom apa saja. Akun Magang bisa memberi ACC tanpa syarat (bahkan mengisi `accBy` dengan akun dosen) dan bisa memindahkan seluruh data magang ke mahasiswa lain. **[terbukti]**
2. **Buntu keberangkatan.** ACC Magang mensyaratkan Berkas Kepulangan (logbook, laporan akhir, video), sedangkan "layak berangkat" dan persetujuan direktur mensyaratkan ACC Magang. Mahasiswa yang semua berkas keberangkatannya lengkap tidak bisa dinyatakan layak berangkat. **[terbukti]** Layar Keputusan Akhir sudah mensyaratkan ACC Magang sejak awal; server ikut menegakkannya sejak perbaikan CRM R4.
3. **Data pribadi.** NIK dan rekening ahli waris serta nomor paspor terkirim ke semua peran staf, termasuk dosen dan finance. Berkas Magang bisa diunggah dan dihapus peran mana pun. **[terbukti]**
4. **Jejak dan cadangan.** Perubahan data Magang (paspor, visa, ahli waris, termin agensi) dan wawancara tidak tercatat di audit sama sekali, dan isian datanya tidak ikut backup (hanya berkasnya). **[terbukti]**

| Tingkat | Jumlah | Kode |
|---|:--:|---|
| Tinggi | 5 | M1, M2, S1, S2, B1 |
| Sedang | 11 | M3, M4, M6, M11, B2, B3, I4, F1, F2, F3, F3b |
| Rendah | 11 | M5, M7, M8, M9, M12, M13, S3, B4, F4, F5, F6 |

---

## 1. Kesesuaian dengan transkrip rapat (Segmen 19–25)

| Kesepakatan rapat | Di sistem | Catatan |
|---|:--:|---|
| Pra-paspor: izin orang tua, akta, rekomendasi, dll. (Seg. 19) | Ada | Label "Surat Rekomendasi Disdik"; ringkasan rapat menyebut "rekomendasi Disnaker" → perlu dipastikan (K6) |
| Surat pernyataan usia >21 (Hong Ta) dan gap year (Flamboyan) | Ada | Gap year hanya wajib bila PMB menandai gap year |
| LOS (surat keterangan mahasiswa aktif) | Ada | Digabung dengan SKMA (salah satu cukup) |
| KHS dan transkrip otomatis muncul di Magang | Ada | Tab KHS & Transkrip |
| Ijazah dan transkrip dipisah | Ada | |
| Istilah LOL dihapus | Ada | Kolom lama tetap di DB, tidak dipakai |
| Urutan baku: MOU → LOA → Kontrak → Suhan → MCU Full → Visa (Seg. 20) | Sebagian | Ditampilkan berurutan, tetapi tidak ditegakkan: visa bisa dicentang sebelum MCU (M9) |
| Label "Suhan - Surat Persetujuan Magang Mahasiswa WNI di Taiwan" | Sebagian | Label di layar: "Suhan (Izin Magang Taiwan)" (F6) |
| Nama "Asesmen dan Pengarahan Keberangkatan" | Ada | |
| Slot dokumen tambahan mitra sebelum visa (postpone graduation, landing permit) (Seg. 21) | Ada | Tab Penempatan |
| Form penempatan: hotel, kota, durasi, mitra | Ada | |
| Peminatan 5 departemen (HK, FBS, FBP, FO, Barista) | Ada | |
| Istilah "Mitra Penempatan" | Ada | Kolom DB masih `agen*` (tidak terlihat pengguna) |
| Pra-MCU (PMB) vs MCU Full (Magang) (Seg. 22) | Ada | |
| Asesmen dua slot: hasil asesmen + surat pernyataan | Ada | Tetapi tidak terhubung ke nilai asesmen Akademik (M11) |
| Asuransi BPJS TK via BTN; ahli waris tercatat (Seg. 22–23) | Ada | Data ahli waris terbuka ke semua staf (S1). Prosedur masih menunggu konfirmasi Hong Ta |
| Pembayaran penempatan dipantau Magang dan **diverifikasi Finance** (Seg. 24) | Sebagian | Termin agensi diisi Magang; Finance hanya melihat, tidak memverifikasi (I4) |
| Logbook, laporan akhir, video portofolio (Seg. 25) | Ada | Tetapi dijadikan syarat ACC Magang, sehingga keberangkatan buntu (M2) |

---

## 2. Temuan: integritas data dan aturan bisnis

### M1. `PATCH /students/:id/internship` menerima kolom apa saja (Tinggi) [terbukti]

Body route memakai `t.Record(t.String(), t.Any())` lalu langsung ditulis ke tabel. Hasil probe sebagai akun Magang:

| Isi PATCH | Hasil |
|---|---|
| `{ isAcc: true, status: "ACC", accBy: <id dosen> }` | 200. ACC Magang tersimpan tanpa prasyarat dan tanpa checklist; tercatat seolah disetujui dosen; tidak ada audit |
| `{ studentId: <mahasiswa lain>, notes: "pindah" }` | 200. Seluruh baris magang pindah ke mahasiswa lain; mahasiswa asal kehilangan datanya |
| `{ danaTahap1Amount: -5000000 }` | 200, nilai negatif tersimpan |
| PATCH untuk mahasiswa yang tidak ada | 500 (pelanggaran foreign key) |

Perbandingan: pola yang sama di CRM (C3) sudah ditutup dengan daftar kolom yang boleh diubah.

### M2. Buntu keberangkatan: ACC Magang ↔ "layak berangkat" (Tinggi) [terbukti]

- `getInternshipChecks` (syarat ACC Magang) memasukkan 3 **Berkas Kepulangan**: logbook, laporan akhir, video portofolio. Tab-nya sendiri berjudul "Berkas Kepulangan (Post-Internship)".
- "Layak berangkat" dan persetujuan direktur mensyaratkan ACC Magang: di layar Keputusan Akhir (`isAllPanelsAcc`) dan, sejak perbaikan CRM R4, juga di server.
- Probe: mahasiswa dengan prasyarat lengkap dan seluruh berkas pra-paspor serta keberangkatan selesai → ACC Magang ditolak ("Masih ada 3 dari 27 checklist") → "layak berangkat" ditolak ("Panel yang belum ACC: Tim Magang").

Satu-satunya jalan saat ini adalah mencentang berkas kepulangan sebelum berangkat (data palsu) atau memakai celah M1. Ini harus diputuskan dulu (K1).

### M3. ACC Magang tidak dievaluasi ulang (Sedang) [terbukti]

- Setelah ACC, paspor dan visa dibatalkan → `isAcc` tetap true dan status tetap "ACC". Kode PATCH sengaja memakai `if (current.isAcc) newStatus = "ACC"`.
- ACC CRM dibatalkan → ACC Magang tetap. Prasyarat hanya dicek saat ACC diberikan.

Ini kebalikan dari aturan CRM (K2 CRM: ACC dicabut otomatis dan diaudit). Perlu keputusan apakah Magang mengikuti (K2).

### M4. Lima definisi progres Magang yang berbeda (Sedang) [terbukti sebagian]

| Tempat | Isi | Dampak |
|---|---|---|
| `getInternshipChecks` (server, syarat ACC) dan cerminnya di web | Pra-paspor 13–14 + dokumen 11–12 + kepulangan 3 | Acuan resmi |
| `routes/student/status.ts` (status akhir / Evaluator) | 12 dokumen; **Suhan selalu wajib**; tanpa pra-paspor dan kepulangan | Mahasiswa non-Taiwan tidak pernah lengkap: probe Malaysia lengkap → 11/12, status PROSES |
| `GET /magang/dashboard` | 23 item campuran (termasuk PDDIKTI dan CV yang bukan syarat ACC, `loaReady` alih-alih `loaConfirmed`), status lama `TIDAK_AMAN`/`PERLU_PERHATIAN` | Probe: 20/23. Tidak dipakai web (lihat F4) |
| Dashboard Magang di web | 6 tahap ringkas | Hanya tampilan; status AMAN-nya tidak sama dengan syarat ACC |
| Portal mahasiswa (`mahasiswa.ts`) | Gap year **selalu** dihitung, Suhan **selalu** dihitung | Mahasiswa bukan gap year / bukan Taiwan tidak pernah 100% di portalnya |

### M5. `PATCH /internship/schedule` membuang termin agensi (Rendah) [terbukti]

Body schema menerima `agenDpPaid`, `agenDpNominal`, dan kawan-kawan, tetapi handler tidak menyimpannya. Probe: respons 200, `agenDpPaid` tetap false. Web tidak memakai route ini (termin disimpan lewat `PATCH /internship`), jadi dampaknya hanya untuk pemanggil lain.

### M6. Negara tujuan dikosongkan tidak sinkron ke profil (Sedang) [terbukti]

Sinkron ke `students.destinationCountry` hanya bila nilainya tidak kosong. Probe: negara diubah ke "" → profil tetap "Taiwan". Aturan Suhan (khusus Taiwan) tetap berlaku untuk mahasiswa itu.

### M7. Dana talangan: kolom lama di `internship_data` (Rendah) [terbukti sebagian]

Tab Dana Talangan di Magang sudah membaca data Finance. Tetapi kolom `danaTahap1/2*` dan `isDanaTahap1/2Disbursed` di `internship_data` masih ada, bisa diubah lewat PATCH (probe: tahap 1 bisa ditandai cair tanpa syarat apa pun), dan masih ditampilkan di portal mahasiswa. Portal bisa menampilkan status dana talangan yang berbeda dari Finance.

### M8. Wawancara (Rendah) [terbukti]

- Wawancara bisa dicatat sebelum prasyarat Magang terpenuhi (probe: 200 tanpa ACC PMB/CRM/Akademik).
- Hasil "lulus" tidak menandai `interviewReady`; keduanya diisi terpisah.

Perlu keputusan apakah wawancara harus menunggu prasyarat (K3).

### M9. Urutan berkas Taiwan tidak ditegakkan (Rendah)

Layar menampilkan urutan baku, tetapi server menerima centang dalam urutan apa pun (misalnya visa sebelum MCU Full). Perlu keputusan apakah urutan dikunci atau cukup ditampilkan (K6).

### M11. Asesmen keberangkatan terpisah dari checklist Magang (Sedang) [terbukti]

Nilai asesmen keberangkatan diisi Akademik (`departure_assessments`), sedangkan checklist "Asesmen & Pengarahan" di Magang dicentang manual. Probe: nilai 40 tersimpan, checklist Magang tidak berubah dan tetap bisa dicentang selesai.

### M12. Nilai asesmen desimal membuat server error (Rendah) [terbukti]

Body menerima `t.Number()` tetapi kolomnya integer. Probe: nilai 87.5 → 500.

### M13. Catatan asesmen bisa diubah lewat URL mahasiswa lain (Rendah) [terbukti]

`PATCH/DELETE /students/:id/departure-assessment/notes/:noteId` tidak mencocokkan catatan dengan mahasiswa di URL. Probe: catatan mahasiswa A diubah lewat URL mahasiswa B → 200. Terbatas pada peran Akademik.

---

## 3. Temuan: keamanan

### S1. Data pribadi ahli waris dan paspor terbuka ke semua staf (Tinggi) [terbukti]

`GET /students/:id/internship` mengirim seluruh baris. Probe: NIK ahli waris, nomor rekening ahli waris, dan nomor paspor terbaca oleh dosen, finance, PMB, CRM, PA, Akademik, dan evaluator. Yang membutuhkan data ini hanya tim Magang (dan superadmin).

### S2. Berkas Magang dan pasca-magang bisa diunggah dan dihapus peran apa pun (Tinggi) [terbukti]

`POST/DELETE /students/:id/{magang|post-internship}/documents` hanya membatasi panel PMB dan CRM. Probe: dosen, finance, dan PMB berhasil mengunggah berkas visa dan logbook (200); dosen berhasil menghapus berkas Magang (200).

### S3. Asesmen keberangkatan terbaca semua staf (Rendah) [terbukti]

`GET /students/:id/departure-assessment` hanya mensyaratkan login. Probe: finance 200. Isinya nilai dan catatan penilaian.

ACC tanpa syarat lewat PATCH sudah tercakup di M1.

---

## 4. Penyimpanan, audit trail, dan backup

### Yang sudah baik

- Semua isian Magang tersimpan di `internship_data` (satu baris per mahasiswa, unik).
- Berkas lewat FileService dan ikut backup per mahasiswa (`internship_documents`, `post_internship_docs`, PDF asesmen).
- ACC dan batal ACC tercatat di audit, termasuk nilai sebelum dan sesudahnya.

### Yang belum

- **B1. Perubahan data tidak diaudit (Tinggi) [terbukti].** Probe: setelah mengubah nomor paspor, status visa, dan menambah wawancara, tidak ada satu pun baris audit untuk mahasiswa itu. Termasuk data ahli waris dan termin pembayaran agensi.
- **B2. Audit ACC tidak akurat (Sedang) [terbukti, code-review].** Batal ACC dua kali → dua catatan pencabutan. Batal ACC untuk mahasiswa tanpa data Magang tetap berhasil dan tercatat. ACC ulang untuk yang sudah ACC juga tercatat lagi. ACC dan batal ACC belum memakai kunci baris.
- **B3. Isian data Magang tidak ikut backup (Sedang).** Backup hanya menyalin berkas. Nomor paspor, data ahli waris, termin agensi, wawancara (`internship_interviews`), jadwal monitoring, dan catatan asesmen tidak ada di folder backup. Pemulihan tetap mengandalkan dump database. Pola perbaikannya sama dengan `pmb.json`/`crm.json`.
- **B4. Catatan asesmen dihapus permanen tanpa audit (Rendah).**

---

## 5. Integrasi dengan panel lain

| Panel | Arah | Keadaan | Masalah |
|---|---|---|---|
| PMB, CRM, Akademik, Finance → Magang | Prasyarat ACC Magang | Dicek saat ACC | Tidak dicek ulang bila ACC panel lain batal (M3); wawancara tidak menunggu prasyarat (M8) |
| Magang → Keputusan Akhir | ACC Magang syarat "layak berangkat" | Ditegakkan web dan server | Buntu karena syarat kepulangan (M2) |
| Magang → Status akhir / Evaluator | Progres Magang | Dihitung terpisah | Definisi berbeda; non-Taiwan tidak pernah lengkap (M4) |
| Magang ↔ Finance | Dana talangan, termin agensi | Dana talangan dibaca dari Finance | Termin agensi tidak diverifikasi Finance (I4); kolom lama di portal (M7) |
| Akademik → Magang | Asesmen keberangkatan, KHS/transkrip | KHS/transkrip terbaca | Asesmen tidak terhubung (M11) |
| Magang → Profil mahasiswa | Negara tujuan, peminatan | Disinkronkan | Pengosongan tidak ikut (M6) |
| Real-time | Perubahan panel lain ke layar Magang | Ada sejak commit realtime | Topik CRM, Akademik, dan Magang sendiri tidak didengar (F2) |

**I4. Termin agensi tidak diverifikasi Finance (Sedang).** Rapat Segmen 24 menyepakati status pembayaran penempatan "diinput dan diverifikasi bagian Finance". Saat ini Magang mengisi DP dan pelunasan agensi, sedangkan Finance hanya melihat. Perlu keputusan alurnya (K4).

---

## 6. Temuan: fungsi layar (web)

F1–F3 dari `/code-review`, diverifikasi dengan membaca kode. Ketiganya berasal dari langganan real-time yang ditambahkan di commit `af4d237` (branch ini), jadi termasuk regresi baru.

- **F1. Isian yang belum disimpan bisa hilang (Sedang) [code-review].** Panel Magang memuat ulang seluruh data setiap ada perubahan PMB, Finance, atau profil mahasiswa (dan saat jendela kembali aktif). Isian form Detail Penempatan dan catatan internal disimpan di state yang sama dengan data server, sehingga ikut tertimpa. Penundaan "sedang mengetik" hanya melindungi kotak teks yang sedang fokus; begitu staf berpindah ke pilihan atau tombol Simpan, isiannya bisa hilang.
- **F2. Daftar prasyarat dan ACC tidak ikut berubah (Sedang) [code-review].** Langganan hanya mendengar topik `pmb`, `finance`, `student`. ACC CRM (`crm`), ACC Akademik (`academic`), dan perubahan Magang oleh staf lain (`internship`) tidak memicu pembaruan, sehingga tombol ACC dan daftar prasyarat bisa basi sampai halaman dimuat ulang.
- **F3. Centang checklist bisa berbalik di layar (Sedang) [code-review].** Pemuatan ulang tidak membatalkan permintaan lama. Bila pemuatan dimulai sebelum PATCH centang selesai dan selesai sesudahnya, layar kembali menampilkan nilai lama padahal server menyimpan nilai baru.
- **F3b. Akademik melihat tombol ubah, tetapi server menolak (Sedang) [terbukti].** `isMagang` di web memasukkan peran Akademik, sedangkan server hanya menerima Magang dan superadmin. Probe: PATCH oleh Akademik → 403. Staf Akademik mendapat pesan gagal setiap kali mengubah.
- **F4. Kode yang tidak dipakai (Rendah).** `GET /magang/dashboard` (definisi dan status sendiri, M4) dan `PATCH /internship/schedule` (M5) tidak dipanggil web.
- **F5. Label rekomendasi (Rendah).** Layar: "Surat Rekomendasi Disdik"; ringkasan rapat: "rekomendasi Disnaker" (K6).
- **F6. Label Suhan (Rendah).** Belum memakai nama yang disepakati (K6).

---

## 7. Rencana perbaikan (tanpa mengubah alur yang sudah disepakati)

### Tahap 1 (P0): Tutup celah keamanan dan buntu keberangkatan

1. **Daftar kolom yang boleh diubah lewat `PATCH /internship`**, lengkap dengan tipe (boolean, teks, tanggal, bilangan ≥ 0). `isAcc`, `accAt`, `accBy`, `status`, `studentId`, dan `id` ditolak 400. Mahasiswa yang tidak ada → 404.
2. **Buntu keberangkatan** (menunggu K1). Usulan default: ACC Magang berarti **siap berangkat** (prasyarat + pra-paspor + dokumen keberangkatan). Berkas Kepulangan dipindah ke status terpisah, "Magang Selesai", yang tidak memengaruhi keputusan keberangkatan.
3. **Data sensitif per peran.** `ahliWaris*`, `passportNo`, `asuransiPolisNo`, dan nomor visa hanya dikirim ke Magang dan superadmin.
4. **Berkas Magang dan pasca-magang** hanya diunggah/dihapus Magang dan superadmin.
5. **ACC dan batal ACC** memakai kunci baris; audit hanya bila status benar-benar berubah; 404 bila data Magang belum ada.

### Tahap 2 (P1): Satu definisi, integrasi, dan real-time

6. **`lib/magang-checklist.ts`** sebagai satu-satunya definisi, dipakai ACC, `status.ts`, portal mahasiswa, dan dashboard. Suhan hanya untuk Taiwan, gap year hanya bila PMB menandainya.
7. **ACC dievaluasi ulang** saat checklist turun atau prasyarat batal (menunggu K2).
8. **Real-time.** Tambah topik `crm`, `academic`, dan `internship`. Pisahkan draf form dari data server. Abaikan respons yang datang terlambat. Samakan hak ubah di web dengan server (F3b).
9. **Negara tujuan** yang dikosongkan ikut dikosongkan di profil.

### Tahap 3 (P1): Audit trail dan backup

10. **Audit perubahan** isian Magang (nilai sebelum dan sesudah), wawancara, dan catatan asesmen. Data sensitif disamarkan di audit.
11. **Backup `00_Data/magang.json`** per mahasiswa: isian, wawancara, jadwal monitoring, asesmen, dan catatannya.

### Tahap 4 (P2): Penyempurnaan sesuai rapat

12. **Verifikasi Finance** untuk termin pembayaran agensi (menunggu K4).
13. **Asesmen keberangkatan** menjadi sumber checklist "Asesmen & Pengarahan" (menunggu K5). Nilai desimal dan catatan lintas mahasiswa diperbaiki (M12, M13).
14. **Urutan berkas Taiwan dan label** sesuai rapat (menunggu K6).
15. **Rapikan kode** yang tidak dipakai, dan berhenti menampilkan kolom dana talangan lama di portal.

---

## 8. Keputusan yang dibutuhkan dari PM

| Kode | Pertanyaan | Keputusan |
|---|---|---|
| K1 | Apakah ACC Magang berarti siap berangkat, atau magang selesai? | **Diputuskan (13 Des):** siap berangkat. Berkas kepulangan jadi penanda "magang selesai" |
| K2 | Bila checklist Magang turun atau ACC panel lain batal setelah ACC Magang, apakah ACC Magang dicabut otomatis? | **Diputuskan (13 Des):** ya, dicabut dan diaudit |
| K3 | Apakah wawancara baru boleh dicatat setelah prasyarat Magang terpenuhi? | **Diputuskan (13 Des):** tidak boleh; wawancara baru ditolak sampai prasyarat lengkap |
| K4 | Siapa yang menandai termin agensi lunas: Magang atau Finance? | **Diputuskan (13 Des):** Magang mengisi, Finance memverifikasi |
| K5 | Apakah nilai asesmen Akademik menentukan checklist asesmen Magang? Berapa nilai minimal? | **Diputuskan (13 Des):** tidak; checklist asesmen Magang tetap dicentang manual |
| K6 | Urutan 6 berkas Taiwan dikunci atau cukup ditampilkan? Label rekomendasi: Disdik atau Disnaker? Label Suhan resmi? | **Diputuskan (13 Des):** dilewati; urutan dan label dibiarkan seperti sekarang |

---

## 9. Uji regresi yang wajib lulus setelah perbaikan

- PATCH `isAcc`/`status`/`studentId` ditolak; ACC hanya lewat `POST /internship/acc`.
- Mahasiswa dengan prasyarat dan berkas keberangkatan lengkap bisa di-ACC Magang dan dinyatakan layak berangkat (sesuai K1).
- Dosen, finance, PMB tidak menerima NIK/rekening ahli waris dan nomor paspor; tidak bisa mengunggah atau menghapus berkas Magang.
- Mahasiswa Malaysia dengan semua syarat lengkap → status akhir Magang 100%.
- Setiap perubahan isian Magang dan wawancara muncul di audit trail.
- Backup per mahasiswa berisi `magang.json`.
- Layar Magang: isian form tidak hilang saat panel lain berubah; ACC CRM/Akademik dari staf lain langsung memperbarui daftar prasyarat.
- Tes lama `magang_prasyarat_wawancara_agensi` dan `magang_suhan_asesmen_taiwan` tetap lulus.
