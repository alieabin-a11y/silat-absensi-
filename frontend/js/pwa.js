// PWA Support & Install Prompt Handler - PS. RaBek
(function () {
  'use strict';

  // 1. Registrasi Service Worker & deteksi pembaruan otomatis (hanya lewati akuisisi controller pertama)
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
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
    return;
  }

  // Cek apakah user pernah menutup banner dalam 7 hari terakhir
  const lastDismissed = localStorage.getItem('silat_pwa_dismissed');
  if (lastDismissed && (Date.now() - parseInt(lastDismissed, 10)) < 7 * 24 * 60 * 60 * 1000) {
    return;
  }

  let deferredPrompt = null;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

  function createInstallBanner() {
    if (document.getElementById('pwaInstallBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'pwaInstallBanner';
    banner.className = 'pwa-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Pasang aplikasi PS. RaBek');

    banner.innerHTML = `
      <div class="pwa-banner-row">
        <div class="pwa-banner-brand">
          <img src="icons/icon-192.png?v=3" alt="Logo ISMD Putra Setia" class="pwa-banner-icon" width="36" height="36">
          <div style="min-width: 0;">
            <div class="pwa-banner-title">Pasang PS. RaBek di HP</div>
            <div class="pwa-banner-desc">Akses lebih cepat dari layar utama</div>
          </div>
        </div>
        <div class="pwa-banner-actions">
          <button id="pwaBtnInstall" type="button" class="pwa-btn-install">Pasang</button>
          <button id="pwaBtnDismiss" type="button" class="pwa-btn-dismiss" aria-label="Tutup banner instalasi">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>
      <div id="pwaInstallGuide" class="pwa-install-guide"></div>
    `;

    // Tempatkan di bagian bawah main.container agar mengalir alami dan tidak mendorong konten utama di layar pertama
    const mainContainer = document.querySelector('main.container');
    if (mainContainer) {
      mainContainer.appendChild(banner);
    } else {
      document.body.appendChild(banner);
    }

    const guideEl = document.getElementById('pwaInstallGuide');

    document.getElementById('pwaBtnInstall').addEventListener('click', () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(() => {
          deferredPrompt = null;
          banner.remove();
        });
      } else if (guideEl) {
        guideEl.style.display = guideEl.style.display === 'block' ? 'none' : 'block';
        guideEl.textContent = isIOS
          ? "Cara pasang di iPhone/iPad: ketuk ikon Bagikan di bilah bawah Safari, lalu pilih 'Tambah ke Layar Utama'."
          : "Cara pasang: buka menu browser (ikon titik 3 di pojok kanan atas), lalu pilih 'Pasang Aplikasi' atau 'Tambahkan ke Layar Utama'.";
      }
    });

    document.getElementById('pwaBtnDismiss').addEventListener('click', () => {
      localStorage.setItem('silat_pwa_dismissed', Date.now().toString());
      banner.remove();
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    createInstallBanner();
  });

  if (isIOS && !isStandalone) {
    window.addEventListener('load', () => {
      setTimeout(createInstallBanner, 2000);
    });
  }
})();
