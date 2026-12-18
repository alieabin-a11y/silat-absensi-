/**
 * ortu.js - Logika Portal Wali Murid PS. RaBek v3.1 (Putra Setia Rawa Bebek)
 *
 * Fitur: Login ID + PIN, Grafik Donut & Konsistensi Kehadiran, Riwayat Terkelompok Per Bulan,
 * Prestasi & Unggah Dokumen Privat, Kartu Keanggotaan Digital & Biodata Anak (dengan guard belum disimpan).
 * Aturan keamanan: bebas dari nominal uang dan PIN tidak ditampilkan kembali.
 */

const PARENT_VIEW_CACHE_PREFIX = 'ps_parent_view_v1_';
const PARENT_VIEW_CACHE_TTL_MS = 90 * 1000;

let parentAuth = {
  idSiswa: localStorage.getItem('parent_id_siswa') || null,
  pin: localStorage.getItem('parent_pin') || null
};
let cachedParentData = null;
let currentParentFilter = 'semua';
let currentParentTab = 'paneOrtuAbsensi';
let lastParentModalTriggerEl = null;
let parentPrestasiModalSeq = 0;
let parentPhotoLoadSeq = 0;
let parentSessionGen = 0;
let parentMutationGen = 0;
let isPhotoMutating = false;
let isBiodataSaving = false;
let isBiodataDirty = false;
let isBiodataEditMode = false;
let biodataDraftRev = 0;

// DOM Elements - Login & Header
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
const parentBottomNav = document.getElementById('parentBottomNav');
const waHelpLink = document.getElementById('waHelpLink');

// DOM Elements - Tab Absensi & Charts
const parentHeroAvatar = document.getElementById('parentHeroAvatar');
const displayChildName = document.getElementById('displayChildName');
const displayChildMeta = document.getElementById('displayChildMeta');
const heroAttendanceSummary = document.getElementById('heroAttendanceSummary');
const parentDonutChart = document.getElementById('parentDonutChart');
const bannerNonaktif = document.getElementById('bannerNonaktif');
const textPesanNonaktif = document.getElementById('textPesanNonaktif');
const activeStudentContent = document.getElementById('activeStudentContent');

const displayHadirRatio = document.getElementById('displayHadirRatio');
const statTotalPrestasi = document.getElementById('statTotalPrestasi');
const parentPrestasiVerifiedCount = document.getElementById('parentPrestasiVerifiedCount');
const parentPrestasiPendingCount = document.getElementById('parentPrestasiPendingCount');
const btnQuickContactCoach = document.getElementById('btnQuickContactCoach');
const parentUnpaidNotice = document.getElementById('parentUnpaidNotice');
const parentUnpaidNoticeText = document.getElementById('parentUnpaidNoticeText');
const parentUnpaidCta = document.getElementById('parentUnpaidCta');
const totalRiwayatCount = document.getElementById('totalRiwayatCount');
const parentSessionList = document.getElementById('parentSessionList');
const parentFilterTabs = document.getElementById('parentFilterTabs');
const parentFilterBtns = document.querySelectorAll('[data-parent-filter]');

// DOM Elements - Tab Prestasi & Bottom Sheet Modal
const btnAddPrestasi = document.getElementById('btnAddPrestasi');
const parentPrestasiList = document.getElementById('parentPrestasiList');
const prestasiModal = document.getElementById('prestasiModal');
const prestasiModalTitle = document.getElementById('prestasiModalTitle');
const prestasiModalSubtitle = document.getElementById('prestasiModalSubtitle');
const btnClosePrestasiModal = document.getElementById('btnClosePrestasiModal');
const prestasiFormAlert = document.getElementById('prestasiFormAlert');
const editPrestasiId = document.getElementById('editPrestasiId');
const inputNamaTurnamen = document.getElementById('inputNamaTurnamen');
const inputPeringkat = document.getElementById('inputPeringkat');
const inputTanggalTurnamen = document.getElementById('inputTanggalTurnamen');
const inputKategoriTurnamen = document.getElementById('inputKategoriTurnamen');
const slotSertifikatBox = document.getElementById('slotSertifikatBox');
const inputFileSertifikat = document.getElementById('inputFileSertifikat');
const statusFileSertifikat = document.getElementById('statusFileSertifikat');
const pillFileSertifikat = document.getElementById('pillFileSertifikat');
const slotSkBox = document.getElementById('slotSkBox');
const inputFileSkPrestasi = document.getElementById('inputFileSkPrestasi');
const statusFileSkPrestasi = document.getElementById('statusFileSkPrestasi');
const pillFileSkPrestasi = document.getElementById('pillFileSkPrestasi');
const prestasiReverifyHint = document.getElementById('prestasiReverifyHint');
const btnSavePrestasi = document.getElementById('btnSavePrestasi');
const btnCancelPrestasi = document.getElementById('btnCancelPrestasi');

// DOM Elements - Tab Biodata & Foto
const bioCardAvatar = document.getElementById('bioCardAvatar');
const bioCardName = document.getElementById('bioCardName');
const inputStudentPhoto = document.getElementById('inputStudentPhoto');
const btnUploadStudentPhoto = document.getElementById('btnUploadStudentPhoto');
const btnDeleteStudentPhoto = document.getElementById('btnDeleteStudentPhoto');
const biodataProgressLabel = document.getElementById('biodataProgressLabel');
const biodataDonutChart = document.getElementById('biodataDonutChart');
const biodataProgressHint = document.getElementById('biodataProgressHint');
const biodataDirtyPill = document.getElementById('biodataDirtyPill');
const btnToggleBiodataEdit = document.getElementById('btnToggleBiodataEdit');
const btnToggleBiodataEditText = document.getElementById('btnToggleBiodataEditText');
const biodataViewMode = document.getElementById('biodataViewMode');
const viewBioNama = document.getElementById('viewBioNama');
const viewBioPanggilan = document.getElementById('viewBioPanggilan');
const viewBioJenisKelamin = document.getElementById('viewBioJenisKelamin');
const viewBioTtl = document.getElementById('viewBioTtl');
const viewBioNoHpWali = document.getElementById('viewBioNoHpWali');
const viewBioSekolah = document.getElementById('viewBioSekolah');
const viewBioKelas = document.getElementById('viewBioKelas');
const viewBioAlamat = document.getElementById('viewBioAlamat');
const viewBioUpdatedAt = document.getElementById('viewBioUpdatedAt');
const btnCancelBiodataEdit = document.getElementById('btnCancelBiodataEdit');
const bioReadonlyId = document.getElementById('bioReadonlyId');
const bioReadonlyTingkatan = document.getElementById('bioReadonlyTingkatan');
const bioReadonlyGabung = document.getElementById('bioReadonlyGabung');
const bioReadonlyStatus = document.getElementById('bioReadonlyStatus');
const formParentBiodata = document.getElementById('formParentBiodata');
const biodataFormAlert = document.getElementById('biodataFormAlert');
const bioNama = document.getElementById('bioNama');
const bioPanggilan = document.getElementById('bioPanggilan');
const bioJenisKelamin = document.getElementById('bioJenisKelamin');
const bioTempatLahir = document.getElementById('bioTempatLahir');
const bioTanggalLahir = document.getElementById('bioTanggalLahir');
const bioNoHpWali = document.getElementById('bioNoHpWali');
const bioSekolah = document.getElementById('bioSekolah');
const bioKelas = document.getElementById('bioKelas');
const bioAlamat = document.getElementById('bioAlamat');
const bioLastUpdatedText = document.getElementById('bioLastUpdatedText');
const btnSaveBiodata = document.getElementById('btnSaveBiodata');

function showParentToast(type, title, desc, duration) {
  const container = document.getElementById('parentToastContainer');
  if (!container) return;
  const safeType = ['success', 'warning', 'info', 'error'].includes(type) ? type : 'info';
  const effectiveDuration = typeof duration === 'number'
    ? duration
    : (safeType === 'success' ? 2800 : 4000);
  const toast = document.createElement('div');
  toast.className = `scan-toast ${safeType}`;
  const iconSvg = safeType === 'success'
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline class="toast-check-path" points="20 6 9 17 4 12"></polyline></svg>'
    : (safeType === 'error'
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>');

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

async function parentApiRequest(action, params = {}) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: action,
      idSiswa: parentAuth.idSiswa,
      pin: parentAuth.pin,
      ...params
    })
  });
  return await response.json();
}

function getTodayLocalYMD() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isParentUnpaidState(statusBayar) {
  return statusBayar === 'Belum' || statusBayar === 'Sebagian';
}

