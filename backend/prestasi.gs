/**
 * prestasi.gs - Manajemen Prestasi Siswa (Sertifikat & Surat Keterangan Prestasi)
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 *
 * Penyimpanan file: Google Drive pemilik pada folder "Prestasi PS. RaBek / <ID_Siswa> - <Nama>".
 * Metadata dicatat pada sheet "Prestasi".
 */

var PRESTASI_ROOT_FOLDER_NAME  = 'Prestasi PS. RaBek';
var PRESTASI_FOLDER_PROP_KEY   = 'PRESTASI_FOLDER_ID';
var PRESTASI_TRASH_QUEUE_KEY   = 'PRESTASI_PENDING_TRASH';
var PRESTASI_MAX_BYTES         = Math.floor(4.5 * 1024 * 1024); // 4.5 MB per file
var PRESTASI_VALID_PERINGKAT   = ['Juara 1', 'Juara 2', 'Juara 3', 'Juara Harapan', 'Peserta'];
var PRESTASI_VALID_STATUS      = ['Menunggu', 'Terverifikasi'];

var PRESTASI_MIME_TO_EXT = {
  'image/jpeg':      'jpg',
  'image/png':       'png',
  'image/webp':      'webp',
  'application/pdf': 'pdf'
};

/**
 * Hitung sidik revisi prestasi untuk mencegah verifikasi dokumen basi atau saling timpa antar pelatih.
 */
function computePrestasiRevision(p) {
  var raw = [
    p.timestamp || '',
    p.namaTurnamen || '',
    p.peringkat || '',
    p.kategori || '',
    p.tanggalTurnamen || '',
    p.fileIdSertifikat || '',
    p.fileIdSkPrestasi || '',
    p.statusVerifikasi || 'Menunggu',
    p.catatanPelatih || ''
  ].join('|');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = (digest[i] < 0 ? digest[i] + 256 : digest[i]).toString(16);
    hex += (b.length === 1 ? '0' : '') + b;
  }
  return hex.substring(0, 16);
}

/**
 * Serialisasi prestasi untuk Portal Wali Murid (tanpa Drive File ID maupun tautan terbuka).
 */
function serializePrestasiForParent(p) {
  return {
    idPrestasi:       p.idPrestasi,
    timestamp:        p.timestamp,
    namaTurnamen:     p.namaTurnamen,
    peringkat:        p.peringkat,
    kategori:         p.kategori,
    tanggalTurnamen:  p.tanggalTurnamen,
    hasSertifikat:    Boolean(p.fileIdSertifikat),
    hasSkPrestasi:    Boolean(p.fileIdSkPrestasi),
    statusVerifikasi: p.statusVerifikasi || 'Menunggu',
    catatanPelatih:   p.catatanPelatih || ''
  };
}

/**
 * Cek magic bytes file untuk memastikan tipe konten sesuai MIME yang diklaim.
 */
function matchesMimeMagicBytes(bytes, mimeType) {
  if (!bytes || bytes.length < 12) return false;
  var b0 = bytes[0] & 0xFF;
  var b1 = bytes[1] & 0xFF;
  var b2 = bytes[2] & 0xFF;
  var b3 = bytes[3] & 0xFF;

  if (mimeType === 'image/jpeg') {
    return b0 === 0xFF && b1 === 0xD8 && b2 === 0xFF;
  }
  if (mimeType === 'image/png') {
    return b0 === 0x89 && b1 === 0x50 && b2 === 0x4E && b3 === 0x47;
  }
  if (mimeType === 'image/webp') {
    var b8 = bytes[8] & 0xFF;
    var b9 = bytes[9] & 0xFF;
    var b10 = bytes[10] & 0xFF;
    var b11 = bytes[11] & 0xFF;
    return b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
           b8 === 0x57 && b9 === 0x45 && b10 === 0x42 && b11 === 0x50;
  }
  if (mimeType === 'application/pdf') {
    var b4 = bytes[4] & 0xFF;
    return b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46 && b4 === 0x2D;
  }
  return false;
}

/**
 * Validasi dan decode payload file base64 dari klien sebelum diunggah ke Drive.
 */
