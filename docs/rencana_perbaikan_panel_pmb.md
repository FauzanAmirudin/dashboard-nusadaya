# Panel PMB: Analisis Integrasi, Real-time, dan Rencana Perbaikan

Tanggal: 3 Desember 2026. Status: **diterapkan dan diuji di komputer lokal**; belum di-commit, belum dipasang di server production.
Bagian 1 sampai 6 di bawah adalah analisis dan rancangan awal; hasil penerapan ada di bagian 0.

**Cara membaca label bukti**
- **[uji]** dibuktikan lewat uji offline (database dimatikan atau ditiru).
- **[kode]** dari pembacaan kode, belum dijalankan.

Potongan kode di dokumen ini adalah rancangan. Yang sudah diuji hanya: konversi nilai kosong (S2), field nullable Elysia (S3), dan stream SSE lokal tanpa nginx/Redis (S4). Konfigurasi Docker dan nginx belum dijalankan.

---

## 0. Hasil penerapan

### Keputusan yang dipakai (belum dikonfirmasi PM)

| Kode | Yang diterapkan |
|---|---|
| K1 | PMB tidak bisa mengubah DP setelah lunas; hanya Finance |
| K2 | Syarat ACC gugur setelah ACC: peringatan saja. Menghapus centang berkas wajib tetap mencabut ACC (perilaku lama) |
| K3 | Pertanyaan Pra-MCU ditanyakan di formulir publik (wajib dijawab, boleh menjawab tidak bersedia) |
| K4 | Gambar diizinkan untuk pas foto, KTP, KK |
| K5 | Dump database disimpan 14 hari lokal. **Salinan di luar server belum dikonfigurasi** |

### Perubahan perilaku yang perlu diketahui pengguna

- Data mahasiswa dan panel PMB kini wajib login untuk dibaca (sebelumnya sebagian bisa dibaca tanpa login).
- Unggah dan hapus berkas PMB memerlukan peran PMB.
- Saat revisi, pendaftar hanya bisa mengubah kolom yang ditandai atau yang masih kosong. API juga menolak jawaban wajib yang kosong.
- Menghapus tautan formulir yang sudah punya respons berarti mencabutnya; respons tetap tersimpan.
- Form edit mahasiswa hanya mengirim kolom yang diubah.
- Folder backup mahasiswa memuat `00_Data/pmb.json`.
- API mulai menerima request setelah pemeriksaan skema selesai.
- `deploy.sh` hanya menjalankan `drizzle push` pada database kosong. Pada database berisi, skema diterapkan API saat start; `drizzle push` akan mengusulkan menghapus kolom kontak darurat lama. Perubahan skema baru wajib ditulis juga di `apps/api/src/db/index.ts`.

### Hasil uji (lokal)

| Uji | Hasil |
|---|---|
| Tes API | 238 lulus, 6 gagal. Keenamnya sudah gagal sebelum pekerjaan PMB (AKD-05, TC-AKD-02/03/04, TC-FIN02-SIM-01, Selfie+GPS) |
| Pengecekan tipe web | Tanpa error (di luar file otomatis `.next`) |
| Pengecekan tipe API | 4 error lama di `scripts/seed-multi-country-students.ts` |
| Build production web | Berhasil |
| Docker, instalasi baru (`NODE_ENV=production`) | Berhasil; skema lengkap setelah API dimulai ulang |
| Docker, upgrade dari versi commit terakhir dengan data | Tautan dan respons lama bisa di-ACC; data mahasiswa lama terbaca |
| Backup otomatis lalu restore ke database uji | Jumlah baris sama |
| Uji browser (formulir revisi, Pra-MCU, edit mahasiswa, real-time) | 20 dari 20 lulus |

nginx: diuji kemudian, lihat bagian "Penutupan celah kode".

### Perbaikan lanjutan (4 Desember 2026)

Pemeriksaan ulang menemukan sisa celah pada N3, N7, dan N8.

| Kode | Yang diperbaiki |
|---|---|
| N3 | Fee yang ditandai dibayar tanpa catatan termin: nominal terkunci sampai Finance membatalkan tandanya |
| N7 | Pembacaan berkala di CRM (Hafalan), Akademik (Nilai/KHS), proyeksi keuangan, widget selfie, dan `TabSelfieLiveFeed` (komponen ini belum dipasang di layar mana pun) kini memakai `authFetch`, sehingga tidak memperpanjang sesi saat pengguna diam |
| N8 | Perubahan gap year masuk riwayat checklist; perubahan itu saja tidak menyentuh status maupun ACC |

Hasil: tes API 240 lulus, 6 gagal (sama dengan daftar di bawah); pengecekan tipe web tanpa error; build image web berhasil. **Uji browser idle timeout untuk N7 belum selesai** karena mesin Docker lokal berhenti di tengah uji.

### Penutupan celah kode (4 Desember 2026, lanjutan)

