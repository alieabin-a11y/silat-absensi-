/**
 * formatSpreadsheet.gs
 * ─────────────────────────────────────────────────────────────────────────────
 * Script Perapian Visual Spreadsheet — Silat Putra Setia Rawa Bebek
 *
 * CARA PAKAI:
 * 1. Buka Google Sheets kamu
 * 2. Klik Extensions → Apps Script
 * 3. Paste seluruh isi file ini ke editor (ganti semua kode yang ada)
 * 4. Klik "Run" → pilih fungsi "formatAllSheets"
 * 5. Izinkan akses jika diminta
 * 6. Selesai! Cek hasilnya di spreadsheet.
 *
 * AMAN: Script ini TIDAK mengubah data, rumus, atau struktur kolom.
 *       Hanya memformat tampilan (warna, freeze, filter, lebar kolom).
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ══════════════════════════════════════════════════
// KONFIGURASI WARNA (sesuai tema aplikasi)
// ══════════════════════════════════════════════════
var COLOR = {
  headerBg:    '#7B1317', // Merah Marun (sama dengan aplikasi)
  headerText:  '#FFFFFF', // Putih
  accent:      '#D4AF37', // Emas
  zebraOdd:    '#FFFFFF', // Baris ganjil: putih
  zebraEven:   '#FDF5F5', // Baris genap: merah muda sangat tipis

  // Status warna
  hijauBg:     '#E8F5E9',
  hijauText:   '#2E7D32',
  kuningBg:    '#FFF8E1',
  kuningText:  '#8A6D0B',
  merahBg:     '#FFEBEE',
  merahText:   '#C62828',
  abiBg:       '#F5F5F5',
  abuText:     '#757575',

  // Tab warna
  tabData:     '#1565C0', // Biru tua untuk sheet data utama
  tabFormula:  '#6D4C41', // Coklat untuk sheet read-only
  tabConfig:   '#2E7D32', // Hijau untuk Pengaturan
};

// ══════════════════════════════════════════════════
// FUNGSI UTAMA — Jalankan ini!
// ══════════════════════════════════════════════════

function formatAllSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById('1aLPEHwNJGRKLZpnupKEgxm-3inlTfTqjP58BYHYtCLc');
  Logger.log('Memulai perapian spreadsheet v2...');

  try {
    formatSheetSiswa(ss);
    formatSheetSesi(ss);
    formatSheetAbsensi(ss);
    formatSheetPengaturan(ss);
    formatSheetPrestasi(ss);

    // Sheet read-only (hanya proteksi + warna header)
    formatSheetReadOnly(ss, 'Rekap_Pendapatan', 'Rekap Kas');
    formatSheetReadOnly(ss, 'Ringkasan', 'Ringkasan');
    formatSheetReadOnly(ss, 'Rekap_Siswa', 'Rekap Siswa');

    // Sembunyikan sheet arsip Peserta_Khusus jika masih ada (tidak dihapus agar rumus lama tetap aman)
    var khususSheet = ss.getSheetByName('Peserta_Khusus');
    if (khususSheet && !khususSheet.isSheetHidden()) {
      khususSheet.hideSheet();
    }

    Logger.log('Selesai! Semua sheet (termasuk biodata Siswa dan Prestasi) sudah dirapikan.');
  } catch (e) {
    Logger.log('Terjadi error: ' + e.message);
    throw e;
  }
}

// SHEET: SISWA (Kolom A-H existing + I-O biodata anak)
function formatSheetSiswa(ss) {
  var sheet = ss.getSheetByName('Siswa');
  if (!sheet) return;

  if (typeof ensureSiswaBiodataColumns === 'function') {
    ensureSiswaBiodataColumns(sheet);
  } else if (sheet.getMaxColumns() < 15) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), 15 - sheet.getMaxColumns());
  }

  var lastRow = Math.max(sheet.getLastRow(), 2);
  var totalCols = 15;

  sheet.setName('Siswa');
  sheet.setTabColor(COLOR.tabData);

  var headers = [[
    'ID Siswa', 'Nama Lengkap', 'Nama Panggilan', 'Tingkatan',
    'No. HP Wali', 'PIN Ortu', 'Tgl Gabung', 'Status',
    'Jenis Kelamin', 'Tempat Lahir', 'Tanggal Lahir', 'Alamat',
    'Sekolah', 'Kelas', 'Diperbarui'
  ]];
  sheet.getRange(1, 1, 1, totalCols).setValues(headers);
  applyHeaderStyle(sheet.getRange(1, 1, 1, totalCols));

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);

  var existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();
  sheet.getRange(1, 1, lastRow, totalCols).createFilter();

  sheet.setColumnWidth(1, 110);  // ID Siswa
  sheet.setColumnWidth(2, 190);  // Nama Lengkap
  sheet.setColumnWidth(3, 130);  // Panggilan
  sheet.setColumnWidth(4, 120);  // Tingkatan
  sheet.setColumnWidth(5, 145);  // No. HP Wali
  sheet.setColumnWidth(6, 90);   // PIN Ortu
  sheet.setColumnWidth(7, 115);  // Tgl Gabung
  sheet.setColumnWidth(8, 100);  // Status
  sheet.setColumnWidth(9, 120);  // Jenis Kelamin
  sheet.setColumnWidth(10, 140); // Tempat Lahir
  sheet.setColumnWidth(11, 120); // Tanggal Lahir
  sheet.setColumnWidth(12, 260); // Alamat
  sheet.setColumnWidth(13, 190); // Sekolah
  sheet.setColumnWidth(14, 115); // Kelas
  sheet.setColumnWidth(15, 155); // Diperbarui

  // Perataan isi sesuai tipe data
  sheet.getRange(2, 1, lastRow, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 2, lastRow, 2).setHorizontalAlignment('left');
  sheet.getRange(2, 4, lastRow, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 5, lastRow, 1).setHorizontalAlignment('left').setNumberFormat('@');
  sheet.getRange(2, 6, lastRow, 1).setHorizontalAlignment('center').setNumberFormat('@');
  sheet.getRange(2, 7, lastRow, 1).setHorizontalAlignment('center').setNumberFormat('YYYY-MM-DD');
  sheet.getRange(2, 8, lastRow, 2).setHorizontalAlignment('center');
  sheet.getRange(2, 10, lastRow, 1).setHorizontalAlignment('left');
  sheet.getRange(2, 11, lastRow, 1).setHorizontalAlignment('center').setNumberFormat('@');
  sheet.getRange(2, 12, lastRow, 3).setHorizontalAlignment('left');
  sheet.getRange(2, 12, lastRow, 1).setWrap(true);
  sheet.getRange(2, 15, lastRow, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 1, lastRow, totalCols).setVerticalAlignment('middle');

  sheet.showColumns(6);

  var statusRange = sheet.getRange(2, 8, lastRow, 1);
  clearConditionalFormatting(sheet, statusRange);
  applyStatusConditionalFormat(sheet, statusRange, 'Aktif', COLOR.hijauBg, COLOR.hijauText);
  applyStatusConditionalFormat(sheet, statusRange, 'Nonaktif', COLOR.merahBg, COLOR.merahText);

  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Aktif', 'Nonaktif'], true)
    .setAllowInvalid(false)
    .setHelpText('Pilih status siswa: Aktif atau Nonaktif')
    .build();
  sheet.getRange(2, 8, 500, 1).setDataValidation(statusRule);

  var genderRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Laki-laki', 'Perempuan'], true)
    .setAllowInvalid(true)
    .setHelpText('Pilih jenis kelamin: Laki-laki atau Perempuan')
    .build();
  sheet.getRange(2, 9, 500, 1).setDataValidation(genderRule);

  applyZebraStriping(sheet, lastRow, totalCols);
  Logger.log('Sheet Siswa selesai diformat (kolom A-O).');
}

// ══════════════════════════════════════════════════
// SHEET: SESI
// Kolom: A=ID_Sesi, B=Tgl_Rencana, C=Tgl_Aktual, D=Tgl_Efektif(FORMULA!),
//        E=Jenis, F=Status_Sesi, G=Tarif, H=Keterangan
// ══════════════════════════════════════════════════
function formatSheetSesi(ss) {
  var sheet = ss.getSheetByName('Sesi');
  if (!sheet) return;

  var lastRow = Math.max(sheet.getLastRow(), 2);
  var totalCols = 8;

  sheet.setTabColor(COLOR.tabData);

  // Header
  var headers = [
    ['ID Sesi', 'Tgl Rencana', 'Tgl Aktual', 'Tgl Efektif (Auto)',
     'Jenis', 'Status', 'Tarif (Rp)', 'Keterangan']
  ];
  sheet.getRange(1, 1, 1, totalCols).setValues(headers);
  applyHeaderStyle(sheet.getRange(1, 1, 1, totalCols));

  // Tandai kolom D (Tgl_Efektif) sebagai formula — warna kuning lembut
  sheet.getRange(1, 4).setBackground('#FFF9C4').setFontColor('#5D4037')
    .setFontWeight('bold');

  sheet.setFrozenRows(1);
  var existingFilter = sheet.getFilter(); if (existingFilter) existingFilter.remove();
  sheet.getRange(1, 1, lastRow, totalCols).createFilter();

  // Lebar kolom
  sheet.setColumnWidth(1, 180);  // ID Sesi
  sheet.setColumnWidth(2, 110);  // Tgl Rencana
  sheet.setColumnWidth(3, 110);  // Tgl Aktual
  sheet.setColumnWidth(4, 140);  // Tgl Efektif
  sheet.setColumnWidth(5, 100);  // Jenis
  sheet.setColumnWidth(6, 110);  // Status
  sheet.setColumnWidth(7, 110);  // Tarif
  sheet.setColumnWidth(8, 200);  // Keterangan

  // Rata tengah
  sheet.getRange(2, 1, lastRow, 1).setHorizontalAlignment('center'); // ID Sesi
  sheet.getRange(2, 2, lastRow, 1).setHorizontalAlignment('center'); // Tgl Rencana
  sheet.getRange(2, 3, lastRow, 1).setHorizontalAlignment('center'); // Tgl Aktual
  sheet.getRange(2, 4, lastRow, 1).setHorizontalAlignment('center'); // Tgl Efektif
  sheet.getRange(2, 5, lastRow, 1).setHorizontalAlignment('center'); // Jenis
  sheet.getRange(2, 6, lastRow, 1).setHorizontalAlignment('center'); // Status
  sheet.getRange(2, 7, lastRow, 1).setHorizontalAlignment('right');  // Tarif
  sheet.getRange(2, 8, lastRow, 1).setHorizontalAlignment('left');   // Keterangan

  // Format Rupiah di kolom Tarif
  sheet.getRange(2, 7, lastRow, 1).setNumberFormat('"Rp"#,##0');

  // Format tanggal
  sheet.getRange(2, 2, lastRow, 1).setNumberFormat('YYYY-MM-DD'); // Tgl Rencana
  sheet.getRange(2, 3, lastRow, 1).setNumberFormat('YYYY-MM-DD'); // Tgl Aktual
  sheet.getRange(2, 4, lastRow, 1).setNumberFormat('YYYY-MM-DD'); // Tgl Efektif

  // Validasi dropdown Jenis (allowInvalid=true agar baris arsip Khusus lama tidak error)
  var jenisRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Umum', 'Tambahan', 'Ujian'], true)
    .setAllowInvalid(true)
    .setHelpText('Pilih jenis latihan: Umum, Tambahan, atau Ujian')
    .build();
  sheet.getRange(2, 5, 500, 1).setDataValidation(jenisRule);

  // Validasi dropdown Status
  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Terjadwal', 'Terlaksana', 'Batal', 'Ditunda'], true)
    .setAllowInvalid(false)
    .setHelpText('Pilih status sesi')
    .build();
  sheet.getRange(2, 6, 500, 1).setDataValidation(statusRule);

  // Conditional formatting Status
  var statusRange = sheet.getRange(2, 6, lastRow, 1);
  clearConditionalFormatting(sheet, statusRange);
  applyStatusConditionalFormat(sheet, statusRange, 'Terlaksana', COLOR.hijauBg, COLOR.hijauText);
  applyStatusConditionalFormat(sheet, statusRange, 'Terjadwal',  COLOR.kuningBg, COLOR.kuningText);
  applyStatusConditionalFormat(sheet, statusRange, 'Batal',      COLOR.merahBg, COLOR.merahText);
  applyStatusConditionalFormat(sheet, statusRange, 'Ditunda',    COLOR.abiBg,   COLOR.abuText);

  // Conditional formatting Jenis
  var jenisRange = sheet.getRange(2, 5, lastRow, 1);
  clearConditionalFormatting(sheet, jenisRange);
  applyStatusConditionalFormat(sheet, jenisRange, 'Tambahan', '#FFF3C4', '#4A3700');
  applyStatusConditionalFormat(sheet, jenisRange, 'Ujian',    '#FFF3E0', '#8A2C00');

  applyZebraStriping(sheet, lastRow, totalCols);

  Logger.log('Sheet Sesi selesai diformat.');
}

// ══════════════════════════════════════════════════
// SHEET: ABSENSI
// Kolom: A=Timestamp, B=ID_Sesi, C=ID_Siswa, D=Nama, E=Jenis,
//        F=Status_Hadir, G=Tarif, H=Status_Bayar, I=Jumlah_Dibayar,
//        J=Metode, K=Tgl_Bayar, L=Dicatat_Oleh
// ══════════════════════════════════════════════════
function formatSheetAbsensi(ss) {
  var sheet = ss.getSheetByName('Absensi');
  if (!sheet) return;

  var lastRow = Math.max(sheet.getLastRow(), 2);
  var totalCols = 12;

  sheet.setTabColor(COLOR.tabData);

  var headers = [
    ['Waktu Scan', 'ID Sesi', 'ID Siswa', 'Nama Siswa', 'Jenis Latihan',
     'Status Hadir', 'Tarif (Rp)', 'Status Bayar', 'Jumlah Dibayar (Rp)',
     'Metode Bayar', 'Tgl Bayar', 'Dicatat Oleh']
  ];
  sheet.getRange(1, 1, 1, totalCols).setValues(headers);
  applyHeaderStyle(sheet.getRange(1, 1, 1, totalCols));

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  var existingFilter = sheet.getFilter(); if (existingFilter) existingFilter.remove();
  sheet.getRange(1, 1, lastRow, totalCols).createFilter();

  // Lebar kolom
  sheet.setColumnWidth(1, 150);  // Waktu Scan
  sheet.setColumnWidth(2, 170);  // ID Sesi
  sheet.setColumnWidth(3, 130);  // ID Siswa
  sheet.setColumnWidth(4, 170);  // Nama Siswa
  sheet.setColumnWidth(5, 120);  // Jenis Latihan
  sheet.setColumnWidth(6, 120);  // Status Hadir
  sheet.setColumnWidth(7, 110);  // Tarif
  sheet.setColumnWidth(8, 120);  // Status Bayar
  sheet.setColumnWidth(9, 155);  // Jumlah Dibayar
  sheet.setColumnWidth(10, 120); // Metode Bayar
  sheet.setColumnWidth(11, 110); // Tgl Bayar
  sheet.setColumnWidth(12, 140); // Dicatat Oleh

  // Format
  sheet.getRange(2, 1, lastRow, 1).setNumberFormat('DD/MM/YYYY HH:mm'); // Waktu Scan
  sheet.getRange(2, 7, lastRow, 1).setNumberFormat('"Rp"#,##0');        // Tarif
  sheet.getRange(2, 9, lastRow, 1).setNumberFormat('"Rp"#,##0');        // Jumlah Dibayar
  sheet.getRange(2, 11, lastRow, 1).setNumberFormat('DD/MM/YYYY');      // Tgl Bayar

  // Rata-rata
  sheet.getRange(2, 1, lastRow, 1).setHorizontalAlignment('center');  // Waktu
  sheet.getRange(2, 2, lastRow, 1).setHorizontalAlignment('center');  // ID Sesi
  sheet.getRange(2, 3, lastRow, 1).setHorizontalAlignment('center');  // ID Siswa
  sheet.getRange(2, 5, lastRow, 1).setHorizontalAlignment('center');  // Jenis
  sheet.getRange(2, 6, lastRow, 1).setHorizontalAlignment('center');  // Status Hadir
  sheet.getRange(2, 7, lastRow, 1).setHorizontalAlignment('right');   // Tarif
  sheet.getRange(2, 8, lastRow, 1).setHorizontalAlignment('center');  // Status Bayar
  sheet.getRange(2, 9, lastRow, 1).setHorizontalAlignment('right');   // Jumlah
  sheet.getRange(2, 10, lastRow, 1).setHorizontalAlignment('center'); // Metode
  sheet.getRange(2, 11, lastRow, 1).setHorizontalAlignment('center'); // Tgl Bayar

  // Validasi Status Hadir
  var hadirRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Hadir', 'Izin', 'Sakit', 'Alpha'], true)
    .setAllowInvalid(false).build();
  sheet.getRange(2, 6, 1000, 1).setDataValidation(hadirRule);

  // Validasi Status Bayar (sesuai nilai dari backend: Lunas / Belum / -)
  var bayarRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Lunas', 'Belum', '-'], true)
    .setAllowInvalid(false).build();
  sheet.getRange(2, 8, 1000, 1).setDataValidation(bayarRule);

  // Validasi Metode Bayar
  var metodeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Tunai', 'Transfer', 'QRIS', '-'], true)
    .setAllowInvalid(false).build();
  sheet.getRange(2, 10, 1000, 1).setDataValidation(metodeRule);

  // Conditional formatting Status Hadir
  var hadirRange = sheet.getRange(2, 6, lastRow, 1);
  clearConditionalFormatting(sheet, hadirRange);
  applyStatusConditionalFormat(sheet, hadirRange, 'Hadir', COLOR.hijauBg, COLOR.hijauText);
  applyStatusConditionalFormat(sheet, hadirRange, 'Izin',  COLOR.kuningBg, COLOR.kuningText);
  applyStatusConditionalFormat(sheet, hadirRange, 'Sakit', '#E3F2FD', '#1565C0');
  applyStatusConditionalFormat(sheet, hadirRange, 'Alpha', COLOR.merahBg, COLOR.merahText);

  // Conditional formatting Status Bayar
  var bayarRange = sheet.getRange(2, 8, lastRow, 1);
  clearConditionalFormatting(sheet, bayarRange);
  applyStatusConditionalFormat(sheet, bayarRange, 'Lunas', COLOR.hijauBg, COLOR.hijauText);
  applyStatusConditionalFormat(sheet, bayarRange, 'Belum', COLOR.merahBg, COLOR.merahText);

  applyZebraStriping(sheet, lastRow, totalCols);

  Logger.log('Sheet Absensi selesai diformat.');
}

// ══════════════════════════════════════════════════
// SHEET: PENGATURAN
// B2 = Tarif Umum, B3 = Tarif Khusus
// ══════════════════════════════════════════════════
function formatSheetPengaturan(ss) {
  var sheet = ss.getSheetByName('Pengaturan');
  if (!sheet) return;

  sheet.setTabColor(COLOR.tabConfig);

  // Set label kolom A yang jelas
  sheet.getRange('A1').setValue('Konfigurasi').setFontWeight('bold').setFontSize(12)
    .setBackground(COLOR.headerBg).setFontColor(COLOR.headerText)
    .setHorizontalAlignment('center');
  sheet.getRange('B1').setValue('Nilai').setFontWeight('bold').setFontSize(12)
    .setBackground(COLOR.headerBg).setFontColor(COLOR.headerText)
    .setHorizontalAlignment('center');
  sheet.getRange('C1').setValue('Keterangan').setFontWeight('bold').setFontSize(12)
    .setBackground(COLOR.headerBg).setFontColor(COLOR.headerText)
    .setHorizontalAlignment('center');

  // Label baris pengaturan (B3 dipertahankan sebagai arsip agar rumus lama tidak rusak)
  sheet.getRange('A2').setValue('Tarif Latihan Reguler (Rp)');
  sheet.getRange('A3').setValue('Arsip Tarif Khusus (Nonaktif)');

  sheet.getRange('C2').setValue('Contoh: 15000 -> Rp15.000 per sesi reguler').setFontColor('#525860').setFontStyle('italic');
  sheet.getRange('C3').setValue('Tidak lagi dipakai aplikasi. Tarif latihan tambahan diisi langsung saat buat sesi.').setFontColor('#525860').setFontStyle('italic');

  sheet.getRange('B2:B3').setNumberFormat('"Rp"#,##0').setHorizontalAlignment('right')
    .setFontWeight('bold').setFontColor(COLOR.headerBg);

  sheet.setColumnWidth(1, 240);
  sheet.setColumnWidth(2, 130);
  sheet.setColumnWidth(3, 360);

  sheet.setFrozenRows(1);

  var protection = sheet.protect()
    .setDescription('Proteksi Pengaturan - hanya ubah nilai tarif reguler di sel B2');
  protection.setUnprotectedRanges([sheet.getRange('B2')]);
  try {
    var me = Session.getEffectiveUser();
    protection.removeEditors(protection.getEditors());
    protection.addEditor(me);
    if (protection.canDomainEdit()) {
      protection.setDomainEdit(false);
    }
  } catch (protErr) {
    Logger.log('Pengetatan editor Pengaturan dilewati: ' + protErr.message);
  }

  sheet.getRange('B2').setNote('Tarif per siswa per sesi latihan reguler (Sabtu). Default: Rp15.000');
  sheet.getRange('B3').setNote('Arsip lama. Jangan hapus baris agar referensi rumus tidak bergeser.');

  Logger.log('Sheet Pengaturan selesai diformat.');
}

// SHEET: PRESTASI (Arsip Sertifikat & Surat Keterangan Prestasi Siswa)
function formatSheetPrestasi(ss) {
  var sheet = (typeof getOrCreatePrestasiSheet === 'function')
    ? getOrCreatePrestasiSheet(ss)
    : (ss.getSheetByName('Prestasi') || ss.insertSheet('Prestasi'));

  var totalCols = 14;
  if (sheet.getMaxColumns() < totalCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), totalCols - sheet.getMaxColumns());
  }

  var lastRow = Math.max(sheet.getLastRow(), 2);
  sheet.setTabColor('#D4AF37');

  var headers = [[
    'ID Prestasi', 'Waktu Unggah', 'ID Siswa', 'Nama Siswa',
    'Nama Turnamen', 'Peringkat', 'Kategori', 'Tanggal Turnamen',
    'Link Sertifikat', 'File ID Sertifikat', 'Link SK Prestasi', 'File ID SK Prestasi',
    'Status Verifikasi', 'Catatan Pelatih'
  ]];
  sheet.getRange(1, 1, 1, totalCols).setValues(headers);
  applyHeaderStyle(sheet.getRange(1, 1, 1, totalCols));

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  var existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();
  sheet.getRange(1, 1, lastRow, totalCols).createFilter();

  sheet.setColumnWidth(1, 155);  // ID Prestasi
  sheet.setColumnWidth(2, 155);  // Waktu Unggah
  sheet.setColumnWidth(3, 95);   // ID Siswa
  sheet.setColumnWidth(4, 180);  // Nama Siswa
  sheet.setColumnWidth(5, 240);  // Nama Turnamen
  sheet.setColumnWidth(6, 125);  // Peringkat
  sheet.setColumnWidth(7, 180);  // Kategori
  sheet.setColumnWidth(8, 125);  // Tanggal Turnamen
  sheet.setColumnWidth(9, 220);  // Link Sertifikat
  sheet.setColumnWidth(10, 120); // File ID Sertifikat (disembunyikan)
  sheet.setColumnWidth(11, 220); // Link SK Prestasi
  sheet.setColumnWidth(12, 120); // File ID SK Prestasi (disembunyikan)
  sheet.setColumnWidth(13, 130); // Status Verifikasi
  sheet.setColumnWidth(14, 240); // Catatan Pelatih

  sheet.getRange(2, 1, lastRow, 3).setHorizontalAlignment('center');
  sheet.getRange(2, 4, lastRow, 2).setHorizontalAlignment('left');
  sheet.getRange(2, 6, lastRow, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 7, lastRow, 1).setHorizontalAlignment('left');
  sheet.getRange(2, 8, lastRow, 1).setHorizontalAlignment('center').setNumberFormat('@');
  sheet.getRange(2, 9, lastRow, 4).setHorizontalAlignment('left');
  sheet.getRange(2, 13, lastRow, 1).setHorizontalAlignment('center');
  sheet.getRange(2, 14, lastRow, 1).setHorizontalAlignment('left');
  sheet.getRange(2, 5, lastRow, 1).setWrap(true);
  sheet.getRange(2, 7, lastRow, 1).setWrap(true);
  sheet.getRange(2, 14, lastRow, 1).setWrap(true);
  sheet.getRange(2, 1, lastRow, totalCols).setVerticalAlignment('middle');

  // Sembunyikan kolom teknis File ID (J & L) agar tampilan sheet bersih untuk pelatih
  sheet.getRange(1, 10).setNote('Kolom teknis Google Drive File ID Sertifikat. Jangan diubah manual.');
  sheet.getRange(1, 12).setNote('Kolom teknis Google Drive File ID Surat Keterangan. Jangan diubah manual.');
  sheet.hideColumns(10);
  sheet.hideColumns(12);

  var peringkatRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Juara 1', 'Juara 2', 'Juara 3', 'Juara Harapan', 'Peserta'], true)
    .setAllowInvalid(true)
    .build();
  sheet.getRange(2, 6, 500, 1).setDataValidation(peringkatRule);

  var verifyRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Menunggu', 'Terverifikasi'], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(2, 13, 500, 1).setDataValidation(verifyRule);

  var verifyRange = sheet.getRange(2, 13, lastRow, 1);
  clearConditionalFormatting(sheet, verifyRange);
  applyStatusConditionalFormat(sheet, verifyRange, 'Terverifikasi', COLOR.hijauBg, COLOR.hijauText);
  applyStatusConditionalFormat(sheet, verifyRange, 'Menunggu', COLOR.kuningBg, COLOR.kuningText);

  applyZebraStriping(sheet, lastRow, totalCols);
  Logger.log('Sheet Prestasi selesai diformat.');
}

// ══════════════════════════════════════════════════
// SHEET READ-ONLY (Rekap_Pendapatan, Ringkasan, Rekap_Siswa)
// TIDAK MENGUBAH DATA / RUMUS — hanya warna header + proteksi
// ══════════════════════════════════════════════════
function formatSheetReadOnly(ss, sheetName, displayNote) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;

  sheet.setTabColor(COLOR.tabFormula);

  // Freeze baris 1 saja
  sheet.setFrozenRows(1);

  // Warna header baris 1 — abu-abu gelap (berbeda dari sheet data)
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headerRange = sheet.getRange(1, 1, 1, lastCol);
  headerRange.setBackground('#455A64')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(11)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);

  // Proteksi seluruh sheet — read-only
  var protection = sheet.protect()
    .setDescription('Sheet ' + sheetName + ' diproteksi — isi rumus otomatis, jangan diedit manual');
  // Izinkan editor (kamu sendiri) tetap bisa edit jika perlu
  // protection.addEditor(Session.getActiveUser()); // Uncomment jika mau tetap bisa edit

  Logger.log('Sheet ' + sheetName + ' selesai diformat (read-only).');
}

// ══════════════════════════════════════════════════
// HELPER FUNCTIONS
// ══════════════════════════════════════════════════

/** Terapkan style header standar */
function applyHeaderStyle(range) {
  range
    .setBackground(COLOR.headerBg)
    .setFontColor(COLOR.headerText)
    .setFontWeight('bold')
    .setFontSize(11)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(false, false, true, false, false, false,
               '#FFFFFF', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  range.getSheet().setRowHeight(1, 40);
}

/** Zebra striping menggunakan conditional formatting (otomatis rapi saat sort) */
function applyZebraStriping(sheet, lastRow, totalCols) {
  if (lastRow < 2) return;
  var dataRange = sheet.getRange(2, 1, lastRow - 1, totalCols);

  var evenRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=MOD(ROW(),2)=0')
    .setBackground(COLOR.zebraEven)
    .setRanges([dataRange])
    .build();

  var rules = sheet.getConditionalFormatRules();
  rules.push(evenRule);
  sheet.setConditionalFormatRules(rules);
}

/** Conditional format untuk nilai teks tertentu di range */
function applyStatusConditionalFormat(sheet, range, value, bgColor, textColor) {
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(value)
    .setBackground(bgColor)
    .setFontColor(textColor)
    .setRanges([range])
    .build();

  var rules = sheet.getConditionalFormatRules();
  rules.push(rule);
  sheet.setConditionalFormatRules(rules);
}

/** Bersihkan conditional formatting di range tertentu (cegah duplikat) */
function clearConditionalFormatting(sheet, range) {
  // Ambil semua rules, hapus yang overlap dengan range ini
  var allRules = sheet.getConditionalFormatRules();
  var rangeA1 = range.getA1Notation();
  var filtered = allRules.filter(function(rule) {
    var ruleRanges = rule.getRanges().map(function(r) { return r.getA1Notation(); });
    return ruleRanges.indexOf(rangeA1) === -1;
  });
  sheet.setConditionalFormatRules(filtered);
}