function parseUploadedPrestasiFile(fileObj, fieldLabel) {
  if (!fileObj || typeof fileObj !== 'object') {
    return { ok: false, message: 'Data file ' + fieldLabel + ' tidak valid.' };
  }

  var mimeType = String(fileObj.mimeType || '').trim().toLowerCase();
  if (!PRESTASI_MIME_TO_EXT[mimeType]) {
    return {
      ok: false,
      message: 'Format file ' + fieldLabel + ' harus JPG, PNG, WebP, atau PDF.'
    };
  }

  var rawBase64 = String(fileObj.base64 || '').trim();
  if (!rawBase64) {
    return { ok: false, message: 'Isi file ' + fieldLabel + ' kosong.' };
  }

  // Potong prefix data URI jika dikirim klien
  var commaIdx = rawBase64.indexOf(',');
  if (rawBase64.indexOf('data:') === 0 && commaIdx !== -1) {
    rawBase64 = rawBase64.substring(commaIdx + 1).trim();
  }

  // Cek estimasi ukuran sebelum decode agar hemat memori Apps Script
  if (rawBase64.length > Math.ceil((PRESTASI_MAX_BYTES * 4) / 3) + 64) {
    return {
      ok: false,
      message: 'Ukuran file ' + fieldLabel + ' melebihi batas maksimal 4,5 MB.'
    };
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(rawBase64);
  } catch (e) {
    return { ok: false, message: 'File ' + fieldLabel + ' rusak atau tidak dapat dibaca.' };
  }

  if (!bytes || bytes.length === 0 || bytes.length > PRESTASI_MAX_BYTES) {
    return {
      ok: false,
      message: 'Ukuran file ' + fieldLabel + ' tidak valid atau melebihi 4,5 MB.'
    };
  }

  if (!matchesMimeMagicBytes(bytes, mimeType)) {
    return {
      ok: false,
      message: 'Isi file ' + fieldLabel + ' tidak cocok dengan format ' + PRESTASI_MIME_TO_EXT[mimeType].toUpperCase() + '.'
    };
  }

  return {
    ok: true,
    bytes: bytes,
    mimeType: mimeType,
    ext: PRESTASI_MIME_TO_EXT[mimeType]
  };
}

/**
 * Ambil atau buat folder induk Google Drive untuk menyimpan dokumen prestasi.
 */
function getOrCreatePrestasiRootFolder() {
  var props = PropertiesService.getScriptProperties();
  var cachedId = props.getProperty(PRESTASI_FOLDER_PROP_KEY);
  if (cachedId) {
    try {
      var existing = DriveApp.getFolderById(cachedId);
      if (existing && !existing.isTrashed()) {
        return existing;
      }
    } catch (e) {
      // Folder lama mungkin sudah dihapus, cari atau buat ulang di bawah.
    }
  }

  var folders = DriveApp.getFoldersByName(PRESTASI_ROOT_FOLDER_NAME);
  var folder = null;
  while (folders.hasNext()) {
    var candidate = folders.next();
    if (!candidate.isTrashed()) {
      folder = candidate;
      break;
    }
  }

  if (!folder) {
    folder = DriveApp.createFolder(PRESTASI_ROOT_FOLDER_NAME);
  }

  props.setProperty(PRESTASI_FOLDER_PROP_KEY, folder.getId());
  return folder;
}

/**
 * Ambil atau buat subfolder khusus milik satu siswa di dalam folder induk prestasi.
 */
