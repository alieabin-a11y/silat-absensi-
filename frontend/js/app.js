/**
 * app.js - Logika Frontend Pelatih PS. RaBek (Putra Setia Rawa Bebek)
 * Login Pelatih, Sesi Aktif, Scan Kamera QR, Feedback, Cari Manual, Pembayaran Lunas,
 * Izin/Sakit Manual, Hapus Kehadiran, Tutup Sesi.
 */

// API_URL dan helper format tersedia dari common.js

// State Aplikasi
let currentUser = {
  token: localStorage.getItem('coach_token') || null,
  nama: localStorage.getItem('coach_nama') || null
};

let appData = {
  siswa: [],
  sesi: [],
  sesiAktif: null,
  tarif: { umum: 15000 },
  today: ''
};

let html5QrCode = null;
let isScannerRunning = false;
let isCameraStarting = false;
let isScannerPaused = false;
let isProcessingScan = false;
let lastScanned = { id: '', time: 0 };
let sessionAttendanceList = []; // Daftar yang sudah discan di sesi aktif
let sessionAttendanceLoadSeq = 0; // Mencegah respons sesi lama menimpa sesi baru
let revenueLoadSeq = 0; // Mencegah respons bulan lama menimpa bulan aktif
let isFastScanMode = localStorage.getItem('fast_scan_mode') !== 'false'; // Default TRUE
let isAutoPaidMode = localStorage.getItem('auto_paid_mode') === 'true';
let isTorchOn = false;
let currentRosterFilter = 'hadir'; // 'hadir' | 'belum' | 'semua'
let cachedRevenueData = null; // Cache data pendapatan bulanan untuk Salin WA
let cachedDebtorsData = null; // Cache data tunggakan untuk filter pencarian cepat
let cachedPrestasiData = null; // Cache data prestasi siswa untuk filter cepat
const COACH_CACHE_TTL_MS = 90 * 1000;
const coachTabCache = {
  revenue: new Map(), // bulan -> { data, fetchedAt, stale, ticket }
  debtors: { data: null, fetchedAt: 0, stale: true, ticket: 0 },
  prestasi: { data: null, fetchedAt: 0, stale: true, ticket: 0 },
  attendance: new Map() // idSesi -> { data, fetchedAt, stale }
};
const coachMutationGen = {
  revenue: 0,
  debtors: 0,
  prestasi: 0
};
const coachAttendanceMutGen = new Map(); // idSesi -> number
let coachFetchTicket = 0;
let coachPrefetchTimer = null;
let debtorsLoadSeq = 0;
let activePaymentTarget = null; // { idSesi, idSiswa, nama, jenis, tanggal, tarif, jumlahDibayar, sisa, onAfterSave }
let paymentModalSeq = 0;
let isPaymentSubmitting = false;
let currentPrestasiFilter = 'semua'; // 'semua' | 'menunggu' | 'terverifikasi'
let currentVerifyPrestasiRevision = ''; // Revisi dokumen yang sedang diperiksa pelatih
let prestasiLoadSeq = 0; // Mencegah respons permintaan lama menimpa data terbaru
let verifyModalSeq = 0; // Mengikat hasil simpan verifikasi ke sesi dialog yang mengirimkannya
let scanModalSeq = 0; // Mengikat pemuatan foto siswa ke modal scan aktif
let coachPrestasiRenderSeq = 0; // Mencegah foto lama terpasang di daftar prestasi setelah re-render
let coachSessionGen = 0; // Mencegah respons foto sesi lama menulis ulang cache setelah logout
const coachPhotoPromises = new Map(); // Deduplikasi request foto siswa pelatih
let supportsBulkMarkPaid = null; // Deteksi endpoint bulkMarkPaid pada backend
let lastModalTriggerEl = null; // Mengembalikan fokus keyboard saat modal ditutup

// Audio & Vibration Feedback

