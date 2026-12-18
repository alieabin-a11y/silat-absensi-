/**
 * sheets.gs — Helper baca/tulis Google Sheets
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 *
 * ATURAN:
 * - Baca data per blok (getValues satu kali), bukan sel per sel.
 * - Semua penulisan pakai LockService di modul masing-masing.
 * - Sheet rumus (Rekap_Pendapatan, Ringkasan, Rekap_Siswa) TIDAK BOLEH ditulis.
 * - Escape formula injection sebelum menulis string ke sheet.
 * - Cache siswa & sesi di CacheService (5 menit), hapus saat ada perubahan.
 */

// Nama sheet (konstan — jangan ubah tanpa memberitahu pemilik)
var SHEET_SISWA            = 'Siswa';
var SHEET_SESI             = 'Sesi';
var SHEET_ABSENSI          = 'Absensi';
var SHEET_PENGATURAN       = 'Pengaturan';
var SHEET_PRESTASI         = 'Prestasi';
// Sheet di bawah READ-ONLY bagi script:
var SHEET_REKAP_PENDAPATAN = 'Rekap_Pendapatan';
var SHEET_RINGKASAN        = 'Ringkasan';
var SHEET_REKAP_SISWA      = 'Rekap_Siswa';

// Header kolom tambahan biodata Siswa (I-P) dan sheet Prestasi (A-N)
var SISWA_BIODATA_HEADERS = [
  'Jenis_Kelamin', 'Tempat_Lahir', 'Tanggal_Lahir',
  'Alamat', 'Sekolah', 'Kelas', 'Updated_At', 'Foto_FileID'
];
var PRESTASI_HEADERS = [
  'ID_Prestasi', 'Timestamp', 'ID_Siswa', 'Nama_Siswa',
  'Nama_Turnamen', 'Peringkat', 'Kategori', 'Tanggal_Turnamen',
  'Link_Sertifikat', 'FileID_Sertifikat', 'Link_SK_Prestasi', 'FileID_SK_Prestasi',
  'Status_Verifikasi', 'Catatan_Pelatih'
];

// Cache key
var CACHE_KEY_SISWA    = 'DATA_SISWA';
var CACHE_KEY_SESI     = 'DATA_SESI';
var CACHE_KEY_PRESTASI = 'DATA_PRESTASI';
var CACHE_TTL          = 300; // 5 menit

// ─────────────────────────────────────────────
// Baca Siswa
// ─────────────────────────────────────────────

/**
 * Baca semua data siswa dari sheet (kolom A-H existing + kolom I-O biodata).
 * PIN Ortu (kolom F) hanya dipakai untuk auth di server dan tidak dikirim ke klien.
 */
function getAllSiswa() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get(CACHE_KEY_SISWA);
  if (cached) {
    return JSON.parse(cached);
  }

  var sheet = getSpreadsheet().getSheetByName(SHEET_SISWA);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return [];

  var numCols = Math.min(16, Math.max(8, sheet.getMaxColumns()));
  var data = sheet.getRange(2, 1, lastRow, numCols).getValues();
  var result = data
    .filter(function(row) { return row[0] !== ''; })
    .map(function(row) {
      return {
        idSiswa:      String(row[0]).trim(),
        nama:         String(row[1] || '').trim(),
        panggilan:    String(row[2] || '').trim(),
        tingkatan:    String(row[3] || '').trim(),
        noHpWali:     String(row[4] || '').trim(),
        pin:          String(row[5] || '').trim(),
        tglGabung:    normalizeDateWIB(row[6]),
        status:       String(row[7] || '').trim(),
        jenisKelamin: row.length > 8  ? String(row[8] || '').trim() : '',
        tempatLahir:  row.length > 9  ? String(row[9] || '').trim() : '',
        tanggalLahir: row.length > 10 ? normalizeDateWIB(row[10]) : '',
        alamat:       row.length > 11 ? String(row[11] || '').trim() : '',
        sekolah:      row.length > 12 ? String(row[12] || '').trim() : '',
        kelas:        row.length > 13 ? String(row[13] || '').trim() : '',
        updatedAt:    row.length > 14 ? normalizeTimestampWIB(row[14]) : '',
        fotoFileId:   row.length > 15 ? String(row[15] || '').trim() : ''
      };
    });

  try {
    cache.put(CACHE_KEY_SISWA, JSON.stringify(result), CACHE_TTL);
  } catch (e) {
    logInfo('Cache siswa terlalu besar, skip cache: ' + e.message);
  }

  return result;
}

