/**
 * parent.gs - Portal Wali Murid (kehadiran, biodata anak, tanpa field uang)
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 *
 * Aturan keamanan:
 * - Semua aksi wajib memverifikasi ID_Siswa + PIN lewat verifyParent (rate limit 5x/15 menit).
 * - Respons dilarang memuat nominal uang (tarif, jumlahDibayar, pendapatan, piutang) maupun PIN.
 * - Orang tua hanya boleh mengubah kolom biodata yang diizinkan; ID, Tingkatan, Tgl_Gabung, dan Status dikunci.
 */

var VALID_JENIS_KELAMIN    = ['Laki-laki', 'Perempuan'];
var FOTO_ROOT_FOLDER_NAME  = 'Foto Siswa PS. RaBek';
var FOTO_FOLDER_PROP_KEY   = 'FOTO_SISWA_FOLDER_ID';
var FOTO_MAX_BYTES         = Math.floor(2 * 1024 * 1024); // 2 MB
var FOTO_MIME_TO_EXT       = {
  'image/jpeg': 'jpg',
  'image/png':  'png',
  'image/webp': 'webp'
};

/**
 * Buat tag revisi buram (bukan Drive File ID mentah) agar klien tahu kapan foto siswa berubah.
 */
function computeFotoRevision(fotoFileId) {
  var raw = String(fotoFileId || '').trim();
  if (!raw) return '';
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'foto:' + raw);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = (digest[i] < 0 ? digest[i] + 256 : digest[i]).toString(16);
    hex += (b.length === 1 ? '0' : '') + b;
  }
  return hex.substring(0, 12);
}

/**
 * Bangun objek profil siswa yang aman dikirim ke Portal Wali Murid (tanpa PIN, uang, dan Drive ID mentah).
 */
function buildParentProfile(siswa) {
  return {
    idSiswa:      siswa.idSiswa,
    nama:         siswa.nama,
    panggilan:    siswa.panggilan,
    tingkatan:    siswa.tingkatan,
    noHpWali:     siswa.noHpWali,
    tglGabung:    siswa.tglGabung,
    status:       siswa.status,
    jenisKelamin: siswa.jenisKelamin || '',
    tempatLahir:  siswa.tempatLahir || '',
    tanggalLahir: siswa.tanggalLahir || '',
    alamat:       siswa.alamat || '',
    sekolah:      siswa.sekolah || '',
    kelas:        siswa.kelas || '',
    updatedAt:    siswa.updatedAt || '',
    hasFoto:      Boolean(siswa.fotoFileId),
    fotoRev:      computeFotoRevision(siswa.fotoFileId)
  };
}

/**
 * Aksi: parentView
 * Params: { idSiswa, pin }
 */