function getOrCreateStudentPrestasiFolder(rootFolder, idSiswa, namaSiswa) {
  var prefix = idSiswa + ' - ';
  var subIter = rootFolder.getFolders();
  while (subIter.hasNext()) {
    var sub = subIter.next();
    if (!sub.isTrashed() && sub.getName().indexOf(prefix) === 0) {
      return sub;
    }
  }
  var cleanName = sanitizeText(namaSiswa, 45).replace(/[\\/:*?"<>|]/g, '').trim() || idSiswa;
  return rootFolder.createFolder(prefix + cleanName);
}

/**
 * Simpan satu file tervalidasi ke folder siswa di Google Drive.
 */
function uploadPrestasiFileToDrive(studentFolder, parsedFile, docTag, idSiswa, namaTurnamen) {
  var slugTurnamen = sanitizeText(namaTurnamen, 36)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Turnamen';
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var fileName = idSiswa + '_' + docTag + '_' + slugTurnamen + '_' + stamp + '.' + parsedFile.ext;

  var blob = Utilities.newBlob(parsedFile.bytes, parsedFile.mimeType, fileName);
  var file = studentFolder.createFile(blob);

  // File dibiarkan privat di Google Drive pemilik (tanpa ANYONE_WITH_LINK); akses web melalui proxy terautentikasi.
  return {
    fileId: file.getId(),
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view'
  };
}

/**
 * Catat file Drive yang perlu dihapus ke antrean persisten secara atomik.
 * Jika pemanggil sudah memegang script lock, kirim alreadyLocked=true.
 */
function enqueueDriveTrash(fileIds, alreadyLocked) {
  if (!fileIds || fileIds.length === 0) return true;

  var lock = alreadyLocked ? null : LockService.getScriptLock();
  var gotLock = false;
  try {
    if (lock) {
      gotLock = lock.tryLock(10000);
      if (!gotLock) return false;
    }
    var props = PropertiesService.getScriptProperties();
    var queue = [];
    try {
      var raw = props.getProperty(PRESTASI_TRASH_QUEUE_KEY);
      if (raw) queue = JSON.parse(raw);
      if (!Array.isArray(queue)) queue = [];
    } catch (e) {
      queue = [];
    }

    fileIds.forEach(function(fid) {
      if (fid && queue.indexOf(fid) === -1) {
        queue.push(fid);
      }
    });
    props.setProperty(PRESTASI_TRASH_QUEUE_KEY, JSON.stringify(queue));
    return true;
  } catch (e) {
    logError('enqueueDriveTrash error: ' + e.message);
    return false;
  } finally {
    if (gotLock) lock.releaseLock();
  }
}

/**
 * Bersihkan file Drive yang baru diunggah namun gagal commit ke sheet.
 * Jika gagal masuk antrean persisten (misal lock sibuk), langsung pindahkan ke sampah Drive.
 */
function cleanupUncommittedDriveFile(fileId, alreadyLocked) {
  if (!fileId) return;
  var queued = enqueueDriveTrash([fileId], alreadyLocked);
  if (queued) return;
  try {
    var f = DriveApp.getFileById(fileId);
    if (f && !f.isTrashed()) {
      f.setTrashed(true);
    }
  } catch (err) {
    logError('cleanupUncommittedDriveFile fallback error (' + fileId + '): ' + err.message);
  }
}

/**
 * Jadwalkan retry otomatis di latar belakang bila ada file Drive yang sementara gagal dihapus.
 */
function scheduleDriveTrashRetry() {
  try {
    if (typeof ScriptApp === 'undefined') return;
    var existingTriggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < existingTriggers.length; i++) {
      if (existingTriggers[i].getHandlerFunction() === 'drainPendingDriveTrash') {
        return;
      }
    }
    ScriptApp.newTrigger('drainPendingDriveTrash')
      .timeBased()
      .after(5 * 60 * 1000)
      .create();
  } catch (e) {
    logInfo('Lewati penjadwalan trigger retry Drive trash: ' + e.message);
  }
}

/**
 * Eksekusi antrean hapus file Drive di luar lock sheet; sinkronkan penghapusan ID yang selesai di bawah lock.
 * Tidak akan menghapus file yang masih direferensikan oleh baris Prestasi mana pun.
 */
function drainPendingDriveTrash() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty(PRESTASI_TRASH_QUEUE_KEY);
  if (!raw) return { remainingCount: 0 };

  var snapshot;
  try {
    snapshot = JSON.parse(raw);
    if (!Array.isArray(snapshot) || snapshot.length === 0) {
      return { remainingCount: 0 };
    }
  } catch (e) {
    return { remainingCount: 0 };
  }

  // Pastikan tidak pernah menghapus file yang masih direferensikan baris Prestasi atau foto Siswa aktif.
  var activeFileIds = {};
  try {
    invalidateCachePrestasi();
    getAllPrestasi().forEach(function(p) {
      if (p.fileIdSertifikat) activeFileIds[p.fileIdSertifikat] = true;
      if (p.fileIdSkPrestasi) activeFileIds[p.fileIdSkPrestasi] = true;
    });
    invalidateCacheSiswa();
    getAllSiswa().forEach(function(s) {
      if (s.fotoFileId) activeFileIds[s.fotoFileId] = true;
    });
  } catch (readErr) {
    logError('Gagal verifikasi referensi aktif sebelum trash Drive: ' + readErr.message);
    return { remainingCount: snapshot.length };
  }

  var confirmedRemoved = [];
  var stillFailed = [];

  snapshot.forEach(function(fileId) {
    if (!fileId) return;
    if (activeFileIds[fileId]) {
      confirmedRemoved.push(fileId);
      return;
    }
    try {
      var f = DriveApp.getFileById(fileId);
      if (!f.isTrashed()) {
        f.setTrashed(true);
      }
      confirmedRemoved.push(fileId);
    } catch (e) {
      var msg = String(e && e.message || '');
      if (/not found|no item with the given id|tidak ditemukan/i.test(msg)) {
        confirmedRemoved.push(fileId);
      } else {
        logInfo('Retry trash Drive file ' + fileId + ' ditunda: ' + msg);
        stillFailed.push(fileId);
      }
    }
  });

  // Hapus hanya ID yang terkonfirmasi dari state antrean terbaru di bawah lock agar entri baru tidak hilang.
  var remainingCount = stillFailed.length;
  var lock = LockService.getScriptLock();
  var gotLock = false;
  try {
    gotLock = lock.tryLock(10000);
    if (gotLock) {
      var latestRaw = props.getProperty(PRESTASI_TRASH_QUEUE_KEY);
      var latestQueue = [];
      try {
        latestQueue = latestRaw ? JSON.parse(latestRaw) : [];
        if (!Array.isArray(latestQueue)) latestQueue = [];
      } catch (parseErr) {
        latestQueue = [];
      }

      var updatedQueue = latestQueue.filter(function(fid) {
        return confirmedRemoved.indexOf(fid) === -1;
      });
      remainingCount = updatedQueue.length;

      if (updatedQueue.length > 0) {
        props.setProperty(PRESTASI_TRASH_QUEUE_KEY, JSON.stringify(updatedQueue));
      } else {
        props.deleteProperty(PRESTASI_TRASH_QUEUE_KEY);
      }
    }
  } finally {
    if (gotLock) lock.releaseLock();
  }

  if (remainingCount > 0) {
    scheduleDriveTrashRetry();
  }
  return { remainingCount: remainingCount };
}