function playChime(type = 'success') {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();

    if (type === 'success') {
      // 2 nada ceria naik (E5 -> G5)
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.frequency.setValueAtTime(659.25, now);
      gain1.gain.setValueAtTime(0.2, now);
      gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.15);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.frequency.setValueAtTime(783.99, now + 0.12);
      gain2.gain.setValueAtTime(0.2, now + 0.12);
      gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.12);
      osc2.stop(now + 0.35);
    } else if (type === 'duplicate' || type === 'neutral') {
      // Nada datar peringatan / konfirmasi ringan
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(type === 'neutral' ? 523.25 : 440, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      // Nada rendah error
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch (e) {
    // Ignore audio error
  }
}

function vibrate(pattern = [150]) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

function showScanToast(type, title, desc, duration) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const safeType = ['success', 'duplicate', 'warning', 'info', 'error'].includes(type) ? type : 'info';
  const effectiveDuration = typeof duration === 'number'
    ? duration
    : (safeType === 'success' ? 2000 : 3800);
  const toast = document.createElement('div');
  toast.className = `scan-toast ${safeType}`;
  const iconSvg = safeType === 'success'
    ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline class="toast-check-path" points="20 6 9 17 4 12"></polyline></svg>'
    : (safeType === 'duplicate' || safeType === 'warning' || safeType === 'info'
       ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'
       : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>');

  toast.innerHTML = `
    <div class="scan-toast-icon">${iconSvg}</div>
    <div class="scan-toast-body">
      <div class="scan-toast-title">${escapeHtml(title)}</div>
      <div class="scan-toast-desc">${escapeHtml(desc)}</div>
    </div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'toastOut 0.18s forwards';
    setTimeout(() => toast.remove(), 200);
  }, effectiveDuration);
}

// API Call Helper

async function apiRequest(action, params = {}) {
  const payload = {
    action: action,
    token: currentUser.token,
    ...params
  };

  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });

  return await response.json();
}

// DOM Elements

const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const loginForm = document.getElementById('loginForm');
const selectCoach = document.getElementById('selectCoach');
const inputPasscode = document.getElementById('inputPasscode');
const btnLogin = document.getElementById('btnLogin');
const loginAlert = document.getElementById('loginAlert');

const coachProfileHeader = document.getElementById('coachProfileHeader');
const coachDisplayName = document.getElementById('coachDisplayName');
const btnLogout = document.getElementById('btnLogout');

const sessionBadge = document.getElementById('sessionBadge');
const sessionTarif = document.getElementById('sessionTarif');
const sessionTitle = document.getElementById('sessionTitle');
const sessionMeta = document.getElementById('sessionMeta');
const btnToggleSessionSelect = document.getElementById('btnToggleSessionSelect');
const sessionSelectContainer = document.getElementById('sessionSelectContainer');
const selectSession = document.getElementById('selectSession');

const btnToggleCamera = document.getElementById('btnToggleCamera');
const cameraLabel = document.getElementById('cameraLabel');
const qrIdleOverlay = document.getElementById('qrIdleOverlay');
const qrIdleTitle = document.getElementById('qrIdleTitle');
const qrIdleDesc = document.getElementById('qrIdleDesc');
const btnIdleStartCamera = document.getElementById('btnIdleStartCamera');
const coachLiveDonut = document.getElementById('coachLiveDonut');
const coachLivePayBar = document.getElementById('coachLivePayBar');
const btnFastScanToggle = document.getElementById('btnFastScanToggle');
const fastScanLabel = document.getElementById('fastScanLabel');
const btnAutoPaidToggle = document.getElementById('btnAutoPaidToggle');
const autoPaidLabel = document.getElementById('autoPaidLabel');
const btnFlashlight = document.getElementById('btnFlashlight');
const flashlightLabel = document.getElementById('flashlightLabel');
const sessionLockedNotice = document.getElementById('sessionLockedNotice');
const btnLockedSwitchSession = document.getElementById('btnLockedSwitchSession');

const feedbackCard = document.getElementById('feedbackCard');
const feedbackTitle = document.getElementById('feedbackTitle');
const feedbackDesc = document.getElementById('feedbackDesc');
const feedbackActions = document.getElementById('feedbackActions');

const inputManualSearch = document.getElementById('inputManualSearch');
const studentSearchResults = document.getElementById('studentSearchResults');

const attendanceCount = document.getElementById('attendanceCount');
const attendanceList = document.getElementById('attendanceList');

const scanModal = document.getElementById('scanModal');
const modalIconContainer = document.getElementById('modalIconContainer');
const modalTitle = document.getElementById('modalTitle');
const modalStudentAvatar = document.getElementById('modalStudentAvatar');
const modalStudentName = document.getElementById('modalStudentName');
const modalStudentMeta = document.getElementById('modalStudentMeta');
const modalStatusBadge = document.getElementById('modalStatusBadge');
const modalActions = document.getElementById('modalActions');

// M3: Tutup Sesi
const btnCloseSession = document.getElementById('btnCloseSession');

// M4: Tab & Roster & Pendapatan & Tunggakan & Sesi
const bottomNav = document.getElementById('bottomNav');
const navTabs = document.querySelectorAll('.bottom-nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');
const rosterFilterBtns = document.querySelectorAll('.roster-segment-btn');
const rosterCountHadir = document.getElementById('rosterCountHadir');
const rosterCountBelum = document.getElementById('rosterCountBelum');
const rosterCountSemua = document.getElementById('rosterCountSemua');
const rosterProgressFill = document.getElementById('rosterProgressFill');
const inputMonthRevenue = document.getElementById('inputMonthRevenue');
const btnRefreshRevenue = document.getElementById('btnRefreshRevenue');
const btnCopyReportWA = document.getElementById('btnCopyReportWA');
const revTotalHadir = document.getElementById('revTotalHadir');
const revTotalSesi = document.getElementById('revTotalSesi');
const revTotalDiterima = document.getElementById('revTotalDiterima');
const revTotalPiutang = document.getElementById('revTotalPiutang');
const revAvgHadir = document.getElementById('revAvgHadir');
const revCollectionBar = document.getElementById('revCollectionBar');
const coachRevenueChart = document.getElementById('coachRevenueChart');
const revCategoryBreakdown = document.getElementById('revCategoryBreakdown');
const tableRevenuePerSesiBody = document.getElementById('tableRevenuePerSesiBody');

const btnRefreshDebtors = document.getElementById('btnRefreshDebtors');
const inputSearchDebtors = document.getElementById('inputSearchDebtors');
const debtorSummaryText = document.getElementById('debtorSummaryText');
const debtorsList = document.getElementById('debtorsList');

const btnRefreshSessions = document.getElementById('btnRefreshSessions');
const filterSessionMonth = document.getElementById('filterSessionMonth');
const filterSessionStatus = document.getElementById('filterSessionStatus');
const btnResetSessionFilter = document.getElementById('btnResetSessionFilter');
const sessionsManageList = document.getElementById('sessionsManageList');
const sessionModal = document.getElementById('sessionModal');
const modalSessionTitle = document.getElementById('modalSessionTitle');
const editSessionId = document.getElementById('editSessionId');
const editSessionStatus = document.getElementById('editSessionStatus');
const editSessionActualDate = document.getElementById('editSessionActualDate');
const editSessionKeterangan = document.getElementById('editSessionKeterangan');
const btnSaveSessionEdit = document.getElementById('btnSaveSessionEdit');
const btnCancelSessionEdit = document.getElementById('btnCancelSessionEdit');
const btnCloseSessionModal = document.getElementById('btnCloseSessionModal');

const btnOpenCreateSessionModal = document.getElementById('btnOpenCreateSessionModal');
const createSessionModal = document.getElementById('createSessionModal');
const newSessionDate = document.getElementById('newSessionDate');
const newSessionJenis = document.getElementById('newSessionJenis');
const newSessionTarif = document.getElementById('newSessionTarif');
const newSessionKeterangan = document.getElementById('newSessionKeterangan');
const btnSaveNewSession = document.getElementById('btnSaveNewSession');
const btnCancelNewSession = document.getElementById('btnCancelNewSession');
const btnCloseCreateSessionModal = document.getElementById('btnCloseCreateSessionModal');

const sessionPickerModal = document.getElementById('sessionPickerModal');
const sessionPickerList = document.getElementById('sessionPickerList');
const btnPickerClose = document.getElementById('btnPickerClose');
const btnCloseSessionPickerModal = document.getElementById('btnCloseSessionPickerModal');
const btnPickerCreateSession = document.getElementById('btnPickerCreateSession');

const btnRefreshPrestasi = document.getElementById('btnRefreshPrestasi');
const inputSearchPrestasi = document.getElementById('inputSearchPrestasi');
const coachPrestasiSummaryText = document.getElementById('coachPrestasiSummaryText');
const coachPrestasiPendingCount = document.getElementById('coachPrestasiPendingCount');
const coachPrestasiVerifiedCount = document.getElementById('coachPrestasiVerifiedCount');
const coachPrestasiPropBar = document.getElementById('coachPrestasiPropBar');
const coachPrestasiList = document.getElementById('coachPrestasiList');
const coachPrestasiFilterTabs = document.getElementById('coachPrestasiFilterTabs');
const prestasiFilterBtns = document.querySelectorAll('[data-prestasi-filter]');

const verifyPrestasiModal = document.getElementById('verifyPrestasiModal');
const verifyPrestasiId = document.getElementById('verifyPrestasiId');
const verifyPrestasiSubtitle = document.getElementById('verifyPrestasiSubtitle');
const verifyPrestasiInfoBox = document.getElementById('verifyPrestasiInfoBox');
const verifyPrestasiStatus = document.getElementById('verifyPrestasiStatus');
const verifyPrestasiCatatan = document.getElementById('verifyPrestasiCatatan');
const btnSaveVerifyPrestasi = document.getElementById('btnSaveVerifyPrestasi');
const btnCancelVerifyPrestasi = document.getElementById('btnCancelVerifyPrestasi');
const btnCloseVerifyPrestasiModal = document.getElementById('btnCloseVerifyPrestasiModal');

const paymentModal = document.getElementById('paymentModal');
const paymentModalSubtitle = document.getElementById('paymentModalSubtitle');
const payModalTarif = document.getElementById('payModalTarif');
const payModalPaid = document.getElementById('payModalPaid');
const payModalSisa = document.getElementById('payModalSisa');
const btnPayFullNow = document.getElementById('btnPayFullNow');
const payFullBtnText = document.getElementById('payFullBtnText');
const payQuickChips = document.getElementById('payQuickChips');
const inputPartialAmount = document.getElementById('inputPartialAmount');
const paymentFormAlert = document.getElementById('paymentFormAlert');
const btnSavePartialPay = document.getElementById('btnSavePartialPay');
const btnCancelPaymentModal = document.getElementById('btnCancelPaymentModal');
const btnClosePaymentModal = document.getElementById('btnClosePaymentModal');

function getAttMutGen(idSesi) {
  return coachAttendanceMutGen.get(idSesi) || 0;
}

function bumpAttMutGen(idSesi) {
  if (!idSesi) return;
  coachAttendanceMutGen.set(idSesi, getAttMutGen(idSesi) + 1);
}

function patchCachedAttendanceIfFresh(idSesi) {
  if (!idSesi) return;
  const existing = coachTabCache.attendance.get(idSesi);
  if (existing && !existing.stale) {
    existing.data = sessionAttendanceList.map(x => ({ ...x }));
  } else if (existing) {
    existing.stale = true;
  }
}

function invalidateCoachCache(scopes) {
  const list = Array.isArray(scopes) ? scopes : ['revenue', 'debtors', 'prestasi', 'attendance'];
  if (list.includes('revenue')) {
    coachMutationGen.revenue++;
    coachTabCache.revenue.forEach((entry) => { entry.stale = true; });
  }
  if (list.includes('debtors')) {
    coachMutationGen.debtors++;
    coachTabCache.debtors.stale = true;
  }
  if (list.includes('prestasi')) {
    coachMutationGen.prestasi++;
    coachTabCache.prestasi.stale = true;
  }
  if (list.includes('attendance')) {
    coachTabCache.attendance.forEach((entry, sid) => {
      entry.stale = true;
      bumpAttMutGen(sid);
    });
    if (appData.sesiAktif && appData.sesiAktif.idSesi) {
      bumpAttMutGen(appData.sesiAktif.idSesi);
    }
  }
}

function clearCoachCache() {
  clearTimeout(coachPrefetchTimer);
  coachMutationGen.revenue++;
  coachMutationGen.debtors++;
  coachMutationGen.prestasi++;
  coachAttendanceMutGen.clear();
  coachFetchTicket++;
  coachTabCache.revenue.clear();
  coachTabCache.attendance.clear();
  coachTabCache.debtors = { data: null, fetchedAt: 0, stale: true, ticket: 0 };
  coachTabCache.prestasi = { data: null, fetchedAt: 0, stale: true, ticket: 0 };
  cachedRevenueData = null;
  cachedDebtorsData = null;
  cachedPrestasiData = null;
}

function getRecordPayState(item) {
  if (!item) return 'Belum';
  if (item.statusHadir && item.statusHadir !== 'Hadir') return '-';
  const tarif = Number(item.tarif) || 0;
  const dibayar = Number(item.jumlahDibayar) || 0;
  if (item.paymentState === 'Lunas' || item.statusBayar === 'Lunas' || (tarif > 0 && dibayar >= tarif)) return 'Lunas';
  if (item.paymentState === 'Sebagian' || (tarif > 0 && dibayar > 0 && dibayar < tarif)) return 'Sebagian';
  if (tarif <= 0) return '-';
  return 'Belum';
}

// Inisialisasi Aplikasi

document.addEventListener('DOMContentLoaded', () => {
  if (typeof initOfflineBanner === 'function') initOfflineBanner();
  if (typeof initPasswordToggles === 'function') initPasswordToggles();
  if (typeof initBrandExperience === 'function') initBrandExperience();

  if (currentUser.token && currentUser.nama) {
    initDashboard();
  } else {
    showLogin();
  }

  // Event Listeners
  loginForm.addEventListener('submit', handleLogin);
  btnLogout.addEventListener('click', handleLogout);
  btnToggleSessionSelect.addEventListener('click', openSessionPickerModal);
  selectSession.addEventListener('change', handleSessionChange);
  btnToggleCamera.addEventListener('click', toggleCamera);
  if (btnIdleStartCamera) btnIdleStartCamera.addEventListener('click', startCamera);
  inputManualSearch.addEventListener('input', handleManualSearch);
  if (btnCloseSession) btnCloseSession.addEventListener('click', handleCloseSession);

  // Navigasi Bottom Tab (delegasi tunggal untuk mencegah pemanggilan ganda)
  if (bottomNav) {
    bottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.bottom-nav-item');
      if (btn && btn.dataset.tab) {
        e.preventDefault();
        switchTab(btn.dataset.tab);
      }
    });
  }
  rosterFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => setRosterFilter(btn.dataset.rosterFilter));
  });

  if (btnRefreshRevenue) btnRefreshRevenue.addEventListener('click', () => loadRevenueMonth(inputMonthRevenue.value, { force: true }));
  if (inputMonthRevenue) inputMonthRevenue.addEventListener('change', () => loadRevenueMonth(inputMonthRevenue.value));
  if (btnCopyReportWA) btnCopyReportWA.addEventListener('click', copyRevenueReportWA);
  if (btnRefreshDebtors) btnRefreshDebtors.addEventListener('click', () => loadDebtors({ force: true }));
  if (inputSearchDebtors) inputSearchDebtors.addEventListener('input', () => renderDebtorsList(cachedDebtorsData));
  if (btnRefreshSessions) btnRefreshSessions.addEventListener('click', () => refreshSessionsFromServer());
  if (filterSessionMonth) filterSessionMonth.addEventListener('change', () => renderSessionsManage());
  if (filterSessionStatus) filterSessionStatus.addEventListener('change', () => renderSessionsManage());
  if (btnResetSessionFilter) {
    btnResetSessionFilter.addEventListener('click', () => {
      if (filterSessionMonth) filterSessionMonth.value = '';
      if (filterSessionStatus) filterSessionStatus.value = '';
      renderSessionsManage();
    });
  }
  if (btnLockedSwitchSession) btnLockedSwitchSession.addEventListener('click', openSessionPickerModal);
  if (btnSaveSessionEdit) btnSaveSessionEdit.addEventListener('click', handleSaveSessionEdit);
  if (btnCancelSessionEdit) btnCancelSessionEdit.addEventListener('click', closeSessionEditModal);
  if (btnCloseSessionModal) btnCloseSessionModal.addEventListener('click', closeSessionEditModal);
  if (sessionModal) {
    sessionModal.addEventListener('click', (e) => {
      if (e.target === sessionModal) closeSessionEditModal();
    });
  }
  if (btnOpenCreateSessionModal) btnOpenCreateSessionModal.addEventListener('click', openCreateSessionModal);
  if (btnCancelNewSession) btnCancelNewSession.addEventListener('click', closeCreateSessionModal);
  if (btnCloseCreateSessionModal) btnCloseCreateSessionModal.addEventListener('click', closeCreateSessionModal);
  if (createSessionModal) {
    createSessionModal.addEventListener('click', (e) => {
      if (e.target === createSessionModal) closeCreateSessionModal();
    });
  }
  if (btnSaveNewSession) btnSaveNewSession.addEventListener('click', handleSaveNewSession);
  if (newSessionJenis) newSessionJenis.addEventListener('change', handleNewSessionJenisChange);

  if (btnPickerClose) btnPickerClose.addEventListener('click', closeSessionPickerModal);
  if (btnCloseSessionPickerModal) btnCloseSessionPickerModal.addEventListener('click', closeSessionPickerModal);
  if (btnPickerCreateSession) {
    btnPickerCreateSession.addEventListener('click', () => {
      closeSessionPickerModal();
      openCreateSessionModal();
    });
  }
  if (btnRefreshPrestasi) btnRefreshPrestasi.addEventListener('click', () => loadCoachPrestasi({ force: true }));
  if (inputSearchPrestasi) inputSearchPrestasi.addEventListener('input', () => renderCoachPrestasi());
  prestasiFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const nextFilter = btn.dataset.prestasiFilter || 'semua';
      const changed = nextFilter !== currentPrestasiFilter;
      currentPrestasiFilter = nextFilter;
      prestasiFilterBtns.forEach(b => {
        const isSelected = b === btn;
        b.classList.toggle('active', isSelected);
        b.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      });
      if (changed && typeof triggerHaptic === 'function') triggerHaptic(8);
      if (coachPrestasiFilterTabs && typeof syncSlidingIndicator === 'function') {
        syncSlidingIndicator(coachPrestasiFilterTabs, { activeSelector: '.filter-pill-btn.active', thumbClass: 'thumb-filter' });
      }
      renderCoachPrestasi();
    });
  });
  if (btnSaveVerifyPrestasi) btnSaveVerifyPrestasi.addEventListener('click', handleSaveVerifyPrestasi);
  if (btnCancelVerifyPrestasi) btnCancelVerifyPrestasi.addEventListener('click', closeVerifyPrestasiModal);
  if (btnCloseVerifyPrestasiModal) btnCloseVerifyPrestasiModal.addEventListener('click', closeVerifyPrestasiModal);
  if (verifyPrestasiModal) {
    verifyPrestasiModal.addEventListener('click', (e) => {
      if (e.target === verifyPrestasiModal) closeVerifyPrestasiModal();
    });
  }
  if (btnPayFullNow) btnPayFullNow.addEventListener('click', () => submitPaymentFromModal('full'));
  if (btnSavePartialPay) btnSavePartialPay.addEventListener('click', () => submitPaymentFromModal('add'));
  if (btnCancelPaymentModal) btnCancelPaymentModal.addEventListener('click', () => closePaymentModal());
  if (btnClosePaymentModal) btnClosePaymentModal.addEventListener('click', () => closePaymentModal());
  if (paymentModal) {
    paymentModal.addEventListener('click', (e) => {
      if (e.target === paymentModal) closePaymentModal();
    });
  }
  if (inputPartialAmount) {
    inputPartialAmount.addEventListener('input', () => {
      if (activePaymentTarget) activePaymentTarget.pendingIdemKey = null;
    });
    inputPartialAmount.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitPaymentFromModal('add');
      }
    });
  }
  if (sessionPickerModal) {
    sessionPickerModal.addEventListener('click', (e) => {
      if (e.target === sessionPickerModal) closeSessionPickerModal();
    });
  }
  if (sessionPickerList) {
    sessionPickerList.addEventListener('click', (e) => {
      const card = e.target.closest('[data-picker-session-id]');
      if (card) {
        const sid = card.dataset.pickerSessionId;
        if (sid) selectSessionById(sid);
      }
    });
    sessionPickerList.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('[data-picker-session-id]');
      if (card) {
        e.preventDefault();
        const sid = card.dataset.pickerSessionId;
        if (sid) selectSessionById(sid);
      }
    });
  }

  // Tutup modal yang sedang terbuka dengan tombol Escape
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (paymentModal && !paymentModal.classList.contains('hidden')) {
      closePaymentModal();
    } else if (sessionPickerModal && !sessionPickerModal.classList.contains('hidden')) {
      closeSessionPickerModal();
    } else if (verifyPrestasiModal && !verifyPrestasiModal.classList.contains('hidden')) {
      closeVerifyPrestasiModal();
    } else if (sessionModal && !sessionModal.classList.contains('hidden')) {
      closeSessionEditModal();
    } else if (createSessionModal && !createSessionModal.classList.contains('hidden')) {
      closeCreateSessionModal();
    } else if (scanModal && !scanModal.classList.contains('hidden')) {
      resumeScanner();
    }
  });

  // Fast Scan, Auto Lunas & Flashlight
  if (btnFastScanToggle) {
    updateFastScanUI();
    btnFastScanToggle.addEventListener('click', toggleFastScanMode);
  }
  if (btnAutoPaidToggle) {
    updateAutoPaidUI();
    btnAutoPaidToggle.addEventListener('click', toggleAutoPaidMode);
  }
  if (btnFlashlight) {
    btnFlashlight.addEventListener('click', toggleFlashlight);
  }
});

function toggleFastScanMode() {
  isFastScanMode = !isFastScanMode;
  localStorage.setItem('fast_scan_mode', isFastScanMode ? 'true' : 'false');
  updateFastScanUI();
}

function updateFastScanUI() {
  if (!btnFastScanToggle) return;
  btnFastScanToggle.classList.toggle('active', isFastScanMode);
  btnFastScanToggle.setAttribute('aria-pressed', isFastScanMode ? 'true' : 'false');
  if (fastScanLabel) {
    fastScanLabel.textContent = isFastScanMode ? 'Kilat' : 'Detail';
  }
}

function toggleAutoPaidMode() {
  isAutoPaidMode = !isAutoPaidMode;
  localStorage.setItem('auto_paid_mode', isAutoPaidMode ? 'true' : 'false');
  updateAutoPaidUI();
  showScanToast(
    isAutoPaidMode ? 'success' : 'info',
    isAutoPaidMode ? 'Auto Lunas Aktif' : 'Auto Lunas Nonaktif',
    isAutoPaidMode ? 'Scan berikutnya otomatis menandai pembayaran lunas tunai.' : 'Scan kembali menanyakan konfirmasi pembayaran.'
  );
}

function updateAutoPaidUI() {
  if (!btnAutoPaidToggle) return;
  btnAutoPaidToggle.classList.toggle('active', isAutoPaidMode);
  btnAutoPaidToggle.setAttribute('aria-pressed', isAutoPaidMode ? 'true' : 'false');
  if (autoPaidLabel) {
    autoPaidLabel.textContent = isAutoPaidMode ? 'Lunas ON' : 'Auto Lunas';
  }
}

function updateCameraToggleUI(state, overlayCopy) {
  const isLive = state === 'running';
  const isStarting = state === 'starting';

  if (btnToggleCamera) {
    btnToggleCamera.classList.toggle('is-live', isLive);
    btnToggleCamera.setAttribute('aria-pressed', isLive ? 'true' : 'false');
    btnToggleCamera.disabled = isStarting;
  }
  if (cameraLabel) {
    cameraLabel.textContent = isLive ? 'Jeda' : (isStarting ? 'Memulai...' : 'Kamera');
  }
  if (qrIdleOverlay) {
    qrIdleOverlay.classList.toggle('hidden', isLive);
    if (overlayCopy && qrIdleTitle && overlayCopy.title) {
      qrIdleTitle.textContent = overlayCopy.title;
    }
    if (overlayCopy && qrIdleDesc && overlayCopy.desc) {
      qrIdleDesc.textContent = overlayCopy.desc;
    }
  }
  if (btnIdleStartCamera) {
    btnIdleStartCamera.disabled = isStarting;
  }
}

async function toggleFlashlight() {
  if (!html5QrCode || !isScannerRunning) return;
  try {
    isTorchOn = !isTorchOn;
    await html5QrCode.applyVideoConstraints({
      advanced: [{ torch: isTorchOn }]
    });
    if (btnFlashlight) {
      btnFlashlight.classList.toggle('active', isTorchOn);
      btnFlashlight.setAttribute('aria-pressed', isTorchOn ? 'true' : 'false');
    }
    if (flashlightLabel) {
      flashlightLabel.textContent = isTorchOn ? 'Senter ON' : 'Senter';
    }
  } catch (err) {
    console.warn('Senter tidak didukung pada kamera/browser ini:', err);
    isTorchOn = false;
    if (btnFlashlight) {
      btnFlashlight.classList.remove('active');
      btnFlashlight.setAttribute('aria-pressed', 'false');
    }
    if (flashlightLabel) {
      flashlightLabel.textContent = 'Senter';
    }
  }
}

// Auth / Login

function showLogin() {
  document.body.classList.add('is-auth-view');
  loginSection.classList.remove('hidden');
  dashboardSection.classList.add('hidden');
  coachProfileHeader.classList.add('hidden');
  if (bottomNav) bottomNav.classList.add('hidden');
  stopCamera();
}

async function handleLogin(e) {
  e.preventDefault();
  const namaPelatih = selectCoach.value;
  const passcode = inputPasscode.value.trim();

  loginAlert.style.display = 'none';
  btnLogin.disabled = true;
  btnLogin.innerHTML = '<span class="spinner"></span> Masuk...';

  try {
    const res = await apiRequest('coachLogin', { namaPelatih, passcode });

    if (res.ok && res.data && res.data.token) {
      currentUser.token = res.data.token;
      currentUser.nama = res.data.namaPelatih;
      localStorage.setItem('coach_token', currentUser.token);
      localStorage.setItem('coach_nama', currentUser.nama);

      initDashboard();
    } else {
      loginAlert.className = 'feedback-card feedback-danger';
      loginAlert.textContent = res.message || 'Passcode salah. Coba lagi.';
      loginAlert.style.display = 'block';
      if (inputPasscode) {
        inputPasscode.focus();
        if (typeof triggerShake === 'function') triggerShake(inputPasscode);
      }
    }
  } catch (err) {
    loginAlert.className = 'feedback-card feedback-danger';
    loginAlert.textContent = 'Gagal menghubungi server. Periksa koneksi internet.';
    loginAlert.style.display = 'block';
  } finally {
    btnLogin.disabled = false;
    btnLogin.innerHTML = '<span>Masuk Dashboard</span>';
  }
}

function clearCoachSession() {
  coachSessionGen++;
  clearCoachCache();
  if (Array.isArray(appData.siswa) && typeof clearCachedStudentPhoto === 'function') {
    appData.siswa.forEach(s => clearCachedStudentPhoto('coach', s.idSiswa));
  }
  coachPhotoPromises.clear();
  scanModalSeq++;
  coachPrestasiRenderSeq++;
  isPaymentSubmitting = false;
  closePaymentModal(true);
  localStorage.removeItem('coach_token');
  localStorage.removeItem('coach_nama');
  currentUser.token = null;
  currentUser.nama = null;
  showLogin();
}

async function handleLogout() {
  const agreed = await openConfirmModal({
    title: 'Keluar Akun Pelatih?',
    message: 'Masukkan passcode lagi saat masuk kembali.',
    confirmText: 'Keluar',
    cancelText: 'Batal',
    variant: 'danger'
  });
  if (agreed) {
    clearCoachSession();
  }
}

function getCoachStudentPhotoMeta(idSiswa, extraSiswa) {
  const fromBootstrap = (appData.siswa || []).find(s => s.idSiswa === idSiswa);
  const nama = (extraSiswa && extraSiswa.nama) || (fromBootstrap && fromBootstrap.nama) || idSiswa;
  const hasFoto = Boolean((extraSiswa && extraSiswa.hasFoto !== undefined ? extraSiswa.hasFoto : (fromBootstrap && fromBootstrap.hasFoto)));
  const fotoRev = (extraSiswa && extraSiswa.fotoRev) || (fromBootstrap && fromBootstrap.fotoRev) || '';
  return { idSiswa, nama, hasFoto, fotoRev };
}

async function loadCoachStudentPhoto(idSiswa, fotoRev) {
  if (!idSiswa || !fotoRev || !currentUser.token) return null;
  const reqGen = coachSessionGen;
  if (typeof getCachedStudentPhoto === 'function') {
    const cached = getCachedStudentPhoto('coach', idSiswa, fotoRev);
    if (cached) return cached;
  }
  const key = `${reqGen}:${idSiswa}:${fotoRev}`;
  if (coachPhotoPromises.has(key)) {
    return coachPhotoPromises.get(key);
  }
  const promise = (async () => {
    try {
      const res = await apiRequest('coachGetFoto', { idSiswa });
      if (reqGen !== coachSessionGen || !currentUser.token) return null;
      if (res && res.ok && res.data && res.data.base64) {
        const dataUrl = `data:${res.data.mimeType || 'image/jpeg'};base64,${res.data.base64}`;
        if (typeof setCachedStudentPhoto === 'function') {
          setCachedStudentPhoto('coach', idSiswa, res.data.fotoRev || fotoRev, dataUrl);
        }
        return dataUrl;
      }
      return null;
    } catch (err) {
      return null;
    } finally {
      if (coachPhotoPromises.get(key) === promise) {
        coachPhotoPromises.delete(key);
      }
    }
  })();
  coachPhotoPromises.set(key, promise);
  return promise;
}

// Dashboard & Bootstrap

async function initDashboard() {
  document.body.classList.remove('is-auth-view');
  loginSection.classList.add('hidden');
  dashboardSection.classList.remove('hidden');
  coachProfileHeader.classList.remove('hidden');
  if (bottomNav) {
    bottomNav.classList.remove('hidden');
    if (typeof syncSlidingIndicator === 'function') {
      requestAnimationFrame(() => {
        syncSlidingIndicator(bottomNav, { activeSelector: '.bottom-nav-item.active', thumbClass: 'thumb-nav', instant: true });
      });
    }
  }
  coachDisplayName.textContent = currentUser.nama;

  sessionTitle.textContent = 'Memuat data sesi...';

  try {
    const res = await apiRequest('bootstrap');

    if (!res.ok) {
      if (res.code === 'unauthorized') {
        showScanToast('error', 'Sesi Masuk Berakhir', 'Sesi login telah berakhir. Silakan masuk kembali.', 3000);
        clearCoachSession();
        return;
      }
      sessionTitle.textContent = 'Gagal memuat data: ' + res.message;
      return;
    }

    appData.siswa = res.data.siswa || [];
    appData.sesi = res.data.sesi || [];
    appData.tarif = res.data.tarif || { umum: 15000 };
    appData.today = res.data.today || '';

    // Tentukan sesi aktif: default sesi hari ini, atau sesi terjadwal pertama
    appData.sesiAktif = res.data.sesiAktif || findDefaultSession();

    renderSessionInfo();
    populateSessionDropdown();
    startCamera();

    const initialHash = (window.location && window.location.hash) ? window.location.hash.replace('#', '') : '';
    if (['panePendapatan', 'paneTunggakan', 'paneKelolaSesi', 'panePrestasi'].includes(initialHash)) {
      switchTab(initialHash);
    }

    // M4: Set default bulan di input
    if (inputMonthRevenue && appData.today) {
      inputMonthRevenue.value = appData.today.substring(0, 7);
    }

    scheduleCoachPrefetch();
  } catch (err) {
    sessionTitle.textContent = 'Koneksi gagal. Muat ulang halaman.';
  }
}

function scheduleCoachPrefetch() {
  clearTimeout(coachPrefetchTimer);
  const myGen = coachSessionGen;
  coachPrefetchTimer = setTimeout(async () => {
    if (myGen !== coachSessionGen || !currentUser.token) return;
    const curMonth = (inputMonthRevenue && inputMonthRevenue.value) || (appData.today ? appData.today.substring(0, 7) : '');
    if (curMonth) {
      const revEntry = coachTabCache.revenue.get(curMonth);
      if (!revEntry || revEntry.stale) {
        const revMutGen = coachMutationGen.revenue;
        const ticket = ++coachFetchTicket;
        try {
          const revRes = await apiRequest('revenueMonth', { bulan: curMonth });
          if (myGen !== coachSessionGen || revMutGen !== coachMutationGen.revenue) return;
          const latestEntry = coachTabCache.revenue.get(curMonth);
          if (latestEntry && (latestEntry.ticket || 0) > ticket) return;
          if (revRes && revRes.ok && revRes.data) {
            coachTabCache.revenue.set(curMonth, { data: revRes.data, fetchedAt: Date.now(), stale: false, ticket });
          }
        } catch (e) {}
      }
    }
    if (myGen !== coachSessionGen || !currentUser.token) return;
    if (!coachTabCache.debtors.data || coachTabCache.debtors.stale) {
      const debMutGen = coachMutationGen.debtors;
      const ticket = ++coachFetchTicket;
      try {
        const debRes = await apiRequest('debtors');
        if (myGen !== coachSessionGen || debMutGen !== coachMutationGen.debtors) return;
        if ((coachTabCache.debtors.ticket || 0) > ticket) return;
        if (debRes && debRes.ok && debRes.data) {
          coachTabCache.debtors = { data: debRes.data, fetchedAt: Date.now(), stale: false, ticket };
          cachedDebtorsData = debRes.data;
        }
      } catch (e) {}
    }
  }, 1100);
}

function findDefaultSession() {
  if (appData.sesi.length === 0) return null;
  const activeSesi = appData.sesi.find(s => s.statusSesi !== 'Batal');
  return activeSesi || appData.sesi[0];
}

function renderSessionInfo() {
  if (!appData.sesiAktif) {
    sessionTitle.textContent = 'Tidak Ada Jadwal Aktif';
    sessionMeta.textContent = 'Silakan pilih jadwal latihan atau jadwalkan latihan baru.';
    if (sessionLockedNotice) sessionLockedNotice.classList.add('hidden');
    return;
  }

  const s = appData.sesiAktif;
  const badgeInfo = getSessionBadgeInfo(s.jenis);
  const isClosed = s.statusSesi === 'Terlaksana';
  const tarif = (s.tarif !== undefined && s.tarif !== null) ? Number(s.tarif) : (appData.tarif.umum || 15000);

  sessionBadge.textContent = badgeInfo.label;
  sessionBadge.className = 'session-badge ' + badgeInfo.cls;
  sessionTarif.textContent = 'Rp' + tarif.toLocaleString('id-ID');

  sessionTitle.textContent = formatNamaLatihan(s.jenis, s.keterangan);
  const tgl = s.tglEfektif || s.tglRencana || '-';
  const isToday = tgl === appData.today;
  const statusHuman = isToday
    ? '<span style="color: var(--success); font-weight: 700;">• Sedang Berlangsung Hari Ini</span>'
    : (tgl > appData.today
      ? '<span style="color: #785B00; font-weight: 700;">• Jadwal Mendatang</span>'
      : `<span style="color: var(--text-muted);">• Sesi Lalu (${escapeHtml(s.statusSesi === 'Terlaksana' ? 'Terlaksana' : 'Arsip')})</span>`);

  const calSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="margin-right: 4px;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
  sessionMeta.innerHTML = `${calSvg}<strong>${escapeHtml(formatTanggalIndo(tgl))}</strong> ${statusHuman}`;

  if (btnToggleSessionSelect) {
    btnToggleSessionSelect.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg><span>Ganti Sesi</span>';
  }

  if (sessionLockedNotice) {
    sessionLockedNotice.classList.toggle('hidden', !isClosed);
  }
  if (isClosed && isScannerRunning && !isScannerPaused) {
    pauseScanner();
  }

  if (btnCloseSession) {
    btnCloseSession.disabled = isClosed;
    btnCloseSession.innerHTML = isClosed
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right: 6px;" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>Sesi Selesai &amp; Terkunci'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>Selesai &amp; Kunci Sesi';
  }

  // Ambil data absensi nyata dari Google Sheets untuk sesi ini
  loadSessionAttendance(s.idSesi);
}

async function loadSessionAttendance(idSesi, opts = {}) {
  const force = Boolean(opts && opts.force);
  const isReload = Boolean(opts && opts._reloaded);
  const reqSeq = ++sessionAttendanceLoadSeq;
  const reqMutGen = getAttMutGen(idSesi);
  const cached = coachTabCache.attendance.get(idSesi);
  const hasCachedList = Boolean(cached && Array.isArray(cached.data));
  const isFresh = Boolean(hasCachedList && !cached.stale && (Date.now() - cached.fetchedAt) < COACH_CACHE_TTL_MS);

  if (hasCachedList) {
    sessionAttendanceList = cached.data.map(item => ({ ...item }));
    renderAttendanceList();
    if (!force && isFresh) return;
  } else {
    sessionAttendanceList = [];
    if (window.PSCharts) {
      if (coachLiveDonut) {
        window.PSCharts.renderDonutGauge(coachLiveDonut, {
          size: 50,
          strokeWidth: 5.5,
          percent: 0,
          isEmpty: true,
          centerText: '...',
          ariaLabel: 'Memuat grafik kehadiran sesi aktif'
        });
      }
      if (coachLivePayBar) {
        window.PSCharts.renderProportionBar(coachLivePayBar, {
          leftVal: 0,
          rightVal: 0,
          leftText: 'Memuat data hadir...',
          rightText: '',
          ariaLabel: 'Memuat data pembayaran sesi aktif'
        });
      }
    }
    attendanceList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Memuat data kehadiran dari sheet...</p>';
  }

  try {
    const res = await apiRequest('sessionAttendance', { idSesi: idSesi });
    if (reqSeq !== sessionAttendanceLoadSeq) return;
    if (!appData.sesiAktif || appData.sesiAktif.idSesi !== idSesi) return;
    if (res.ok && res.data && res.data.attendance) {
      if (reqMutGen !== getAttMutGen(idSesi)) {
        if (!isReload) {
          loadSessionAttendance(idSesi, { force: true, _reloaded: true });
        }
        return;
      }
      const uniqueMap = new Map();
      res.data.attendance.forEach(item => {
        uniqueMap.set(item.idSiswa, item);
      });
      const list = Array.from(uniqueMap.values());
      coachTabCache.attendance.set(idSesi, { data: list.map(x => ({ ...x })), fetchedAt: Date.now(), stale: false });
      sessionAttendanceList = list;
      renderAttendanceList();
    } else if (!hasCachedList) {
      sessionAttendanceList = [];
      renderAttendanceList();
    }
  } catch (err) {
    if (reqSeq !== sessionAttendanceLoadSeq) return;
    console.error('Gagal mengambil kehadiran sesi:', err);
    if (hasCachedList) return;
    sessionAttendanceList = [];
    if (window.PSCharts) {
      if (coachLiveDonut) {
        window.PSCharts.renderDonutGauge(coachLiveDonut, {
          size: 50,
          strokeWidth: 5.5,
          percent: 0,
          isEmpty: true,
          centerText: '-',
          ariaLabel: 'Gagal memuat data kehadiran sesi'
        });
      }
      if (coachLivePayBar) {
        window.PSCharts.renderProportionBar(coachLivePayBar, {
          leftVal: 0,
          rightVal: 0,
          leftText: 'Gagal memuat data sesi',
          rightText: '',
          ariaLabel: 'Gagal memuat rasio kas sesi'
        });
      }
    }
    attendanceList.innerHTML = '<p style="font-size: 0.85rem; color: var(--danger); text-align: center; padding: 12px 0;">Gagal memuat daftar hadir. Coba pilih ulang sesi atau periksa koneksi.</p>';
  }
}

function populateSessionDropdown() {
  selectSession.innerHTML = '';
  appData.sesi.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.idSesi;
    const tgl = s.tglEfektif || s.tglRencana;
    opt.textContent = `[${s.jenis}] ${s.idSesi} (${tgl}) - ${s.statusSesi}`;
    if (appData.sesiAktif && appData.sesiAktif.idSesi === s.idSesi) {
      opt.selected = true;
    }
    selectSession.appendChild(opt);
  });
}

function openSessionPickerModal() {
  if (!sessionPickerModal) return;
  lastModalTriggerEl = document.activeElement;
  renderSessionPicker();
  sessionPickerModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(sessionPickerModal);
}

function closeSessionPickerModal() {
  if (!sessionPickerModal) return;
  sessionPickerModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
}

function renderSessionPicker() {
  if (!sessionPickerList) return;
  if (!appData.sesi || appData.sesi.length === 0) {
    sessionPickerList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 20px 0;">Belum ada jadwal sesi latihan. Silakan buat sesi baru melalui tombol di bawah.</p>';
    return;
  }

  const todayStr = appData.today || new Date().toISOString().substring(0, 10);
  const activeId = appData.sesiAktif ? appData.sesiAktif.idSesi : null;

  const sesiHariIni = [];
  const sesiMendatang = [];
  const sesiLalu = [];

  appData.sesi.forEach(s => {
    const tgl = s.tglEfektif || s.tglRencana || '';
    if (tgl === todayStr) {
      sesiHariIni.push(s);
    } else if (tgl > todayStr && s.statusSesi !== 'Terlaksana') {
      sesiMendatang.push(s);
    } else {
      sesiLalu.push(s);
    }
  });

  // Urutkan mendatang dari yang paling dekat
  sesiMendatang.sort((a, b) => (a.tglEfektif || a.tglRencana).localeCompare(b.tglEfektif || b.tglRencana));
  // Urutkan riwayat dari yang paling baru
  sesiLalu.sort((a, b) => (b.tglEfektif || b.tglRencana).localeCompare(a.tglEfektif || a.tglRencana));

  const calSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
  const clockSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';
  const archiveSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="21 8 21 21 3 21 3 8"></polyline><rect x="1" y="3" width="22" height="5"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg>';

  function createPickerCardHtml(s, isTodayGroup) {
    const tgl = s.tglEfektif || s.tglRencana;
    const isCurrentActive = s.idSesi === activeId;
    const badgeInfo = getSessionBadgeInfo(s.jenis);
    const tarif = (s.tarif !== undefined && s.tarif !== null) ? Number(s.tarif) : (appData.tarif.umum || 15000);
    const cardCls = `session-picker-card ${isTodayGroup ? 'is-today' : ''} ${isCurrentActive ? 'active' : ''}`;
    const statusText = s.statusSesi === 'Terlaksana' ? 'Sudah Terlaksana (Terkunci)' : (s.statusSesi === 'Batal' ? 'Batal' : 'Terjadwal');
    const namaSesi = formatNamaLatihan(s.jenis, s.keterangan);

    return `
      <div class="${cardCls}" data-picker-session-id="${escapeHtml(s.idSesi)}" role="button" tabindex="0" aria-label="Pilih sesi ${escapeHtml(namaSesi)}">
        <div class="session-picker-info">
          <div class="session-picker-name">
            ${isCurrentActive ? '<span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--success); margin-right:6px; vertical-align:1px;"></span>' : ''}${escapeHtml(namaSesi)}
          </div>
          <div class="session-picker-date">
            <span style="display:inline-flex; align-items:center; gap:4px;">${calSvg}${escapeHtml(formatTanggalIndo(tgl))}</span>
            <span class="session-badge ${badgeInfo.cls}" style="font-size: 0.7rem; padding: 2px 7px;">${escapeHtml(badgeInfo.label)}</span>
            <span style="font-size: 0.72rem; color: var(--text-muted);">${escapeHtml(s.idSesi)}</span>
          </div>
          <div class="session-picker-meta">
            <span>Tarif: Rp${tarif.toLocaleString('id-ID')}</span> • <span>${statusText}</span>
          </div>
        </div>
        <div>
          ${isCurrentActive
            ? '<button type="button" class="btn btn-secondary session-picker-btn" style="pointer-events: none; border-color: var(--accent); color: var(--primary);">Aktif</button>'
            : `<button type="button" class="btn btn-primary session-picker-btn" data-picker-btn-id="${escapeHtml(s.idSesi)}">Pilih Sesi</button>`
          }
        </div>
      </div>
    `;
  }

  let html = '';

  if (sesiHariIni.length > 0) {
    html += `
      <div class="session-picker-group">
        <div class="session-picker-group-title">
          <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--success);"></span>
          Sesi Latihan Hari Ini
        </div>
        ${sesiHariIni.map(s => createPickerCardHtml(s, true)).join('')}
      </div>
    `;
  }

  if (sesiMendatang.length > 0) {
    html += `
      <div class="session-picker-group">
        <div class="session-picker-group-title">
          ${clockSvg}
          Jadwal Latihan Mendatang
        </div>
        ${sesiMendatang.map(s => createPickerCardHtml(s, false)).join('')}
      </div>
    `;
  }

  if (sesiLalu.length > 0) {
    html += `
      <div class="session-picker-group">
        <div class="session-picker-group-title">
          ${archiveSvg}
          Riwayat Sesi Lalu (Arsip / Susulan)
        </div>
        ${sesiLalu.map(s => createPickerCardHtml(s, false)).join('')}
      </div>
    `;
  }

  sessionPickerList.innerHTML = html;
}

function selectSessionById(sessionId) {
  const found = appData.sesi.find(s => s.idSesi === sessionId);
  if (found) {
    appData.sesiAktif = found;
    if (selectSession) selectSession.value = sessionId;
    renderSessionInfo();
    closeSessionPickerModal();
    playChime('neutral');
    showScanToast('info', 'Jadwal Dipilih', formatNamaLatihan(found.jenis, found.keterangan));
  }
}

function toggleSessionDropdown() {
  openSessionPickerModal();
}

function handleSessionChange(e) {
  const selectedId = e.target.value;
  const found = appData.sesi.find(s => s.idSesi === selectedId);
  if (found) {
    appData.sesiAktif = found;
    renderSessionInfo();
    toggleSessionDropdown();
  }
}

// Kamera & Scanner QR

async function startCamera() {
  if (isScannerRunning || isCameraStarting) return;
  if (typeof Html5Qrcode === 'undefined') {
    updateCameraToggleUI('idle', {
      title: 'Scanner QR Belum Siap',
      desc: 'Modul kamera sedang dimuat atau koneksi offline. Ketuk tombol di bawah atau pakai pencarian manual.'
    });
    return;
  }

  isCameraStarting = true;
  updateCameraToggleUI('starting', {
    title: 'Menyalakan Kamera QR...',
    desc: 'Mohon izinkan akses kamera pada browser Anda.'
  });

  try {
    if (!html5QrCode) {
      html5QrCode = new Html5Qrcode('reader');
    }

    const qrBoxSize = Math.max(180, Math.min(240, Math.floor(Math.min((window.innerWidth || 360) - 64, 380) * 0.72)));
    const config = {
      fps: 10,
      qrbox: { width: qrBoxSize, height: qrBoxSize },
      aspectRatio: 1.0
    };

    // Deteksi kamera perangkat: pilih kamera belakang
    let cameraMode = { facingMode: 'environment' };
    try {
      const devices = await Html5Qrcode.getCameras();
      if (devices && devices.length > 0) {
        const backCam = devices.find(d => /back|rear|environment|belakang/i.test(d.label)) || devices[devices.length - 1];
        if (backCam && backCam.id) {
          cameraMode = backCam.id;
        }
      }
    } catch (e) {
      console.warn('Deteksi getCameras gagal, fallback ke facingMode:', e);
    }

    await html5QrCode.start(
      cameraMode,
      config,
      onScanSuccess,
      onScanFailure
    );

    isScannerRunning = true;
    updateCameraToggleUI('running');

  } catch (err) {
    console.warn('Kamera belakang gagal dimulai, mencoba kamera alternatif:', err);
    isScannerRunning = false;

    // Coba fallback dengan generic constraint jika perangkat tertentu rewel
    try {
      const qrBoxSize = Math.max(180, Math.min(240, Math.floor(Math.min((window.innerWidth || 360) - 64, 380) * 0.72)));
      await html5QrCode.start(
        { facingMode: 'user' },
        { fps: 10, qrbox: { width: qrBoxSize, height: qrBoxSize } },
        onScanSuccess,
        onScanFailure
      );
      isScannerRunning = true;
      updateCameraToggleUI('running');
    } catch (fallbackErr) {
      console.warn('Fallback kamera tidak tersedia:', fallbackErr);
      isScannerRunning = false;
      updateCameraToggleUI('idle', {
        title: 'Kamera Tidak Tersedia',
        desc: 'Periksa izin kamera browser lalu coba lagi, atau pakai Cari Manual Siswa.'
      });
    }
  } finally {
    isCameraStarting = false;
  }
}

function resetFlashlightState() {
  isTorchOn = false;
  if (btnFlashlight) {
    btnFlashlight.classList.remove('active');
    btnFlashlight.setAttribute('aria-pressed', 'false');
  }
  if (flashlightLabel) {
    flashlightLabel.textContent = 'Senter';
  }
}

function stopCamera() {
  if (html5QrCode && isScannerRunning) {
    html5QrCode.stop().then(() => {
      isScannerRunning = false;
      updateCameraToggleUI('idle', {
        title: 'Kamera QR Dijeda',
        desc: 'Ketuk tombol di bawah kapan saja untuk melanjutkan pemindaian kartu QR siswa.'
      });
      resetFlashlightState();
    }).catch(err => {
      console.warn('Gagal stop kamera:', err);
      isScannerRunning = false;
      updateCameraToggleUI('idle', {
        title: 'Kamera QR Dijeda',
        desc: 'Ketuk tombol di bawah kapan saja untuk melanjutkan pemindaian kartu QR siswa.'
      });
      resetFlashlightState();
    });
  } else {
    updateCameraToggleUI('idle');
  }
}

function toggleCamera() {
  if (isScannerRunning) {
    stopCamera();
  } else {
    startCamera();
  }
}

function onScanFailure(error) {
  // Abaikan kegagalan scan per-frame (normal saat QR belum terdeteksi)
}

function pauseScanner() {
  isScannerPaused = true;
  if (html5QrCode && isScannerRunning) {
    try {
      html5QrCode.pause(true);
    } catch (e) {
      console.warn('Gagal pause camera:', e);
    }
  }
}

function resumeScanner() {
  isScannerPaused = false;
  closeScanModal();
  if (html5QrCode && isScannerRunning) {
    try {
      html5QrCode.resume();
    } catch (e) {
      console.warn('Gagal resume camera:', e);
    }
  }
}

function openScanModal(iconType, title, studentName, studentMeta, statusHtml, actions = [], studentInfo = null) {
  const modalToken = ++scanModalSeq;
  if (modalIconContainer) {
    if (iconType === 'success' || iconType === '✅') {
      modalIconContainer.innerHTML = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';
      modalIconContainer.style.background = 'var(--success-bg)';
      modalIconContainer.style.color = 'var(--success)';
    } else if (iconType === 'warning' || iconType === '⚠️') {
      modalIconContainer.innerHTML = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
      modalIconContainer.style.background = 'var(--warning-bg)';
      modalIconContainer.style.color = 'var(--warning)';
    } else {
      modalIconContainer.innerHTML = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      modalIconContainer.style.background = 'var(--danger-bg)';
      modalIconContainer.style.color = 'var(--danger)';
    }
  }

  if (modalStudentAvatar) {
    if (studentInfo && studentInfo.idSiswa) {
      modalStudentAvatar.classList.remove('hidden');
      const cachedUrl = (studentInfo.hasFoto && studentInfo.fotoRev && typeof getCachedStudentPhoto === 'function')
        ? getCachedStudentPhoto('coach', studentInfo.idSiswa, studentInfo.fotoRev)
        : null;
      if (cachedUrl) {
        modalStudentAvatar.innerHTML = `<img src="${cachedUrl}" alt="Foto ${escapeHtml(studentInfo.nama || studentName)}">`;
      } else {
        modalStudentAvatar.textContent = typeof getInitials === 'function' ? getInitials(studentInfo.nama || studentName) : 'PS';
        if (studentInfo.hasFoto && studentInfo.fotoRev) {
          loadCoachStudentPhoto(studentInfo.idSiswa, studentInfo.fotoRev).then((url) => {
            if (url && modalToken === scanModalSeq && !scanModal.classList.contains('hidden')) {
              modalStudentAvatar.innerHTML = `<img src="${url}" alt="Foto ${escapeHtml(studentInfo.nama || studentName)}">`;
            }
          });
        }
      }
    } else {
      modalStudentAvatar.classList.add('hidden');
      modalStudentAvatar.innerHTML = '';
    }
  }

  modalTitle.textContent = title;
  modalStudentName.textContent = studentName;
  modalStudentMeta.textContent = studentMeta;
  modalStatusBadge.innerHTML = statusHtml;

  modalActions.innerHTML = '';
  actions.forEach(act => {
    const btn = document.createElement('button');
    btn.className = `btn ${act.class || 'btn-secondary'}`;
    btn.textContent = act.text;
    btn.onclick = act.onClick;
    modalActions.appendChild(btn);
  });

  lastModalTriggerEl = document.activeElement;
  scanModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(scanModal);
}

function closeScanModal() {
  scanModalSeq++;
  scanModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
}

function onScanSuccess(decodedText, decodedResult) {
  if (isScannerPaused || isProcessingScan) return; // Jeda kamera aktif, abaikan frame

  const scannedText = (decodedText || '').trim();

  // Cooldown scan 2 detik untuk ID yang sama persis
  const now = Date.now();
  if (lastScanned.id === scannedText && (now - lastScanned.time) < 2000) {
    return;
  }
  lastScanned = { id: scannedText, time: now };

  // Jeda kamera seketika agar tidak scan berulang kali!
  pauseScanner();

  processScan(scannedText);
}

// Logika Pemrosesan Scan

async function processScan(idSiswa, confirm = false) {
  if (isProcessingScan) return; // Cegah double submit dari frontend
  isProcessingScan = true;

  if (!appData.sesiAktif) {
    openScanModal('warning', 'Sesi Belum Dipilih', '-', 'Silakan pilih sesi aktif terlebih dahulu sebelum scan.', '<span class="badge-unpaid">Sesi Kosong</span>', [
      {
        text: 'Tutup & Lanjut',
        class: 'btn-secondary',
        onClick: () => resumeScanner()
      }
    ]);
    playChime('error');
    vibrate([200]);
    isProcessingScan = false;
    return;
  }

  // Validasi Regex ID Siswa
  const regex = /^S\d{3,}$/;
  if (!regex.test(idSiswa)) {
    openScanModal('danger', 'QR Tidak Dikenali', `Format ID: ${idSiswa}`, 'Format QR tidak sesuai (contoh: S001).', '<span class="badge-unpaid">Bukan Kartu Siswa</span>', [
      {
        text: 'Tutup & Lanjut Scan',
        class: 'btn-secondary',
        onClick: () => resumeScanner()
      }
    ]);
    playChime('error');
    vibrate([200]);
    isProcessingScan = false;
    return;
  }

  showFeedback('warning', 'Memproses...', `Memeriksa ID: ${idSiswa}...`);

  try {
    const res = await apiRequest('scan', {
      idSesi: appData.sesiAktif.idSesi,
      idSiswa: idSiswa,
      confirm: confirm,
      autoPaid: isAutoPaidMode
    });

    await handleScanResult(res, idSiswa);

  } catch (err) {
    openScanModal('danger', 'Koneksi Error', `ID: ${idSiswa}`, 'Gagal menghubungi server. Periksa jaringan internet Anda.', '<span class="badge-unpaid">Koneksi Putus</span>', [
      {
        text: 'Coba Lagi Sekarang',
        class: 'btn-primary',
        onClick: () => {
          closeScanModal();
          processScan(idSiswa, confirm);
        }
      },
      {
        text: 'Tutup & Lanjut Scan',
        class: 'btn-secondary',
        onClick: () => resumeScanner()
      }
    ]);
    playChime('error');
    vibrate([200]);
  } finally {
    isProcessingScan = false;
  }
}

let qrFlashTimer = null;
function triggerQrScanFlash() {
  const flashEl = document.getElementById('qrScanFlash');
  if (!flashEl) return;
  clearTimeout(qrFlashTimer);
  flashEl.classList.remove('is-active');
  void flashEl.offsetWidth;
  flashEl.classList.add('is-active');
  qrFlashTimer = setTimeout(() => {
    flashEl.classList.remove('is-active');
  }, 580);
}

async function handleScanResult(res, idSiswa) {
  hideFeedback();

  // 1. Sukses Hadir
  if (res.ok && res.code === 'ok') {
    const record = res.data.record;
    const siswa = res.data.siswa;
    const displayName = siswa.panggilan ? `${siswa.nama} (${siswa.panggilan})` : siswa.nama;
    const tarifText = record.tarif ? `Rp${Number(record.tarif).toLocaleString('id-ID')}` : 'Rp15.000';

    playChime('success');
    vibrate([80]);
    triggerQrScanFlash();

    // Tambahkan ke riwayat tampilan & sinkronkan cache sesi tanpa menandai daftar parsial sebagai fresh
    const isMatchingActive = Boolean(appData.sesiAktif && record.idSesi && appData.sesiAktif.idSesi === record.idSesi);
    if (record.idSesi) {
      bumpAttMutGen(record.idSesi);
    }
    if (isMatchingActive) {
      addAttendanceRecord(record);
      patchCachedAttendanceIfFresh(record.idSesi);
    } else if (record.idSesi) {
      const entry = coachTabCache.attendance.get(record.idSesi);
      if (entry) entry.stale = true;
    }
    invalidateCoachCache(['revenue', 'debtors']);

    // Jika Mode Auto Lunas aktif, pastikan tercatat Lunas (Tunai) secara otomatis
    if (isAutoPaidMode) {
      if (record.statusBayar !== 'Lunas' && Number(record.tarif) > 0) {
        await markQuickPaid(record.idSesi, record.idSiswa);
      }
      showScanToast('success', `${displayName} Hadir & Lunas!`, `Tunai ${tarifText} • Jam: ${record.timestamp}`);
      setTimeout(() => {
        resumeScanner();
      }, 1000);
      return;
    }

    // Jika Mode Cepat aktif, tampilkan toast dan auto-resume tanpa modal
    if (isFastScanMode) {
      showScanToast('success', `${displayName} Hadir!`, `ID: ${record.idSiswa} • Jam: ${record.timestamp}`);
      setTimeout(() => {
        resumeScanner();
      }, 1000);
      return;
    }

    // Tampilkan Pop-up Pembayaran & Jeda Kamera (Mode Detail)
    const sesiTarifNum = Number(record.tarif) || 0;
    const detailActions = [];
    if (sesiTarifNum > 0) {
      detailActions.push({
        text: `Bayar Lunas (Tunai ${tarifText})`,
        class: 'btn-success',
        onClick: async () => {
          await markQuickPaid(record.idSesi, record.idSiswa, null, 'full');
          resumeScanner();
        }
      });
      detailActions.push({
        text: 'Bayar Sebagian (Cicil)',
        class: 'btn-primary',
        onClick: () => {
          closeScanModal();
          openPaymentModal({
            idSesi: record.idSesi,
            idSiswa: record.idSiswa,
            nama: displayName,
            jenis: record.jenis,
            tanggal: (appData.sesiAktif && (appData.sesiAktif.tglEfektif || appData.sesiAktif.tglRencana)) || '',
            tarif: sesiTarifNum,
            jumlahDibayar: Number(record.jumlahDibayar) || 0,
            onAfterSave: () => resumeScanner(),
            onClose: () => resumeScanner()
          });
        }
      });
    }
    detailActions.push({
      text: sesiTarifNum > 0 ? 'Belum Bayar (Lanjut Scan)' : 'Lanjut Scan',
      class: 'btn-secondary',
      onClick: () => {
        resumeScanner();
      }
    });
    openScanModal(
      'success',
      'Kehadiran Tercatat!',
      displayName,
      `ID: ${record.idSiswa} • Jam: ${record.timestamp}`,
      sesiTarifNum > 0 ? `<span class="badge-unpaid">Status: Belum Lunas</span>` : `<span class="badge-paid">Gratis</span>`,
      detailActions,
      getCoachStudentPhotoMeta(record.idSiswa, siswa)
    );
    return;
  }

  // 2. Duplikat (Sudah pernah scan di sesi ini)
  if (res.code === 'duplicate') {
    playChime('duplicate');
    vibrate([100, 50, 100]);

    const existing = sessionAttendanceList.find(a => a.idSiswa === idSiswa);
    const isPaid = existing && existing.statusBayar === 'Lunas';
    const studentName = existing ? existing.nama : (res.data.nama || idSiswa);
    const jamHadir = res.data.timestamp || (existing ? existing.timestamp : '-');

    // Jika Mode Cepat aktif, tampilkan toast peringatan dan auto-resume
    if (isFastScanMode) {
      showScanToast('duplicate', `${studentName} (Sudah Hadir)`, `Discan jam: ${jamHadir} • ${isPaid ? 'Lunas' : 'Belum Lunas'}`);
      setTimeout(() => {
        resumeScanner();
      }, 1200);
      return;
    }

    const actions = [];
    if (!isPaid) {
      actions.push({
        text: 'Tandai Lunas Sekarang',
        class: 'btn-success',
        onClick: async () => {
          await markQuickPaid(appData.sesiAktif.idSesi, idSiswa);
          resumeScanner();
        }
      });
    }
    actions.push({
      text: 'Tutup & Lanjut Scan',
      class: 'btn-secondary',
      onClick: () => {
        resumeScanner();
      }
    });

    openScanModal(
      'warning',
      'Sudah Hadir (Duplikat)',
      studentName,
      `Siswa sudah discan pada jam: ${jamHadir}`,
      isPaid ? `<span class="badge-paid">Status: Lunas</span>` : `<span class="badge-unpaid">Status: Belum Lunas</span>`,
      actions,
      getCoachStudentPhotoMeta(idSiswa, { nama: studentName })
    );
    return;
  }

  // 3. Siswa Nonaktif (Butuh Konfirmasi)
  if (res.code === 'inactive') {
    playChime('duplicate');
    vibrate([100, 50, 100]);

    openScanModal(
      'warning',
      'Siswa Nonaktif',
      `${res.data.nama || idSiswa}`,
      'Siswa ini berstatus Nonaktif di database.',
      `<span class="badge-unpaid">Perlu Konfirmasi</span>`,
      [
        {
          text: 'Tetap Hadirkan',
          class: 'btn-danger',
          onClick: () => {
            closeScanModal();
            processScan(idSiswa, true);
          }
        },
        {
          text: 'Batal (Lanjut Scan)',
          class: 'btn-secondary',
          onClick: () => resumeScanner()
        }
      ],
      getCoachStudentPhotoMeta(idSiswa, res.data)
    );
    return;
  }

  // 4. Sesi sudah selesai & dikunci
  if (res.code === 'session_closed') {
    playChime('duplicate');
    vibrate([150, 50, 150]);
    openScanModal(
      'warning',
      'Sesi Sudah Terkunci',
      appData.sesiAktif ? formatNamaLatihan(appData.sesiAktif.jenis, appData.sesiAktif.keterangan) : 'Sesi Terkunci',
      res.message || 'Sesi ini sudah selesai dan dikunci.',
      `<span class="badge-unpaid">Terkunci</span>`,
      [
        {
          text: 'Pilih Jadwal Lain',
          class: 'btn-primary',
          onClick: () => {
            closeScanModal();
            openSessionPickerModal();
          }
        },
        {
          text: 'Buka Menu Sesi',
          class: 'btn-secondary',
          onClick: () => {
            closeScanModal();
            switchTab('paneKelolaSesi');
          }
        }
      ]
    );
    return;
  }

  // 6. Error Lainnya (Siswa Tidak Ada, Sesi Batal, dsb)
  playChime('error');
  vibrate([250]);

  openScanModal(
    'danger',
    'Scan Ditolak',
    `ID: ${idSiswa}`,
    res.message || 'Terjadi kesalahan saat memproses scan.',
    `<span class="badge-unpaid">Ditolak</span>`,
    [
      {
        text: 'Tutup & Lanjut Scan',
        class: 'btn-secondary',
        onClick: () => resumeScanner()
      }
    ]
  );
}

// Feedback UI Card & Pembayaran

function showFeedback(type, title, desc, actions = []) {
  feedbackCard.style.display = 'block';
  feedbackCard.className = `feedback-card feedback-${type}`;
  feedbackTitle.textContent = title;
  feedbackDesc.textContent = desc;

  feedbackActions.innerHTML = '';
  if (actions.length > 0) {
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.className = `btn ${act.class || 'btn-secondary btn-sm'}`;
      btn.textContent = act.text;
      btn.onclick = act.onClick;
      feedbackActions.appendChild(btn);
    });
  }
}

function hideFeedback() {
  feedbackCard.style.display = 'none';
}

async function markQuickPaid(idSesi, idSiswa, customJumlah = null, mode = null, clientRequestId = null) {
  const reqSessionGen = coachSessionGen;
  showFeedback('warning', 'Menyimpan...', 'Memperbarui status bayar...');
  try {
    const payload = {
      idSesi: idSesi,
      idSiswa: idSiswa,
      metode: 'Tunai'
    };
    if (customJumlah !== null && customJumlah !== undefined && customJumlah !== '') {
      payload.jumlah = Number(customJumlah);
    }
    if (mode) {
      payload.mode = mode;
    }
    if (clientRequestId) {
      payload.clientRequestId = clientRequestId;
    }

    const res = await apiRequest('markPaid', payload);
    if (reqSessionGen !== coachSessionGen) {
      return { ok: false, staleSession: true };
    }

    if (res.ok && res.data) {
      playChime('success');
      vibrate([120]);
      const d = res.data;
      const payState = d.paymentState || getRecordPayState(d);

      bumpAttMutGen(idSesi);
      const isActiveSesi = Boolean(appData.sesiAktif && appData.sesiAktif.idSesi === idSesi);
      const item = isActiveSesi ? sessionAttendanceList.find(a => a.idSesi === idSesi && a.idSiswa === idSiswa) : null;
      if (item) {
        item.statusBayar = d.statusBayar;
        item.paymentState = payState;
        item.jumlahDibayar = d.jumlahDibayar;
        item.sisa = d.sisa !== undefined ? d.sisa : Math.max(0, (Number(item.tarif) || 0) - (Number(d.jumlahDibayar) || 0));
        item.metode = d.metode;
        item.tglBayar = d.tglBayar;
        renderAttendanceList();
        patchCachedAttendanceIfFresh(idSesi);
      } else {
        const cachedSesi = coachTabCache.attendance.get(idSesi);
        if (cachedSesi) cachedSesi.stale = true;
      }
      invalidateCoachCache(['revenue', 'debtors']);

      if (payState === 'Sebagian') {
        showFeedback('success', 'Cicilan Tersimpan', res.message || `Pembayaran sebagian ${idSiswa} tercatat.`);
      } else {
        showFeedback('success', 'Status Lunas (Tunai)', `Pembayaran ${idSiswa} berhasil dilunasi.`);
      }
      return res;
    } else {
      showFeedback('danger', 'Gagal Update', (res && res.message) || 'Gagal mengubah status bayar.');
      return res || { ok: false, message: 'Gagal mengubah status bayar.' };
    }
  } catch (err) {
    if (reqSessionGen !== coachSessionGen) {
      return { ok: false, staleSession: true };
    }
    showFeedback('danger', 'Koneksi Error', 'Gagal menghubungi server untuk update pembayaran.');
    return { ok: false, message: 'Koneksi ke server terputus.' };
  }
}

function openPaymentModal(target) {
  if (!paymentModal || !target || isPaymentSubmitting) return;
  paymentModalSeq++;
  lastModalTriggerEl = document.activeElement;

  const tarif = Math.max(0, Number(target.tarif) || 0);
  const dibayar = Math.max(0, Number(target.jumlahDibayar) || 0);
  const sisa = Math.max(0, target.sisa !== undefined ? Number(target.sisa) : (tarif - dibayar));

  activePaymentTarget = { ...target, tarif, jumlahDibayar: dibayar, sisa, pendingIdemKey: null };

  const sesiLabel = target.jenis ? formatNamaLatihan(target.jenis) : 'Sesi Latihan';
  const tglLabel = target.tanggal ? formatTanggalPendekIndo(target.tanggal) : '';
  if (paymentModalSubtitle) {
    paymentModalSubtitle.textContent = [target.nama || target.idSiswa, sesiLabel, tglLabel].filter(Boolean).join(' • ');
  }
  if (payModalTarif) payModalTarif.textContent = `Rp${tarif.toLocaleString('id-ID')}`;
  if (payModalPaid) payModalPaid.textContent = `Rp${dibayar.toLocaleString('id-ID')}`;
  if (payModalSisa) payModalSisa.textContent = `Rp${sisa.toLocaleString('id-ID')}`;
  if (payFullBtnText) {
    payFullBtnText.textContent = dibayar > 0
      ? `Lunasi Sisa (Rp${sisa.toLocaleString('id-ID')})`
      : `Bayar Lunas (Rp${sisa.toLocaleString('id-ID')})`;
  }
  if (paymentFormAlert) {
    paymentFormAlert.style.display = 'none';
    paymentFormAlert.textContent = '';
  }
  if (inputPartialAmount) {
    inputPartialAmount.value = '';
    inputPartialAmount.max = String(sisa);
    inputPartialAmount.disabled = sisa <= 0;
  }
  if (btnPayFullNow) btnPayFullNow.disabled = sisa <= 0;
  if (btnSavePartialPay) {
    btnSavePartialPay.disabled = sisa <= 0;
    btnSavePartialPay.textContent = 'Simpan Cicilan';
  }

  if (payQuickChips) {
    payQuickChips.innerHTML = '';
    const presets = [5000, 10000, 15000, 20000, 25000].filter(v => v > 0 && v < sisa);
    const halfVal = Math.floor((sisa / 2) / 500) * 500;
    if (halfVal >= 1000 && halfVal < sisa && !presets.includes(halfVal)) {
      presets.unshift(halfVal);
      presets.sort((a, b) => a - b);
    }
    presets.slice(0, 3).forEach((val) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'pay-quick-chip';
      chip.textContent = `Rp${val.toLocaleString('id-ID')}`;
      chip.addEventListener('click', () => {
        if (activePaymentTarget) activePaymentTarget.pendingIdemKey = null;
        if (inputPartialAmount) {
          inputPartialAmount.value = String(val);
          inputPartialAmount.focus();
        }
        if (paymentFormAlert) paymentFormAlert.style.display = 'none';
        if (typeof triggerHaptic === 'function') triggerHaptic(8);
      });
      payQuickChips.appendChild(chip);
    });
    payQuickChips.classList.toggle('hidden', presets.length === 0);
  }

  paymentModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(paymentModal);
}

function closePaymentModal(skipOnClose) {
  if (!paymentModal) return;
  const onCloseCb = (!skipOnClose && activePaymentTarget && typeof activePaymentTarget.onClose === 'function')
    ? activePaymentTarget.onClose
    : null;
  paymentModalSeq++;
  activePaymentTarget = null;
  paymentModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
  if (onCloseCb) onCloseCb();
}

async function submitPaymentFromModal(mode) {
  if (!activePaymentTarget || isPaymentSubmitting) return;
  const target = activePaymentTarget;
  const mySeq = paymentModalSeq;
  if (paymentFormAlert) paymentFormAlert.style.display = 'none';

  let amountToSend = null;
  if (mode === 'add') {
    const rawVal = inputPartialAmount ? Number(inputPartialAmount.value) : NaN;
    if (!isFinite(rawVal) || rawVal <= 0) {
      if (paymentFormAlert) {
        paymentFormAlert.textContent = 'Masukkan nominal cicilan lebih dari Rp0.';
        paymentFormAlert.style.display = 'block';
      }
      if (inputPartialAmount) {
        inputPartialAmount.focus();
        if (typeof triggerShake === 'function') triggerShake(inputPartialAmount);
      }
      return;
    }
    if (rawVal > target.sisa) {
      if (paymentFormAlert) {
        paymentFormAlert.textContent = `Nominal melebihi sisa tagihan Rp${target.sisa.toLocaleString('id-ID')}.`;
        paymentFormAlert.style.display = 'block';
      }
      if (inputPartialAmount) {
        inputPartialAmount.focus();
        if (typeof triggerShake === 'function') triggerShake(inputPartialAmount);
      }
      return;
    }
    amountToSend = Math.round(rawVal);
  }

  const attemptSig = `${target.idSesi}:${target.idSiswa}:${mode}:${amountToSend || 'full'}`;
  if (!target.pendingIdemKey || target.pendingIdemSig !== attemptSig) {
    target.pendingIdemSig = attemptSig;
    target.pendingIdemKey = `PAY_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  const reqSessionGen = coachSessionGen;
  isPaymentSubmitting = true;
  if (btnPayFullNow) btnPayFullNow.disabled = true;
  if (inputPartialAmount) inputPartialAmount.disabled = true;
  if (btnSavePartialPay) {
    btnSavePartialPay.disabled = true;
    btnSavePartialPay.innerHTML = '<span class="spinner"></span> Menyimpan...';
  }

  try {
    const res = await markQuickPaid(target.idSesi, target.idSiswa, amountToSend, mode, target.pendingIdemKey);
    if (reqSessionGen !== coachSessionGen || mySeq !== paymentModalSeq) return;
    if (res && res.ok) {
      target.pendingIdemKey = null;
      const afterCb = target.onAfterSave;
      closePaymentModal(true);
      if (typeof afterCb === 'function') {
        await afterCb(res.data);
      }
    } else if (paymentFormAlert) {
      paymentFormAlert.textContent = (res && res.message) || 'Gagal menyimpan pembayaran.';
      paymentFormAlert.style.display = 'block';
    }
  } finally {
    isPaymentSubmitting = false;
    if (btnSavePartialPay) btnSavePartialPay.textContent = 'Simpan Cicilan';
    if (reqSessionGen === coachSessionGen && mySeq === paymentModalSeq) {
      if (btnPayFullNow) btnPayFullNow.disabled = false;
      if (inputPartialAmount) inputPartialAmount.disabled = false;
      if (btnSavePartialPay) btnSavePartialPay.disabled = false;
    }
  }
}

