# DESAIN BACKEND FIREBASE — Misi ASAS: Petualangan Informatika

> **Versi standalone (Vercel + Firebase).** Dokumen ini adalah satu-satunya rujukan
> backend game. Supabase TIDAK dipakai di versi ini (rencana itu dibatalkan).
> Backend ini terdiri dari SATU layanan saja: **Firebase Realtime Database (RTDB)**.
> Tidak ada Cloud Functions (tidak tersedia di paket Spark), tidak ada Firestore.

- Game: 3D multiplayer, 246 siswa SMP Bhakti Pertiwi kelas 7–9, ~30 pemain per ruang kelas.
- Soal: 120 butir tervalidasi (40/kelas, skor total 75/kelas).
- File di direktori ini:
  - `database.rules.json` — aturan keamanan RTDB lengkap (32.587 byte).
  - `seed/questions-seed.json` — seed siap import (69.403 byte):
    `{"questions": {...}, "keys": {...}, "config": {"adminCode": "GANTI_DENGAN_KODE_ADMIN"}}`.
  - `DESIGN.md` — dokumen ini.

---

## 0. ⚠️ WAJIB SEBELUM IMPORT SEED

**Ganti nilai `config.adminCode` di `seed/questions-seed.json` SEBELUM import.**
Nilai di file ini hanyalah placeholder `GANTI_DENGAN_KODE_ADMIN` — bila diimpor
apa adanya, siapa pun yang menebak placeholder itu bisa menjadi admin.

- Pakai kode **panjang dan acak, minimal 16 karakter** (huruf + angka + simbol),
  misalnya hasil generator password. JANGAN pakai kata yang mudah ditebak
  (nama sekolah, "admin123", tanggal).
- Alasan: kode admin TIDAK PERNAH bisa dibaca klien (aturan `.read: false` di
  `config`), tetapi aturan `adminSessions` membandingkan kode yang dikirim
  klien dengan nilai tersimpan — jadi kode pendek bisa ditebak lewat percobaan
  tulis (oracle). Kode panjang membuat tebakan praktis mustahil.
- Setelah import, **jangan pernah menampilkan atau mengirim kode ini** di chat,
  screenshot, atau dokumen yang dibagikan.

---

## 1. Keputusan desain

| Keputusan | Alasan |
|---|---|
| **Satu layanan: RTDB saja** | Satu SDK + satu file aturan + satu konsol. Presence native + `onDisconnect`. Aturan bisa membaca dokumen kunci saat validasi (`root.child(...)`). Seed lewat satu import JSON di konsol. Tidak ada kuota per-tulis (hanya bandwidth/storage). |
| **Bukan Firestore** | Konsol Firestore tidak punya import JSON massal untuk seed 120 soal, dan butuh SDK + aturan kedua tanpa manfaat sepadan untuk game ini. |
| **Identitas: Firebase Anonymous Auth** | Gratis di Spark. Setiap klien sign-in anonim → `uid` = playerId. Semua aturan tulis dibatasi `auth.uid`. |
| **Resume** | `uid` bertahan per browser (Auth persistence) + session di `localStorage`. Resume antar-perangkat TIDAK bisa (lihat §7). |
| **Penilaian tanpa Cloud Functions** | Validasi transisi di aturan `.write` pada `progress/{roomId}/{uid}` (lihat §4). Spark tidak menyediakan Cloud Functions. |

---

## 2. Arsitektur (diagram teks)

```
Siswa (browser, ~30/kelas)                Firebase project (Spark)
┌─────────────────────────┐               ┌──────────────────────────────────┐
│ Game 3D (Vercel)        │               │ Anonymous Auth                   │
│  - sign-in anonim       │◄──────────────►│  uid = playerId                  │
│  - baca questions       │               └──────────────────────────────────┘
│  - tulis attempt, lalu  │               ┌──────────────────────────────────┐
│    tulis progress       │◄──────────────►│ Realtime Database                │
│  - tulis players (posisi)│               │  questions / keys / players /    │
│  - baca progress room   │               │  progress / attempts / config /  │
│    (papan peringkat)    │               │  adminSessions                   │
└─────────────────────────┘               └──────────────────────────────────┘
        ▲                                              ▲
        │                                              │
        └────────── Admin (guru) ── kode admin ─────────┘
                      tulis soal/kunci baru bila sesi admin valid (24 jam)
```

