# DEPLOY.md — Panduan Deploy & Pemeliharaan

## Prasyarat

- Node.js (v18+) — untuk `clasp` dan tools cetak kartu
- Akun Google yang memiliki Spreadsheet

---

## Langkah 1: Install clasp (sekali saja)

```bash
npm install -g @google/clasp
clasp login
```

Setelah `clasp login`, browser akan terbuka, izinkan akses Google.

---

## Langkah 2: Buat proyek Apps Script baru

1. Buka [script.google.com](https://script.google.com)
2. Klik **New project**
3. Ubah nama proyek menjadi **"Absensi Silat Putra Setia"**
4. Salin **Script ID** dari URL: `https://script.google.com/d/<SCRIPT_ID>/edit`

---

## Langkah 3: Link clasp ke proyek

Di folder `backend/`, buat file `.clasp.json` (tidak dicommit ke GitHub):

```json
{
  "scriptId": "<SCRIPT_ID_DARI_LANGKAH_2>",
  "rootDir": "."
}
```

> ⚠️ File `.clasp.json` sudah ada di `.gitignore` — jangan commit ke repo.

---

## Langkah 4: Push kode ke Apps Script

```bash
cd backend
clasp push
```

Jawab `y` jika diminta konfirmasi overwrite.

---

## Langkah 5: Set Script Properties (WAJIB sebelum deploy)

Di Apps Script Editor:

1. Klik **Project Settings** (ikon gear ⚙️)
2. Gulir ke bagian **Script Properties**
3. Klik **Add script property** dan tambahkan:

| Property | Value |
|---|---|
| `COACH_PASSCODE` | *(passcode pilihan kamu — jangan tulis di sini)* |
| `SPREADSHEET_ID` | `1aLPEHwNJGRKLZpnupKEgxm-3inlTfTqjP58BYHYtCLc` |

> ⚠️ Jangan pernah tulis COACH_PASSCODE di kode, repo, atau dokumen apa pun.

---

## Langkah 6: Uji fungsi testReadSiswa (Kriteria M0)

1. Di Apps Script Editor, buka `Code.gs`
2. Pilih fungsi `testReadSiswa` dari dropdown
3. Klik **Run**
4. Buka **Execution log** — pastikan muncul 36 baris siswa dan ✅ M0 LULUS

---

## Langkah 7: Deploy sebagai Web App

1. Klik **Deploy** → **New deployment**
2. Pilih type: **Web app**
3. Atur:
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Klik **Deploy**, salin URL Web App

---

## Langkah 8: Setup GitHub Pages (frontend)

1. Buka repo GitHub kamu
2. Masuk ke **Settings** → **Pages**
3. Source: **Deploy from a branch**
4. Branch: `main`, folder: `/frontend`
5. Salin URL GitHub Pages yang dihasilkan

---

## Langkah 9: Konfigurasi URL API di frontend

Di `frontend/js/app.js`, ubah konstanta:

```javascript
const API_URL = 'https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec';
```

---

## Mengganti Passcode

1. Di Apps Script Editor, ubah nilai `COACH_PASSCODE` di Script Properties
2. Jalankan fungsi `invalidateAllTokens()` dari editor untuk hapus semua token lama
3. Semua pelatih harus login ulang

---

## Update Deployment v2 (Prestasi Google Drive & Biodata Anak)

Urutan cutover di bawah ini memastikan halaman pelatih v1 yang masih terbuka tidak menerima respons v2 tanpa `ringkasan.khusus`:

1. **Publikasikan frontend v2 terlebih dahulu:**
   - Salin/deploy isi folder `frontend/` ke root branch publikasi GitHub Pages (misal `gh-pages`) atau lewat GitHub Actions Pages workflow (catatan: pengaturan branch GitHub Pages hanya mendukung folder `/` atau `/docs`, bukan `/frontend` secara langsung).
   - Pastikan URL aplikasi memuat aset v2 (Service Worker `ps-rabek-v13`) dan minta pelatih memuat ulang halaman bila masih membuka tab v1.
2. **Push seluruh file backend terbaru ke Apps Script:**
   ```bash
   cd backend
   clasp push
   ```
3. **Jalankan `formatAllSheets` sekali di Apps Script Editor (`clasp open`):**
   - Google akan meminta izin tambahan untuk **Google Drive** (diperlukan untuk menyimpan Sertifikat & Surat Keterangan Prestasi di folder `Prestasi PS. RaBek`). Klik **Review Permissions -> Allow**.
   - Fungsi ini sekaligus menambahkan header biodata `I-O` di sheet `Siswa`, membuat & merapikan sheet `Prestasi`, serta menyembunyikan tab arsip `Peserta_Khusus`.
4. **Aktifkan versi Web App v2 tanpa mengganti URL:**
   - Klik **Deploy -> Manage deployments**
   - Klik ikon pensil (Edit) pada deployment aktif
   - Ubah **Version** menjadi **New version** (deskripsi: `v2 - hapus khusus, prestasi & biodata`)
   - Klik **Deploy**

---

## Troubleshooting

| Masalah | Solusi |
|---|---|
| `clasp push` error "not logged in" | Jalankan `clasp login` lagi |
| Fungsi uji error "tidak bisa buka spreadsheet" | Pastikan akun Google yang login clasp sama dengan pemilik spreadsheet |
| Sheet tidak ditemukan | Cek nama sheet persis sama (case-sensitive) |
| `COACH_PASSCODE belum diset` | Tambahkan di Script Properties (Langkah 5) |

