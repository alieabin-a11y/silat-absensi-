/**
 * parent.gs - Portal Wali Murid (kehadiran, biodata anak, tanpa field uang)
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 *
 * Aturan keamanan:
 * - Semua aksi wajib memverifikasi ID_Siswa + PIN lewat verifyParent (rate limit 5x/15 menit).
 * - Respons dilarang memuat nominal uang (tarif, jumlahDibayar, pendapatan, piutang) maupun PIN.
 * - Orang tua hanya boleh mengubah kolom biodata yang diizinkan; ID, Tingkatan, Tgl_Gabung, dan Status dikunci.
 */

var VALID_JENIS_KELAMIN = ['Laki-laki', 'Perempuan'];

/**
 * Bangun objek profil siswa yang aman dikirim ke Portal Wali Murid (tanpa PIN dan tanpa uang).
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
    updatedAt:    siswa.updatedAt || ''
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
        // Jangan kirim catatan bebas pelatih (keterangan) agar nominal uang tidak bocor ke portal orang tua.
        riwayat.push({
          idSesi:      s.idSesi,
          tanggal:     tgl,
          jenis:       s.jenis,
          statusHadir: rec ? rec.statusHadir : 'Tidak tercatat',
          statusBayar: rec ? rec.statusBayar : '-',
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