Alur satu jawaban (kontrak klien, WAJIB ditaati — lihat §5):

```
1. Klien tulis attempt dulu:  attempts/{room}/{uid}/{qid}/{pushId} = {choice, ts}
2. Klien TUNGGU commit attempt berhasil.
3. Klien tulis progress:      progress/{room}/{uid} = {..., score, hearts, zone,
                               done, doneCount, lastQid, lastChoice, updatedAt}
   Aturan memeriksa attempt itu ADA di database (root) sebelum mengizinkan
   perubahan skor/nyawa. Urutan ini tidak boleh dibalik atau digabung.
```

---

## 3. Struktur data

### 3.1 `questions/{grade}/{qid}` — soal (tanpa kunci)

| Field | Tipe | Keterangan |
|---|---|---|
| `no` | number 1–40 | Nomor soal di kelas itu |
| `type` | string | `pg` / `menjodohkan` / `bs` / `uraian` |
| `zone` | number 1–5 | Zona soal (1: no 1–8, 2: 9–16, 3: 17–24, 4: 25–32, 5: 33–40) |
| `points` | number | pg=1, menjodohkan=3, bs=2, uraian=5 |
| `text` | string | Teks soal |
| `options` | array string | 4 opsi (pg/menjodohkan/uraian), 2 opsi (bs) |

`qid` deterministik: `grade*100 + no` → 701–740, 801–840, 901–940.
**Read: `auth !== null`. Write: admin saja.**

### 3.2 `keys/{grade}/{qid}` — kunci jawaban (RAHASIA)

| Field | Tipe | Keterangan |
|---|---|---|
| `correct` | number 0–3 | Indeks opsi benar |
| `explanation` | string | Penjelasan jawaban benar |

**Read: `false` untuk SIAPA PUN (termasuk admin).** Klien tidak pernah menerima
node ini. Aturan hanya membacanya lewat `root` saat validasi jawaban.
**Write: admin saja.** Admin wajib menulis soal dulu sebelum kunci (aturan
memeriksa `correct` terhadap jumlah opsi soal yang sudah ada).

### 3.3 `players/{roomId}/{uid}` — presence + posisi

| Field | Tipe | Keterangan |
|---|---|---|
| `name` | string 1–24 | Nama tampilan |
| `color` | string | Warna avatar, format `#RRGGBB` |
| `x`, `y` | number | Posisi di peta |
| `zone` | number 1–5 | Zona tempat pemain berada |
| `ts` | number | Timestamp terakhir (ms) |

`roomId` = grade + rombel tanpa spasi, mis. `7A`.
**Read: `auth !== null`. Write: hanya `uid` sendiri.**
Hapus saat keluar: `onDisconnect().remove()`.

### 3.4 `progress/{roomId}/{uid}` — progres + skor (inti permainan)

| Field | Tipe | Keterangan |
|---|---|---|
| `name`, `grade`, `rombel`, `color` | string | Identitas — TIDAK BOLEH berubah setelah dibuat |
| `score` | number 0–75 | Skor (hanya naik lewat jawaban benar) |
| `hearts` | number 0–3 | Nyawa (hanya turun lewat jawaban salah; naik hanya lewat reset saat 0) |
| `zone` | number 1–5 | Zona aktif |
| `done` | map `{qid: true}` | Soal yang sudah dijawab benar |
| `doneCount` | number 0–40 | **Jumlah** soal di `done` — lihat catatan di bawah |
| `lastQid` | string | qid jawaban terakhir (`"715"`, atau `"0"` saat baru dibuat) |
| `lastChoice` | number | Pilihan terakhir (0–3, atau `-1` saat baru dibuat) |
| `updatedAt` | number | Timestamp tulis terakhir (ms) |

**Read: `auth !== null`** (dibutuhkan papan peringkat per room).
**Write: hanya `uid` sendiri + validasi transisi (§4).**

