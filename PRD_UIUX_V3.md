# PRD v3.1: Perombakan Total UI/UX & Visualisasi Chart KPI PS. RaBek (Referensi N26 iOS — Stress-Tested)

**Status:** Siap Eksekusi (Sudah melewati 2 putaran kritik arsitektur, data backend, dan ergonomi lapangan)  
**Target Aplikasi:** Frontend PWA `PS. RaBek` (`frontend/ortu.html` & `frontend/index.html`)  
**Cakupan Perubahan:** 100% Frontend (`HTML`, `CSS`, `JS`, `sw.js`). Backend Google Apps Script (`backend/*.gs`), struktur Google Sheets, folder Google Drive privat, dan kontrak API v2 **tidak diubah**.

---

## 1. Kritik Putaran 1 & Putaran 2 (13 Temuan Nyata yang Dibongkar)

### Putaran 1 — Kritik Permukaan & Struktur Web Lama
1. **Header bergaya navbar website 2018:** Bilah putih kaku `64px` di puncak setiap layar memakan ruang dan memisahkan chrome dari konten. Di v3, utilitas atas menyatu sebagai pil mengambang di puncak lembar krem ala N26.
2. **KPI statis tanpa visualisasi chart:** Angka teks semata tidak memperlihatkan tren konsistensi anak, rasio lunas malam ini, maupun perbandingan sesi paling ramai.
3. **Halaman login datar:** Diganti kanopi penuh Deep Maroon di atas yang melengkung mulus ke lembar input krem `32px`.
4. **Area kamera QR mati terasa seperti pesan error besar:** Diganti viewfinder gelap modern dengan siku pemindai dan tombol pil `Aktifkan Kamera QR` langsung di tengah bingkai.
5. **Kartu prestasi & biodata berat:** Prestasi diringkas dengan lencana medali bulat; Biodata diubah menjadi Kartu Keanggotaan Digital Maroon + form sand lapang.
6. **Popup tengah kaku & navigasi bawah datar:** Semua modal menjadi **iOS Bottom Sheet** dari bawah (`radius 28px`, *handle* atas, tombol aksi *sticky*) dan navigasi bawah menjadi **Floating Translucent Pill Bar** melayang ala N26.
7. **Daftar panjang tanpa pengelompokan bulan:** Riwayat latihan dan jadwal kini dikelompokkan per bulan (`Desember 2026`, `November 2026`).

### Putaran 2 — Kritik Lebih Dalam (Celah Data, Bloat Vertikal & Ergonomi Lapangan)
8. **Jebakan data backend pada chart (`parent.gs` & `revenue.gs`):**
   - `parent.gs` mengirim `statusHadir: 'Tidak tercatat'` (bukan `'Tidak Hadir'`) untuk sesi reguler terlewat, dan menyertakan sesi sejak awal berdiri padahal siswa mungkin baru bergabung (`tglGabung`). Untuk siswa baru (1-2 sesi), grafik batang 8 kolom kosong akan terlihat rusak.
   - `revenue.gs` mengirim `perSesi` khusus 1 bulan terpilih **termasuk sesi `Terjadwal` yang belum berlangsung (`0 hadir`, `Rp0`)**. Jika langsung digambar ke grafik, akhir bulan akan tampak anjlok ke nol.
   - **Solusi v3.1:** Chart Ortu menyaring sesi sebelum `tglGabung` (bila terisi), menangani `'Tidak tercatat'` secara eksplisit, dan memakai **strip konsistensi adaptif** (`1..8` sesi) tanpa batang kosong palsu. Chart Kas Pelatih memisahkan sesi `Terjadwal` masa depan sebagai batang putus-putus transparan (*upcoming*) atau menyembunyikannya dari perhitungan tren agar grafik tidak menyesatkan.
9. **Kontradiksi tinggi vertikal (*above-the-fold bloat*):**
   - Menumpuk Kartu Donut + Grafik 8 Sesi terpisah + 4 Tombol Bulat + Banner Gelap Kas akan memakan ~`640px` dan kembali mendorong `Riwayat Latihan & Kas` keluar layar pertama `360px`!
   - **Solusi v3.1:** Satukan **Donut `88%`** dan **Strip Konsistensi Mini (`36px`)** ke dalam **1 Kartu Sand Kompak** (`~165px`), diikuti 4 tombol aksi bulat (`~72px`). Total Lembar Atas hanya ~`275px` sehingga daftar riwayat tetap muncul di layar pertama `360x780` dan `390x844`!