function promptMarkPaid(item) {
  if (!item) return;
  const payState = getRecordPayState(item);
  if (payState === 'Lunas') {
    showScanToast('info', 'Sudah Lunas', `Siswa ${item.nama} sudah berstatus LUNAS.`);
    return;
  }
  if (payState === '-') {
    showScanToast('info', 'Sesi Gratis', 'Sesi ini tidak memiliki tagihan kas.');
    return;
  }
  openPaymentModal({
    idSesi: item.idSesi,
    idSiswa: item.idSiswa,
    nama: item.nama,
    jenis: item.jenis,
    tanggal: (appData.sesiAktif && (appData.sesiAktif.tglEfektif || appData.sesiAktif.tglRencana)) || '',
    tarif: Number(item.tarif) || 0,
    jumlahDibayar: Number(item.jumlahDibayar) || 0
  });
}

// Manual Search Siswa

function handleManualSearch(e) {
  const query = e.target.value.trim().toLowerCase();
  if (query.length === 0) {
    studentSearchResults.style.display = 'none';
    return;
  }

  const matches = appData.siswa.filter(s => 
    s.nama.toLowerCase().includes(query) ||
    s.panggilan.toLowerCase().includes(query) ||
    s.idSiswa.toLowerCase().includes(query)
  );

  if (matches.length === 0) {
    studentSearchResults.innerHTML = '<div style="padding: 12px; color: var(--text-muted); font-size: 0.9rem;">Tidak ditemukan siswa yang cocok.</div>';
    studentSearchResults.style.display = 'block';
    return;
  }

  studentSearchResults.innerHTML = '';
  matches.forEach(s => {
    const item = document.createElement('div');
    item.className = 'student-item';
    item.innerHTML = `
      <div style="flex: 1; min-width: 0; padding-right: 8px;">
        <strong>${escapeHtml(s.nama)}</strong> ${s.panggilan ? `(${escapeHtml(s.panggilan)})` : ''}
        <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(s.idSiswa)} • ${escapeHtml(s.status)}</div>
      </div>
      <button class="btn btn-primary btn-sm" style="width: auto; flex-shrink: 0;" aria-label="Tandai hadir ${escapeHtml(s.nama)}">Hadir</button>
    `;
    // Tombol Hadir: langsung proses scan
    item.querySelector('button').addEventListener('click', (e) => {
      e.stopPropagation();
      studentSearchResults.style.display = 'none';
      inputManualSearch.value = '';
      pauseScanner();
      processScan(s.idSiswa);
    });
    // Klik baris nama: tampilkan opsi Hadir / Izin / Sakit
    item.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      studentSearchResults.style.display = 'none';
      inputManualSearch.value = '';
      showAttendanceOptions(s);
    });
    studentSearchResults.appendChild(item);
  });

  studentSearchResults.style.display = 'block';
}

