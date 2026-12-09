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

    let settled = false;
    function cleanup(result) {
      if (settled) return;
      settled = true;
      overlay.classList.add('hidden');
      acceptBtn.removeEventListener('click', onAccept);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeyDown);
      resolve(result);
    }

    function onAccept() { cleanup(true); }
    function onCancel() { cleanup(false); }
    function onBackdrop(e) {
      if (e.target === overlay) cleanup(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') cleanup(false);
    }

    acceptBtn.addEventListener('click', onAccept);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeyDown);

    overlay.classList.remove('hidden');
    cancelBtn.focus();
  });
}

window.PSRabek = {
  API_URL,
  COACH_WA_PHONE,
  escapeHtml,
  formatTanggalIndo,
  formatTanggalPendekIndo,
  formatNamaLatihan,
  formatWaPhone,
  openConfirmModal
};
