# Analisis Merge ke `main`

Tanggal: 29 Desember 2026
Sifat: analisis saja. Tidak ada branch yang diubah; semua merge disimulasikan dengan `git merge-tree` (tidak menyentuh folder kerja).

## 1. Branch dan statusnya

| Branch | Belum di `main` | `main` di depan | Status |
|---|:--:|:--:|---|
| `feat/audit-trail-keamanan-pmb-crm` (kita) | 14 | 0 | Turunan langsung `main`: fast-forward |
| `feat/panel-akademik-mahasiswa-update` (Kizker) | 10 | 7 | Dibuat dari `0f6e1dc` (23 Nov); 321 file berubah |
| `feat/panel-magang-update` | 5 | 7 | Sudah termuat seluruhnya di branch akademik |
| `feat/panel-pmb-update`, `second-branch` | 0 | — | Sudah di `main` |

Yang perlu di-merge hanya branch kita dan branch akademik.

## 2. Hasil simulasi

| Urutan | Hasil |
|---|---|
| `main` + kita | Tanpa konflik (fast-forward) |
| `main` + akademik | 8 file konflik (akademik tertinggal 7 commit dari `main`) |
| (`main` + kita) + akademik | **54 file**: 53 konflik isi, 1 modify/delete (`routes/magang.ts`) |

Konflik terberat (jumlah bagian): `student/documents.ts` 10, `student/internship.ts` 9, `ui/DocumentUpload.tsx` 8, `lib/email.ts` 6, `students/[id]/page.tsx` 6, `transkrip/page.tsx` 6, `mahasiswa.ts` 5, `index.ts` 5, `users/page.tsx` 5, `akd05` test 5. Sisanya 1–4 bagian, banyak hanya import atau baris berdekatan. Daftar lengkap bisa dibuat ulang dengan:

```
git merge-tree --write-tree --name-only origin/feat/audit-trail-keamanan-pmb-crm origin/feat/panel-akademik-mahasiswa-update
```

## 3. Benturan makna yang tidak terdeteksi git

**B1. Dua rancangan ahli waris & asuransi (Tinggi).** `main`/kita: NIK, telepon, alamat, bank, rekening, atas nama, asuransi Hong Ta. Akademik: asuransi BTN/BPJS, asuransi penempatan, kontak, catatan (+ migrasi sendiri) dan ketiganya jadi syarat ACC. `db/schema/internship.ts` tergabung tanpa konflik tetapi berisi `ahliWarisReady`, `ahliWarisNama`, `ahliWarisHubungan` **dua kali** → gagal compile. `ahliWarisKontak` belum masuk daftar data pribadi.

**B2. Baris Pagi dihapus tetapi masih syarat CRM (Tinggi).** Akademik menghapus 17 route, semua penulisan data, UI, dan tes Baris Pagi, serta mengeluarkannya dari aturan CRM. `lib/crm-pembiasaan.ts` kita (`pembiasaanGroups`, 4 kelompok) tidak konflik sehingga menang diam-diam → persetujuan kehadiran CRM tidak pernah bisa diberikan → ACC CRM dan Magang terhenti.

**B3. Dua aturan pembatalan ACC (Sedang–Tinggi).** Akademik: `lib/acc-revoke.ts` menolak batal ACC manual setelah direktur menyetujui (kecuali superadmin) dan memberi notifikasi mahasiswa. Kita: pencabutan otomatis (CRM, Magang, kehadiran) yang tidak melewati aturan itu dan tanpa notifikasi.

**B4. Panel Magang dikerjakan paralel (Sedang).** Keduanya membuat berkas kepulangan tidak memblokir ACC, dengan fungsi `getInternshipChecks` berbeda (`internship-rules.ts` vs `magang-sync.ts`). PATCH Magang versi akademik masih menerima kolom apa saja (celah M1 kembali bila dipilih). Akademik menambah centang otomatis saat unggah berkas dan fitur penolakan berkas. Resolusi: pertahankan keamanan/aturan kita, tambahkan fitur baru akademik, lebur jadi satu definisi checklist.

**B5. `routes/magang.ts` (Rendah).** Dihapus kita, diubah 3 baris akademik; tidak ada pemanggil → tetap dihapus.

**B6. Migrasi (Sedang).** Akademik menambah 7 skrip migrasi dan tabel baru (notifikasi, pengajuan profil, PA, kurikulum, ruangan); kita menambah kolom presensi dan verifikasi agensi. Urutan di `db/index.ts` perlu dicek dan diuji di salinan database produksi.

