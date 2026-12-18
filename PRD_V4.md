# PRD v4.0: Performa Cepat Pindah Tab, Pembayaran Sebagian (Cicil), Mode Lihat Biodata & Pembersihan Teks

**Proyek:** Absensi Silat Putra Setia Rawa Bebek (`PS. RaBek`)
**Tanggal:** 19 Desember 2026
**Status:** Draft (Menunggu Persetujuan Pemilik sebelum Eksekusi)
**Active Skills for This Project:** `UI/UX Pro Max`, `UX Writing`, `Anti-Slop`, `CodeRabbit` (Mobbin MCP tetap nonaktif sesuai keputusan sebelumnya).

---

## 1. Latar Belakang & Akar Masalah (Berdasarkan Audit Kode)

Dari penggunaan langsung aplikasi live dan pemeriksaan kode frontend serta backend Google Apps Script, ditemukan 4 titik perbaikan utama:

1. **Pindah Tab Terasa Berat / Lambat (`Kas`, `Tunggakan`, `Prestasi`, `Presensi`):**
   - **Frontend (`app.js`):** Setiap kali pelatih pindah tab (`switchTab`), fungsi `loadRevenueMonth()`, `loadDebtors()`, dan `loadCoachPrestasi()` langsung mengosongkan cache memori (`cachedRevenueData = null`, `cachedPrestasiData = null`), mengganti layar dengan skeleton, lalu menembak HTTP POST baru ke Google Apps Script (rata-rata 1,5 sampai 4 detik per request). Akibatnya balik ke tab yang baru dibuka 5 detik lalu tetap menunggu loading dari nol.
   - **Backend (`sheets.gs`, `revenue.gs`):** `getAllAbsensi()` belum menggunakan `CacheService` dan melakukan 2 kali baca Google Sheets (`getLastDataRow` + `getRange`) di setiap panggilan `revenueMonth`, `debtors`, `sessionAttendance`, maupun `parentView`. Di `revenue.gs`, pemetaan absensi per sesi masih melakukan loop filter berulang. Selain itu, `updateSiswaBiodataRow()` menulis sel satu per satu (hingga 11 RPC terpisah saat simpan biodata).
2. **Belum Ada Alur Pembayaran Sebagian / Bayar Setengah:**
   - Sheet `Absensi` sebenarnya sudah memiliki kolom `Tarif` (G), `Status_Bayar` (H), dan `Jumlah_Dibayar` (I), namun frontend hanya menyediakan tombol **Bayar Lunas** (nominal penuh).
   - Di backend (`revenue.gs`), `markPaid()` saat ini menimpa `Jumlah_Dibayar` dengan `body.jumlah` (bukan mengakumulasi pembayaran bertahap), belum memvalidasi kelebihan bayar/nominal negatif, dan belum mengirim status turunan `Sebagian` ke UI.
   - Validasi sel Google Sheets di `formatSpreadsheet.gs` hanya mengizinkan `['Lunas', 'Belum', '-']` pada kolom `Status_Bayar` (H), sehingga status `Sebagian` wajib menjadi status turunan di API agar 100% aman bagi rumus sheet (`Rekap_Pendapatan`, `Ringkasan`, `Rekap_Siswa`).
3. **Elemen Tampilan yang Masih *Texty* (Padat Teks):**
   - Pada grafik **Tren Per Sesi** di Tab Kas (`charts.js`), strip detail di bawah header menampilkan kalimat panjang 2 baris (`19 Des (Reguler) • 2 hadir • Masuk Rp15.000 • Piutang Rp15.000`).
   - Beberapa kartu pada Tab Tunggakan, Kelola Sesi, serta pesan empty-state/hint form masih berupa kalimat deskriptif panjang alih-alih chip metrik ringkas.
