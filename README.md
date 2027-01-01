# Neo-Nusantara 2099

Game web **Pixel City Multiplayer** dengan sistem **Daftar & Masuk (Username + Password)** di mana setiap username bersifat **unik** (tidak bisa sama, case-insensitive). Siap di-deploy ke **GitHub** dan **Railway**.

## Fitur Utama
- **Daftar akun (`/api/register`)**: username 3–16 karakter (huruf, angka, `_`), password minimal 4 karakter. Menolak username duplikat dengan status `409 Conflict`.
- **Login akun (`/api/login`)**: verifikasi password menggunakan `crypto.scryptSync` + `crypto.timingSafeEqual`.
- **Sesi & profil (`/api/me`, `/api/profile`, `/api/logout`)**: menyimpan warna jaket dan distrik terakhir pemain.
- **Health check (`/health`)**: siap digunakan Railway.

## Menjalankan Secara Lokal
```bash
npm install
npm start
```
Buka `http://localhost:3000`.

## Cara Deploy ke GitHub
```bash
git init
git add .
git commit -m "Initial commit: Neo-Nusantara 2099 with unique username auth"
git branch -M main
git remote add origin https://github.com/USERNAME_KAMU/neo-nusantara-2099.git
git push -u origin main
```

## Cara Deploy ke Railway
1. Buka [Railway](https://railway.app) dan klik **New Project** → **Deploy from GitHub repo**.
2. Pilih repository `neo-nusantara-2099`.
3. Railway akan otomatis mendeteksi Node.js, menjalankan `npm install` lalu `npm start` (sesuai `railway.json`).
4. *(Opsional namun disarankan)* Tambahkan **Volume** di Railway dan set environment variable `DATA_DIR=/data` agar data akun (`users.json`) tidak hilang saat redeploy.
5. Buka tab **Settings → Networking → Generate Domain** untuk mendapatkan URL publik.