**B7. Tes (Sedang).** 3 tes ditulis ulang kedua sisi (`akd05`, `fin02_e2e`, `magang_prasyarat`). 28 tes API baru akademik belum pernah dijalankan terhadap aturan baru kita.

**B8. Dependensi (Rendah).** `apps/web/package.json` konflik 1 baris; `bun.lock` harus dibuat ulang dan dicek `--frozen-lockfile`.

## 4. Urutan yang disarankan

1. Merge branch kita ke `main` (fast-forward, sudah teruji).
2. Branch integrasi dari `main`, misalnya `merge/akademik-ke-main`; merge branch akademik di sana.
3. Putuskan M1–M4, lalu resolusi: skema & migrasi → `internship.ts`/`documents.ts`/`crm.ts` → route lain → web → tes.
4. Cek tipe, semua tes API & web, E2E `run.sh crm` dan `run.sh magang`, build image web.
5. Kizker meninjau bagian akademik/portal; lalu merge ke `main`.

## 4b. Rencana final

Fase 0 — persiapan: tag cadangan `backup/main-sebelum-merge-akademik` di `main`; cek DB tes terisolasi siap.
Fase 1 — fast-forward branch kita ke `main`, push (perlu izin).
Fase 2 — branch `merge/akademik-ke-main` dari `main`, `git merge origin/feat/panel-akademik-mahasiswa-update`.
Fase 3 — skema & migrasi: satukan `internship.ts` (M1), urutkan migrasi di `db/index.ts`, migrasi kolom akademik + `main`; `ahliWarisKontak` → `ahliWarisPhone` (salin bila terisi).
Fase 4 — aturan inti: satu `getInternshipChecks` di `internship-rules.ts` (+ BTN/BPJS, penempatan, ahli waris), `magang-sync.ts` memakai fungsi itu; PATCH Magang tetap allowlist; `beforeAccRevoke` + kunci baris + notifikasi pada pencabutan otomatis (M3); centang otomatis saat unggah (M4); daftar data pribadi diperbarui.
Fase 5 — hapus Baris Pagi bersih (M2): `pembiasaanGroups`, `settle("baris")`, UI dan tes CRM.
Fase 6 — route API lain (documents, mahasiswa, crm, pmb, auth/email/rbac/users, attendance, academic/courses/grade, finance, pa, status, index).
Fase 7 — web (InternshipPanel & tab Magang, TabKeuangan satu bagian agensi, DocumentUpload, portal & halaman akademik, profil/pengguna).
Fase 8 — tes: gabung 3 tes konflik, sesuaikan fixture ACC, jalankan 28 tes baru akademik.
Fase 9 — verifikasi: tsc API & web, Biome, semua tes API & web, E2E crm & magang, build image web, `bun install --frozen-lockfile`.
Fase 10 — dokumentasi, review oleh Kizker, merge ke `main` (perlu izin).

## 5. Keputusan yang dibutuhkan

| Kode | Pertanyaan | Usulan |
|---|---|---|
| M1 | Model ahli waris & asuransi | **Diputuskan (29 Des): digabung.** Dasar struktur & UI akademik (Tab Dokumen, kelompok Asuransi & Ahli Waris, syarat ACC) + NIK, alamat, bank, rekening, atas nama dari `main`; Hong Ta jadi pilihan penyedia asuransi penempatan; `ahliWarisKontak` dilebur ke `ahliWarisPhone` |
| M2 | Baris Pagi resmi dihapus? | **Diputuskan (29 Des): dihapus bersih**: route, UI, tes, syarat CRM (`pembiasaanGroups`), dan sinkron presensi (`settle("baris")`) |
| M3 | Pencabutan otomatis setelah direktur menyetujui | Tetap berjalan, dengan notifikasi dan peringatan di Keputusan Akhir |
| M4 | Unggah berkas Magang otomatis mencentang checklist? | Ikuti akademik (otomatis), bisa dibuka lewat penolakan berkas |

## 6. Keputusan tambahan saat penggabungan

| Kode | Keputusan |
|---|---|
| M5 | Lupa kata sandi (29 Des): **alur tautan dari branch akademik** (`/lupa-sandi`, `/reset-sandi`, `password-reset.service.ts`), akun mahasiswa dikecualikan (reset lewat Bagian Akademik). Alur OTP lupa sandi dari branch kita dihapus (endpoint `/forgot-password/resend`, jendela di halaman login, `sendPasswordResetOtpEmail`). Sandi baru tetap divalidasi kebijakan password branch kita. |

## 7. Progres penggabungan (branch `merge/akademik-ke-main`)

