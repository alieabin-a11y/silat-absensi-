/**
 * revenue.gs — Logika pembayaran dan pendapatan
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 */

/**
 * Aksi: markPaid
 * Params: { idSesi, idSiswa, jumlah?, mode?, metode? }
 * mode: 'full' (default jika jumlah kosong) | 'add' (tambah cicilan) | 'set' (koreksi total dibayar)
 *
 * Kolom H (Status_Bayar) tetap menggunakan 'Lunas' atau 'Belum' agar validasi & rumus sheet aman.
 * Status turunan paymentState ('Lunas' | 'Sebagian' | 'Belum') dikirim di respons API.
 */
function markPaid(body, namaPelatih) {
  var idSesi  = body.idSesi;
  var idSiswa = body.idSiswa;

  if (!idSesi || !idSiswa) {
    return jsonResponse(false, 'invalid_input', 'ID Sesi dan ID Siswa wajib diisi.', null);
  }
  idSesi = String(idSesi).trim();
  idSiswa = String(idSiswa).trim();

  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      return jsonResponse(false, 'server_busy', 'Server sibuk, coba beberapa saat lagi.', null);
    }

    var rawReqId = body.clientRequestId ? String(body.clientRequestId).trim() : '';
    var idemCacheKey = /^[A-Za-z0-9_-]{8,64}$/.test(rawReqId) ? ('MARKPAID_IDEM_' + rawReqId) : '';
    if (idemCacheKey) {
      try {
        var cachedResultRaw = CacheService.getScriptCache().get(idemCacheKey);
        if (cachedResultRaw) {
          var cachedResult = JSON.parse(cachedResultRaw);
          if (cachedResult && cachedResult.data && cachedResult.data.idSesi === idSesi && cachedResult.data.idSiswa === idSiswa) {
            return jsonResponse(true, 'ok', cachedResult.message || 'Pembayaran sudah tercatat.', cachedResult.data);
          }
        }
      } catch (e) {}
    }

    var rowInfo = findAbsensiRow(idSesi, idSiswa);
    if (!rowInfo.found) {
      return jsonResponse(false, 'not_found', 'Data kehadiran siswa belum tercatat di sesi ini.', null);
    }

    var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
    var rowIndex = rowInfo.rowIndex;

    // Baca data baris saat ini (kolom F=Status_Hadir, G=Tarif, H=Status_Bayar, I=Jumlah_Dibayar)
    var currentData = sheet.getRange(rowIndex, 6, 1, 4).getValues()[0];
    var statusHadir = String(currentData[0] || '').trim();
    var tarifSesi = Number(currentData[1]) || 0;
    var existingPaid = Number(currentData[3]) || 0;

    if (statusHadir !== 'Hadir') {
      return jsonResponse(false, 'invalid_state', 'Pembayaran hanya dapat dicatat untuk siswa berstatus Hadir.', null);
    }

    var metode = body.metode || 'Tunai';
    var hasAmount = body.jumlah !== undefined && body.jumlah !== null && body.jumlah !== '';
    var rawMode = String(body.mode || '').trim().toLowerCase();
    var mode = ['full', 'add', 'set'].indexOf(rawMode) !== -1
      ? rawMode
      : (hasAmount ? 'set' : 'full');

    var totalPaid = tarifSesi;

    if (mode === 'full') {
      totalPaid = tarifSesi;
    } else {
      if (tarifSesi <= 0) {
        return jsonResponse(false, 'invalid_input', 'Sesi ini bertarif Rp0 (gratis), tidak memerlukan cicilan.', null);
      }
      var inputAmount = Number(body.jumlah);
      if (!isFinite(inputAmount) || isNaN(inputAmount)) {
        return jsonResponse(false, 'invalid_input', 'Nominal pembayaran harus berupa angka yang valid.', null);
      }
      inputAmount = Math.round(inputAmount);

      if (mode === 'add') {
        var sisaSebelum = Math.max(0, tarifSesi - existingPaid);
        if (sisaSebelum <= 0) {
          return jsonResponse(false, 'already_paid', 'Tagihan sesi ini sudah lunas.', null);
        }
        if (inputAmount <= 0) {
          return jsonResponse(false, 'invalid_input', 'Nominal cicilan harus lebih besar dari Rp0.', null);
        }
        if (inputAmount > sisaSebelum) {
          return jsonResponse(false, 'invalid_input', 'Nominal melebihi sisa tagihan (Rp' + sisaSebelum + ').', null);
        }
        totalPaid = existingPaid + inputAmount;
      } else {
        if (inputAmount < 0 || inputAmount > tarifSesi) {
          return jsonResponse(false, 'invalid_input', 'Total dibayar harus antara Rp0 sampai Rp' + tarifSesi + '.', null);
        }
        totalPaid = inputAmount;
      }
    }

    // Kolom sheet tetap 'Lunas' atau 'Belum' (100% kompatibel validasi & rumus sheet)
    var statusBayar = (tarifSesi > 0 && totalPaid >= tarifSesi) ? 'Lunas' : 'Belum';
    var paymentState = computePaymentState('Hadir', statusBayar, tarifSesi, totalPaid);
    var sisa = Math.max(0, tarifSesi - totalPaid);
    var tglBayar = totalPaid > 0 ? todayWIB() : '';

    updateAbsensiRow(rowIndex, {
      statusBayar:   statusBayar,
      jumlahDibayar: totalPaid,
      metode:        totalPaid > 0 ? metode : '',
      tglBayar:      tglBayar
    });

    logInfo('markPaid (' + mode + ') oleh ' + namaPelatih + ': ' + idSiswa + ' di ' + idSesi + ' -> ' + paymentState + ' Rp' + totalPaid + '/' + tarifSesi);

    var msgText = paymentState === 'Lunas'
      ? 'Pembayaran lunas (Rp' + totalPaid + ').'
      : (paymentState === 'Sebagian'
          ? 'Cicilan tersimpan (Rp' + totalPaid + ' / Rp' + tarifSesi + ', kurang Rp' + sisa + ').'
          : 'Status bayar diubah menjadi Belum.');

    var responseData = {
      idSesi:        idSesi,
      idSiswa:       idSiswa,
      tarif:         tarifSesi,
      statusBayar:   statusBayar,
      paymentState:  paymentState,
      jumlahDibayar: totalPaid,
      sisa:          sisa,
      metode:        totalPaid > 0 ? metode : '',
      tglBayar:      tglBayar
    };

    if (idemCacheKey) {
      try {
        CacheService.getScriptCache().put(idemCacheKey, JSON.stringify({
          message: msgText,
          data: responseData
        }), 600);
      } catch (e) {}
    }

    return jsonResponse(true, 'ok', msgText, responseData);

  } catch (err) {
    logError('markPaid error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memperbarui status bayar: ' + err.message, null);
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

/**
 * Aksi: bulkMarkPaid
 * Params: { idSiswa, sesiList?, metode? }
 *
 * Melunasi semua tunggakan (atau daftar idSesi spesifik) milik seorang siswa sekaligus dalam 1 lock atomik.
 */
function bulkMarkPaid(body, namaPelatih) {
  var idSiswa = body.idSiswa;
  if (!idSiswa || typeof idSiswa !== 'string') {
    return jsonResponse(false, 'invalid_input', 'ID Siswa wajib diisi.', null);
  }
  idSiswa = idSiswa.trim();

  var targetSesiList = Array.isArray(body.sesiList) ? body.sesiList : null;
  var metode = body.metode || 'Tunai';

  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      return jsonResponse(false, 'server_busy', 'Server sibuk, coba beberapa saat lagi.', null);
    }

    var sheet = getSpreadsheet().getSheetByName(SHEET_ABSENSI);
    var lastRow = getLastDataRow(sheet, 'A');
    if (lastRow === 0) {
      return jsonResponse(true, 'ok', 'Tidak ada data absensi untuk dilunasi.', { updatedCount: 0, updatedSessions: [] });
    }

    var allSesi = getAllSesi();
    var sesiMap = {};
    allSesi.forEach(function(sesi) {
      sesiMap[sesi.idSesi] = sesi;
    });

    // Baca kolom B..I (idSesi, idSiswa, nama, jenis, statusHadir, tarif, statusBayar, jumlahDibayar)
    var data = sheet.getRange(2, 2, lastRow, 8).getValues();
    var tglBayar = todayWIB();
    var updatedSessions = [];
    var wroteAny = false;

    for (var i = 0; i < data.length; i++) {
      var rowIdSesi = String(data[i][0]).trim();
      var rowIdSiswa = String(data[i][1]).trim();
      var rowJenis = String(data[i][3]).trim();
      var rowStatusHadir = String(data[i][4]).trim();
      var rowTarif = Number(data[i][5]) || 0;
      var rowStatusBayar = String(data[i][6]).trim();
      var rowDibayar = Number(data[i][7]) || 0;
      var linkedSesi = sesiMap[rowIdSesi] || {};

      if (isKhususJenis(rowJenis) || isKhususJenis(linkedSesi.jenis)) continue;
      if (rowIdSiswa !== idSiswa) continue;
      if (targetSesiList && targetSesiList.indexOf(rowIdSesi) === -1) continue;

      if (rowStatusHadir === 'Hadir' && rowStatusBayar !== 'Lunas' && rowTarif > rowDibayar) {
        var rowIndex = i + 2;
        wroteAny = true;
        updateAbsensiRow(rowIndex, {
          statusBayar:   'Lunas',
          jumlahDibayar: rowTarif,
          metode:        metode,
          tglBayar:      tglBayar
        }, true);
        updatedSessions.push({
          idSesi:        rowIdSesi,
          statusBayar:   'Lunas',
          paymentState:  'Lunas',
          jumlahDibayar: rowTarif,
          sisa:          0,
          metode:        metode,
          tglBayar:      tglBayar
        });
      }
    }

    logInfo('bulkMarkPaid sukses oleh ' + namaPelatih + ': ' + idSiswa + ' (' + updatedSessions.length + ' sesi)');

    return jsonResponse(true, 'ok', updatedSessions.length + ' sesi berhasil dilunasi.', {
      idSiswa: idSiswa,
      updatedCount: updatedSessions.length,
      updatedSessions: updatedSessions
    });
  } catch (err) {
    logError('bulkMarkPaid error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memproses pelunasan massal: ' + err.message, null);
  } finally {
    if (wroteAny) {
      invalidateCacheAbsensi();
    }
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

// ─────────────────────────────────────────────
// M4: revenueMonth — Ringkasan bulanan & per sesi
// ─────────────────────────────────────────────

/**
 * Aksi: revenueMonth
 * Params: { bulan? }  // format YYYY-MM, contoh: "2026-11". Default bulan ini.
 *
 * Menghitung pendapatan bulanan (Umum, Khusus, Total) dan tabel per sesi.
 * Aturan PRD 6.5 & Uji Silang Ringkasan:
 * - Jumlah_Sesi HANYA menghitung sesi yang berstatus 'Terlaksana'.
 * - Bulan mengikuti Tanggal_Efektif (Tanggal_Aktual jika digeser).
 * - Total_Hadir: jumlah Hadir di sesi bulan tersebut.
 * - Seharusnya: total tarif siswa Hadir.
 * - Diterima: total uang yang sudah dibayar.
 * - Piutang: Seharusnya - Diterima.
 */
function getRevenueMonth(body) {
  var bulan = body.bulan;
  if (!bulan || typeof bulan !== 'string') {
    bulan = todayWIB().substring(0, 7);
  }
  bulan = bulan.trim();

  // Validasi format YYYY-MM
  if (!/^\d{4}-\d{2}$/.test(bulan)) {
    return jsonResponse(false, 'invalid_input', 'Format bulan harus YYYY-MM (contoh: 2026-11).', null);
  }

  try {
    var allSesi = getAllSesi();
    var allAbsensi = getAllAbsensi();

    // Saring sesi bulan ini dan abaikan arsip Latihan Khusus
    var sesiBulanIni = allSesi.filter(function(s) {
      if (isKhususJenis(s.jenis)) return false;
      var tgl = s.tglEfektif || s.tglRencana;
      return tgl && tgl.substring(0, 7) === bulan;
    });

    sesiBulanIni.sort(function(a, b) {
      var tglA = a.tglEfektif || a.tglRencana;
      var tglB = b.tglEfektif || b.tglRencana;
      return tglA.localeCompare(tglB);
    });

    var perSesi = [];
    var summary = {
      umum:     { jumlahSesi: 0, totalHadir: 0, seharusnya: 0, diterima: 0, piutang: 0 },
      tambahan: { jumlahSesi: 0, totalHadir: 0, seharusnya: 0, diterima: 0, piutang: 0 },
      ujian:    { jumlahSesi: 0, totalHadir: 0, seharusnya: 0, diterima: 0, piutang: 0 },
      total:    { jumlahSesi: 0, totalHadir: 0, seharusnya: 0, diterima: 0, piutang: 0 }
    };

    // Kelompokkan absensi per sesi dalam 1 pass O(A)
    var absensiBySesi = {};
    allAbsensi.forEach(function(a) {
      if (isKhususJenis(a.jenis) || !a.idSesi) return;
      if (!absensiBySesi[a.idSesi]) absensiBySesi[a.idSesi] = [];
      absensiBySesi[a.idSesi].push(a);
    });

    sesiBulanIni.forEach(function(s) {
      var absensiSesi = absensiBySesi[s.idSesi] || [];

      var hadirCount = 0;
      var seharusnya = 0;
      var diterima = 0;

      absensiSesi.forEach(function(a) {
        if (a.statusHadir === 'Hadir') {
          hadirCount++;
          seharusnya += Number(a.tarif) || 0;
        }
        diterima += Number(a.jumlahDibayar) || 0;
      });

      var piutang = Math.max(0, seharusnya - diterima);
      var isTerlaksana = s.statusSesi === 'Terlaksana';

      var sesiItem = {
        idSesi:      s.idSesi,
        tanggal:     s.tglEfektif || s.tglRencana,
        jenis:       s.jenis,
        keterangan:  s.keterangan || '',
        statusSesi:  s.statusSesi,
        jumlahHadir: hadirCount,
        seharusnya:  seharusnya,
        diterima:    diterima,
        piutang:     piutang
      };
      perSesi.push(sesiItem);

      var jenisLower = String(s.jenis || '').toLowerCase();
      var target = jenisLower === 'tambahan'
        ? summary.tambahan
        : (jenisLower === 'ujian' ? summary.ujian : summary.umum);

      if (isTerlaksana) {
        target.jumlahSesi += 1;
        summary.total.jumlahSesi += 1;
      }
      target.totalHadir += hadirCount;
      target.seharusnya += seharusnya;
      target.diterima   += diterima;
      target.piutang    += piutang;

      summary.total.totalHadir += hadirCount;
      summary.total.seharusnya += seharusnya;
      summary.total.diterima   += diterima;
      summary.total.piutang    += piutang;
    });

    return jsonResponse(true, 'ok', 'Ringkasan pendapatan berhasil dimuat.', {
      bulan:     bulan,
      ringkasan: summary,
      perSesi:   perSesi
    });

  } catch (err) {
    logError('getRevenueMonth error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memuat pendapatan: ' + err.message, null);
  }
}

// ─────────────────────────────────────────────
// M4: debtors — Daftar tunggakan siswa
// ─────────────────────────────────────────────

/**
 * Aksi: debtors
 * Mengembalikan daftar siswa yang memiliki tunggakan (hadir tapi belum lunas).
 * Bisa diurutkan di frontend, dan dapat ditandai lunas per sesi.
 */
function getDebtors(body) {
  try {
    var allAbsensi = getAllAbsensi();
    var allSiswa = getAllSiswa();
    var allSesi = getAllSesi();

    var siswaMap = {};
    allSiswa.forEach(function(s) {
      siswaMap[s.idSiswa] = s;
    });

    var sesiMap = {};
    allSesi.forEach(function(sesi) {
      sesiMap[sesi.idSesi] = sesi;
    });

    // Kumpulkan tunggakan per siswa
    var debtorsMap = {};

    allAbsensi.forEach(function(a) {
      var sesiInfo = sesiMap[a.idSesi] || {};
      if (isKhususJenis(a.jenis) || isKhususJenis(sesiInfo.jenis)) return;

      // Tunggakan: hadir, tarif > 0, dan jumlah dibayar < tarif
      var tarif = Number(a.tarif) || 0;
      var dibayar = Number(a.jumlahDibayar) || 0;
      var sisa = tarif - dibayar;

      if (a.statusHadir === 'Hadir' && a.statusBayar !== 'Lunas' && sisa > 0) {
        var id = a.idSiswa;
        if (!debtorsMap[id]) {
          var sInfo = siswaMap[id] || {};
          debtorsMap[id] = {
            idSiswa:        id,
            nama:           sInfo.nama || a.nama,
            panggilan:      sInfo.panggilan || '',
            tingkatan:      sInfo.tingkatan || '',
            noHpWali:       sInfo.noHpWali || '',
            jumlahSesi:     0,
            totalTunggakan: 0,
            sesiList:       []
          };
        }

        debtorsMap[id].jumlahSesi += 1;
        debtorsMap[id].totalTunggakan += sisa;
        debtorsMap[id].sesiList.push({
          idSesi:        a.idSesi,
          tanggal:       sesiInfo.tglEfektif || sesiInfo.tglRencana || a.timestamp,
          jenis:         a.jenis,
          keterangan:    sesiInfo.keterangan || '',
          tarif:         tarif,
          jumlahDibayar: dibayar,
          sisa:          sisa,
          paymentState:  dibayar > 0 ? 'Sebagian' : 'Belum'
        });
      }
    });

    var debtorsList = Object.keys(debtorsMap).map(function(k) {
      return debtorsMap[k];
    });

    // Default urutkan dari tunggakan terbesar
    debtorsList.sort(function(a, b) {
      return b.totalTunggakan - a.totalTunggakan;
    });

    var totalSemuaTunggakan = debtorsList.reduce(function(acc, d) {
      return acc + d.totalTunggakan;
    }, 0);

    return jsonResponse(true, 'ok', 'Daftar tunggakan berhasil dimuat.', {
      totalSiswa:     debtorsList.length,
      totalTunggakan: totalSemuaTunggakan,
      debtors:        debtorsList
    });

  } catch (err) {
    logError('getDebtors error: ' + err.message);
    return jsonResponse(false, 'server_error', 'Gagal memuat daftar tunggakan: ' + err.message, null);
  }
}