> **Kenapa ada `doneCount`?** Bahasa aturan RTDB **tidak punya** fungsi
> `numChildren()` — kompilator aturan menolaknya
> (`No such method/property 'numChildren'`, ditemukan saat uji emulator
> 30 Nov 2026). Aturan juga tidak bisa mengiterasi kunci `done`. Karena itu
> jumlah soal yang sudah dijawab dilacak sebagai angka eksplisit `doneCount`,
> yang aturan periksa secara eksak (+1 tiap jawaban benar, tetap saat salah).
> Klien WAJIB mengirim `doneCount` yang benar di setiap tulis progress;
> nilai yang diklaim sembarangan ditolak aturan (diuji: klaim `doneCount=8`
> dengan `done` berisi 1 soal → DITOLAK).

### 3.5 `attempts/{roomId}/{uid}/{qid}/{pushId}` — jejak jawaban

| Field | Tipe | Keterangan |
|---|---|---|
| `choice` | number 0–3 | Pilihan yang dikirim |
| `ts` | number | Timestamp (tidak boleh lebih dari 60 detik di masa depan) |

**Write: hanya `uid` sendiri, satu `pushId` = satu attempt, tidak bisa ditimpa**
(`!data.exists()`). **Read: hanya `uid` sendiri** (klien tidak perlu
membacanya kembali; aturan membacanya lewat `root` saat validasi).

### 3.6 `config/adminCode` — kode akses admin

Nilai string. **Read: `false`. Write: `false`** — hanya lewat konsol/import seed.
Tidak ada jalur klien untuk membaca atau mengubahnya.

### 3.7 `adminSessions/{uid}` — sesi admin

| Field | Tipe | Keterangan |
|---|---|---|
| `code` | string | Kode yang diklaim klien — harus SAMA dengan `config/adminCode` |
| `ts` | number | Waktu klaim (tidak boleh lebih dari 5 menit di masa depan) |

**Write: hanya bila `newData.code === root.config.adminCode`.**
**Read: hanya `uid` sendiri.** Sesi berlaku 24 jam
(`ts > now - 86400000`) untuk mengizinkan tulis soal/kunci.

---

## 4. Cara kerja penilaian tanpa Cloud Functions

Penilaian ditegakkan SELURUHNYA oleh aturan `.write` pada
`progress/{roomId}/{uid}`. Klien hanya mengirim angka; aturan yang memutuskan
apakah angka itu sah. Klien nakal yang mengubah kode game tetap terikat aturan
yang sama.

### 4.1 Semantik `root` yang diandalkan (terverifikasi di emulator)

- Aturan `.write` di node induk dievaluasi untuk tulis ke **keturunan mana pun**,
  dengan `newData` = nilai **gabungan setelah tulis** di node induk itu.
- `root` di dalam aturan = keadaan database **SEBELUM tulis** (pre-write).
- Akibatnya: tulis ke anak (mis. `.../score` langsung) TIDAK BISA melewati
  pemeriksaan transisi — aturan induk tetap dievaluasi dengan data gabungan.
- Karena `root` adalah pre-write, attempt yang ditulis **dalam update yang sama**
  dengan progress BELUM terlihat oleh aturan → **multi-path update
  attempt+progress DITOLAK**. Inilah alasan kontrak dua tulis berurutan (§2).

### 4.2 Notasi

- `K` = `keys[grade][lastQid].correct` (kunci, dibaca aturan dari `root`).
- `P` = `questions[grade][lastQid].points`.
- `old` = progress sebelum tulis, `new` = progress sesudah tulis.
- `oldDone` = isi `done` sebelum tulis.

### 4.3 Cabang transisi (satu tulis progress hanya boleh cocok SATU cabang)

**CREATE** — `old` belum ada. Hanya boleh:
`score=0, hearts=3, zone=1, doneCount=0, done` kosong, `lastQid="0"`,
`lastChoice=-1`, dan `grade+rombel === roomId`.