4. **Tampilan Tab Biodata Tetap Berupa Form Mentah Setelah Diperbarui (`ortu.html`, `ortu.js`):**
   - Meskipun wali sudah menyimpan data lengkap (`9/9`), Tab Biodata tetap menampilkan 9 kotak input form secara permanen. Akibatnya:
     - Tidak ada rasa "sudah tersimpan rapi" secara visual.
     - Rawan tersentuh tidak sengaja saat menggulir layar di HP.
     - Tanggal lahir tampil dalam format mentah input browser (`12/19/2026`), bukan format Indonesia (`19 Desember 2026`).
     - Bagian kanan kolom bawah (`Kelas`) sempat berdekatan dengan tombol bulat WhatsApp saat digulir.

---

## 2. Goal & Target Users

- **Pelatih (`index.html`):** Pindah antar tab (`Presensi`, `Kas`, `Tunggakan`, `Sesi`, `Prestasi`) terasa instan (< 100ms saat data sudah di-cache/prefetch), dapat mencatat pembayaran penuh maupun sebagian/cicilan dengan 1 sampai 2 ketukan tanpa salah hitung, dan membaca metrik `Tren Per Sesi` dalam sekilas.
- **Wali Murid (`ortu.html`):** Setelah menyimpan biodata anak, langsung melihat kartu profil data diri yang bersih (Mode Lihat) dan hanya membuka form saat mengetuk `Edit`; status kas cicilan tampil jelas sebagai `Sebagian` tanpa membocorkan nominal Rupiah.

---

## 3. Scope (MVP In-Scope & Non-Goals)

### In-Scope (4 Pilar Utama)

#### Pilar 1: Percepatan Performa & Navigasi Instan (Frontend + Backend)
- **Stale-While-Revalidate (SWR) & Cache Per-Tab di `app.js`:**
  - Simpan cache terstruktur (`revenueCache[bulan]`, `debtorsCache`, `prestasiCache`, `attendanceCache[idSesi]`) lengkap dengan `fetchedAt` dan TTL segar 90 detik.
  - Pindah tab langsung merender data cache di layar **0ms tanpa skeleton**. Jika usia cache > 90 detik atau ditandai *stale*, sinkronisasi berjalan diam-diam di latar belakang dengan indikator kecil *Menyegarkan...* di tombol refresh (tidak mengosongkan layar).
  - Tombol `Refresh` manual pada tiap tab selalu memaksa ambil data terbaru dari server.
  - **Smart Cache Invalidation:** Mutasi tertentu hanya menandai cache terkait sebagai *stale*:
    - Scan hadir / Izin / Sakit / Hapus absensi -> invalidasi `revenue`, `debtors`, dan `attendance[idSesi]`.
    - Bayar lunas / bayar sebagian / pelunasan massal -> update optimis + invalidasi `revenue`, `debtors`, `attendance[idSesi]`.
    - Buat / ubah sesi -> invalidasi `revenue`, `debtors`.
    - Verifikasi prestasi -> update optimis pada `prestasiCache`.
- **Prefetch Latar Belakang Ringan:**
  - Setelah `initDashboard()` selesai memuat sesi aktif (delay ~1,2 detik agar kamera QR tidak terganggu), jalankan prefetch non-blocking untuk `revenueMonth` bulan berjalan dan `debtors` secara berurutan ringan sehingga klik pertama ke Tab `Kas` atau `Tunggakan` langsung terbuka instan.
- **Optimasi Backend Google Apps Script (`sheets.gs`, `revenue.gs`):**
  - Tambahkan cache `CacheService` untuk `Absensi` (TTL 120 detik, dengan chunking aman bila mendekati batas 100 KB per entri) dan invalidasi otomatis di `appendAbsensi`, `updateAbsensiRow`, serta `deleteAbsensiRow`.
  - Ganti pola baca 2x (`getLastDataRow` + `getRange`) pada `getAllAbsensi` & `getAbsensiSesi` menjadi 1x baca `getDataRange().getValues()`.
  - Ubah pemetaan `getRevenueMonth()` dari filter berulang $O(S \times A)$ menjadi grouping 1 pass $O(A)$ pakai map `absensiBySesi`.
  - Tambahkan `CacheService` 5 menit untuk `getTarif()` dan ubah `updateSiswaBiodataRow()` dari penulisan sel per sel (hingga 11 RPC) menjadi 1x batch `setValues()` pada baris siswa terkait.
  - Percepat juga Portal Wali Murid (`ortu.js`) dengan cache `sessionStorage` singkat saat berpindah reload ringan (tetap tombol `Perbarui` memaksa refresh dari server).

