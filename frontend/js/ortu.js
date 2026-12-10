/**
 * ortu.js — Logika Portal Wali Murid PS. RaBek (Putra Setia Rawa Bebek)
 *
 * Login ID + PIN, Riwayat Kehadiran, Persentase Kehadiran.
 * ATURAN KEAMANAN: Bebas dari segala bentuk nominal uang!
 */

// API_URL, COACH_WA_PHONE, dan helper format tersedia dari common.js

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
const waHelpLink = document.getElementById('waHelpLink');

// Inisialisasi

document.addEventListener('DOMContentLoaded', () => {
  if (typeof initOfflineBanner === 'function') initOfflineBanner();
  if (typeof initPasswordToggles === 'function') initPasswordToggles();

  if (waHelpLink && typeof COACH_WA_PHONE === 'string' && COACH_WA_PHONE.trim()) {
    const waDigits = formatWaPhone(COACH_WA_PHONE);
    if (waDigits) {
      const msg = "Assalamu'alaikum Pelatih Putra Setia Rawa Bebek, saya wali murid ingin menanyakan ID dan PIN untuk memantau absensi ananda.";
      waHelpLink.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
    }
  }

  if (parentAuth.idSiswa && parentAuth.pin) {
    loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false);
  } else {
    showParentLogin();
  }

  formParentLogin.addEventListener('submit', handleParentLogin);
  btnLogoutParent.addEventListener('click', handleParentLogout);

  if (btnRefreshParent) {
    const refreshIcon = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>';
    btnRefreshParent.addEventListener('click', async () => {
      if (!parentAuth.idSiswa || !parentAuth.pin) return;
      btnRefreshParent.disabled = true;
      btnRefreshParent.textContent = 'Memperbarui...';
      if (parentSessionList && typeof renderSkeletonRows === 'function') {
        parentSessionList.innerHTML = renderSkeletonRows(3);
      }
      try {
        await loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false);
      } finally {
        btnRefreshParent.disabled = false;
        btnRefreshParent.innerHTML = `${refreshIcon}<span>Perbarui Data Terbaru</span>`;
      }
    });
  }

  parentFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      currentParentFilter = btn.dataset.parentFilter || 'semua';
      parentFilterBtns.forEach(b => {
        const isSelected = b === btn;
        b.classList.toggle('active', isSelected);
        b.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      });
      renderParentHistory();
    });
  });
});

// Auth / Login

function showParentLogin(clearPin = false) {
  loginParentSection.classList.remove('hidden');
  portalParentSection.classList.add('hidden');
  parentHeaderProfile.classList.add('hidden');
  if (clearPin && inputStudentPin) {
    inputStudentPin.value = '';
  }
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

async function handleParentLogout() {
  const agreed = await openConfirmModal({
    title: 'Keluar Portal Wali Murid',
    message: 'Apakah Anda ingin keluar dari Portal Wali Murid PS. RaBek?',
    confirmText: 'Ya, Keluar',
    cancelText: 'Tetap Masuk',
    variant: 'danger'
  });
  if (agreed) {
    localStorage.removeItem('parent_id_siswa');
    localStorage.removeItem('parent_pin');
    parentAuth.idSiswa = null;
    parentAuth.pin = null;
    cachedParentData = null;
    showParentLogin(true);
  }
}

// Muat Data Portal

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
      showParentLogin(true);
      if (inputStudentPin) inputStudentPin.focus();
    }
  } catch (err) {
    loginParentAlert.className = 'feedback-card feedback-danger';
    loginParentAlert.textContent = 'Gagal menghubungi server. Periksa koneksi internet Anda lalu coba lagi.';
    loginParentAlert.style.display = 'block';
    showParentLogin(false);
  }
}

// Render Tampilan Dashboard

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
      hadirBadge = '<span class="badge-paid" style="font-size: 0.75rem;">Hadir</span>';
    } else if (item.statusHadir === 'Izin') {
      hadirBadge = '<span class="badge-izin" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 700;">Izin</span>';
    } else if (item.statusHadir === 'Sakit') {
      hadirBadge = '<span class="badge-sakit" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 700;">Sakit</span>';
    } else {
      hadirBadge = '<span class="badge-absent" style="font-size: 0.75rem; padding: 3px 8px; border-radius: 20px; font-weight: 600;">Tidak Hadir</span>';
    }

    let bayarBadge = '';
    if (item.statusBayar === 'Lunas') {
      bayarBadge = '<span class="badge-paid" style="font-size: 0.72rem; padding: 2px 7px;">Kas: Lunas</span>';
    } else if (item.statusBayar === 'Belum') {
      bayarBadge = '<span class="badge-unpaid" style="font-size: 0.72rem; padding: 2px 7px;">Kas: Belum Lunas</span>';
    }

    const isKhusus = item.jenis === 'Khusus';
    const badgeCls = isKhusus ? 'badge-khusus' : 'badge-umum';
    const calSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';

    el.innerHTML = `
      <div style="flex: 1; min-width: 0;">
        <div style="font-weight: 800; font-size: 0.9rem; color: var(--text);">
          ${escapeHtml(formatNamaLatihan(item.jenis))}
        </div>
        <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <span style="display: inline-flex; align-items: center; gap: 4px;">${calSvg}${escapeHtml(formatTanggalIndo(item.tanggal))}</span>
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

