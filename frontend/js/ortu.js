/**
 * ortu.js — Logika Portal Orang Tua & Siswa
 * Proyek: Absensi Silat Putra Setia Rawa Bebek
 *
 * M5: Login ID + PIN, Riwayat Kehadiran, Persentase Kehadiran.
 * ATURAN KEAMANAN: Bebas dari segala bentuk nominal uang!
 */

const API_URL = 'https://script.google.com/macros/s/AKfycbzEJ0Gg3sbDU4YRk-nqwWPDab5-IAVYp-QddwFpUPRt8fOpmdrYN--B0VouKemwnGGEJw/exec';

// State
let parentAuth = {
  idSiswa: localStorage.getItem('parent_id_siswa') || null,
  pin: localStorage.getItem('parent_pin') || null
};
let cachedParentData = null;
let currentParentFilter = 'semua';

// DOM Elements
const loginParentSection = document.getElementById('loginParentSection');
const portalParentSection = document.getElementById('portalParentSection');
const formParentLogin = document.getElementById('formParentLogin');
const inputStudentId = document.getElementById('inputStudentId');
const inputStudentPin = document.getElementById('inputStudentPin');
const checkRememberMe = document.getElementById('checkRememberMe');
const btnSubmitParentLogin = document.getElementById('btnSubmitParentLogin');
const loginParentAlert = document.getElementById('loginParentAlert');

const parentHeaderProfile = document.getElementById('parentHeaderProfile');
const headerStudentName = document.getElementById('headerStudentName');
const btnLogoutParent = document.getElementById('btnLogoutParent');
const btnRefreshParent = document.getElementById('btnRefreshParent');

const displayChildName = document.getElementById('displayChildName');
const displayChildMeta = document.getElementById('displayChildMeta');
const bannerNonaktif = document.getElementById('bannerNonaktif');
const textPesanNonaktif = document.getElementById('textPesanNonaktif');
const activeStudentContent = document.getElementById('activeStudentContent');

const displayPercentText = document.getElementById('displayPercentText');
const displayHadirRatio = document.getElementById('displayHadirRatio');
const progressFillBar = document.getElementById('progressFillBar');
const statHadirUmum = document.getElementById('statHadirUmum');
const statHadirKhusus = document.getElementById('statHadirKhusus');
const parentUnpaidNotice = document.getElementById('parentUnpaidNotice');
const parentUnpaidNoticeText = document.getElementById('parentUnpaidNoticeText');
const totalRiwayatCount = document.getElementById('totalRiwayatCount');
const parentSessionList = document.getElementById('parentSessionList');
const parentFilterBtns = document.querySelectorAll('[data-parent-filter]');

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTanggalIndo(ymd) {
  if (!ymd) return '-';
  const parts = String(ymd).split('-');
  if (parts.length < 3) return ymd;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const dateObj = new Date(y, m, d);
  if (isNaN(dateObj.getTime())) return ymd;
  const hariArr = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const bulanArr = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return `${hariArr[dateObj.getDay()]}, ${d} ${bulanArr[m]} ${y}`;
}

function formatNamaLatihan(jenis) {
  const j = String(jenis || '').toLowerCase();
  if (j === 'khusus') return 'Latihan Khusus TC / Tanding';
  if (j === 'ujian') return 'Ujian Kenaikan Tingkat';
  return 'Latihan Reguler Sabtu Malam';
}

// ─────────────────────────────────────────────
// Inisialisasi
// ─────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  if (parentAuth.idSiswa && parentAuth.pin) {
    loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false);
  } else {
    showParentLogin();
  }

  formParentLogin.addEventListener('submit', handleParentLogin);
  btnLogoutParent.addEventListener('click', handleParentLogout);

  if (btnRefreshParent) {
    btnRefreshParent.addEventListener('click', async () => {
      if (!parentAuth.idSiswa || !parentAuth.pin) return;
      btnRefreshParent.disabled = true;
      btnRefreshParent.textContent = 'Memperbarui...';
      try {
        await loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false);
      } finally {
        btnRefreshParent.disabled = false;
        btnRefreshParent.textContent = '🔄 Perbarui Data Terbaru';
      }
    });
  }

  parentFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      currentParentFilter = btn.dataset.parentFilter || 'semua';
      parentFilterBtns.forEach(b => b.classList.toggle('active', b === btn));
      renderParentHistory();
    });
  });
});