| No | Yang diperbaiki |
|---|---|
| 1 | **Akses API.** Penjaga global (`middleware/access-guard.ts`) untuk semua router sesudah `/users`: wajib login kecuali `/`, `/health`, `/form/*`, GET `/regions/*`, GET `/files/:id/download`. Akun mahasiswa hanya membaca data miliknya, tidak membaca rekap staf, dan hanya mengubah data lewat portal (`/mahasiswa/*`, self/selfie check-in, dokumen sendiri). `requireRole` sebelumnya tidak memblokir apa pun (hook Elysia lokal); kini `scoped`, sehingga `/magang`, `/pa`, `/academic` benar-benar dibatasi per peran. Unduhan CSV PDDIKTI kini lewat request bertoken |
| 2 | **N10 data lama.** Migrasi sekali jalan `pmb_status_acc_v1` (tabel `app_migrations`): baris `is_acc = true` dengan 13 berkas wajib lengkap tetapi status bukan ACC diubah ke ACC. `is_acc` tidak diubah; baris ACC dengan berkas belum lengkap dibiarkan untuk diputuskan manusia |
| 3 | **Audit isian teks.** `PMB_DATA_UPDATED` (catatan, rekomendasi, tim visit/sosialisasi, RO referral, mitra sponsor, koordinator), `RUMAH_JUANG_UPDATED`, `PMB_PAYMENT_PLAN_UPDATED`, `FEE_RECIPIENT_CREATED/UPDATED/DELETED` (dari PMB maupun Finance) ke `audit_logs` dengan nilai sebelum/sesudah; tidak dicatat bila tidak ada perubahan |
| 4 | **Real-time panel lain.** Router mata kuliah, presensi, kurikulum/KRS, dan nilai akademik kini mengirim pemberitahuan setelah mutasi berhasil. KHS (menggantikan polling 8 detik), CRM, dan Evaluator berlangganan. Evaluator tidak menimpa pilihan/catatan yang belum disimpan; perubahan tingkat kelas hanya sampai ke layar yang memintanya |
| 5 | **nginx.** `nginx -t` lulus dengan sertifikat dummy. Lewat proxy: login, 401 tanpa token, SSE `/realtime/events` menerima perubahan seketika, halaman web terbuka |
| 6 | **Tes.** `test/akses_api.test.ts` (9), `test/pmb_lanjutan.test.ts` (N5, N7, N9, N10, audit, pemberitahuan), `apps/web/src/test/polling-background.test.ts` (mencegah `fetch` mentah di file polling) |
| 7 | File kosong sisa redirect shell di `apps/api/src` dihapus |

Hasil: tes API 259 lulus, 6 gagal (daftar sama seperti sebelumnya); tes web 207 lulus; pengecekan tipe API dan web tanpa error baru. Uji browser per peran (superadmin, PMB, CRM, Finance, Akademik, Dosen, PA, Magang, Mahasiswa; 34 layar): tidak ada respons 401/403 maupun error JavaScript.

Catatan:
- `GET /users` terdaftar sebelum penjaga dan masih menampilkan daftar pengguna ke siapa pun yang login (termasuk mahasiswa).
- Data seed punya 3 mahasiswa `is_acc = true` dengan berkas wajib belum lengkap. Cek di server: `SELECT count(*) FROM pmb_data WHERE is_acc AND status <> 'ACC';`
- Modal Ekspor PDDIKTI di dashboard Akademik tidak punya tombol pembuka (masalah lama).

### Sebelum dipasang di server

1. Jalankan `bash scripts/preflight-production.sh .env` di server.
2. Pasang dengan `./deploy.sh update` (membackup database lebih dulu).
3. Salin `nginx/onedata.conf` ke nginx server (`/realtime/` dan HTTP/2), cek `nginx -t`. `./deploy.sh update` tidak mengubah nginx.
4. Siapkan salinan backup di luar server.

---

## 1. Aturan agar fungsi yang ada tidak rusak

| # | Yang harus tetap berlaku |
|---|---|
| A1 | ACC PMB = 13 berkas wajib + total biaya dan DP > 0 + semua penerima fee sudah dibayar |
| A2 | Mahasiswa baru masuk waiting list sampai Finance memverifikasi DP, lalu aktif dan NIM terbit |
| A3 | Total biaya dan DP tersinkron antara `pmb_payment_plan` dan `finance_data` |
| A4 | PMB mengisi penerima dan nominal fee. Finance membayar dan mengunggah bukti |
| A5 | Rumah Juang hanya diubah CRM |
| A6 | Panel CRM, Magang, halaman profil, dan portal mahasiswa tetap bisa membaca data PMB |
| A7 | Perubahan API bersifat menambah. Field atau route lama tidak dihapus |
| A8 | `manifest.total_files` tetap berarti jumlah dokumen (`backup_all_panels.test.ts:425-434`) |
| A9 | Event `window` dan `BroadcastChannel` yang ada dipertahankan |

