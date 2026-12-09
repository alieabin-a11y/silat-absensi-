// PWA Support & Install Prompt Handler - PS. RaBek
(function () {
  'use strict';

  // 1. Registrasi Service Worker & deteksi pembaruan otomatis
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch((err) => {
          console.warn('[PWA] Registrasi Service Worker gagal:', err);
        });
    });
  }

  // Cek apakah sudah dalam mode standalone (aplikasi terpasang)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) {
    console.log('[PWA] Berjalan dalam mode aplikasi standalone.');
    return;
  }

  // Cek apakah user pernah menutup banner dalam 7 hari terakhir
  const lastDismissed = localStorage.getItem('silat_pwa_dismissed');
  if (lastDismissed && (Date.now() - parseInt(lastDismissed, 10)) < 7 * 24 * 60 * 60 * 1000) {
    return;
  }

  let deferredPrompt = null;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

  function getBannerBottomOffset() {
    const bottomNavEl = document.getElementById('bottomNav');
    if (bottomNavEl && !bottomNavEl.classList.contains('hidden')) {
      return '78px';
    }
    return '16px';
  }

  // Buat Elemen Banner PWA
  function createInstallBanner() {
    if (document.getElementById('pwaInstallBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'pwaInstallBanner';
    banner.style.cssText = `
      position: fixed;
      bottom: ${getBannerBottomOffset()};
      left: 16px;
      right: 16px;
      max-width: 420px;
      margin: 0 auto;
      background: linear-gradient(135deg, #4A0A0C 0%, #7B1317 100%);
      color: #FFFFFF;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1px solid rgba(212, 175, 55, 0.5);
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
      display: flex;
      flex-direction: column;
      gap: 10px;
      z-index: 9998;
      font-family: inherit;
      animation: slideUp 0.3s ease-out;
    `;

    banner.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <img src="icons/icon-192.png?v=2" alt="Logo PS. RaBek" style="width: 38px; height: 38px; border-radius: 10px; border: 1px solid rgba(212,175,55,0.55); flex-shrink: 0; background: #5A0D10;">
          <div style="line-height: 1.25;">
            <div style="font-weight: 700; font-size: 0.85rem; color: #FDE68A;">Pasang PS. RaBek di HP</div>
            <div style="font-size: 0.72rem; color: #E2E8F0; margin-top: 2px;">Buka absensi lebih cepat dari layar utama</div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
          <button id="pwaBtnInstall" type="button" style="
            background: #D4AF37;
            color: #3B0709;
            font-weight: 700;
            font-size: 0.78rem;
            border: none;
            min-height: 44px;
            padding: 8px 14px;
            border-radius: 8px;
            cursor: pointer;
          ">Pasang</button>
          <button id="pwaBtnDismiss" type="button" aria-label="Tutup banner instalasi" style="
            background: transparent;
            color: #E2E8F0;
            font-size: 1rem;
            border: none;
            min-width: 44px;
            min-height: 44px;
            padding: 4px;
            cursor: pointer;
            line-height: 1;
          ">✕</button>
        </div>
      </div>
      <div id="pwaInstallGuide" style="display: none; font-size: 0.78rem; line-height: 1.45; color: #FFF8E1; background: rgba(0,0,0,0.28); padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(212,175,55,0.35);"></div>
    `;

    document.body.appendChild(banner);

    // Sinkronkan posisi banner jika bottomNav muncul/hilang setelah login
    const bottomNavEl = document.getElementById('bottomNav');
    if (bottomNavEl && window.MutationObserver) {
      const observer = new MutationObserver(() => {
        if (document.body.contains(banner)) {
          banner.style.bottom = getBannerBottomOffset();
        } else {
          observer.disconnect();
        }
      });
      observer.observe(bottomNavEl, { attributes: true, attributeFilter: ['class'] });
    }

    const guideEl = document.getElementById('pwaInstallGuide');

    // Event Klik Pasang
    document.getElementById('pwaBtnInstall').addEventListener('click', () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then((choiceResult) => {
          if (choiceResult.outcome === 'accepted') {
            console.log('[PWA] User menerima instalasi aplikasi');
          }
          deferredPrompt = null;
          banner.remove();
        });
      } else if (guideEl) {
        guideEl.style.display = guideEl.style.display === 'none' ? 'block' : 'none';
        guideEl.textContent = isIOS
          ? "Cara pasang di iPhone/iPad: ketuk ikon Bagikan di bilah bawah Safari, lalu pilih 'Tambah ke Layar Utama'."
          : "Cara pasang: buka menu browser (ikon titik 3 di pojok kanan atas), lalu pilih 'Pasang Aplikasi' atau 'Tambahkan ke Layar Utama'.";
      }
    });

    // Event Klik Tutup
    document.getElementById('pwaBtnDismiss').addEventListener('click', () => {
      localStorage.setItem('silat_pwa_dismissed', Date.now().toString());
      banner.remove();
    });
  }

  // Tangkap event instalasi browser Android / Chrome / Edge
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    createInstallBanner();
  });

  // Untuk iOS Safari (karena tidak ada beforeinstallprompt)
  if (isIOS && !isStandalone) {
    window.addEventListener('load', () => {
      setTimeout(createInstallBanner, 2000);
    });
  }

})();