// Riwayat Kehadiran Sesi & Filter Roster (escapeHtml tersedia di common.js)

function setRosterFilter(filter) {
  currentRosterFilter = filter || 'hadir';
  rosterFilterBtns.forEach(btn => {
    const isActive = btn.dataset.rosterFilter === currentRosterFilter;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  renderAttendanceList();
}

function addAttendanceRecord(record) {
  // Cegah duplikasi di tampilan lokal
  const existingIdx = sessionAttendanceList.findIndex(a => a.idSiswa === record.idSiswa);
  if (existingIdx !== -1) {
    sessionAttendanceList[existingIdx] = record;
  } else {
    sessionAttendanceList.unshift(record);
  }
  renderAttendanceList();
}

function createAttendedRow(item) {
  const el = document.createElement('div');
  el.className = 'roster-item attended';
  const payState = getRecordPayState(item);
  const isPaid = payState === 'Lunas';
  const isPartial = payState === 'Sebagian';
  const tarif = Number(item.tarif) || 0;
  const dibayar = Number(item.jumlahDibayar) || 0;
  const sisa = Math.max(0, tarif - dibayar);
  const statusHadirLabel = item.statusHadir === 'Izin'
    ? ' <span style="font-size:0.75rem; color:#1565c0; font-weight:700;">(Izin)</span>'
    : item.statusHadir === 'Sakit'
      ? ' <span style="font-size:0.75rem; color:#e65100; font-weight:700;">(Sakit)</span>'
      : '';

  const payIconSvg = isPaid
    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>'
    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>';

  const badgeCls = isPaid ? 'badge-paid' : (isPartial ? 'badge-partial' : 'badge-unpaid');
  const badgeText = isPaid ? 'Lunas' : (isPartial ? 'Sebagian' : (payState === '-' ? 'Gratis' : 'Belum'));
  const timeMeta = isPartial
    ? `Masuk Rp${dibayar.toLocaleString('id-ID')} • Kurang Rp${sisa.toLocaleString('id-ID')}`
    : (item.timestamp || '-');

  el.innerHTML = `
    <div class="roster-item-lead">
      <span class="roster-dot" aria-hidden="true"></span>
      <div style="flex: 1; min-width: 0; padding-right: 6px;">
        <div class="attendance-name">${escapeHtml(item.nama)} (${escapeHtml(item.idSiswa)})${statusHadirLabel}</div>
        <div class="attendance-time">${escapeHtml(timeMeta)}</div>
      </div>
    </div>
    <div class="roster-quick-actions">
      <button type="button" class="${badgeCls} btn-touch-badge" aria-label="Status pembayaran ${escapeHtml(item.nama)}: ${escapeHtml(badgeText)}. Ketuk untuk ubah">
        <span>${escapeHtml(badgeText)}</span>
        ${payIconSvg}
      </button>
      <button type="button" class="btn btn-secondary btn-icon btn-touch-icon" aria-label="Hapus kehadiran ${escapeHtml(item.nama)}" title="Hapus kehadiran">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
      </button>
    </div>
  `;

  el.querySelector('.btn-touch-badge').addEventListener('click', () => {
    promptMarkPaid(item);
  });
  el.querySelector('.btn-touch-icon').addEventListener('click', () => {
    promptDeleteAttendance(item.idSesi, item.idSiswa, item.nama);
  });
  return el;
}

function createUnattendedRow(student) {
  const el = document.createElement('div');
  el.className = 'roster-item unattended';
  const panggilanText = student.panggilan ? ` (${escapeHtml(student.panggilan)})` : '';

  el.innerHTML = `
    <div class="roster-item-lead">
      <span class="roster-dot" aria-hidden="true"></span>
      <div style="flex: 1; min-width: 0; padding-right: 6px;">
        <div class="attendance-name">${escapeHtml(student.nama)}${panggilanText}</div>
        <div class="attendance-time">${escapeHtml(student.idSiswa)} • ${escapeHtml(student.tingkatan || '-')}</div>
      </div>
    </div>
    <div class="roster-quick-actions">
      <button type="button" class="btn btn-primary btn-sm btn-quick-hadir" aria-label="Tandai hadir ${escapeHtml(student.nama)}">Hadir</button>
      <button type="button" class="btn btn-secondary btn-sm btn-quick-izin" aria-label="Catat izin atau sakit ${escapeHtml(student.nama)}">Izin</button>
    </div>
  `;

  const btnHadir = el.querySelector('.btn-quick-hadir');
  btnHadir.addEventListener('click', () => quickMarkStudentPresent(student, btnHadir));

  const btnIzin = el.querySelector('.btn-quick-izin');
  btnIzin.addEventListener('click', () => showAttendanceOptions(student));

  return el;
}

async function quickMarkStudentPresent(student, btnEl) {
  if (!appData.sesiAktif) {
    showScanToast('warning', 'Pilih Jadwal Latihan', 'Silakan pilih jadwal latihan aktif terlebih dahulu.');
    return;
  }
  if (isProcessingScan) return;

  const originalText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '...';
  pauseScanner();

  try {
    await processScan(student.idSiswa);
  } finally {
    if (document.body.contains(btnEl)) {
      btnEl.disabled = false;
      btnEl.textContent = originalText;
    }
  }
}

function renderAttendanceList() {
  const activeStudents = (appData.siswa || []).filter(s => (s.status || '').toLowerCase() === 'aktif');
  const attendedMap = new Map(sessionAttendanceList.map(item => [item.idSiswa, item]));

  const belumList = activeStudents
    .filter(s => !attendedMap.has(s.idSiswa))
    .sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));

  // Gabungkan siswa aktif + siswa nonaktif yang tetap hadir (jika ada) untuk tab Semua
  const allStudentsMap = new Map();
  activeStudents.forEach(s => allStudentsMap.set(s.idSiswa, s));
  sessionAttendanceList.forEach(a => {
    if (!allStudentsMap.has(a.idSiswa)) {
      allStudentsMap.set(a.idSiswa, { idSiswa: a.idSiswa, nama: a.nama, panggilan: '', tingkatan: '-' });
    }
  });
  const semuaList = Array.from(allStudentsMap.values()).sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));

  const activeIdSet = new Set(activeStudents.map(s => s.idSiswa));
  const presentRecords = sessionAttendanceList.filter(a => a.statusHadir === 'Hadir');
  const activePresentCount = presentRecords.filter(a => activeIdSet.has(a.idSiswa)).length;
  const recordedCount = sessionAttendanceList.length;
  const activeCount = activeStudents.length;
  const pct = activeCount > 0 ? Math.min(100, Math.round((activePresentCount / activeCount) * 100)) : 0;

  if (attendanceCount) {
    attendanceCount.textContent = activeCount > 0
      ? `${activePresentCount} dari ${activeCount} Hadir (${pct}%)`
      : `${presentRecords.length} Hadir`;
  }
  if (rosterCountHadir) rosterCountHadir.textContent = recordedCount;
  if (rosterCountBelum) rosterCountBelum.textContent = belumList.length;
  if (rosterCountSemua) rosterCountSemua.textContent = semuaList.length;
  if (rosterProgressFill) {
    rosterProgressFill.style.width = `${pct}%`;
    rosterProgressFill.classList.toggle('is-complete', activeCount > 0 && pct >= 100);
  }

  // Grafik KPI Live Sesi Aktif (Chart 2A Donut + Chart 2B Proporsi Kas Lunas)
  if (window.PSCharts) {
    if (coachLiveDonut) {
      window.PSCharts.renderDonutGauge(coachLiveDonut, {
        size: 50,
        strokeWidth: 5.5,
        percent: pct,
        isEmpty: activeCount === 0,
        centerText: activeCount > 0 ? `${pct}%` : '-',
        color: pct >= 85 ? 'var(--success)' : 'var(--primary)',
        ariaLabel: activeCount > 0
          ? `Kehadiran sesi aktif ${activePresentCount} dari ${activeCount} siswa aktif (${pct} persen)`
          : 'Belum ada data kehadiran siswa'
      });
    }
    if (coachLivePayBar) {
      const tarifSesi = appData.sesiAktif && appData.sesiAktif.tarif !== undefined && appData.sesiAktif.tarif !== null
        ? Number(appData.sesiAktif.tarif)
        : (appData.tarif.umum || 15000);
      const lunasCount = presentRecords.filter(a => a.statusBayar === 'Lunas').length;
      const belumBayarCount = presentRecords.filter(a => a.statusBayar !== 'Lunas').length;
      const isFreeSession = tarifSesi === 0;

      if (presentRecords.length === 0) {
        window.PSCharts.renderProportionBar(coachLivePayBar, {
          leftVal: 0,
          rightVal: 0,
          leftText: `0/${activeCount} hadir`,
          rightText: isFreeSession ? 'Tanpa iuran' : 'Belum ada hadir',
          ariaLabel: 'Belum ada siswa hadir pada sesi ini'
        });
      } else if (isFreeSession) {
        window.PSCharts.renderProportionBar(coachLivePayBar, {
          leftVal: activePresentCount,
          rightVal: Math.max(0, activeCount - activePresentCount),
          leftClass: 'prop-fill-primary',
          rightClass: 'prop-fill-warning',
          leftText: `${activePresentCount}/${activeCount} hadir`,
          rightText: 'Sesi tanpa iuran',
          ariaLabel: `${activePresentCount} dari ${activeCount} siswa aktif hadir pada sesi tanpa iuran`
        });
      } else {
        window.PSCharts.renderProportionBar(coachLivePayBar, {
          leftVal: lunasCount,
          rightVal: belumBayarCount,
          leftText: `${presentRecords.length} hadir • ${lunasCount} lunas`,
          rightText: `${belumBayarCount} belum`,
          ariaLabel: `Rasio kas siswa hadir: ${lunasCount} lunas dan ${belumBayarCount} belum lunas`
        });
      }
    }
  }

  attendanceList.innerHTML = '';

  if (currentRosterFilter === 'hadir') {
    if (sessionAttendanceList.length === 0) {
      attendanceList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Belum ada siswa yang discan pada sesi ini.</p>';
      return;
    }
    sessionAttendanceList.forEach(item => {
      attendanceList.appendChild(createAttendedRow(item));
    });
    return;
  }

  if (currentRosterFilter === 'belum') {
    if (belumList.length === 0) {
      attendanceList.innerHTML = '<p style="font-size: 0.85rem; color: var(--success); text-align: center; padding: 14px 0; font-weight: 700;">Semua siswa aktif sudah tercatat pada sesi ini.</p>';
      return;
    }
    belumList.forEach(student => {
      attendanceList.appendChild(createUnattendedRow(student));
    });
    return;
  }

  // Filter: 'semua'
  if (semuaList.length === 0) {
    attendanceList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Data siswa belum tersedia.</p>';
    return;
  }
  semuaList.forEach(student => {
    const attendedRecord = attendedMap.get(student.idSiswa);
    if (attendedRecord) {
      attendanceList.appendChild(createAttendedRow(attendedRecord));
    } else {
      attendanceList.appendChild(createUnattendedRow(student));
    }
  });
}

