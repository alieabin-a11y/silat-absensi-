/**
 * common.js - Konfigurasi bersama, helper format, kompresi dokumen, dan modal konfirmasi PS. RaBek.
 */

const API_URL = 'https://script.google.com/macros/s/AKfycbzEJ0Gg3sbDU4YRk-nqwWPDab5-IAVYp-QddwFpUPRt8fOpmdrYN--B0VouKemwnGGEJw/exec';

// Isi nomor WhatsApp pelatih (contoh: '081234567890' atau '6281234567890') agar tombol Lupa PIN langsung mengarah ke chat pelatih.
const COACH_WA_PHONE = '';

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

function formatTanggalPendekIndo(ymd) {
  if (!ymd) return '-';
  const parts = String(ymd).split('-');
  if (parts.length < 3) return ymd;
  const bulanPendek = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const mIdx = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (isNaN(mIdx) || isNaN(d) || !bulanPendek[mIdx]) return ymd;
  return `${d} ${bulanPendek[mIdx]}`;
}

function formatNamaLatihan(jenis, keterangan) {
  const j = String(jenis || '').toLowerCase();
  const cleanKet = (keterangan && typeof keterangan === 'string') ? keterangan.trim() : '';
  if (j === 'tambahan') {
    return cleanKet || 'Latihan Tambahan';
  }
  if (j === 'ujian') {
    return cleanKet || 'Ujian Kenaikan Tingkat';
  }
  if (cleanKet && !/^latihan (rutin umum|reguler|umum)$/i.test(cleanKet)) {
    return cleanKet;
  }
  return 'Latihan Reguler';
}

function getSessionBadgeInfo(jenis) {
  const j = String(jenis || '').toLowerCase();
  if (j === 'tambahan') {
    return { label: 'Tambahan', cls: 'badge-tambahan' };
  }
  if (j === 'ujian') {
    return { label: 'Ujian', cls: 'badge-ujian' };
  }
  return { label: 'Reguler', cls: 'badge-umum' };
}

