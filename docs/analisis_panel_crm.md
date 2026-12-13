# Analisis Panel CRM

Tanggal: 4 Desember 2026
Cakupan: penyimpanan data dan backup, keamanan, integrasi dengan panel lain, real-time, dan kesesuaian dengan transkrip rapat (Segmen 7–10).
Sifat: analisis, lalu perbaikan Tahap 1–4 sudah diterapkan (4 Desember 2026). Lihat **Status penerapan** di bawah untuk checklist dan catatannya; bagian 0–9 adalah analisis awal sebelum perbaikan.

Metode:
- Membaca kode API, web, skema, dan backup yang menyentuh `crm_data`, `crm_logs`, dan `crm_documents`.
- Menjalankan probe ke API di database uji terpisah (bukan data dev/production). Hasil probe ditandai **[terbukti]**.

---

## Status penerapan (tracker)

Diperbarui: 8 Desember 2026. Tanda: `[x]` selesai, `[ ]` belum atau sebagian (lihat catatan). Rincian tiap tahap ada di bagian "Hasil penerapan Tahap N" di bawahnya.

### Tahap 1 (P0): Tutup celah keamanan dan kunci aturan

- [x] **1. Satu definisi checklist (12 item)**: `lib/crm-checklist.ts` dipakai ACC, batal ACC, PATCH, halaman Status, dan portal.
- [x] **2. Status dihitung sesudah keputusan ACC**: pencabutan ACC tercatat `CRM_ACC_REVOKED`.
- [x] **3. `PATCH /crm` hanya menerima kolom isian**: kolom lain ditolak 400 `CRM_FIELD_INVALID`.
- [x] **4. Unggahan mahasiswa tidak mencentang checklist**: pra-magang dan Tri Dharma.
- [x] **5. Catatan orang tua/industri**:
  - penulis dibatasi (CRM, PA, Magang, superadmin);
  - hapus diganti arsip;
  - tercatat di audit.
  - Catatan: tipe `industri_komunikasi` sempat ikut tertolak oleh validasi ini; diperbaiki di butir 23.
- [x] **6. Mahasiswa tidak bisa membaca endpoint staf** `/crm` dan `/crm/logs` (403).
- [x] **7. Berkas CRM dari staf**: hanya CRM/superadmin, dengan daftar `documentKey` resmi.
- [x] **8. Verifikasi, hapus, dan unduh berkas mencocokkan mahasiswa di URL**: route unduh diperbaiki (302).

### Tahap 2 (P1): Integrasi konsisten dan real-time

- [x] **9. Semua jalur yang menurunkan checklist mengevaluasi ulang ACC** lewat `withCrmRow` (K2 sementara: dicabut otomatis + audit).
- [x] **10. Status hafalan**: dasar dari hitungan PA; dispensasi CRM dicatat dan tidak ditimpa sinkron PA (K3 sementara).
- [x] **11. Hari praktik mengikuti hitungan presensi terbaru** (bisa turun): baru benar-benar selesai di Tahap 5 (R3).
- [x] **12. Perubahan daftar JSON memakai kunci baris**: ODS dari layar CRM digabung per sesi.
- [x] **13. Setoran dari portal mahasiswa memicu pembaruan real-time** di layar CRM.
- [x] **14. Tes otomatis**: `test/crm_tahap1.test.ts`, `test/crm_tahap2.test.ts`.

### Tahap 3 (P1): Audit trail dan backup

- [x] **15. Audit perubahan isian CRM** dengan nilai sebelum dan sesudah, untuk semua jalur (staf, portal, sinkron PA).
- [x] **16. Backup per mahasiswa menulis `00_Data/crm.json`**, termasuk catatan yang diarsipkan.
- [x] **17. Rekap untuk orang tua (unduh PDF atau cetak) tercatat** sebagai catatan komunikasi orang tua dan audit.
- [x] **18. Penyelarasan status lama**:
  - berjalan otomatis saat API start, dan aman diulang;
  - ACC tidak dicabut;
  - tiap baris yang diubah tercatat di audit.

### Tahap 4 (P2): Penyempurnaan sesuai rapat

- [ ] **19. Konten bulanan (sebagian)**: bulan dari daftar baku dan rekap per bulan **sudah**. Aturan checklist per bulan **menunggu K5**; checklist masih "minimal 1 video disetujui" supaya ACC yang ada tidak dicabut massal.
- [x] **20. ODS: status per sesi** (menunggu review, disetujui, perlu revisi) beserta catatan yang tampil di portal.
- [x] **21. Form catatan kasus di layar CRM**, dengan keterangan bahwa isinya terlihat mahasiswa (K6 sementara: ya).
- [x] **22. Validasi tautan `http(s)`**: semua setoran portal, tautan video pra-magang di form CRM, dan form Tri Dharma staf.
- [x] **23. Tipe catatan "komunikasi industri"**: diterima API dan tampil di daftar catatan industri.
- [x] **24. Kolom lama ditandai `@deprecated`** (kolom tetap ada). Pembacaan di web diarahkan ke kolom baru, dan route upload ganda kini 410.

### Tahap 5: temuan audit ulang 8 Desember 2026

Semua dibuktikan lewat API di database uji; R1, R2, dan R6 juga lewat browser. **R1–R17 sudah diperbaiki pada hari yang sama.** Uraian tiap butir adalah keadaan sebelum diperbaiki.

Cara menguji ulang:

- Tes API: `apps/api/test/crm_tahap5.test.ts` (23 tes).
- E2E lewat browser: `bash scripts/e2e/run.sh crm` (27 pemeriksaan, memakai database sementara di Docker).

Perilaku yang berubah:

- Kehadiran yang **baru turun** ke bawah 80% mencabut persetujuan kehadiran dan ACC CRM otomatis (pelaku audit: "Sistem"). Persetujuan lama yang sudah di bawah 80% tidak dicabut oleh sinkron ulang.
- Isian presensi manual yang lebih besar dari catatan presensi tetap dipertahankan.
- "Layak berangkat" dan persetujuan direktur yang baru butuh ACC PMB, CRM, Finance, Akademik, dan Magang. Bila ACC batal sesudahnya, layar Keputusan Akhir menampilkan peringatan; persetujuan tidak dicabut otomatis.
- Mahasiswa yang belum lunas DP tidak bisa menyetor atau mengunggah berkas CRM.
- Video untuk bulan mendatang ditolak.

**Tinggi**

- [x] **R1. Skrip di catatan monitoring ikut berjalan.** `logText` ditampilkan sebagai HTML tanpa disaring (`TabMonitoring.tsx`), dan tautan lampiran tidak divalidasi. Akun CRM, PA, atau Magang bisa menanam skrip yang membaca token login staf lain, termasuk superadmin.
- [x] **R2. Riwayat catatan hanya menampilkan 5 terbaru dari semua jenis.** `GET /crm` memakai `limit: 5`, dan layar tidak memanggil `/crm/logs`. Data tetap ada di database, tetapi tidak terlihat.
- [x] **R3. Koreksi presensi tidak menurunkan angka.** `syncAttendanceAggregate` memakai `Math.max` dengan angka lama: 4 dari 5 hadir dikoreksi menjadi alpha, CRM tetap 5/5. Persetujuan Kehadiran & Pembiasaan juga tidak dievaluasi ulang (ODS 5/35 dan piket 1/10 tetap disetujui).
- [x] **R4. Keputusan akhir tidak memeriksa ACC di server.** `students.overall_status` tidak pernah diperbarui (selalu AMAN), jadi API menerima keputusan evaluator dan direktur tanpa ACC CRM. Layar web sudah mencegahnya. ACC CRM yang dibatalkan sesudahnya juga tidak memengaruhi atau menandai persetujuan direktur.
- [x] **R5. Checklist video bisa selesai tanpa video.** Review video bulanan dengan `videoId` yang tidak ada, atau video pra-magang tanpa setoran, tetap mencentang checklist. Sebaliknya, `isPrammagangReport: false` tidak membatalkan checklist bila status videonya DISETUJUI.