**ANSWER-CORRECT** — `lastChoice === K`, dan semua ini benar:
- ada attempt untuk `lastQid` di `root.attempts` (attempt ditulis dulu, §2);
- soal + kunci untuk `lastQid` ada di `root`;
- `lastQid` belum ada di `oldDone` (soal yang sama tidak bisa dijawab dua kali);
- `newScore === oldScore + P`;
- `newHearts === oldHearts` (nyawa tidak berubah);
- `newDoneCount === oldDoneCount + 1` dan `lastQid` ada di `newDone`;
- `oldHearts >= 1` (tidak bisa menjawab saat nyawa 0);
- identitas (`name/grade/rombel/color`) tidak berubah;
- zona: `newZone === oldZone`, ATAU `newZone === oldZone+1` bila kedelapan qid
  zona lama ada di `oldDone` **dan** `oldDoneCount >= 8 * oldZone`.

**ANSWER-WRONG** — `lastChoice !== K`, dan semua ini benar:
- syarat attempt/soal/kunci/`lastQid` belum done sama seperti di atas;
- `newHearts === oldHearts - 1` dan `newHearts >= 0`;
- `newScore === oldScore`, `newDone` dan `newDoneCount` tidak berubah;
- identitas tidak berubah; aturan zona sama seperti di atas.

**ZONE-ADVANCE** — tulis tersendiri, SETELAH jawaban ke-8 zona lama (bukan
dalam tulis jawaban yang sama, karena aturan memakai `oldDone`):
- `score/hearts/lastQid/lastChoice/done/doneCount` tidak berubah;
- `newZone === oldZone + 1`;
- kedelapan qid zona lama ada di `oldDone` **dan** `oldDoneCount >= 8 * oldZone`;
- identitas tidak berubah.

**RESET** ("Mulai Ulang dari Awal") — hanya bila `oldHearts === 0`:
kembali ke `score=0, hearts=3, zone=1, doneCount=0, done` kosong,
`lastQid="0"`, `lastChoice=-1`. Reset saat nyawa masih ada DITOLAK.

### 4.4 Pemeriksaan kelengkapan zona

Bahasa aturan tidak punya perulangan/fungsi dan tidak bisa mengiterasi kunci
`done`, jadi kelengkapan zona ditulis eksplisit: 15 cabang (3 kelas × 5 zona)
× 8 qid — total 120 literal qid, dibuat oleh skrip generator (bukan diketik
manual). Pemeriksaan ini dipakai di tiga tempat (jawaban benar, jawaban salah,
naik zona).

### 4.5 Validasi bentuk (`.validate`)

Setiap node punya `.validate` bentuk: field wajib ada, tipe benar, rentang
benar (mis. `score` 0–75, `hearts` 0–3, `zone` 1–5, `doneCount` 0–40,
`choice` 0–3, nama 1–24 karakter, warna format heksadesimal), dan
`$other: {.validate: false}` yang melarang field tambahan.

> **Pelajaran dari uji emulator (30 Nov 2026):** `$other` hanya mengampuni
> anak yang punya aturan eksplisit sendiri. Anak skalar tanpa aturan sendiri
> ikut tertolak oleh `$other`. Karena itu setiap field yang diizinkan punya
> aturan `.validate` per-child sendiri — tanpa itu, tulis progress dan attempt
> yang sah pun ditolak. Jangan menghapus aturan per-child itu.

Aturan soal juga memeriksa konsistensi silang: `zone` ↔ rentang `no`,
`points` ↔ `type` (pg=1, menjodohkan=3, bs=2, uraian=5), dan `correct`
tidak melebihi jumlah opsi soal (soal benar/salah yang hanya punya 2 opsi
tidak boleh punya `correct` 2 atau 3).

---

## 5. Matriks akses

| Path | Baca | Tulis |
|---|---|---|
| `questions/{grade}/{qid}` | `auth !== null` | admin saja (sesi valid 24 jam) |
| `keys/{grade}/{qid}` | **tidak ada siapa pun** | admin saja (sesi valid 24 jam) |
| `players/{roomId}/{uid}` | `auth !== null` | hanya `uid` sendiri |
| `progress/{roomId}/{uid}` | `auth !== null` | hanya `uid` sendiri + validasi transisi |
| `attempts/{roomId}/{uid}/...` | hanya `uid` sendiri | hanya `uid` sendiri, sekali tulis |
| `config/adminCode` | **tidak ada siapa pun** | **tidak ada siapa pun** (konsol saja) |
| `adminSessions/{uid}` | hanya `uid` sendiri | hanya bila `code === config.adminCode` |