---

## 2. Peta integrasi PMB

| Alur | Data di server | Layar tujuan otomatis berubah? |
|---|---|---|
| ACC formulir → mahasiswa + baris semua panel → waiting list Finance | Tersambung, tetapi tidak atomik | Tidak. Cache dashboard tidak dibersihkan |
| PMB Skema Keuangan → Finance | Tersinkron dua tabel | Tidak. Ada risiko saling timpa (N1) |
| Finance verifikasi DP → status aktif, NIM, username → PMB | Tersambung | Tidak |
| Finance terbitkan tagihan rekening → DP di PMB | Tersinkron | Tidak |
| Finance ubah nominal registrasi → rencana bayar PMB | Tersinkron (`student/finance.ts:422`) | Tidak |
| PMB penerima fee ↔ Finance pencairan | Tabel sama | PMB: polling 10 detik. Finance: hanya saat dibuka |
| PMB checklist → progres, dashboard, portal mahasiswa | Konsisten 13 item | Hanya di browser yang sama |
| PMB ACC → prasyarat Magang, Evaluator | Dibaca langsung dari database | Tidak |
| Kontak kawan → CRM | Tabel sama | Tidak |
| Kontak darurat → PA/CRM | Kolom lama ikut diisi | Tidak |
| CRM Rumah Juang → data PMB | Tersambung | Tidak |
| `isGapYear` (PMB) → syarat Magang | **Tidak pernah ditulis (N8)** | - |

### Real-time saat ini
- `window` event hanya bekerja di **tab yang sama**.
- `BroadcastChannel` hanya di **browser yang sama**. CRM dan Akademik menyaring tipe pesan dan mengabaikan pesan PMB.
- Tidak ada dorongan dari server. Jika staf Finance di komputer lain memverifikasi DP, layar PMB baru berubah setelah dimuat ulang (kecuali daftar fee yang polling).
- Finance Panel, Finance Fee Sharing, Waiting List, dan portal PMB mahasiswa tidak mendengarkan perubahan PMB.

---

## 3. Temuan baru

| Kode | Temuan | Dampak | Bukti |
|---|---|---|---|
| N1 | Form Skema Keuangan menyimpan nilai lama. `TabSkemaKeuangan.tsx:107,117` hanya memperbarui jika nilai masih 0, dan Simpan selalu mengirim total dan DP | **Tinggi**: DP yang baru diubah Finance bisa tertimpa | [kode] |
| N2 | `PUT payment-plan` PMB tidak mengecek pembagian termin Finance, dan DP masih bisa diubah setelah lunas | Tinggi | [kode] |
| N3 | Status fee tidak dihitung ulang saat nominal diubah. Penerima `cair_sebagian` masih bisa dihapus beserta riwayat pencairannya (tombol hanya mati saat `sudah_dibayarkan`, `TabFeeSharing.tsx:408,416`) | Tinggi | [kode] |
| N4 | ACC tidak dievaluasi ulang saat penerima fee ditambah, pencairan dibatalkan, atau skema berubah | Sedang | [kode] |
| N5 | ACC formulir hanya membersihkan cache daftar mahasiswa (`core.ts:480`). Dashboard bisa basi sampai sekitar 2 menit | Rendah | [kode] |
| N6 | Tidak ada real-time antar pengguna | Sedang | [kode] |
| N7 | Setiap request memperpanjang sesi (`session.ts:403`). Polling 10 detik di Fee Sharing membuat idle timeout **di server** tidak pernah tercapai selama tab terbuka | Sedang (keamanan) | [kode] |
| N8 | `pmb_data.is_gap_year` dibaca Magang, tetapi tidak ada route atau layar yang menulisnya | Sedang | [kode] |
| N9 | `PATCH /finance/fee-sharing/recipients/:id` dan `total-promosi` tidak membersihkan cache | Rendah | [kode] |
| N10 | Setelah ACC, mencentang item opsional membuat `status` kembali `AMAN` padahal `isAcc` masih true (`pmb.ts:94-105`) | Rendah | [kode] |

---

## 4. Rencana perbaikan

### Tahap 0: Pengaman sebelum mengubah apa pun
1. Commit atau stash perubahan yang sedang berjalan (sesi, audit, password). `session.ts` akan disentuh lagi di S5.
2. Ambil dump database manual dan salin folder `storage/`.
3. **Pisahkan database test.** `apps/api/.env` menunjuk database dev `127.0.0.1:5454/nusadaya`, dan test PMB menulis ke database sungguhan. Buat `nusadaya_test`, lalu jalankan test dengan `DATABASE_URL` yang menunjuk ke sana.
4. Jalankan seluruh test sekali untuk mendapat baseline.
5. Sebelum menulis kode web, baca panduan di `node_modules/next/dist/docs/` sesuai `apps/web/AGENTS.md`.

---

### Tahap 1 (P0): Hentikan kehilangan data