// ─────────────────────────────────────────────
// Auth / Login
// ─────────────────────────────────────────────

function showParentLogin() {
  loginParentSection.classList.remove('hidden');
  portalParentSection.classList.add('hidden');
  parentHeaderProfile.classList.add('hidden');
  inputStudentPin.value = '';
}

async function handleParentLogin(e) {
  e.preventDefault();
  const idSiswa = inputStudentId.value.trim().toUpperCase();
  const pin = inputStudentPin.value.trim();
  const remember = checkRememberMe.checked;

  loginParentAlert.style.display = 'none';
  btnSubmitParentLogin.disabled = true;
  btnSubmitParentLogin.innerHTML = '<span class="spinner"></span> Memeriksa data...';

  try {
    await loadParentPortal(idSiswa, pin, remember);
  } finally {
    btnSubmitParentLogin.disabled = false;
    btnSubmitParentLogin.innerHTML = '<span>Lihat Catatan Latihan Anak</span>';
  }
}

function handleParentLogout() {
  if (confirm('Keluar dari Portal Wali Murid?')) {
    localStorage.removeItem('parent_id_siswa');
    localStorage.removeItem('parent_pin');
    parentAuth.idSiswa = null;
    parentAuth.pin = null;
    cachedParentData = null;
    showParentLogin();
  }
}

// ─────────────────────────────────────────────
// Muat Data Portal
// ─────────────────────────────────────────────

async function loadParentPortal(idSiswa, pin, saveToStorage = false) {
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'parentView',
        idSiswa: idSiswa,
        pin: pin
      })
    });

    const res = await response.json();

    if (res.ok && res.data) {
      if (saveToStorage) {
        localStorage.setItem('parent_id_siswa', idSiswa);
        localStorage.setItem('parent_pin', pin);
      }
      parentAuth.idSiswa = idSiswa;
      parentAuth.pin = pin;

      renderParentPortal(res.data);
    } else {
      loginParentAlert.className = 'feedback-card feedback-danger';
      loginParentAlert.textContent = res.message || 'ID atau PIN salah.';
      loginParentAlert.style.display = 'block';
      showParentLogin();
    }
  } catch (err) {
    loginParentAlert.className = 'feedback-card feedback-danger';
    loginParentAlert.textContent = 'Gagal menghubungi server. Periksa koneksi internet Anda.';
    loginParentAlert.style.display = 'block';
    showParentLogin();
  }
}

// ─────────────────────────────────────────────
// Render Tampilan Dashboard
// ─────────────────────────────────────────────

function renderParentPortal(data) {
  cachedParentData = data;
  loginParentSection.classList.add('hidden');
  portalParentSection.classList.remove('hidden');
  parentHeaderProfile.classList.remove('hidden');

  const s = data.siswa;
  headerStudentName.textContent = s.panggilan || s.nama;
  displayChildName.textContent = s.nama + (s.panggilan ? ` (${s.panggilan})` : '');
  displayChildMeta.textContent = `ID: ${s.idSiswa} ${s.tingkatan ? '• Tingkat ' + s.tingkatan : ''} • Status: ${s.status}`;

  // Jika Siswa Nonaktif
  if (data.isNonaktif) {
    bannerNonaktif.style.display = 'block';
    textPesanNonaktif.textContent = data.pesan || 'Status keanggotaan ananda saat ini Nonaktif. Silakan hubungi pelatih untuk informasi lebih lanjut.';
    activeStudentContent.style.display = 'none';
    return;
  }

  bannerNonaktif.style.display = 'none';
  activeStudentContent.style.display = 'block';

  // Statistik Kehadiran
  const stat = data.statistik;
  const totalUmum = stat.totalSesiUmum || 0;
  if (totalUmum > 0) {
    const percent = stat.kehadiranUmumPersen || 0;
    displayPercentText.textContent = `${percent}%`;
    displayHadirRatio.textContent = `${stat.hadirUmum} dari ${totalUmum} sesi`;
    progressFillBar.style.width = `${percent}%`;
  } else {
    displayPercentText.textContent = '-';
    displayHadirRatio.textContent = 'Belum ada jadwal latihan reguler';
    progressFillBar.style.width = '0%';
  }

  statHadirUmum.textContent = `${stat.hadirUmum} Kali`;
  statHadirKhusus.textContent = `${stat.hadirKhusus} Kali`;

  // Pemberitahuan Kas Belum Lunas (Tanpa Nominal Uang)
  const list = data.riwayat || [];
  const unpaidCount = list.filter(item => item.statusBayar === 'Belum').length;
  if (parentUnpaidNotice && parentUnpaidNoticeText) {
    if (unpaidCount > 0) {
      parentUnpaidNotice.style.display = 'block';
      parentUnpaidNoticeText.textContent = `Ada ${unpaidCount} sesi latihan dengan status kas Belum Lunas. Pembayaran dapat diserahkan langsung kepada pelatih saat latihan berikutnya.`;
    } else {
      parentUnpaidNotice.style.display = 'none';
    }
  }

  renderParentHistory();
}