10. **Bahaya 4 tombol bulat solid maroon pada toggle scanner Pelatih:**
    - Di N26, 4 tombol bulat adalah aksi sekali klik (bukan *toggle* ON/OFF). Di Portal Ortu (`Prestasi`, `Unggah`, `Biodata`, `Perbarui`) semuanya aksi langsung sehingga solid Deep Maroon sangat cocok.
    - Di **Dashboard Pelatih** (`Kilat`, `Auto Lunas`, `Senter`, `Kamera`), semuanya adalah **toggle status**. Jika keempatnya solid maroon, pelatih di aula remang tidak bisa membedakan mana yang sedang ON atau OFF!
    - **Solusi v3.1:** Toggle OFF = lingkaran sand lembut (`#EFECE5`) ikon gelap; Toggle ON = warna semantik tegas + cincin aktif (`Kilat` Maroon, `Auto Lunas` Emerald, `Senter` Gold, `Kamera` Obsidian aktif / Maroon saat mati).
11. **Kamera QR Pelatih tidak boleh tergusur oleh chart besar:**
    - Saat 36 siswa antre scan QR, tugas #1 pelatih adalah memindai cepat. Maka di Tab Presensi, **Chart Live Kehadiran + Rasio Lunas** dipasang ultra-ringkas di dalam kartu sesi atas (mini donut `44px` + bar rasio lunas tipis) sehingga bingkai kamera QR langsung tampil di tengah layar pertama tanpa scroll!
12. **Keamanan tab 5 item pada Floating Pill Bar di `360px` & bingkai layar desktop:**
    - Di HP `360px`, *floating pill* 5 tab pelatih hanya punya margin samping `8px` agar tiap tab mendapat lebar penuh (`~68px`) dan label `Tunggakan` tidak terpotong elipsis.
    - Di layar lebar/desktop (`>= 640px`), aplikasi tampil sebagai bingkai mobile terpusat (`480px`) di atas latar studio netral lembut (bukan layar hitam pekat penuh selebar monitor 1440px).
13. **Celah state nyata (cold start GAS 2-4 detik, siswa baru/nonaktif, & unsaved biodata):**
    - Tambahkan *shimmer skeleton* khusus sesuai bentuk chart & lembar daftar saat memuat dari Apps Script agar tidak terjadi lompatan layout (CLS).
    - Tangani siswa baru (`0` sesi) dan `isNonaktif` secara bersih tanpa grafik kosong aneh.
    - Tambahkan indikator **`Perubahan belum disimpan`** + konfirmasi lembut saat orang tua mencoba pindah tab setelah mengedit form Biodata.
    - Tambahkan KPI turunan client-side bernilai tinggi di Tab Kas Pelatih: **Rasio Kolektibilitas (`% Lunas`)** dan **Rata-rata Hadir per Sesi (`siswa/sesi`)**, serta shortcut 1-tap **`Unggah`** di Beranda Ortu yang langsung membuka *Bottom Sheet* Tambah Prestasi.

---

## 2. Arsitektur Desain v3.1 (DNA N26 iOS + Identitas PS. RaBek)

| Elemen Sistem | Spesifikasi Terkunci v3.1 |
|---|---|
| **Bingkai Latar (*Backdrop*)** | Mobile `< 640px`: Obsidian-Maroon pekat (`#160A0B`) dengan celah pemisah `10px` antar lembar bulat. Desktop `>= 640px`: latar studio netral gelap lembut (`#211718`) dengan bingkai kolom aplikasi terpusat `480px`. |
| **Stacked Rounded Sheets** | Lembar besar krem batu hangat (`#FAF8F5`, `border-radius: 28px`) tanpa border kotak keras. |
| **Kartu Ringkasan Sand** | Permukaan pasir lembut (`#EFECE5`, `border-radius: 20px`) untuk KPI, chart, & kartu keanggotaan. |
| **Input Bergaya N26** | Isian sand lembut (`#EFECE5`, sudut `14px`, tinggi `50px`, font `1rem`) tanpa border keras; fokus memunculkan cincin Deep Maroon tegas (`:focus-visible`). |
| **Palet Aksen Semantik** | Deep Maroon (`#7B1317`), Antique Gold (`#D4AF37` / `#E8C55A`), Emerald (`#1B6E36`), Crimson (`#B91C1C`), Info Blue (`#1D4ED8`), Warning Amber (`#8A4500`). Semua pasangan teks teruji `>= 4.5:1` WCAG AA. |
| **Kartu Editorial Gelap** | Kartu `#1F0D10` di dalam lembar daftar untuk `Informasi Kas Latihan` (pil emas `Lihat` -> langsung filter `Belum Lunas`) dan status sesi terkunci. |
| **Floating Glass Bottom Nav** | Kapsul kaca tembus pandang melayang (`border-radius: 999px`, `backdrop-filter: blur(20px)`, kapsul sorotan aktif, tinggi sentuh `>= 48px`). |
| **Bottom Sheet Modals** | Di HP (`< 640px`): menempel bawah (`radius 28px 28px 0 0`), *handle* atas, tombol tutup bulat `44px`, isi scrollable, tombol aksi *sticky* di bawah. Di desktop `>= 640px`: dialog terpusat modern `radius 24px`. |