#### S1. Backup database otomatis
**File:** `docker-compose.yml`. Service terpisah memakai image yang sama dengan server database, sehingga versi `pg_dump` pasti cocok dan image API tidak berubah.

```yaml
  db-backup:
    image: postgres:15-alpine
    restart: always
    environment:
      PGHOST: db
      PGUSER: ${POSTGRES_USER:-postgres}
      PGPASSWORD: ${POSTGRES_PASSWORD:-postgres}
      PGDATABASE: ${POSTGRES_DB:-nusadaya}
      TZ: ${TZ:-Asia/Jakarta}
    volumes:
      - academic_backups:/backups
    entrypoint: ["/bin/sh", "-c"]
    command:
      - |
        mkdir -p /backups/database
        while true; do
          f=/backups/database/nusadaya_$$(date +%Y%m%d_%H%M%S).dump
          if pg_dump -Fc -f "$$f.tmp" && pg_restore -l "$$f.tmp" > /dev/null; then
            mv "$$f.tmp" "$$f"
            find /backups/database -name '*.dump' -mtime +14 -delete
          else
            echo "BACKUP DATABASE GAGAL $$(date)" >&2
            rm -f "$$f.tmp"
          fi
          sleep 86400
        done
    depends_on:
      db:
        condition: service_healthy
```

Pelengkap wajib:
- Salin `/backups` ke luar server (rclone atau rsync) dalam keadaan **terenkripsi**, karena berisi data pribadi.
- Simpan `.env` (secret) terpisah dengan aman.
- Uji restore ke database sementara, minimal sebulan sekali:

```bash
docker compose exec db-backup sh -c 'createdb nusadaya_restore_test && pg_restore --no-owner -d nusadaya_restore_test "$(ls -t /backups/database/*.dump | head -1)"'
```

**Uji terima:** file dump muncul tiap hari, restore berhasil, jumlah baris `students` dan `pmb_data` sama dengan sumber.

#### S2. Formulir publik gagal saat tanggal kosong
**File:** `routes/form-register.ts`, route submit. Ganti blok konversi tanggal dan angka dengan:

```ts
const DATE_FIELDS = ["birthDate", "ayahBirthDate", "ibuBirthDate", "waliBirthDate"] as const;
const NUMBER_FIELDS = ["graduationYear", "batch", "height", "weight"] as const;

function coerceFormValues(d: Record<string, any>) {
  for (const k of [...DATE_FIELDS, ...NUMBER_FIELDS]) {
    if (d[k] === undefined) continue;          // tidak dikirim: jangan diubah
    if (d[k] === "" || d[k] === null) {        // dikosongkan: simpan NULL
      d[k] = null;
      continue;
    }
    const isDate = (DATE_FIELDS as readonly string[]).includes(k);
    const v: any = isDate ? new Date(d[k]) : Number(d[k]);
    if (Number.isNaN(isDate ? v.getTime() : v)) throw new Error(`Nilai tidak valid: ${k}`);
    d[k] = v;
  }
}
```
Tangkap error ini dan balas **400** dengan nama kolom.

**Tetap berlaku:** route ACC sudah menangani `null`.
**Uji terima:** submit dengan tanggal lahir ayah kosong → 200. Isian `"abc"` → 400. [uji: konversi ini tidak menyisakan string kosong pada query]

#### S3. Edit mahasiswa tanpa menghapus atau mengabaikan data
Menutup: pendapatan orang tua terhapus, isian tidak bisa dikosongkan.

> **Urutan penting.** Server diubah dulu. Jika hanya klien yang berubah menjadi "kirim yang berubah", server lama akan mengisi `nim` dan `birthDate` dengan NULL serta mereset riwayat patah tulang dan operasi (`core.ts:1096,1103,1156`).

**Server (`routes/student/core.ts`, `PUT /:id`)**

```ts
...(body.nim !== undefined ? { nim: body.nim || null } : {}),
...(body.birthDate !== undefined
  ? { birthDate: body.birthDate ? new Date(body.birthDate) : null }
  : {}),
```
- Kelompok `hasBoneFracture/...` hanya ditulis jika `body.hasBoneFracture !== undefined`. Begitu juga kelompok operasi.
- Kolom yang boleh dikosongkan: `t.Optional(t.Nullable(t.String()))`, dan `paId: t.Optional(t.Nullable(t.Number()))`. [uji: Elysia meneruskan `null` apa adanya]
- Orang tua hanya diubah jika `parents` dikirim, digabung per jenis, dalam transaksi:

```ts
if (body.parents !== undefined) {
  await db.transaction(async (tx) => {
    const prev = await tx.query.studentParents.findMany({
      where: eq(studentParents.studentId, id),
    });
    const byType = new Map(prev.map((p) => [p.type, p]));
    await tx.delete(studentParents).where(eq(studentParents.studentId, id));

    const rows = body.parents.filter((p: any) => p.name).map((p: any) => {
      const { id: _i, createdAt: _c, updatedAt: _u, ...old } = (byType.get(p.type) ?? {}) as any;
      const sent = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
      if (sent.birthDate !== undefined)
        sent.birthDate = sent.birthDate ? new Date(sent.birthDate as string) : null;
      return { ...old, ...sent, studentId: id };
    });
    if (rows.length) await tx.insert(studentParents).values(rows);
  });
}
```
Dengan ini `income` aman walaupun halaman Profil tidak punya inputnya.

**Klien (halaman `edit` dan `profile`):** kirim hanya yang diubah pengguna.

```ts
export function changedOnly<T extends Record<string, unknown>>(before: T, after: T) {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(after[k]) === JSON.stringify(before[k])) continue;
    out[k] = after[k] === "" || after[k] === undefined ? null : after[k];
  }
  return out;
}
```
- Bangun payload dua kali dengan fungsi yang sama (dari data awal dan data form), lalu bandingkan.
- `name`, `program`, `cohort` selalu dikirim.
- `parents` dan `emergencyContacts` harus menghasilkan `[]` (bukan `undefined`) saat dikosongkan.
- Kirim satu kelompok utuh jika salah satu isinya berubah (patah tulang: ya/tidak, lokasi, tahun).

**Uji terima:** simpan dari Profil → pendapatan tetap. Hapus nama panggilan → kosong. Lepas PA → kosong. Simpan tanpa perubahan → tidak ada nilai yang berubah.

---

### Tahap 2 (P1): Integrasi tetap tersambung dan real-time

#### S4. Dorongan perubahan dari server (SSE + Redis pub/sub)
Satu arah, hanya mengirim "data X berubah". Data tetap diambil lewat route yang ada, sehingga logika integrasi tidak berubah. [uji: SSE berjalan pada Elysia 1.4.30 dan Bun yang terpasang]

**File baru `apps/api/src/lib/realtime.ts`**

```ts
import { EventEmitter } from "node:events";
import { isRedisReady, redis } from "./redis";

export type Change = { studentId: number | null; topic: string };
export const bus = new EventEmitter();
bus.setMaxListeners(0);
const CHANNEL = "rt:changes";

// Koneksi subscriber harus terpisah dari koneksi perintah
const sub = redis.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null });
sub.on("error", () => {});
sub.subscribe(CHANNEL).catch(() => {});
sub.on("message", (_c, raw) => bus.emit("change", JSON.parse(raw)));

export function notifyChange(change: Change) {
  if (!isRedisReady()) return void bus.emit("change", change); // cukup untuk satu instance
  redis.publish(CHANNEL, JSON.stringify(change)).catch(() => bus.emit("change", change));
}
```

**Route baru `GET /realtime/events`** (generator dengan `sse()`):
- Wajib login. Mahasiswa hanya menerima perubahan miliknya sendiri.
- Isi pesan hanya `studentId` dan `topic`, tanpa data pribadi.
- Kirim `ping` tiap 15 detik, sekaligus cek sesi masih sah **tanpa memperpanjangnya**. Tutup stream jika sesi dicabut atau habis.
- Lepas listener saat `request.signal` abort.

**Titik pemanggilan `notifyChange`:**

| Tempat | Topik |
|---|---|
| `studentsRouter.onAfterResponse` (sudah ada, mencakup semua mutasi `/students/:id/*`) | segmen URL: `pmb`, `finance`, dll. |
| `invalidateFinanceCache` di `routes/finance.ts` | `finance` |
| PATCH fee dan `total-promosi` di `routes/finance.ts` (tambahkan juga pembersihan cache, menutup N9) | `fee`, `finance` |
| `createStudentPipeline` | `student` |
| Submit, tolak, ACC formulir | `form` |
| Arsip otomatis waiting list | `student` |

```ts
const m = new URL(request.url).pathname.match(/\/students\/(\d+)(?:\/([a-z-]+))?/);
if (m) notifyChange({ studentId: Number(m[1]), topic: m[2] ?? "student" });
```

#### S5. Request latar belakang tidak memperpanjang sesi (N7)
- `validateAndTouchSession(id, { touch = true })`: perbarui `lastActivity` hanya jika `touch`.
- `resolveAuthContext`: `touch = false` untuk `/realtime/` atau header `X-Background: 1`.
- Klien menambahkan header itu pada polling dan pemuatan ulang otomatis jika tidak ada input pengguna dalam 60 detik terakhir.
- Header ini hanya bisa **mengurangi** perpanjangan sesi, jadi tidak membuka celah.
- Pastikan preflight CORS mengizinkan header tersebut.

**Uji terima:** biarkan tab Fee Sharing terbuka tanpa disentuh melewati batas idle → request berikutnya 401 `IDLE_TIMEOUT`.