**Sedang**

- [x] **R6. Dasbor CRM dan daftar mahasiswa mentok di 10/12** walau panelnya 12/12: `GET /students` tidak mengirim kolom video bulanan, Tri Dharma, dan status video pra-magang.
- [x] **R7. Setoran portal bisa hilang diam-diam.** Mengedit video yang sudah tidak ada dibalas "berhasil", tetapi tidak masuk daftar.
- [x] **R8. Kunci waiting list bisa dilewati** lewat setoran portal dan unggah dokumen (termasuk oleh staf CRM).
- [x] **R9. ACC tidak memakai kunci baris.** ACC dan pembatalan checklist yang bersamaan menghasilkan ACC dengan checklist tidak lengkap (1 dari 25 percobaan).
- [x] **R10. Semua peran staf, termasuk dosen, menerima data keuangan, PMB, dan catatan orang tua** lewat `GET /students/:id/crm`.
- [x] **R11. Presensi ODS**: presensi milik mahasiswa lain bisa diubah lewat URL yang salah, dan perubahannya tidak tercatat di audit. Route pra-magang berpola sama (dari kode, belum diuji).

**Rendah**

- [x] **R12. Tri Dharma** menerima judul kosong, tanggal asal, dan (dari staf) status sembarang.
- [x] **R13. Hapus laporan ODS oleh staf** menyisakan `hasReport: true` dan `reviewStatus: DISETUJUI`.
- [x] **R14. Video bulanan** bisa dipindah ke bulan yang sudah disetujui (dobel) dan disetor untuk bulan mendatang.
- [x] **R15. Respons API**: mahasiswa tidak ada dibalas 500; membatalkan ACC yang belum ada tetap menulis audit pencabutan.

**Ditemukan saat memperbaiki**

- [x] **R16. Mahasiswa tidak bisa menghapus berkasnya sendiri** di portal (selalu 403), karena route hapus khusus staf mendahului route yang benar.
- [x] **R17. Token unduh berkas ikut terkirim ke situs luar** bila tautan yang ditampilkan bukan berkas di server sendiri (`getFileUrl`).

**Perlu keputusan PM**

- **K8.** Monitoring orang tua/industri bisa ditandai selesai tanpa satu pun catatan. Wajib minimal satu catatan?
- **K9.** Sesi ODS bisa ditandai selesai tanpa berkas laporan. Wajib ada laporan?

### Temuan analisis dan statusnya

| Kode | Status | Ditutup di | Catatan |
|---|:--:|---|---|
| C1 | Selesai | Tahap 1 (1, 2) | Daftar mahasiswa dan dasbor ikut sama sejak Tahap 5 (R6) |
| C2 | Selesai | Tahap 1 (4), Tahap 2 | Laporan ODS mahasiswa juga menunggu review |
| C3 | Selesai | Tahap 1 (3) | |
| C4 | Selesai | Tahap 2 (9) | |
| C5 | Selesai | Tahap 2 (10) | Menunggu keputusan final K3 |
| C6 | Selesai | Tahap 5 (R3) | |
| C7 | Selesai | Tahap 2 (12) | |
| C8 | Selesai | Tahap 1 (5) | Edit catatan belum ada (hapus = arsip) |
| C9 | Selesai | Tahap 3 | Ringkasan dashboard menambah hitungan `proses` dan `butuhPerhatian` |
| C10 | Selesai | Tahap 3 (18) | 3 baris data seed diselaraskan saat start |
| S1 | Selesai | Tahap 1 (5) | |
| S2 | Selesai | Tahap 1 (6) | |
| S3 | Selesai | Tahap 1 (3) | |
| S4 | Selesai | Tahap 1 (7) | |
| S5 | Selesai | Tahap 1 (8) | |
| S6 | Selesai | Tahap 4 (22) | |
| S7 | Selesai | Tahap 4 (tambahan) | Sinkron kehadiran hanya CRM, superadmin, Akademik |
| B1 | Selesai | Tahap 3 (15) | |
| B2 | Selesai | Tahap 1 (5) | |
| B3 | Selesai | Tahap 3 (16) | |
| B4 | Belum | – | Perlu keputusan: cukup tautan, atau video diunggah ke server |
| B5 | Selesai | Tahap 3 (17) | |
| B6 | Belum | – | Foto lampiran yang catatannya batal disimpan masih tersisa; perlu pembersihan berkala |
| F1 | Selesai | Tahap 4 (21) | |
| F2 | Sebagian | Tahap 4 (19) | Menunggu K5 |
| F3 | Selesai | Tahap 4 (20) | |
| F4 | Selesai | Tahap 4 (24) | |
| F5 | Selesai | Tahap 4 (24) | |
| F6 | Selesai | Tahap 4 (23) | |

### Keputusan PM yang masih terbuka

Default yang dipakai sementara:

| Kode | Default sementara | Dampak bila PM memilih lain |
|---|---|---|
| K1 | 12 item | Satu konstanta di `lib/crm-checklist.ts` dan `utils/panel-logic.ts` |
| K2 | ACC dicabut otomatis + audit | Bila memilih "tanda perlu ditinjau": butuh kolom, notifikasi, dan tampilan baru |
| K3 | Hitungan PA sebagai dasar; CRM boleh dispensasi | Bila CRM hanya melihat: tombol setujui di tab Hafalan dihapus. Jumlah kalimat belum dihitung |
| K4 | CRM, PA, dan Magang menulis catatan; CRM dan superadmin mengarsipkan | Daftar `CRM_LOG_WRITERS` |
| K5 | Belum diterapkan (rekap saja) | Aturan checklist per bulan dan bulan mulai rekap (sementara: bulan data mahasiswa masuk sistem) |
| K6 | Catatan kasus terlihat mahasiswa | Sembunyikan bagian itu di portal |
| K7 | Tri Dharma per mahasiswa | – |

### Di luar CRM, ditemukan saat pengujian

- [x] `PATCH`/`DELETE /attendance/academic-data/:studentId` (rekap kehadiran manual) dulu bisa dipakai semua staf. Sejak 13 Desember 2026 hanya Akademik dan superadmin; angka divalidasi, tercatat di audit, dan penurunan kehadiran ikut mengevaluasi persetujuan CRM.
- [ ] 20 route tulis presensi lain (sesi, catatan massal, piket, baris pagi, presensi mata kuliah) masih tanpa pemeriksaan peran: staf mana pun bisa mengubahnya. Akun mahasiswa sudah diblokir penjaga umum. Perlu dipetakan peran pemakainya dulu (analisis panel Kehadiran).
- `students.overall_status` tidak pernah diperbarui (selalu AMAN), padahal masih dipakai filter daftar mahasiswa.