function readParentViewCache(idSiswa) {
  if (!idSiswa) return null;
  try {
    const raw = sessionStorage.getItem(PARENT_VIEW_CACHE_PREFIX + idSiswa);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !parsed.savedAt) return null;
    if ((Date.now() - parsed.savedAt) > PARENT_VIEW_CACHE_TTL_MS) {
      sessionStorage.removeItem(PARENT_VIEW_CACHE_PREFIX + idSiswa);
      return null;
    }
    return parsed.data;
  } catch (err) {
    return null;
  }
}

function writeParentViewCache(idSiswa, data) {
  if (!idSiswa || !data) return;
  try {
    sessionStorage.setItem(PARENT_VIEW_CACHE_PREFIX + idSiswa, JSON.stringify({
      savedAt: Date.now(),
      data: data
    }));
  } catch (err) {
    // Abaikan jika sessionStorage penuh atau dibatasi
  }
}

function clearParentViewCache(idSiswa) {
  if (!idSiswa) return;
  try {
    sessionStorage.removeItem(PARENT_VIEW_CACHE_PREFIX + idSiswa);
  } catch (err) {}
}

function formatBirthDateIndo(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(String(ymd).trim())) return String(ymd || '').trim();
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const parts = String(ymd).trim().split('-');
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d) || !bulan[m]) return String(ymd);
  return `${d} ${bulan[m]} ${y}`;
}

function setBiodataEditMode(editing) {
  isBiodataEditMode = Boolean(editing);
  if (biodataViewMode) biodataViewMode.classList.toggle('hidden', isBiodataEditMode);
  if (formParentBiodata) formParentBiodata.classList.toggle('hidden', !isBiodataEditMode);
  if (btnToggleBiodataEdit) {
    btnToggleBiodataEdit.classList.toggle('hidden', isBiodataEditMode);
    btnToggleBiodataEdit.setAttribute('aria-expanded', isBiodataEditMode ? 'true' : 'false');
  }
  if (isBiodataEditMode) {
    if (biodataFormAlert) biodataFormAlert.style.display = 'none';
    if (bioNama && typeof bioNama.focus === 'function') {
      requestAnimationFrame(() => bioNama.focus());
    }
  } else {
    setBiodataDirty(false);
  }
}

function setBiodataDirty(dirty) {
  const wasDirty = isBiodataDirty;
  isBiodataDirty = Boolean(dirty);
  if (biodataDirtyPill) {
    biodataDirtyPill.classList.toggle('hidden', !isBiodataDirty);
    if (isBiodataDirty && !wasDirty) {
      biodataDirtyPill.classList.remove('is-entering');
      void biodataDirtyPill.offsetWidth;
      biodataDirtyPill.classList.add('is-entering');
    } else if (!isBiodataDirty) {
      biodataDirtyPill.classList.remove('is-entering');
    }
  }
}

// Inisialisasi

document.addEventListener('DOMContentLoaded', () => {
  if (typeof initOfflineBanner === 'function') initOfflineBanner();
  if (typeof initPasswordToggles === 'function') initPasswordToggles();
  if (typeof initBrandExperience === 'function') initBrandExperience();

  const todayMax = getTodayLocalYMD();
  if (bioTanggalLahir) bioTanggalLahir.max = todayMax;
  if (inputTanggalTurnamen) inputTanggalTurnamen.max = todayMax;

  if (waHelpLink && typeof COACH_WA_PHONE === 'string' && COACH_WA_PHONE.trim()) {
    const waDigits = formatWaPhone(COACH_WA_PHONE);
    if (waDigits) {
      const msg = "Assalamu'alaikum Pelatih Putra Setia Rawa Bebek, saya wali murid ingin menanyakan ID dan PIN untuk membuka portal wali murid.";
      waHelpLink.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
    }
  }

  if (parentAuth.idSiswa && parentAuth.pin) {
    loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false, { allowCache: true });
  } else {
    showParentLogin();
  }

  formParentLogin.addEventListener('submit', handleParentLogin);
  btnLogoutParent.addEventListener('click', handleParentLogout);

  if (btnRefreshParent) {
    btnRefreshParent.addEventListener('click', async () => {
      if (!parentAuth.idSiswa || !parentAuth.pin) return;
      btnRefreshParent.disabled = true;
      btnRefreshParent.classList.add('is-spinning');
      if (parentSessionList && typeof renderSkeletonRows === 'function') {
        parentSessionList.innerHTML = renderSkeletonRows(3);
      }
      let refreshed = false;
      try {
        refreshed = await loadParentPortal(parentAuth.idSiswa, parentAuth.pin, false);
        if (refreshed) {
          showParentToast('success', 'Data Diperbarui', 'Riwayat dan informasi ananda sudah paling baru.');
        }
      } finally {
        btnRefreshParent.disabled = false;
        btnRefreshParent.classList.remove('is-spinning');
        if (refreshed && typeof flashRefreshDone === 'function') {
          flashRefreshDone(btnRefreshParent);
        }
      }
    });
  }

  if (parentBottomNav) {
    parentBottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-parent-tab]');
      if (btn && btn.dataset.parentTab) {
        e.preventDefault();
        requestSwitchParentTab(btn.dataset.parentTab);
      }
    });
  }

  if (parentUnpaidNotice) {
    parentUnpaidNotice.addEventListener('click', () => {
      const nextFilter = currentParentFilter === 'belum' ? 'semua' : 'belum';
      setParentHistoryFilter(nextFilter);
      if (nextFilter === 'belum' && parentSessionList) {
        parentSessionList.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  parentFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      setParentHistoryFilter(btn.dataset.parentFilter || 'semua');
    });
  });

  if (btnAddPrestasi) {
    btnAddPrestasi.addEventListener('click', () => {
      openPrestasiModal(null);
    });
  }
  if (btnSavePrestasi) btnSavePrestasi.addEventListener('click', handleSavePrestasi);
  if (btnCancelPrestasi) btnCancelPrestasi.addEventListener('click', closePrestasiModal);
  if (btnClosePrestasiModal) btnClosePrestasiModal.addEventListener('click', closePrestasiModal);
  if (prestasiModal) {
    prestasiModal.addEventListener('click', (e) => {
      if (e.target === prestasiModal) closePrestasiModal();
    });
  }

  if (inputFileSertifikat) {
    inputFileSertifikat.addEventListener('change', () => updateUploadSlotPreview(inputFileSertifikat, slotSertifikatBox, statusFileSertifikat, pillFileSertifikat, 'Sertifikat'));
  }
  if (inputFileSkPrestasi) {
    inputFileSkPrestasi.addEventListener('change', () => updateUploadSlotPreview(inputFileSkPrestasi, slotSkBox, statusFileSkPrestasi, pillFileSkPrestasi, 'Surat Keterangan'));
  }

  if (formParentBiodata) {
    formParentBiodata.addEventListener('submit', handleSaveBiodata);
    formParentBiodata.addEventListener('input', () => {
      biodataDraftRev++;
      setBiodataDirty(true);
    });
    formParentBiodata.addEventListener('change', () => {
      biodataDraftRev++;
      setBiodataDirty(true);
    });
  }

  if (btnToggleBiodataEdit) {
    btnToggleBiodataEdit.addEventListener('click', () => {
      if (typeof triggerHaptic === 'function') triggerHaptic(8);
      if (cachedParentData && cachedParentData.siswa) {
        fillBiodataFormInputs(cachedParentData.siswa);
      }
      setBiodataEditMode(true);
    });
  }

  if (btnCancelBiodataEdit) {
    btnCancelBiodataEdit.addEventListener('click', async () => {
      if (isBiodataSaving) return;
      if (isBiodataDirty) {
        const discard = await openConfirmModal({
          title: 'Batalkan Perubahan?',
          message: 'Perubahan biodata yang belum disimpan akan dibatalkan.',
          confirmText: 'Ya, Batalkan',
          cancelText: 'Lanjut Edit',
          variant: 'danger'
        });
        if (!discard || isBiodataSaving) return;
      }
      if (cachedParentData && cachedParentData.siswa) {
        renderParentBiodata(cachedParentData.siswa);
      } else {
        setBiodataEditMode(false);
      }
    });
  }

  if (inputStudentPhoto) {
    inputStudentPhoto.addEventListener('change', handleStudentPhotoSelected);
  }
  if (btnDeleteStudentPhoto) {
    btnDeleteStudentPhoto.addEventListener('click', handleDeleteStudentPhoto);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && prestasiModal && !prestasiModal.classList.contains('hidden')) {
      closePrestasiModal();
    }
  });
});