#### S6. Klien: satu koneksi per tab
**File baru `apps/web/src/lib/realtime.ts`** dan hook `useRealtime(studentId, topics, onChange)`:
- Pakai `fetch` streaming, bukan `EventSource`, karena token dikirim lewat header `Authorization`.
- Satu koneksi dibagi semua komponen. Sambung ulang dengan jeda 1 sampai 30 detik, lalu muat ulang data untuk mengejar perubahan yang terlewat.
- Gabungkan kejadian beruntun (debounce 300 ms).
- Saat koneksi putus, cadangan: muat ulang saat fokus dan tiap 30 detik.
- **Jangan menimpa form yang sedang diedit.** Tampilkan "Data berubah di server, muat ulang".

| Layar | Aksi saat ada perubahan |
|---|---|
| `PmbPanel` | `fetchPmbData()`, `fetchDocuments()` |
| `TabSkemaKeuangan` | `fetchFinanceData()` (lihat S8) |
| PMB `TabFeeSharing` | muat ulang, ganti polling 10 detik |
| Finance `TabFeeSharing` | `fetchRecipients()`; `dirtyNominals` yang ada sudah melindungi isian |
| `WaitingListSection` | `load()` |
| Finance Panel, Magang Panel | muat ulang jika tidak ada isian belum tersimpan |
| Detail mahasiswa | invalidate query `["student", id]` |
| Daftar respons formulir | topik `form` |
| Portal PMB mahasiswa, `StudentProgress` | muat ulang |

#### S7. nginx
Pada server `api.onedata-nusadaya.com`:

```nginx
location ^~ /realtime/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection '';
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
}
```
Aktifkan juga HTTP/2 (`listen 443 ssl http2;` atau `http2 on;` sesuai versi nginx). Saat ini HTTP/1.1, sehingga banyak tab bisa menghabiskan batas 6 koneksi browser.

#### S8. Form Skema Keuangan tidak menimpa perubahan Finance (N1)
**Klien (`TabSkemaKeuangan.tsx`)**
```ts
useEffect(() => {
  if (isEditing || !financeDetail) return;
  const plan = financeDetail.paymentPlan;
  const fin = financeDetail.finance;
  setTotalBiaya(plan?.totalBiaya || fin?.totalBiayaPendidikan || 0);
  setPendaftaranDp(plan?.totalDp || plan?.pendaftaranDp || fin?.registrasiNominal || 0);
}, [financeDetail, isEditing]);
```
- Saat "Edit biaya" ditekan, simpan nilai awal dan `plan.updatedAt`.
- Saat Simpan, kirim hanya nilai yang berubah, ditambah `expectedUpdatedAt`.
- Tombol Batal kembali ke nilai awal tersebut.

**Server (`pmb.ts`, `PUT payment-plan`)**: tambahkan `expectedUpdatedAt: t.Optional(t.String())` ke skema (field yang tidak terdaftar akan dibuang), lalu:
```ts
if (body.expectedUpdatedAt && existingPlan &&
    existingPlan.updatedAt.toISOString() !== body.expectedUpdatedAt) {
  set.status = 409;
  return { success: false, message: "Data biaya sudah diubah pengguna lain. Muat ulang dulu." };
}
```
Opsional, sehingga pemanggil lama tetap jalan.

#### S9. PMB tidak merusak perhitungan Finance (N2)
- Pindahkan validasi pembagian termin dan talangan dari `student/finance.ts` (sekitar baris 230-285) ke `lib/finance-limits.ts`, lalu pakai di kedua route. Total baru yang lebih kecil dari pembagian yang ada → 400 dengan rincian.
- Jika DP sudah lunas, perubahan nominal DP oleh non-Finance → 409. *(Butuh persetujuan PM, lihat K1.)*

#### S10. Fee sharing konsisten dan riwayat tidak hilang (N3)
Berlaku untuk kedua route PATCH (`pmb.ts:906`, `finance.ts:1464`):

| Aturan | Alasan tidak merusak |
|---|---|
| `statusPencairan` dan `tanggalCair` hanya bisa diubah Finance/superadmin | Form edit PMB tidak mengirim status |
| Saat PMB membuat penerima, status dipaksa `belum_dibayarkan` | UI PMB sudah mengirim nilai itu |
| Penerima harus milik mahasiswa pada URL | Hanya menolak request yang salah |
| Nominal tidak boleh di bawah total yang sudah cair | Mencegah data mustahil |
| Nominal berubah dan **ada** log pencairan → hitung ulang status | Penandaan manual Finance tanpa log tetap dipertahankan |
| Hapus ditolak jika ada log atau status bukan `belum_dibayarkan` | Memperluas niat tombol UI yang sudah ada |
| File invoice tidak dihapus fisik | Bukti tetap bisa dibackup |

Samakan UI PMB: tombol Hapus nonaktif jika status bukan `belum_dibayarkan`.
Jangan ubah foreign key `cascade` di database, karena penghapusan mahasiswa bergantung padanya.