function formatFileSize(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Validasi dan kompresi file prestasi di browser sebelum dikirim ke Apps Script.
 * Gambar dikompres ke JPEG maks 1600px agar unggah dari HP cepat; PDF dibatasi 4 MB.
 */
async function preparePrestasiUploadFile(file, label) {
  const fieldLabel = label || 'Dokumen';
  if (!file) return null;

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const mimeType = String(file.type || '').toLowerCase();
  if (!allowedTypes.includes(mimeType)) {
    throw new Error(`Format file ${fieldLabel} belum didukung. Pilih foto JPG, PNG, WebP, atau file PDF.`);
  }

  if (mimeType === 'application/pdf') {
    const maxPdfBytes = 4 * 1024 * 1024;
    if (file.size > maxPdfBytes) {
      throw new Error(`Ukuran PDF ${fieldLabel} (${formatFileSize(file.size)}) melebihi batas 4 MB. Kompres PDF terlebih dahulu.`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    return {
      fileName: file.name || 'dokumen.pdf',
      mimeType: 'application/pdf',
      base64: base64,
      sizeBytes: file.size
    };
  }

  // Kompresi foto di browser menggunakan canvas agar teks sertifikat tetap tajam namun ringan diunggah.
  const maxRawImageBytes = 15 * 1024 * 1024;
  if (file.size > maxRawImageBytes) {
    throw new Error(`Ukuran foto ${fieldLabel} terlalu besar (${formatFileSize(file.size)}). Pilih foto di bawah 15 MB.`);
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await new Promise((resolve, reject) => {
    const imageEl = new Image();
    imageEl.onload = () => resolve(imageEl);
    imageEl.onerror = () => reject(new Error(`Foto ${fieldLabel} rusak atau tidak dapat diproses.`));
    imageEl.src = dataUrl;
  });

  const maxDim = 1600;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;
  if (targetW > maxDim || targetH > maxDim) {
    if (targetW >= targetH) {
      targetH = Math.round((targetH * maxDim) / targetW);
      targetW = maxDim;
    } else {
      targetW = Math.round((targetW * maxDim) / targetH);
      targetH = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let outDataUrl = canvas.toDataURL('image/jpeg', 0.82);
  let outBase64 = outDataUrl.split(',')[1] || '';
  let estBytes = Math.floor((outBase64.length * 3) / 4);

  if (estBytes > 3.5 * 1024 * 1024) {
    outDataUrl = canvas.toDataURL('image/jpeg', 0.65);
    outBase64 = outDataUrl.split(',')[1] || '';
    estBytes = Math.floor((outBase64.length * 3) / 4);
  }

  if (estBytes > 4.2 * 1024 * 1024) {
    throw new Error(`Foto ${fieldLabel} masih terlalu besar setelah kompresi. Coba ambil ulang dengan resolusi lebih kecil.`);
  }

  return {
    fileName: (file.name || 'dokumen').replace(/\.[^.]+$/, '') + '.jpg',
    mimeType: 'image/jpeg',
    base64: outBase64,
    sizeBytes: estBytes
  };
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Validasi, crop kotak tengah (400x400), dan kompres foto profil siswa di browser.
 */
async function prepareStudentPhotoFile(file) {
  if (!file) return null;
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const mimeType = String(file.type || '').toLowerCase();
  if (!allowedTypes.includes(mimeType)) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }
  const maxRawBytes = 15 * 1024 * 1024;
  if (file.size > maxRawBytes) {
    throw new Error(`Ukuran foto terlalu besar (${formatFileSize(file.size)}). Pilih di bawah 15 MB.`);
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await new Promise((resolve, reject) => {
    const imageEl = new Image();
    imageEl.onload = () => resolve(imageEl);
    imageEl.onerror = () => reject(new Error('Foto rusak atau tidak dapat diproses.'));
    imageEl.src = dataUrl;
  });

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);
  const outSize = 400;

  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outSize, outSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);

  let outDataUrl = canvas.toDataURL('image/jpeg', 0.82);
  let outBase64 = outDataUrl.split(',')[1] || '';
  let estBytes = Math.floor((outBase64.length * 3) / 4);

  if (estBytes > 1.5 * 1024 * 1024) {
    outDataUrl = canvas.toDataURL('image/jpeg', 0.65);
    outBase64 = outDataUrl.split(',')[1] || '';
    estBytes = Math.floor((outBase64.length * 3) / 4);
  }

  return {
    mimeType: 'image/jpeg',
    base64: outBase64,
    dataUrl: outDataUrl,
    sizeBytes: estBytes
  };
}

const studentPhotoMemCache = new Map();

function getCachedStudentPhoto(scope, idSiswa, fotoRev) {
  if (!idSiswa || !fotoRev) return null;
  const key = `ps_foto_${scope}_${idSiswa}`;
  const mem = studentPhotoMemCache.get(key);
  if (mem && mem.rev === fotoRev && mem.dataUrl) {
    return mem.dataUrl;
  }
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.rev === fotoRev && parsed.dataUrl) {
        studentPhotoMemCache.set(key, parsed);
        return parsed.dataUrl;
      }
    }
  } catch (e) {}
  return null;
}

function setCachedStudentPhoto(scope, idSiswa, fotoRev, dataUrl) {
  if (!idSiswa || !fotoRev || !dataUrl) return;
  const key = `ps_foto_${scope}_${idSiswa}`;
  const entry = { rev: fotoRev, dataUrl };
  studentPhotoMemCache.set(key, entry);
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch (e) {}
}

function clearCachedStudentPhoto(scope, idSiswa) {
  if (!idSiswa) return;
  const key = `ps_foto_${scope}_${idSiswa}`;
  studentPhotoMemCache.delete(key);
  try {
    sessionStorage.removeItem(key);
  } catch (e) {}
}

function formatWaPhone(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return digits.length >= 10 ? digits : '';
}

function openConfirmModal(options) {
  const opts = options || {};
  const title = opts.title || 'Konfirmasi';
  const message = opts.message || 'Lanjutkan tindakan ini?';
  const confirmText = opts.confirmText || 'Ya, Lanjutkan';
  const cancelText = opts.cancelText || 'Batal';
  const variant = opts.variant || 'primary';

  return new Promise((resolve) => {
    let overlay = document.getElementById('psConfirmModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'psConfirmModal';
      overlay.className = 'modal-overlay hidden';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'psConfirmTitle');
      overlay.innerHTML = `
        <div class="modal-dialog">
          <div class="modal-header">
            <div id="psConfirmIcon" class="modal-icon-svg" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            </div>
            <h3 id="psConfirmTitle" class="modal-title"></h3>
          </div>
          <div class="modal-body">
            <p id="psConfirmMessage" style="font-size: 0.92rem; color: var(--text); line-height: 1.5; white-space: pre-line; margin-bottom: 18px;"></p>
          </div>
          <div class="modal-actions">
            <button id="psConfirmAcceptBtn" type="button" class="btn btn-primary"></button>
            <button id="psConfirmCancelBtn" type="button" class="btn btn-secondary"></button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
    }

    const titleEl = document.getElementById('psConfirmTitle');
    const msgEl = document.getElementById('psConfirmMessage');
    const iconEl = document.getElementById('psConfirmIcon');
    const acceptBtn = document.getElementById('psConfirmAcceptBtn');
    const cancelBtn = document.getElementById('psConfirmCancelBtn');

    titleEl.textContent = title;
    msgEl.textContent = message;
    acceptBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;

    const btnClass = ['primary', 'success', 'danger'].includes(variant) ? `btn-${variant}` : 'btn-primary';
    acceptBtn.className = `btn ${btnClass}`;

    if (variant === 'danger') {
      iconEl.style.background = 'var(--danger-bg)';
      iconEl.style.color = 'var(--danger)';
    } else if (variant === 'success') {
      iconEl.style.background = 'var(--success-bg)';
      iconEl.style.color = 'var(--success)';
    } else {
      iconEl.style.background = 'var(--primary-light)';
      iconEl.style.color = 'var(--primary)';
    }

    const previousFocus = document.activeElement;
    let settled = false;
    function cleanup(result) {
      if (settled) return;
      settled = true;
      overlay.classList.add('hidden');
      acceptBtn.removeEventListener('click', onAccept);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus(); } catch (e) {}
      }
      resolve(result);
    }

    function onAccept() { cleanup(true); }
    function onCancel() { cleanup(false); }
    function onBackdrop(e) {
      if (e.target === overlay) cleanup(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        cleanup(false);
        return;
      }
      if (e.key === 'Tab') {
        if (document.activeElement === acceptBtn && e.shiftKey) {
          e.preventDefault();
          cancelBtn.focus();
        } else if (document.activeElement === cancelBtn && !e.shiftKey) {
          e.preventDefault();
          acceptBtn.focus();
        }
      }
    }

    acceptBtn.addEventListener('click', onAccept);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeyDown);

    overlay.classList.remove('hidden');
    cancelBtn.focus();
  });
}

function initOfflineBanner() {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  const sync = () => {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    banner.classList.toggle('hidden', !isOffline);
  };
  sync();
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
}

function initPasswordToggles() {
  const eyeOpenSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const eyeOffSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      const showing = input.type === 'password';
      input.type = showing ? 'text' : 'password';
      btn.setAttribute('aria-pressed', showing ? 'true' : 'false');
      const baseLabel = targetId === 'inputPasscode' ? 'passcode' : 'PIN';
      btn.setAttribute('aria-label', showing ? `Sembunyikan ${baseLabel}` : `Tampilkan ${baseLabel}`);
      btn.innerHTML = showing ? eyeOffSvg : eyeOpenSvg;
    });
  });
}

function renderSkeletonRows(count = 3) {
  const n = Math.max(1, Math.min(6, count || 3));
  let html = '<div role="status" aria-label="Memuat data">';
  for (let i = 0; i < n; i++) {
    html += `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-line w-60"></div>
        <div class="skeleton-line w-85"></div>
        <div class="skeleton-line w-40"></div>
      </div>
    `;
  }
  html += '</div>';
  return html;
}

function focusFirstInModal(modalEl) {
  if (!modalEl) return;
  const focusable = modalEl.querySelector('button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
  if (focusable && typeof focusable.focus === 'function') {
    try { focusable.focus(); } catch (e) {}
  }
}

function restoreModalFocus(prevEl) {
  if (prevEl && typeof prevEl.focus === 'function' && document.body.contains(prevEl)) {
    try { prevEl.focus(); } catch (e) {}
  }
}

function base64ToBlob(base64Str, mimeType) {
  const binary = atob(base64Str);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

let activeDocViewerObjectUrl = null;
let docViewerReqSeq = 0;

/**
 * Modal pratinjau & unduh dokumen prestasi privat (diambil via endpoint terautentikasi).
 */
async function openPrestasiDocViewer(options) {
  const opts = options || {};
  const title = opts.title || 'Dokumen Prestasi';
  const subtitle = opts.subtitle || '';
  const fetcher = opts.fetcher;
  if (typeof fetcher !== 'function') return;

  let overlay = document.getElementById('psDocViewerModal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'psDocViewerModal';
    overlay.className = 'modal-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'psDocViewerTitle');
    overlay.innerHTML = `
      <div class="modal-dialog modal-dialog-scroll" style="max-width: 440px;">
        <div class="modal-header">
          <div class="modal-icon-svg" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
          </div>
          <div style="min-width: 0; flex: 1;">
            <h3 id="psDocViewerTitle" class="modal-title"></h3>
            <p id="psDocViewerSubtitle" class="modal-subtitle"></p>
          </div>
          <button type="button" id="psDocViewerTopCloseBtn" class="modal-close-btn" aria-label="Tutup pratinjau dokumen">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div id="psDocViewerBody" class="modal-scroll-body" style="text-align: center;"></div>
        <div id="psDocViewerActions" class="modal-actions"></div>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  const titleEl = document.getElementById('psDocViewerTitle');
  const subtitleEl = document.getElementById('psDocViewerSubtitle');
  const bodyEl = document.getElementById('psDocViewerBody');
  const actionsEl = document.getElementById('psDocViewerActions');
  const topCloseBtn = document.getElementById('psDocViewerTopCloseBtn');

  if (activeDocViewerObjectUrl) {
    URL.revokeObjectURL(activeDocViewerObjectUrl);
    activeDocViewerObjectUrl = null;
  }

  const reqSeq = ++docViewerReqSeq;
  const previousFocus = document.activeElement;

  const closeViewer = () => {
    docViewerReqSeq++;
    overlay.classList.add('hidden');
    if (activeDocViewerObjectUrl) {
      URL.revokeObjectURL(activeDocViewerObjectUrl);
      activeDocViewerObjectUrl = null;
    }
    overlay.removeEventListener('click', onBackdrop);
    document.removeEventListener('keydown', onKeyDown);
    if (topCloseBtn) topCloseBtn.removeEventListener('click', closeViewer);
    restoreModalFocus(previousFocus);
  };
  const onBackdrop = (e) => {
    if (e.target === overlay) closeViewer();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeViewer();
  };

  titleEl.textContent = title;
  subtitleEl.textContent = subtitle;
  bodyEl.innerHTML = '<div class="doc-viewer-loading"><span class="spinner spinner-primary"></span><span>Memuat dokumen aman dari server...</span></div>';
  actionsEl.innerHTML = '<button type="button" id="psDocViewerCloseBtn" class="btn btn-secondary">Tutup</button>';
  document.getElementById('psDocViewerCloseBtn').addEventListener('click', closeViewer);
  if (topCloseBtn) topCloseBtn.addEventListener('click', closeViewer);

  overlay.addEventListener('click', onBackdrop);
  document.addEventListener('keydown', onKeyDown);
  overlay.classList.remove('hidden');
  focusFirstInModal(overlay);

  try {
    const res = await fetcher();
    if (reqSeq !== docViewerReqSeq) return;

    if (!res || !res.ok || !res.data || !res.data.base64) {
      bodyEl.innerHTML = `<div class="feedback-card feedback-danger" style="display: block; text-align: left; margin-top: 0;">${escapeHtml((res && res.message) || 'Dokumen tidak dapat dimuat.')}</div>`;
      return;
    }

    const { fileName, mimeType, base64, sizeBytes } = res.data;
    const blob = base64ToBlob(base64, mimeType);
    const objUrl = URL.createObjectURL(blob);
    activeDocViewerObjectUrl = objUrl;
    const safeName = fileName || 'dokumen-prestasi';

    if (String(mimeType || '').startsWith('image/')) {
      bodyEl.innerHTML = `
        <img src="${objUrl}" alt="${escapeHtml(title)}" class="doc-viewer-img">
        <div class="doc-viewer-meta">${escapeHtml(safeName)} (${formatFileSize(sizeBytes || blob.size)})</div>
      `;
      actionsEl.innerHTML = `
        <a href="${objUrl}" download="${escapeHtml(safeName)}" class="btn btn-primary">Unduh Dokumen</a>
        <button type="button" id="psDocViewerCloseBtn" class="btn btn-secondary">Tutup</button>
      `;
    } else {
      bodyEl.innerHTML = `
        <div class="empty-state-box" style="margin: 6px 0;">
          <div class="empty-state-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
          </div>
          <div class="empty-state-title">${escapeHtml(safeName)}</div>
          <div class="empty-state-desc" style="margin-bottom: 0;">Dokumen PDF (${formatFileSize(sizeBytes || blob.size)}). Pilih tombol di bawah untuk membuka atau mengunduh.</div>
        </div>
      `;
      actionsEl.innerHTML = `
        <a href="${objUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Buka PDF</a>
        <a href="${objUrl}" download="${escapeHtml(safeName)}" class="btn btn-secondary">Unduh PDF</a>
        <button type="button" id="psDocViewerCloseBtn" class="btn btn-secondary">Tutup</button>
      `;
    }

    document.getElementById('psDocViewerCloseBtn').addEventListener('click', closeViewer);
  } catch (err) {
    if (reqSeq !== docViewerReqSeq) return;
    bodyEl.innerHTML = '<div class="feedback-card feedback-danger" style="display: block; text-align: left; margin-top: 0;">Koneksi terputus saat memuat dokumen. Periksa jaringan internet Anda lalu coba lagi.</div>';
  }
}

function formatBulanTahunIndo(ym) {
  const bulanNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const parts = String(ym || '').split('-');
  if (parts.length < 2) return ym || '-';
  const idx = parseInt(parts[1], 10) - 1;
  return `${bulanNames[idx] || parts[1]} ${parts[0]}`;
}

function getRankMedalInfo(peringkat) {
  const p = String(peringkat || '').toLowerCase();
  if (p.includes('juara 1')) return { cls: 'medal-gold', label: '1' };
  if (p.includes('juara 2')) return { cls: 'medal-silver', label: '2' };
  if (p.includes('juara 3')) return { cls: 'medal-bronze', label: '3' };
  if (p.includes('harapan')) return { cls: 'medal-other', label: 'H' };
  return { cls: 'medal-other', label: 'P' };
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function initEntryIntro() {
  const overlay = document.getElementById('psIntroOverlay');
  if (!overlay || overlay.dataset.introBound === '1') return;

  const shouldSkip = document.documentElement.classList.contains('intro-done') ||
    prefersReducedMotion() ||
    (() => {
      try { return sessionStorage.getItem('ps_rabek_intro_seen') === '1'; } catch (e) { return false; }
    })();

  if (shouldSkip) {
    document.documentElement.classList.add('intro-done');
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    return;
  }

  overlay.dataset.introBound = '1';

  let dismissed = false;
  let autoTimer = null;
  let removeTimer = null;

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    try {
      sessionStorage.setItem('ps_rabek_intro_seen', '1');
    } catch (e) {}
    clearTimeout(autoTimer);
    overlay.removeEventListener('click', dismiss);
    document.removeEventListener('keydown', onKey);
    overlay.classList.add('is-leaving');
    overlay.setAttribute('aria-hidden', 'true');
    removeTimer = setTimeout(() => {
      document.documentElement.classList.add('intro-done');
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      clearTimeout(removeTimer);
    }, 380);
  }

  function onKey(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      if (e.key === ' ') e.preventDefault();
      dismiss();
    }
  }

  overlay.addEventListener('click', dismiss);
  document.addEventListener('keydown', onKey);
  autoTimer = setTimeout(dismiss, 1620);
}

let activeBrandAboutCleanup = null;

function openBrandAboutModal(triggerEl) {
  let overlay = document.getElementById('psBrandAboutModal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'psBrandAboutModal';
    overlay.className = 'modal-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'psBrandAboutTitle');
    overlay.innerHTML = `
      <div class="modal-dialog brand-about-dialog">
        <div class="brand-about-hero">
          <div class="brand-about-emblems">
            <div class="brand-about-badge-col">
              <div class="brand-about-medallion is-primary">
                <img src="img/logo-ps.png?v=3" alt="Lambang Pusat PSN ISMD Putra Setia" width="60" height="60">
              </div>
              <span class="brand-about-badge-caption">Lambang Pusat</span>
            </div>
            <div class="brand-about-divider" aria-hidden="true"></div>
            <div class="brand-about-badge-col">
              <div class="brand-about-medallion is-branch">
                <img src="img/logo.jpg?v=2" alt="Emblem Cabang Putra Setia Kp. Rawa Bebek" width="60" height="60">
              </div>
              <span class="brand-about-badge-caption">Cabang RaBek</span>
            </div>
          </div>
          <h3 id="psBrandAboutTitle" class="brand-about-title">ISMD Putra Setia</h3>
          <p class="brand-about-subtitle">Perguruan Silat Nasional • Cabang Kp. Rawa Bebek</p>
        </div>

        <div class="brand-about-grid">
          <div class="brand-about-tile">
            <span class="brand-about-label">Latihan Reguler</span>
            <strong class="brand-about-value">Setiap Sabtu Malam</strong>
          </div>
          <div class="brand-about-tile">
            <span class="brand-about-label">Layanan Digital</span>
            <strong class="brand-about-value">Presensi QR, Prestasi &amp; Biodata</strong>
          </div>
        </div>

        <p class="brand-about-note">Aplikasi resmi PS. RaBek untuk membantu pelatih mencatat kehadiran serta memudahkan wali murid memantau perkembangan ananda.</p>

        <div class="modal-actions" style="margin-top: 14px;">
          <button id="psBrandAboutCloseBtn" type="button" class="btn btn-primary">Tutup</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  if (typeof activeBrandAboutCleanup === 'function') {
    activeBrandAboutCleanup();
  }

  const closeBtn = document.getElementById('psBrandAboutCloseBtn');
  const previousFocus = triggerEl || document.activeElement;

  function closeModal() {
    overlay.classList.add('hidden');
    if (closeBtn) closeBtn.removeEventListener('click', closeModal);
    overlay.removeEventListener('click', onBackdrop);
    document.removeEventListener('keydown', onKeyDown);
    activeBrandAboutCleanup = null;
    restoreModalFocus(previousFocus);
  }

  function onBackdrop(e) {
    if (e.target === overlay) closeModal();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      closeModal();
      return;
    }
    if (e.key === 'Tab' && closeBtn) {
      e.preventDefault();
      closeBtn.focus();
    }
  }

  activeBrandAboutCleanup = () => {
    if (closeBtn) closeBtn.removeEventListener('click', closeModal);
    overlay.removeEventListener('click', onBackdrop);
    document.removeEventListener('keydown', onKeyDown);
  };

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', onBackdrop);
  document.addEventListener('keydown', onKeyDown);

  overlay.classList.remove('hidden');
  focusFirstInModal(overlay);
}

function initInteractiveEmblems() {
  document.querySelectorAll('[data-brand-emblem]').forEach((el) => {
    if (el.dataset.brandBound === '1') return;
    el.dataset.brandBound = '1';

    let pulseTimer = null;

    const resetTilt = () => {
      el.classList.remove('is-tilting');
      el.style.transform = '';
      el.style.removeProperty('--glint-x');
      el.style.removeProperty('--glint-y');
    };

    const updateTilt = (clientX, clientY) => {
      if (prefersReducedMotion()) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
      const rotY = (nx * 12).toFixed(2);
      const rotX = (-ny * 12).toFixed(2);
      const gx = (((nx + 1) / 2) * 100).toFixed(1) + '%';
      const gy = (((ny + 1) / 2) * 100).toFixed(1) + '%';
      el.classList.add('is-tilting');
      el.style.transform = `perspective(420px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(1.05)`;
      el.style.setProperty('--glint-x', gx);
      el.style.setProperty('--glint-y', gy);
    };

    el.addEventListener('pointermove', (e) => updateTilt(e.clientX, e.clientY));
    el.addEventListener('pointerleave', resetTilt);
    el.addEventListener('pointercancel', resetTilt);
    el.addEventListener('pointerup', resetTilt);
    el.addEventListener('blur', resetTilt);
    el.addEventListener('click', () => {
      el.classList.remove('is-pulsed');
      void el.offsetWidth;
      el.classList.add('is-pulsed');
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => el.classList.remove('is-pulsed'), 520);
      openBrandAboutModal(el);
    });
  });

  document.querySelectorAll('[data-open-brand-about]').forEach((btn) => {
    if (btn.dataset.brandBound === '1') return;
    btn.dataset.brandBound = '1';
    btn.addEventListener('click', () => openBrandAboutModal(btn));
  });
}

function initBrandExperience() {
  initEntryIntro();
  initInteractiveEmblems();
}

// Micro-Interactions Helpers (GPU-only, hormati prefers-reduced-motion)
const microTimerMap = new WeakMap();

function triggerHaptic(pattern) {
  if (prefersReducedMotion()) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern || 10);
    }
  } catch (e) {}
}

function triggerTransientClass(el, cls, durationMs) {
  if (!el || prefersReducedMotion()) return;
  const prev = microTimerMap.get(el);
  if (prev && prev[cls]) clearTimeout(prev[cls]);
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  const timer = setTimeout(() => {
    el.classList.remove(cls);
  }, durationMs);
  microTimerMap.set(el, { ...(prev || {}), [cls]: timer });
}

function triggerShake(el) {
  triggerHaptic([18, 36, 18]);
  triggerTransientClass(el, 'is-shaking', 340);
}

function triggerGoldGlow(el) {
  triggerHaptic([12, 26, 16]);
  triggerTransientClass(el, 'is-gold-glow', 760);
}

function applyStaggerReveal(containerEl, selector) {
  if (!containerEl || prefersReducedMotion()) return;
  const items = containerEl.querySelectorAll(selector);
  items.forEach((item, idx) => {
    item.style.setProperty('--stagger-i', String(Math.min(idx, 8)));
    item.classList.add('stagger-item');
  });
}

const sliderFallbackEntries = new Set();
let sliderWindowResizeBound = false;

function handleSliderFallbackResize() {
  sliderFallbackEntries.forEach((entry) => {
    if (!entry.el || !entry.el.isConnected) {
      sliderFallbackEntries.delete(entry);
      return;
    }
    syncSlidingIndicator(entry.el, entry.opts);
  });
}

function syncSlidingIndicator(containerEl, opts) {
  if (!containerEl) return;
  const o = opts || {};
  const activeSelector = o.activeSelector || '.active';
  const thumbClass = o.thumbClass || '';

  let thumb = containerEl.querySelector(':scope > .sliding-pill-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = `sliding-pill-thumb ${thumbClass}`.trim();
    thumb.setAttribute('aria-hidden', 'true');
    containerEl.insertBefore(thumb, containerEl.firstChild);
    containerEl.classList.add('has-slider');
  }

  const activeEl = containerEl.querySelector(activeSelector);
  if (!activeEl || containerEl.offsetWidth === 0 || activeEl.offsetWidth === 0) {
    return;
  }

  const instant = Boolean(o.instant) || thumb.dataset.positioned !== '1' || prefersReducedMotion();
  if (instant) thumb.classList.add('no-anim');

  thumb.style.width = `${activeEl.offsetWidth}px`;
  thumb.style.height = `${activeEl.offsetHeight}px`;
  thumb.style.transform = `translate3d(${activeEl.offsetLeft}px, ${activeEl.offsetTop}px, 0)`;
  thumb.style.opacity = '1';

  if (instant) {
    void thumb.offsetWidth;
    thumb.classList.remove('no-anim');
    thumb.dataset.positioned = '1';
  }

  if (containerEl.dataset.sliderResizeBound !== '1') {
    containerEl.dataset.sliderResizeBound = '1';
    const resizeOpts = { activeSelector, thumbClass, instant: true };
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        if (!containerEl.isConnected) {
          ro.disconnect();
          return;
        }
        syncSlidingIndicator(containerEl, resizeOpts);
      });
      ro.observe(containerEl);
    } else {
      sliderFallbackEntries.forEach((entry) => {
        if (!entry.el || !entry.el.isConnected) sliderFallbackEntries.delete(entry);
      });
      sliderFallbackEntries.add({ el: containerEl, opts: resizeOpts });
      if (!sliderWindowResizeBound) {
        sliderWindowResizeBound = true;
        window.addEventListener('resize', handleSliderFallbackResize, { passive: true });
      }
    }
  }
}

function flashRefreshDone(btnEl) {
  if (!btnEl) return;
  if (!btnEl.dataset.origSvg) {
    btnEl.dataset.origSvg = btnEl.innerHTML;
  }
  const prev = microTimerMap.get(btnEl);
  if (prev && prev.refreshDone) clearTimeout(prev.refreshDone);

  triggerHaptic(12);
  btnEl.classList.add('is-done');
  btnEl.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline class="micro-check-path" points="20 6 9 17 4 12"></polyline></svg>';

  const timer = setTimeout(() => {
    btnEl.classList.remove('is-done');
    if (btnEl.dataset.origSvg) {
      btnEl.innerHTML = btnEl.dataset.origSvg;
    }
  }, 780);
  microTimerMap.set(btnEl, { ...(prev || {}), refreshDone: timer });
}

// Ikat controller splash segera saat script dimuat agar tidak terhambat script eksternal defer (mis. html5-qrcode)
initEntryIntro();

window.PSRabek = {
  API_URL,
  COACH_WA_PHONE,
  escapeHtml,
  formatTanggalIndo,
  formatTanggalPendekIndo,
  formatBulanTahunIndo,
  formatNamaLatihan,
  getSessionBadgeInfo,
  getRankMedalInfo,
  formatFileSize,
  getInitials,
  preparePrestasiUploadFile,
  prepareStudentPhotoFile,
  getCachedStudentPhoto,
  setCachedStudentPhoto,
  clearCachedStudentPhoto,
  openPrestasiDocViewer,
  formatWaPhone,
  openConfirmModal,
  openBrandAboutModal,
  initBrandExperience,
  triggerHaptic,
  triggerShake,
  triggerGoldGlow,
  applyStaggerReveal,
  syncSlidingIndicator,
  flashRefreshDone,
  initOfflineBanner,
  initPasswordToggles,
  renderSkeletonRows,
  focusFirstInModal,
  restoreModalFocus
};