function trashDriveFileSafe(fileId) {
  if (!fileId) return;
  enqueueDriveTrash([fileId], false);
  drainPendingDriveTrash();
}

function generatePrestasiId() {
  var datePart = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd');
  var randPart = Math.floor(1000 + Math.random() * 9000);
  return 'PR-' + datePart + '-' + randPart;
}

/**
 * Aksi: parentSavePrestasi
 * Params: { idSiswa, pin, idPrestasi?, namaTurnamen, peringkat, kategori?, tanggalTurnamen, sertifikatFile?, skPrestasiFile? }
 */
function parentSavePrestasi(body) {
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
  if (siswa.status === 'Nonaktif') {
    return jsonResponse(false, 'inactive', 'Siswa berstatus Nonaktif tidak dapat mengunggah prestasi. Hubungi pelatih.', null);
  }

  var idPrestasi      = body.idPrestasi ? sanitizeText(body.idPrestasi, 40) : '';
  var namaTurnamen    = sanitizeText(body.namaTurnamen, 120);
  var peringkat       = sanitizeText(body.peringkat, 40);
  var kategori        = sanitizeText(body.kategori, 80);
  var tanggalTurnamen = sanitizeText(body.tanggalTurnamen, 10);

  if (namaTurnamen.length < 3) {
    return jsonResponse(false, 'invalid_input', 'Nama turnamen atau kejuaraan wajib diisi minimal 3 karakter.', null);
  }
  if (PRESTASI_VALID_PERINGKAT.indexOf(peringkat) === -1) {
    return jsonResponse(false, 'invalid_input', 'Pilih peringkat juara yang tersedia.', null);
  }
  if (!tanggalTurnamen || !isValidCalendarDate(tanggalTurnamen)) {
    return jsonResponse(false, 'invalid_input', 'Tanggal turnamen wajib diisi (YYYY-MM-DD).', null);
  }
  if (tanggalTurnamen > todayWIB() || tanggalTurnamen < '2000-01-01') {
    return jsonResponse(false, 'invalid_input', 'Tanggal turnamen tidak boleh di masa depan.', null);
  }

  var existing = null;
  if (idPrestasi) {
    existing = getPrestasiById(idPrestasi);
    if (!existing || existing.idSiswa !== idSiswa) {
      return jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
    }
    if (existing.statusVerifikasi === 'Terverifikasi') {
      return jsonResponse(false, 'forbidden', 'Prestasi yang sudah diverifikasi pelatih tidak dapat diubah lagi. Hubungi pelatih jika perlu revisi.', null);
    }
  }

  var parsedSertifikat = null;
  if (body.sertifikatFile) {
    parsedSertifikat = parseUploadedPrestasiFile(body.sertifikatFile, 'Sertifikat');
    if (!parsedSertifikat.ok) {
      return jsonResponse(false, 'invalid_input', parsedSertifikat.message, null);
    }
  }

  var parsedSk = null;
  if (body.skPrestasiFile) {
    parsedSk = parseUploadedPrestasiFile(body.skPrestasiFile, 'Surat Keterangan Prestasi');
    if (!parsedSk.ok) {
      return jsonResponse(false, 'invalid_input', parsedSk.message, null);
    }
  }

  if (!existing && !parsedSertifikat && !parsedSk) {
    return jsonResponse(false, 'invalid_input', 'Unggah minimal satu dokumen (Sertifikat atau Surat Keterangan Prestasi).', null);
  }

  // Unggah file ke Drive di luar LockService agar tidak menahan proses scan QR pelatih.
  var uploadedSertifikat = null;
  var uploadedSk = null;
  try {
    if (parsedSertifikat || parsedSk) {
      var rootFolder = getOrCreatePrestasiRootFolder();
      var studentFolder = getOrCreateStudentPrestasiFolder(rootFolder, idSiswa, siswa.nama);
      if (parsedSertifikat) {
        uploadedSertifikat = uploadPrestasiFileToDrive(studentFolder, parsedSertifikat, 'Sertifikat', idSiswa, namaTurnamen);
      }
      if (parsedSk) {
        uploadedSk = uploadPrestasiFileToDrive(studentFolder, parsedSk, 'SK_Prestasi', idSiswa, namaTurnamen);
      }
    }
  } catch (driveErr) {
    if (uploadedSertifikat) trashDriveFileSafe(uploadedSertifikat.fileId);
    if (uploadedSk) trashDriveFileSafe(uploadedSk.fileId);
    logError('parentSavePrestasi Drive error: ' + driveErr.message);
    return jsonResponse(false, 'server_error', 'Gagal menyimpan dokumen ke penyimpanan server. Pastikan izin Google Drive aktif.', null);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;
  var oldFileIdsToTrash = [];
  var rowCommitted = false;
  var responseOut = null;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], false);
      if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], false);
      responseOut = jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba unggah kembali beberapa saat.', null);
    } else {
      invalidateCacheSiswa();
      var currentSiswa = getSiswaById(idSiswa);
      if (!currentSiswa || currentSiswa.status === 'Nonaktif') {
        if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], true);
        if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], true);
        responseOut = jsonResponse(false, 'inactive', 'Siswa berstatus Nonaktif tidak dapat mengunggah prestasi. Hubungi pelatih.', null);
      } else {
        var nowTs = formatTimestampWIB(new Date());

        if (existing) {
          invalidateCachePrestasi();
          var latest = getPrestasiById(idPrestasi);
          if (!latest || latest.idSiswa !== idSiswa) {
            if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], true);
            if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], true);
            responseOut = jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
          } else if (latest.statusVerifikasi === 'Terverifikasi') {
            if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], true);
            if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], true);
            responseOut = jsonResponse(false, 'forbidden', 'Prestasi yang sudah diverifikasi pelatih tidak dapat diubah lagi. Hubungi pelatih jika perlu revisi.', null);
          } else {
            var updates = {
              timestamp:        nowTs,
              namaSiswa:        currentSiswa.nama,
              namaTurnamen:     namaTurnamen,
              peringkat:        peringkat,
              kategori:         kategori,
              tanggalTurnamen:  tanggalTurnamen,
              statusVerifikasi: 'Menunggu'
            };

            if (uploadedSertifikat) {
              if (latest.fileIdSertifikat) oldFileIdsToTrash.push(latest.fileIdSertifikat);
              updates.linkSertifikat = uploadedSertifikat.url;
              updates.fileIdSertifikat = uploadedSertifikat.fileId;
            }
            if (uploadedSk) {
              if (latest.fileIdSkPrestasi) oldFileIdsToTrash.push(latest.fileIdSkPrestasi);
              updates.linkSkPrestasi = uploadedSk.url;
              updates.fileIdSkPrestasi = uploadedSk.fileId;
            }

            var updatedOk = updatePrestasiRow(idPrestasi, updates);
            if (!updatedOk) {
              if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], true);
              if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], true);
              responseOut = jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
            } else {
              SpreadsheetApp.flush();
              rowCommitted = true;
              // Antrekan file lama hanya setelah penulisan sheet terkonfirmasi commit.
              enqueueDriveTrash(oldFileIdsToTrash, true);
              var updatedRecord = getPrestasiById(idPrestasi);
              logInfo('parentSavePrestasi update: ' + idPrestasi + ' oleh ' + idSiswa);

              responseOut = jsonResponse(true, 'ok', 'Data dan dokumen prestasi berhasil diperbarui.', {
                prestasi: serializePrestasiForParent(updatedRecord)
              });
            }
          }
        } else {
          var newId = generatePrestasiId();
          while (getPrestasiById(newId)) {
            newId = generatePrestasiId();
          }

          var newRow = {
            idPrestasi:       newId,
            timestamp:        nowTs,
            idSiswa:          idSiswa,
            namaSiswa:        currentSiswa.nama,
            namaTurnamen:     namaTurnamen,
            peringkat:        peringkat,
            kategori:         kategori,
            tanggalTurnamen:  tanggalTurnamen,
            linkSertifikat:   uploadedSertifikat ? uploadedSertifikat.url : '',
            fileIdSertifikat: uploadedSertifikat ? uploadedSertifikat.fileId : '',
            linkSkPrestasi:   uploadedSk ? uploadedSk.url : '',
            fileIdSkPrestasi: uploadedSk ? uploadedSk.fileId : '',
            statusVerifikasi: 'Menunggu',
            catatanPelatih:   ''
          };

          appendPrestasiRow(newRow);
          SpreadsheetApp.flush();
          rowCommitted = true;
          logInfo('parentSavePrestasi baru: ' + newId + ' oleh ' + idSiswa);

          responseOut = jsonResponse(true, 'ok', 'Prestasi berhasil disimpan dan menunggu verifikasi pelatih.', {
            prestasi: serializePrestasiForParent(newRow)
          });
        }
      }
    }
  } catch (err) {
    // Hanya antrekan hapus file baru bila baris sheet belum ter-commit.
    if (!rowCommitted) {
      if (uploadedSertifikat) enqueueDriveTrash([uploadedSertifikat.fileId], hasLock);
      if (uploadedSk) enqueueDriveTrash([uploadedSk.fileId], hasLock);
    }
    logError('parentSavePrestasi error: ' + err.message);
    responseOut = jsonResponse(false, 'server_error', 'Gagal menyimpan prestasi. Coba lagi beberapa saat.', null);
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
 * Aksi: parentDeletePrestasi
 * Params: { idSiswa, pin, idPrestasi }
 */
function parentDeletePrestasi(body) {
  var idSiswa    = body.idSiswa;
  var pin        = body.pin;
  var idPrestasi = body.idPrestasi ? sanitizeText(body.idPrestasi, 40) : '';

  if (!idSiswa || !pin || !idPrestasi) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa, PIN, dan ID Prestasi wajib diisi.', null);
  }
  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;
  var deletedOk = false;
  var responseOut = null;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      responseOut = jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba lagi beberapa saat.', null);
    } else {
      invalidateCachePrestasi();
      var record = getPrestasiById(idPrestasi);
      if (!record || record.idSiswa !== idSiswa) {
        responseOut = jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
      } else if (record.statusVerifikasi === 'Terverifikasi') {
        responseOut = jsonResponse(false, 'forbidden', 'Prestasi yang sudah diverifikasi pelatih tidak dapat dihapus sendiri. Hubungi pelatih jika perlu perbaikan.', null);
      } else {
        var fileIdsToTrash = [];
        if (record.fileIdSertifikat) fileIdsToTrash.push(record.fileIdSertifikat);
        if (record.fileIdSkPrestasi) fileIdsToTrash.push(record.fileIdSkPrestasi);

        var deleted = deletePrestasiRow(idPrestasi);
        if (!deleted) {
          responseOut = jsonResponse(false, 'not_found', 'Data prestasi gagal dihapus.', null);
        } else {
          SpreadsheetApp.flush();
          deletedOk = true;
          // Antrekan file untuk dihapus hanya setelah baris sheet terkonfirmasi terhapus.
          enqueueDriveTrash(fileIdsToTrash, true);
          logInfo('parentDeletePrestasi: ' + idPrestasi + ' dihapus oleh ' + idSiswa);
        }
      }
    }
  } catch (err) {
    logError('parentDeletePrestasi error: ' + err.message);
    responseOut = jsonResponse(false, 'server_error', 'Gagal menghapus prestasi.', null);
  } finally {
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (flushErr) {}
      lock.releaseLock();
    }
  }

  if (deletedOk) {
    var drainResult = drainPendingDriveTrash();
    if (drainResult.remainingCount > 0) {
      return jsonResponse(true, 'ok_cleanup_pending', 'Catatan prestasi dihapus, pembersihan dokumen di Drive sedang dijadwalkan ulang.', {
        idPrestasi: idPrestasi,
        cleanupPending: true
      });
    }
    return jsonResponse(true, 'ok', 'Data prestasi berhasil dihapus.', {
      idPrestasi: idPrestasi
    });
  }

  return responseOut;
}