function setParentHistoryFilter(filter) {
  const next = ['semua', 'hadir', 'belum'].includes(filter) ? filter : 'semua';
  const changed = next !== currentParentFilter;
  currentParentFilter = next;
  parentFilterBtns.forEach(b => {
    const isSelected = (b.dataset.parentFilter || 'semua') === currentParentFilter;
    b.classList.toggle('active', isSelected);
    b.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });
  if (changed && typeof triggerHaptic === 'function') triggerHaptic(8);
  if (parentFilterTabs && typeof syncSlidingIndicator === 'function') {
    syncSlidingIndicator(parentFilterTabs, { activeSelector: '.filter-pill-btn.active', thumbClass: 'thumb-filter' });
  }
  syncUnpaidBannerState();
  renderParentHistory();
}

function syncUnpaidBannerState() {
  if (!parentUnpaidNotice) return;
  const isFilteredUnpaid = currentParentFilter === 'belum';
  parentUnpaidNotice.classList.toggle('is-active-filter', isFilteredUnpaid);
  parentUnpaidNotice.setAttribute('aria-pressed', isFilteredUnpaid ? 'true' : 'false');
  if (parentUnpaidCta) {
    parentUnpaidCta.textContent = isFilteredUnpaid ? 'Tampilkan Semua' : 'Lihat';
  }
}

// Navigasi Tab Portal Wali Murid (dengan Unsaved Biodata Guard)

async function requestSwitchParentTab(tabId) {
  if (!tabId || tabId === currentParentTab) return;
  if (currentParentTab === 'paneOrtuBiodata' && isBiodataDirty) {
    const leave = await openConfirmModal({
      title: 'Perubahan Biodata Belum Disimpan',
      message: 'Anda sudah mengubah beberapa kolom biodata. Pindah tab sekarang dan abaikan perubahan?',
      confirmText: 'Ya, Abaikan Perubahan',
      cancelText: 'Kembali Simpan',
      variant: 'danger'
    });
    if (!leave) return;
    if (cachedParentData && cachedParentData.siswa) {
      renderParentBiodata(cachedParentData.siswa);
    } else {
      setBiodataDirty(false);
    }
  }
  switchParentTab(tabId);
}