// M3: Opsi Kehadiran Manual (Hadir/Izin/Sakit)

function showAttendanceOptions(siswa) {
  if (!appData.sesiAktif) {
    showScanToast('warning', 'Pilih Jadwal Latihan', 'Silakan pilih jadwal latihan aktif terlebih dahulu.');
    return;
  }
  openScanModal(
    'warning',
    'Catat Kehadiran Manual',
    `${siswa.nama} ${siswa.panggilan ? '(' + siswa.panggilan + ')' : ''}`,
    `ID: ${siswa.idSiswa} • Pilih status kehadiran`,
    `<span class="badge-unpaid">Pilih Status</span>`,
    [
      {
        text: 'Hadir (Siswa Hadir)',
        class: 'btn-primary',
        onClick: () => {
          closeScanModal();
          pauseScanner();
          processScan(siswa.idSiswa);
        }
      },
      {
        text: 'Izin (Ada Keperluan)',
        class: 'btn-secondary',
        onClick: async () => {
          closeScanModal();
          await submitSetAttendance(siswa.idSiswa, 'Izin', siswa.nama);
        }
      },
      {
        text: 'Sakit (Tidak Enak Badan)',
        class: 'btn-secondary',
        onClick: async () => {
          closeScanModal();
          await submitSetAttendance(siswa.idSiswa, 'Sakit', siswa.nama);
        }
      },
      {
        text: 'Batal',
        class: 'btn-secondary',
        onClick: () => resumeScanner()
      }
    ],
    getCoachStudentPhotoMeta(siswa.idSiswa, siswa)
  );
}

async function submitSetAttendance(idSiswa, statusHadir, namaDisplay) {
  showFeedback('warning', 'Menyimpan...', `Mencatat ${statusHadir} untuk ${namaDisplay}...`);
  try {
    const res = await apiRequest('setAttendance', {
      idSesi: appData.sesiAktif.idSesi,
      idSiswa: idSiswa,
      statusHadir: statusHadir
    });
    if (res.ok) {
      playChime('success');
      vibrate([150]);
      invalidateCoachCache(['revenue', 'debtors', 'attendance']);
      await loadSessionAttendance(appData.sesiAktif.idSesi, { force: true });
      showFeedback('success', `${statusHadir} Tercatat`, `${namaDisplay} dicatat ${statusHadir}.`);
    } else {
      showFeedback('danger', 'Gagal', res.message || 'Gagal menyimpan status.');
    }
  } catch (err) {
    showFeedback('danger', 'Koneksi Error', 'Gagal menghubungi server.');
  }
  resumeScanner();
}

// M3: Hapus Kehadiran

function promptDeleteAttendance(idSesi, idSiswa, nama) {
  openScanModal(
    'danger',
    'Hapus Kehadiran?',
    nama,
    `ID: ${idSiswa} • Sesi: ${idSesi}`,
    `<span class="badge-unpaid">Konfirmasi Hapus</span>`,
    [
      {
        text: 'Ya, Hapus',
        class: 'btn-danger',
        onClick: async () => {
          closeScanModal();
          await submitDeleteAttendance(idSesi, idSiswa, nama);
        }
      },
      {
        text: 'Batal',
        class: 'btn-secondary',
        onClick: () => closeScanModal()
      }
    ]
  );
}

async function submitDeleteAttendance(idSesi, idSiswa, namaDisplay) {
  showFeedback('warning', 'Menghapus...', `Menghapus kehadiran ${namaDisplay}...`);
  try {
    const res = await apiRequest('deleteAttendance', { idSesi, idSiswa });
    if (res.ok) {
      playChime('success');
      vibrate([150]);
      // Hapus dari daftar lokal & sinkronkan cache hanya jika sesi masih aktif (tanpa menandai parsial sebagai fresh)
      bumpAttMutGen(idSesi);
      if (appData.sesiAktif && appData.sesiAktif.idSesi === idSesi) {
        sessionAttendanceList = sessionAttendanceList.filter(a => a.idSiswa !== idSiswa);
        renderAttendanceList();
        patchCachedAttendanceIfFresh(idSesi);
      } else {
        const cachedSesi = coachTabCache.attendance.get(idSesi);
        if (cachedSesi) cachedSesi.stale = true;
      }
      invalidateCoachCache(['revenue', 'debtors']);
      showFeedback('success', 'Kehadiran Dihapus', `${namaDisplay} telah dihapus dari sesi ini.`);
    } else {
      showFeedback('danger', 'Gagal Hapus', res.message || 'Gagal menghapus.');
    }
  } catch (err) {
    showFeedback('danger', 'Koneksi Error', 'Gagal menghubungi server.');
  }
}

// M3: Tutup Sesi

