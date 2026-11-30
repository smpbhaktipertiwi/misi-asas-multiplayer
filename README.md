# Misi ASAS: Petualangan Informatika — Versi Web Multiplayer

Game 3D untuk 246 siswa SMP Bhakti Pertiwi (kelas 7–9). Siswa login (nama + kelas +
rombel + warna), menjelajahi dunia 3D, mendekati kristal berlian untuk membuka soal
ASAS, dan saling melihat avatar teman sekelas bergerak di dalam game.

**Stack:** halaman statis (Vercel) + Firebase Realtime Database (paket gratis Spark).
Tidak ada server sendiri, tidak ada Cloud Functions.

## Isi repo

| File | Keterangan |
|---|---|
| `index.html` | Game lengkap (Three.js + Firebase). Satu-satunya file yang dibuka siswa. |
| `config.js` | Konfigurasi Firebase Web app — **isi dari Firebase Console sebelum deploy** (lihat bawah). |
| `firebase/database.rules.json` | Aturan keamanan RTDB — pasang di tab Rules konsol Firebase. |
| `firebase/seed/questions-seed.json` | 120 soal + 120 kunci (40/kelas, skor maks 75/kelas) — import sekali di konsol RTDB. |
| `firebase/DESIGN.md` | Dokumen desain backend lengkap (struktur data, cara penilaian tanpa Cloud Functions, batas keamanan, batas Spark, daftar uji live §10). |

## Cara deploy (ringkas — langkah persis ada di instruksi yang menyertai paket ini)

1. **Firebase:** buat project baru (Spark, jangan Blaze) di console.firebase.google.com
   dengan akun `muhamadhidayatullah7@gmail.com` → aktifkan **Authentication →
   Anonymous** → buat **Realtime Database** (lokasi `asia-southeast1`, mode locked).
2. **PENTING — kode admin:** ganti nilai `config.adminCode` di
   `firebase/seed/questions-seed.json` dengan kode acak **minimal 16 karakter**
   SEBELUM import. Nilai di repo ini hanyalah placeholder.
3. **Import seed:** konsol RTDB → Data → ⋮ → Import JSON → pilih seed tadi.
4. **Pasang aturan:** konsol RTDB → Rules → tempel isi `firebase/database.rules.json`
   → Publish.
5. **Isi `config.js`:** Project settings → Your apps → Web app → salin
   `apiKey, authDomain, databaseURL, projectId, storageBucket, messagingSenderId,
   appId` ke `config.js` (ganti semua placeholder `GANTI_DENGAN_...`).
6. **Vercel:** import repo ini dari GitHub (`smpbhaktipertiwi/misi-asas-multiplayer`),
   Framework Preset **Other**, Deploy. Tidak ada environment variable.

## Aturan main

1. Soal HANYA terbuka bila karakter mendekat ke kristal sampai tombol **BUKA PORTAL**
   muncul. Ketuk kristal langsung tidak membuka soal; tidak ada daftar misi.
2. Gerak pakai joystick analog (360°, kecepatan mengikuti dorongan tuas).
3. Kamera: geser satu jari/mouse untuk memutar, cubit dua jari/roda mouse untuk zoom.
4. Semua panel punya tombol ✕. Lembar soal bisa ditutup tanpa menjawab
   (✕ / "Tutup — Jawab Nanti Saja") tanpa penalti.
5. Jawaban salah TIDAK menampilkan kunci maupun pembahasan (hanya "Belum tepat");
   siswa bisa mencoba lagi portal yang sama.
6. Nyawa 3 untuk SELURUH permainan. Jawaban salah ketiga → dialog "Nyawa Habis" →
   "Mulai Ulang dari Awal" membersihkan SEMUA progres (skor 0, kembali ke Zona 1).
7. Tombol Keluar kembali ke login TANPA menghapus progres; masuk lagi dengan nama &
   kelas yang sama = melanjutkan (di browser yang sama).
8. Login: nama + Kelas 7/8/9 + Rombel A/B/C + warna. Satu ruang = satu kelas
   (~30 pemain).

## Batas paket gratis (Spark) — baca sebelum dipakai 246 siswa

- **RTDB: maks 100 koneksi simultan.** Satu kelas (~32 koneksi) aman; **9 kelas
  bersamaan (246 siswa) MELEBIHI batas → kelas WAJIB main bergiliran, maks ~3 ruang
  bersamaan.** Bila terlampaui, layanan berhenti sampai akhir bulan.
- **Download 10 GB/bulan** adalah kuota terketat (posisi pemain diperbarui tiap
  ~500 ms). Pantau **Usage** di konsol Firebase saat uji coba kelas pertama.
- Auth anonim gratis s.d. 50.000 pengguna aktif/bulan — bukan masalah.

## Catatan admin

- **JANGAN PERNAH commit seed dengan kode admin asli.** Kode admin hanya ada di
  database (diisi saat import) dan tidak pernah ada di repo, chat, atau klien.
- Panel Admin (tombol Admin di game, perlu kode admin): guru bisa menambah /
  mengubah / menghapus soal per kelas — berlaku untuk semua siswa. Karena kunci
  jawaban tidak bisa dibaca klien oleh siapa pun, form edit **tidak menampilkan
  jawaban benar/penjelasan yang tersimpan**; admin wajib mengisi ulang keduanya
  setiap kali menyimpan.
- Jawaban benar tidak menampilkan penjelasan (penjelasan hanya ada di kunci yang
  tidak bisa dibaca klien). Ini keterbatasan desain tanpa Cloud Functions.
- Resume progres hanya bekerja di browser/perangkat yang sama (identitas memakai
  Anonymous Auth).

## Verifikasi yang sudah dilakukan

- `node --check` skrip klien: lolos. Bank soal/kunci tidak ada di klien (grep 0).
- Seed cocok 100% dengan bank soal tervalidasi (120 soal, 40/kelas, skor 75/kelas).
- Aturan diuji di Firebase Emulator: simulator transisi 17/17, uji protokol +
  E2E klien 69/69 dan 33/33 (jawab benar/salah, naik zona, reset, admin, presence,
  peringkat). **Belum diuji di project Firebase live** — jalankan daftar uji
  `firebase/DESIGN.md` §10 sekali di project live sebelum dipakai siswa.