#### S11. ACC yang sudah tidak memenuhi syarat (N4)
Tanpa mengubah server: di `PmbPanel`, jika `pmbData.isAcc && accReq && !accReq.ok`, tampilkan peringatan berisi `accReq.missing`. ACC tidak dicabut otomatis agar Magang yang sedang berjalan tidak terhenti. *(Lihat K2.)*

#### S12. Cache (N5)
Di akhir `createStudentPipeline`, tambahkan `cacheInvalidatePattern("cache:dashboard:*")` dan `"cache:mahasiswa:*"`.

#### S13. Checklist: terekam, tidak saling timpa, status benar (N10)
1. Satu fungsi `recomputePmbStatus(studentId)` dipakai PUT checklist, upload otomatis (`documents.ts:440`), dan hapus dokumen. Jika `isAcc` dan 13 wajib lengkap → tetap `ACC`.
2. Route tambahan `PATCH /:id/pmb/checklist` `{ field, value }`. `PUT` lama tetap ada.
3. Riwayat per item (tanpa foreign key agar tidak ikut terhapus), ditambahkan di `ensureDatabaseSchema` dan skema Drizzle:
```sql
CREATE TABLE IF NOT EXISTS pmb_checklist_history (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL,
  field TEXT NOT NULL,
  value BOOLEAN NOT NULL,
  source TEXT NOT NULL,          -- 'manual' | 'upload' | 'delete'
  changed_by INTEGER,
  changed_at TIMESTAMP NOT NULL DEFAULT now()
);
```
4. Saat dokumen terakhir suatu kunci dihapus lewat route PMB, centangnya dibuka. Ini kebalikan dari centang otomatis saat upload, dan sama dengan perilaku CRM.

---

### Tahap 3 (P1): Kelengkapan data dan backup

#### S14. Pembuatan mahasiswa dan ACC atomik
`createStudentPipeline(body, userId)` tetap bisa dipanggil seperti sekarang (dipakai test), ditambah parameter transaksi opsional. Semua `db.` di dalamnya diganti `tx.`. Hash password dihitung sebelum transaksi, pembersihan cache dan `notifyChange` setelah commit.

```ts
const student = await db.transaction(async (tx) => {
  // Klaim dulu: dua klik ACC bersamaan hanya satu yang lolos
  const [claimed] = await tx.update(pmbFormResponses)
    .set({ status: "APPROVED", processedAt: new Date(), processedBy: user.id })
    .where(and(eq(pmbFormResponses.id, id), eq(pmbFormResponses.status, "PENDING")))
    .returning();
  if (!claimed) throw new Error("Respons sudah diproses");
  const { student } = await createStudentPipeline(buildPayload(claimed, body), user.id, tx);
  await tx.update(pmbFormResponses).set({ studentId: student.id }).where(eq(pmbFormResponses.id, id));
  await tx.update(pmbFormTokens).set({ isUsed: true, usedAt: new Date() })
    .where(eq(pmbFormTokens.id, claimed.tokenId));
  return student;
});
```
Route tolak juga hanya berlaku untuk status `PENDING`.

**Uji terima:** paksa error di tengah → tidak ada user atau mahasiswa tersisa, respons kembali `PENDING`.

#### S15. Riwayat formulir tidak hilang
- Tabel `pmb_form_response_revisions` (`response_id`, `snapshot` jsonb, `rejection_notes`, `rejected_fields`, `created_at`), diisi sebelum kiriman ulang menimpa data.
- Hapus link: jika sudah ada respons, tandai `revoked_at` (link mati) alih-alih menghapus.

#### S16. Data PMB masuk folder backup
Fungsi `collectPmbSnapshot(studentId)` mengambil: `students`, `student_health`, `student_parents`, `student_friend_contacts`, `pmb_data`, `pmb_payment_plan`, `pmb_documents`, `fee_share_recipients`, `fee_disbursement_logs`, `pmb_fee_disbursements`, `pmb_form_responses` + token, `pmb_checklist_history`, dan akun login **tanpa** `passwordHash`.

- Tulis ke `students/<folder>/00_Data/pmb.json` dengan `schemaVersion` dan checksum.
- Catat di kunci manifest **baru** `data_files`. Jangan masukkan ke `files` (aturan A8).
- Backup penuh juga menulis `pmb/form-responses.json` (termasuk `PENDING` dan `REJECTED`) beserta fotonya.
- Ekspor ZIP ikut memuat `pmb.json`, dan tidak lagi gagal untuk mahasiswa tanpa berkas.
- Jika ada file dilewati: status tetap `completed` (UI bergantung padanya), tetapi isi `errorMessage` dan tampilkan peringatan.
- Dump S1 untuk pemulihan sistem. JSON ini untuk arsip per mahasiswa.

**Uji terima:** untuk satu mahasiswa uji yang semua kolomnya terisi, setiap kolom ditemukan di `pmb.json`. Test backup lama tetap lulus.