/**
 * Aksi pelatih: listPrestasi
 * Mengembalikan seluruh daftar prestasi siswa beserta ringkasan verifikasi.
 */
function listPrestasi(body) {
  try {
    var allPrestasi = getAllPrestasi();
    var allSiswa = getAllSiswa();
    var siswaMap = {};
    allSiswa.forEach(function(s) {
      siswaMap[s.idSiswa] = s;
    });

    var menunggu = 0;
    var terverifikasi = 0;

    var items = allPrestasi.map(function(p) {
      var s = siswaMap[p.idSiswa] || {};
      var status = p.statusVerifikasi === 'Terverifikasi' ? 'Terverifikasi' : 'Menunggu';
      if (status === 'Terverifikasi') terverifikasi++;
      else menunggu++;

      return {
        idPrestasi:       p.idPrestasi,
        revision:         computePrestasiRevision(p),
        timestamp:        p.timestamp,
        idSiswa:          p.idSiswa,
        namaSiswa:        s.nama || p.namaSiswa,
        panggilan:        s.panggilan || '',
        tingkatan:        s.tingkatan || '',
        sekolah:          s.sekolah || '',
        hasFoto:          Boolean(s.fotoFileId),
        fotoRev:          computeFotoRevision(s.fotoFileId),
        namaTurnamen:     p.namaTurnamen,
        peringkat:        p.peringkat,
        kategori:         p.kategori,
        tanggalTurnamen:  p.tanggalTurnamen,
        hasSertifikat:    Boolean(p.fileIdSertifikat),
        hasSkPrestasi:    Boolean(p.fileIdSkPrestasi),
        statusVerifikasi: status,
        catatanPelatih:   p.catatanPelatih || ''
      };
    });

    items.sort(function(a, b) {
      if (a.statusVerifikasi !== b.statusVerifikasi) {
        return a.statusVerifikasi === 'Menunggu' ? -1 : 1;
      }
      var keyA = a.tanggalTurnamen || a.timestamp || '';
      var keyB = b.tanggalTurnamen || b.timestamp || '';
      return keyB.localeCompare(keyA);
    });

    return jsonResponse(true, 'ok', 'Daftar prestasi berhasil dimuat.', {
      total:         items.length,
      menunggu:      menunggu,
      terverifikasi: terverifikasi,
      items:         items
    });
  } catch (err) {
    logError('listPrestasi error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memuat daftar prestasi.', null);
  }
}