/**
 * Pastikan kolom biodata I-P sudah tersedia di sheet Siswa tanpa menggeser A-H.
 */
function ensureSiswaBiodataColumns(sheet) {
  var targetCols = 8 + SISWA_BIODATA_HEADERS.length;
  var maxCols = sheet.getMaxColumns();
  if (maxCols < targetCols) {
    sheet.insertColumnsAfter(maxCols, targetCols - maxCols);
  }
  var headerRange = sheet.getRange(1, 9, 1, SISWA_BIODATA_HEADERS.length);
  var existingHeaders = headerRange.getValues()[0];
  var needsUpdate = false;
  for (var i = 0; i < SISWA_BIODATA_HEADERS.length; i++) {
    if (!String(existingHeaders[i] || '').trim()) {
      existingHeaders[i] = SISWA_BIODATA_HEADERS[i];
      needsUpdate = true;
    }
  }
  if (needsUpdate) {
    headerRange.setValues([existingHeaders]);
  }
}

/**
 * Update kolom biodata yang diizinkan untuk orang tua pada sheet Siswa.
 * Kolom kontrol pelatih (A, D, F, G, H) dikecualikan secara ketat.
 */
function updateSiswaBiodataRow(idSiswa, updates) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_SISWA);
  ensureSiswaBiodataColumns(sheet);

  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return false;

  var ids = sheet.getRange(2, 1, lastRow, 1).getValues();
  var rowIndex = -1;
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === idSiswa) {
      rowIndex = i + 2;
      break;
    }
  }
  if (rowIndex === -1) return false;

  var colMap = {
    nama:         2,
    panggilan:    3,
    noHpWali:     5,
    jenisKelamin: 9,
    tempatLahir:  10,
    tanggalLahir: 11,
    alamat:       12,
    sekolah:      13,
    kelas:        14,
    updatedAt:    15,
    fotoFileId:   16
  };

  Object.keys(updates).forEach(function(key) {
    var col = colMap[key];
    if (!col) return;
    var cell = sheet.getRange(rowIndex, col);
    if (key === 'noHpWali' || key === 'tanggalLahir' || key === 'fotoFileId') {
      cell.setNumberFormat('@');
    }
    var val = (typeof updates[key] === 'string') ? escapeFormula(updates[key]) : updates[key];
    cell.setValue(val);
  });

  invalidateCacheSiswa();
  return true;
}

/**
 * Cari siswa berdasarkan ID.
 * Mengembalikan objek siswa atau null.
 */
function getSiswaById(idSiswa) {
  var all = getAllSiswa();
  for (var i = 0; i < all.length; i++) {
    if (all[i].idSiswa === idSiswa) return all[i];
  }
  return null;
}

/**
 * Invalidasi cache siswa (panggil setelah ada perubahan data siswa).
 */
function invalidateCacheSiswa() {
  CacheService.getScriptCache().remove(CACHE_KEY_SISWA);
}

// ─────────────────────────────────────────────
// Baca Sesi
// ─────────────────────────────────────────────

/**
 * Baca semua data sesi dari sheet.
 * Kolom: A=ID_Sesi, B=Tgl_Rencana, C=Tgl_Aktual, D=Tgl_Efektif,
 *        E=Jenis, F=Status_Sesi, G=Tarif, H=Keterangan
 * Dicache 5 menit.
 */
