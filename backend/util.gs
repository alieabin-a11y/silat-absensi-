/**
 * util.gs — Helper functions yang dipakai oleh semua modul
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 */

// ─────────────────────────────────────────────
// Spreadsheet helpers
// ─────────────────────────────────────────────

/**
 * Buka spreadsheet utama (cached per execution).
 */
var _ss = null;
function getSpreadsheet() {
  if (!_ss) {
    _ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  return _ss;
}

/**
 * Hitung baris data terakhir berdasarkan kolom yang terisi.
 * Lebih aman dari getLastRow() karena tidak terhitung baris kosong di tengah.
 * @param {Sheet} sheet
 * @param {string} col  Huruf kolom, contoh 'A'
 * @returns {number} Jumlah baris data (mulai baris 2); 0 jika kosong.
 */
function getLastDataRow(sheet, col) {
  var colIndex = col.charCodeAt(0) - 'A'.charCodeAt(0) + 1;
  var allValues = sheet.getRange(2, colIndex, sheet.getMaxRows() - 1, 1).getValues();
  var last = 0;
  for (var i = allValues.length - 1; i >= 0; i--) {
    if (allValues[i][0] !== '' && allValues[i][0] !== null) {
      last = i + 1; // +1 karena index dari 0, dan baris data mulai di baris 2
      break;
    }
  }
  return last;
}

/**
 * Escape formula injection.
 * String yang diawali =, +, -, @ diberi awalan tanda kutip tunggal.
 */
function escapeFormula(value) {
  if (typeof value === 'string') {
    if (['+', '-', '=', '@'].indexOf(value.charAt(0)) !== -1) {
      return "'" + value;
    }
  }
  return value;
}

// ─────────────────────────────────────────────
// Date & Time helpers (zona waktu: Asia/Jakarta / WIB)
// ─────────────────────────────────────────────

/**
 * Dapatkan tanggal hari ini dalam format YYYY-MM-DD (WIB).
 */
function todayWIB() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

/**
 * Format Date object ke string YYYY-MM-DD (WIB).
 */
function formatDateWIB(date) {
  if (!date || !(date instanceof Date)) return '';
  return Utilities.formatDate(date, 'Asia/Jakarta', 'yyyy-MM-dd');
}

/**
 * Normalisasi nilai sel tanggal (Date object atau string YYYY-MM-DD) menjadi YYYY-MM-DD.
 */
function normalizeDateWIB(value) {
  if (!value) return '';
  if (value instanceof Date) return formatDateWIB(value);
  var str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.substring(0, 10);
  return '';
}

/**
 * Format Date object ke timestamp lengkap (WIB).
 * Contoh: "2026-11-10 14:30:00"
 */
function formatTimestampWIB(date) {
  if (!date || !(date instanceof Date)) return '';
  return Utilities.formatDate(date, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

/**
 * Normalisasi timestamp (Date object atau string) agar tidak hilang saat dibaca dari sheet.
 */
function normalizeTimestampWIB(value) {
  if (!value) return '';
  if (value instanceof Date) return formatTimestampWIB(value);
  return String(value).trim();
}

/**
 * Cek apakah jenis sesi termasuk arsip Latihan Khusus yang sudah dinonaktifkan.
 */
function isKhususJenis(jenis) {
  return String(jenis || '').trim().toLowerCase() === 'khusus';
}

/**
 * Validasi tanggal kalender nyata dalam format YYYY-MM-DD.
 */
function isValidCalendarDate(str) {
  if (!isValidDate(str)) return false;
  var parts = str.split('-');
  var y = parseInt(parts[0], 10);
  var m = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);
  var dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d;
}

/**
 * Bersihkan input teks dari karakter kontrol dan pangkas spasi berlebih.
 */
function sanitizeText(value, maxLen) {
  if (value === undefined || value === null) return '';
  var cleaned = String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (maxLen && cleaned.length > maxLen) {
    cleaned = cleaned.substring(0, maxLen).trim();
  }
  return cleaned;
}

/**
 * Parse string tanggal (dari sheet) ke Date object.
 * Menangani Date object langsung maupun string YYYY-MM-DD.
 */
function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  // Coba parse string
  var d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// ─────────────────────────────────────────────
// Validasi input
// ─────────────────────────────────────────────

/**
 * Validasi format ID_Siswa: harus S diikuti minimal 3 digit angka.
 * Contoh valid: S001, S036, S100
 */
function isValidStudentId(id) {
  return typeof id === 'string' && /^S\d{3,}$/.test(id);
}

/**
 * Validasi format ID_Sesi (format lama U-YYYY-MM-DD atau format baru SESI-YYYY-MM-DD-U/T/UJ)
 */
function isValidSessionId(id) {
  return typeof id === 'string' && (/^[UT]-\d{4}-\d{2}-\d{2}$/.test(id) || /^SESI-\d{4}-\d{2}-\d{2}-(U|T|UJ)\d*$/.test(id));
}

/**
 * Validasi format tanggal: YYYY-MM-DD
 */
function isValidDate(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

/**
 * Validasi PIN: string 4 digit angka
 */
function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

// ─────────────────────────────────────────────
// Token generator
// ─────────────────────────────────────────────

/**
 * Generate token sesi acak kriptografis (32 karakter hex dari UUID v4 bawaan GAS).
 */
function generateToken() {
  return Utilities.getUuid().replace(/-/g, '').toLowerCase();
}

/**
 * Perbandingan string dengan waktu konstan untuk meminimalkan timing leak saat cek passcode/PIN.
 */
function constantTimeEqual(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    var codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= (codeA ^ codeB);
  }
  return diff === 0;
}

// ─────────────────────────────────────────────
// Logging helper (tidak log data sensitif)
// ─────────────────────────────────────────────

/**
 * Log info (tidak menyertakan PIN, passcode, atau token penuh).
 */
function logInfo(msg) {
  Logger.log('[INFO] ' + msg);
}

function logError(msg) {
  Logger.log('[ERROR] ' + msg);
}