- Fase 0–1: tag `backup/main-sebelum-merge-akademik` (= `98f2d32`), `main` di-fast-forward ke `6b7e808` dan di-push.
- Fase 2–4: 54 file konflik diselesaikan. Struktur akademik dipakai sebagai dasar (pemecahan `attendance*.ts`, portal CRM, profil/pengguna baru), perubahan kita dipasang ulang: audit trail, sesi aktif, kebijakan sandi, realtime pengganti polling, `authFetch`, checklist PMB satu jalur, KTP/KK boleh foto.
- M1 ahli waris & asuransi: satu blok di Tab Dokumen (NIK, alamat, bank, rekening, atas nama), Hong Ta jadi penyedia asuransi penempatan, `ahliWarisKontak` → `ahliWarisPhone`, kunci berkas `surat_keterangan_ahli_waris`. Checklist keberangkatan +3 butir (Taiwan 28, non-Taiwan 27) dengan satu definisi di `internship-rules.ts`. Migrasi data lama di `ensureDatabaseSchema` (`magang_ahli_waris_asuransi_merge_v1`).
- M2 Baris Pagi dihapus: syarat CRM (`pembiasaanGroups` 3 jenis), sinkron presensi, ringkasan API/CRM, path `accessGuard`, seed checkpoint & jadwal (seed jadwal juga menambah baris setiap start karena cek `cohort = 17` tetapi menyisipkan 16), dan tampilan Tab Kehadiran CRM. Tabel & kolom lama **tidak** di-DROP (data tetap tersimpan, sesuai AKD-048).
- M3: pencabutan otomatis ACC Magang (`reconcileInternshipAcc`) dan persetujuan kehadiran CRM kini memberi notifikasi ke mahasiswa.
- M5 lupa sandi: alur tautan akademik + kebijakan sandi kita; OTP lupa sandi dihapus; mahasiswa tidak dilayani (memakai `/ganti-sandi`).
- M6 pembayaran agensi: Finance mencatat (`PATCH /students/:id/finance/agency-payments`), catatan = verifikasi; termin yang tidak berubah mempertahankan verifikasi; setiap simpanan dicatat `AGENCY_PAYMENT_RECORDED`; PATCH Magang untuk kolom agensi → 403; route verifikasi K4 dihapus.
- Cek nanti yang sudah ditangani: `accessGuard` lolos untuk semua panggilan portal mahasiswa; `document-flags` PMB kini lewat `applyPmbChecklist` (riwayat sumber `reject`); `/ganti-sandi` memakai kebijakan sandi yang sama.
- Benturan makna yang diputuskan saat merge: KTP/KK PMB tetap boleh foto (fitur kita), tes akademik disesuaikan; `/scheduling/class-schedules` khusus staf (akademik), mahasiswa memakai `/mahasiswa/jadwal`; GET `checkpoint-config/active` tetap wajib login (accessGuard).

### Hasil pengujian (lingkungan Docker terisolasi, 29 Des 2026)

- tsc API & web: bersih (kecuali `scripts/seed-multi-country-students.ts`, error lama yang sama di `main`).
- Biome: tidak ada error (hanya peringatan gaya bawaan).
- Tes unit web: 220/220 lulus.
- Tes API hasil merge: 455/461 lulus. 6 sisanya juga gagal di cabang akademik asli pada lingkungan yang sama karena butuh data DB lokal pengembang (mahasiswa id 173, term & mata kuliah aktif): `akademik_alur_penuh`, `akademik_krs_alur`, `akademik_mk_ulang`, `akademik_status_mahasiswa`, `akd05_presensi_real_16sesi`, dan "Academic ACC otomatis menyinkronkan KHS".
- E2E (Docker terisolasi, build image web dengan `bun install --frozen-lockfile` berhasil): CRM 27/27, Magang 24/24. Skenario disesuaikan ke portal mahasiswa & tab Kehadiran versi akademik serta alur M6.
- Temuan saat E2E dan sudah diperbaiki: hapus laporan CRM & tarik video pra-magang oleh mahasiswa (jalur baru akademik) belum tercatat di audit trail → kini `DOCUMENT_DELETED` / `CRM_VIDEO_DELETED`.
- Baseline pembanding di lingkungan yang sama: cabang akademik asli 270/289, cabang kita 386/387.
- Fixture tes yang perlu ada di DB uji: mahasiswa NIM `260001` & `250001` dengan akun mahasiswa dan PMB belum ACC.
- Review kode oleh Kizker (pemilik cabang akademik) tetap disarankan sebelum rilis.