function switchParentTab(tabId) {
  if (!tabId) return;
  const changed = tabId !== currentParentTab;
  currentParentTab = tabId;

  const navBtns = document.querySelectorAll('[data-parent-tab]');
  navBtns.forEach(btn => {
    const isActive = btn.dataset.parentTab === tabId;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  if (changed && typeof triggerHaptic === 'function') triggerHaptic(8);
  if (parentBottomNav && typeof syncSlidingIndicator === 'function') {
    syncSlidingIndicator(parentBottomNav, { activeSelector: '.bottom-nav-item.active', thumbClass: 'thumb-nav' });
  }

  ['paneOrtuAbsensi', 'paneOrtuPrestasi', 'paneOrtuBiodata'].forEach(id => {
    const pane = document.getElementById(id);
    if (pane) pane.classList.toggle('hidden', id !== tabId);
  });

  if (tabId === 'paneOrtuAbsensi' && parentFilterTabs && typeof syncSlidingIndicator === 'function') {
    requestAnimationFrame(() => {
      syncSlidingIndicator(parentFilterTabs, { activeSelector: '.filter-pill-btn.active', thumbClass: 'thumb-filter', instant: true });
    });
  }

  if (headerStudentName) {
    headerStudentName.classList.toggle('hidden', tabId === 'paneOrtuAbsensi');
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
  if (window.history && typeof window.history.replaceState === 'function') {
    try { window.history.replaceState(null, '', '#' + tabId); } catch (e) {}
  }
}

// Auth / Login

function showParentLogin(clearPin = false) {
  document.body.classList.add('is-auth-view');
  loginParentSection.classList.remove('hidden');
  portalParentSection.classList.add('hidden');
  portalParentSection.classList.remove('is-nonaktif');
  parentHeaderProfile.classList.add('hidden');
  if (parentBottomNav) parentBottomNav.classList.add('hidden');
  if (btnUploadStudentPhoto) btnUploadStudentPhoto.classList.remove('is-disabled', 'is-loading');
  if (inputStudentPhoto) inputStudentPhoto.disabled = false;
  if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = false;
  renderAvatarVisual(parentHeroAvatar, null, '');
  renderAvatarVisual(bioCardAvatar, null, '');
  setBiodataEditMode(false);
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
    btnSubmitParentLogin.innerHTML = '<span>Buka Portal Wali Murid</span>';
  }
}

async function handleParentLogout() {
  const agreed = await openConfirmModal({
    title: 'Keluar Portal?',
    message: 'Anda perlu memasukkan ID dan PIN lagi saat masuk kembali.',
    confirmText: 'Keluar',
    cancelText: 'Batal',
    variant: 'danger'
  });
  if (agreed) {
    if (parentAuth.idSiswa && typeof clearCachedStudentPhoto === 'function') {
      clearCachedStudentPhoto('parent', parentAuth.idSiswa);
    }
    clearParentViewCache(parentAuth.idSiswa);
    parentSessionGen++;
    parentMutationGen++;
    parentPhotoLoadSeq++;
    isPhotoMutating = false;
    localStorage.removeItem('parent_id_siswa');
    localStorage.removeItem('parent_pin');
    parentAuth.idSiswa = null;
    parentAuth.pin = null;
    cachedParentData = null;
    showParentLogin(true);
  }
}

// Muat Data Portal

async function loadParentPortal(idSiswa, pin, saveToStorage = false, opts = {}) {
  const allowOfflineFallback = Boolean(opts && opts.allowCache);
  const reqGen = parentSessionGen;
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
    if (reqGen !== parentSessionGen) return false;

    if (res.ok && res.data) {
      if (saveToStorage) {
        localStorage.setItem('parent_id_siswa', idSiswa);
        localStorage.setItem('parent_pin', pin);
      }
      parentAuth.idSiswa = idSiswa;
      parentAuth.pin = pin;
      writeParentViewCache(idSiswa, res.data);

      renderParentPortal(res.data);

      const initialHash = (window.location && window.location.hash) ? window.location.hash.replace('#', '') : '';
      if (!res.data.isNonaktif && ['paneOrtuAbsensi', 'paneOrtuPrestasi', 'paneOrtuBiodata'].includes(initialHash)) {
        switchParentTab(initialHash);
      } else if (res.data.isNonaktif) {
        switchParentTab('paneOrtuAbsensi');
      }
      return true;
    } else {
      clearParentViewCache(idSiswa);
      loginParentAlert.className = 'feedback-card feedback-danger';
      loginParentAlert.textContent = res.message || 'ID atau PIN salah.';
      loginParentAlert.style.display = 'block';
      showParentLogin(true);
      if (inputStudentPin) {
        inputStudentPin.focus();
        if (typeof triggerShake === 'function') triggerShake(inputStudentPin);
      }
      return false;
    }
  } catch (err) {
    if (reqGen !== parentSessionGen) return false;
    if (allowOfflineFallback) {
      const cached = readParentViewCache(idSiswa);
      if (cached && cached.siswa) {
        renderParentPortal(cached);
        const initialHash = (window.location && window.location.hash) ? window.location.hash.replace('#', '') : '';
        if (!cached.isNonaktif && ['paneOrtuAbsensi', 'paneOrtuPrestasi', 'paneOrtuBiodata'].includes(initialHash)) {
          switchParentTab(initialHash);
        }
        showParentToast('warning', 'Mode Offline', 'Menampilkan data tersimpan terakhir (belum terverifikasi ulang).');
        return true;
      }
    }
    loginParentAlert.className = 'feedback-card feedback-danger';
    loginParentAlert.textContent = 'Gagal menghubungi server. Periksa koneksi internet Anda lalu coba lagi.';
    loginParentAlert.style.display = 'block';
    showParentLogin(false);
    return false;
  }
}

// Render Tampilan Dashboard & Charts

function renderParentPortal(data, opts = {}) {
  const isBackgroundSync = Boolean(opts && opts.isBackgroundSync);
  const prevStudentId = cachedParentData && cachedParentData.siswa ? cachedParentData.siswa.idSiswa : null;
  const s = data.siswa;
  const isAccountSwitch = Boolean(s && s.idSiswa && prevStudentId !== s.idSiswa);
  if (isAccountSwitch) {
    parentSessionGen++;
    parentMutationGen++;
    parentPhotoLoadSeq++;
    isPhotoMutating = false;
  }

  cachedParentData = data;
  document.body.classList.remove('is-auth-view');
  loginParentSection.classList.add('hidden');
  portalParentSection.classList.remove('hidden');
  parentHeaderProfile.classList.remove('hidden');

  updateProfileHeaderAndCard(s);
  // Reset avatar segera pada pergantian akun agar foto akun lama tidak pernah terbawa (termasuk siswa Nonaktif).
  if (isAccountSwitch) {
    if (btnUploadStudentPhoto) btnUploadStudentPhoto.classList.remove('is-disabled', 'is-loading');
    if (inputStudentPhoto) inputStudentPhoto.disabled = false;
    if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = false;
    renderAvatarVisual(parentHeroAvatar, null, s ? s.nama : '');
    renderAvatarVisual(bioCardAvatar, null, s ? s.nama : '');
  }

  portalParentSection.classList.toggle('is-nonaktif', Boolean(data.isNonaktif));

  // Tautan WA Pelatih (tersedia untuk siswa aktif maupun nonaktif)
  if (btnQuickContactCoach && s) {
    const waDigits = (typeof COACH_WA_PHONE === 'string' && COACH_WA_PHONE.trim()) ? formatWaPhone(COACH_WA_PHONE) : '';
    const waText = `Assalamu'alaikum Pelatih PS. RaBek, saya wali dari ${s.nama} (${s.idSiswa}).`;
    btnQuickContactCoach.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(waText)}`;
  }

  if (data.isNonaktif) {
    if (bannerNonaktif) {
      bannerNonaktif.classList.remove('hidden');
      bannerNonaktif.style.display = 'block';
    }
    textPesanNonaktif.textContent = data.pesan || 'Keanggotaan ananda sedang nonaktif. Hubungi pelatih untuk info lanjut.';
    if (activeStudentContent) activeStudentContent.style.display = 'none';
    if (heroAttendanceSummary) heroAttendanceSummary.classList.add('hidden');
    if (parentDonutChart) parentDonutChart.innerHTML = '';
    if (parentBottomNav) parentBottomNav.classList.add('hidden');
    return;
  }

  if (bannerNonaktif) {
    bannerNonaktif.classList.add('hidden');
    bannerNonaktif.style.display = 'none';
  }
  if (activeStudentContent) activeStudentContent.style.display = 'block';
  if (heroAttendanceSummary) heroAttendanceSummary.classList.remove('hidden');
  if (parentBottomNav) parentBottomNav.classList.remove('hidden');
  if (headerStudentName) {
    headerStudentName.classList.toggle('hidden', currentParentTab === 'paneOrtuAbsensi');
  }

  // Statistik Kehadiran Reguler + Donut (1 angka % tunggal, tanpa duplikasi)
  const stat = data.statistik || {};
  const totalUmum = stat.totalSesiUmum || 0;
  const percent = stat.kehadiranUmumPersen || 0;
  const tambahanCount = stat.hadirTambahan || 0;
  if (totalUmum > 0) {
    displayHadirRatio.textContent = tambahanCount > 0
      ? `${stat.hadirUmum || 0}/${totalUmum} reguler • +${tambahanCount} tambahan`
      : `${stat.hadirUmum || 0} dari ${totalUmum} sesi reguler`;
    if (window.PSCharts && parentDonutChart) {
      window.PSCharts.renderDonutGauge(parentDonutChart, {
        percent: percent,
        size: 64,
        strokeWidth: 6.5,
        color: percent >= 85 ? 'var(--success)' : 'var(--primary)',
        ariaLabel: `Keaktifan latihan reguler ${percent} persen, hadir ${stat.hadirUmum || 0} dari ${totalUmum} sesi`
      });
    }
  } else {
    displayHadirRatio.textContent = 'Belum ada jadwal reguler';
    if (window.PSCharts && parentDonutChart) {
      window.PSCharts.renderDonutGauge(parentDonutChart, {
        percent: 0,
        size: 64,
        strokeWidth: 6.5,
        isEmpty: true,
        centerText: '-',
        ariaLabel: 'Belum ada jadwal latihan reguler'
      });
    }
  }

  // Pemberitahuan Kas Belum Lunas (Ringkas & Tanpa Nominal Uang)
  const list = data.riwayat || [];
  const unpaidCount = list.filter(item => isParentUnpaidState(item.statusBayar)).length;
  if (parentUnpaidNotice && parentUnpaidNoticeText) {
    if (unpaidCount > 0) {
      parentUnpaidNotice.style.display = 'flex';
      parentUnpaidNoticeText.textContent = `${unpaidCount} sesi kas belum lunas. Bayar tunai saat latihan.`;
      syncUnpaidBannerState();
    } else {
      parentUnpaidNotice.style.display = 'none';
    }
  }

  renderParentHistory();
  renderParentPrestasi();
  if (isBackgroundSync && !isAccountSwitch && isBiodataEditMode && isBiodataDirty) {
    renderBiodataViewMode(s);
    updateBiodataCompleteness(s);
  } else {
    renderParentBiodata(s, { keepMode: isBackgroundSync && !isAccountSwitch && isBiodataEditMode });
  }
  syncParentStudentPhoto(s);

  if (typeof syncSlidingIndicator === 'function') {
    requestAnimationFrame(() => {
      if (parentBottomNav) syncSlidingIndicator(parentBottomNav, { activeSelector: '.bottom-nav-item.active', thumbClass: 'thumb-nav', instant: true });
      if (parentFilterTabs) syncSlidingIndicator(parentFilterTabs, { activeSelector: '.filter-pill-btn.active', thumbClass: 'thumb-filter', instant: true });
    });
  }
}

function renderAvatarVisual(el, dataUrl, nama) {
  if (!el) return;
  if (dataUrl) {
    el.innerHTML = `<img src="${dataUrl}" alt="Foto ${escapeHtml(nama || 'Ananda')}">`;
  } else {
    el.textContent = typeof getInitials === 'function' ? getInitials(nama) : 'PS';
  }
}

function syncPhotoControlsState(s) {
  const hasFoto = Boolean(s && s.hasFoto);
  if (btnUploadStudentPhoto) {
    const label = hasFoto ? 'Ganti foto ananda' : 'Tambah foto ananda';
    btnUploadStudentPhoto.setAttribute('aria-label', label);
    btnUploadStudentPhoto.setAttribute('title', label);
  }
  if (btnDeleteStudentPhoto) {
    btnDeleteStudentPhoto.classList.toggle('hidden', !hasFoto);
  }
}

async function syncParentStudentPhoto(s) {
  if (!s || isPhotoMutating) return;
  const reqSeq = ++parentPhotoLoadSeq;
  const reqGen = parentSessionGen;
  const ownerId = s.idSiswa;
  syncPhotoControlsState(s);

  if (!s.hasFoto) {
    renderAvatarVisual(parentHeroAvatar, null, s.nama);
    renderAvatarVisual(bioCardAvatar, null, s.nama);
    return;
  }

  const cachedUrl = typeof getCachedStudentPhoto === 'function'
    ? getCachedStudentPhoto('parent', ownerId, s.fotoRev)
    : null;
  if (cachedUrl) {
    renderAvatarVisual(parentHeroAvatar, cachedUrl, s.nama);
    renderAvatarVisual(bioCardAvatar, cachedUrl, s.nama);
    return;
  }

  // Tampilkan inisial dulu sambil memuat foto privat dari Drive
  renderAvatarVisual(parentHeroAvatar, null, s.nama);
  renderAvatarVisual(bioCardAvatar, null, s.nama);

  try {
    const res = await parentApiRequest('parentGetFoto');
    if (reqSeq !== parentPhotoLoadSeq || reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId || isPhotoMutating) return;
    if (res && res.ok && res.data && res.data.base64) {
      const dataUrl = `data:${res.data.mimeType || 'image/jpeg'};base64,${res.data.base64}`;
      if (typeof setCachedStudentPhoto === 'function') {
        setCachedStudentPhoto('parent', ownerId, res.data.fotoRev || s.fotoRev, dataUrl);
      }
      renderAvatarVisual(parentHeroAvatar, dataUrl, s.nama);
      renderAvatarVisual(bioCardAvatar, dataUrl, s.nama);
    }
  } catch (err) {
    // Biarkan inisial tampil tanpa mengganggu alur utama
  }
}

async function handleStudentPhotoSelected(e) {
  const file = e && e.target && e.target.files && e.target.files[0];
  if (!file || isPhotoMutating) return;
  const curSiswa = cachedParentData && cachedParentData.siswa;
  if (!curSiswa) return;
  const ownerId = curSiswa.idSiswa;
  const reqGen = parentSessionGen;

  isPhotoMutating = true;
  parentPhotoLoadSeq++;
  if (btnUploadStudentPhoto) {
    btnUploadStudentPhoto.classList.add('is-disabled', 'is-loading');
    btnUploadStudentPhoto.setAttribute('aria-label', 'Mengunggah foto ananda...');
  }
  if (inputStudentPhoto) inputStudentPhoto.disabled = true;
  if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = true;

  const prevUrl = (curSiswa.hasFoto && typeof getCachedStudentPhoto === 'function')
    ? getCachedStudentPhoto('parent', ownerId, curSiswa.fotoRev)
    : null;

  try {
    const prepared = await prepareStudentPhotoFile(file);
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;
    renderAvatarVisual(parentHeroAvatar, prepared.dataUrl, curSiswa.nama);
    renderAvatarVisual(bioCardAvatar, prepared.dataUrl, curSiswa.nama);

    const res = await parentApiRequest('parentUploadFoto', {
      fotoFile: { mimeType: prepared.mimeType, base64: prepared.base64 }
    });
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;

    if (res && res.ok && res.data && res.data.siswa) {
      parentMutationGen++;
      cachedParentData.siswa = res.data.siswa;
      writeParentViewCache(ownerId, cachedParentData);
      if (typeof setCachedStudentPhoto === 'function') {
        setCachedStudentPhoto('parent', res.data.siswa.idSiswa, res.data.siswa.fotoRev, prepared.dataUrl);
      }
      syncPhotoControlsState(res.data.siswa);
      if (bioLastUpdatedText && res.data.siswa.updatedAt) {
        bioLastUpdatedText.textContent = `Diperbarui: ${res.data.siswa.updatedAt} WIB`;
      }
      if (viewBioUpdatedAt && res.data.siswa.updatedAt) {
        viewBioUpdatedAt.textContent = `Diperbarui ${res.data.siswa.updatedAt} WIB`;
      }
      showParentToast('success', 'Foto Tersimpan', 'Foto profil ananda diperbarui.');
      if (typeof triggerGoldGlow === 'function') triggerGoldGlow(bioCardAvatar);
    } else {
      renderAvatarVisual(parentHeroAvatar, prevUrl, curSiswa.nama);
      renderAvatarVisual(bioCardAvatar, prevUrl, curSiswa.nama);
      syncPhotoControlsState(curSiswa);
      showParentToast('error', 'Gagal Unggah Foto', (res && res.message) || 'Coba pilih foto lain.');
    }
  } catch (err) {
    if (reqGen === parentSessionGen && parentAuth.idSiswa === ownerId) {
      renderAvatarVisual(parentHeroAvatar, prevUrl, curSiswa.nama);
      renderAvatarVisual(bioCardAvatar, prevUrl, curSiswa.nama);
      syncPhotoControlsState(curSiswa);
      showParentToast('error', 'Gagal Memproses Foto', err.message || 'Periksa file atau koneksi internet.');
    }
  } finally {
    if (reqGen === parentSessionGen) {
      isPhotoMutating = false;
      if (btnUploadStudentPhoto) btnUploadStudentPhoto.classList.remove('is-disabled', 'is-loading');
      if (inputStudentPhoto) inputStudentPhoto.disabled = false;
      if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = false;
    }
    if (inputStudentPhoto) inputStudentPhoto.value = '';
  }
}

async function handleDeleteStudentPhoto() {
  if (isPhotoMutating) return;
  const curSiswa = cachedParentData && cachedParentData.siswa;
  if (!curSiswa || !curSiswa.hasFoto) return;
  const ownerId = curSiswa.idSiswa;
  const reqGen = parentSessionGen;

  const agreed = await openConfirmModal({
    title: 'Hapus Foto Anak?',
    message: 'Foto akan dihapus dari kartu anggota dan tampilan pelatih.',
    confirmText: 'Hapus Foto',
    cancelText: 'Batal',
    variant: 'danger'
  });
  if (!agreed || reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;

  isPhotoMutating = true;
  parentPhotoLoadSeq++;
  if (btnUploadStudentPhoto) btnUploadStudentPhoto.classList.add('is-disabled', 'is-loading');
  if (inputStudentPhoto) inputStudentPhoto.disabled = true;
  if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = true;

  try {
    const res = await parentApiRequest('parentDeleteFoto');
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;
    if (res && res.ok && res.data && res.data.siswa) {
      parentMutationGen++;
      cachedParentData.siswa = res.data.siswa;
      writeParentViewCache(ownerId, cachedParentData);
      if (typeof clearCachedStudentPhoto === 'function') {
        clearCachedStudentPhoto('parent', ownerId);
      }
      renderAvatarVisual(parentHeroAvatar, null, res.data.siswa.nama);
      renderAvatarVisual(bioCardAvatar, null, res.data.siswa.nama);
      syncPhotoControlsState(res.data.siswa);
      showParentToast('success', 'Foto Dihapus', 'Foto profil ananda telah dihapus.');
    } else {
      showParentToast('error', 'Gagal Menghapus', (res && res.message) || 'Coba lagi sebentar.');
    }
  } catch (err) {
    if (reqGen === parentSessionGen && parentAuth.idSiswa === ownerId) {
      showParentToast('error', 'Koneksi Terputus', 'Periksa internet Anda lalu coba lagi.');
    }
  } finally {
    if (reqGen === parentSessionGen) {
      isPhotoMutating = false;
      if (btnUploadStudentPhoto) btnUploadStudentPhoto.classList.remove('is-disabled', 'is-loading');
      if (inputStudentPhoto) inputStudentPhoto.disabled = false;
      if (btnDeleteStudentPhoto) btnDeleteStudentPhoto.disabled = false;
    }
  }
}

function updateProfileHeaderAndCard(s) {
  if (!s) return;
  headerStudentName.textContent = s.panggilan || s.nama;
  displayChildName.textContent = s.nama + (s.panggilan ? ` (${s.panggilan})` : '');
  if (bioCardName) {
    bioCardName.textContent = s.nama || 'Biodata Ananda';
  }

  const chips = [`<span class="sand-meta-chip">${escapeHtml(s.idSiswa)}</span>`];
  if (s.tingkatan) {
    chips.push(`<span class="sand-meta-chip">${escapeHtml(s.tingkatan)}</span>`);
  }
  const isAktif = String(s.status || '').toLowerCase() === 'aktif';
  chips.push(`<span class="sand-meta-chip">${isAktif ? '<span class="status-dot-live" aria-hidden="true"></span>' : ''}${escapeHtml(s.status || 'Aktif')}</span>`);
  displayChildMeta.innerHTML = chips.join('');
}

function renderParentHistory() {
  const list = (cachedParentData && cachedParentData.riwayat) || [];
  const filtered = list.filter(item => {
    if (currentParentFilter === 'hadir') return item.statusHadir === 'Hadir';
    if (currentParentFilter === 'belum') return isParentUnpaidState(item.statusBayar);
    return true;
  });

  totalRiwayatCount.textContent = `${filtered.length} dari ${list.length} Sesi`;

  if (list.length === 0) {
    parentSessionList.innerHTML = '<div class="history-group-box"><p class="history-empty-text">Belum ada riwayat sesi latihan.</p></div>';
    return;
  }

  if (filtered.length === 0) {
    const emptyMsg = currentParentFilter === 'belum'
      ? 'Alhamdulillah, semua kas latihan ananda sudah lunas!'
      : 'Belum ada catatan kehadiran pada kategori ini.';
    parentSessionList.innerHTML = `<div class="history-group-box"><p class="history-empty-text">${emptyMsg}</p></div>`;
    return;
  }

  const checkSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const infoSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
  const pulseSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>';
  const minusSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>';

  // Kelompokkan riwayat per bulan (YYYY-MM) seperti feed aktivitas N26
  const monthGroups = new Map();
  filtered.forEach(item => {
    const ym = String(item.tanggal || '').slice(0, 7) || 'lainnya';
    if (!monthGroups.has(ym)) monthGroups.set(ym, []);
    monthGroups.get(ym).push(item);
  });

  parentSessionList.innerHTML = '';
  monthGroups.forEach((items, ym) => {
    if (ym !== 'lainnya') {
      const heading = document.createElement('div');
      heading.className = 'list-month-heading';
      heading.textContent = typeof formatBulanTahunIndo === 'function' ? formatBulanTahunIndo(ym) : ym;
      parentSessionList.appendChild(heading);
    }

    const groupBox = document.createElement('div');
    groupBox.className = 'history-group-box';

    items.forEach(item => {
      const el = document.createElement('div');
      el.className = 'history-row';

      let iconCls = 'is-absent';
      let iconSvg = minusSvg;
      let hadirLabel = 'Tidak Hadir';
      let hadirCls = 'history-status-absent';

      if (item.statusHadir === 'Hadir') {
        iconCls = 'is-hadir';
        iconSvg = checkSvg;
        hadirLabel = 'Hadir';
        hadirCls = 'history-status-hadir';
      } else if (item.statusHadir === 'Izin') {
        iconCls = 'is-izin';
        iconSvg = infoSvg;
        hadirLabel = 'Izin';
        hadirCls = 'history-status-izin';
      } else if (item.statusHadir === 'Sakit') {
        iconCls = 'is-sakit';
        iconSvg = pulseSvg;
        hadirLabel = 'Sakit';
        hadirCls = 'history-status-sakit';
      }

      let bayarHtml = '';
      if (item.statusBayar === 'Lunas') {
        bayarHtml = '<span class="history-pay-paid">Lunas</span>';
      } else if (item.statusBayar === 'Sebagian') {
        bayarHtml = '<span class="history-pay-partial">Sebagian</span>';
      } else if (item.statusBayar === 'Belum') {
        bayarHtml = '<span class="history-pay-unpaid">Belum Lunas</span>';
      }

      el.innerHTML = `
        <span class="history-row-icon ${iconCls}" aria-hidden="true">${iconSvg}</span>
        <div class="history-row-main">
          <div class="history-row-title">${escapeHtml(formatNamaLatihan(item.jenis, item.keterangan))}</div>
          <div class="history-row-meta">${escapeHtml(formatTanggalIndo(item.tanggal))}</div>
        </div>
        <div class="history-row-right">
          <span class="${hadirCls}">${hadirLabel}</span>
          ${bayarHtml}
        </div>
      `;
      groupBox.appendChild(el);
    });

    parentSessionList.appendChild(groupBox);
  });
  if (typeof applyStaggerReveal === 'function') {
    applyStaggerReveal(parentSessionList, '.history-row');
  }
}

// Tab 2: Prestasi & Sertifikat Anak

function renderParentPrestasi() {
  if (!parentPrestasiList) return;
  const list = (cachedParentData && cachedParentData.prestasi) || [];
  const verifiedCount = list.filter(p => p.statusVerifikasi === 'Terverifikasi').length;
  const pendingCount = list.length - verifiedCount;

  if (statTotalPrestasi) statTotalPrestasi.textContent = `${list.length} Prestasi`;
  if (parentPrestasiVerifiedCount) parentPrestasiVerifiedCount.textContent = `${verifiedCount}`;
  if (parentPrestasiPendingCount) parentPrestasiPendingCount.textContent = `${pendingCount}`;

  if (list.length === 0) {
    parentPrestasiList.innerHTML = `
      <div class="empty-state-box">
        <div class="empty-state-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"></circle><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"></path></svg>
        </div>
        <div class="empty-state-title">Belum ada prestasi tercatat</div>
        <div class="empty-state-desc">Unggah sertifikat dan surat keterangan turnamen ananda di sini.</div>
      </div>
    `;
    return;
  }

  const docSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
  const checkSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const clockSvg = '<svg class="inline-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  parentPrestasiList.innerHTML = '';
  list.forEach(item => {
    const isVerified = item.statusVerifikasi === 'Terverifikasi';
    const hasMissingDoc = !item.hasSertifikat || !item.hasSkPrestasi;
    const medal = typeof getRankMedalInfo === 'function' ? getRankMedalInfo(item.peringkat) : { cls: 'medal-gold', label: '1' };

    const card = document.createElement('div');
    card.className = 'prestasi-card';

    const sertifikatHtml = item.hasSertifikat
      ? `<button type="button" class="doc-link-btn btn-view-parent-doc" data-doc-type="sertifikat" aria-label="Buka Sertifikat ${escapeHtml(item.namaTurnamen)}">${docSvg}<span>Sertifikat</span></button>`
      : `<span class="doc-missing-slot">Belum ada Sertifikat</span>`;

    const skHtml = item.hasSkPrestasi
      ? `<button type="button" class="doc-link-btn btn-view-parent-doc" data-doc-type="skPrestasi" aria-label="Buka Surat Keterangan ${escapeHtml(item.namaTurnamen)}">${docSvg}<span>Surat Keterangan</span></button>`
      : `<span class="doc-missing-slot">Belum ada SK</span>`;

    card.innerHTML = `
      <div class="prestasi-card-top">
        <span class="medal-circle ${medal.cls}" aria-hidden="true">${medal.label}</span>
        <div class="prestasi-head-text">
          <div class="prestasi-title">${escapeHtml(item.namaTurnamen)}</div>
          <div class="prestasi-subtitle">${escapeHtml(formatTanggalIndo(item.tanggalTurnamen))}</div>
        </div>
        <span class="${isVerified ? 'badge-status-verified' : 'badge-status-pending'}">
          ${isVerified ? checkSvg : clockSvg}
          <span>${isVerified ? 'Terverifikasi' : 'Menunggu'}</span>
        </span>
      </div>

      <div class="prestasi-badges">
        <span class="badge-peringkat">${escapeHtml(item.peringkat)}</span>
        ${item.kategori ? `<span class="badge-kategori">${escapeHtml(item.kategori)}</span>` : ''}
      </div>

      <div class="prestasi-docs-grid">
        ${sertifikatHtml}
        ${skHtml}
      </div>

      ${item.catatanPelatih ? `<div class="prestasi-note-box"><strong>Catatan Pelatih:</strong> ${escapeHtml(item.catatanPelatih)}</div>` : ''}

      ${isVerified ? '' : `
        <div class="prestasi-card-actions">
          <button type="button" class="btn btn-secondary btn-sm btn-edit-prestasi">${hasMissingDoc ? 'Lengkapi Dokumen' : 'Edit'}</button>
          <button type="button" class="btn btn-danger-outline btn-sm btn-delete-prestasi">Hapus</button>
        </div>
      `}
    `;

    card.querySelectorAll('.btn-view-parent-doc').forEach(btn => {
      btn.addEventListener('click', () => {
        const docType = btn.dataset.docType;
        openPrestasiDocViewer({
          title: docType === 'sertifikat' ? 'Sertifikat Kejuaraan' : 'Surat Keterangan Prestasi',
          subtitle: item.namaTurnamen,
          fetcher: () => parentApiRequest('parentGetPrestasiFile', { idPrestasi: item.idPrestasi, docType })
        });
      });
    });

    const btnEdit = card.querySelector('.btn-edit-prestasi');
    if (btnEdit) {
      btnEdit.addEventListener('click', () => {
        openPrestasiModal(item);
      });
    }
    const btnDel = card.querySelector('.btn-delete-prestasi');
    if (btnDel) {
      btnDel.addEventListener('click', () => handleDeletePrestasi(item));
    }
    parentPrestasiList.appendChild(card);
  });
  if (typeof applyStaggerReveal === 'function') {
    applyStaggerReveal(parentPrestasiList, '.prestasi-card');
  }
}

function updateUploadSlotPreview(inputEl, boxEl, statusEl, pillEl, label) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) {
    if (boxEl) boxEl.classList.remove('has-file');
    if (statusEl) statusEl.textContent = `Belum ada file ${label} baru dipilih.`;
    if (pillEl) pillEl.textContent = 'Pilih File';
    return;
  }
  if (boxEl) boxEl.classList.add('has-file');
  if (statusEl) {
    statusEl.textContent = `${file.name} (${formatFileSize(file.size)})`;
  }
  if (pillEl) pillEl.textContent = 'Ganti';
}

function openPrestasiModal(existingItem) {
  if (!prestasiModal) return;
  parentPrestasiModalSeq++;
  lastParentModalTriggerEl = document.activeElement;

  prestasiFormAlert.style.display = 'none';
  if (btnSavePrestasi) btnSavePrestasi.disabled = false;
  inputFileSertifikat.value = '';
  inputFileSkPrestasi.value = '';
  slotSertifikatBox.classList.remove('has-file');
  slotSkBox.classList.remove('has-file');

  if (existingItem) {
    prestasiModalTitle.textContent = 'Edit / Lengkapi Prestasi';
    prestasiModalSubtitle.textContent = 'Perbarui detail atau lengkapi dokumen yang belum diunggah.';
    editPrestasiId.value = existingItem.idPrestasi;
    inputNamaTurnamen.value = existingItem.namaTurnamen || '';
    inputPeringkat.value = existingItem.peringkat || 'Juara 1';
    inputTanggalTurnamen.value = existingItem.tanggalTurnamen || getTodayLocalYMD();
    inputKategoriTurnamen.value = existingItem.kategori || '';

    statusFileSertifikat.textContent = existingItem.hasSertifikat
      ? 'Sertifikat sudah tersimpan. Pilih file baru jika ingin mengganti.'
      : 'Sertifikat belum diunggah. Pilih foto atau PDF.';
    if (existingItem.hasSertifikat) slotSertifikatBox.classList.add('has-file');
    if (pillFileSertifikat) pillFileSertifikat.textContent = existingItem.hasSertifikat ? 'Ganti' : 'Pilih File';

    statusFileSkPrestasi.textContent = existingItem.hasSkPrestasi
      ? 'Surat Keterangan sudah tersimpan. Pilih file baru jika ingin mengganti.'
      : 'Surat Keterangan belum diunggah. Pilih foto atau PDF.';
    if (existingItem.hasSkPrestasi) slotSkBox.classList.add('has-file');
    if (pillFileSkPrestasi) pillFileSkPrestasi.textContent = existingItem.hasSkPrestasi ? 'Ganti' : 'Pilih File';

    prestasiReverifyHint.classList.add('hidden');
    btnSavePrestasi.textContent = 'Simpan Perubahan';
  } else {
    prestasiModalTitle.textContent = 'Tambah Prestasi Ananda';
    prestasiModalSubtitle.textContent = 'Unggah Sertifikat dan Surat Keterangan Prestasi.';
    editPrestasiId.value = '';
    inputNamaTurnamen.value = '';
    inputPeringkat.value = 'Juara 1';
    inputTanggalTurnamen.value = getTodayLocalYMD();
    inputKategoriTurnamen.value = '';
    statusFileSertifikat.textContent = 'Foto otomatis dikompres. PDF maks 4 MB.';
    statusFileSkPrestasi.textContent = 'Boleh diisi sekarang atau menyusul.';
    if (pillFileSertifikat) pillFileSertifikat.textContent = 'Pilih File';
    if (pillFileSkPrestasi) pillFileSkPrestasi.textContent = 'Pilih File';
    prestasiReverifyHint.classList.add('hidden');
    btnSavePrestasi.textContent = 'Unggah & Simpan Prestasi';
  }

  prestasiModal.classList.remove('hidden');
  if (typeof focusFirstInModal === 'function') focusFirstInModal(prestasiModal);
}

function closePrestasiModal() {
  if (!prestasiModal) return;
  parentPrestasiModalSeq++;
  prestasiModal.classList.add('hidden');
  if (typeof restoreModalFocus === 'function') restoreModalFocus(lastParentModalTriggerEl);
  lastParentModalTriggerEl = null;
}

function showPrestasiFormError(msg) {
  prestasiFormAlert.textContent = msg;
  prestasiFormAlert.style.display = 'block';
  prestasiFormAlert.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function handleSavePrestasi() {
  prestasiFormAlert.style.display = 'none';

  const idPrestasi = editPrestasiId.value.trim();
  const namaTurnamen = inputNamaTurnamen.value.trim();
  const peringkat = inputPeringkat.value;
  const tanggalTurnamen = inputTanggalTurnamen.value.trim();
  const kategori = inputKategoriTurnamen.value.trim();
  const rawSertifikat = inputFileSertifikat.files && inputFileSertifikat.files[0];
  const rawSk = inputFileSkPrestasi.files && inputFileSkPrestasi.files[0];

  if (namaTurnamen.length < 3) {
    showPrestasiFormError('Nama turnamen wajib diisi minimal 3 karakter.');
    inputNamaTurnamen.focus();
    if (typeof triggerShake === 'function') triggerShake(inputNamaTurnamen);
    return;
  }
  if (!tanggalTurnamen) {
    showPrestasiFormError('Tanggal turnamen wajib dipilih.');
    inputTanggalTurnamen.focus();
    if (typeof triggerShake === 'function') triggerShake(inputTanggalTurnamen);
    return;
  }
  if (!idPrestasi && !rawSertifikat && !rawSk) {
    showPrestasiFormError('Unggah minimal satu dokumen (Sertifikat atau Surat Keterangan Prestasi).');
    if (typeof triggerShake === 'function') triggerShake(slotSertifikatBox);
    return;
  }

  const ownerId = parentAuth.idSiswa;
  const reqGen = parentSessionGen;
  if (!ownerId) return;

  const modalSession = parentPrestasiModalSeq;
  const originalBtnText = btnSavePrestasi.textContent;
  btnSavePrestasi.disabled = true;
  btnSavePrestasi.innerHTML = '<span class="spinner"></span> Menyiapkan dokumen...';

  try {
    let sertifikatFile = null;
    let skPrestasiFile = null;

    if (rawSertifikat) {
      sertifikatFile = await preparePrestasiUploadFile(rawSertifikat, 'Sertifikat');
    }
    if (rawSk) {
      skPrestasiFile = await preparePrestasiUploadFile(rawSk, 'Surat Keterangan Prestasi');
    }
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;

    if (modalSession === parentPrestasiModalSeq) {
      btnSavePrestasi.innerHTML = '<span class="spinner"></span> Mengunggah ke server...';
    }

    const payload = {
      namaTurnamen: namaTurnamen,
      peringkat: peringkat,
      kategori: kategori,
      tanggalTurnamen: tanggalTurnamen
    };
    if (idPrestasi) payload.idPrestasi = idPrestasi;
    if (sertifikatFile) payload.sertifikatFile = sertifikatFile;
    if (skPrestasiFile) payload.skPrestasiFile = skPrestasiFile;

    const res = await parentApiRequest('parentSavePrestasi', payload);
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId || !cachedParentData) return;

    if (res.ok && res.data && res.data.prestasi) {
      parentMutationGen++;
      const saved = res.data.prestasi;
      if (!cachedParentData.prestasi) cachedParentData.prestasi = [];
      const idx = cachedParentData.prestasi.findIndex(p => p.idPrestasi === saved.idPrestasi);
      if (idx !== -1) {
        cachedParentData.prestasi[idx] = saved;
      } else {
        cachedParentData.prestasi.unshift(saved);
      }
      writeParentViewCache(ownerId, cachedParentData);
      renderParentPrestasi();
      if (modalSession === parentPrestasiModalSeq) {
        closePrestasiModal();
      }
      showParentToast('success', 'Prestasi Tersimpan', res.message || 'Dokumen prestasi berhasil disimpan.');
      const firstCard = parentPrestasiList ? parentPrestasiList.querySelector('.prestasi-card') : null;
      if (firstCard && typeof triggerGoldGlow === 'function') triggerGoldGlow(firstCard);
    } else if (modalSession === parentPrestasiModalSeq) {
      showPrestasiFormError(res.message || 'Gagal menyimpan prestasi. Periksa kembali isian Anda.');
    }
  } catch (err) {
    if (reqGen === parentSessionGen && parentAuth.idSiswa === ownerId && modalSession === parentPrestasiModalSeq) {
      showPrestasiFormError(err.message || 'Gagal mengunggah dokumen. Periksa koneksi internet Anda lalu coba lagi.');
    }
  } finally {
    if (modalSession === parentPrestasiModalSeq) {
      btnSavePrestasi.disabled = false;
      btnSavePrestasi.textContent = originalBtnText;
    }
  }
}

async function handleDeletePrestasi(item) {
  const ownerId = parentAuth.idSiswa;
  const reqGen = parentSessionGen;
  if (!ownerId) return;

  const agreed = await openConfirmModal({
    title: 'Hapus Data Prestasi',
    message: `Hapus catatan prestasi "${item.namaTurnamen}" (${item.peringkat}) beserta dokumen yang diunggah?`,
    confirmText: 'Ya, Hapus',
    cancelText: 'Batal',
    variant: 'danger'
  });
  if (!agreed || reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId) return;

  try {
    const res = await parentApiRequest('parentDeletePrestasi', { idPrestasi: item.idPrestasi });
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId || !cachedParentData) return;
    if (res.ok) {
      parentMutationGen++;
      cachedParentData.prestasi = (cachedParentData.prestasi || []).filter(p => p.idPrestasi !== item.idPrestasi);
      writeParentViewCache(ownerId, cachedParentData);
      renderParentPrestasi();
      showParentToast('success', 'Prestasi Dihapus', 'Catatan prestasi berhasil dihapus.');
    } else {
      showParentToast('error', 'Gagal Menghapus', res.message || 'Tidak dapat menghapus prestasi.');
    }
  } catch (err) {
    if (reqGen === parentSessionGen && parentAuth.idSiswa === ownerId) {
      showParentToast('error', 'Koneksi Terputus', 'Periksa koneksi internet Anda lalu coba lagi.');
    }
  }
}

// Tab 3: Biodata Anak (Mode Profil & Mode Edit)

function setViewField(el, val) {
  if (!el) return;
  const clean = String(val || '').trim();
  if (clean) {
    el.textContent = clean;
    el.classList.remove('is-empty');
  } else {
    el.textContent = 'Belum diisi';
    el.classList.add('is-empty');
  }
}

function renderBiodataViewMode(s) {
  if (!s) return;
  setViewField(viewBioNama, s.nama);
  setViewField(viewBioPanggilan, s.panggilan);
  setViewField(viewBioJenisKelamin, s.jenisKelamin);

  const tempat = String(s.tempatLahir || '').trim();
  const tgl = s.tanggalLahir ? formatBirthDateIndo(s.tanggalLahir) : '';
  const ttlCombined = tempat && tgl ? `${tempat}, ${tgl}` : (tempat || tgl);
  setViewField(viewBioTtl, ttlCombined);

  setViewField(viewBioNoHpWali, s.noHpWali);
  setViewField(viewBioSekolah, s.sekolah);
  setViewField(viewBioKelas, s.kelas);
  setViewField(viewBioAlamat, s.alamat);

  if (viewBioUpdatedAt) {
    viewBioUpdatedAt.textContent = s.updatedAt
      ? `Diperbarui ${s.updatedAt} WIB`
      : '';
  }
}

function fillBiodataFormInputs(s) {
  if (!s) return;
  if (bioNama) bioNama.value = s.nama || '';
  if (bioPanggilan) bioPanggilan.value = s.panggilan || '';
  if (bioJenisKelamin) bioJenisKelamin.value = s.jenisKelamin || '';
  if (bioTempatLahir) bioTempatLahir.value = s.tempatLahir || '';
  if (bioTanggalLahir) bioTanggalLahir.value = s.tanggalLahir || '';
  if (bioNoHpWali) bioNoHpWali.value = s.noHpWali || '';
  if (bioSekolah) bioSekolah.value = s.sekolah || '';
  if (bioKelas) bioKelas.value = s.kelas || '';
  if (bioAlamat) bioAlamat.value = s.alamat || '';

  if (bioLastUpdatedText) {
    bioLastUpdatedText.textContent = s.updatedAt
      ? `Diperbarui: ${s.updatedAt} WIB`
      : '';
  }
}

function renderParentBiodata(s, opts = {}) {
  if (!s) return;
  if (bioCardName) bioCardName.textContent = s.nama || 'Biodata Ananda';
  if (bioReadonlyId) bioReadonlyId.textContent = s.idSiswa || '-';
  if (bioReadonlyTingkatan) bioReadonlyTingkatan.textContent = s.tingkatan || 'Belum diisi pelatih';
  if (bioReadonlyGabung) bioReadonlyGabung.textContent = s.tglGabung ? formatTanggalIndo(s.tglGabung) : '-';
  if (bioReadonlyStatus) bioReadonlyStatus.textContent = s.status || '-';

  renderBiodataViewMode(s);
  fillBiodataFormInputs(s);

  setBiodataDirty(false);
  updateBiodataCompleteness(s);
  if (!opts.keepMode) {
    setBiodataEditMode(false);
  }
}

function updateBiodataCompleteness(s) {
  const fields = [
    s.nama, s.panggilan, s.jenisKelamin, s.tempatLahir,
    s.tanggalLahir, s.noHpWali, s.sekolah, s.kelas, s.alamat
  ];
  const filledCount = fields.filter(v => String(v || '').trim().length > 0).length;
  const totalCount = fields.length;
  const pct = Math.round((filledCount / totalCount) * 100);
  const isComplete = filledCount === totalCount;

  if (biodataProgressLabel) {
    biodataProgressLabel.textContent = `${filledCount}/${totalCount} terisi`;
  }
  if (btnToggleBiodataEditText) {
    btnToggleBiodataEditText.textContent = isComplete ? 'Edit' : 'Lengkapi';
  }
  if (window.PSCharts && biodataDonutChart) {
    window.PSCharts.renderDonutGauge(biodataDonutChart, {
      percent: pct,
      size: 48,
      strokeWidth: 5,
      color: isComplete ? '#4ADE80' : '#E8C55A',
      trackColor: 'rgba(255, 255, 255, 0.22)',
      textColor: '#FFFFFF',
      centerText: `${filledCount}/${totalCount}`,
      ariaLabel: `Kelengkapan biodata ${filledCount} dari ${totalCount} kolom terisi`
    });
  }
  if (biodataProgressHint) {
    const remaining = totalCount - filledCount;
    biodataProgressHint.classList.toggle('hidden', isComplete);
    if (!isComplete) {
      biodataProgressHint.textContent = `${remaining} kolom belum diisi.`;
    }
  }
}

function showBiodataAlert(type, msg) {
  if (!biodataFormAlert) return;
  biodataFormAlert.className = `feedback-card feedback-${type}`;
  biodataFormAlert.textContent = msg;
  biodataFormAlert.style.display = 'block';
}

async function handleSaveBiodata(e) {
  e.preventDefault();
  if (biodataFormAlert) biodataFormAlert.style.display = 'none';

  const nama = bioNama.value.trim();
  const panggilan = bioPanggilan.value.trim();
  const jenisKelamin = bioJenisKelamin.value;
  const tempatLahir = bioTempatLahir.value.trim();
  const tanggalLahir = bioTanggalLahir.value.trim();
  const noHpWali = bioNoHpWali.value.trim();
  const sekolah = bioSekolah.value.trim();
  const kelas = bioKelas.value.trim();
  const alamat = bioAlamat.value.trim();

  if (nama.length < 2) {
    showBiodataAlert('danger', 'Nama lengkap anak wajib diisi minimal 2 karakter.');
    bioNama.focus();
    if (typeof triggerShake === 'function') triggerShake(bioNama);
    return;
  }

  if (noHpWali) {
    const digits = noHpWali.replace(/[\s\-().+]/g, '');
    if (!/^\d{9,15}$/.test(digits)) {
      showBiodataAlert('danger', 'Nomor HP/WhatsApp wali harus berisi 9 sampai 15 angka (contoh: 081234567890).');
      bioNoHpWali.focus();
      if (typeof triggerShake === 'function') triggerShake(bioNoHpWali);
      return;
    }
  }

  const ownerId = parentAuth.idSiswa;
  const reqGen = parentSessionGen;
  if (!ownerId || isBiodataSaving) return;

  const submittedRev = biodataDraftRev;
  isBiodataSaving = true;
  btnSaveBiodata.disabled = true;
  if (btnCancelBiodataEdit) btnCancelBiodataEdit.disabled = true;
  btnSaveBiodata.innerHTML = '<span class="spinner"></span> Menyimpan biodata...';

  try {
    const res = await parentApiRequest('parentUpdateBiodata', {
      nama,
      panggilan,
      jenisKelamin,
      tempatLahir,
      tanggalLahir,
      noHpWali,
      sekolah,
      kelas,
      alamat
    });
    if (reqGen !== parentSessionGen || parentAuth.idSiswa !== ownerId || !cachedParentData) return;

    if (res.ok && res.data && res.data.siswa) {
      parentMutationGen++;
      cachedParentData.siswa = res.data.siswa;
      writeParentViewCache(ownerId, cachedParentData);
      updateProfileHeaderAndCard(res.data.siswa);
      if (!isBiodataDirty || biodataDraftRev === submittedRev) {
        renderParentBiodata(res.data.siswa);
        if (biodataFormAlert) biodataFormAlert.style.display = 'none';
      } else {
        renderBiodataViewMode(res.data.siswa);
        if (bioCardName) bioCardName.textContent = res.data.siswa.nama || 'Biodata Ananda';
        if (bioLastUpdatedText && res.data.siswa.updatedAt) {
          bioLastUpdatedText.textContent = `Diperbarui: ${res.data.siswa.updatedAt} WIB`;
        }
        updateBiodataCompleteness(res.data.siswa);
      }
      showParentToast('success', 'Biodata Tersimpan', 'Profil ananda berhasil diperbarui.');
      const savedS = res.data.siswa;
      const allNineFilled = [
        savedS.nama, savedS.panggilan, savedS.jenisKelamin, savedS.tempatLahir,
        savedS.tanggalLahir, savedS.noHpWali, savedS.sekolah, savedS.kelas, savedS.alamat
      ].every(v => String(v || '').trim().length > 0);
      if (typeof triggerGoldGlow === 'function') {
        if (biodataViewMode && !biodataViewMode.classList.contains('hidden')) {
          triggerGoldGlow(biodataViewMode);
        }
        if (allNineFilled) {
          const memberCard = document.querySelector('#paneOrtuBiodata .member-digital-card');
          if (memberCard) triggerGoldGlow(memberCard);
        }
      }
    } else {
      const errMsg = res.message || 'Gagal menyimpan biodata. Periksa kembali isian Anda.';
      if (isBiodataEditMode) {
        showBiodataAlert('danger', errMsg);
      } else {
        showParentToast('error', 'Gagal Menyimpan', errMsg);
      }
    }
  } catch (err) {
    if (reqGen === parentSessionGen && parentAuth.idSiswa === ownerId) {
      const netMsg = 'Koneksi internet terputus. Periksa jaringan Anda lalu coba simpan kembali.';
      if (isBiodataEditMode) {
        showBiodataAlert('danger', netMsg);
      } else {
        showParentToast('error', 'Koneksi Terputus', netMsg);
      }
    }
  } finally {
    isBiodataSaving = false;
    btnSaveBiodata.disabled = false;
    if (btnCancelBiodataEdit) btnCancelBiodataEdit.disabled = false;
    btnSaveBiodata.innerHTML = '<span>Simpan Biodata</span>';
  }
}