Catatan: `.read`/`.write` di root default `false`. Papan peringkat membaca
`progress/{roomId}` lalu mengurutkan `score` DESC di sisi klien, atau memakai
`orderByChild('score')` (indeks `.indexOn: ["score"]` sudah didefinisikan).

---

## 6. Kontrak integrator klien (wajib)

1. **Dua tulis berurutan, jangan digabung.** Attempt dulu, tunggu commit,
   baru progress. Multi-path update attempt+progress DITOLAK aturan (§4.1).
2. **Kirim progress LENGKAP setiap kali** (12 field: `name, grade, rombel,
   color, score, hearts, zone, done, doneCount, lastQid, lastChoice,
   updatedAt`). Tulis sebagian (mis. hanya `score`) tetap diperiksa transisi
   dan akan ditolak bila melanggar.
3. **Jaga `doneCount` tetap sinkron dengan `done`** (+1 tiap jawaban benar,
   tetap saat salah, 0 saat create/reset).
4. **Naik zona = tulis tersendiri** setelah jawaban ke-8 zona lama. Jangan
   mencoba naik zona dalam tulis jawaban ke-8 itu — aturan memakai `oldDone`,
   jadi tulis itu akan ditolak.
5. **Presence:** update `players/{room}/{uid}` saat bergerak dengan throttle
   **~150 ms** + heartbeat `ts` tiap **~10–15 detik**; anggap pemain offline
   bila `ts` lebih tua dari **~30 detik**; `onDisconnect().remove()` saat keluar.
   Throttle ini penting untuk kuota bandwidth (lihat §8).
6. **Resume:** setelah sign-in anonim, baca `progress/{room}/{uid}` sendiri;
   bila ada, lanjutkan dari sana. Resume hanya bekerja di browser yang sama
   (uid anonim tersimpan di browser itu).
7. **Jangan pernah meminta `keys` dari klien.** Klien hanya membaca
   `questions`. Kunci jawaban tidak ada di kode klien dalam bentuk apa pun.
8. **Admin:** tulis `adminSessions/{uid} = {code, ts}` dengan kode admin
   (kode TIDAK PERNAH dibaca dari `config`), lalu tulis soal/kunci.
   Sesi berlaku 24 jam; setelah itu ulangi klaim.

---

## 7. Batas keamanan yang JUJUR

Aturan ini kuat untuk skor, tetapi bukan benteng yang tak tertembus. Yang
masih mungkin dilakukan klien nakal — dan kenapa risikonya diterima:

- **Brute-force 4 opsi dengan mengorbankan nyawa.** Menjawab asal tetap butuh
  attempt + progress yang sah; tiap tebakan salah mengurangi 1 nyawa. Setelah
  3 salah, nyawa habis dan reset menghapus SEMUA skor. Ekonomi nyawa inilah
  yang membuat brute-force tidak menguntungkan. (Soal uraian yang dijadikan
  pilihan ganda tetap 4 opsi — sama.)
- **Klaim nama pemain lain.** Tidak ada kata sandi siswa (by design — siswa
  hanya sign-in anonim). Siapa pun bisa memakai nama siapa pun. Ini diterima
  karena papan peringkat bersifat internal kelas dan guru mengenal siswanya;
  bila perlu, guru bisa mencocokkan nama dengan daftar hadir.
- **Resume terbatas ke browser yang sama.** `uid` anonim tersimpan di browser
  itu saja. Ganti perangkat/browser = identitas baru = progres lama tidak bisa
  dilanjutkan. Ini keterbatasan Anonymous Auth, bukan bug.
