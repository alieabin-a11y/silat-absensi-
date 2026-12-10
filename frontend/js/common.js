/**
 * common.js — Konfigurasi bersama, helper format, dan modal konfirmasi untuk PS. RaBek.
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
  if (j === 'khusus') return 'Latihan Khusus TC';
  if (j === 'ujian') return 'Ujian Kenaikan Tingkat';
  if (keterangan && typeof keterangan === 'string' && keterangan.trim() && !/^latihan rutin umum$/i.test(keterangan.trim())) {
    return keterangan.trim();
  }
  return 'Latihan Reguler';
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

window.PSRabek = {
  API_URL,
  COACH_WA_PHONE,
  escapeHtml,
  formatTanggalIndo,
  formatTanggalPendekIndo,
  formatNamaLatihan,
  formatWaPhone,
  openConfirmModal,
  initOfflineBanner,
  initPasswordToggles,
  renderSkeletonRows,
  focusFirstInModal,
  restoreModalFocus
};