function getAllSesi() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get(CACHE_KEY_SESI);
  if (cached) {
    return JSON.parse(cached);
  }

  var sheet = getSpreadsheet().getSheetByName(SHEET_SESI);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return [];

  var data = sheet.getRange(2, 1, lastRow, 8).getValues();
  var result = data
    .filter(function(row) { return row[0] !== ''; })
    .map(function(row) {
      return {
        idSesi:       String(row[0]).trim(),
        tglRencana:   normalizeDateWIB(row[1]),
        tglAktual:    normalizeDateWIB(row[2]),
        tglEfektif:   normalizeDateWIB(row[3]),
        jenis:        String(row[4] || '').trim(),
        statusSesi:   String(row[5] || '').trim(),
        tarif:        Number(row[6]) || 0,
        keterangan:   String(row[7] || '').trim()
      };
    });

  try {
    cache.put(CACHE_KEY_SESI, JSON.stringify(result), CACHE_TTL);
  } catch (e) {
    logInfo('Cache sesi terlalu besar, skip cache: ' + e.message);
  }

  return result;
}

/**
 * Cari sesi berdasarkan ID.
 */
function getSesiById(idSesi) {
  var all = getAllSesi();
  for (var i = 0; i < all.length; i++) {
    if (all[i].idSesi === idSesi) return all[i];
  }
  return null;
}

/**
 * Cari sesi aktif hari ini (Tgl_Efektif = hari ini, status bukan Batal, bukan arsip Khusus).
 */
function getSesiAktifHariIni() {
  var today = todayWIB();
  var all = getAllSesi();
  for (var i = 0; i < all.length; i++) {
    var s = all[i];
    if (!isKhususJenis(s.jenis) && s.tglEfektif === today && s.statusSesi !== 'Batal') {
      return s;
    }
  }
  return null;
}

/**
 * Invalidasi cache sesi.
 */
function invalidateCacheSesi() {
  CacheService.getScriptCache().remove(CACHE_KEY_SESI);
}

/**
 * Baca tarif latihan reguler dari sheet Pengaturan (sel B2).
 */
function getTarif() {
  var sheet = getSpreadsheet().getSheetByName(SHEET_PENGATURAN);
  return {
    umum: Number(sheet.getRange('B2').getValue()) || 15000
  };
}

// ─────────────────────────────────────────────
// Baca & Tulis Absensi
// ─────────────────────────────────────────────

/**
 * Baca SEMUA data absensi dari sheet.
 * Kolom: A=Timestamp, B=ID_Sesi, C=ID_Siswa, D=Nama, E=Jenis,
 *        F=Status_Hadir, G=Tarif, H=Status_Bayar, I=Jumlah_Dibayar,
 *        J=Metode, K=Tgl_Bayar, L=Dicatat_Oleh
 */
function getAllAbsensi() {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return [];

  var data = sheet.getRange(2, 1, lastRow, 12).getValues();
  return data
    .filter(function(row) { return row[0] !== '' && row[1] !== ''; })
    .map(function(row) {
      return {
        timestamp:    row[0] ? formatTimestampWIB(row[0]) : '',
        idSesi:       String(row[1]).trim(),
        idSiswa:      String(row[2]).trim(),
        nama:         String(row[3]).trim(),
        jenis:        String(row[4]).trim(),
        statusHadir:  String(row[5]).trim(),
        tarif:        Number(row[6]) || 0,
        statusBayar:  String(row[7]).trim(),
        jumlahDibayar:Number(row[8]) || 0,
        metode:       String(row[9]).trim(),
        tglBayar:     row[10] ? formatDateWIB(row[10]) : '',
        dicatatOleh:  String(row[11]).trim()
      };
    });
}

/**
 * Baca semua absensi untuk satu sesi.
 * Kolom: A=Timestamp, B=ID_Sesi, C=ID_Siswa, D=Nama, E=Jenis,
 *        F=Status_Hadir, G=Tarif, H=Status_Bayar, I=Jumlah_Dibayar,
 *        J=Metode, K=Tgl_Bayar, L=Dicatat_Oleh
 */