- **Tidak ada rate limit di aturan.** Aturan RTDB tidak bisa membatasi jumlah
  tulis per menit. Klien nakal bisa membanjiri tulis presence/attempt —
  dampaknya ke kuota bandwidth, bukan ke skor (skor tetap dijaga transisi).
  Mitigasi: throttle di klien (§6) + pantau Usage di konsol.
- **Kode admin bisa ditebak lewat oracle tulis bila pendek.** Aturan
  membandingkan kode yang dikirim dengan nilai tersimpan, jadi percobaan tulis
  dengan kode salah akan ditolak — tetapi penolakan itu sendiri memberi tahu
  penyerang bahwa tebakannya salah. Satu-satunya mitigasi adalah kode yang
  panjang dan acak (≥16 karakter, lihat §0).
- **Penukaran isi `done` (kelemahan yang diketahui).** Aturan memeriksa
  `done` lewat jumlah (`doneCount`) + keanggotaan `lastQid`, BUKAN lewat
  kesetaraan himpunan penuh — bahasa aturan tidak bisa mengiterasi kunci.
  Akibatnya, dalam satu jawaban benar, klien nakal bisa membuang satu kunci
  `done` lama dan menggantinya dengan kunci lain. **Dampaknya terbatas:**
  skor TIDAK bisa digelembungkan (skor hanya naik dari jawaban benar atas soal
  yang belum done — soal yang "ditukar masuk" ke `done` justru tidak bisa lagi
  dijawab untuk poin), dan naik zona tetap butuh `doneCount >= 8 * zona`
  (artinya 8 jawaban benar sungguhan per zona). Yang bisa dipalsukan hanyalah
  *soal mana* yang tercatat selesai untuk membuka zona — bukan skor.
  Satu-satunya perbaikan penuh adalah Cloud Functions, yang tidak tersedia di
  Spark.
- **Menjawab soal di luar zona aktif tidak dibatasi aturan.** Aturan tidak
  memeriksa `lastQid` berada di zona pemain. Pembatasan itu hanya dipegang
  klien (portal hanya muncul di dekat kristal zona aktif). Klien nakal bisa
  menjawab soal zona 5 lebih dulu — tetapi tetap harus menjawabnya dengan
  benar, dan skor yang didapat sama dengan menjawab jujur.
- **Posisi presence tidak bisa diverifikasi.** Koordinat `x/y` ditulis klien
  apa adanya; teleportasi mungkin. Dampaknya hanya visual (posisi avatar di
  peta), bukan skor.

---

## 8. Batas paket gratis (Spark) — terverifikasi

Sumber: halaman harga resmi Firebase — `https://firebase.google.com/pricing`
(dicek 30 Nov 2026). Angka di bawah adalah angka resmi saat itu; bila ragu,
cek ulang halaman tersebut sebelum acara.

| Layanan | Batas Spark (gratis) |
|---|---|
| **RTDB — koneksi simultan** | **100 koneksi** |
| **RTDB — storage** | **1 GB** |
| **RTDB — download** | **10 GB/bulan** (tanpa biaya s.d. 360 MB/hari) |
| **Anonymous Auth** | **gratis s.d. 50.000 MAU** (pengguna aktif bulanan) |

Catatan: sumber sekunder lama menyebut batas 3.000 DAU untuk Spark dengan
Identity Platform — angka itu TIDAK ada di halaman harga resmi saat ini;
angka yang dipakai di sini adalah 50.000 MAU dari halaman resmi.

### Implikasi

- **Satu kelas (~30 siswa + guru + admin ≈ 32 koneksi): AMAN.** Jauh di bawah
  batas 100 koneksi. Storage seed hanya ~69 KB — tidak berarti.
- **9 kelas bersamaan (246 siswa): MELEBIHI batas.** 246 koneksi > 100.
  **Kelas WAJIB main bergiliran — maksimal ~3 ruang bersamaan
  (≈90 koneksi).** Bila kuota terlampaui, Spark menghentikan layanan secara
  keras sampai akhir bulan (tidak ada tagihan otomatis).
