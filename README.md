# SATUSEHAT FHIR R4 Integration Hub 🏥✨

Aplikasi web dashboard integrasi mandiri berstandar **FHIR R4** untuk platform **SATUSEHAT Kementerian Kesehatan RI (Sandbox Environment)**. 

Sistem ini dirancang untuk memudahkan Fasyankes (Fasilitas Pelayanan Kesehatan) melakukan eksplorasi alur pendaftaran kunjungan pasien (*Encounter*) mulai dari otentikasi hingga registrasi sukses, lengkap dengan antarmuka pengguna (Frontend) premium bertema **Dark Mode & Glassmorphism**, serta eksportir dokumentasi API Postman Collection otomatis.

---

## 🚀 Fitur Utama
1. **Otentikasi Otomatis (OAuth2)**: Melakukan pertukaran kredensial `client_id` & `client_secret` untuk mendapatkan Bearer Token.
2. **Master Data Search (NIK Lookup)**: Pencarian NIK Pasien (`100000000000001`) & NIK Dokter (`100000000000002`) untuk mendapatkan Nomor IHS (Identifier Health System) secara dinamis.
3. **Persiapan Lokasi (Location Resource)**: Pembuatan data ruangan Poli Umum yang terikat pada ID Organisasi Fasyankes Anda (`10000004`).
4. **Registrasi Kunjungan (Encounter Resource)**: Pendaftaran kunjungan pasien (Status: `arrived`, Kelas: `AMB`) lengkap dengan timestamp ISO 8601 UTC+0 secara real-time.
5. **Interactive Web Dashboard**: Kontrol alur langkah-demi-langkah atau otomatis (1-klik), dilengkapi visualisator request/response JSON secara live dan log terminal sistem.
6. **Dual Mode (Real & Mock Fallback)**:
   - **Mode Simulasi (Mock)**: Dapat langsung dijalankan secara instan *out-of-the-box* tanpa kredensial asli untuk melihat visualisasi dan skema payload resmi.
   - **Mode Live**: Hubungkan langsung ke server asli Sandbox Kemenkes dengan memasukkan kredensial Anda.

---

## 🛠️ Tech Stack & Persyaratan
- **Backend Core**: Node.js, Express.js, Axios, Cors, Dotenv
- **Frontend UI**: HTML5, Vanilla CSS (Glassmorphism & Responsive Grids), Vanilla Javascript (ES6+)
- **Persyaratan Sistem**: Node.js versi 16+ dan npm terinstal pada komputer Anda.

---

## 📦 Panduan Instalasi & Penggunaan

### 1. Inisialisasi Proyek
Masuk ke direktori proyek dan instal semua dependensi yang diperlukan:
```bash
npm install
```

### 2. Konfigurasi Environment
Salin template konfigurasi `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
Buka file `.env` dan sesuaikan nilainya:
- `MOCK_MODE=true` (Ubah menjadi `false` jika Anda ingin mengetes langsung ke API Sandbox SATUSEHAT asli menggunakan kredensial Anda).
- `SATUSEHAT_CLIENT_ID` & `SATUSEHAT_CLIENT_SECRET` (Isi dengan kredensial sandbox resmi milik Fasyankes Anda).

### 3. Jalankan Aplikasi
Jalankan server Node.js lokal Anda:
```bash
npm start
```
Atau menggunakan script dev:
```bash
npm run dev
```

Server akan aktif pada alamat: **`http://localhost:3000`** 🌐
Buka browser Anda dan akses tautan di atas untuk masuk ke dashboard premium interaktif.

---

## 🧪 Dokumentasi API (Postman Collection)

Kami telah menyertakan file Postman Collection yang terkonfigurasi secara otomatis dengan script pasca-respon (*Post-Response Scripts*). Script ini secara cerdas akan menangkap data token, nomor IHS, dan ID ruangan yang baru dibuat, lalu menyimpannya ke variabel Postman Globals untuk digunakan langsung pada request berikutnya secara otomatis.

### Cara Menggunakan Postman Collection:
1. Buka aplikasi **Postman**.
2. Klik tombol **Import** di pojok kiri atas.
3. Pilih file **`satusehat_collection.postman_collection.json`** yang berada pada root direktori proyek ini (atau unduh langsung dari tombol "Postman Collection" di Dashboard Web).
4. Setelah berhasil diimpor, buka bagian **Variables** di dalam koleksi dan sesuaikan:
   - `client_id` (Masukkan Client ID Anda).
   - `client_secret` (Masukkan Client Secret Anda).
5. Klik kanan pada nama Koleksi, lalu pilih **Run Collection** untuk mengeksekusi seluruh rantai API dari langkah 1 sampai 4 secara berurutan, atau jalankan satu-satu sesuai nomor urut request.

---

## 📂 Struktur Direktori Proyek
```text
intero/
├── public/                 # Static Frontend Files
│   ├── index.html          # Dashboard HTML
│   ├── style.css           # Premium Styling (Glassmorphism)
│   ├── app.js              # Interactive UI logic
│   └── satusehat_collection.postman_collection.json # Unduhan Koleksi Postman
├── .env                    # Konfigurasi aktif (rahasia)
├── .env.example            # Template Konfigurasi
├── package.json            # Node.js manifest & dependencies
├── server.js               # Node.js Express Backend
├── satusehat_collection.postman_collection.json # Duplikat Deliverables Postman
└── README.md               # Dokumentasi Proyek
```

---

## 🏥 Penjelasan Skema FHIR R4 yang Digunakan

### 1. Patient & Practitioner Search
Pencarian dilakukan menggunakan query parameter `identifier` dengan standard system NIK Kemenkes:
`GET /Patient?identifier=https://fhir.kemkes.go.id/id/nik|100000000000001`
Respons sukses berupa `Bundle` FHIR R4 yang berisi data subjek lengkap dengan nomor IHS pada bidang `entry[0].resource.id`.

### 2. Location POST
Mengirimkan data spasial/ruangan bertipe `Room` dengan mengaitkannya ke Organisasi melalui `managingOrganization.reference`:
```json
{
  "resourceType": "Location",
  "status": "active",
  "name": "Ruang Poli Umum",
  "managingOrganization": { "reference": "Organization/10000004" }
}
```

### 3. Encounter POST
Registrasi kunjungan pasien dengan melampirkan referensi data dari langkah-langkah sebelumnya:
- `subject.reference` -> Mereferensikan `Patient/<PATIENT_IHS_ID>`
- `participant[0].individual.reference` -> Mereferensikan `Practitioner/<PRACTITIONER_IHS_ID>`
- `location[0].location.reference` -> Mereferensikan `Location/<LOCATION_ID>`
- `period.start` & `statusHistory.period.start` -> Diisi timestamp ISO 8601 UTC+0 real-time saat transaksi dikirimkan.

---
*Dibuat dengan dedikasi penuh untuk **Bang Jan**.* 🏥🚀