function getAbsensiSesi(idSesi) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return [];

  var data = sheet.getRange(2, 1, lastRow, 12).getValues();
  return data
    .filter(function(row) { return String(row[1]).trim() === idSesi; })
    .map(function(row) {
      return {
        timestamp:    row[0] ? formatTimestampWIB(row[0]) : '',
        idSesi:       String(row[1]).trim(),
        idSiswa:      String(row[2]).trim(),
        nama:         String(row[3]).trim(),
        jenis:        String(row[4]).trim(),
        statusHadir:  String(row[5]).trim(),
        tarif:        Number(row[6]) || 0,
        statusBayar:  String(row[7]).trim(),
        jumlahDibayar:Number(row[8]) || 0,
        metode:       String(row[9]).trim(),
        tglBayar:     row[10] ? formatDateWIB(row[10]) : '',
        dicatatOleh:  String(row[11]).trim()
      };
    });
}

/**
 * Cari baris absensi (idSesi, idSiswa) — mengembalikan { found, rowIndex, data }
 * rowIndex adalah nomor baris di sheet (1-based, mulai 2 untuk data).
 */
function findAbsensiRow(idSesi, idSiswa) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return { found: false };

  var data = sheet.getRange(2, 1, lastRow, 3).getValues(); // A=Timestamp, B=ID_Sesi, C=ID_Siswa
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][1]).trim() === idSesi && String(data[i][2]).trim() === idSiswa) {
      return {
        found: true,
        rowIndex: i + 2, // +2: baris data mulai di baris 2 sheet
        sheetRow: i + 2,
        timestamp: data[i][0] ? formatTimestampWIB(data[i][0]) : ''
      };
    }
  }
  return { found: false };
}

/**
 * Tulis baris absensi baru ke sheet.
 * Harus dipanggil di dalam LockService di modul pemanggil.
 * @returns {number} Nomor baris yang baru ditulis.
 */
function appendAbsensi(row) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
  var lastDataRow = getLastDataRow(sheet, 'A');
  var newRow = lastDataRow + 2; // +2: skip header (baris 1), lalu 1 baris setelah data terakhir

  sheet.getRange(newRow, 1, 1, 12).setValues([[
    escapeFormula(row.timestamp),
    escapeFormula(row.idSesi),
    escapeFormula(row.idSiswa),
    escapeFormula(row.nama),
    escapeFormula(row.jenis),
    escapeFormula(row.statusHadir),
    row.tarif,
    escapeFormula(row.statusBayar),
    row.jumlahDibayar,
    escapeFormula(row.metode),
    escapeFormula(row.tglBayar),
    escapeFormula(row.dicatatOleh)
  ]]);

  return newRow;
}

/**
 * Update kolom tertentu di baris absensi yang sudah ada.
 * @param {number} rowIndex Nomor baris di sheet (1-based)
 * @param {Object} updates  Objek dengan key nama kolom dan value baru
 */
function updateAbsensiRow(rowIndex, updates) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);

  // Map nama kolom ke nomor kolom (1-based)
  var colMap = {
    timestamp:     1,
    idSesi:        2,
    idSiswa:       3,
    nama:          4,
    jenis:         5,
    statusHadir:   6,
    tarif:         7,
    statusBayar:   8,
    jumlahDibayar: 9,
    metode:        10,
    tglBayar:      11,
    dicatatOleh:   12
  };

  Object.keys(updates).forEach(function(key) {
    var col = colMap[key];
    if (col) {
      var val = (typeof updates[key] === 'string')
        ? escapeFormula(updates[key])
        : updates[key];
      sheet.getRange(rowIndex, col).setValue(val);
    }
  });
}

/**
 * Hapus baris absensi (konfirmasi dua langkah dilakukan di frontend & scan.gs).
 */
function deleteAbsensiRow(rowIndex) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
  sheet.deleteRow(rowIndex);
}

// ─────────────────────────────────────────────
// Tulis Sesi
// ─────────────────────────────────────────────

/**
 * Update kolom tertentu di baris sesi.
 * Cari baris berdasarkan ID_Sesi.
 */