#### Pilar 2: Pembayaran Sebagian / Cicilan ("Bayar Setengah")
- **Aturan Data & Kompatibilitas Google Sheets (Zero Breaking Change):**
  - Kolom H (`Status_Bayar`) pada sheet `Absensi` tetap hanya menyimpan `'Lunas'` atau `'Belum'` (100% kompatibel dengan validasi sel dan semua rumus sheet).
  - Kolom I (`Jumlah_Dibayar`) menyimpan akumulasi total uang yang sudah dibayarkan untuk sesi tersebut.
  - API & UI memakai status turunan 3 tingkat:
    - `Lunas`: `tarif > 0 && jumlahDibayar >= tarif` (atau `statusBayar === 'Lunas'`).
    - `Sebagian`: `tarif > 0 && jumlahDibayar > 0 && jumlahDibayar < tarif`.
    - `Belum`: `tarif > 0 && jumlahDibayar <= 0`.
- **Peningkatan Endpoint `markPaid()` (`revenue.gs`):**
  - Mendukung parameter `mode: 'add' | 'set' | 'full'` (default `'full'` untuk kompatibilitas mundur jika `jumlah` tidak dikirim; `'add'` untuk cicilan bertahap agar pembayaran berikutnya otomatis **menambahkan** ke `jumlahDibayar` sebelumnya; `'set'` untuk koreksi nominal oleh pelatih).
  - Validasi ketat: menolak nominal negatif, `NaN`, atau total baru yang melebihi `tarifSesi` (kembalikan pesan jelas *"Nominal melebihi sisa tagihan RpX"*), dan otomatis mengubah kolom `Status_Bayar` jadi `'Lunas'` begitu `totalBaru === tarifSesi`.
  - Kembalikan `{ idSesi, idSiswa, tarif, statusBayar, paymentState, jumlahDibayar, sisa, metode, tglBayar }`.
- **UI Pembayaran Pelatih (`index.html`, `app.js`):**
  - **Modal Ringkas "Catat Pembayaran"** (terbuka saat klik tombol `Bayar` di Daftar Hadir sesi, Modal Hasil Scan, maupun kartu Tab Tunggakan):
    - Menampilkan progres jelas: `Tarif Rp15.000` | `Sudah dibayar Rp5.000` | `Sisa Rp10.000`.
    - Tombol utama 1-ketuk: **`Lunasi Sisa (Rp10.000)`** (atau `Bayar Lunas Rp15.000` jika belum ada cicilan).
    - Bagian **`Bayar Sebagian (Cicil)`**: tombol cepat nominal relevan (otomatis menyaring nominal < sisa, mis. `Rp5.000`, `Rp10.000`) + input nominal bebas (`inputmode="numeric"`) + tombol `Simpan Cicilan`.
  - **Indikator Visual di Daftar Hadir & Tab Tunggakan:**
    - Lencana kuning/amber **`Sebagian`** + keterangan singkat **`Kurang Rp5.000`** (mis. `Rp10rb / Rp15rb`).
    - Template WA Pengingat Tunggakan otomatis menampilkan rincian *"sisa Rp5.000 (sudah dibayar Rp10.000)"* untuk sesi yang baru dicicil.
- **Tampilan di Portal Wali Murid (`parent.gs`, `ortu.js`):**
  - **Tetap 0 nominal Rupiah** (aturan privasi keras).
  - Pada riwayat latihan, sesi cicilan tampil dengan pil kuning/amber **`Sebagian`** (di samping `Lunas` hijau dan `Belum Lunas` merah).
  - Filter `Belum Lunas` dan banner `Kas Belum Lunas` otomatis mencakup sesi berstatus `Belum` maupun `Sebagian`.