async function handleCloseSession() {
  if (!appData.sesiAktif) {
    showScanToast('warning', 'Tidak Ada Jadwal Aktif', 'Tidak ada jadwal latihan aktif yang bisa diselesaikan.');
    return;
  }
  const sesi = appData.sesiAktif;
  const tglTutup = sesi.tglEfektif || sesi.tglRencana;
  const agreed = await openConfirmModal({
    title: 'Kunci Presensi Latihan',
    message: `Selesaikan latihan ini dan kunci daftar presensi?\n\nJadwal: ${formatNamaLatihan(sesi.jenis, sesi.keterangan)}\nTanggal: ${formatTanggalIndo(tglTutup)}\nTotal hadir: ${sessionAttendanceList.length} siswa.\n\nSetelah dikunci, scan QR untuk sesi ini akan ditutup.`,
    confirmText: 'Selesaikan & Kunci',
    cancelText: 'Batal',
    variant: 'primary'
  });
  if (!agreed) return;
  const lockSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
  btnCloseSession.disabled = true;
  btnCloseSession.innerHTML = '<span class="spinner" style="border-color: rgba(123,19,23,0.25); border-top-color: var(--primary);"></span> Mengunci presensi...';
  showFeedback('warning', 'Mengunci Presensi...', `Menyimpan status selesai untuk ${formatNamaLatihan(sesi.jenis, sesi.keterangan)}...`);
  try {
    const res = await apiRequest('updateSession', {
      idSesi: sesi.idSesi,
      statusSesi: 'Terlaksana'
    });
    if (res.ok) {
      playChime('success');
      vibrate([200, 100, 200]);
      // Update data sesi di local state
      if (res.data && res.data.sesi) {
        appData.sesiAktif = res.data.sesi;
        // Update juga di daftar sesi
        const idx = appData.sesi.findIndex(s => s.idSesi === sesi.idSesi);
        if (idx !== -1) appData.sesi[idx] = res.data.sesi;
        renderSessionInfo();
      }
      invalidateCoachCache(['revenue', 'debtors']);
      showFeedback('success', 'Latihan Selesai & Terkunci', `Presensi ${formatNamaLatihan(sesi.jenis, sesi.keterangan)} berhasil dikunci.`);
      btnCloseSession.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right: 6px;" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>Sesi Selesai &amp; Terkunci';
    } else {
      showFeedback('danger', 'Gagal Kunci Presensi', res.message || 'Gagal mengubah status sesi.');
      btnCloseSession.disabled = false;
      btnCloseSession.innerHTML = `${lockSvg}Selesai &amp; Kunci Sesi`;
    }
  } catch (err) {
    showFeedback('danger', 'Koneksi Error', 'Gagal menghubungi server.');
    btnCloseSession.disabled = false;
    btnCloseSession.innerHTML = `${lockSvg}Selesai &amp; Kunci Sesi`;
  }
}

// M4: Navigasi Tab

function switchTab(tabId) {
  if (!tabId) return;

  const currentNavTabs = document.querySelectorAll('.bottom-nav-item');
  let changed = false;
  currentNavTabs.forEach(btn => {
    const isActive = btn.dataset.tab === tabId;
    if (isActive && !btn.classList.contains('active')) changed = true;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  if (changed && typeof triggerHaptic === 'function') triggerHaptic(8);
  if (bottomNav && typeof syncSlidingIndicator === 'function') {
    syncSlidingIndicator(bottomNav, { activeSelector: '.bottom-nav-item.active', thumbClass: 'thumb-nav' });
  }
  const currentPanes = document.querySelectorAll('.tab-pane');
  currentPanes.forEach(pane => {
    pane.classList.toggle('hidden', pane.id !== tabId);
  });

  window.scrollTo({ top: 0, behavior: 'instant' });
  if (window.history && typeof window.history.replaceState === 'function') {
    try { window.history.replaceState(null, '', '#' + tabId); } catch (e) {}
  }

  if (tabId === 'panePresensi') {
    resumeScanner();
  } else {
    pauseScanner();
  }

  if (tabId === 'panePendapatan') {
    const bulan = (inputMonthRevenue && inputMonthRevenue.value) || (appData.today ? appData.today.substring(0, 7) : new Date().toISOString().substring(0, 7));
    loadRevenueMonth(bulan);
  } else if (tabId === 'paneTunggakan') {
    loadDebtors();
  } else if (tabId === 'paneKelolaSesi') {
    renderSessionsManage();
  } else if (tabId === 'panePrestasi') {
    loadCoachPrestasi();
    if (coachPrestasiFilterTabs && typeof syncSlidingIndicator === 'function') {
      requestAnimationFrame(() => {
        syncSlidingIndicator(coachPrestasiFilterTabs, { activeSelector: '.filter-pill-btn.active', thumbClass: 'thumb-filter', instant: true });
      });
    }
  }
}

// M4: Pendapatan & Rekap Bulanan (dengan SWR Cache)

async function loadRevenueMonth(month, opts = {}) {
  const force = Boolean(opts && opts.force);
  if (!month) {
    month = appData.today ? appData.today.substring(0, 7) : new Date().toISOString().substring(0, 7);
  }
  const reqSeq = ++revenueLoadSeq;
  const reqMutGen = coachMutationGen.revenue;
  const ticket = ++coachFetchTicket;
  const cached = coachTabCache.revenue.get(month);
  const isFresh = Boolean(cached && !cached.stale && (Date.now() - cached.fetchedAt) < COACH_CACHE_TTL_MS);

  if (!force && cached && cached.data) {
    renderRevenueData(cached.data, month);
    if (isFresh) {
      if (btnRefreshRevenue) {
        btnRefreshRevenue.disabled = false;
        btnRefreshRevenue.classList.remove('is-spinning');
      }
      return;
    }
  } else if (!cached || force) {
    if (!cached) {
      cachedRevenueData = null;
      if (coachRevenueChart) {
        coachRevenueChart.innerHTML = '<div class="skeleton-line w-60" style="margin: 6px 0;"></div><div class="skeleton-line w-85" style="margin: 6px 0;"></div>';
      }
      tableRevenuePerSesiBody.innerHTML = '<tr><td colspan="5"><div class="skeleton-line w-85" style="margin: 6px 0;"></div><div class="skeleton-line w-60" style="margin: 6px 0;"></div></td></tr>';
    }
  }

  if (btnRefreshRevenue) {
    btnRefreshRevenue.disabled = true;
    btnRefreshRevenue.classList.add('is-spinning');
  }
  let refreshedOk = false;
  try {
    const res = await apiRequest('revenueMonth', { bulan: month });
    if (reqSeq !== revenueLoadSeq) return;
    if (res.ok && res.data) {
      if (reqMutGen !== coachMutationGen.revenue) return;
      const latestEntry = coachTabCache.revenue.get(month);
      if (latestEntry && (latestEntry.ticket || 0) > ticket) return;
      coachTabCache.revenue.set(month, { data: res.data, fetchedAt: Date.now(), stale: false, ticket });
      renderRevenueData(res.data, month);
      refreshedOk = true;
    } else if (!cached) {
      if (coachRevenueChart) {
        coachRevenueChart.innerHTML = `<div class="chart-empty-card"><div class="chart-empty-title">Gagal memuat grafik</div><div class="chart-empty-desc">${escapeHtml(res.message || 'Coba muat ulang beberapa saat lagi.')}</div></div>`;
      }
      tableRevenuePerSesiBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger); padding: 12px 0;">${escapeHtml(res.message || 'Gagal memuat data.')}</td></tr>`;
    }
  } catch (err) {
    if (reqSeq !== revenueLoadSeq) return;
    if (!cached) {
      if (coachRevenueChart) {
        coachRevenueChart.innerHTML = '<div class="chart-empty-card"><div class="chart-empty-title">Koneksi terputus</div><div class="chart-empty-desc">Periksa koneksi internet lalu tekan tombol muat ulang.</div></div>';
      }
      tableRevenuePerSesiBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--danger); padding: 12px 0;">Koneksi gagal.</td></tr>';
    }
  } finally {
    if (reqSeq === revenueLoadSeq && btnRefreshRevenue) {
      btnRefreshRevenue.disabled = false;
      btnRefreshRevenue.classList.remove('is-spinning');
      if (force && refreshedOk && typeof flashRefreshDone === 'function') {
        flashRefreshDone(btnRefreshRevenue);
      }
    }
  }
}

function formatBulanIndo(ym) {
  const bulanNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return ym || '-';
  const idx = parseInt(parts[1], 10) - 1;
  return `${bulanNames[idx] || parts[1]} ${parts[0]}`;
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if (!ok) throw new Error('Copy fallback gagal');
}

async function copyRevenueReportWA() {
  if (!cachedRevenueData || !cachedRevenueData.ringkasan) {
    showScanToast('duplicate', 'Data Belum Siap', 'Tunggu data pendapatan selesai dimuat.');
    return;
  }

  const r = cachedRevenueData.ringkasan;
  const perSesi = cachedRevenueData.perSesi || [];
  const bulanLabel = formatBulanIndo(cachedRevenueData.bulan);
  const sesiLines = perSesi.map(s => {
    const tglIndo = formatTanggalIndo(s.tanggal);
    const namaSesi = formatNamaLatihan(s.jenis, s.keterangan);
    return `- ${namaSesi} (${tglIndo}): ${s.jumlahHadir} siswa | Masuk: Rp${s.diterima.toLocaleString('id-ID')}${s.piutang > 0 ? ` | Belum: Rp${s.piutang.toLocaleString('id-ID')}` : ''}`;
  }).join('\n');

  const lines = [
    '*LAPORAN REKAP KAS LATIHAN SILAT PUTRA SETIA*',
    'Cabang Rawa Bebek',
    `Periode: *${bulanLabel}*`,
    '------------------------',
    `Total Siswa Hadir: *${r.total.totalHadir} siswa*`,
    `Total Sesi Terlaksana: *${r.total.jumlahSesi} sesi latihan*`,
    '',
    `*Kas Masuk (Lunas): Rp${r.total.diterima.toLocaleString('id-ID')}*`,
    `Iuran Belum Lunas: Rp${r.total.piutang.toLocaleString('id-ID')}`
  ];

  const hasTambahan = r.tambahan && (r.tambahan.jumlahSesi > 0 || r.tambahan.totalHadir > 0 || r.tambahan.diterima > 0 || r.tambahan.piutang > 0);
  const hasUjian = r.ujian && (r.ujian.jumlahSesi > 0 || r.ujian.totalHadir > 0 || r.ujian.diterima > 0 || r.ujian.piutang > 0);

  if (hasTambahan || hasUjian) {
    lines.push('------------------------', '*Rincian Per Kategori:*');
    lines.push(`- Latihan Reguler: ${r.umum.totalHadir} hadir (${r.umum.jumlahSesi} sesi), Rp${r.umum.diterima.toLocaleString('id-ID')}`);
    if (hasTambahan) {
      lines.push(`- Latihan Tambahan: ${r.tambahan.totalHadir} hadir (${r.tambahan.jumlahSesi} sesi), Rp${r.tambahan.diterima.toLocaleString('id-ID')}`);
    }
    if (hasUjian) {
      lines.push(`- Ujian Kenaikan Tingkat: ${r.ujian.totalHadir} hadir (${r.ujian.jumlahSesi} sesi), Rp${r.ujian.diterima.toLocaleString('id-ID')}`);
    }
  }

  if (sesiLines) {
    lines.push('', '*Rincian Sesi Latihan:*', sesiLines);
  }
  lines.push('', `Dilaporkan oleh: Pelatih *${currentUser.nama || 'Putra Setia'}*`, 'Semoga berkah untuk kemajuan persilatan kita bersama. Aamiin.');

  const originalHtml = btnCopyReportWA.innerHTML;
  try {
    await copyTextToClipboard(lines.join('\n'));
    playChime('success');
    vibrate([80]);
    showScanToast('success', 'Rekap Disalin', 'Siap di-paste ke grup WhatsApp.');
    btnCopyReportWA.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Tersalin ke Clipboard!</span>';
    setTimeout(() => {
      if (btnCopyReportWA) btnCopyReportWA.innerHTML = originalHtml;
    }, 2400);
  } catch (err) {
    showScanToast('error', 'Gagal Menyalin', 'Browser tidak mengizinkan akses clipboard.');
  }
}

// Tabel rekap kas (helpers format tersedia di common.js)

function renderRevenueData(data, month) {
  cachedRevenueData = {
    bulan: month || (inputMonthRevenue ? inputMonthRevenue.value : ''),
    ...data
  };

  const r = data.ringkasan;
  const perSesi = data.perSesi || [];
  const totalDiterima = Number(r.total.diterima) || 0;
  const totalPiutang = Number(r.total.piutang) || 0;
  const totalHadir = Number(r.total.totalHadir) || 0;
  const jumlahSesi = Number(r.total.jumlahSesi) || 0;

  revTotalHadir.textContent = `${totalHadir} Siswa`;
  revTotalSesi.textContent = `${jumlahSesi} Sesi`;
  revTotalDiterima.textContent = `Rp${totalDiterima.toLocaleString('id-ID')}`;
  revTotalPiutang.textContent = `Rp${totalPiutang.toLocaleString('id-ID')}`;

  if (revAvgHadir) {
    const qualifiedSessions = perSesi.filter(s => {
      if (s.statusSesi === 'Batal') return false;
      const hasActivity = (Number(s.jumlahHadir) || 0) > 0 || (Number(s.diterima) || 0) > 0 || (Number(s.piutang) || 0) > 0;
      return s.statusSesi === 'Terlaksana' || hasActivity;
    });
    const denom = qualifiedSessions.length;
    const avgVal = denom > 0 ? Math.round(totalHadir / denom) : 0;
    revAvgHadir.textContent = denom > 0 ? `${avgVal} Siswa` : '-';
  }

  if (revCollectionBar && window.PSCharts) {
    const totalTagihan = totalDiterima + totalPiutang;
    const kolektPct = totalTagihan > 0 ? Math.round((totalDiterima / totalTagihan) * 100) : 0;
    window.PSCharts.renderProportionBar(revCollectionBar, {
      leftVal: totalDiterima,
      rightVal: totalPiutang,
      leftText: totalTagihan > 0 ? `Kolektibilitas ${kolektPct}%` : 'Kolektibilitas -',
      rightText: totalTagihan > 0
        ? (totalPiutang > 0 ? `Sisa Rp${totalPiutang.toLocaleString('id-ID')}` : '100% Lunas')
        : 'Belum ada transaksi',
      ariaLabel: totalTagihan > 0
        ? `Rasio kolektibilitas kas bulan ini ${kolektPct} persen lunas`
        : 'Belum ada transaksi kas pada bulan ini'
    });
  }

  if (coachRevenueChart && window.PSCharts) {
    window.PSCharts.renderCoachRevenueChart(coachRevenueChart, perSesi, 'kas');
  }

  // Tampilkan breakdown kategori hanya jika pada bulan terpilih ada sesi Tambahan atau Ujian.
  if (revCategoryBreakdown) {
    const activeCategories = [];
    const hasTambahan = r.tambahan && (r.tambahan.jumlahSesi > 0 || r.tambahan.totalHadir > 0 || r.tambahan.diterima > 0 || r.tambahan.piutang > 0);
    const hasUjian = r.ujian && (r.ujian.jumlahSesi > 0 || r.ujian.totalHadir > 0 || r.ujian.diterima > 0 || r.ujian.piutang > 0);

    if (hasTambahan || hasUjian) {
      activeCategories.push({ label: 'Latihan Reguler', data: r.umum });
      if (hasTambahan) activeCategories.push({ label: 'Latihan Tambahan', data: r.tambahan });
      if (hasUjian) activeCategories.push({ label: 'Ujian Kenaikan Tingkat', data: r.ujian });

      revCategoryBreakdown.innerHTML = `
        <h3 class="sheet-title" style="font-size: 0.96rem; margin-bottom: 8px;">Ringkasan Per Kategori</h3>
        <div class="rev-category-list" style="margin-bottom: 0;">
          ${activeCategories.map(cat => `
            <div class="rev-category-row">
              <div class="rev-category-head">
                <span class="rev-category-name">${escapeHtml(cat.label)}</span>
                <span class="rev-category-count">${cat.data.totalHadir} Hadir • ${cat.data.jumlahSesi} Sesi</span>
              </div>
              <div class="rev-category-money">
                <span class="rev-money-in">Masuk: Rp${cat.data.diterima.toLocaleString('id-ID')}</span>
                <span class="rev-money-due ${cat.data.piutang === 0 ? 'is-zero' : ''}">Belum: Rp${cat.data.piutang.toLocaleString('id-ID')}</span>
              </div>
            </div>
          `).join('')}
        </div>
      `;
      revCategoryBreakdown.classList.remove('hidden');
    } else {
      revCategoryBreakdown.innerHTML = '';
      revCategoryBreakdown.classList.add('hidden');
    }
  }

  // Tabel per sesi
  if (!data.perSesi || data.perSesi.length === 0) {
    tableRevenuePerSesiBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 12px 0;">Tidak ada sesi di bulan ini.</td></tr>';
    return;
  }

  tableRevenuePerSesiBody.innerHTML = '';
  data.perSesi.forEach(s => {
    const tr = document.createElement('tr');
    const badgeInfo = getSessionBadgeInfo(s.jenis);
    const badgeColor = s.jenis === 'Tambahan' ? 'color: #4A3700;' : (s.jenis === 'Ujian' ? 'color: #8A2C00;' : 'color: var(--primary);');
    const statusLabel = s.statusSesi === 'Terlaksana' ? 'Selesai' : s.statusSesi === 'Batal' ? 'Batal' : '';
    tr.innerHTML = `
      <td><strong style="${badgeColor}">${escapeHtml(badgeInfo.label)}</strong> ${statusLabel ? `<span style="font-size: 0.72rem; color: var(--text-muted);">(${statusLabel})</span>` : ''}</td>
      <td>${escapeHtml(formatTanggalPendekIndo(s.tanggal))}</td>
      <td><strong>${s.jumlahHadir}</strong></td>
      <td class="text-success" style="font-weight: 600;">Rp${s.diterima.toLocaleString('id-ID')}</td>
      <td class="${s.piutang > 0 ? 'text-danger' : 'text-muted'}" style="font-weight: 600;">Rp${s.piutang.toLocaleString('id-ID')}</td>
    `;
    tableRevenuePerSesiBody.appendChild(tr);
  });
}

// Daftar Tunggakan Siswa