function updateSesiRow(idSesi, updates) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_SESI);
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return false;

  var data = sheet.getRange(2, 1, lastRow, 1).getValues();
  var rowIndex = -1;
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]).trim() === idSesi) {
      rowIndex = i + 2; // sheet row (1-based)
      break;
    }
  }
  if (rowIndex === -1) return false;

  var colMap = {
    idSesi:      1,
    tglRencana:  2,
    tglAktual:   3,
    tglEfektif:  4,
    jenis:       5,
    statusSesi:  6,
    tarif:       7,
    keterangan:  8
  };

  Object.keys(updates).forEach(function(key) {
    var col = colMap[key];
    if (col) {
      var val = (typeof updates[key] === 'string')
        ? escapeFormula(updates[key])
        : updates[key];
      sheet.getRange(rowIndex, col).setValue(val);
    }
  });

  invalidateCacheSesi();
  return true;
}

/**
 * Tambah baris sesi baru ke sheet Sesi.
 * Harus dipanggil di dalam LockService.
 * @returns {number} Nomor baris baru di sheet.
 */
function appendSesi(row) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_SESI);
  var lastDataRow = getLastDataRow(sheet, 'A');
  var newRow = lastDataRow + 2;

  // Formula Tgl_Efektif: jika Tgl_Aktual (kolom C) kosong, gunakan Tgl_Rencana (kolom B)
  var formulaEfektif = '=IF(ISBLANK(C' + newRow + '),B' + newRow + ',C' + newRow + ')';

  sheet.getRange(newRow, 1, 1, 8).setValues([[
    escapeFormula(row.idSesi),
    escapeFormula(row.tglRencana),
    escapeFormula(row.tglAktual || ''),
    formulaEfektif,
    escapeFormula(row.jenis),
    escapeFormula(row.statusSesi || 'Terjadwal'),
    Number(row.tarif) || 0,
    escapeFormula(row.keterangan || '')
  ]]);

  invalidateCacheSesi();
  return newRow;
}

/**
 * Ambil sheet Prestasi, atau buat otomatis jika belum ada di spreadsheet target.
 */
function getOrCreatePrestasiSheet(targetSs) {
  var ss = targetSs || getSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_PRESTASI);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_PRESTASI);
    sheet.getRange(1, 1, 1, PRESTASI_HEADERS.length).setValues([PRESTASI_HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  if (sheet.getMaxColumns() < PRESTASI_HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), PRESTASI_HEADERS.length - sheet.getMaxColumns());
  }
  var firstCell = String(sheet.getRange(1, 1).getValue() || '').trim();
  if (!firstCell) {
    sheet.getRange(1, 1, 1, PRESTASI_HEADERS.length).setValues([PRESTASI_HEADERS]);
  }
  return sheet;
}

function invalidateCachePrestasi() {
  CacheService.getScriptCache().remove(CACHE_KEY_PRESTASI);
}

/**
 * Baca semua data prestasi siswa (dicache 5 menit).
 */
function getAllPrestasi() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get(CACHE_KEY_PRESTASI);
  if (cached) {
    return JSON.parse(cached);
  }

  var sheet = getSpreadsheet().getSheetByName(SHEET_PRESTASI);
  if (!sheet) return [];

  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return [];

  var numCols = Math.min(PRESTASI_HEADERS.length, sheet.getMaxColumns());
  var data = sheet.getRange(2, 1, lastRow, numCols).getValues();
  var result = data
    .filter(function(row) { return String(row[0] || '').trim() !== ''; })
    .map(function(row) {
      return {
        idPrestasi:       String(row[0] || '').trim(),
        timestamp:        normalizeTimestampWIB(row[1]),
        idSiswa:          String(row[2] || '').trim(),
        namaSiswa:        String(row[3] || '').trim(),
        namaTurnamen:     String(row[4] || '').trim(),
        peringkat:        String(row[5] || '').trim(),
        kategori:         String(row[6] || '').trim(),
        tanggalTurnamen:  normalizeDateWIB(row[7]),
        linkSertifikat:   String(row[8] || '').trim(),
        fileIdSertifikat: String(row[9] || '').trim(),
        linkSkPrestasi:   String(row[10] || '').trim(),
        fileIdSkPrestasi: String(row[11] || '').trim(),
        statusVerifikasi: String(row[12] || 'Menunggu').trim(),
        catatanPelatih:   String(row[13] || '').trim()
      };
    });

  try {
    cache.put(CACHE_KEY_PRESTASI, JSON.stringify(result), CACHE_TTL);
  } catch (e) {
    logInfo('Cache prestasi terlalu besar, skip cache: ' + e.message);
  }

  return result;
}