/**
 * Aksi pelatih: verifyPrestasi
 * Params: { idPrestasi, expectedRevision, statusVerifikasi, catatanPelatih? }
 */
function verifyPrestasi(body, namaPelatih) {
  var idPrestasi = body.idPrestasi ? sanitizeText(body.idPrestasi, 40) : '';
  var expectedRevision = body.expectedRevision ? sanitizeText(body.expectedRevision, 32) : '';
  var statusVerifikasi = body.statusVerifikasi ? sanitizeText(body.statusVerifikasi, 20) : '';
  var catatanPelatih = body.catatanPelatih !== undefined ? sanitizeText(body.catatanPelatih, 200) : undefined;

  if (!idPrestasi) {
    return jsonResponse(false, 'invalid_input', 'ID Prestasi wajib diisi.', null);
  }
  if (!expectedRevision) {
    return jsonResponse(false, 'invalid_input', 'Revisi data prestasi wajib disertakan. Muat ulang daftar prestasi lalu coba lagi.', null);
  }
  if (PRESTASI_VALID_STATUS.indexOf(statusVerifikasi) === -1) {
    return jsonResponse(false, 'invalid_input', 'Status verifikasi harus Menunggu atau Terverifikasi.', null);
  }

  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      return jsonResponse(false, 'server_busy', 'Server sedang sibuk. Coba lagi beberapa saat.', null);
    }

    var existing = getPrestasiById(idPrestasi);
    if (!existing) {
      return jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
    }

    var currentRevision = computePrestasiRevision(existing);
    if (currentRevision !== expectedRevision) {
      return jsonResponse(false, 'conflict', 'Dokumen atau data prestasi baru saja diperbarui oleh wali murid. Muat ulang daftar prestasi untuk memeriksa versi terbaru.', null);
    }

    var updates = { statusVerifikasi: statusVerifikasi };
    if (catatanPelatih !== undefined) {
      updates.catatanPelatih = catatanPelatih;
    }

    updatePrestasiRow(idPrestasi, updates);
    var updated = getPrestasiById(idPrestasi);
    logInfo('verifyPrestasi: ' + idPrestasi + ' -> ' + statusVerifikasi + ' oleh ' + namaPelatih);

    return jsonResponse(true, 'ok', 'Status prestasi diperbarui menjadi ' + statusVerifikasi + '.', {
      prestasi: serializePrestasiForParent(updated),
      revision: computePrestasiRevision(updated)
    });
  } catch (err) {
    logError('verifyPrestasi error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memperbarui status prestasi.', null);
  } finally {
    if (hasLock) {
      try { SpreadsheetApp.flush(); } catch (flushErr) {}
      lock.releaseLock();
    }
  }
}