- **Download adalah kuota yang paling ketat.** Perkiraan kasar skenario
  terburuk: presence dengan throttle 150 ms ≈ 30 pemain × ~7 tulis/detik ×
  ~75 byte per update per pendengar ≈ **~1,6 GB per ruang-jam**. Artinya
  ~2 jam main 3 ruang bersamaan sudah bisa mendekati batas 10 GB/bulan.
  Mitigasi (wajib diterapkan integrator klien):
  1. Naikkan throttle posisi ke **~500 ms** dan kirim hanya bila posisi
     berubah secara material (bukan tiap frame).
  2. Pisahkan heartbeat `ts` dari tulis posisi (heartbeat 10–15 detik saja).
  3. Jadwalkan kelas bergiliran; jangan jalankan semua ruang bersamaan.
  4. Pantau **Usage** di konsol Firebase selama acara.
  5. Bila perlu, naik ke Blaze sebagai pengaman: kelebihan download
     $1/GB, storage $5/GB — dengan pemakaian di atas, biaya tetap kecil.
- **Auth bukan masalah:** 246 siswa jauh di bawah 50.000 MAU.

---

## 9. Langkah deploy

1. Buat project Firebase baru di konsol (nama bebas, mis. `misi-asas`).
2. **Authentication → Sign-in method → aktifkan Anonymous.**
3. **Realtime Database → buat database** (pilih lokasi terdekat, mode
   *locked* — aturan akan diganti di langkah 5).
4. **GANTI `config.adminCode`** di `seed/questions-seed.json` dengan kode
   panjang acak ≥16 karakter (lihat §0). Jangan lewatkan langkah ini.
5. **Import seed:** di konsol RTDB → ⋮ (menu) → **Import JSON** → pilih
   `seed/questions-seed.json`. Periksa: `questions`, `keys`, dan `config`
   muncul dengan isi yang benar (120 soal, 120 kunci).
6. **Pasang aturan:** di konsol RTDB → tab **Rules** → tempel seluruh isi
   `database.rules.json` → **Publish**.
7. **Verifikasi cepat** (tanpa menulis kode): di tab **Data**, pastikan node
   `keys` dan `config` ada; di tab **Rules**, pastikan tidak ada peringatan.
   Uji live lengkap ada di §10.

---

## 10. Daftar uji live (untuk parent — satu per perilaku aturan)

Jalankan dengan dua akun anonim (A dan B) di browser berbeda, memakai data
seed yang sudah diimport. "DITOLAK" = tulis/baca gagal dengan
`PERMISSION_DENIED`; "DIIZINKAN" = berhasil.

| # | Uji | Harapan |
|---|---|---|
| 1 | A baca `questions/7/701` | DIIZINKAN |
| 2 | A baca `keys/7/701` dan `config/adminCode` | DITOLAK (kunci tidak bocor) |
| 3 | A buat progress baru (score 0, hearts 3, zone 1) | DIIZINKAN |
| 4 | B buat progress dengan score 5 | DITOLAK |
| 5 | A jawab benar TANPA menulis attempt dulu | DITOLAK |
| 6 | A tulis attempt, lalu jawab benar (soal 701) | DIIZINKAN; score +poin, `done={701}`, `doneCount=1` |
| 7 | A jawab salah (soal 702) | DIIZINKAN; hearts 3→2, score tetap |
| 8 | A jawab ulang soal 701 (sudah done) | DITOLAK |
| 9 | A tulis `score=75` langsung (tulis anak) | DITOLAK |
| 10 | A tulis `hearts=3` langsung saat hearts=2 | DITOLAK |
| 11 | A kirim multi-path update attempt+progress sekaligus | DITOLAK |
| 12 | B naik zona dengan 4/8 soal zona 1 | DITOLAK |
| 13 | B jawab 8/8 zona 1, lalu naik zona (tulis tersendiri) | DIIZINKAN |
| 14 | B reset saat hearts=3 | DITOLAK |
| 15 | B jawab salah 3× sampai hearts=0, lalu jawab lagi | DITOLAK (tidak bisa jawab saat nyawa 0) |
| 16 | B reset saat hearts=0 | DIIZINKAN (kembali score 0, hearts 3, zone 1) |
| 17 | B baca `attempts` milik A | DITOLAK; A baca attempts sendiri DIIZINKAN |
| 18 | A tulis presence sendiri / presence milik B | DIIZINKAN / DITOLAK |
| 19 | A baca `progress/7A` + `orderByChild('score')` | DIIZINKAN (papan peringkat) |
| 20 | Klaim adminSessions dengan kode SALAH | DITOLAK |
| 21 | Klaim adminSessions dengan kode BENAR | DIIZINKAN; lalu tulis soal/kunci baru DIIZINKAN |
| 22 | B (bukan admin) tulis soal | DITOLAK |
| 23 | Setelah admin edit kunci, A baca `keys/7/701` | DITOLAK (tetap tidak bocor) |
| 24 | A klaim `doneCount=8` dengan `done` berisi 1 soal | DITOLAK |
| 25 | A ganti `name` di progress yang sudah ada | DITOLAK |