function getPrestasiById(idPrestasi) {
  var all = getAllPrestasi();
  for (var i = 0; i < all.length; i++) {
    if (all[i].idPrestasi === idPrestasi) return all[i];
  }
  return null;
}

function getPrestasiByStudent(idSiswa) {
  var all = getAllPrestasi();
  return all.filter(function(item) { return item.idSiswa === idSiswa; });
}

/**
 * Tambah baris prestasi baru. Wajib dipanggil di dalam LockService.
 */
function appendPrestasiRow(row) {
  var sheet = getOrCreatePrestasiSheet();
  var lastDataRow = getLastDataRow(sheet, 'A');
  var newRow = lastDataRow + 2;

  sheet.getRange(newRow, 8).setNumberFormat('@');
  sheet.getRange(newRow, 1, 1, PRESTASI_HEADERS.length).setValues([[
    escapeFormula(row.idPrestasi),
    escapeFormula(row.timestamp),
    escapeFormula(row.idSiswa),
    escapeFormula(row.namaSiswa),
    escapeFormula(row.namaTurnamen),
    escapeFormula(row.peringkat),
    escapeFormula(row.kategori || ''),
    escapeFormula(row.tanggalTurnamen || ''),
    escapeFormula(row.linkSertifikat || ''),
    escapeFormula(row.fileIdSertifikat || ''),
    escapeFormula(row.linkSkPrestasi || ''),
    escapeFormula(row.fileIdSkPrestasi || ''),
    escapeFormula(row.statusVerifikasi || 'Menunggu'),
    escapeFormula(row.catatanPelatih || '')
  ]]);

  invalidateCachePrestasi();
  return newRow;
}

/**
 * Update kolom tertentu pada baris prestasi berdasarkan ID_Prestasi. Wajib di dalam LockService.
 */
function updatePrestasiRow(idPrestasi, updates) {
  var sheet = getOrCreatePrestasiSheet();
  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return false;

  var ids = sheet.getRange(2, 1, lastRow, 1).getValues();
  var rowIndex = -1;
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === idPrestasi) {
      rowIndex = i + 2;
      break;
    }
  }
  if (rowIndex === -1) return false;

  var colMap = {
    timestamp:        2,
    namaSiswa:        4,
    namaTurnamen:     5,
    peringkat:        6,
    kategori:         7,
    tanggalTurnamen:  8,
    linkSertifikat:   9,
    fileIdSertifikat: 10,
    linkSkPrestasi:   11,
    fileIdSkPrestasi: 12,
    statusVerifikasi: 13,
    catatanPelatih:   14
  };

  Object.keys(updates).forEach(function(key) {
    var col = colMap[key];
    if (!col) return;
    var cell = sheet.getRange(rowIndex, col);
    if (key === 'tanggalTurnamen') {
      cell.setNumberFormat('@');
    }
    var val = (typeof updates[key] === 'string') ? escapeFormula(updates[key]) : updates[key];
    cell.setValue(val);
  });

  invalidateCachePrestasi();
  return true;
}

/**
 * Hapus baris prestasi berdasarkan ID_Prestasi. Wajib di dalam LockService.
 */
function deletePrestasiRow(idPrestasi) {
  var sheet = getSpreadsheet().getSheetByName(SHEET_PRESTASI);
  if (!sheet) return false;

  var lastRow = getLastDataRow(sheet, 'A');
  if (lastRow === 0) return false;

  var ids = sheet.getRange(2, 1, lastRow, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === idPrestasi) {
      sheet.deleteRow(i + 2);
      invalidateCachePrestasi();
      return true;
    }
  }
  return false;
}