#### Pilar 3: Pembersihan Elemen *Texty* (Visual Scannable)
- **Readout Grafik `Tren Per Sesi` (`charts.js`, `style.css`):**
  - Ganti strip teks panjang 2 baris menjadi kartu mini terstruktur 2 tingkat:
    - Baris atas (ringkas): `19 Des • Reguler`
    - Baris bawah (3 kolom metrik sejajar `tabular-nums`): `HADIR: 2` | `MASUK: Rp15.000` | `PIUTANG: Rp15.000` (warna semantik hijau untuk Masuk, merah/netral untuk Piutang).
- **Pembersihan Teks Lainnya:**
  - Ringkas sub-teks kartu di Tab Tunggakan (ubah kalimat panjang menjadi chip jumlah sesi + badge sisa tagihan), Tab Kelola Sesi, serta pesan empty-state dan hint form di kedua portal agar tidak ada kalimat instruksi berulang.

#### Pilar 4: Mode Lihat & Mode Edit pada Tab Biodata (`ortu.html`, `ortu.js`, `style.css`)
- **Mode Lihat Profil (Default saat Biodata sudah ada & otomatis aktif setelah `Simpan Biodata`):**
  - Lembar `Data Diri Ananda` tampil bersih bergaya *Personal Details* N26:
    - Header lembar: **`Data Diri Ananda`** + tombol pil **`Edit`** (atau **`Lengkapi`** jika belum 9/9) di kanan atas.
    - Baris profil baca-saja yang rapi (dipisah garis tipis, nilai kosong tampil `-`, tanpa kotak input mentah):
      - `Nama Lengkap`
      - `Panggilan` | `Jenis Kelamin` (2 kolom)
      - `Tempat & Tanggal Lahir` (diformat rapi Indonesia, mis. `Bekasi, 19 Desember 2026`, bukan `12/19/2026`)
      - `No. WhatsApp Wali`
      - `Sekolah` | `Kelas` (2 kolom)
      - `Alamat Lengkap`
    - Cap waktu ringkas di bawah: `Diperbarui 19 Des 2026, 00:30 WIB`.
    - Tidak ada input mentah yang rawan tersentuh saat scroll, dan jarak bawah kartu aman dari tombol bulat WhatsApp.
- **Mode Edit (Aktif saat wali mengetuk `Edit` / `Lengkapi`):**
  - Menampilkan form edit 9 kolom yang sudah ada + tombol **`Batal`** (kembali ke Mode Lihat dengan konfirmasi jika ada perubahan belum disimpan) + **`Simpan Biodata`**.
  - Saat `Simpan Biodata` berhasil: data profil langsung diperbarui, tampilan **otomatis kembali ke Mode Lihat**, memicu kilau emas jika mencapai `9/9`, dan menampilkan toast sukses.

### Non-Goals (Tidak Masuk Tahap Ini)
- Migrasi backend keluar dari Google Apps Script / Google Sheets (mis. ke Supabase/Firebase) belum dilakukan di v4.0 agar operasional spreadsheet gratis dan laporan otomatis pelatih tetap utuh.
- Pembayaran online / payment gateway (QRIS otomatis/Midtrans) tidak masuk ruang lingkup; pencatatan tetap tunai/manual oleh pelatih.
- Tidak mengubah rumus pada sheet `Rekap_Pendapatan`, `Ringkasan`, atau `Rekap_Siswa`.

---

## 4. Tech Stack & Arsitektur File Terdampak

- **Backend (Google Apps Script, deploy via `clasp`):**
  - `backend/sheets.gs`: Cache `Absensi` + 1x batch read + cache `Tarif` + batch write `updateSiswaBiodataRow`.
  - `backend/revenue.gs`: `markPaid` mode `add`/`set`/`full`, validasi nominal/sisa, status turunan `Sebagian`, dan grouping 1 pass di `getRevenueMonth`.
  - `backend/parent.gs`: Serialisasi status turunan `Sebagian` tanpa nominal Rupiah pada `parentView`.
  - `backend/Code.gs`: Naikkan `version` ke `'2.2.0'`.