---

## 3. Spesifikasi Visualisasi Chart KPI (`frontend/js/charts.js` — Pure Inline SVG)

Seluruh chart ditulis modular dalam 1 file ringan `frontend/js/charts.js` tanpa CDN eksternal (instant offline PWA, tajam di layar Retina, `role="img"` + `aria-label` aksesibel, dan dukungan ketuk untuk inspeksi detail):

1. **Chart 1 — Radial Donut Keaktifan + Mini Strip Konsistensi Adaptif (Beranda Ortu):**
   - Menyatu di dalam 1 Kartu Sand Kompak (total tinggi ~`165px`): Donut radial `68px` (`88%`, `7 dari 8 sesi`) + baris pil konsistensi adaptif hingga 8 sesi terakhir setelah `tglGabung` (kode warna + tinggi + bentuk untuk `Hadir`, `Izin`, `Sakit`, `Tidak tercatat`).
   - Ketuk pil sesi mana pun untuk memunculkan ringkasan 1 baris (`Sabtu, 12 Des • Reguler • Hadir • Kas: Lunas`, tetap **nol nominal uang**). Jika `0` sesi, tampilkan status kalem tanpa grafik kosong.
2. **Chart 2 — Live Session Mini Donut + Bar Rasio Lunas (Tab Presensi Pelatih):**
   - Menyatu ultra-ringkas di dalam kartu sesi lembar atas: Mini Donut `46px` (`12/36 Hadir`, live update tiap scan QR) + bar proporsi `Lunas vs Belum Lunas` malam ini, menjaga kamera QR tetap tampil langsung di layar pertama tanpa scroll.
3. **Chart 3 — Grafik Tren Kas & Kehadiran Per Sesi + KPI Kolektibilitas (Tab Kas Pelatih):**
   - Di Lembar Atas: angka saldo besar **`Rp1.165.000`**, bar **Kolektibilitas (`% Lunas`)**, serta KPI turunan **`Rata-rata Hadir/Sesi`**.
   - Di Lembar Bawah: **Interactive SVG Bar Chart** dengan switch pil ala N26 (**`Kas (Rp)` | `Kehadiran`**). Hanya memplot sesi yang sudah berlangsung/punya kehadiran (sesi `Terjadwal` masa depan dengan nilai 0 ditandai lembut atau disaring agar tidak membuat tren tampak anjlok). Ketuk batang untuk menampilkan detail pasti sesi tersebut.
4. **Chart 4 — Mini Ring Kelengkapan Biodata (`9/9`) & Proporsi Verifikasi Prestasi:**
   - Mini donut `44px` di pojok **Kartu Keanggotaan Digital Maroon** (Tab Biodata Ortu) dan bar proporsi `Terverifikasi vs Menunggu` di Tab Prestasi Pelatih.

---

## 4. Cetak Biru Layar & Alur Utama