- Menghapus mahasiswa yang pernah mengunggah lewat portal gagal: FK `audit_logs.user_id` mengunci akun mahasiswanya.
- `test/baris_pagi_hybrid.test.ts` dan `test/selfie_attendance.test.ts` memanggil `http://127.0.0.1:3001` (server dev sungguhan) dan memakai user id 32 yang di-hardcode. Perlu diubah ke `app.handle(...)`.
- Uji browser per peran: unduh CSV PDDIKTI (Akademik) gagal karena modal tidak punya pembuka. Masalah lama.
- [x] **5 tes lama yang selalu gagal sudah diperbaiki (5 Desember 2026).** Perbaikannya di file tes, bukan di kode aplikasi. Hasilnya, seluruh tes API lulus: 305 lulus, 0 gagal.
  - `academic_period_curriculum_krs.test.ts` (TC-AKD-02/03/04):
    - Sebelumnya tes bergantung pada kurikulum dan periode 2026/2027 Ganjil dari data seed.
    - Sekarang tes membuat sendiri periode aktif, kurikulum + paket semester 1, dan mahasiswa aktif.
    - Periode aktif semula dipulihkan di akhir tes.
    - Uji rollover dulu menaikkan semester **semua mahasiswa aktif** secara permanen. Sekarang nilainya dikembalikan setelah tes.
  - `akd05_presensi_real_16sesi.test.ts`:
    - Sebelumnya tes memakai mahasiswa id 10 dan mata kuliah id 17 dari seed, lalu **mengubah program/rombel keduanya**. Tes juga memanggil server di port 3001.
    - Sekarang tes membuat sendiri dosen, mahasiswa, mata kuliah praktik, dan 16 pertemuan, lalu memanggil lewat `app.handle`.
  - `fin02_e2e_simulation.test.ts`:
    - Sebelumnya tes memanggil endpoint keuangan tanpa token (401) dan memakai mahasiswa id 11.
    - Sekarang tes membuat mahasiswa uji dan memanggil endpoint dengan token staf Keuangan.
    - Data keuangan uji dihapus di akhir tes.

---

## 0. Ringkasan

Alur CRM yang dibahas di rapat sudah ada semua: monitoring hafalan, kehadiran beserta PDF untuk orang tua, ODS 5 kali, Tri Dharma, pra-magang, konten bulanan, catatan orang tua/industri, dan unggah mandiri mahasiswa. Masalahnya ada pada **aturan di belakangnya**:

1. **Empat definisi "checklist lengkap" yang berbeda.**
   - Web: 12 item.
   - API ACC: 10 item.
   - API PATCH: 12 item.
   - Halaman Status: 10 item.

   Akibatnya ACC bisa diberikan lewat API dengan 10 item. Setelah itu, perubahan apa pun yang tidak berhubungan, misalnya catatan, mencabut ACC tanpa jejak. Status malah tertinggal sebagai "ACC" padahal `isAcc` sudah false.
2. **Mahasiswa bisa mencentang sendiri** Laporan Pra-Magang dan Tri Dharma cukup dengan mengunggah PDF, tanpa review CRM.
3. **Catatan orang tua/industri** bisa ditulis dan **dihapus permanen oleh staf panel mana pun**, tanpa audit.
4. **Mahasiswa bisa membaca catatan internal CRM tentang dirinya**, termasuk isi catatan masalah keluarga.
5. **Perubahan isian CRM tidak masuk audit trail.** Yang tercatat hanya ACC dan berkas.
6. **Backup per mahasiswa belum memuat data CRM.** Isinya hanya berkas, sedangkan ODS, tautan video, Tri Dharma, dan catatan tidak ikut.

| Area | Penilaian |
|---|---|
| Kesesuaian dengan transkrip | Sebagian besar sesuai. 2 poin baru sebagian (konten bulanan, review per ODS) |
| Penyimpanan data | Tersimpan di DB, tetapi ada jalur yang menimpa atau menghapus tanpa jejak |
| Backup | Dump DB lengkap. Folder backup per mahasiswa tanpa data CRM |
| Keamanan | 6 celah, 3 di antaranya prioritas tinggi |
| Integrasi | ACC CRM dipakai Magang dan Evaluator, tetapi bisa tidak sinkron dengan checklist |
| Real-time | Setoran dari portal mahasiswa tidak memicu pembaruan layar CRM |

---

## Hasil penerapan Tahap 1 (4 Desember 2026)

Keputusan PM belum ada, jadi dipakai usulan default di bagian 8: **K1 = 12 item**, **K4 = CRM, PA, dan Magang menulis; CRM dan superadmin mengarsipkan**.

| No | Yang diterapkan | Berkas |
|:--:|---|---|
| 1 | `computeCrmChecklist` (12 indikator, sama dengan web) dipakai PATCH, ACC, batal ACC, halaman Status, dan progres portal mahasiswa. Label daftar mahasiswa CRM diubah menjadi "(12)" | `lib/crm-checklist.ts`, `routes/student/status.ts`, `routes/mahasiswa.ts` |
| 2 | Status dihitung sesudah keputusan ACC (tidak ada lagi `isAcc = false` dengan status "ACC"). Pencabutan otomatis tercatat `CRM_ACC_REVOKED` beserta item yang belum lengkap. `DELETE /crm/acc` dan `POST /crm/cancel-acc` memakai satu fungsi | `routes/student/crm.ts` |
| 3 | `PATCH /crm` hanya menerima 12 kolom form dengan tipe yang diperiksa. Kolom lain ditolak 400 `CRM_FIELD_INVALID` | `routes/student/crm.ts` |
| 4 | Unggahan mahasiswa untuk laporan pra-magang dan Tri Dharma tidak mencentang checklist. Mahasiswa yang menghapus berkas Tri Dharma tidak membatalkan persetujuan CRM | `routes/student/documents.ts` |
| 5 | Catatan: menulis hanya CRM, PA, Magang, dan superadmin; `logType` divalidasi; isi wajib. Hapus = arsip (kolom baru `crm_logs.archived_at` dan `archived_by`, dibuat otomatis saat API start), foto tidak dihapus. Tercatat `CRM_LOG_CREATED` dan `CRM_LOG_ARCHIVED`. Menyimpan catatan **tidak lagi menandai monitoring selesai** di API, sesuai perilaku web sejak commit `0d4c8d8` | `routes/student/crm.ts`, `db/schema/crm.ts`, `db/index.ts` |
| 6 | Akun mahasiswa ditolak (403) di `GET /students/:id/crm` dan `/crm/logs`. Portal, daftar berkas, dan rekap kehadiran tetap terbuka | `middleware/access-guard.ts` |
| 7 | Berkas CRM dari staf (unggah dan hapus): hanya CRM dan superadmin, dengan daftar jenis dokumen resmi (termasuk `tri_dharma_<id>_report`) | `routes/student/documents.ts`, `routes/student/crm.ts` |
| 8 | Verifikasi, hapus, dan unduh berkas CRM mencocokkan berkas dengan mahasiswa di URL. Route unduh kini mengarahkan (302) ke `/files/:id/download` | `routes/student/crm.ts` |

Hasil uji:
- `test/crm_tahap1.test.ts`: 18 tes lulus.
- Seluruh tes API: 277 lulus, 6 gagal; keenamnya sama dengan daftar gagal lama.
- Tes web 207 lulus; pengecekan tipe API dan web tanpa error baru.
- Uji browser per peran (34 layar): tanpa 401/403 atau error JS.
- Uji browser alur CRM: tambah catatan lalu hapus berhasil; baris tetap ada di DB sebagai arsip, dan audit tercatat.

Catatan dari pengujian:
- Mahasiswa seed id 1 berstatus "Sudah ACC" dengan progres 1/12 (C10). Pada simpan isian CRM berikutnya, ACC ini akan dicabut otomatis. Ini sama dengan perilaku lama, tetapi sekarang tercatat di audit. Jalankan query di C10 di server sebelum rilis.
- **Masalah lama di luar CRM:** menghapus mahasiswa yang pernah mengunggah lewat portal gagal, karena `audit_logs.user_id` mengunci akun mahasiswanya. Belum diubah, karena menyangkut keputusan penyimpanan audit.

---

## Hasil penerapan Tahap 2 (4 Desember 2026)

Keputusan PM belum ada. Dua keputusan dipakai **berbeda dari usulan awal**, supaya fungsi yang sudah berjalan tidak berubah:

- **K2 = ACC dicabut otomatis dan dicatat di audit.**
  - Ini perilaku yang sudah ada di Tahap 1, sekarang berlaku di semua jalur.
  - Usulan "tanda perlu ditinjau ulang" butuh kolom, notifikasi, dan tampilan baru. Selama itu belum ada, Magang dan Evaluator tidak boleh melihat ACC dengan checklist yang tidak lengkap.
- **K3 = hitungan PA menjadi dasar, dan CRM tetap boleh memberi dispensasi.**
  - Layar CRM sudah memakai tombol "Setujui Hafalan" untuk dispensasi di bawah target, jadi tombol itu tidak dihapus.
  - Keputusan CRM yang **berbeda** dari hitungan PA ditandai sebagai keputusan manual. Sinkron PA tidak menimpanya.
  - Keputusan CRM yang **sama** dengan hitungan PA kembali mengikuti PA.
  - Jumlah kalimat belum ikut dihitung.

| No | Yang diterapkan | Berkas |
|:--:|---|---|
| 9 | Fungsi `withCrmRow` menjalankan perubahan CRM dalam transaksi, lalu menghitung ulang status (dan mencabut ACC bila perlu) dengan aturan Tahap 1. Dipakai oleh: <br>• PATCH CRM; <br>• review video pra-magang dan bulanan; <br>• simpan, review, dan hapus Tri Dharma; <br>• unggah dan hapus berkas CRM; <br>• sinkron hafalan PA; <br>• 5 route setoran portal mahasiswa. <br>Pencabutan tercatat `CRM_ACC_REVOKED` beserta penyebabnya | `lib/crm-store.ts`, `routes/student/crm.ts`, `routes/student/documents.ts`, `routes/student/pa.ts`, `routes/mahasiswa.ts` |
| 10 | Status hafalan: <br>• kolom baru `crm_data.vocab_override_by` dan `vocab_override_at` (dibuat otomatis saat API start); <br>• keputusan CRM tercatat `CRM_VOCAB_DECIDED` dengan hitungan PA saat itu; <br>• tab Hafalan menampilkan keterangan bila persetujuan berupa dispensasi; <br>• teks "1 dari 10" diperbaiki menjadi "1 dari 12" | `lib/crm-store.ts`, `routes/student/crm.ts`, `routes/student/pa.ts`, `db/schema/crm.ts`, `db/index.ts`, `components/panels/crm/TabHafalan.tsx` |
| 11 | Hari praktik mengikuti hitungan presensi terbaru, jadi bisa turun saat presensi dikoreksi. Jumlah hadir tidak melebihi total. Bila belum ada sesi presensi sama sekali, angka lama tidak ditimpa | `routes/attendance.ts` |
| 12 | Baris `crm_data` dikunci (`SELECT … FOR UPDATE`) selama perubahan. Hasil uji: 10 setoran video bulanan bersamaan, semuanya tersimpan. ODS dari layar CRM digabung per sesi: <br>• sesi yang tidak dikirim tetap seperti semula; <br>• tanda "ada laporan" dari unggahan mahasiswa tidak tertimpa layar yang dibuka lebih dulu | `routes/student/crm.ts`, `routes/student/documents.ts` |
| 13 | Setiap perubahan lewat `withCrmRow`, termasuk dari portal mahasiswa, mengirim `notifyChange("crm", studentId)` | `lib/crm-store.ts` |
| 14 | Tes otomatis Tahap 2 | `test/crm_tahap2.test.ts` |

Perubahan perilaku yang perlu diketahui staf:
- Laporan ODS yang diunggah mahasiswa hanya menandai "ada laporan". Sesi baru dianggap selesai setelah tim CRM mencentangnya (sesuai rapat: menunggu review). Unggahan oleh tim CRM tetap seperti sebelumnya.
- Menghapus berkas laporan ODS juga menghapus tanda "ada laporan" pada sesi itu.

Hasil uji:
- `test/crm_tahap2.test.ts`: 10 tes lulus. `crm_tahap1` dan `crm_waiting_guard` tetap lulus.
- Seluruh tes API (tanpa 2 file yang dijelaskan di bawah): 280 lulus, 5 gagal. Kelimanya sama dengan daftar gagal lama.
- Tes web 207 lulus. Pengecekan tipe API dan web: 0 error.
- Uji browser per peran: 34/35. Yang gagal tetap modal unduh PDDIKTI yang sudah diketahui.
- Uji browser alur CRM: catatan tambah/arsip, tombol ACC nonaktif saat checklist belum lengkap, dan dispensasi hafalan (setujui lalu batalkan, cek DB dan audit). Semua lulus, tanpa 4xx/5xx atau error JS.

Catatan dari pengujian:
- **Error tipe sebelum Tahap 2:**
  - Penyebab: `denyStudentRead` (perubahan 3 Desember) membuat tipe respons Eden tidak mengenali `.data`, sehingga muncul 25 error tipe di 9 berkas web.
  - Perbaikan: balasan penolakannya diberi `as never`. Perilaku saat runtime tidak berubah.
  - Berkas: `lib/student-access.ts`.
- **Dua tes lama memanggil server sungguhan:**
  - `test/baris_pagi_hybrid.test.ts` dan `test/selfie_attendance.test.ts` memakai `fetch("http://127.0.0.1:3001")`, bukan app di dalam proses.
  - Saat server dev menyala, kedua tes ini mengirim request ke API dev dan database dev. Pada pengujian ini semua request ditolak 401, jadi tidak ada data yang tertulis.
  - Keduanya juga memakai user id 32 yang di-hardcode.
  - Disarankan diubah ke pola `app.handle(...)` seperti tes lain.

---

## Hasil penerapan Tahap 3 (4 Desember 2026)

| No | Yang diterapkan | Berkas |
|:--:|---|---|
| 15 | `withCrmRow` membandingkan baris CRM sebelum dan sesudah perubahan, lalu mencatat kolom yang berubah (tanpa status/ACC, yang punya audit sendiri). Aksi: <br>• `CRM_DATA_UPDATED`, `CRM_ODS_UPDATED`, `CRM_ODS_REVIEWED`; <br>• `CRM_VIDEO_SUBMITTED`, `CRM_VIDEO_REVIEWED`, `CRM_VIDEO_DELETED`; <br>• `CRM_TRI_DHARMA_SUBMITTED`, `_SAVED`, `_REVIEWED`, `_DELETED`; <br>• `CRM_VOCAB_SYNCED`. <br>Setoran mahasiswa tercatat atas nama akun mahasiswanya | `lib/crm-store.ts`, `routes/student/crm.ts`, `routes/mahasiswa.ts`, `routes/student/pa.ts` |
| 16 | `00_Data/crm.json` di folder backup tiap mahasiswa berisi: <br>• `crm_data`; <br>• seluruh catatan, termasuk yang diarsipkan, dengan nama penulis; <br>• daftar berkas CRM. <br>Ikut ditulis bila filter panel kosong atau `crm`. `pmb.json` tetap file data pertama | `modules/backup/service/crm-snapshot.ts`, `backup.service.ts` |
| 17 | Endpoint baru `POST /students/:id/crm/rekap-orang-tua` (CRM, PA, Magang, superadmin). Halaman rekap memanggilnya setelah **Eksport Rekap** (PDF) dan **Cetak**. Hasilnya: <br>• catatan `orang_tua_komunikasi` berisi progres saat itu dan pesan untuk orang tua (aman dari HTML); <br>• audit `CRM_PARENT_REPORT_CREATED` | `routes/student/crm.ts`, `app/dashboard/students/[id]/crm/rekap-pdf/page.tsx` |
| 18 | `alignCrmStatus()` dijalankan oleh `ensureDatabaseSchema` saat API start: <br>• hanya baris yang statusnya tidak sesuai ACC/checklist yang diubah; <br>• ACC tidak dicabut; <br>• tiap perubahan tercatat `CRM_STATUS_ALIGNED` (aktor "Sistem"). <br>Di DB uji: 3 baris seed diselaraskan | `lib/crm-maintenance.ts`, `db/index.ts` |
| C9 | `/dashboard/summary` menambah `crm.proses` dan `crm.butuhPerhatian`. Kunci lama tetap ada | `routes/dashboard.ts` |

