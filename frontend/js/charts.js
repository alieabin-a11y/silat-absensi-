/**
 * charts.js - Modul Visualisasi Chart KPI Pure Inline SVG PS. RaBek (v3.1)
 *
 * Tanpa dependensi CDN eksternal: tajam di layar Retina, jalan penuh saat offline PWA,
 * ramah buta warna (warna + tinggi/bentuk), aksesibel (role="img" & aria-label),
 * serta interaktif saat diketuk pada perangkat mobile.
 */
(function () {
  'use strict';

  function esc(str) {
    return typeof window.escapeHtml === 'function'
      ? window.escapeHtml(str)
      : String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
  }

  function fmtShortDate(ymd) {
    if (typeof window.formatTanggalPendekIndo === 'function') {
      return window.formatTanggalPendekIndo(ymd);
    }
    return String(ymd || '-');
  }

  function fmtFullDate(ymd) {
    if (typeof window.formatTanggalIndo === 'function') {
      return window.formatTanggalIndo(ymd);
    }
    return String(ymd || '-');
  }

  function fmtCompactRupiah(val) {
    const num = Number(val) || 0;
    if (num >= 1000000) {
      const jt = (num / 1000000).toFixed(num % 1000000 === 0 ? 0 : 1).replace('.', ',');
      return `${jt}jt`;
    }
    if (num >= 1000) {
      return `${Math.round(num / 1000)}rb`;
    }
    return `${num}`;
  }

  const donutAnimRafMap = new WeakMap();

  function isReducedMotion() {
    return typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Chart 1 / 2 / 4: Radial Donut Gauge (dengan SVG Draw + Count-Up halus)
   */
  function renderDonutGauge(containerEl, opts) {
    if (!containerEl) return;
    const prevRaf = donutAnimRafMap.get(containerEl);
    if (prevRaf) {
      cancelAnimationFrame(prevRaf);
      donutAnimRafMap.delete(containerEl);
    }

    const o = opts || {};
    const size = Number(o.size) || 68;
    const stroke = Number(o.strokeWidth) || 7;
    const rawPct = Math.max(0, Math.min(100, Number(o.percent) || 0));
    const isEmpty = Boolean(o.isEmpty);
    const radius = (size - stroke) / 2;
    const cx = size / 2;
    const cy = size / 2;
    const circ = 2 * Math.PI * radius;
    const targetOffset = isEmpty ? circ : circ * (1 - rawPct / 100);

    const fillColor = o.color || (rawPct >= 85 ? 'var(--success)' : 'var(--primary)');
    const trackColor = o.trackColor || 'rgba(30, 27, 24, 0.10)';
    const centerText = o.centerText !== undefined ? String(o.centerText) : (isEmpty ? '-' : `${rawPct}%`);
    const textColor = o.textColor || 'var(--text)';
    const ariaLabel = o.ariaLabel || (isEmpty ? 'Belum ada data grafik' : `Capaian ${rawPct} persen`);
    const fontSize = Math.max(11, Math.round(size * 0.25));
    const shouldAnimate = !isEmpty && !isReducedMotion() && o.animate !== false && rawPct > 0;
    const initialOffset = shouldAnimate ? circ : targetOffset;

    containerEl.innerHTML = `
      <svg class="ps-donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(ariaLabel)}">
        <circle
          cx="${cx}" cy="${cy}" r="${radius}"
          fill="none"
          stroke="${trackColor}"
          stroke-width="${stroke}"
          ${isEmpty ? 'stroke-dasharray="4 4"' : ''}
        />
        ${isEmpty ? '' : `
          <circle
            class="ps-donut-arc"
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="none"
            stroke="${fillColor}"
            stroke-width="${stroke}"
            stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(2)}"
            stroke-dashoffset="${initialOffset.toFixed(2)}"
            transform="rotate(-90 ${cx} ${cy})"
          />
        `}
        <text
          x="${cx}" y="${cy}"
          text-anchor="middle"
          dominant-baseline="central"
          fill="${textColor}"
          font-size="${fontSize}"
          font-weight="800"
          class="ps-donut-text"
          data-target-text="${esc(centerText)}"
        >${esc(centerText)}</text>
      </svg>
    `;

    if (!shouldAnimate) return;

    const arcEl = containerEl.querySelector('.ps-donut-arc');
    const textEl = containerEl.querySelector('.ps-donut-text');
    const countMatch = centerText.match(/^(\d+)(%|\/\d+)$/);
    const targetNum = countMatch ? parseInt(countMatch[1], 10) : null;
    const suffix = countMatch ? countMatch[2] : '';

    if (arcEl) {
      requestAnimationFrame(() => {
        arcEl.style.strokeDashoffset = targetOffset.toFixed(2);
      });
    }

    if (textEl && targetNum !== null && targetNum > 0) {
      const durationMs = 340;
      const startTime = performance.now();
      textEl.textContent = `0${suffix}`;
      const step = (now) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        const curVal = Math.round(targetNum * eased);
        textEl.textContent = `${curVal}${suffix}`;
        if (progress < 1) {
          donutAnimRafMap.set(containerEl, requestAnimationFrame(step));
        } else {
          textEl.textContent = centerText;
          donutAnimRafMap.delete(containerEl);
        }
      };
      donutAnimRafMap.set(containerEl, requestAnimationFrame(step));
    }
  }

  /**
   * Chart 1B: Strip Konsistensi Adaptif 1..8 Sesi Terakhir (Portal Wali Murid)
   * Menyaring sesi 'Tidak tercatat' sebelum tglGabung dan menangani data 0..8 sesi secara alami.
   * Aturan privasi keras: NOL nominal uang ditampilkan.
   */
  function renderParentConsistencyStrip(containerEl, riwayat, tglGabung) {
    if (!containerEl) return;
    const rawList = Array.isArray(riwayat) ? riwayat : [];
    const joinYmd = (tglGabung && /^\d{4}-\d{2}-\d{2}$/.test(String(tglGabung))) ? String(tglGabung) : '';

    const eligible = rawList.filter((item) => {
      if (!item || !item.tanggal) return false;
      if (joinYmd && String(item.tanggal) < joinYmd) {
        return false;
      }
      return true;
    });

    if (eligible.length === 0) {
      containerEl.innerHTML = '<div class="consistency-empty">Belum ada catatan sesi latihan untuk ditampilkan di grafik.</div>';
      return;
    }

    // Ambil maks 8 sesi terakhir lalu urutkan kronologis dari kiri (lama) ke kanan (terbaru)
    const recent = eligible.slice(0, 8).reverse();
    let selectedIdx = recent.length - 1;

    function getStatusVisual(statusHadir) {
      if (statusHadir === 'Hadir') return { cls: 'bar-hadir', height: 28, label: 'Hadir' };
      if (statusHadir === 'Izin') return { cls: 'bar-izin', height: 19, label: 'Izin' };
      if (statusHadir === 'Sakit') return { cls: 'bar-sakit', height: 19, label: 'Sakit' };
      if (statusHadir === 'Tidak tercatat') return { cls: 'bar-absent', height: 9, label: 'Belum tercatat' };
      return { cls: 'bar-absent', height: 9, label: 'Tidak Hadir' };
    }

    function formatDetailLine(item) {
      const vis = getStatusVisual(item.statusHadir);
      const jenisLabel = typeof window.getSessionBadgeInfo === 'function'
        ? window.getSessionBadgeInfo(item.jenis).label
        : (item.jenis || 'Reguler');
      const kasPart = item.statusBayar === 'Lunas'
        ? ' • Kas: Lunas'
        : (item.statusBayar === 'Sebagian'
          ? ' • Kas: Sebagian'
          : (item.statusBayar === 'Belum' ? ' • Kas: Belum Lunas' : ''));
      return `${fmtFullDate(item.tanggal)} • ${jenisLabel} • ${vis.label}${kasPart}`;
    }

    const hadirCount = recent.filter((x) => x.statusHadir === 'Hadir').length;

    containerEl.innerHTML = `
      <div class="consistency-head">
        <span class="consistency-title">${recent.length} Sesi Terakhir</span>
        <span class="consistency-summary">${hadirCount} dari ${recent.length} hadir</span>
      </div>
      <div class="consistency-bars" role="group" aria-label="Grafik konsistensi ${recent.length} sesi latihan terakhir, ${hadirCount} kali hadir">
        ${recent.map((item, idx) => {
          const vis = getStatusVisual(item.statusHadir);
          const shortDate = fmtShortDate(item.tanggal);
          const isSelected = idx === selectedIdx;
          return `
            <button
              type="button"
              class="consistency-bar-btn ${isSelected ? 'is-selected' : ''}"
              data-consistency-idx="${idx}"
              aria-pressed="${isSelected ? 'true' : 'false'}"
              aria-label="${esc(formatDetailLine(item))}"
            >
              <span class="consistency-bar-track" aria-hidden="true">
                <span class="consistency-bar-fill ${vis.cls}" style="height: ${vis.height}px;"></span>
              </span>
              <span class="consistency-bar-date">${esc(shortDate.split(' ')[0])}</span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="consistency-readout" aria-live="polite">${esc(formatDetailLine(recent[selectedIdx]))}</div>
    `;

    const readoutEl = containerEl.querySelector('.consistency-readout');
    const btns = containerEl.querySelectorAll('[data-consistency-idx]');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-consistency-idx'), 10);
        if (isNaN(idx) || !recent[idx]) return;
        selectedIdx = idx;
        btns.forEach((b, i) => {
          const active = i === idx;
          b.classList.toggle('is-selected', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (readoutEl) {
          readoutEl.textContent = formatDetailLine(recent[idx]);
        }
      });
    });
  }

  /**
   * Chart 2B / 4B: Bar Proporsi Dual-Segment (Rasio Lunas / Kolektibilitas / Verifikasi)
   */
  function renderProportionBar(containerEl, opts) {
    if (!containerEl) return;
    const o = opts || {};
    const leftVal = Math.max(0, Number(o.leftVal) || 0);
    const rightVal = Math.max(0, Number(o.rightVal) || 0);
    const total = leftVal + rightVal;
    const leftPct = total > 0 ? Math.round((leftVal / total) * 100) : 0;
    const rightPct = total > 0 ? Math.max(0, 100 - leftPct) : 0;
    const leftClass = o.leftClass || 'prop-fill-success';
    const rightClass = o.rightClass || 'prop-fill-danger';

    containerEl.innerHTML = `
      <div class="prop-bar-head">
        <span class="prop-bar-left">${esc(o.leftText || '')}</span>
        <span class="prop-bar-right">${esc(o.rightText || '')}</span>
      </div>
      <div class="prop-bar-track prop-bar-animate" role="img" aria-label="${esc(o.ariaLabel || `${leftPct} persen`)}">
        ${total > 0 ? `
          <span class="prop-bar-seg ${leftClass}" style="width: ${leftPct}%;"></span>
          ${rightPct > 0 ? `<span class="prop-bar-seg ${rightClass}" style="width: ${rightPct}%;"></span>` : ''}
        ` : ''}
      </div>
    `;
  }

  /**
   * Chart 3: Grafik Interaktif Tren Kas & Kehadiran Per Sesi (Dashboard Pelatih Tab Kas)
   * Menyaring sesi 'Terjadwal' masa depan yang belum memiliki kehadiran & kas agar tren tidak anjlok palsu.
   */
  function renderCoachRevenueChart(containerEl, perSesi, initialMode) {
    if (!containerEl) return;
    const allList = Array.isArray(perSesi) ? perSesi : [];

    let upcomingSkipped = 0;
    const activeList = allList.filter((s) => {
      if (s.statusSesi === 'Batal') return false;
      const hasActivity = (Number(s.jumlahHadir) || 0) > 0 || (Number(s.diterima) || 0) > 0 || (Number(s.piutang) || 0) > 0;
      if (!hasActivity && s.statusSesi !== 'Terlaksana') {
        if (s.statusSesi === 'Terjadwal') upcomingSkipped++;
        return false;
      }
      return true;
    });

    if (activeList.length === 0) {
      containerEl.innerHTML = `
        <div class="chart-empty-card">
          <div class="chart-empty-title">Belum ada data grafik di bulan ini</div>
          <div class="chart-empty-desc">${upcomingSkipped > 0 ? `${upcomingSkipped} jadwal terdaftar belum berlangsung.` : 'Grafik tren otomatis tampil setelah sesi latihan terlaksana.'}</div>
        </div>
      `;
      return;
    }

    let currentMode = initialMode === 'hadir' ? 'hadir' : 'kas';
    let selectedIdx = activeList.length - 1;

    function renderBarReadoutHtml(sel) {
      const selBadge = typeof window.getSessionBadgeInfo === 'function'
        ? window.getSessionBadgeInfo(sel.jenis).label
        : (sel.jenis || 'Reguler');
      const hadir = Number(sel.jumlahHadir) || 0;
      const diterima = Number(sel.diterima) || 0;
      const piutang = Number(sel.piutang) || 0;
      return `
        <div class="rev-readout-head">
          <span class="rev-readout-date">${esc(fmtShortDate(sel.tanggal))}</span>
          <span class="rev-readout-tag">${esc(selBadge)}</span>
        </div>
        <div class="rev-readout-metrics">
          <div class="rev-readout-cell">
            <span class="rev-readout-label">Hadir</span>
            <span class="rev-readout-val">${hadir} siswa</span>
          </div>
          <div class="rev-readout-cell">
            <span class="rev-readout-label">Masuk</span>
            <span class="rev-readout-val is-in">Rp${diterima.toLocaleString('id-ID')}</span>
          </div>
          <div class="rev-readout-cell">
            <span class="rev-readout-label">Piutang</span>
            <span class="rev-readout-val ${piutang > 0 ? 'is-due' : 'is-zero'}">Rp${piutang.toLocaleString('id-ID')}</span>
          </div>
        </div>
      `;
    }

    function buildChartBody(opts) {
      const o = opts || {};
      const prevPlot = containerEl.querySelector('.rev-chart-plot');
      const prevScrollLeft = prevPlot ? prevPlot.scrollLeft : 0;

      const isKas = currentMode === 'kas';
      const maxVal = Math.max(
        1,
        ...activeList.map((s) => isKas
          ? ((Number(s.diterima) || 0) + (Number(s.piutang) || 0))
          : (Number(s.jumlahHadir) || 0))
      );

      let peakIdx = 0;
      activeList.forEach((s, idx) => {
        const cur = isKas ? (Number(s.diterima) || 0) : (Number(s.jumlahHadir) || 0);
        const best = isKas ? (Number(activeList[peakIdx].diterima) || 0) : (Number(activeList[peakIdx].jumlahHadir) || 0);
        if (cur > best) peakIdx = idx;
      });

      const chartHeightPx = 112;
      const sel = activeList[selectedIdx] || activeList[activeList.length - 1];

      containerEl.innerHTML = `
        <div class="rev-chart-header">
          <div>
            <div class="rev-chart-title">Tren Per Sesi</div>
            <div class="rev-chart-sub">${activeList.length} sesi tercatat${upcomingSkipped > 0 ? ` • ${upcomingSkipped} mendatang` : ''}</div>
          </div>
          <div class="rev-chart-switch" role="tablist" aria-label="Mode grafik kas dan kehadiran">
            <button type="button" class="rev-switch-btn ${isKas ? 'active' : ''}" data-chart-mode="kas" role="tab" aria-selected="${isKas ? 'true' : 'false'}">Kas</button>
            <button type="button" class="rev-switch-btn ${!isKas ? 'active' : ''}" data-chart-mode="hadir" role="tab" aria-selected="${!isKas ? 'true' : 'false'}">Hadir</button>
          </div>
        </div>

        <div class="rev-chart-readout" aria-live="polite">${renderBarReadoutHtml(sel)}</div>

        <div class="rev-chart-plot" role="group" aria-label="Grafik batang ${isKas ? 'kas masuk dan piutang' : 'jumlah kehadiran'} per sesi">
          ${activeList.map((s, idx) => {
            const diterima = Number(s.diterima) || 0;
            const piutang = Number(s.piutang) || 0;
            const hadir = Number(s.jumlahHadir) || 0;
            const isSel = idx === selectedIdx;

            if (isKas) {
              const total = diterima + piutang;
              const topLabel = total > 0 ? fmtCompactRupiah(total) : '0';
              let pillInner = '<span class="rev-bar-zero" aria-hidden="true"></span>';
              let pillHeight = 6;
              if (total > 0) {
                pillHeight = Math.max(8, Math.round((total / maxVal) * chartHeightPx));
                const paidH = diterima > 0 ? Math.max(piutang > 0 ? 3 : pillHeight, Math.round((diterima / total) * pillHeight)) : 0;
                const unpaidH = piutang > 0 ? Math.max(0, pillHeight - paidH) : 0;
                pillInner = `
                  ${unpaidH > 0 ? `<span class="rev-bar-unpaid" style="height: ${unpaidH}px;"></span>` : ''}
                  ${paidH > 0 ? `<span class="rev-bar-paid" style="height: ${paidH}px;"></span>` : ''}
                `;
              }
              return `
                <button type="button" class="rev-bar-col ${isSel ? 'is-selected' : ''}" data-bar-idx="${idx}" aria-pressed="${isSel ? 'true' : 'false'}" aria-label="${esc(`${fmtFullDate(s.tanggal)}: diterima Rp${diterima.toLocaleString('id-ID')}, piutang Rp${piutang.toLocaleString('id-ID')}`)}">
                  <span class="rev-bar-val">${esc(topLabel)}</span>
                  <span class="rev-bar-stack" style="height: ${chartHeightPx}px;">
                    <span class="rev-bar-pill rev-bar-rise" style="height: ${pillHeight}px; --bar-i: ${Math.min(idx, 8)};">${pillInner}</span>
                  </span>
                  <span class="rev-bar-date">${esc(fmtShortDate(s.tanggal))}</span>
                </button>
              `;
            }

            const barH = hadir > 0 ? Math.max(8, Math.round((hadir / maxVal) * chartHeightPx)) : 6;
            const isPeak = idx === peakIdx && hadir > 0;
            const barCls = hadir > 0 ? `rev-bar-hadir ${isPeak ? 'is-peak' : ''}` : 'rev-bar-zero';
            return `
              <button type="button" class="rev-bar-col ${isSel ? 'is-selected' : ''}" data-bar-idx="${idx}" aria-pressed="${isSel ? 'true' : 'false'}" aria-label="${esc(`${fmtFullDate(s.tanggal)}: ${hadir} siswa hadir`)}">
                <span class="rev-bar-val">${hadir}</span>
                <span class="rev-bar-stack" style="height: ${chartHeightPx}px;">
                  <span class="${barCls} rev-bar-rise" style="height: ${barH}px; --bar-i: ${Math.min(idx, 8)};"></span>
                </span>
                <span class="rev-bar-date">${esc(fmtShortDate(s.tanggal))}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${isKas ? `
          <div class="rev-chart-legend">
            <span class="rev-legend-item"><span class="rev-legend-dot is-paid"></span>Diterima</span>
            <span class="rev-legend-item"><span class="rev-legend-dot is-unpaid"></span>Piutang</span>
          </div>
        ` : `
          <div class="rev-chart-legend">
            <span class="rev-legend-item"><span class="rev-legend-dot is-peak"></span>Kehadiran tertinggi</span>
            <span class="rev-legend-item"><span class="rev-legend-dot is-norm"></span>Sesi lainnya</span>
          </div>
        `}
      `;

      const newPlot = containerEl.querySelector('.rev-chart-plot');
      if (newPlot && prevScrollLeft > 0) {
        newPlot.scrollLeft = prevScrollLeft;
      }

      containerEl.querySelectorAll('[data-chart-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextMode = btn.getAttribute('data-chart-mode');
          if (nextMode && nextMode !== currentMode) {
            if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
            currentMode = nextMode;
            buildChartBody({ focusMode: nextMode });
          }
        });
      });

      const switchEl = containerEl.querySelector('.rev-chart-switch');
      if (switchEl && typeof window.syncSlidingIndicator === 'function') {
        window.syncSlidingIndicator(switchEl, { activeSelector: '.rev-switch-btn.active', thumbClass: 'thumb-chart-switch' });
      }

      const readoutEl = containerEl.querySelector('.rev-chart-readout');
      const barBtns = containerEl.querySelectorAll('[data-bar-idx]');
      barBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.getAttribute('data-bar-idx'), 10);
          if (isNaN(idx) || !activeList[idx]) return;
          if (typeof window.triggerHaptic === 'function') window.triggerHaptic(8);
          selectedIdx = idx;
          barBtns.forEach((b, i) => {
            const active = i === idx;
            b.classList.toggle('is-selected', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          if (readoutEl) {
            readoutEl.innerHTML = renderBarReadoutHtml(activeList[idx]);
            readoutEl.classList.remove('is-popping');
            void readoutEl.offsetWidth;
            readoutEl.classList.add('is-popping');
          }
        });
      });

      if (o.focusMode) {
        const focusBtn = containerEl.querySelector(`[data-chart-mode="${o.focusMode}"]`);
        if (focusBtn && typeof focusBtn.focus === 'function') {
          focusBtn.focus();
        }
      }
    }

    buildChartBody();
  }

  window.PSCharts = {
    renderDonutGauge,
    renderParentConsistencyStrip,
    renderProportionBar,
    renderCoachRevenueChart
  };
})();
