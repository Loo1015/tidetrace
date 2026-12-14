'use strict';

globalThis.TidetraceMobile = (() => {
  const EDGE_GUARD = 22;
  const mobileMQ = matchMedia('(max-width: 900px)');
  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const isMobile = () => mobileMQ.matches;

  // ── 1. 系统返回栈（popstate 逐层退出，替代桌面 Esc） ──
  const stack = [];
  let ignoringPop = false;
  let lastPushAt = 0;

  function pushLayer(id, onClose, url) {
    if (!isMobile()) return;
    const existing = stack.findIndex(item => item.id === id);
    if (existing >= 0) stack.splice(existing, 1);
    stack.push({id, onClose});
    lastPushAt = performance.now();
    try {
      const state = Object.assign({}, history.state || {}, {ttLayer: id, ttDepth: stack.length});
      history.pushState(state, '', url || location.href);
    } catch { /* file:// 或受限环境静默降级 */ }
  }

  function popLayer(id, {fromPopstate = false} = {}) {
    const idx = id ? stack.findIndex(item => item.id === id) : stack.length - 1;
    if (idx < 0) return;
    stack.splice(idx, 1);
    if (!fromPopstate && history.state?.ttLayer === id) {
      ignoringPop = true;
      try { history.back(); } catch { ignoringPop = false; }
      setTimeout(() => { ignoringPop = false; }, 120);
    }
  }

  addEventListener('popstate', () => {
    if (ignoringPop) { ignoringPop = false; return; }
    if (!stack.length) return;
    if (performance.now() - lastPushAt < 260) return;
    const curDepth = Number(history.state?.ttDepth) || 0;
    if (curDepth >= stack.length) return;
    const top = stack.pop();
    if (top && typeof top.onClose === 'function') {
      try { top.onClose(); } catch { /* ignore */ }
    }
  });

  // ── 2. 软键盘 VisualViewport 适配（rAF 节流 + 弹出期降重绘防黑块延迟） ──
  let vvRaf = 0;
  let kbAnimTimer = 0;
  function applyViewportVars() {
    vvRaf = 0;
    const root = document.documentElement;
    root.dataset.mobile = isMobile() ? '1' : '0';
    const vv = window.visualViewport;
    if (!vv) {
      root.style.setProperty('--vv-bottom', '0px');
      root.style.setProperty('--vv-height', window.innerHeight + 'px');
      return;
    }
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--vv-bottom', kb + 'px');
    root.style.setProperty('--vv-height', Math.round(vv.height) + 'px');
    root.classList.toggle('kb-open', kb > 100);
  }
  function syncViewportVars() {
    if (!vvRaf) vvRaf = requestAnimationFrame(applyViewportVars);
  }
  document.addEventListener('focusin', e => {
    if (!isMobile()) return;
    if (!e.target?.matches?.('input, textarea, [contenteditable]')) return;
    document.documentElement.classList.add('kb-animating');
    clearTimeout(kbAnimTimer);
    kbAnimTimer = setTimeout(() => document.documentElement.classList.remove('kb-animating'), 360);
  }, {passive: true});

  mobileMQ.addEventListener('change', syncViewportVars);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportVars);
    window.visualViewport.addEventListener('scroll', syncViewportVars);
  }
  addEventListener('resize', syncViewportVars, {passive: true});
  applyViewportVars();

  // ── 2b. 顶栏无界浮光 Headroom（下滚自动淡出防撞字，轻回拉立即浮现） ──
  let topLastY = 0;
  let topRaf = 0;
  function resetTopBar() {
    topLastY = Math.max(0, window.scrollY || 0);
    document.documentElement.classList.remove('m-top-hidden');
  }
  function updateTopBar() {
    topRaf = 0;
    const root = document.documentElement;
    if (!isMobile()) {
      root.classList.remove('m-top-hidden');
      return;
    }
    const y = Math.max(0, window.scrollY || 0);
    if (y <= 24) {
      root.classList.remove('m-top-hidden');
      topLastY = y;
      return;
    }
    const dy = y - topLastY;
    if (dy > 8) {
      root.classList.add('m-top-hidden');
      topLastY = y;
    } else if (dy < -6) {
      root.classList.remove('m-top-hidden');
      topLastY = y;
    }
  }
  addEventListener('scroll', () => {
    if (!topRaf) topRaf = requestAnimationFrame(updateTopBar);
  }, {passive: true});
  addEventListener('hashchange', resetTopBar, {passive: true});
  addEventListener('popstate', resetTopBar, {passive: true});

  // ── 3. 微信内置浏览器顶部轻提示 ──
  function mountWechatBanner() {
    if (!/MicroMessenger/i.test(navigator.userAgent)) return;
    if (document.getElementById('tt-wechat-tip')) return;
    try {
      if (sessionStorage.getItem('tt.wechat.dismissed') === '1') return;
    } catch { /* ignore */ }
    const bar = document.createElement('div');
    bar.id = 'tt-wechat-tip';
    bar.className = 'm-wechat-tip';
    bar.setAttribute('role', 'status');
    const txt = document.createElement('span');
    txt.textContent = '建议点右上角「···」在系统浏览器打开，体验更流畅且支持完整备份';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'm-wechat-close';
    close.setAttribute('aria-label', '关闭提示');
    close.textContent = '×';
    close.addEventListener('click', () => {
      bar.remove();
      try { sessionStorage.setItem('tt.wechat.dismissed', '1'); } catch { /* ignore */ }
    });
    bar.append(txt, close);
    document.body.prepend(bar);
  }

  // ── 4. 预览抽屉移动端手势（64dvh 半屏 ↔ 100dvh 全屏 + 左右轻扫切条） ──
  function bindPreviewSheet(sheet, sheetInner, sheetHandle, {getNav, onClose}) {
    let hDrag = null;
    sheetHandle.addEventListener('pointerdown', e => {
      if (!isMobile() || e.button !== 0 || !e.isPrimary || sheet.inert) return;
      hDrag = {id: e.pointerId, y0: e.clientY, t0: performance.now(), state: sheet.dataset.mState || 'half'};
    }, {capture: true});

    sheetHandle.addEventListener('pointerup', e => {
      if (!isMobile() || !hDrag || hDrag.id !== e.pointerId) return;
      const dy = e.clientY - hDrag.y0;
      const dt = Math.max(1, performance.now() - hDrag.t0);
      const vy = (dy / dt) * 1000;
      const was = hDrag.state;
      hDrag = null;
      if (dy < -48 || vy < -520) {
        sheet.dataset.mState = 'full';
        sheet.style.transform = 'translate3d(0,0,0)';
        e.stopImmediatePropagation();
      } else if (was === 'full' && (dy > 52 || vy > 520) && dy < 220) {
        sheet.dataset.mState = 'half';
        sheet.style.transform = 'translate3d(0,0,0)';
        e.stopImmediatePropagation();
      } else if (was === 'half' && (dy > 90 || vy > 700)) {
        onClose?.();
      }
    }, {capture: true});

    // 预览抽屉内容区左右轻扫切上下条（避开左右 22px 系统侧滑区）
    let swipe = null;
    sheetInner.addEventListener('touchstart', e => {
      if (!isMobile() || sheet.inert || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX <= EDGE_GUARD || t.clientX >= window.innerWidth - EDGE_GUARD) return;
      if (e.target.closest?.('input, textarea, select, button, .media-gal-scroll')) return;
      swipe = {x0: t.clientX, y0: t.clientY, t0: performance.now(), locked: ''};
    }, {passive: true});

    sheetInner.addEventListener('touchmove', e => {
      if (!swipe || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - swipe.x0, dy = t.clientY - swipe.y0;
      if (!swipe.locked && (Math.abs(dx) > 12 || Math.abs(dy) > 12)) {
        swipe.locked = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
      }
    }, {passive: true});

    sheetInner.addEventListener('touchend', e => {
      if (!swipe) return;
      const s = swipe;
      swipe = null;
      if (s.locked !== 'x') return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x0;
      const nav = getNav?.();
      if (!nav || Math.abs(dx) < 58) return;
      if (dx < 0 && nav.next) nav.next();
      else if (dx > 0 && nav.prev) nav.prev();
    }, {passive: true});
  }

  // ── 5. 纵向时间线右侧年份 Scrubber（按住滑动浮出年份水滴气泡） ──
  function bindScrubber(rail, years, onSelectYear) {
    if (!rail || !years.length) return () => {};
    const bubble = rail.querySelector('.m-scrub-bubble');
    const thumb = rail.querySelector('.m-scrub-thumb');
    let activeId = null, lastYear = '';

    function pickAt(clientY) {
      const rect = rail.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      const idx = Math.min(years.length - 1, Math.round(ratio * (years.length - 1)));
      const year = years[idx];
      if (thumb) thumb.style.top = (ratio * 100).toFixed(1) + '%';
      if (bubble) {
        bubble.textContent = year;
        bubble.style.top = (ratio * 100).toFixed(1) + '%';
      }
      if (year !== lastYear) {
        lastYear = year;
        onSelectYear(year);
      }
    }

    const onDown = e => {
      if (e.button && e.button !== 0) return;
      activeId = e.pointerId;
      rail.setPointerCapture?.(e.pointerId);
      rail.classList.add('scrubbing');
      e.preventDefault();
      pickAt(e.clientY);
    };
    const onMove = e => {
      if (activeId !== e.pointerId) return;
      e.preventDefault();
      pickAt(e.clientY);
    };
    const onUp = e => {
      if (activeId !== e.pointerId) return;
      activeId = null;
      lastYear = '';
      rail.classList.remove('scrubbing');
    };

    rail.addEventListener('pointerdown', onDown);
    rail.addEventListener('pointermove', onMove);
    rail.addEventListener('pointerup', onUp);
    rail.addEventListener('pointercancel', onUp);
    return () => {
      rail.removeEventListener('pointerdown', onDown);
      rail.removeEventListener('pointermove', onMove);
      rail.removeEventListener('pointerup', onUp);
      rail.removeEventListener('pointercancel', onUp);
    };
  }

  // ── 6. 大纲编辑模式长按拖动手柄换序 ──
  function bindOutlineDrag(container, {isEditMode, onReorder}) {
    if (!container) return;
    let drag = null;

    container.addEventListener('pointerdown', e => {
      if (!isMobile() || !isEditMode()) return;
      const handle = e.target.closest('.m-drag-handle');
      if (!handle) return;
      const row = handle.closest('.tree-row[data-id], .m-ol-row[data-id]');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      const id = row.dataset.id;
      const timer = setTimeout(() => {
        if (!drag || drag.id !== id) return;
        drag.active = true;
        row.classList.add('m-dragging');
        container.classList.add('m-reordering');
      }, 140);
      drag = {id, row, pointerId: e.pointerId, startY: e.clientY, timer, active: false, targetId: '', mode: 'after'};
      handle.setPointerCapture?.(e.pointerId);
    });

    container.addEventListener('pointermove', e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      if (!drag.active && Math.abs(e.clientY - drag.startY) > 6) {
        clearTimeout(drag.timer);
        drag.active = true;
        drag.row.classList.add('m-dragging');
        container.classList.add('m-reordering');
      }
      if (!drag.active) return;
      e.preventDefault();
      const rows = [...container.querySelectorAll('.tree-row[data-id], .m-ol-row[data-id]')];
      for (const r of rows) r.classList.remove('m-drop-before', 'm-drop-after');
      let best = null;
      for (const r of rows) {
        if (r === drag.row) continue;
        const rect = r.getBoundingClientRect();
        if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
          best = {r, mode: e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'};
          break;
        }
      }
      if (best) {
        drag.targetId = best.r.dataset.id;
        drag.mode = best.mode;
        best.r.classList.add(best.mode === 'before' ? 'm-drop-before' : 'm-drop-after');
      }
    });

    const endDrag = e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      clearTimeout(drag.timer);
      const {active, id, row, targetId, mode} = drag;
      drag = null;
      row.classList.remove('m-dragging');
      container.classList.remove('m-reordering');
      for (const r of container.querySelectorAll('.m-drop-before, .m-drop-after')) {
        r.classList.remove('m-drop-before', 'm-drop-after');
      }
      if (active && targetId && targetId !== id && e.type === 'pointerup') {
        onReorder?.(id, targetId, mode);
      }
    };

    container.addEventListener('pointerup', endDrag);
    container.addEventListener('pointercancel', endDrag);
  }

  // ── 7. 工具：CSP 安全 SVG 图标构建器（纯 DOM API，零字符串拼接） ──
  function svgIcon(paths, size = 22) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const def of paths) {
      const el = document.createElementNS(ns, def.tag || 'path');
      for (const [k, v] of Object.entries(def)) {
        if (k !== 'tag') el.setAttribute(k, String(v));
      }
      svg.append(el);
    }
    return svg;
  }

  const ICONS = {
    time: () => svgIcon([
      {tag: 'circle', cx: 12, cy: 12, r: 9},
      {d: 'M12 7v5l3.2 2'}
    ]),
    events: () => svgIcon([
      {d: 'M4 6h16M4 12h11M4 18h14'},
      {tag: 'circle', cx: 19, cy: 12, r: 1.5, fill: 'currentColor', stroke: 'none'}
    ]),
    plus: () => svgIcon([
      {d: 'M12 5v14M5 12h14'}
    ], 24),
    people: () => svgIcon([
      {tag: 'circle', cx: 9.5, cy: 8.5, r: 3.2},
      {d: 'M3.5 19.2c.8-3 3.1-4.7 6-4.7s5.2 1.7 6 4.7'},
      {tag: 'circle', cx: 17.5, cy: 9.5, r: 2.2},
      {d: 'M17.5 14.8c1.6.2 2.8 1.2 3.3 2.9'}
    ]),
    archive: () => svgIcon([
      {tag: 'rect', x: 3.5, y: 5, width: 17, height: 4, rx: 1.2},
      {d: 'M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9'},
      {d: 'M9.5 13.5h5'}
    ]),
    eye: () => svgIcon([
      {d: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z'},
      {tag: 'circle', cx: 12, cy: 12, r: 2.6}
    ], 19),
    eyeOff: () => svgIcon([
      {d: 'M3 3l18 18'},
      {d: 'M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.3 3.9'},
      {d: 'M6.5 8.5A16 16 0 0 0 2.5 12s3.5 6 9.5 6a9.6 9.6 0 0 0 3.7-.7'}
    ], 19),
    grip: () => svgIcon([
      {d: 'M5 9h14M5 15h14'}
    ], 18)
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountWechatBanner, {once: true});
  } else {
    mountWechatBanner();
  }

  return {
    mobileMQ,
    reducedMQ,
    isMobile,
    pushLayer,
    popLayer,
    syncViewportVars,
    bindPreviewSheet,
    bindScrubber,
    bindOutlineDrag,
    svgIcon,
    ICONS
  };
})();