function parentView(body) {
  var idSiswa = body.idSiswa;
  var pin     = body.pin;

  if (!idSiswa || !pin) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa dan PIN wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }

  var siswa = authResult.siswa;

  try {
    var profilSiswa = buildParentProfile(siswa);

    if (siswa.status === 'Nonaktif') {
      return jsonResponse(true, 'ok', 'Status siswa nonaktif.', {
        siswa: profilSiswa,
        isNonaktif: true,
        pesan: 'Siswa saat ini berstatus Nonaktif. Silakan hubungi pelatih untuk informasi lebih lanjut.',
        statistik: {
          kehadiranUmumPersen: 0,
          hadirUmum: 0,
          totalSesiUmum: 0,
          hadirTambahan: 0,
          totalPrestasi: 0
        },
        riwayat: [],
        prestasi: []
      });
    }

    var allSesi = getAllSesi();
    var allAbsensi = getAllAbsensi();
    var prestasiAnak = getPrestasiByStudent(idSiswa)
      .map(serializePrestasiForParent)
      .sort(function(a, b) {
        var keyA = a.tanggalTurnamen || a.timestamp || '';
        var keyB = b.tanggalTurnamen || b.timestamp || '';
        return keyB.localeCompare(keyA);
      });
    var today = todayWIB();

    var absensiMap = {};
    var sessionsWithAttendance = {};
    allAbsensi.forEach(function(a) {
      if (a.idSesi) {
        sessionsWithAttendance[a.idSesi] = true;
      }
      if (a.idSiswa === idSiswa) {
        absensiMap[a.idSesi] = a;
      }
    });

    var totalSesiUmum = 0;
    var hadirUmum = 0;
    var hadirTambahan = 0;
    var riwayat = [];

    allSesi.forEach(function(s) {
      if (s.statusSesi === 'Batal' || isKhususJenis(s.jenis)) return;

      var tgl = s.tglEfektif || s.tglRencana;
      var rec = absensiMap[s.idSesi];
      var hasAttendance = !!rec;
      var isPastOrToday = tgl && tgl <= today;
      var hasAnyAttendance = !!sessionsWithAttendance[s.idSesi];
      var sessionTookPlace = isPastOrToday || s.statusSesi === 'Terlaksana' || hasAnyAttendance || hasAttendance;
      var jenisLower = String(s.jenis || '').toLowerCase();

      // Sesi Tambahan dan Ujian bersifat insidental, jadi hanya tampil jika siswa tercatat mengikutinya.
      if (jenisLower !== 'umum' && !hasAttendance) {
        return;
      }

      if (sessionTookPlace) {
        if (jenisLower === 'umum') {
          totalSesiUmum++;
          if (hasAttendance && rec.statusHadir === 'Hadir') {
            hadirUmum++;
          }
        } else if (jenisLower === 'tambahan' && hasAttendance && rec.statusHadir === 'Hadir') {
          hadirTambahan++;
        }
      }

      if (sessionTookPlace || hasAttendance) {
        // Jangan kirim catatan bebas pelatih (keterangan) atau nominal uang ke portal orang tua.
        var derivedBayar = rec
          ? computePaymentState(rec.statusHadir, rec.statusBayar, rec.tarif, rec.jumlahDibayar)
          : '-';
        riwayat.push({
          idSesi:      s.idSesi,
          tanggal:     tgl,
          jenis:       s.jenis,
          statusHadir: rec ? rec.statusHadir : 'Tidak tercatat',
          statusBayar: derivedBayar,
          timestamp:   rec ? rec.timestamp : ''
        });
      }
    });

    riwayat.sort(function(a, b) {
      return b.tanggal.localeCompare(a.tanggal);
    });

    var persenUmum = (totalSesiUmum > 0)
      ? Math.round((hadirUmum / totalSesiUmum) * 100)
      : 0;

    return jsonResponse(true, 'ok', 'Data portal wali murid berhasil dimuat.', {
      siswa: profilSiswa,
      isNonaktif: false,
      pesan: '',
      statistik: {
        kehadiranUmumPersen: persenUmum,
        hadirUmum:           hadirUmum,
        totalSesiUmum:       totalSesiUmum,
        hadirTambahan:       hadirTambahan,
        totalPrestasi:       prestasiAnak.length
      },
      riwayat:  riwayat,
      prestasi: prestasiAnak
    });

  } catch (err) {
    logError('parentView error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memuat data ananda. Coba beberapa saat lagi.', null);
  }
}

/**
 * Aksi: parentUpdateBiodata
 * Params: { idSiswa, pin, nama, panggilan?, noHpWali?, jenisKelamin?, tempatLahir?, tanggalLahir?, alamat?, sekolah?, kelas? }
 */