- **Frontend (Vanilla HTML/CSS/JS PWA, deploy via GitHub Pages):**
  - `frontend/js/app.js` & `frontend/index.html`: SWR cache per tab, background prefetch, modal Catat Pembayaran (Lunas & Sebagian), lencana `Sebagian`, dan update WA reminder.
  - `frontend/js/charts.js`: Redesign readout `Tren Per Sesi` menjadi grid 3 metrik sejajar.
  - `frontend/ortu.html` & `frontend/js/ortu.js`: Dual-mode Biodata (Mode Lihat <-> Mode Edit), format tanggal lahir Indonesia, dukungan status `Sebagian` tanpa angka uang.
  - `frontend/css/style.css` & `frontend/sw.js`: Gaya kartu profil baca-saja, grid readout 3 metrik, modal cicilan, lencana `Sebagian`, serta bump cache SW.

---

## 5. Core User Flows

1. **Pelatih Berpindah Tab Cepat:**
   Login -> Tab Presensi terbuka -> (latar belakang mem-prefetch `Kas` & `Tunggakan`) -> klik Tab `Kas` -> langsung tampil < 100ms -> klik `Tunggakan` -> langsung tampil < 100ms -> klik `Bayar` -> cache diperbarui optimis + sinkron ke server.
2. **Pelatih Mencatat Bayar Sebagian lalu Pelunasan:**
   Klik `Bayar` pada siswa (Tarif Rp15.000) -> pilih chip `Rp5.000` (atau ketik nominal) -> `Simpan Cicilan` -> status tampil `Sebagian • Kurang Rp10.000`, `Kas Masuk` naik Rp5.000, `Piutang` turun jadi Rp10.000 -> minggu berikutnya klik `Bayar` -> tombol utama langsung menawarkan `Lunasi Sisa (Rp10.000)` -> 1 ketuk -> `Lunas`.
3. **Wali Murid Melihat & Mengubah Biodata:**
   Buka Tab Biodata -> langsung tampil Mode Lihat yang bersih (tanggal lahir `19 Desember 2026`) -> ketuk `Edit` -> ubah data -> `Simpan Biodata` -> otomatis kembali ke Mode Lihat dengan data baru & kilau emas `9/9`.

---

## 6. Definition of Done & Verification Plan

- **Backend Verification:**
  - Validasi sintaks seluruh file `.gs` via Node `vm.Script`.
  - Uji logika `markPaid` (`add`, `set`, `full`, tolak nominal `<= 0` dan `> sisa`), `getRevenueMonth` (piutang = seharusnya - diterima), `getDebtors` (`sisa` akurat setelah bayar sebagian), dan `parentView` (nol kebocoran field uang + `statusBayar: 'Sebagian'`).
  - Deploy live ke Google Apps Script via `clasp push` + `clasp deploy` dan verifikasi `doGet` versi `2.2.0`.
- **Frontend & Visual Verification (Chrome Headless):**
  - Verifikasi pindah tab `Kas` <-> `Tunggakan` <-> `Prestasi` merender dari cache dalam 0 request ulang ketika masih segar (`<= 90s`), dan invalidasi berjalan setelah mutasi pembayaran/scan.
  - Verifikasi alur cicilan (`Bayar Sebagian` Rp5.000 -> tampil `Sebagian • Kurang Rp10.000` -> `Lunasi Sisa` Rp10.000 -> `Lunas`).
  - Verifikasi Tab Biodata default tampil Mode Lihat (format tanggal Indonesia), klik `Edit` masuk form, `Batal` kembali Mode Lihat, `Simpan Biodata` kembali ke Mode Lihat dengan data terbaru.
  - Verifikasi visual screenshot `360px`, `390px`, dan `768px`: readout `Tren Per Sesi` 3 kolom sejajar rapi, nol horizontal overflow, kontras >= 4,5:1, nol overlap tombol WA.
- **Quality & CodeRabbit Gate:**
  - Audit CodeRabbit CLI (`--uncommitted`) pada seluruh file frontend & backend yang berubah, semua temuan `critical`/`major` wajib nol sebelum push ke `main`.
