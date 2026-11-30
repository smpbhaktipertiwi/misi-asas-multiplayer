/* ============================================================
   TEMPLATE KONFIGURASI FIREBASE — Misi ASAS (standalone)
   ------------------------------------------------------------
   ISI FILE INI DARI FIREBASE CONSOLE sebelum game dipakai:
   Project settings (ikon gerigi) -> Your apps -> Web app
   -> salin nilai-nilainya ke bawah, ganti semua placeholder
   "GANTI_DENGAN_...".
   ------------------------------------------------------------
   PENTING:
   - Jangan pernah mengisi file ini dengan kunci service account
     atau kunci privat apa pun — hanya konfigurasi Web app biasa.
   - Bila file ini masih berisi placeholder, game menampilkan
     "Game belum terhubung ke server — hubungi guru" di layar
     login dan tidak akan crash.
   - Blok try/catch di bawah sengaja ada: firebase.database()
     melempar galat fatal bila databaseURL bukan URL valid,
     sehingga inisialisasi tanpa guard akan mematikan seluruh
     halaman saat config masih placeholder (diuji 30 Nov 2026).
   ============================================================ */
const firebaseConfig = {
  apiKey: "AIzaSyDpWDLX3xHo0j2zPZZMjRl3R4KVsdjUzzo",
  authDomain: "misi-asas.firebaseapp.com",
  databaseURL: "https://misi-asas-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "misi-asas",
  storageBucket: "misi-asas.firebasestorage.app",
  messagingSenderId: "514788500755",
  appId: "1:514788500755:web:83e92638d3f3f18e5da6e6"
};

/* Inisialisasi Firebase (pola standar). auth/db tetap null bila config
   masih placeholder — index.html memeriksa itu sebelum memakai Firebase. */
var auth = null;
var db = null;
try {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.database();
} catch (err) {
  /* Config masih placeholder / SDK gagal dimuat — bukan galat fatal di sini;
     index.html menampilkan pesan "belum terhubung ke server". */
  if (window.console) console.warn("Firebase belum dikonfigurasi:", err && err.message);
}