/**
 * Helper internal membaca dokumen prestasi privat dari Google Drive untuk dikirim lewat endpoint terautentikasi.
 */
function readPrivatePrestasiFilePayload(record, docType) {
  var fileId = docType === 'sertifikat' ? record.fileIdSertifikat : record.fileIdSkPrestasi;
  if (!fileId) {
    return jsonResponse(false, 'not_found', 'Dokumen belum diunggah.', null);
  }

  try {
    var file = DriveApp.getFileById(fileId);
    if (!file || file.isTrashed()) {
      return jsonResponse(false, 'not_found', 'File dokumen sudah tidak tersedia di penyimpanan.', null);
    }
    var blob = file.getBlob();
    var bytes = blob.getBytes();
    if (!bytes || bytes.length === 0) {
      return jsonResponse(false, 'not_found', 'Isi file dokumen kosong.', null);
    }
    if (bytes.length > PRESTASI_MAX_BYTES + (512 * 1024)) {
      return jsonResponse(false, 'invalid_input', 'Ukuran dokumen terlalu besar untuk ditampilkan langsung.', null);
    }
    var mimeType = String(blob.getContentType() || file.getMimeType() || 'application/octet-stream').toLowerCase();
    if (!PRESTASI_MIME_TO_EXT[mimeType]) {
      return jsonResponse(false, 'invalid_input', 'Format dokumen tidak didukung untuk pratinjau.', null);
    }

    return jsonResponse(true, 'ok', 'Dokumen berhasil dimuat.', {
      fileName: file.getName(),
      mimeType: mimeType,
      sizeBytes: bytes.length,
      base64: Utilities.base64Encode(bytes)
    });
  } catch (err) {
    logError('readPrivatePrestasiFilePayload error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal mengambil dokumen dari penyimpanan server.', null);
  }
}