---

## Hasil penerapan Tahap 4 (4 Desember 2026)

| No | Yang diterapkan | Berkas |
|:--:|---|---|
| 19 | Bulan video konten harus Januari–Desember (huruf besar/kecil disamakan). Tahun 2020 sampai tahun depan; tanpa bulan berarti bulan berjalan (WIB). <br>Rekap per bulan (`monthlyRecap`: disetujui, menunggu, perlu revisi, belum disetor) ada di respons CRM dan portal, dan tampil di tab Pra Magang serta portal. <br>Rentang rekap: bulan data mahasiswa masuk sistem (atau setoran paling awal) sampai bulan berjalan, maksimal 36 bulan. **Aturan checklist tidak diubah** (menunggu K5) | `lib/crm-content.ts`, `routes/mahasiswa.ts`, `routes/student/crm.ts`, `components/panels/crm/MonthlyVideoRecap.tsx` |
| 20 | `POST /students/:id/crm/review-ods`: <br>• **disetujui** wajib ada tanggal dan industri; <br>• **perlu revisi** wajib ada catatan. <br>Unggahan laporan mahasiswa membuat sesi berstatus "menunggu review". Centang selesai di layar CRM tetap berfungsi dan otomatis menjadi "disetujui". Kolom review hanya diatur server, jadi layar lama tidak bisa menimpanya. <br>Tab ODS CRM: lencana status dan tombol **Minta Revisi**. Portal: status dan catatan revisi | `routes/student/crm.ts`, `routes/student/documents.ts`, `TabOds.tsx`, `app/mahasiswa/panel/crm/page.tsx` |
| 21 | Kartu **Catatan Kasus & Pendampingan** di atas tab Monitoring (centang kasus aktif + ringkasan), dengan keterangan bahwa isinya terlihat mahasiswa | `TabMonitoring.tsx` |
| 22 | Tautan non-`http(s)` (mis. `javascript:`) ditolak 400 untuk: <br>• video pra-magang dan bulanan (portal); <br>• laporan/dokumentasi Tri Dharma (portal; berkas internal `/files/...` tetap boleh); <br>• `pramagangVideoLink` di PATCH CRM; <br>• laporan/dokumentasi Tri Dharma dari form staf CRM | `lib/crm-content.ts`, `routes/mahasiswa.ts`, `routes/student/crm.ts` |
| 23 | `industri_komunikasi` diterima API dan tampil di daftar Catatan Industri. Layar CRM sudah menawarkan pilihan ini sejak awal, tetapi validasi Tahap 1 sempat menolaknya | `routes/student/crm.ts`, `TabMonitoring.tsx` |
| 24 | Kolom lama diberi `@deprecated` di skema (kolom tetap ada). <br>Daftar mahasiswa CRM dan dasbor Evaluator memakai `calculateCrmChecklist`; sebelumnya keduanya masih menghitung 10 item dan membaca kolom lama. <br>Tab ODS Kehadiran dan PDF rekap tidak lagi membaca `isOdsReport`. <br>`POST /crm/upload/:documentKey` (tidak dipakai web, mencentang tanpa review) kini 410 `CRM_UPLOAD_ROUTE_MOVED` | `db/schema/crm.ts`, `app/dashboard/students/page.tsx`, `EvaluasiFinalisasiDashboard.tsx`, `kehadiran/detail/TabODS.tsx`, `StudentProgressReportSheet.tsx`, `routes/student/crm.ts` |
| S7 | `POST /crm/kehadiran/sync` hanya untuk CRM, superadmin, dan Akademik. Tombol "Sinkronkan" hanya tampil untuk pengguna yang bisa mengedit | `routes/student/crm.ts`, `TabKehadiran.tsx` |

Perubahan perilaku yang perlu diketahui staf:
- Bulan video konten di luar Januari–Desember dan tautan selain `http(s)` ditolak dengan pesan yang jelas.
- Laporan ODS dari mahasiswa tampil "Menunggu Review"; tim CRM menyetujui (centang) atau meminta revisi dengan catatan.
- Tombol "Sinkronkan" di tab Kehadiran tidak tampil untuk peran yang hanya melihat.
- Daftar mahasiswa CRM dan dasbor Evaluator kini menghitung 12 item. Angka progres bisa turun untuk mahasiswa yang belum punya video bulanan atau Tri Dharma yang disetujui.

Hasil uji Tahap 3–4:
- `test/crm_tahap34.test.ts`: 17 tes lulus. Seluruh tes CRM (Tahap 1–4 + waiting guard): 48 lulus.
- Seluruh tes API dengan semua perubahan final (tanpa 2 file live-server): 297 lulus, 5 gagal. Kelimanya sama dengan daftar gagal lama.
- Tes web 207 lulus. Pengecekan tipe API dan web: 0 error.
- Uji browser Tahap 3–4: 10/10. Cakupannya:
  - catatan kasus;
  - catatan komunikasi industri;
  - minta revisi ODS;
  - rekap bulanan di CRM dan portal;
  - cetak rekap tercatat di audit;
  - revisi dan catatan kasus terlihat di portal;
  - tanpa 4xx/5xx atau error JS.
- Regresi browser: per peran 34/35 (yang gagal tetap modal PDDIKTI); alur catatan/ACC 5/5; dispensasi hafalan 6/6.
- Image web untuk uji browser dibangun sebelum perubahan S7 dan validasi Tri Dharma staf. Keduanya diperiksa lewat tes API dan pengecekan tipe, belum lewat browser.

---

## 1. Kesesuaian dengan transkrip rapat

| No | Kebutuhan di rapat | Keadaan sekarang | Status |
|:--:|---|---|:--:|
| 1 | CRM melihat status kelulusan berkas, progres, referral, dan keuangan | Tab Registrasi Awal membaca data PMB dan Finance | Sesuai |
| 2 | Hafalan kosakata dan kalimat diinput PA saat setoran; CRM hanya memantau | PA menginput di `pa_hafalan_sessions`, dan CRM membacanya. Namun CRM **juga punya tombol setujui hafalan**, sementara sinkron PA menimpa nilai yang sama (lihat I3) | Sebagian |
| 3 | CRM memantau syarat minimal kehadiran | Tab Kehadiran: kuliah ≥ 90%, pembiasaan ≥ 80% per jenis | Sesuai |
| 4 | Rekap kehadiran bisa diekspor ke PDF untuk orang tua | Ada (`/dashboard/students/:id/crm/rekap-pdf`, jsPDF). Pengiriman ke orang tua tidak tercatat | Sesuai, bisa ditingkatkan |
| 5 | ODS 5 kali; laporan dibuat per pelaksanaan; menunggu review sebelum dianggap selesai | Unggah per sesi ada. Sesi selesai bila tanggal, industri, dan centang CRM terisi. **Belum ada status "perlu revisi" beserta catatan per sesi** untuk mahasiswa | Sebagian |
| 6 | Tri Dharma (PKM/penelitian) di sekolah mitra atau desa binaan, dengan bukti | Ada form dan review. Unggah PDF oleh mahasiswa langsung mencentang (C2) | Sesuai, ada celah |
| 7 | Pra-magang: tanggal, industri, tautan video konten | Ada, termasuk review video. Unggah PDF laporan langsung mencentang (C2) | Sesuai, ada celah |
| 8 | Wajib satu video konten **setiap bulan**, diunggah mandiri | Unggah mandiri ada. Namun **satu video yang disetujui sudah membuat checklist selesai selamanya**; tidak ada pemantauan bulan yang terlewat | Sebagian |
| 9 | Catatan penanganan masalah bersama orang tua dan industri | Ada (`crm_logs`). Tipe industri hanya "masalah", tanpa "komunikasi" | Sesuai |
| 10 | Mahasiswa mengunggah sendiri laporan ODS, pra-magang, Tri Dharma, dan konten | Ada di portal mahasiswa | Sesuai |
| 11 | Satu akun bisa memegang beberapa peran | Pemeriksaan peran memakai `hasRole` | Sesuai |