function parentUpdateBiodata(body) {
  var idSiswa = body.idSiswa;
  var pin     = body.pin;

  if (!idSiswa || !pin) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa dan PIN wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }

  if (authResult.siswa.status === 'Nonaktif') {
    return jsonResponse(false, 'inactive', 'Biodata siswa Nonaktif tidak dapat diubah. Silakan hubungi pelatih.', null);
  }

  var hasOwn = Object.prototype.hasOwnProperty;
  var updates = {};

  var nama = sanitizeText(body.nama, 100);
  if (nama.length < 2) {
    return jsonResponse(false, 'invalid_input', 'Nama lengkap anak wajib diisi minimal 2 karakter.', null);
  }
  updates.nama = nama;

  if (hasOwn.call(body, 'panggilan') && body.panggilan !== undefined) {
    updates.panggilan = sanitizeText(body.panggilan, 50);
  }

  if (hasOwn.call(body, 'noHpWali') && body.noHpWali !== undefined) {
    var rawPhone = sanitizeText(body.noHpWali, 25);
    var noHpWali = '';
    if (rawPhone) {
      var digitsOnly = rawPhone.replace(/[\s\-().+]/g, '');
      if (!/^\d{9,15}$/.test(digitsOnly)) {
        return jsonResponse(false, 'invalid_input', 'Nomor HP/WhatsApp wali harus berisi 9 sampai 15 angka.', null);
      }
      noHpWali = digitsOnly;
    }
    updates.noHpWali = noHpWali;
  }

  if (hasOwn.call(body, 'jenisKelamin') && body.jenisKelamin !== undefined) {
    var jenisKelamin = sanitizeText(body.jenisKelamin, 20);
    if (jenisKelamin && VALID_JENIS_KELAMIN.indexOf(jenisKelamin) === -1) {
      return jsonResponse(false, 'invalid_input', 'Pilih jenis kelamin Laki-laki atau Perempuan.', null);
    }
    updates.jenisKelamin = jenisKelamin;
  }

  if (hasOwn.call(body, 'tempatLahir') && body.tempatLahir !== undefined) {
    updates.tempatLahir = sanitizeText(body.tempatLahir, 80);
  }

  if (hasOwn.call(body, 'tanggalLahir') && body.tanggalLahir !== undefined) {
    var tanggalLahir = sanitizeText(body.tanggalLahir, 10);
    if (tanggalLahir) {
      if (!isValidCalendarDate(tanggalLahir)) {
        return jsonResponse(false, 'invalid_input', 'Format tanggal lahir tidak valid (YYYY-MM-DD).', null);
      }
      if (tanggalLahir > todayWIB() || tanggalLahir < '1950-01-01') {
        return jsonResponse(false, 'invalid_input', 'Tanggal lahir harus berada pada rentang yang wajar dan tidak melebihi hari ini.', null);
      }
    }
    updates.tanggalLahir = tanggalLahir;
  }

  if (hasOwn.call(body, 'alamat') && body.alamat !== undefined) {
    updates.alamat = sanitizeText(body.alamat, 250);
  }
  if (hasOwn.call(body, 'sekolah') && body.sekolah !== undefined) {
    updates.sekolah = sanitizeText(body.sekolah, 100);
  }
  if (hasOwn.call(body, 'kelas') && body.kelas !== undefined) {
    updates.kelas = sanitizeText(body.kelas, 40);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      return jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba simpan lagi beberapa saat.', null);
    }

    invalidateCacheSiswa();
    var latestSiswa = getSiswaById(idSiswa);
    if (!latestSiswa || latestSiswa.status === 'Nonaktif') {
      return jsonResponse(false, 'inactive', 'Biodata siswa Nonaktif tidak dapat diubah. Silakan hubungi pelatih.', null);
    }

    updates.updatedAt = formatTimestampWIB(new Date());

    var ok = updateSiswaBiodataRow(idSiswa, updates);
    if (!ok) {
      return jsonResponse(false, 'not_found', 'Data siswa tidak ditemukan.', null);
    }

    var fresh = getSiswaById(idSiswa);
    logInfo('parentUpdateBiodata sukses: ' + idSiswa);

    return jsonResponse(true, 'ok', 'Biodata ananda berhasil disimpan.', {
      siswa: buildParentProfile(fresh)
    });
  } catch (err) {
    logError('parentUpdateBiodata error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal menyimpan biodata. Coba lagi beberapa saat.', null);
  } finally {
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (flushErr) {}
      lock.releaseLock();
    }
  }
}

// ─────────────────────────────────────────────
// Foto Profil Siswa Privat (Google Drive)
// ─────────────────────────────────────────────

function parseUploadedStudentPhoto(fileObj) {
  if (!fileObj || typeof fileObj !== 'object') {
    return { ok: false, message: 'Data foto tidak valid.' };
  }
  var mimeType = String(fileObj.mimeType || '').trim().toLowerCase();
  if (!FOTO_MIME_TO_EXT[mimeType]) {
    return { ok: false, message: 'Format foto harus JPG, PNG, atau WebP.' };
  }
  var rawBase64 = String(fileObj.base64 || '').trim();
  if (!rawBase64) {
    return { ok: false, message: 'Isi file foto kosong.' };
  }
  var commaIdx = rawBase64.indexOf(',');
  if (rawBase64.indexOf('data:') === 0 && commaIdx !== -1) {
    rawBase64 = rawBase64.substring(commaIdx + 1).trim();
  }
  if (rawBase64.length > Math.ceil((FOTO_MAX_BYTES * 4) / 3) + 64) {
    return { ok: false, message: 'Ukuran foto maksimal 2 MB.' };
  }
  var bytes;
  try {
    bytes = Utilities.base64Decode(rawBase64);
  } catch (e) {
    return { ok: false, message: 'File foto rusak atau tidak terbaca.' };
  }
  if (!bytes || bytes.length === 0 || bytes.length > FOTO_MAX_BYTES) {
    return { ok: false, message: 'Ukuran foto tidak valid atau melebihi 2 MB.' };
  }
  if (!matchesMimeMagicBytes(bytes, mimeType)) {
    return { ok: false, message: 'Isi file foto tidak cocok dengan format gambar yang dipilih.' };
  }
  return {
    ok: true,
    bytes: bytes,
    mimeType: mimeType,
    ext: FOTO_MIME_TO_EXT[mimeType]
  };
}