#### S17. Hak akses
```ts
async function canReadStudent(user: AuthUser, studentId: number) {
  if (!user) return false;
  if (getUserRoles(user).some((r) => r !== "mahasiswa")) return true; // semua staf
  const s = await db.query.students.findFirst({
    where: eq(students.id, studentId), columns: { studentUserId: true },
  });
  return s?.studentUserId === user.id;
}
```
- Pasang di semua GET PMB dan GET dokumen. Semua staf diizinkan karena CRM (`RumahJuangSection`) dan Magang (`InternshipPanel`) membaca `GET /pmb`.
- Pratinjau invoice tetap jalan: path `/invoice` sudah menerima `?token=`.
- Upload dan hapus dokumen panel `pmb` oleh staf: wajib role `pmb`/superadmin. Panel lain tidak diubah.

#### S18. Foto tidak hilang diam-diam
- Jika upload gagal, batalkan submit dan tampilkan pesan. Isian tetap ada di form.
- Server: `profilePhotoUrl` kosong tidak menimpa foto yang sudah tersimpan.

---

### Tahap 4 (P2): Penyempurnaan

| Kode | Pekerjaan | Agar tidak merusak |
|---|---|---|
| S19 | Izinkan JPG/PNG untuk `pas_foto` (dan KTP/KK bila disetujui) di `DocumentUpload` dan `documents.ts` | Aturan PDF keuangan tidak diubah. Cek halaman pratinjau untuk gambar |
| S20 | ACC mensyaratkan file untuk tiap centang wajib | Mulai sebagai peringatan. Data lama bisa tercentang tanpa file |
| S21 | Server menolak perubahan di luar field yang ditandai merah | Perlu pemetaan nama field ke kolom (mis. `cohort` → `batch`, `academicYear`). Jika admin tidak menandai field, semua boleh |
| S22 | Validasi wajib di API submit (kontak darurat, 3 kontak kawan) | Samakan persis dengan validasi klien, lalu sesuaikan test |
| S23 | `PUT /students/:id` ikut memperbarui `users` (nama, email, telepon, username jika masih email lama) | Cek keunikan email, kecuali akun sendiri |
| S24 | `isGapYear`: kotak centang di PMB, field opsional di `PUT /:id/pmb` | Magang sudah membacanya |
| S25 | Pra-MCU: tampilkan pertanyaannya atau sembunyikan dari halaman respons | Lihat K3 |
| S26 | Input janji tahap 2/3 di Skema Keuangan; string kosong menghapus tanggal | API sudah mendukung penyimpanan |
| S27 | Hapus mahasiswa: tangani `files` dan `pmb_form_responses` | Lepas referensi atau arsipkan. Jangan hapus berkas fisik |

---

## 5. Keputusan yang dibutuhkan dari PM

| Kode | Pertanyaan | Saran |
|---|---|---|
| K1 | Bolehkah PMB mengubah DP setelah lunas? | Tidak, hanya Finance |
| K2 | Jika syarat ACC gugur setelah ACC, cabut otomatis? | Peringatan saja |
| K3 | Pra-MCU (tato, tindik, buta warna, dll.) ditanyakan di formulir? | Ya, sesuai pembedaan pre-MCU di PMB |
| K4 | Dokumen apa saja yang boleh gambar? | Pas foto, KTP, KK |
| K5 | Berapa lama dump disimpan dan di mana salinan luar server? | 14 hari lokal, 90 hari di luar |

---

## 6. Urutan rilis dan uji regresi

| Rilis | Isi | Mengapa urutannya begini |
|---|---|---|
| 1 | Tahap 0, S1, S2 | Kecil, risiko rendah, dampak terbesar |
| 2 | S3 (server lalu klien) | Server harus aman dulu |
| 3 | S8, S9, S10, S12, S13 | Perbaiki konsistensi sebelum dibuat real-time |
| 4 | S5, S4, S7, S6, S11 | S5 lebih dulu agar real-time tidak memperpanjang sesi |
| 5 | S14 sampai S18 | Kelengkapan data dan backup |
| 6 | Tahap 4 | Setelah keputusan PM |

**Uji alur utama setiap rilis** (dua browser berbeda: PMB dan Finance):
1. Buat link → isi formulir (sebagian tanggal orang tua kosong) → tolak → revisi → ACC.
2. Mahasiswa muncul di waiting list Finance tanpa muat ulang.
3. PMB ubah biaya → Finance melihatnya. Finance ubah DP → PMB melihatnya dan tidak bisa menimpanya.
4. Finance verifikasi DP → di PMB status menjadi aktif dan NIM tampil.
5. PMB tambah penerima fee → Finance cairkan bertahap → status di PMB ikut berubah.
6. Lengkapi checklist → ACC PMB → prasyarat Magang berubah.
7. Edit dari Profil → pendapatan orang tua utuh.
8. Jalankan backup → periksa `pmb.json`, berkas, dan dump → restore ke database uji.