---

## 2. Temuan: integritas data dan aturan bisnis

### C1. Empat definisi "checklist CRM lengkap" (Tinggi) [terbukti]

| Tempat | Jumlah item | Lokasi |
|---|:--:|---|
| Web panel dan dashboard CRM | 12 (termasuk video bulanan dan Tri Dharma) | `apps/web/src/utils/panel-logic.ts:14` |
| API `PATCH /crm` (hitung status dan cabut ACC) | 12 | `apps/api/src/routes/student/crm.ts:427` |
| API `POST /crm/acc` (syarat ACC) | 10 | `crm.ts:1078` |
| API batal ACC (`DELETE /crm/acc` dan `POST /crm/cancel-acc`, dua route kembar) | 10 | `crm.ts:1160`, `crm.ts:1243` |
| Halaman Status mahasiswa | 10 | `routes/student/status.ts:162` |

Probe:
1. ACC diberikan dengan 10 dari 12 item: **berhasil (200)**.
2. Setelah itu, `PATCH` yang hanya mengisi catatan kasus menghasilkan `isAcc = false` dengan `status = "ACC"`. Tidak ada catatan audit `CRM_ACC_REVOKED`.

Penyebab status tertinggal: status dihitung dari `isAcc` lama sebelum ACC dicabut (`crm.ts:482` dan `crm.ts:486`).

Dampak:
- Magang (`lib/magang-prerequisites.ts`) dan Evaluator membaca `crm_data.is_acc`, sehingga syarat lanjut bisa berubah tanpa ada orang yang tahu.
- Dashboard menampilkan status ACC untuk mahasiswa yang sebenarnya belum ACC.
- Panel CRM dan halaman Status menampilkan progres yang berbeda.

### C2. Unggahan mahasiswa langsung mencentang checklist (Tinggi) [terbukti]

`routes/student/documents.ts:410` menjalankan aturan ini untuk semua pengunggah, termasuk mahasiswa:
- `pramagang_report` / `pramagang` → `isPrammagangReport = true`
- `tri_dharma*` → `isTriDharma = true`

Probe: mahasiswa mengunggah PDF apa saja, dan kedua flag berubah dari false ke true.

Ini bertentangan dengan keputusan rapat bahwa setoran mahasiswa menunggu review. Portal mahasiswa sendiri menampilkan label "Menunggu" untuk unggahan ini, padahal checklist staf sudah hijau.

### C3. `PATCH /students/:id/crm` menerima kolom apa saja (Tinggi) [terbukti]

Body `t.Record(t.String(), t.Any())` langsung disalin ke `insert`/`update` (`crm.ts:346`, `crm.ts:419`).

Probe: akun CRM mengirim `{ monthlyVideos: [], isMonthlyVideo: true, isTriDharma: true, accBy: <id staf Finance> }`.
- Hasilnya 200.
- Setoran video bulanan mahasiswa **terhapus** (1 menjadi 0).
- Checklist video tercentang tanpa ada video.
- `accBy` terisi orang lain.

Kolom yang seharusnya hanya diubah lewat jalur khusus ikut terbuka: `isAcc`, `accAt`, `accBy`, `status`, `monthlyVideos`, `triDharmaDetails`, `pramagangVideoStatus`, `*ReviewedBy`, dan `practiceDays*`.

Web saat ini hanya mengirim kolom yang wajar. Yang terbuka adalah API-nya.

### C4. ACC tidak dievaluasi ulang saat checklist turun lewat jalur lain (Sedang)

Jalur di bawah ini menurunkan checklist tanpa memeriksa ACC:

| Jalur | Lokasi |
|---|---|
| Review video pra-magang → "perlu revisi" | `crm.ts:507` |
| Review video bulanan → "perlu revisi" | `crm.ts:573` |
| Review atau hapus Tri Dharma | `crm.ts:798`, `crm.ts:877` |
| Hapus berkas CRM | `crm.ts:1549` |
| Sinkron hafalan PA (`syncVocabWithCrm`) | `routes/student/pa.ts:44` |

Hasilnya, ACC tetap berdiri walau checklist sudah tidak lengkap. Sebaliknya, jalur `PATCH` mencabutnya diam-diam (C1). Tidak ada satu aturan yang konsisten.

### C5. Sumber nilai `isVocabComplete` ganda (Sedang)

- PA: setiap sesi hafalan menghitung ulang `isVocabComplete` dari total kosakata ≥ target (default 500). Jumlah kalimat tidak dihitung.
- CRM: tombol "setujui hafalan" (`TabHafalan.tsx:323`) menulis kolom yang sama.

Yang terakhir menulis yang menang. Persetujuan manual CRM bisa terhapus oleh sesi PA berikutnya, dan sebaliknya. Padahal di rapat disepakati CRM hanya memantau.

### C6. Hari praktik tidak pernah turun (Rendah)

`syncAttendanceAggregate` memakai `Math.max(lama, baru)` untuk `practiceDaysTotal` dan `practiceDaysPresent` (`routes/attendance.ts:3310`). Bila presensi yang salah dihapus, angka di CRM tetap tinggi.

### C7. Daftar setoran (JSONB) rawan saling timpa (Sedang)

`odsDetails`, `monthlyVideos`, dan `triDharmaDetails` diubah dengan pola baca–ubah–tulis seluruh array tanpa kunci baris. Contoh:
- Mahasiswa menyetor video saat CRM sedang me-review: salah satu perubahan hilang.
- `TabOds` menyimpan seluruh array ODS dari state layar. Bila layar CRM sudah lama terbuka, tanda `hasReport` dari unggahan mahasiswa yang masuk sesudahnya bisa tertimpa.

### C8. Catatan CRM bisa dihapus permanen; flag monitoring tidak ikut (Sedang) [terbukti]

- `DELETE /crm/log/:logId` menghapus baris dan **file foto lampirannya** secara permanen (`crm.ts:993`), tanpa audit.
- Setelah catatan orang tua dihapus, `isMonitoringParent` tetap true.
- Catatan tidak bisa diedit. Satu-satunya cara memperbaiki salah ketik adalah hapus lalu buat ulang.

### C9. Status yang ditulis CRM tidak dihitung ringkasan dashboard (Rendah)

CRM menulis `PROSES` dan `BUTUH_PERHATIAN`, sedangkan `/dashboard/summary` menghitung `AMAN`, `PERLU_PERHATIAN`, dan `TIDAK_AMAN` (`routes/dashboard.ts:84`). Web hanya memakai angka `acc`, jadi dampaknya saat ini kecil. Namun angka lain di API menyesatkan bila dipakai nanti. Pola yang sama ada di panel lain.

### C10. Data uji sudah tidak konsisten

Database uji (dari seed) berisi 2 baris `crm_data` dengan `is_acc = true` dan `status = AMAN`. Ini pola yang sama dengan N10 di PMB. Cek di server sebelum perbaikan:

```sql
SELECT status, is_acc, count(*) FROM crm_data GROUP BY 1, 2;
```

---

## 3. Temuan: keamanan