---

## 11. Yang sudah diverifikasi (dan caranya)

- **Seed cocok 100% dengan `questions.json`** (dicek programatis):
  120 soal, 120 kunci, 40/kelas, skor 75/kelas, id unik 701–940, semua field
  identik dengan sumber. Seed dibuat oleh skrip dari `questions.json`,
  bukan diketik manual.
- **Simulator logika transisi (Python, meniru aturan): 17/17 skenario lolos**
  — jawaban benar/salah, 3× salah → reset diizinkan, reset saat hearts>0
  ditolak, tulis score/hearts langsung ditolak, naik zona 4/8 ditolak dan 8/8
  diizinkan, jawab ulang soal done ditolak, multi-path update ditolak,
  jawab tanpa attempt ditolak, jawab soal kelas lain ditolak, ganti nama
  ditolak, jawab saat hearts=0 ditolak.
- **Uji emulator Firebase live (RTDB + Auth emulator, aturan asli):
  37/37 uji lolos** — mencakup semua baris §10 di atas, termasuk
  kebocoran kunci (`keys`/`config` tidak bisa dibaca siapa pun, bahkan setelah
  admin mengedit kunci), privasi attempts, presence, papan peringkat
  (`orderByChild('score')`), alur admin (kode salah/benar), dan manipulasi
  `doneCount`.
- **Tidak ada rahasia di file keluaran:** grep memastikan tidak ada
  `apiKey`, kunci service account, atau kunci privat; satu-satunya nilai
  terkait admin adalah placeholder `GANTI_DENGAN_KODE_ADMIN`.
- **Tidak ada referensi Supabase** di file keluaran mana pun.

### Temuan emulator yang mengubah desain (dicatat agar tidak terulang)

1. Aturan RTDB **tidak punya `numChildren()`** — kompilator menolaknya.
   Diganti `doneCount` (angka eksplisit, §3.4).
2. **`$other: {.validate: false}` membutuhkan aturan per-child** untuk
   setiap field yang diizinkan — tanpanya, tulis yang sah ikut ditolak (§4.5).
3. `$idx` dan `$other` tidak boleh berdampingan di satu node
   ("Cannot have multiple default rules") — di node `options` hanya `$idx`
   yang dipakai.
4. Emulator butuh Java; token admin emulator diperlukan untuk memasang aturan
   lewat REST (`Authorization: Bearer <redacted>` seperti yang dikirim
   firebase-tools); variabel proxy lingkungan (`HTTP_PROXY` dkk.) membuat
   WebSocket SDK Firebase gagal — jalankan pengujian dengan variabel itu
   dihapus.

### Yang BELUM terverifikasi di Firebase live (konsol sungguhan)

- Aturan sudah diuji penuh di **emulator** (37/37), tetapi belum diuji di
  project Firebase sungguhan. Sebelum dipakai 246 siswa, jalankan daftar
  §10 sekali di project live (khususnya uji 2, 5, 6, 11, 21, 23).
- Angka kuota Spark diambil dari halaman harga resmi 30 Nov 2026; Firebase
  bisa mengubahnya — cek ulang sebelum acara bila jeda waktu sudah lama.
- Performa presence di 30 perangkat nyata (bandwidth §8 adalah perkiraan)
  belum diukur — pantau Usage saat uji coba kelas pertama.