function renderParentHistory() {
  const list = (cachedParentData && cachedParentData.riwayat) || [];
  const filtered = list.filter(item => {
    if (currentParentFilter === 'hadir') return item.statusHadir === 'Hadir';
    if (currentParentFilter === 'belum') return item.statusBayar === 'Belum';
    return true;
  });

  totalRiwayatCount.textContent = `${filtered.length} dari ${list.length} Sesi`;

  if (list.length === 0) {
    parentSessionList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 16px 0;">Belum ada riwayat sesi latihan.</p>';
    return;
  }

  if (filtered.length === 0) {
    const emptyMsg = currentParentFilter === 'belum'
      ? 'Alhamdulillah, semua kas latihan ananda sudah lunas!'
      : 'Belum ada catatan kehadiran pada kategori ini.';
    parentSessionList.innerHTML = `<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 16px 0;">${emptyMsg}</p>`;
    return;
  }

  parentSessionList.innerHTML = '';
  filtered.forEach(item => {
    const el = document.createElement('div');
    el.className = 'parent-session-item';

    let hadirBadge = '';
    if (item.statusHadir === 'Hadir') {
      hadirBadge = '<span class="badge-paid" style="font-size: 0.75rem;">Hadir ✓</span>';
    } else if (item.statusHadir === 'Izin') {
      hadirBadge = '<span class="badge-izin" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 700;">Izin</span>';
    } else if (item.statusHadir === 'Sakit') {
      hadirBadge = '<span class="badge-sakit" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 700;">Sakit</span>';
    } else {
      hadirBadge = '<span class="badge-absent" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 600;">Tidak Hadir</span>';
    }

    let bayarBadge = '';
    if (item.statusBayar === 'Lunas') {
      bayarBadge = '<span class="badge-paid" style="font-size: 0.72rem; padding: 2px 7px;">Kas: Lunas ✓</span>';
    } else if (item.statusBayar === 'Belum') {
      bayarBadge = '<span class="badge-unpaid" style="font-size: 0.72rem; padding: 2px 7px;">Kas: Belum Lunas</span>';
    }

    const isKhusus = item.jenis === 'Khusus';
    const badgeCls = isKhusus ? 'badge-khusus' : 'badge-umum';

    el.innerHTML = `
      <div>
        <div style="font-weight: 800; font-size: 0.9rem; color: var(--text);">
          ${escapeHtml(formatNamaLatihan(item.jenis))}
        </div>
        <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <span>📅 ${escapeHtml(formatTanggalIndo(item.tanggal))}</span>
          <span class="session-badge ${badgeCls}" style="font-size: 0.68rem; padding: 1px 6px;">${escapeHtml(item.jenis)}</span>
        </div>
      </div>
      <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;">
        ${hadirBadge}
        ${bayarBadge}
      </div>
    `;
    parentSessionList.appendChild(el);
  });
}