| Kode | Celah | Bukti | Prioritas |
|---|---|---|:--:|
| S1 | **Catatan CRM bisa ditulis dan dihapus staf panel mana pun.** `POST /crm/log` dan `DELETE /crm/log/:id` hanya memeriksa login. `logType` tidak divalidasi | Probe: Finance menulis catatan orang tua (200, dan `isMonitoringParent` ikut tercentang); PMB menghapusnya (200, tanpa audit); `logType: "apa_saja"` diterima | Tinggi |
| S2 | **Mahasiswa membaca catatan internal CRM tentang dirinya** lewat endpoint staf `GET /students/:id/crm/logs` dan `GET /students/:id/crm`. Endpoint kedua juga mengembalikan seluruh baris PMB (catatan internal, mitra sponsor), Finance, dan PA. Portal mahasiswa tidak memakai kedua endpoint ini; portal memakai `/mahasiswa/panel/crm` yang sudah disaring | Probe: mahasiswa menerima teks "RAHASIA: masalah keluarga" | Tinggi |
| S3 | Mass assignment `PATCH /crm` (C3) | Probe | Tinggi |
| S4 | **Berkas CRM bisa diunggah staf panel mana pun dengan `documentKey` bebas** lewat route generik `POST /students/:id/crm/documents`. Pemeriksaan key hanya untuk mahasiswa | Probe: Finance mengunggah dengan key `apa_saja` (200) | Sedang |
| S5 | **Route unduh dan verifikasi berkas CRM tidak mencocokkan berkas dengan mahasiswa di URL.** `GET /crm/documents/:docId/download` memakai `Bun.file(doc.fileUrl)` padahal `fileUrl` berbentuk `/files/<id>/download`, sehingga **selalu 404** (route mati). `PATCH .../verify` tanpa cek 404 dan tanpa cek `studentId`, sehingga audit bisa tercatat ke mahasiswa yang salah | Probe: unduh selalu 404 | Sedang |
| S6 | Tautan video, laporan, dan dokumentasi dari mahasiswa disimpan tanpa validasi skema `http(s)`. React 19 memblokir `javascript:`, jadi risikonya rendah; tetapi tautan bisa menunjuk ke mana saja | Kode `mahasiswa.ts` | Rendah |
| S7 | `POST /crm/kehadiran/sync` bisa dipicu staf peran apa pun | Probe: Finance (200). Hanya menghitung ulang, tidak merusak | Rendah |

Catatan S2: penjaga akses global yang baru (lihat `rencana_perbaikan_panel_pmb.md`) mengizinkan mahasiswa membaca `/students/<id-sendiri>/*` karena aturan `canReadStudent` yang sudah ada. Untuk endpoint yang berisi catatan internal, aturan ini terlalu longgar.

---

## 4. Penyimpanan, audit trail, dan backup

### Yang sudah baik
- Semua isian CRM tersimpan di PostgreSQL: `crm_data`, `crm_logs`, `crm_documents`, dan tabel `files` untuk foto lampiran.
- Unggah, verifikasi, hapus berkas, serta ACC dan batal ACC tercatat di `audit_logs`.
- Dump database harian mencakup semua tabel CRM.
- Folder backup per mahasiswa memuat berkas CRM dan foto lampiran catatan (kategori `monitoring`).

### Yang belum

| Kode | Kekurangan | Dampak |
|---|---|---|
| B1 | **Perubahan isian CRM tidak diaudit**: centang monitoring, persetujuan kehadiran dan hafalan, data ODS, tanggal dan industri pra-magang, review video, review dan hapus Tri Dharma, catatan kasus | Probe: setelah serangkaian PATCH, audit CRM selain ACC/berkas = 0. Tidak bisa dijawab siapa mengubah apa |
| B2 | **Catatan orang tua/industri dihapus permanen** (C8) | Riwayat komunikasi dengan wali hilang dari DB dan dari backup berikutnya |
| B3 | **Folder backup per mahasiswa tanpa data CRM.** Hanya PMB yang punya `00_Data/pmb.json` (`backup.service.ts:509`) | Restore per mahasiswa kehilangan ODS, daftar video, Tri Dharma, dan isi catatan. Data hanya bisa diambil dari dump DB penuh |
| B4 | Video konten dan pra-magang hanya disimpan sebagai tautan luar (Instagram, Drive) | Bila video dihapus pemiliknya, bukti hilang. Perlu keputusan apakah cukup tautan |
| B5 | PDF rekap untuk orang tua dibuat di browser dan tidak tercatat | Tidak ada jejak kapan laporan dikirim dan isinya apa |
| B6 | Foto lampiran yang terunggah tetapi catatannya batal disimpan tetap tersisa di `files` | Berkas yatim. Kecil, tetapi menumpuk |

---

## 5. Integrasi dengan panel lain

| Panel | Arah | Keadaan | Masalah |
|---|---|---|---|
| PMB → CRM | CRM membaca status berkas, referral, dan Rumah Juang | Berjalan | Endpoint `GET /crm` mengirim seluruh baris PMB, termasuk ke mahasiswa (S2) |
| Finance → CRM | CRM membaca status lunas | Berjalan | Mahasiswa waiting list (DP belum diverifikasi) tidak bisa diubah di CRM. Sesuai aturan |
| PA → CRM | Hafalan → `isVocabComplete` | Berjalan | Bentrok dengan tombol CRM (C5). Tidak mengevaluasi ACC (C4). Kalimat tidak dihitung |
| Akademik/Presensi → CRM | Kehadiran kuliah, piket, baris pagi, ODS, pra-magang | Berjalan, real-time sudah ada dari perbaikan sebelumnya | Hari praktik tidak pernah turun (C6) |
| CRM → Magang | `crm_data.is_acc` sebagai prasyarat | Berjalan | ACC bisa tidak sesuai checklist (C1, C4) |
| CRM → Evaluator/Keputusan Final | `crmAcc` | Berjalan | Sama dengan Magang |
| CRM → Status mahasiswa | 10 indikator | Berjalan | Berbeda dari panel CRM yang memakai 12 (C1) |
| Portal mahasiswa ↔ CRM | Setoran video, Tri Dharma, laporan | Berjalan | Unggah PDF langsung mencentang (C2). **Setoran video dan Tri Dharma dari portal tidak memicu real-time** karena `/mahasiswa/*` tidak mengirim `notifyChange`. Layar CRM baru terbarui oleh fallback 30 detik. Unggah berkas sudah real-time |

---

## 6. Celah fungsi yang ditemukan

| Kode | Temuan |
|---|---|
| F1 | `caseNotes` dan `hasActiveCase` ditampilkan di portal mahasiswa ("Catatan Kasus & Pendampingan CRM"), tetapi **tidak ada form di layar staf** untuk mengisinya. Bagian itu selalu "bersih" |
| F2 | Konten bulanan: bulan berupa teks bebas, dan satu video yang disetujui memenuhi checklist selamanya. Tidak ada rekap bulan yang belum disetor |
| F3 | ODS: review berupa centang saja. Mahasiswa tidak mendapat status "perlu revisi" beserta catatan per sesi seperti pada video dan Tri Dharma |
| F4 | Kolom lama yang tidak dipakai lagi tetapi masih dibaca sebagian endpoint: `odsActive`, `studentMonitoring`, `parentFollowUp`, `hasStudyPermit`, `isOdsReport`, `odsDocumentation`. Rawan disalahartikan |
| F5 | Route upload khusus `POST /crm/upload/:documentKey` tidak dipakai web. Route ini menyimpan berkas dengan kategori `identity` dan aturan berbeda (10 MB, ZIP diizinkan) dari route generik yang dipakai (5 MB, PDF) |
| F6 | Tipe catatan industri hanya "masalah"; komunikasi rutin dengan industri tidak punya tipe sendiri |

---

## 7. Rencana perbaikan (tanpa mengubah alur yang sudah disepakati)