### Portal Wali Murid (`ortu.html`, `ortu.js`)
- **Login:** Kanopi penuh Deep Maroon -> lembar masuk krem `32px`, input sand, CTA pil tunggal, WA `Lupa PIN` sekunder.
- **Tab Absensi (Beranda):**
  - *Lembar Atas (~275px):* Bar utilitas menyatu (`PS. RaBek` kiri, tombol `Keluar` kanan) -> Kartu Sand Terpadu (identitas anak + Chart 1 Donut + Mini Strip Konsistensi interaktif) -> **4 tombol aksi bulat Deep Maroon** (`Prestasi`, `Unggah` 1-tap langsung buka Bottom Sheet prestasi, `Biodata`, `Perbarui`).
  - *Lembar Bawah:* Judul `Riwayat Latihan & Kas` + pil filter (`Semua`, `Hadir`, `Belum Lunas`) -> Kartu Editorial Gelap `Informasi Kas Latihan` (bila ada belum lunas, klik pil emas `Lihat` langsung filter) -> Daftar riwayat **terkelompok per bulan** dengan ikon status melingkar & lencana pil `Kas: Lunas` / `Kas: Belum Lunas`.
- **Tab Prestasi:** Lembar atas (ringkasan + tombol pil `+ Tambah Prestasi & Sertifikat`) + lembar bawah (daftar prestasi ringkas dengan medali bulat Emas/Perak/Perunggu & chip `Sertifikat` / `Surat Keterangan`) + *Bottom Sheet* unggah kustom.
- **Tab Biodata:** Lembar atas (**Kartu Keanggotaan Digital Maroon** + grid read-only + Ring `9/9`) + lembar bawah (form input sand terkelompok + proteksi **`Perubahan belum disimpan`** saat pindah tab).

### Dashboard Pelatih (`index.html`, `app.js`)
- **Login:** Kanopi penuh Deep Maroon + lembar login krem `32px`.
- **Tab Presensi:** Lembar atas (kartu sesi + Chart 2 mini live donut & bar rasio lunas + tombol pil `Ganti Sesi` + **4 toggle bulat berstatus ON/OFF jelas**: `Kilat`, `Auto Lunas`, `Senter`, `Kamera`) + lembar bawah (viewfinder kamera QR modern dengan tombol tengah `Aktifkan Kamera QR` saat mati + pencarian pil manual + `Daftar Hadir Latihan` & tombol kunci sesi).
- **Tab Kas:** Lembar atas (saldo besar `Kas Masuk (Lunas)` + pemilih bulan pil + bar kolektibilitas + KPI `Belum Lunas`, `Total Hadir`, `Rata-rata/Sesi` + aksi cepat `Salin WA` & `Perbarui`) + lembar bawah (Chart 3 interaktif `Kas (Rp)` | `Kehadiran` + ringkasan kategori dinamis + tabel `Rincian Per Sesi` tanpa terpotong).
- **Tab Tunggakan, Sesi & Prestasi Pelatih:** Seluruhnya mengikuti pola 2 lembar krem terpisah celah gelap (Lembar Atas = ringkasan/filter/pencarian; Lembar Bawah = daftar rapi terkelompok) dan seluruh modal menjadi **Bottom Sheet** seragam.

---

## 5. Active Skills, Tahapan Eksekusi & Definition of Done

- **Active Skills:** `UI/UX Pro Max`, `UX Writing`, `Anti-Slop`, `CodeRabbit`.
- **Fase Eksekusi:**
  1. **Fase 1:** Buat `frontend/js/charts.js` (4 chart SVG aksesibel & edge-case safe) + bangun sistem desain v3.1 di `frontend/css/style.css` + perbarui `common.js` (Bottom Sheet viewer/confirm) & `pwa.js`.
  2. **Fase 2:** Rombak penuh **Portal Wali Murid** (`ortu.html`, `ortu.js`) termasuk Chart 1, 1-tap `Unggah`, pengelompokan bulan, Kartu Keanggotaan Digital, dan *unsaved-changes guard* Biodata.
  3. **Fase 3:** Rombak penuh **Dashboard Pelatih** (`index.html`, `app.js`) termasuk Chart 2, Chart 3, toggle ON/OFF jelas, viewfinder QR modern, dan semua *Bottom Sheet*.
  4. **Fase 4:** Uji otomatis Chrome (`360px`, `390px`, `768px` — 28+ skenario termasuk chart tap, unsaved biodata guard, edge case 0 sesi, dan zero overflow), audit kontras WCAG AA `>= 4.5:1`, inspeksi visual seluruh screenshot sebelum vs sesudah, review **CodeRabbit CLI**, bump `sw.js`, dan push live ke GitHub Pages.
- **Definition of Done:** Semua 13 temuan teratasi, nol perubahan/regresi backend & privasi, 100% tes Chrome & WCAG AA lulus, 0 temuan `critical`/`major` di CodeRabbit CLI, dan versi v3.1 live di GitHub Pages.