function getOrCreateFotoRootFolder() {
  var props = PropertiesService.getScriptProperties();
  var cachedId = props.getProperty(FOTO_FOLDER_PROP_KEY);
  if (cachedId) {
    try {
      var existing = DriveApp.getFolderById(cachedId);
      if (existing && !existing.isTrashed()) return existing;
    } catch (e) {}
  }
  var folders = DriveApp.getFoldersByName(FOTO_ROOT_FOLDER_NAME);
  var folder = null;
  while (folders.hasNext()) {
    var candidate = folders.next();
    if (!candidate.isTrashed()) {
      folder = candidate;
      break;
    }
  }
  if (!folder) {
    folder = DriveApp.createFolder(FOTO_ROOT_FOLDER_NAME);
  }
  props.setProperty(FOTO_FOLDER_PROP_KEY, folder.getId());
  return folder;
}

function uploadStudentPhotoToDrive(rootFolder, parsedPhoto, idSiswa) {
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var fileName = idSiswa + '_Foto_' + stamp + '.' + parsedPhoto.ext;
  var blob = Utilities.newBlob(parsedPhoto.bytes, parsedPhoto.mimeType, fileName);
  var file = rootFolder.createFile(blob);
  return { fileId: file.getId() };
}

function readPrivateStudentPhotoPayload(siswa) {
  if (!siswa || !siswa.fotoFileId) {
    return jsonResponse(false, 'not_found', 'Foto siswa belum diunggah.', null);
  }
  try {
    var file = DriveApp.getFileById(siswa.fotoFileId);
    if (!file || file.isTrashed()) {
      return jsonResponse(false, 'not_found', 'File foto tidak ditemukan di penyimpanan.', null);
    }
    var blob = file.getBlob();
    var bytes = blob.getBytes();
    if (!bytes || bytes.length === 0 || bytes.length > FOTO_MAX_BYTES + (256 * 1024)) {
      return jsonResponse(false, 'invalid_input', 'Ukuran foto tidak valid.', null);
    }
    var mimeType = String(blob.getContentType() || file.getMimeType() || '').toLowerCase();
    if (!FOTO_MIME_TO_EXT[mimeType]) {
      return jsonResponse(false, 'invalid_input', 'Format foto tidak didukung.', null);
    }
    return jsonResponse(true, 'ok', 'Foto berhasil dimuat.', {
      idSiswa: siswa.idSiswa,
      mimeType: mimeType,
      sizeBytes: bytes.length,
      fotoRev: computeFotoRevision(siswa.fotoFileId),
      base64: Utilities.base64Encode(bytes)
    });
  } catch (err) {
    logError('readPrivateStudentPhotoPayload error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memuat foto siswa.', null);
  }
}

/**
 * Aksi orang tua: parentUploadFoto
 * Params: { idSiswa, pin, fotoFile: { mimeType, base64 } }
 */