function buildWaBillingUrl(debtor) {
  const phone = formatWaPhone(debtor.noHpWali);
  if (!phone) return '';
  const rincian = (debtor.sesiList || []).map(item => {
    const dibayar = Number(item.jumlahDibayar) || 0;
    const partInfo = dibayar > 0
      ? `sisa Rp${item.sisa.toLocaleString('id-ID')} (sudah masuk Rp${dibayar.toLocaleString('id-ID')})`
      : `Rp${item.sisa.toLocaleString('id-ID')}`;
    return `• ${formatNamaLatihan(item.jenis)} (${formatTanggalIndo(item.tanggal)}): ${partInfo}`;
  }).join('\n');

  const msg = [
    `Assalamu'alaikum Warahmatullahi Wabarakatuh.`,
    `Semoga Ayah/Bunda dari ananda *${debtor.nama}* selalu dalam keadaan sehat dan berkah.`,
    '',
    `Mohon izin kami menginformasikan catatan iuran kas latihan Silat Putra Setia Rawa Bebek yang belum terselesaikan sebanyak *${debtor.jumlahSesi} sesi latihan* dengan sisa total *Rp${debtor.totalTunggakan.toLocaleString('id-ID')}*:`,
    rincian,
    '',
    'Iuran kas ini digunakan untuk pemeliharaan fasilitas dan operasional latihan ananda.',
    'Pembayaran dapat diserahkan langsung secara tunai kepada pelatih pada jadwal latihan berikutnya.',
    '',
    'Terima kasih banyak atas perhatian dan dukungan Ayah/Bunda.',
    `Wassalamu'alaikum Warahmatullahi Wabarakatuh.`,
    '',
    `Salam hormat,`,
    `Pelatih ${currentUser.nama || 'Putra Setia Rawa Bebek'}`
  ].join('\n');

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

async function loadDebtors(opts = {}) {
  const force = Boolean(opts && opts.force);
  const reqSeq = ++debtorsLoadSeq;
  const reqMutGen = coachMutationGen.debtors;
  const ticket = ++coachFetchTicket;
  const cached = coachTabCache.debtors;
  const isFresh = Boolean(cached.data && !cached.stale && (Date.now() - cached.fetchedAt) < COACH_CACHE_TTL_MS);

  if (!force && cached.data) {
    renderDebtorsList(cached.data);
    if (isFresh) {
      if (btnRefreshDebtors) {
        btnRefreshDebtors.disabled = false;
        btnRefreshDebtors.classList.remove('is-spinning');
      }
      return true;
    }
  } else if (!cached.data) {
    debtorsList.innerHTML = typeof renderSkeletonRows === 'function'
      ? renderSkeletonRows(3)
      : '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Memuat daftar tunggakan...</p>';
    debtorSummaryText.textContent = 'Memuat catatan kas...';
  }

  if (btnRefreshDebtors) {
    btnRefreshDebtors.disabled = true;
    btnRefreshDebtors.classList.add('is-spinning');
  }
  let refreshedOk = false;
  try {
    const res = await apiRequest('debtors');
    if (reqSeq !== debtorsLoadSeq) return false;
    if (res.ok && res.data) {
      if (reqMutGen !== coachMutationGen.debtors) return false;
      if ((coachTabCache.debtors.ticket || 0) > ticket) return true;
      coachTabCache.debtors = { data: res.data, fetchedAt: Date.now(), stale: false, ticket };
      renderDebtorsList(res.data);
      refreshedOk = true;
    } else if (!cached.data) {
      debtorsList.innerHTML = `<p style="font-size: 0.85rem; color: var(--danger); text-align: center; padding: 12px 0;">${escapeHtml(res.message || 'Gagal memuat catatan kas.')}</p>`;
    }
  } catch (err) {
    if (reqSeq !== debtorsLoadSeq) return false;
    if (!cached.data) {
      debtorsList.innerHTML = '<p style="font-size: 0.85rem; color: var(--danger); text-align: center; padding: 12px 0;">Koneksi gagal. Periksa jaringan internet Anda.</p>';
    }
  } finally {
    if (reqSeq === debtorsLoadSeq && btnRefreshDebtors) {
      btnRefreshDebtors.disabled = false;
      btnRefreshDebtors.classList.remove('is-spinning');
      if (force && refreshedOk && typeof flashRefreshDone === 'function') {
        flashRefreshDone(btnRefreshDebtors);
      }
    }
  }
  return refreshedOk;
}

function renderDebtorsList(data) {
  if (!data) return;
  cachedDebtorsData = data;
  debtorSummaryText.textContent = `${data.totalSiswa} Siswa Belum Lunas • Total Rp${data.totalTunggakan.toLocaleString('id-ID')}`;

  if (!data.debtors || data.debtors.length === 0) {
    debtorsList.innerHTML = `
      <div style="text-align: center; padding: 20px 12px; color: var(--success);">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-bottom: 8px;" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
        <p style="font-size: 0.9rem; font-weight: 700;">Semua siswa sudah lunas.</p>
      </div>
    `;
    return;
  }

  const query = inputSearchDebtors ? inputSearchDebtors.value.trim().toLowerCase() : '';
  const visibleDebtors = query
    ? data.debtors.filter(d =>
        (d.nama || '').toLowerCase().includes(query) ||
        (d.panggilan || '').toLowerCase().includes(query) ||
        (d.idSiswa || '').toLowerCase().includes(query)
      )
    : data.debtors;

  if (visibleDebtors.length === 0) {
    debtorsList.innerHTML = `<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 16px 0;">Tidak ada siswa dengan nama/ID "${escapeHtml(query)}" di daftar belum lunas.</p>`;
    return;
  }

  const waSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5.016l-1.406 5.156 5.281-1.375c1.484.813 3.109 1.25 4.75 1.25 5.516 0 9.969-4.453 9.969-9.969s-4.453-10.047-9.969-10.047zm5.797 14.125c-.25.703-1.438 1.344-1.984 1.422-.516.078-1.156.109-1.875-.125-.453-.141-1.016-.344-1.719-.641-2.969-1.281-4.906-4.297-5.063-4.5-.141-.203-1.203-1.609-1.203-3.063s.766-2.172 1.031-2.469c.266-.297.578-.375.781-.375.188 0 .391 0 .563.016.188.016.438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.406-.469.547-.156.156-.328.328-.141.641.188.313.844 1.391 1.797 2.25 1.234 1.094 2.281 1.438 2.594 1.594.313.156.5.125.688-.094.188-.219.813-.938 1.031-1.266.219-.328.422-.266.719-.156.297.109 1.875.891 2.203 1.047.328.156.547.234.625.359.078.125.078.734-.172 1.438z"/></svg>';

  debtorsList.innerHTML = '';
  visibleDebtors.forEach(d => {
    const card = document.createElement('div');
    card.className = 'debtor-card';

    const header = document.createElement('div');
    header.className = 'debtor-header';
    header.innerHTML = `
      <div style="flex: 1; min-width: 0;">
        <div class="debtor-name">${escapeHtml(d.nama)} ${d.panggilan ? '(' + escapeHtml(d.panggilan) + ')' : ''}</div>
        <div class="debtor-meta">${escapeHtml(d.idSiswa)} ${d.tingkatan ? '• ' + escapeHtml(d.tingkatan) : ''} • ${d.jumlahSesi} sesi</div>
      </div>
      <div class="debtor-amount">Rp${d.totalTunggakan.toLocaleString('id-ID')}</div>
    `;
    card.appendChild(header);

    const sessionsContainer = document.createElement('div');
    d.sesiList.forEach(item => {
      const dibayar = Number(item.jumlahDibayar) || 0;
      const isPartial = dibayar > 0 || item.paymentState === 'Sebagian';
      const row = document.createElement('div');
      row.className = 'debtor-session-item';
      row.innerHTML = `
        <div style="flex: 1; min-width: 0; padding-right: 8px;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <strong>${escapeHtml(formatNamaLatihan(item.jenis))}</strong>
            ${isPartial ? '<span class="badge-partial-inline">Sebagian</span>' : ''}
          </div>
          <div style="font-size: 0.77rem; color: var(--text-secondary); margin-top: 2px;">${escapeHtml(formatTanggalPendekIndo(item.tanggal))}${isPartial ? ` • Masuk Rp${dibayar.toLocaleString('id-ID')} / Rp${item.tarif.toLocaleString('id-ID')}` : ''}</div>
        </div>
        <div class="debtor-session-actions" style="text-align: right; flex-shrink: 0;">
          <div style="font-weight: 800; color: var(--danger); font-size: 0.84rem; margin-bottom: 5px;">Sisa Rp${item.sisa.toLocaleString('id-ID')}</div>
          <button type="button" class="btn btn-success btn-sm" style="min-height: 44px; padding: 6px 14px; font-size: 0.78rem; width: auto;" aria-label="Catat pembayaran untuk ${escapeHtml(d.nama)}">Bayar</button>
        </div>
      `;
      row.querySelector('button').addEventListener('click', () => {
        openPaymentModal({
          idSesi: item.idSesi,
          idSiswa: d.idSiswa,
          nama: d.nama,
          jenis: item.jenis,
          tanggal: item.tanggal,
          tarif: item.tarif,
          jumlahDibayar: dibayar,
          sisa: item.sisa,
          onAfterSave: () => loadDebtors({ force: true })
        });
      });
      sessionsContainer.appendChild(row);
    });
    card.appendChild(sessionsContainer);

    const actionsBar = document.createElement('div');
    actionsBar.className = 'debtor-card-actions';

    const btnBulkPay = document.createElement('button');
    btnBulkPay.type = 'button';
    btnBulkPay.className = 'btn-bulk-pay';
    btnBulkPay.setAttribute('aria-label', `Pelunasan semua tunggakan ${d.nama} sebesar Rp${d.totalTunggakan.toLocaleString('id-ID')}`);
    btnBulkPay.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Lunasi Semua (Rp${d.totalTunggakan.toLocaleString('id-ID')})</span>`;
    btnBulkPay.addEventListener('click', () => payAllDebtorSessions(d, btnBulkPay));
    actionsBar.appendChild(btnBulkPay);

    const waUrl = buildWaBillingUrl(d);
    if (waUrl) {
      const waLink = document.createElement('a');
      waLink.href = waUrl;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      waLink.className = 'btn-wa-reminder';
      waLink.setAttribute('aria-label', `Kirim tagihan WhatsApp ke wali ${d.nama}`);
      waLink.innerHTML = `${waSvg}<span>Tagih WA</span>`;
      actionsBar.appendChild(waLink);
    } else {
      const noWaNote = document.createElement('span');
      noWaNote.style.cssText = 'display: inline-flex; align-items: center; justify-content: center; font-size: 0.78rem; color: var(--text-muted); min-height: 44px; background: #f1f3f5; border-radius: 6px; padding: 6px 10px;';
      noWaNote.textContent = 'No. WA wali belum tercatat';
      actionsBar.appendChild(noWaNote);
    }

    card.appendChild(actionsBar);
    debtorsList.appendChild(card);
  });
}

async function payAllDebtorSessions(debtor, btnEl) {
  const sesiList = debtor.sesiList || [];
  if (sesiList.length === 0) return;

  const agreed = await openConfirmModal({
    title: 'Pelunasan Semua Tunggakan',
    message: `Tandai lunas SEMUA iuran (${debtor.jumlahSesi} sesi) untuk ${debtor.nama} sebesar total Rp${debtor.totalTunggakan.toLocaleString('id-ID')}?`,
    confirmText: 'Ya, Lunasi Semua',
    cancelText: 'Batal',
    variant: 'success'
  });
  if (!agreed) return;

  const originalHtml = btnEl.innerHTML;
  btnEl.disabled = true;
  btnEl.textContent = 'Memproses pelunasan...';

  let usedBulk = false;
  let successCount = 0;

  try {
    if (supportsBulkMarkPaid !== false) {
      try {
        const bulkRes = await apiRequest('bulkMarkPaid', {
          idSiswa: debtor.idSiswa,
          sesiList: sesiList.map(s => s.idSesi),
          metode: 'Tunai'
        });
        if (bulkRes.ok) {
          supportsBulkMarkPaid = true;
          usedBulk = true;
          successCount = (bulkRes.data && bulkRes.data.updatedCount) || sesiList.length;
        } else if (bulkRes.code === 'invalid_input') {
          supportsBulkMarkPaid = false;
        }
      } catch (err) {
        // Lanjutkan dengan fallback markPaid berurutan
      }
    }

    if (!usedBulk) {
      for (let i = 0; i < sesiList.length; i++) {
        btnEl.textContent = `Melunasi ${i + 1}/${sesiList.length}...`;
        const res = await apiRequest('markPaid', {
          idSesi: sesiList[i].idSesi,
          idSiswa: debtor.idSiswa,
          metode: 'Tunai'
        });
        if (res.ok) {
          successCount++;
          const localItem = sessionAttendanceList.find(a => a.idSesi === sesiList[i].idSesi && a.idSiswa === debtor.idSiswa);
          if (localItem) {
            localItem.statusBayar = res.data.statusBayar;
            localItem.jumlahDibayar = res.data.jumlahDibayar;
            localItem.metode = res.data.metode;
            localItem.tglBayar = res.data.tglBayar;
          }
        }
      }
    } else if (appData.sesiAktif) {
      // Sinkronkan status lokal jika sesi aktif termasuk yang dilunasi
      sesiList.forEach(s => {
        const localItem = sessionAttendanceList.find(a => a.idSesi === s.idSesi && a.idSiswa === debtor.idSiswa);
        if (localItem) localItem.statusBayar = 'Lunas';
      });
    }

    if (successCount > 0) {
      playChime('success');
      vibrate([150, 80, 150]);
      invalidateCoachCache(['revenue', 'debtors', 'attendance']);
      renderAttendanceList();
      showScanToast('success', 'Pelunasan Berhasil', `${debtor.nama}: ${successCount} sesi dilunasi.`);
      const reloaded = await loadDebtors({ force: true });
      if (!reloaded && btnEl && document.body.contains(btnEl)) {
        const refreshClone = btnEl.cloneNode(false);
        refreshClone.disabled = false;
        refreshClone.textContent = 'Tersimpan • Muat Ulang Daftar';
        refreshClone.addEventListener('click', () => loadDebtors({ force: true }));
        btnEl.replaceWith(refreshClone);
        showScanToast('warning', 'Daftar Belum Segar', 'Pelunasan tersimpan di server, tekan Muat Ulang untuk menyegarkan daftar.');
      }
    } else {
      showScanToast('error', 'Pelunasan Gagal', 'Gagal memperbarui pembayaran di server.');
      btnEl.disabled = false;
      btnEl.innerHTML = originalHtml;
    }
  } catch (err) {
    showScanToast('error', 'Koneksi Error', 'Gagal menghubungi server.');
    btnEl.disabled = false;
    btnEl.innerHTML = originalHtml;
  }
}

// Kelola Sesi Latihan

async function refreshSessionsFromServer() {
  if (btnRefreshSessions) {
    btnRefreshSessions.disabled = true;
    btnRefreshSessions.classList.add('is-spinning');
  }
  sessionsManageList.innerHTML = typeof renderSkeletonRows === 'function'
    ? renderSkeletonRows(3)
    : '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Memperbarui jadwal dari server...</p>';
  let refreshedOk = false;
  try {
    const res = await apiRequest('bootstrap');
    if (res.ok && res.data) {
      appData.sesi = res.data.sesi || [];
      if (appData.sesiAktif) {
        const updatedAktif = appData.sesi.find(x => x.idSesi === appData.sesiAktif.idSesi);
        if (updatedAktif) {
          appData.sesiAktif = updatedAktif;
          renderSessionInfo();
        }
      }
      invalidateCoachCache(['revenue', 'debtors']);
      populateSessionDropdown();
      renderSessionsManage();
      refreshedOk = true;
      showScanToast('success', 'Jadwal Diperbarui', 'Daftar jadwal latihan berhasil dimuat ulang.');
    } else {
      renderSessionsManage();
      showScanToast('error', 'Gagal Memperbarui', res.message || 'Gagal memuat jadwal dari server.');
    }
  } catch (err) {
    renderSessionsManage();
    showScanToast('error', 'Koneksi Error', 'Gagal menghubungi server untuk memperbarui jadwal.');
  } finally {
    if (btnRefreshSessions) {
      btnRefreshSessions.disabled = false;
      btnRefreshSessions.classList.remove('is-spinning');
      if (refreshedOk && typeof flashRefreshDone === 'function') {
        flashRefreshDone(btnRefreshSessions);
      }
    }
  }
}

function renderSessionsManage() {
  if (!appData.sesi || appData.sesi.length === 0) {
    sessionsManageList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Belum ada jadwal latihan.</p>';
    return;
  }

  const monthFilter = filterSessionMonth ? filterSessionMonth.value.trim() : '';
  const statusFilter = filterSessionStatus ? filterSessionStatus.value.trim() : '';

  const filteredSesi = appData.sesi.filter(s => {
    const tglEfektif = s.tglEfektif || s.tglRencana || '';
    if (monthFilter && !tglEfektif.startsWith(monthFilter)) return false;
    if (statusFilter && s.statusSesi !== statusFilter) return false;
    return true;
  });

  if (filteredSesi.length === 0) {
    sessionsManageList.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 16px 0;">Tidak ada jadwal yang cocok dengan filter bulan/status ini.</p>';
    return;
  }

  sessionsManageList.innerHTML = '';
  const monthGroups = new Map();
  filteredSesi.forEach(s => {
    const tglEfektif = s.tglEfektif || s.tglRencana || '';
    const ym = /^\d{4}-\d{2}/.test(tglEfektif) ? tglEfektif.substring(0, 7) : 'lainnya';
    if (!monthGroups.has(ym)) monthGroups.set(ym, []);
    monthGroups.get(ym).push(s);
  });

  monthGroups.forEach((groupItems, ym) => {
    const heading = document.createElement('div');
    heading.className = 'list-month-heading';
    heading.textContent = ym === 'lainnya'
      ? 'Jadwal Lainnya'
      : (typeof formatBulanTahunIndo === 'function' ? formatBulanTahunIndo(ym) : formatBulanIndo(ym));
    sessionsManageList.appendChild(heading);

    groupItems.forEach(s => {
      const item = document.createElement('div');
      item.className = 'session-manage-item';
      const isTerlaksana = s.statusSesi === 'Terlaksana';
      const isBatal = s.statusSesi === 'Batal';
      const statusClass = isTerlaksana ? 'badge-paid' : isBatal ? 'badge-unpaid' : 'session-badge badge-umum';

      item.innerHTML = `
        <div class="session-manage-header">
          <div style="flex: 1; min-width: 0;">
            <strong style="color: var(--primary); font-size: 0.95rem;">${escapeHtml(formatNamaLatihan(s.jenis, s.keterangan))}</strong>
            <div style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(s.idSesi)}</div>
          </div>
          <span class="${statusClass}" style="font-size: 0.74rem; padding: 3px 9px; flex-shrink: 0;">${escapeHtml(s.statusSesi)}</span>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 10px; line-height: 1.45;">
          <div><strong style="color: var(--text);">${escapeHtml(formatTanggalIndo(s.tglAktual || s.tglRencana))}</strong>${s.tglAktual && s.tglAktual !== s.tglRencana ? ` <span style="color: var(--text-muted);">(awal: ${escapeHtml(formatTanggalPendekIndo(s.tglRencana))})</span>` : ''}</div>
          ${s.keterangan ? `<div style="color: var(--text-secondary); margin-top: 2px;">${escapeHtml(s.keterangan)}</div>` : ''}
        </div>
        <button type="button" class="btn btn-secondary btn-sm" style="width: 100%; font-size: 0.84rem;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
          <span>Ubah Jadwal</span>
        </button>
      `;
      item.querySelector('button').addEventListener('click', () => {
        openSessionEditModal(s);
      });
      sessionsManageList.appendChild(item);
    });
  });
}

function openSessionEditModal(s) {
  lastModalTriggerEl = document.activeElement;
  editSessionId.value = s.idSesi;
  modalSessionTitle.textContent = `Ubah Jadwal Latihan: ${formatNamaLatihan(s.jenis, s.keterangan)}`;
  editSessionStatus.value = s.statusSesi || 'Terjadwal';
  editSessionActualDate.value = s.tglAktual || s.tglRencana || '';
  editSessionKeterangan.value = s.keterangan || '';
  sessionModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(sessionModal);
}

function closeSessionEditModal() {
  sessionModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
}

async function handleSaveSessionEdit() {
  const idSesi = editSessionId.value;
  const statusSesi = editSessionStatus.value;
  const tanggalAktual = editSessionActualDate.value.trim();
  const keterangan = editSessionKeterangan.value.trim();

  btnSaveSessionEdit.disabled = true;
  btnSaveSessionEdit.textContent = 'Menyimpan...';

  try {
    const res = await apiRequest('updateSession', {
      idSesi: idSesi,
      statusSesi: statusSesi,
      tanggalAktual: tanggalAktual,
      keterangan: keterangan
    });

    if (res.ok && res.data && res.data.sesi) {
      playChime('success');
      // Update local state
      const idx = appData.sesi.findIndex(x => x.idSesi === idSesi);
      if (idx !== -1) appData.sesi[idx] = res.data.sesi;
      if (appData.sesiAktif && appData.sesiAktif.idSesi === idSesi) {
        appData.sesiAktif = res.data.sesi;
        renderSessionInfo();
      }
      closeSessionEditModal();
      invalidateCoachCache(['revenue', 'debtors']);
      renderSessionsManage();
      showFeedback('success', 'Jadwal Diperbarui', `${formatNamaLatihan(res.data.sesi.jenis)} (${formatTanggalIndo(res.data.sesi.tglEfektif || res.data.sesi.tglRencana)}) berhasil disimpan.`);
    } else {
      showScanToast('error', 'Gagal Simpan', res.message || 'Gagal menyimpan perubahan jadwal latihan.');
    }
  } catch (err) {
    showScanToast('error', 'Koneksi Terputus', 'Koneksi internet bermasalah saat memperbarui jadwal.');
  } finally {
    btnSaveSessionEdit.disabled = false;
    btnSaveSessionEdit.textContent = 'Simpan Jadwal Baru';
  }
}

// Buat Sesi Baru (Create Session)

function openCreateSessionModal() {
  lastModalTriggerEl = document.activeElement;
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  if (newSessionDate) newSessionDate.value = `${yyyy}-${mm}-${dd}`;
  if (newSessionJenis) newSessionJenis.value = 'Umum';
  if (newSessionTarif) newSessionTarif.value = (appData.tarif && appData.tarif.umum) || 15000;
  if (newSessionKeterangan) newSessionKeterangan.value = 'Latihan Reguler';
  if (createSessionModal) {
    createSessionModal.classList.remove('hidden');
    if (typeof focusFirstInModal === 'function') focusFirstInModal(createSessionModal);
  }
}

function closeCreateSessionModal() {
  if (createSessionModal) createSessionModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
}

function handleNewSessionJenisChange() {
  const jenis = newSessionJenis.value;
  if (jenis === 'Tambahan') {
    newSessionTarif.value = 0;
    newSessionKeterangan.value = 'Latihan Tambahan';
  } else if (jenis === 'Ujian') {
    newSessionTarif.value = (appData.tarif && appData.tarif.umum) || 15000;
    newSessionKeterangan.value = 'Ujian Kenaikan Tingkat';
  } else {
    newSessionTarif.value = (appData.tarif && appData.tarif.umum) || 15000;
    newSessionKeterangan.value = 'Latihan Reguler';
  }
}

async function handleSaveNewSession() {
  const tanggal = newSessionDate.value.trim();
  const jenis = newSessionJenis.value;
  const tarif = parseInt(newSessionTarif.value, 10) || 0;
  const keterangan = newSessionKeterangan.value.trim();

  if (!tanggal) {
    showScanToast('warning', 'Tanggal Diperlukan', 'Tanggal jadwal latihan wajib dipilih.');
    return;
  }

  btnSaveNewSession.disabled = true;
  btnSaveNewSession.textContent = 'Membuat Sesi...';

  try {
    const res = await apiRequest('createSessions', {
      tanggal: tanggal,
      jenis: jenis,
      tarif: tarif,
      keterangan: keterangan
    });

    if (res.ok && res.data && res.data.sesi) {
      playChime('success');
      const newSesi = res.data.sesi;

      // Masukkan sesi baru ke state aplikasi
      appData.sesi.push(newSesi);

      // Urutkan berdasarkan tanggal & id
      appData.sesi.sort((a, b) => (b.tglEfektif || b.tglRencana).localeCompare(a.tglEfektif || a.tglRencana));

      // Re-render dropdown sesi di Tab Presensi
      populateSessionDropdown();

      // Jika belum ada sesi aktif, jadikan sesi baru ini sebagai sesi aktif
      if (!appData.sesiAktif) {
        appData.sesiAktif = newSesi;
        renderSessionInfo();
      }

      // Re-render daftar kelola sesi
      renderSessionsManage();
      invalidateCoachCache(['revenue', 'debtors']);

      closeCreateSessionModal();
      showFeedback('success', 'Jadwal Baru Dibuat', `${formatNamaLatihan(newSesi.jenis)} (${formatTanggalIndo(newSesi.tglEfektif || newSesi.tglRencana)}) berhasil ditambahkan.`);
    } else {
      showScanToast('error', 'Gagal Buat Jadwal', res.message || 'Gagal membuat jadwal latihan baru.');
    }
  } catch (err) {
    showScanToast('error', 'Koneksi Terputus', 'Koneksi internet bermasalah saat membuat jadwal baru.');
  } finally {
    btnSaveNewSession.disabled = false;
    btnSaveNewSession.textContent = 'Jadwalkan Sekarang';
  }
}

// Tab 5: Prestasi & Sertifikat Siswa (dengan SWR Cache)

async function loadCoachPrestasi(opts = {}) {
  if (!coachPrestasiList) return;
  const force = Boolean(opts && opts.force);
  const reqSeq = ++prestasiLoadSeq;
  const reqMutGen = coachMutationGen.prestasi;
  const cached = coachTabCache.prestasi;
  const isFresh = Boolean(cached.data && !cached.stale && (Date.now() - cached.fetchedAt) < COACH_CACHE_TTL_MS);

  if (!force && cached.data) {
    cachedPrestasiData = cached.data;
    renderCoachPrestasi();
    if (isFresh) {
      if (btnRefreshPrestasi) {
        btnRefreshPrestasi.disabled = false;
        btnRefreshPrestasi.classList.remove('is-spinning');
      }
      return;
    }
  } else if (!cached.data) {
    cachedPrestasiData = null;
    if (coachPrestasiPendingCount) coachPrestasiPendingCount.textContent = '-';
    if (coachPrestasiVerifiedCount) coachPrestasiVerifiedCount.textContent = '-';
    if (coachPrestasiPropBar) coachPrestasiPropBar.innerHTML = '';
    coachPrestasiSummaryText.textContent = 'Memuat arsip prestasi...';
    coachPrestasiList.innerHTML = typeof renderSkeletonRows === 'function'
      ? renderSkeletonRows(3)
      : '<p style="font-size: 0.85rem; color: var(--text-muted); text-align: center; padding: 12px 0;">Memuat daftar prestasi...</p>';
  }

  if (btnRefreshPrestasi) {
    btnRefreshPrestasi.disabled = true;
    btnRefreshPrestasi.classList.add('is-spinning');
  }
  let refreshedOk = false;
  try {
    const res = await apiRequest('listPrestasi');
    if (reqSeq !== prestasiLoadSeq) return;
    if (res.ok && res.data) {
      if (reqMutGen !== coachMutationGen.prestasi) return;
      coachTabCache.prestasi = { data: res.data, fetchedAt: Date.now(), stale: false };
      cachedPrestasiData = res.data;
      renderCoachPrestasi();
      refreshedOk = true;
    } else if (!cached.data) {
      coachPrestasiSummaryText.textContent = 'Gagal memuat prestasi.';
      coachPrestasiList.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">Gagal memuat data prestasi</div>
          <div class="empty-state-desc">${escapeHtml(res.message || 'Terjadi kendala saat mengambil data dari server.')}</div>
          <button type="button" class="btn btn-secondary btn-sm" id="btnRetryCoachPrestasi">Coba Muat Ulang</button>
        </div>
      `;
      const retryBtn = document.getElementById('btnRetryCoachPrestasi');
      if (retryBtn) retryBtn.addEventListener('click', () => loadCoachPrestasi({ force: true }));
    }
  } catch (err) {
    if (reqSeq !== prestasiLoadSeq) return;
    if (!cached.data) {
      coachPrestasiSummaryText.textContent = 'Koneksi gagal.';
      coachPrestasiList.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">Koneksi ke server terputus</div>
          <div class="empty-state-desc">Periksa jaringan internet Anda lalu muat ulang daftar prestasi.</div>
          <button type="button" class="btn btn-secondary btn-sm" id="btnRetryCoachPrestasi">Coba Muat Ulang</button>
        </div>
      `;
      const retryBtn = document.getElementById('btnRetryCoachPrestasi');
      if (retryBtn) retryBtn.addEventListener('click', () => loadCoachPrestasi({ force: true }));
    }
  } finally {
    if (reqSeq === prestasiLoadSeq && btnRefreshPrestasi) {
      btnRefreshPrestasi.disabled = false;
      btnRefreshPrestasi.classList.remove('is-spinning');
      if (force && refreshedOk && typeof flashRefreshDone === 'function') {
        flashRefreshDone(btnRefreshPrestasi);
      }
    }
  }
}

function renderCoachPrestasi() {
  if (!coachPrestasiList || !cachedPrestasiData) return;

  const items = cachedPrestasiData.items || [];
  const menunggu = cachedPrestasiData.menunggu || 0;
  const terverifikasi = cachedPrestasiData.terverifikasi || 0;

  if (coachPrestasiPendingCount) coachPrestasiPendingCount.textContent = `${menunggu}`;
  if (coachPrestasiVerifiedCount) coachPrestasiVerifiedCount.textContent = `${terverifikasi}`;
  if (coachPrestasiSummaryText) {
    coachPrestasiSummaryText.textContent = `${items.length} prestasi tercatat dari seluruh siswa`;
  }
  if (coachPrestasiPropBar && window.PSCharts) {
    const totalP = terverifikasi + menunggu;
    const verPct = totalP > 0 ? Math.round((terverifikasi / totalP) * 100) : 0;
    window.PSCharts.renderProportionBar(coachPrestasiPropBar, {
      leftVal: terverifikasi,
      rightVal: menunggu,
      leftClass: 'prop-fill-success',
      rightClass: 'prop-fill-warning',
      leftText: totalP > 0 ? `Progres Verifikasi ${verPct}%` : 'Progres Verifikasi -',
      rightText: totalP > 0 ? `${terverifikasi}/${totalP} terverifikasi` : 'Belum ada data',
      ariaLabel: `Progres verifikasi prestasi: ${terverifikasi} terverifikasi dan ${menunggu} menunggu`
    });
  }

  if (items.length === 0) {
    coachPrestasiList.innerHTML = `
      <div class="empty-state-box">
        <div class="empty-state-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"></circle><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"></path></svg>
        </div>
        <div class="empty-state-title">Belum ada prestasi yang diunggah</div>
        <div class="empty-state-desc">Orang tua dapat mengunggah Sertifikat dan Surat Keterangan Prestasi melalui Portal Wali Murid.</div>
      </div>
    `;
    return;
  }

  const query = inputSearchPrestasi ? inputSearchPrestasi.value.trim().toLowerCase() : '';
  const filtered = items.filter(item => {
    if (currentPrestasiFilter === 'menunggu' && item.statusVerifikasi === 'Terverifikasi') return false;
    if (currentPrestasiFilter === 'terverifikasi' && item.statusVerifikasi !== 'Terverifikasi') return false;
    if (query) {
      const hay = `${item.namaSiswa} ${item.panggilan} ${item.idSiswa} ${item.namaTurnamen} ${item.peringkat} ${item.kategori}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    coachPrestasiList.innerHTML = `
      <div class="empty-state-box">
        <div class="empty-state-title">Tidak ada prestasi yang cocok</div>
        <div class="empty-state-desc">Ubah kata kunci pencarian atau pilih filter status lainnya.</div>
      </div>
    `;
    return;
  }

  const docSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
  const checkSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const clockSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  const renderSeq = ++coachPrestasiRenderSeq;
  coachPrestasiList.innerHTML = '';
  const photoQueue = new Map();

  filtered.forEach(item => {
    const isVerified = item.statusVerifikasi === 'Terverifikasi';
    const card = document.createElement('div');
    card.className = `prestasi-card ${isVerified ? 'prestasi-card-verified' : 'prestasi-card-pending'}`;

    const studentMetaParts = [item.idSiswa];
    if (item.tingkatan) studentMetaParts.push(item.tingkatan);
    if (item.sekolah) studentMetaParts.push(item.sekolah);

    const sertifikatHtml = item.hasSertifikat
      ? `<button type="button" class="doc-link-btn btn-view-doc" data-doc-type="sertifikat" aria-label="Lihat Sertifikat ${escapeHtml(item.namaSiswa)}">${docSvg}<span>Sertifikat</span></button>`
      : `<span class="doc-missing-slot">Belum ada Sertifikat</span>`;

    const skHtml = item.hasSkPrestasi
      ? `<button type="button" class="doc-link-btn btn-view-doc" data-doc-type="skPrestasi" aria-label="Lihat Surat Keterangan ${escapeHtml(item.namaSiswa)}">${docSvg}<span>Surat Keterangan</span></button>`
      : `<span class="doc-missing-slot">Belum ada SK</span>`;

    const medalInfo = typeof getRankMedalInfo === 'function'
      ? getRankMedalInfo(item.peringkat)
      : { cls: 'medal-other', label: 'P' };

    const initials = typeof getInitials === 'function' ? getInitials(item.namaSiswa) : 'PS';
    const cachedAvatar = (item.hasFoto && item.fotoRev && typeof getCachedStudentPhoto === 'function')
      ? getCachedStudentPhoto('coach', item.idSiswa, item.fotoRev)
      : null;

    card.innerHTML = `
      <div class="prestasi-card-top">
        <span class="student-avatar avatar-sm coach-prestasi-avatar" data-photo-siswa="${escapeHtml(item.idSiswa)}" aria-hidden="true">${cachedAvatar ? `<img src="${cachedAvatar}" alt="Foto ${escapeHtml(item.namaSiswa)}">` : escapeHtml(initials)}</span>
        <div class="prestasi-head-text">
          <div class="prestasi-title">${escapeHtml(item.namaSiswa)}${item.panggilan ? ` (${escapeHtml(item.panggilan)})` : ''}</div>
          <div class="prestasi-subtitle">${escapeHtml(studentMetaParts.join(' • '))}</div>
        </div>
        <span class="${isVerified ? 'badge-status-verified' : 'badge-status-pending'}">
          ${isVerified ? checkSvg : clockSvg}
          <span>${isVerified ? 'Terverifikasi' : 'Menunggu'}</span>
        </span>
      </div>

      <div class="prestasi-tournament-name">${escapeHtml(item.namaTurnamen)}</div>
      <div class="prestasi-badges">
        <span class="medal-circle medal-mini ${medalInfo.cls}" aria-hidden="true">${escapeHtml(medalInfo.label)}</span>
        <span class="badge-peringkat">${escapeHtml(item.peringkat)}</span>
        ${item.kategori ? `<span class="badge-kategori">${escapeHtml(item.kategori)}</span>` : ''}
        ${item.tanggalTurnamen ? `<span class="prestasi-subtitle" style="margin-top: 0;">${escapeHtml(formatTanggalIndo(item.tanggalTurnamen))}</span>` : ''}
      </div>

      <div class="prestasi-docs-grid">
        ${sertifikatHtml}
        ${skHtml}
      </div>

      ${item.catatanPelatih ? `<div class="prestasi-note-box"><strong>Catatan Pelatih:</strong> ${escapeHtml(item.catatanPelatih)}</div>` : ''}

      <div class="prestasi-card-actions">
        <button type="button" class="btn ${isVerified ? 'btn-secondary' : 'btn-primary'} btn-sm btn-open-verify">
          ${isVerified ? 'Ubah Status' : 'Verifikasi'}
        </button>
      </div>
    `;

    if (item.hasFoto && item.fotoRev && !cachedAvatar) {
      if (!photoQueue.has(item.idSiswa)) {
        photoQueue.set(item.idSiswa, { fotoRev: item.fotoRev, nama: item.namaSiswa, els: [] });
      }
      const avatarEl = card.querySelector('.coach-prestasi-avatar');
      if (avatarEl) photoQueue.get(item.idSiswa).els.push(avatarEl);
    }

    card.querySelectorAll('.btn-view-doc').forEach(btn => {
      btn.addEventListener('click', () => {
        const docType = btn.dataset.docType;
        openPrestasiDocViewer({
          title: docType === 'sertifikat' ? 'Sertifikat Kejuaraan' : 'Surat Keterangan Prestasi',
          subtitle: `${item.namaSiswa} • ${item.namaTurnamen}`,
          fetcher: () => apiRequest('coachGetPrestasiFile', { idPrestasi: item.idPrestasi, docType })
        });
      });
    });

    card.querySelector('.btn-open-verify').addEventListener('click', () => {
      openVerifyPrestasiModal(item);
    });
    coachPrestasiList.appendChild(card);
  });

  if (typeof applyStaggerReveal === 'function') {
    applyStaggerReveal(coachPrestasiList, '.prestasi-card');
  }

  // Muat foto siswa unik secara lazy untuk kartu prestasi
  photoQueue.forEach((entry, idSiswa) => {
    loadCoachStudentPhoto(idSiswa, entry.fotoRev).then((url) => {
      if (!url || renderSeq !== coachPrestasiRenderSeq) return;
      entry.els.forEach((el) => {
        if (document.body.contains(el)) {
          el.innerHTML = `<img src="${url}" alt="Foto ${escapeHtml(entry.nama)}">`;
        }
      });
    });
  });
}

function openVerifyPrestasiModal(item) {
  if (!verifyPrestasiModal || !item) return;
  verifyModalSeq++;
  lastModalTriggerEl = document.activeElement;
  verifyPrestasiId.value = item.idPrestasi;
  currentVerifyPrestasiRevision = item.revision || '';
  verifyPrestasiSubtitle.textContent = `${item.namaSiswa} (${item.idSiswa})`;
  verifyPrestasiStatus.value = 'Terverifikasi';
  verifyPrestasiCatatan.value = item.catatanPelatih || '';

  const docsInfo = [];
  if (item.hasSertifikat) docsInfo.push('Sertifikat tersedia');
  if (item.hasSkPrestasi) docsInfo.push('Surat Keterangan tersedia');

  verifyPrestasiInfoBox.innerHTML = `
    <div style="font-weight: 800; color: var(--primary); margin-bottom: 4px;">${escapeHtml(item.namaTurnamen)}</div>
    <div style="font-size: 0.82rem; color: var(--text);">${escapeHtml(item.peringkat)}${item.kategori ? ` • ${escapeHtml(item.kategori)}` : ''}</div>
    <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(formatTanggalIndo(item.tanggalTurnamen))} • ${escapeHtml(docsInfo.join(', ') || 'Belum ada dokumen')}</div>
  `;

  verifyPrestasiModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(verifyPrestasiModal);
}

function closeVerifyPrestasiModal() {
  if (!verifyPrestasiModal) return;
  verifyModalSeq++;
  verifyPrestasiModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastModalTriggerEl);
  lastModalTriggerEl = null;
}