Prinsip yang sama dengan PMB: tidak menghapus kolom atau data, perubahan perilaku hanya menutup celah, dan setiap tahap diuji dengan tes otomatis serta uji browser per peran.

### Tahap 1 (P0): Tutup celah keamanan dan kunci aturan

| No | Perbaikan | Menutup |
|:--:|---|---|
| 1 | Satu fungsi server `computeCrmChecklist(crm)` dipakai PATCH, ACC, batal ACC, halaman Status, dan dicerminkan oleh web. Jumlah item mengikuti keputusan K1 | C1 |
| 2 | Status dihitung **setelah** keputusan ACC, dan setiap pencabutan ACC otomatis dicatat `CRM_ACC_REVOKED` beserta alasannya | C1 |
| 3 | `PATCH /crm` hanya menerima daftar kolom isian (monitoring, persetujuan kehadiran dan hafalan, ODS, data pra-magang, catatan kasus). Kolom ACC, status, review, dan daftar setoran ditolak | C3, S3 |
| 4 | Unggahan mahasiswa untuk pra-magang dan Tri Dharma tidak mencentang, melainkan masuk status "menunggu review". Unggahan staf CRM tetap seperti sekarang | C2 |
| 5 | `POST/DELETE /crm/log`: hanya CRM dan superadmin (opsi K4), `logType` divalidasi. Hapus diganti arsip (soft delete) dengan audit, dan foto tidak dihapus fisik | S1, C8, B2 |
| 6 | Mahasiswa tidak boleh membaca endpoint staf yang berisi catatan internal (`/students/:id/crm`, `/crm/logs`, dan endpoint sejenis di panel lain). Portal tetap memakai `/mahasiswa/panel/*` | S2 |
| 7 | Route generik berkas CRM untuk staf: hanya CRM dan superadmin, dengan daftar `documentKey` resmi | S4 |
| 8 | Verifikasi dan hapus berkas mencocokkan `docId` dengan mahasiswa di URL. Route unduh yang mati diarahkan ke `/files/:id/download` atau dihapus | S5 |

### Tahap 2 (P1): Integrasi konsisten dan real-time

| No | Perbaikan | Menutup |
|:--:|---|---|
| 9 | Semua jalur yang menurunkan checklist (review "perlu revisi", hapus Tri Dharma/berkas, sinkron PA) memanggil evaluasi yang sama dengan langkah 1–2 | C4 |
| 10 | `isVocabComplete` punya satu pemilik sesuai K3 | C5 |
| 11 | Hari praktik memakai hasil hitung terbaru, bukan `Math.max` | C6 |
| 12 | Perubahan `odsDetails`, `monthlyVideos`, dan `triDharmaDetails` dalam transaksi dengan kunci baris (`SELECT … FOR UPDATE`). ODS dari layar CRM hanya mengubah sesi yang disentuh | C7 |
| 13 | Route portal `/mahasiswa/panel/crm/*` mengirim `notifyChange("crm", studentId)` | Real-time |
| 14 | Tes otomatis untuk C1–C8 dan S1–S5, mengikuti pola `test/pmb_lanjutan.test.ts` | Regresi |

### Tahap 3 (P1): Audit trail dan backup

| No | Perbaikan | Menutup |
|:--:|---|---|
| 15 | Audit perubahan isian CRM dengan nilai sebelum/sesudah (pola `recordPmbChange`): `CRM_DATA_UPDATED`, `CRM_ODS_UPDATED`, `CRM_VIDEO_REVIEWED`, `CRM_TRI_DHARMA_*`, `CRM_LOG_*` | B1 |
| 16 | Backup per mahasiswa menulis `00_Data/crm.json` berisi `crm_data`, daftar setoran, dan seluruh catatan (termasuk yang diarsipkan) | B3 |
| 17 | Mencetak PDF rekap untuk orang tua otomatis membuat catatan "laporan dikirim ke orang tua" | B5 |
| 18 | Migrasi sekali jalan untuk merapikan `status` dan `is_acc` yang tidak konsisten. Hanya menyelaraskan status; ACC tidak dicabut | C10 |

### Tahap 4 (P2): Penyempurnaan sesuai rapat

| No | Perbaikan | Menutup |
|:--:|---|---|
| 19 | Konten bulanan: bulan dari daftar baku, rekap per bulan (sudah, belum, perlu revisi), checklist sesuai aturan K5 | F2 |
| 20 | ODS: status per sesi (menunggu review, disetujui, perlu revisi) beserta catatan untuk mahasiswa | F3 |
| 21 | Form catatan kasus di layar CRM, dengan keterangan bahwa isinya terlihat mahasiswa (K6) | F1 |
| 22 | Validasi tautan `http(s)` | S6 |
| 23 | Tipe catatan "komunikasi industri" | F6 |
| 24 | Tandai kolom lama sebagai tidak dipakai (kolom tetap ada) dan rapikan route upload ganda | F4, F5 |

---

## 8. Keputusan yang dibutuhkan dari PM

| Kode | Pertanyaan | Usulan |
|---|---|---|
| K1 | Syarat ACC CRM 10 atau 12 item? (web memakai 12: + video bulanan dan Tri Dharma) | 12, sesuai tampilan yang sudah dipakai staf |
| K2 | Bila checklist turun setelah ACC: ACC dicabut otomatis, atau ACC tetap dengan tanda "perlu ditinjau ulang"? | Tanda "perlu ditinjau ulang" plus notifikasi. Pencabutan tetap manual |
| K3 | Siapa pemilik "hafalan selesai": hitungan otomatis PA atau persetujuan CRM? Apakah jumlah kalimat ikut dihitung? | Otomatis dari PA; CRM hanya melihat (sesuai rapat) |
| K4 | Siapa yang boleh menulis catatan orang tua/industri: CRM saja, atau juga PA dan Magang? | CRM, PA, dan Magang menulis; hanya CRM dan superadmin yang mengarsipkan |
| K5 | Konten bulanan: dihitung mulai bulan apa dan sampai kapan? Berapa bulan terlewat yang masih dianggap aman? | Mulai bulan pertama kuliah sampai keberangkatan magang |
| K6 | Catatan kasus boleh dilihat mahasiswa? | Ya untuk ringkasan; detail tetap di catatan internal |
| K7 | Tri Dharma ditujukan untuk mahasiswa atau dosen? Transkrip menyebut PKM dan penelitian dosen, sedangkan implementasi per mahasiswa | Tetap per mahasiswa, dengan kolom dosen pendamping (seperti sekarang) |

---

## 9. Uji regresi yang wajib lulus setelah perbaikan

1. Alur staf CRM:
   - centang monitoring;
   - setujui kehadiran (syarat ≥ 80% per jenis);
   - isi ODS 1–5;
   - review video pra-magang dan bulanan;
   - review Tri Dharma;
   - ACC;
   - batal ACC.
2. Alur portal mahasiswa: setor video bulanan dan pra-magang, Tri Dharma, unggah laporan ODS/pra-magang. Semua tampil "menunggu review", lalu layar CRM berubah tanpa memuat ulang halaman.
3. PA menginput hafalan → status hafalan di CRM berubah sesuai K3.
4. Presensi diubah → rekap kehadiran CRM dan hari praktik ikut berubah, termasuk saat turun.
5. ACC CRM → prasyarat Magang dan layar Evaluator mengikuti, termasuk saat ACC dicabut.
6. PDF rekap kehadiran untuk orang tua tetap bisa diunduh, dan tercatat.
7. Backup per mahasiswa memuat `00_Data/crm.json`; restore ke database uji menghasilkan jumlah baris yang sama.
8. Uji akses per peran: Finance, PMB, dan Akademik tidak bisa menulis atau menghapus catatan CRM; mahasiswa tidak bisa membaca catatan internal.