function parentUploadFoto(body) {
  var idSiswa = body.idSiswa;
  var pin     = body.pin;
  if (!idSiswa || !pin) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa dan PIN wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }
  if (authResult.siswa.status === 'Nonaktif') {
    return jsonResponse(false, 'inactive', 'Foto siswa Nonaktif tidak dapat diubah.', null);
  }

  var parsed = parseUploadedStudentPhoto(body.fotoFile);
  if (!parsed.ok) {
    return jsonResponse(false, 'invalid_input', parsed.message, null);
  }

  // Unggah file ke Drive di luar ScriptLock agar tidak menahan scan QR pelatih.
  var uploaded = null;
  try {
    var rootFolder = getOrCreateFotoRootFolder();
    uploaded = uploadStudentPhotoToDrive(rootFolder, parsed, idSiswa);
  } catch (driveErr) {
    logError('parentUploadFoto Drive error: ' + driveErr.message);
    return jsonResponse(false, 'server_error', 'Gagal menyimpan foto ke Drive. Pastikan izin penyimpanan aktif.', null);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;
  var rowCommitted = false;
  var responseOut = null;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      cleanupUncommittedDriveFile(uploaded.fileId, false);
      responseOut = jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba lagi sebentar.', null);
    } else {
      invalidateCacheSiswa();
      var latestSiswa = getSiswaById(idSiswa);
      if (!latestSiswa || latestSiswa.status === 'Nonaktif') {
        enqueueDriveTrash([uploaded.fileId], true);
        responseOut = jsonResponse(false, 'inactive', 'Foto siswa Nonaktif tidak dapat diubah.', null);
      } else {
        var oldFotoId = latestSiswa.fotoFileId || '';
        var ok = updateSiswaBiodataRow(idSiswa, {
          fotoFileId: uploaded.fileId,
          updatedAt: formatTimestampWIB(new Date())
        });
        if (!ok) {
          enqueueDriveTrash([uploaded.fileId], true);
          responseOut = jsonResponse(false, 'not_found', 'Data siswa tidak ditemukan.', null);
        } else {
          SpreadsheetApp.flush();
          rowCommitted = true;
          if (oldFotoId && oldFotoId !== uploaded.fileId) {
            enqueueDriveTrash([oldFotoId], true);
          }
          var fresh = getSiswaById(idSiswa);
          logInfo('parentUploadFoto sukses: ' + idSiswa);
          responseOut = jsonResponse(true, 'ok', 'Foto ananda berhasil diperbarui.', {
            siswa: buildParentProfile(fresh)
          });
        }
      }
    }
  } catch (err) {
    if (!rowCommitted && uploaded && uploaded.fileId) {
      cleanupUncommittedDriveFile(uploaded.fileId, hasLock);
    }
    logError('parentUploadFoto error: ' + err.message);
    responseOut = jsonResponse(false, 'server_error', 'Gagal menyimpan foto. Coba lagi sebentar.', null);
  } finally {
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (flushErr) {}
      lock.releaseLock();
    }
  }

  drainPendingDriveTrash();
  return responseOut;
}

/**
 * Aksi orang tua: parentDeleteFoto
 * Params: { idSiswa, pin }
 */
function parentDeleteFoto(body) {
  var idSiswa = body.idSiswa;
  var pin     = body.pin;
  if (!idSiswa || !pin) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa dan PIN wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }
  if (authResult.siswa.status === 'Nonaktif') {
    return jsonResponse(false, 'inactive', 'Foto siswa Nonaktif tidak dapat diubah.', null);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;
  var responseOut = null;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      responseOut = jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba lagi sebentar.', null);
    } else {
      invalidateCacheSiswa();
      var latestSiswa = getSiswaById(idSiswa);
      if (!latestSiswa || latestSiswa.status === 'Nonaktif') {
        responseOut = jsonResponse(false, 'inactive', 'Foto siswa Nonaktif tidak dapat diubah.', null);
      } else {
        var oldFotoId = latestSiswa.fotoFileId || '';
        updateSiswaBiodataRow(idSiswa, {
          fotoFileId: '',
          updatedAt: formatTimestampWIB(new Date())
        });
        SpreadsheetApp.flush();
        if (oldFotoId) enqueueDriveTrash([oldFotoId], true);
        var fresh = getSiswaById(idSiswa);
        logInfo('parentDeleteFoto sukses: ' + idSiswa);
        responseOut = jsonResponse(true, 'ok', 'Foto ananda berhasil dihapus.', {
          siswa: buildParentProfile(fresh)
        });
      }
    }
  } catch (err) {
    logError('parentDeleteFoto error: ' + err.message);
    responseOut = jsonResponse(false, 'server_error', 'Gagal menghapus foto.', null);
  } finally {
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (flushErr) {}
      lock.releaseLock();
    }
  }

  drainPendingDriveTrash();
  return responseOut;
}

/**
 * Aksi orang tua: parentGetFoto
 * Params: { idSiswa, pin }
 */
function parentGetFoto(body) {
  var idSiswa = body.idSiswa;
  var pin     = body.pin;
  if (!idSiswa || !pin) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa dan PIN wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }
  return readPrivateStudentPhotoPayload(authResult.siswa);
}

/**
 * Aksi pelatih: coachGetFoto
 * Params: { idSiswa }
 */
function coachGetFoto(body) {
  var idSiswa = body.idSiswa ? String(body.idSiswa).trim().toUpperCase() : '';
  if (!idSiswa || !isValidStudentId(idSiswa)) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa tidak valid.', null);
  }
  var siswa = getSiswaById(idSiswa);
  if (!siswa) {
    return jsonResponse(false, 'not_found', 'Siswa tidak ditemukan.', null);
  }
  return readPrivateStudentPhotoPayload(siswa);
}