async function handleSaveVerifyPrestasi() {
  const idPrestasi = verifyPrestasiId.value;
  const statusVerifikasi = verifyPrestasiStatus.value;
  const catatanPelatih = verifyPrestasiCatatan.value.trim();
  const submittedRevision = currentVerifyPrestasiRevision;
  const sessionToken = verifyModalSeq;

  if (!idPrestasi) return;

  btnSaveVerifyPrestasi.disabled = true;
  btnSaveVerifyPrestasi.textContent = 'Menyimpan...';

  try {
    const res = await apiRequest('verifyPrestasi', {
      idPrestasi: idPrestasi,
      expectedRevision: submittedRevision,
      statusVerifikasi: statusVerifikasi,
      catatanPelatih: catatanPelatih
    });
    if (res.ok) {
      playChime('success');
      vibrate([80]);
      if (sessionToken === verifyModalSeq) closeVerifyPrestasiModal();
      invalidateCoachCache(['prestasi']);
      showScanToast('success', 'Verifikasi Disimpan', `Status prestasi diubah menjadi ${statusVerifikasi}.`);
      await loadCoachPrestasi({ force: true });
    } else {
      if (res.code === 'conflict') {
        if (sessionToken === verifyModalSeq) closeVerifyPrestasiModal();
        invalidateCoachCache(['prestasi']);
        showScanToast('warning', 'Data Berubah', res.message || 'Dokumen baru saja diperbarui orang tua. Memuat ulang daftar...');
        await loadCoachPrestasi({ force: true });
      } else {
        showScanToast('error', 'Gagal Menyimpan', res.message || 'Gagal memperbarui status prestasi.');
      }
    }
  } catch (err) {
    showScanToast('error', 'Koneksi Terputus', 'Periksa koneksi internet Anda lalu coba simpan kembali.');
  } finally {
    if (sessionToken === verifyModalSeq) {
      btnSaveVerifyPrestasi.disabled = false;
      btnSaveVerifyPrestasi.textContent = 'Simpan Verifikasi';
    }
  }
}