/**
 * Aksi orang tua: parentGetPrestasiFile
 * Params: { idSiswa, pin, idPrestasi, docType: 'sertifikat' | 'skPrestasi' }
 */
function parentGetPrestasiFile(body) {
  var idSiswa    = body.idSiswa;
  var pin        = body.pin;
  var idPrestasi = body.idPrestasi ? sanitizeText(body.idPrestasi, 40) : '';
  var docType    = body.docType ? sanitizeText(body.docType, 20) : '';

  if (!idSiswa || !pin || !idPrestasi) {
    return jsonResponse(false, 'invalid_input', 'ID Siswa, PIN, dan ID Prestasi wajib diisi.', null);
  }
  if (docType !== 'sertifikat' && docType !== 'skPrestasi') {
    return jsonResponse(false, 'invalid_input', 'Jenis dokumen tidak valid.', null);
  }

  idSiswa = String(idSiswa).trim().toUpperCase();
  pin     = String(pin).trim();

  var authResult = verifyParent(idSiswa, pin);
  if (!authResult.ok) {
    return jsonResponse(false, authResult.code, authResult.message, null);
  }

  var record = getPrestasiById(idPrestasi);
  if (!record || record.idSiswa !== idSiswa) {
    return jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
  }

  return readPrivatePrestasiFilePayload(record, docType);
}

/**
 * Aksi pelatih: coachGetPrestasiFile
 * Params: { idPrestasi, docType: 'sertifikat' | 'skPrestasi' }
 */
function coachGetPrestasiFile(body) {
  var idPrestasi = body.idPrestasi ? sanitizeText(body.idPrestasi, 40) : '';
  var docType    = body.docType ? sanitizeText(body.docType, 20) : '';

  if (!idPrestasi) {
    return jsonResponse(false, 'invalid_input', 'ID Prestasi wajib diisi.', null);
  }
  if (docType !== 'sertifikat' && docType !== 'skPrestasi') {
    return jsonResponse(false, 'invalid_input', 'Jenis dokumen tidak valid.', null);
  }

  var record = getPrestasiById(idPrestasi);
  if (!record) {
    return jsonResponse(false, 'not_found', 'Data prestasi tidak ditemukan.', null);
  }

  return readPrivatePrestasiFilePayload(record, docType);
}
