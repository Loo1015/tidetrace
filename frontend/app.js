'use strict';

(() => {
  const L = Lifeline, P = LifelinePortable, S = LifelineStorage, A = LifelineAgent, M = globalThis.TidetraceMobile;
  const E = globalThis.LifelineExif;
  const isMobileView = () => !!M?.isMobile?.();
  let mobileDeskTab = 'inbox', mobileDeskEditing = false, mobileOutlineEdit = false, mobileInspOpen = false, mobileStarEdit = false;
  let mobileOlSel = '', mobileOlPick = false, mobileOlOpen = new Set(), mobileDeskStack = [];
  const app = document.getElementById('app'), overlay = document.getElementById('overlay');
  const sheet = document.getElementById('preview-sheet'), sheetContent = document.getElementById('preview-sheet-content');
  const sheetActions = document.getElementById('preview-sheet-actions');
  const sheetInner = sheet.querySelector('.sheet-inner'), sheetClose = sheet.querySelector('.sheet-close');
  const sheetHandle = sheet.querySelector('.sheet-handle');
  const lightbox = document.getElementById('lightbox');
  const notice = document.getElementById('notice');
  const folderPref = 'desktop-folder';
  const themeKey = 'lifeline.ui.theme';
  const reducedMotionKey = 'lifeline.ui.reducedMotion';
  const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotionPref = 'system';
  let db, browser, store, current, data, releaseOwner, rememberedFolder, fatal = '';
  let working = null, repairNotes = [], stagedBlobs = new Map(), dirty = 0, pending, busy = false, failed = '';
  let capture = {text: '', files: []};
  let privacy = false, selected = 'inbox', zoom = '', peopleSort = 'featured', category = '';
  let filters = {}, expanded = new Set(), filterOpen = false, dragId = '';
  let lastToast, objectURLs = new Map(), agentSettings = null, localSuggestions = new Map();
  let deskUndo = [];
  let mountVisual, visual, sheetTrigger;
  // P0-7：本档案里已经播过入场的时间线节点（'a:' 幕节点 / 'r:' 幕带 / 'b:' 精选瞬间）。切页回来、局部重绘都不再重播，只有新节点入场。
  const timelineSeen = {slot: undefined, keys: new Set()};
  let stopSheetSpring, sheetY = 0, sheetDrag, sheetNav = null, previousRailTop;
  let deskZen = false, lastSavedAt = '', savedHaloTimer = 0, hoverExpandTimer = 0, hoverExpandId = '';
  let justEditedPerson = null, portraitFlyId = '';
  let tideBot = null;
  const archiveCountedSlots = new Set();
  const panelTriggers = new WeakMap(), dialogSavers = new WeakMap(), skyPositions = new Map();
  // 跨路由位置记忆（档案槽 + 路由路径 → 窗口与时间线横向位置）；工作台各文档区按选中项分别记 scrollTop。
  const routeMemory = new Map(), deskScrolls = new Map();
  const groupDateDrafts = new Map(); // 本批保留待修正的日期原文，直到它能合法保存。
  const rootHash = '#/';
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('lifeline-desktop-v1-updates') : null;
  const readonly = () => !releaseOwner || !!current?.problem;
  const model = () => working || data;
  const draftKey = () => current ? 'lifeline.capture.' + current.slotId : '';
  const reason = e => e?.message || String(e);
  const placeName = b => b.actId ? [L.node(model(), b.actId), L.node(model(), b.sceneId)].filter(Boolean).map(L.label).join(' › ') : '收件箱';
  const timeText = at => new Date(at).toLocaleString('zh-CN', {hour12: false});
  const dateSpan = o => [o.start, o.end].filter(Boolean).join(' — ') || '日期未填';
  const actSpan = act => act.start && !act.end ? act.start + ' — 至今' : dateSpan(act);
  const chapterName = chapter => '第 ' + String(chapter).padStart(2, '0') + ' 幕';
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const themes = {
    a: {name: '余晖手札', note: '暖色纸面与手写标题', tilt: 7, spring: {k: 190, c: 17}, storyNum: [], lightbox: 'develop', peopleLabel: '一起的人'},
    b: {name: '暮色放映厅', note: '琥珀漏光与 35mm 胶片', tilt: 0, spring: {k: 300, c: 34}, storyNum: ['SC.01', 'SC.02', 'SC.03'], lightbox: 'iris', peopleLabel: '出场'},
    c: {name: '星河档案馆', note: '深空玻璃与星轨刻度', tilt: 4, spring: {k: 230, c: 24}, storyNum: ['01', '02', '03'], lightbox: 'flip', peopleLabel: '同行'},
    d: {name: '油彩余晖', note: '手绘油画天幕与暖色手札', tilt: 7, spring: {k: 190, c: 17}, storyNum: [], lightbox: 'develop', peopleLabel: '一起的人'}
  };
  let currentTheme = 'a';
  const themeId = () => {
    const raw = document.documentElement.dataset.theme;
    if (Object.hasOwn(themes, raw)) return raw;
    document.documentElement.dataset.theme = currentTheme;
    return currentTheme;
  };
  const theme = () => themes[themeId()];
  const next = (tag, cls, txt) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined && txt !== null) e.textContent = txt;
    return e;
  };
  function block(tag, cls, ...children) {
    const e = next(tag, cls);
    e.append(...children.filter(child => child !== null && child !== undefined && child !== false));
    return e;
  }
  const p = (t, cls = '') => next('p', cls, t);
  const h = (t, level = 2, cls = '') => next('h' + level, cls, t);
  const badge = t => next('span', 'badge', t);
  function btn(t, fn, cls = '', title = '') {
    const b = next('button', 'button ' + cls, t);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', fn);
    return b;
  }
  function link(t, path, cls = '') {
    const a = next('a', cls, t);
    a.href = '#/' + path;
    return a;
  }
  function go(path = '', {replace = false} = {}) {
    const target = rootHash + path;
    if (location.hash === target) render();
    else if (replace) location.replace(target);
    else location.hash = target;
  }
  const pathParts = () => (location.hash.slice(2).split('?')[0] || '').split('/');
  const params = () => new URLSearchParams(location.hash.split('?')[1] || '');
  // 模态弹窗处于 top layer，普通 fixed 的 #notice 会被遮罩盖住；此时把它升成 manual popover，排到 top layer 最上层。
  function liftNotice() {
    if (typeof notice.showPopover !== 'function') return;
    const modal = overlay.querySelector('dialog[open]');
    if (!modal) {
      if (notice.hasAttribute('popover')) notice.removeAttribute('popover');
      return;
    }
    if (notice.popover !== 'manual') notice.popover = 'manual';
    try {
      if (notice.matches(':popover-open')) notice.hidePopover();
      notice.showPopover();
    } catch { /* 旧浏览器退回普通 fixed 提示。 */ }
  }
  function toast(text, error = false, action = null) {
    const target = lightbox.open ? lbNotice : notice;
    const wasShown = target.classList.contains('show');
    clearTimeout(lastToast);
    (target === notice ? lbNotice : notice).classList.remove('show', 'has-action');
    if (target === notice) liftNotice();
    target.replaceChildren(next('span', 'toast-msg', text));
    if (action?.label && action?.onClick) {
      const actBtn = btn(action.label, () => {
        clearTimeout(lastToast);
        target.classList.remove('show', 'has-action');
        action.onClick();
      }, 'tiny toast-act');
      target.append(actBtn);
      target.classList.add('has-action');
    } else target.classList.remove('has-action');
    target.classList.add('show');
    target.classList.toggle('error', error);
    if (wasShown && !isReduced() && typeof target.animate === 'function') {
      target.animate([
        {transform: 'translate3d(-50%, 0, 0) scale(1)'},
        {transform: 'translate3d(-50%, -2px, 0) scale(1.04)'},
        {transform: 'translate3d(-50%, 0, 0) scale(1)'}
      ], {duration: 240, easing: 'cubic-bezier(.2, 1.3, .3, 1)'});
    }
    lastToast = setTimeout(() => target.classList.remove('show', 'has-action'), error ? 9000 : action ? 5600 : 3800);
  }
  function spring({from, to, v = 0, k, c, onUpdate, onDone}) {
    if (isReduced()) {
      onUpdate(to);
      onDone?.();
      return;
    }
    let x = from, vel = v, last = performance.now(), frame = requestAnimationFrame(step);
    function step(now) {
      const dt = clamp((now - last) / 1000, 0, .034) / 4;
      last = now;
      for (let i = 0; i < 4; i++) {
        vel += (-k * (x - to) - c * vel) * dt;
        x += vel * dt;
      }
      if (Math.abs(vel) < 2 && Math.abs(x - to) < .4) {
        onUpdate(to);
        onDone?.();
        return;
      }
      onUpdate(x);
      frame = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(frame);
  }
  function moveSheet(y) {
    sheetY = y;
    sheet.style.transform = 'translate3d(0,' + y + 'px,0)';
  }
  function animateSheet(to, physics = theme().spring, onDone) {
    stopSheetSpring?.();
    stopSheetSpring = spring({from: sheetY, to, ...physics, onUpdate: moveSheet, onDone});
  }
  function releaseSheetDrag() {
    const id = sheetDrag?.id;
    sheetDrag = null;
    sheetHandle.classList.remove('dragging');
    if (id !== undefined && sheetHandle.hasPointerCapture(id)) sheetHandle.releasePointerCapture(id);
  }
  function openSheet(title, content, {dir = 0, nav = null, actions = []} = {}) {
    closeFloatingCapture();
    const opening = sheet.inert;
    if (opening) sheetTrigger = document.activeElement;
    sheetNav = nav;
    releaseSheetDrag();
    sheet.setAttribute('aria-label', title);
    sheetActions?.replaceChildren(...actions.filter(Boolean));
    sheetContent.replaceChildren(content);
    pruneVideoFaces();
    if (opening) moveSheet(sheet.offsetHeight);
    // P1-32：抽屉背后不再做全屏 blur，改成天色微微入夜 + 一层纯色暮幕。
    if (opening) Sky.dusk(true);
    document.body.classList.add('detail-open');
    sheet.classList.add('open');
    sheet.classList.remove('closing');
    if (isMobileView()) {
      sheet.dataset.mState = 'half';
      M?.pushLayer('sheet', () => closeSheet());
    } else delete sheet.dataset.mState;
    sheet.inert = sheetInner.inert = sheetClose.disabled = false;
    app.inert = true;
    sheetInner.scrollTop = 0;
    animateSheet(0);
    if (!opening && dir && !isReduced() && typeof content.animate === 'function') {
      content.animate([
        {opacity: 0, translate: (dir * 24) + 'px 0'},
        {opacity: 1, translate: '0 0'}
      ], {duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)'});
    }
    if (opening) sheetClose.focus({preventScroll: true});
  }
  function finishSheetClose() {
    stopSheetSpring?.();
    sheetNav = null;
    sheet.inert = true;
    sheet.classList.remove('open', 'closing');
    delete sheet.dataset.mState;
    M?.popLayer('sheet');
    sheet.style.removeProperty('transform');
    sheetActions?.replaceChildren();
    sheetContent.replaceChildren();
    pruneVideoFaces();
    app.inert = false;
    if (sheetTrigger?.isConnected) sheetTrigger.focus({preventScroll: true});
    sheetTrigger = null;
    visual?.change?.(); // P0-8：抽屉收好后恢复时间线波浪。
  }
  function closeSheet(immediate = false, v = 0) {
    if (sheet.inert || (!immediate && sheet.classList.contains('closing'))) return;
    releaseSheetDrag();
    Sky.dusk(false);
    document.body.classList.remove('detail-open');
    if (immediate || isReduced()) {
      finishSheetClose();
      return;
    }
    sheet.classList.add('closing');
    sheetInner.inert = sheetClose.disabled = true;
    animateSheet(sheet.offsetHeight + 40, {k: 240, c: 30, v}, finishSheetClose);
  }
  function closeOverlay() {
    closeLightbox(true);
    closeSheet(true);
    closeFloatingCapture();
    overlay.replaceChildren();
    visual?.change?.(); // 直接移除的弹窗不会触发 close 事件，这里补一次恢复。
  }
  // 弹窗里的未保存保护：第一次关闭只抖动并在提示位警告，3 秒内再次关闭才真正放弃修改。
  function unsavedGuard(isDirty, hint, idle = '') {
    let armedUntil = 0, timer = 0;
    const reset = () => {
      armedUntil = 0;
      clearTimeout(timer);
      if (hint.textContent !== idle) hint.textContent = idle;
      hint.classList.remove('warn');
    };
    reset();
    return {reset, allow(dialog) {
      if (!isDirty() || Date.now() < armedUntil) { reset(); return true; }
      armedUntil = Date.now() + 3000;
      clearTimeout(timer);
      timer = setTimeout(reset, 3000);
      hint.textContent = '有未保存的修改 · 3 秒内再关一次将放弃';
      hint.classList.add('warn');
      if (!isReduced() && typeof dialog.animate === 'function') {
        dialog.animate([{translate: '0 0'}, {translate: '-7px 0'}, {translate: '6px 0'}, {translate: '-4px 0'},
          {translate: '2px 0'}, {translate: '0 0'}], {duration: 360, easing: 'ease-out'});
      }
      return false;
    }};
  }
  function openPanel(title, content, {side = false, cls = '', eyebrow = '', onRequestClose, onSave, focusKey, stack = false, bare = false} = {}) {
    const active = document.activeElement;
    const previous = stack ? active : (panelTriggers.get(active?.closest('dialog')) || active);
    if (!stack) closeOverlay();
    const heading = h(title);
    heading.id = stack ? 'panel-title-' + Date.now() : 'panel-title';
    const dismiss = () => onRequestClose ? onRequestClose(dialog) : dialog.close();
    const dialog = bare ? block('dialog', (side ? 'drawer ' : '') + cls) :
      block('dialog', (side ? 'drawer ' : '') + cls,
        block('header', 'dialog-head', eyebrow ? block('div', '', p(eyebrow, 'eyebrow'), heading) : heading,
          btn('关闭', dismiss, 'subtle')));
    if (bare) dialog.setAttribute('aria-label', title);
    else dialog.setAttribute('aria-labelledby', heading.id);
    panelTriggers.set(dialog, previous);
    dialog.append(...(Array.isArray(content) ? content : [content]));
    dialog.addEventListener('click', e => { if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
    }});
    if (onRequestClose) {
      // 自己接管 Esc：Chrome 的关闭监视器在没有新的用户激活时会无视 cancel 的 preventDefault，直接关掉弹窗。
      dialog.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
        e.preventDefault();
        dismiss();
      });
      dialog.addEventListener('cancel', e => { e.preventDefault(); dismiss(); });
    }
    if (onSave) dialogSavers.set(dialog, onSave);
    dialog.addEventListener('close', () => {
      if (dialog.isConnected) dialog.remove();
      if (previous?.isConnected) previous.focus({preventScroll: true});
      visual?.change?.();
    });
    if (focusKey) dialog.querySelector('[data-key="' + CSS.escape(focusKey) + '"]')?.setAttribute('autofocus', '');
    overlay.append(dialog);
    dialog.showModal();
    return dialog;
  }
  function errorBanner(message) { return p(message, 'banner error'); }
  function readPref(key, fallback = '') {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  }
  function writePref(key, value) {
    try { localStorage.setItem(key, value); } catch { /* The active page still retains the value. */ }
    if (key === reducedMotionKey) syncReduced();
    if (key === skyTransitionKey) Sky.syncTransition();
  }
  function applyTheme(key) {
    const nextTheme = Object.hasOwn(themes, key) ? key : 'a';
    currentTheme = nextTheme;
    const root = document.documentElement;
    if (root.dataset.theme === nextTheme) return;
    const swap = () => {
      root.dataset.theme = nextTheme;
      Sky.setTheme(nextTheme);
      render(true);
    };
    // P1-32 & P2-16：主题切换用 View Transition + 旧天空 0.6s 交叉淡化，减弱动效或未启动时直切。
    if (!started || isReduced() || typeof document.startViewTransition !== 'function') {
      swap();
      return;
    }
    root.dataset.themeSwitching = nextTheme;
    const vt = document.startViewTransition(swap);
    vt.finished.finally(() => { delete root.dataset.themeSwitching; });
  }
  function isReduced() {
    return reducedMotionPref === 'on' || (reducedMotionPref !== 'off' && reducedMotionQuery.matches);
  }
  function syncReduced() {
    reducedMotionPref = readPref(reducedMotionKey, 'system');
    const root = document.documentElement;
    const reduced = isReduced();
    const changed = root.classList.contains('reduced') !== reduced;
    root.dataset.reducedMotion = reducedMotionPref;
    root.classList.toggle('reduced', reduced);
    if (changed) {
      Sky.setReduced(reduced);
      if (reduced) stopHoverPreview();
      if (reduced && leaveTimer) render(true);
      if (reduced && !sheet.inert) {
        if (sheet.classList.contains('closing')) finishSheetClose();
        else if (!sheetDrag) animateSheet(0);
      }
      visual?.change?.();
    }
  }
  function resetPhotos() {
    stopHoverPreview();
    for (const face of videoFaceJobs.keys()) videoIntersection?.unobserve(face);
    videoFaceJobs.clear();
    videoFrameJobs.clear();
    videoDurationMap.clear();
    for (const entry of videoFrames.values()) revokeFrames(entry);
    videoFrames.clear();
    if (hoverVideo) clearVideo(hoverVideo);
    for (const url of objectURLs.values()) URL.revokeObjectURL(url);
    objectURLs = new Map();
  }
  function adopt(generation, {reset = true} = {}) {
    const previous = current;
    current = generation;
    data = generation?.archive || null;
    working = null;
    dirty = 0;
    pending = null;
    failed = '';
    stagedBlobs = new Map();
    deskUndo = [];
    repairNotes = generation?.fixes || [];
    if (reset || previous?.slotId !== current?.slotId) {
      groupDateDrafts.clear();
      resetPhotos();
      const slot = draftKey();
      capture = {text: slot ? readPref(slot) : '', files: []};
      zoom = '';
      selected = 'inbox';
      expanded = new Set();
      filters = {};
      category = '';
      deskScrolls.clear();
    }
  }
  function shortClock(at) {
    return new Date(at).toLocaleTimeString('zh-CN', {hour12: false, hour: '2-digit', minute: '2-digit'});
  }
  function statusText() {
    if (fatal) return '档案不可用';
    if (busy) return '保存中';
    if (current?.problem) return '只读 · 最近提交受损';
    if (!releaseOwner) return '只读 · 另一标签页在编辑';
    if (failed) return '保存失败 · 待重试';
    if (groupDateDrafts.size) return '请修正幕或场的日期';
    if (dirty) return store === browser ? '编辑中' : '未保存';
    if (repairNotes.length) return '待保存 · 归属已修复';
    if (!current) return '尚未建档';
    return '已保存 ' + shortClock(current.at);
  }
  function paintStatus() {
    const isWarn = !!(fatal || failed || readonly() || groupDateDrafts.size || repairNotes.length || (dirty && store !== browser));
    const isEditing = !isWarn && store === browser && (dirty || busy);
    const savedNow = !isWarn && !isEditing && !!current?.at;
    let triggerHalo = false;
    if (savedNow && current.at !== lastSavedAt) {
      triggerHalo = !!lastSavedAt && !isReduced();
      lastSavedAt = current.at;
    }
    for (const e of document.querySelectorAll('[data-save-status]')) {
      e.lastElementChild.textContent = statusText();
      e.classList.toggle('warn', isWarn);
      e.classList.toggle('editing', isEditing);
      e.title = failed || (current ? timeText(current.at) : '');
      if (triggerHalo) {
        e.classList.remove('just-saved');
        void e.offsetWidth;
        e.classList.add('just-saved');
      }
    }
    if (triggerHalo) {
      clearTimeout(savedHaloTimer);
      savedHaloTimer = setTimeout(() => {
        for (const e of document.querySelectorAll('[data-save-status].just-saved')) e.classList.remove('just-saved');
      }, 780);
    }
    for (const e of document.querySelectorAll('[data-doc-saved]')) {
      e.textContent = store === browser ?
        (dirty || busy ? '编辑中 · 稍后自动写入' : current ? '已写入 ' + shortClock(current.at) : '自动保存') :
        'Ctrl+S 保存到档案文件夹';
    }
    for (const e of document.querySelectorAll('[data-save-button]')) {
      e.disabled = busy || readonly() || (!dirty && !repairNotes.length && !groupDateDrafts.size);
    }
    for (const e of document.querySelectorAll('[data-discard-button]')) e.hidden = !dirty && !groupDateDrafts.size;
  }
  function status() {
    const pulse = next('i', 'pulse');
    pulse.setAttribute('aria-hidden', 'true');
    const e = block('span', 'status', pulse, next('span', 'status-text'));
    e.dataset.saveStatus = '';
    e.setAttribute('aria-live', 'polite');
    return e;
  }
  async function run(action, {write = false} = {}) {
    if (busy) return;
    if (write && readonly()) { toast('当前页面为只读', true); return; }
    busy = true;
    paintStatus();
    try { return await action(); }
    catch (e) {
      if (e?.name !== 'AbortError') toast(reason(e), true);
    } finally {
      busy = false;
      paintStatus();
    }
  }
  function operation(action, extra = {}) { return {id: L.id(), action, ...extra}; }
  async function persist(target, base, content, blobs, op) {
    L.assert(!groupDateDrafts.size, '请先在事件页修正幕或场的日期。');
    try {
      return await target.commit(base, content, blobs, op);
    } catch (e) {
      failed = reason(e);
      throw new Error('保存失败。' + failed);
    }
  }
  function announce() {
    channel?.postMessage({mode: store === browser ? 'browser' : store?.location});
  }
  function syncCaptureDraft() {
    const has = !!(capture.text.trim() || capture.files.length);
    for (const fab of document.querySelectorAll('.capture-fab')) fab.classList.toggle('has-draft', has);
  }
  function draftText(value) {
    capture.text = value;
    if (draftKey()) writePref(draftKey(), value);
    syncCaptureDraft();
  }
  function blockSwitch() {
    L.assert(!dirty && !failed && !groupDateDrafts.size && !capture.text.trim() && !capture.files.length,
      '请先保存或在「事件 / 记一笔」中丢弃当前未保存内容，再切换档案。');
  }
  async function save() {
    if (focusInvalidGroupDate()) return;
    return run(async () => {
      if (!dirty && !repairNotes.length) return;
      pending ||= operation(dirty ? '整理' : '修复归属', {notes: repairNotes});
      const saved = await persist(store, current, model(), stagedBlobs, pending);
      adopt(saved, {reset: false});
      announce();
      closeOverlay();
      render();
      toast('档案已保存');
    }, {write: true});
  }
  function edit(mutator, {structural = false, label = ''} = {}) {
    if (busy || readonly()) return;
    if (structural) {
      deskUndo.push({data: L.copy(model()), blobs: new Map(stagedBlobs), label, selected});
      if (deskUndo.length > 50) deskUndo.shift();
    }
    working ||= L.copy(data);
    mutator(working);
    if (structural) {
      for (const id of groupDateDrafts.keys()) if (!L.node(working, id)) groupDateDrafts.delete(id);
    }
    dirty++;
    pending = null;
    failed = '';
    paintStatus();
  }
  function discardDesk() {
    if ((!dirty && !groupDateDrafts.size) || busy || !confirm('丢弃本次工作台中所有未保存的修改？')) return;
    groupDateDrafts.clear();
    adopt(current, {reset: false});
    render();
  }
  async function refreshReader() {
    if (busy || !db || dirty || failed || groupDateDrafts.size || capture.text.trim() || capture.files.length) return;
    if (!releaseOwner) releaseOwner = await S.acquireOwner();
    if (store) {
      try { adopt(await store.load(), {reset: false}); fatal = ''; }
      catch (e) { fatal = reason(e); }
    }
    render();
  }
  if (channel) channel.onmessage = e => {
    if (!releaseOwner && e.data?.mode === (store === browser ? 'browser' : store?.location)) {
      refreshReader().catch(err => toast(reason(err), true));
    }
  };
  async function restoreRemembered(paint = true) {
    const folder = rememberedFolder;
    if (!folder) return;
    if (await folder.requestPermission({mode: releaseOwner ? 'readwrite' : 'read'}) !== 'granted')
      throw new Error('未获得档案文件夹访问权限');
    const selectedStore = await S.FolderStore.connect(folder);
    let archive = await selectedStore.load();
    if (!archive && !readonly()) archive = await persist(selectedStore, null, L.empty(), new Map(), operation('新建文件夹档案'));
    store = selectedStore;
    rememberedFolder = null;
    fatal = '';
    adopt(archive);
    if (paint) render();
  }
  async function selectFolder() {
    return run(async () => {
      if (current) blockSwitch();
      L.assert(typeof showDirectoryPicker === 'function' && location.protocol !== 'file:',
        '请双击 启动 汐迹.bat，以固定本地网址打开并选择档案文件夹。');
      const hadArchive = !!current;
      const handle = await showDirectoryPicker({mode: 'readwrite', id: 'lifeline-archive'});
      const selectedStore = await S.FolderStore.connect(handle, true);
      let archive = await selectedStore.load();
      const createdFresh = !archive;
      if (!archive) archive = await persist(selectedStore, null, L.empty(), new Map(), operation('新建文件夹档案'));
      await S.setKV(db, folderPref, handle);
      rememberedFolder = null;
      store = selectedStore;
      fatal = '';
      adopt(archive);
      welcomeIntro = hadArchive && createdFresh;
      go(welcomeIntro ? 'welcome' : '');
      toast(createdFresh ? '已新建文件夹档案「' + handle.name + '」' : '已打开文件夹「' + handle.name + '」');
    }, {write: true});
  }
  async function selectBrowser() {
    return run(async () => {
      if (current) blockSwitch();
      const archive = await browser.load();
      await S.setKV(db, folderPref, null);
      rememberedFolder = null;
      store = browser;
      fatal = '';
      adopt(archive);
      go();
    }, {write: true});
  }
  async function newArchive(demo = false) {
    return run(async () => {
      if (current) blockSwitch();
      const hadArchive = !!current;
      const target = rememberedFolder ? browser : store;
      const base = target === store ? current : await target.load();
      const {data: content, blobs} = demo ? await lifelineDemo() : {data: L.empty(), blobs: new Map()};
      const archive = await persist(target, base, content, blobs,
        operation(demo ? '新建虚构示例' : '新建空白档案', {newSlot: true}));
      if (rememberedFolder) await S.setKV(db, folderPref, null);
      rememberedFolder = null;
      store = target;
      adopt(archive);
      if (store === browser) navigator.storage.persist?.().catch(() => {});
      announce();
      welcomeIntro = !demo && hadArchive;
      go(welcomeIntro ? 'welcome' : '');
      toast(demo ? '已打开独立的虚构档案' : '空白档案已建立');
    }, {write: true});
  }
  function fileInput(multiple = false, accept = '') {
    const field = next('input', 'file');
    field.type = 'file';
    field.multiple = multiple;
    if (accept) field.accept = accept;
    return field;
  }
  function field(name, value, update, options = {}) {
    const widget = next(options.area ? 'textarea' : 'input', options.cls);
    if (!options.area) widget.type = options.type || 'text';
    widget.value = value || '';
    widget.placeholder = options.placeholder || '';
    widget.disabled = !!options.disabled;
    if (options.rows) widget.rows = options.rows;
    if (options.autocomplete) widget.autocomplete = options.autocomplete;
    if (options.maxLength) widget.maxLength = options.maxLength;
    widget.addEventListener('input', () => update?.(widget.value, widget));
    return block('label', 'field', next('span', '', name), widget);
  }
  function select(name, choices, value, update, disabled = false) {
    const widget = next('select');
    widget.disabled = disabled;
    for (const [key, label] of choices) {
      const opt = next('option', '', label);
      opt.value = key;
      widget.append(opt);
    }
    widget.value = value;
    widget.addEventListener('change', () => update(widget.value));
    return block('label', 'field', next('span', '', name), widget);
  }
  function check(label, value, update, disabled = false) {
    const input = next('input');
    input.type = 'checkbox';
    input.checked = value;
    input.disabled = disabled;
    input.addEventListener('change', () => update(input.checked));
    return block('label', 'check', input, next('span', '', label));
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = next('a');
    a.href = url;
    a.download = name.replace(/[/\\<>:"|?*\x00-\x1f]/g, '_').slice(0, 180);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function mediaBlob(hash) {
    return stagedBlobs.get(hash) || store?.getBlob(hash);
  }
  // 展示副本 key（preview + previewType）或 'v:' + 视频原件 hash → 宽 / 高。
  const mediaRatios = new Map();
  const knownRatio = ref => (isVideo(ref) && mediaRatios.get('v:' + ref.original)) ||
    (ref.preview && mediaRatios.get(ref.preview + ref.previewType)) || 0;
  // P0-14：不支持 field-sizing 的浏览器，横线纸 textarea 用 input 事件按内容长高（上下限仍由 CSS 管）。
  const fieldSizing = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
  function growArea(area) {
    if (fieldSizing) return area;
    const fit = () => {
      if (!area.isConnected) return;
      area.style.height = 'auto';
      area.style.height = area.scrollHeight + area.offsetHeight - area.clientHeight + 'px';
    };
    area.addEventListener('input', fit);
    requestAnimationFrame(fit);
    return area;
  }
  // defer(img, start)：可选的延迟读取钩子（纪念馆用 IntersectionObserver 接管），滑近视口才调用 start 读 Blob。
  function photo(ref, cls = '', load = mediaBlob, defer = null) {
    const img = next('img', 'photo ' + cls);
    img.alt = ref.caption || '档案照片';
    img.loading = 'lazy';
    const bucket = objectURLs;
    const key = ref.preview + ref.previewType;
    if (!ref.preview) return img;
    // P1-30：延迟读取的图片先透明，解码完成再加 .ready 平滑显影；读取失败也显出替代文字。
    const ready = () => img.classList.add('ready');
    const syncRatio = ratio => {
      if (!ratio || !Number.isFinite(ratio)) return;
      const orient = ratio < .92 ? 'portrait' : ratio > 1.12 ? 'landscape' : 'square';
      const frame = img.closest('.memory-frame');
      if (frame && frame.dataset.kind !== 'video') {
        const ar = clamp(ratio, .50, 2.2).toFixed(3);
        frame.dataset.orient = orient;
        frame.dataset.ar = ar;
        frame.querySelector('.mi-mat')?.style.setProperty('--ar', ar);
        frame.dispatchEvent(new CustomEvent('ll-ratio', {bubbles: true}));
        return;
      }
      const film = img.closest('.film-photo');
      if (film && !film.closest('.polaroid[data-kind="video"]')) {
        film.dataset.orient = orient;
        film.style.setProperty('--ar', clamp(ratio, .50, 1.85).toFixed(3));
        film.dispatchEvent(new CustomEvent('ll-ratio', {bubbles: true}));
        return;
      }
      const preview = img.closest('.preview-photo-button');
      if (preview && img.closest('.mface')?.dataset.kind !== 'video') {
        const ar = clamp(ratio, .48, 2.2).toFixed(3);
        preview.dataset.orient = orient;
        preview.style.setProperty('--ar', ar);
        const fig = preview.closest('figure');
        if (fig) {
          fig.dataset.orient = orient;
          fig.dataset.ar = ar;
          fig.style.setProperty('--ar', ar);
          const bsGrid = fig.closest('.bs-grid');
          if (bsGrid && fig.classList.contains('bs-cover-fig')) {
            bsGrid.dataset.coverOrient = orient;
            bsGrid.style.setProperty('--cover-ar', ar);
          }
          fig.dispatchEvent(new CustomEvent('ll-ratio', {bubbles: true}));
        }
        return;
      }
      const mt = img.closest('.mt-media');
      if (mt && img.closest('.media-cell')?.dataset.kind !== 'video') {
        const ar = clamp(ratio, .48, 2.2).toFixed(3);
        mt.dataset.orient = orient;
        mt.style.setProperty('--ar', ar);
        const cell = mt.closest('.media-cell');
        if (cell) {
          cell.dataset.orient = orient;
          cell.dataset.ar = ar;
          cell.style.setProperty('--ar', ar);
          cell.dispatchEvent(new CustomEvent('ll-ratio', {bubbles: true}));
        }
      }
    };
    if (mediaRatios.has(key)) queueMicrotask(() => syncRatio(mediaRatios.get(key)));
    if (defer) {
      img.decoding = 'async';
      img.classList.add('lazy');
      img.addEventListener('error', ready);
    }
    // P0-11：任何地方加载过的展示副本都记下真实宽高比，灯箱首帧与四处相框直接按它自适应画框。
    img.addEventListener('load', () => {
      if (img.naturalWidth && img.naturalHeight) {
        const ratio = img.naturalWidth / img.naturalHeight;
        mediaRatios.set(key, ratio);
        syncRatio(ratio);
      }
      if (defer) ready();
    });
    const unavailable = () => {
      img.alt = '展示副本不可用';
      if (defer) ready();
    };
    const start = () => load(ref.preview).then(blob => {
      if (!img.isConnected || bucket !== objectURLs) return;
      if (!(blob instanceof Blob)) { unavailable(); return; }
      if (!bucket.has(key)) bucket.set(key, URL.createObjectURL(new Blob([blob], {type: ref.previewType})));
      img.src = bucket.get(key);
    }).catch(unavailable);
    if (bucket.has(key)) img.src = bucket.get(key);
    else if (defer) defer(img, start);
    else start();
    return img;
  }
  const VIDEO_EXT = {mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime'};
  const extOf = name => String(name).match(/\.([^.]+)$/)?.[1].toLowerCase() || '';
  const videoType = ref => Object.hasOwn(VIDEO_EXT, extOf(ref.name)) ? VIDEO_EXT[extOf(ref.name)] : '';
  const isVideo = ref => ref.kind === 'video' || (ref.kind === 'attachment' && !!videoType(ref));
  const showable = ref => ref.kind === 'photo' || isVideo(ref);
  const shown = b => L.visibleMedia(b.media, privacy);
  const beatMedia = b => shown(b).filter(showable).map(ref => ({ref, beat: b}));
  const formatDuration = seconds => {
    const s = Math.floor(seconds);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const hasDuration = seconds => Number.isFinite(seconds) && seconds >= 0;
  async function originalVideo(ref) {
    const blob = await mediaBlob(ref.original);
    if (!(blob instanceof Blob)) return null;
    const type = videoType(ref) || (blob.type.startsWith('video/') ? blob.type : '');
    return type === blob.type ? blob : new Blob([blob], {type});
  }
  async function videoURL(ref) {
    const bucket = objectURLs, key = ref.original + (videoType(ref) || ':video');
    if (!bucket.has(key)) {
      const blob = await originalVideo(ref);
      if (!blob || bucket !== objectURLs) return '';
      if (!bucket.has(key)) bucket.set(key, URL.createObjectURL(blob));
    }
    return bucket.get(key);
  }

  const videoDurationMap = new Map(), videoFrames = new Map(), videoFrameJobs = new Map(), videoFaceJobs = new Map();
  let videoWork = Promise.resolve(), hoverVideo, hoverPreview;
  const videoIntersection = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (isIntersecting) startVideoFace(target);
    }
  }) : null;
  function pruneVideoFaces() {
    for (const face of videoFaceJobs.keys()) if (!face.isConnected) {
      videoIntersection?.unobserve(face);
      videoFaceJobs.delete(face);
    }
    if (hoverPreview && !hoverPreview.face.isConnected) stopHoverPreview();
  }
  function startVideoFace(face) {
    const load = videoFaceJobs.get(face);
    videoIntersection?.unobserve(face);
    videoFaceJobs.delete(face);
    if (face.isConnected && !privacy) load?.();
  }
  function queueVideoWork(work) {
    const bucket = objectURLs;
    const result = videoWork.then(() => bucket === objectURLs && !privacy ? work(bucket) : null).catch(() => null);
    videoWork = result;
    return result;
  }
  function clearVideo(video) {
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
  }
  async function readVideoDuration(ref, bucket) {
    const url = await videoURL(ref);
    if (!url || bucket !== objectURLs || privacy) return NaN;
    const video = next('video');
    video.preload = 'metadata';
    let timer;
    try {
      return await new Promise(resolve => {
        video.onloadedmetadata = () => resolve(video.duration);
        video.onerror = () => resolve(NaN);
        timer = setTimeout(() => resolve(NaN), 5000);
        video.src = url;
      });
    } finally {
      clearTimeout(timer);
      video.onloadedmetadata = video.onerror = null;
      clearVideo(video);
    }
  }
  function rememberVideoDuration(ref, duration) {
    if (hasDuration(duration) || !videoDurationMap.has(ref.original)) videoDurationMap.set(ref.original, duration);
  }
  async function ensureVideoDuration(ref) {
    if (videoDurationMap.has(ref.original)) return videoDurationMap.get(ref.original);
    return queueVideoWork(async bucket => {
      if (videoDurationMap.has(ref.original)) return videoDurationMap.get(ref.original);
      const duration = await readVideoDuration(ref, bucket);
      if (bucket === objectURLs && !privacy) rememberVideoDuration(ref, duration);
      return duration;
    });
  }
  function revokeFrames(frames) {
    for (const url of frames) URL.revokeObjectURL(url);
  }
  function getVideoFrames(ref, strip = false) {
    const key = ref.original + (strip ? ':strip' : ':poster');
    if (videoFrames.has(key)) {
      const frames = videoFrames.get(key);
      videoFrames.delete(key);
      videoFrames.set(key, frames);
      return Promise.resolve(frames);
    }
    if (videoFrameJobs.has(key)) return videoFrameJobs.get(key);
    const bucket = objectURLs;
    const job = (async () => {
      const duration = strip ? await ensureVideoDuration(ref) : null;
      if (strip && !(duration > 0)) return [];
      const frames = [];
      let blob;
      for (const time of strip ? [.2, .4, .6, .8].map(fraction => duration * fraction) : [null]) {
        const frame = await queueVideoWork(async activeBucket => {
          if (bucket !== activeBucket) return null;
          blob ||= await originalVideo(ref);
          return blob && bucket === objectURLs && !privacy ? P.captureVideoPoster(blob, {time, maxEdge: strip ? 160 : 1280}) : null;
        });
        if (!frame || bucket !== objectURLs || privacy) break;
        rememberVideoDuration(ref, frame.duration);
        frames.push(URL.createObjectURL(frame.blob));
      }
      if (bucket !== objectURLs || privacy || (strip && frames.length !== 4)) {
        revokeFrames(frames);
        return [];
      }
      videoFrames.set(key, frames);
      if (videoFrames.size > 60) {
        const oldest = videoFrames.keys().next().value;
        revokeFrames(videoFrames.get(oldest));
        videoFrames.delete(oldest);
      }
      return frames;
    })().finally(() => { if (videoFrameJobs.get(key) === job) videoFrameJobs.delete(key); });
    videoFrameJobs.set(key, job);
    return job;
  }
  function stopHoverPreview() {
    if (!hoverPreview) return;
    const {face, progress} = hoverPreview;
    hoverPreview = null;
    face.classList.remove('is-playing');
    progress.style.transform = 'scaleX(0)';
    if (hoverVideo) {
      hoverVideo.pause();
      if (hoverVideo.readyState >= 1) hoverVideo.currentTime = 0;
      hoverVideo.remove();
    }
  }
  async function startHoverPreview(face, ref, progress, event) {
    if (event.pointerType === 'touch' || privacy || isReduced() || face.classList.contains('is-unavailable')) return;
    stopHoverPreview();
    const reading = hoverPreview = {face, progress};
    try {
      const url = await videoURL(ref);
      if (hoverPreview !== reading) return;
      if (!url || !face.isConnected) { stopHoverPreview(); return; }
      if (!hoverVideo) {
        hoverVideo = next('video', 'vhover');
        hoverVideo.muted = hoverVideo.loop = hoverVideo.playsInline = true;
        hoverVideo.addEventListener('timeupdate', () => {
          if (hoverPreview && hoverVideo.duration > 0) {
            hoverPreview.progress.style.transform = 'scaleX(' + hoverVideo.currentTime / hoverVideo.duration + ')';
          }
        });
      }
      if (hoverVideo.src !== url) hoverVideo.src = url;
      face.prepend(hoverVideo);
      await hoverVideo.play();
      if (hoverPreview === reading) face.classList.add('is-playing');
    } catch {
      if (hoverPreview === reading) stopHoverPreview();
    }
  }
  function hiddenPhotoFallback(label = '隐私模式已遮盖') {
    const wrap = next('span', 'hidden-photo-fallback');
    const img = next('img', 'photo hidden-fallback-img');
    img.src = 'assets/sky/d-0-sunset.jpg';
    img.alt = '';
    img.draggable = false;
    wrap.title = label;
    wrap.append(img, next('span', 'hidden-fallback-pill', '✦ 隐私保护'));
    return wrap;
  }
  function mediaFace(ref, {cls = '', defer = null} = {}) {
    const face = next('span', 'mface ' + cls);
    face.dataset.mid = ref.id;
    face.dataset.kind = isVideo(ref) ? 'video' : ref.kind === 'photo' ? 'photo' : 'file';
    if (!showable(ref)) {
      face.append(block('span', 'fileface', next('b', 'num', extOf(ref.name).toUpperCase() || '附件'), next('span', '', ref.name)));
      return face;
    }
    if (privacy) {
      face.append(hiddenPhotoFallback('已开启隐私模式'));
      return face;
    }
    if (ref.preview) {
      const image = photo(ref, '', mediaBlob, defer);
      if (isVideo(ref)) image.alt = ref.caption || '视频封面';
      face.append(image);
    }
    if (!isVideo(ref)) return face;
    const duration = next('b'), progress = next('i');
    const applyDuration = seconds => { if (hasDuration(seconds)) duration.textContent = formatDuration(seconds); };
    applyDuration(videoDurationMap.get(ref.original));
    face.append(block('span', 'vbadge', next('i', 'play'), duration), block('span', 'vprog', progress));
    if (!ref.preview || !videoDurationMap.has(ref.original)) {
      videoFaceJobs.set(face, async () => {
        if (!ref.preview) {
          const [url] = await getVideoFrames(ref);
          if (!face.isConnected || privacy) return;
          if (url) {
            const image = next('img', 'photo');
            image.alt = ref.caption || '视频封面';
            image.src = url;
            face.prepend(image);
          } else {
            face.classList.add('is-unavailable');
            face.prepend(next('span', 'fileface', '视频 · 此浏览器无法预览'));
          }
        }
        applyDuration(await ensureVideoDuration(ref));
      });
      if (videoIntersection) videoIntersection.observe(face);
      else requestAnimationFrame(() => startVideoFace(face));
    }
    face.addEventListener('pointerenter', e => startHoverPreview(face, ref, progress, e));
    face.addEventListener('pointerleave', () => { if (hoverPreview?.face === face) stopHoverPreview(); });
    return face;
  }
  function mediaButton(ref, cls, description, open, face = mediaFace(ref)) {
    const button = btn('', e => open(e.currentTarget), cls);
    button.setAttribute('aria-label', '查看' + (isVideo(ref) ? '视频：' : '照片：') + description);
    button.setAttribute('aria-haspopup', 'dialog');
    button.append(face);
    return button;
  }
  // 通用等高行排版算法（Justified Rows）：同行所有照片/视频按真实宽高比分配宽度，严格保证整行总宽 ≤ W，零越界、零裁切，末行不强拉伸。
  function justifyRows(items, W, target, gap, minH = 90, maxH = 260, clampAr = [.5625, 2.4]) {
    const rows = [];
    let cur = [], sum = 0, padSum = 0;
    const arOf = it => clamp(it.ar || 1.33, clampAr[0], clampAr[1]);
    const finalize = (rowItems, rowSum, rowPad, full) => {
      const avail = Math.max(40, W - gap * (rowItems.length - 1) - rowPad);
      const fitH = avail / Math.max(.2, rowSum);
      // 严禁把行高向上 clamp 超过 fitH，确保 sum(w + padW) + gap*(n-1) 永远 ≤ W，彻底杜绝右侧越界。
      const h = full ? Math.min(fitH, maxH) : Math.min(target, fitH);
      rows.push({items: rowItems, h: Math.max(44, h), full});
    };
    for (const it of items) {
      const a = arOf(it), p = it.padW || 0;
      if (cur.length) {
        const nextAvail = W - gap * cur.length - (padSum + p);
        const nextH = nextAvail / (sum + a);
        // 如果加入当前项会把行高压得低于 minH，先把已有项收成一行，再另起一行。
        if (nextH < minH) {
          finalize(cur, sum, padSum, true);
          cur = [it]; sum = a; padSum = p;
          continue;
        }
      }
      cur.push(it);
      sum += a;
      padSum += p;
      const h = (W - gap * (cur.length - 1) - padSum) / sum;
      if (h <= target) {
        finalize(cur, sum, padSum, true);
        cur = []; sum = 0; padSum = 0;
      }
    }
    if (cur.length) finalize(cur, sum, padSum, false);
    for (const r of rows) {
      let total = gap * (r.items.length - 1);
      for (const it of r.items) {
        it.w = arOf(it) * r.h;
        total += it.w + (it.padW || 0);
      }
      if (total > W) {
        const fixed = gap * (r.items.length - 1) + r.items.reduce((s, it) => s + (it.padW || 0), 0);
        const contentW = Math.max(1, total - fixed);
        const scale = Math.max(.2, (W - fixed) / contentW);
        r.h *= scale;
        for (const it of r.items) it.w *= scale;
      }
    }
    return rows;
  }
  function layoutJustifiedGallery(gal, {targetH = 176, minH = 136, maxH = 212, gap = 14, padW = 12} = {}) {
    if (!gal?.isConnected) return;
    const figs = [...gal.querySelectorAll(':scope > figure')];
    if (!figs.length) return;
    const W = gal.clientWidth;
    if (W < 80) return;
    const items = figs.map(fig => ({
      el: fig,
      ar: parseFloat(fig.dataset.ar) || (fig.querySelector('.mface')?.dataset.kind === 'video' ? 1.6 : 1.33),
      padW
    }));
    const portraitCount = items.filter(i => i.ar < .9).length;
    const effTarget = portraitCount >= 3 ? Math.min(targetH, 152) : targetH;
    const rows = justifyRows(items, W, effTarget, gap, minH, maxH);
    for (const r of rows) {
      for (const it of r.items) {
        it.el.style.width = Math.round(it.w + padW) + 'px';
        it.el.style.setProperty('--row-h', Math.round(r.h) + 'px');
      }
    }
  }
  function mediaGallery(b, {compactA1 = false} = {}) {
    const refs = shown(b);
    if (!refs.length) return {cover: null, more: null, attachments: null, items: []};
    const items = beatMedia(b);
    const pad2 = n => String(n).padStart(2, '0');
    const makeFig = ({ref}, index, isCover, compactCard = false) => {
      const photoBtn = mediaButton(ref, 'preview-photo-button', ref.caption || L.label(b),
        origin => openLightbox(items, index, origin));
      if (compactA1 && isCover && items.length > 1) {
        photoBtn.append(next('span', 'bs-cover-idx num', '01 / ' + pad2(items.length)));
      } else if (compactCard) {
        photoBtn.append(next('span', 'bs-a1-idx num', pad2(index + 1)));
      }
      const fig = block('figure', isCover ? 'bs-cover-fig' : (compactCard ? 'bs-a1-card' : 'bs-more-fig'),
        photoBtn,
        !compactCard && ref.caption && next('figcaption', '', ref.caption),
        isVideo(ref) && !ref.preview && btn('下载原件', () => original(ref), 'tiny video-fallback-download'));
      if (isVideo(ref)) fig.dataset.ar = '1.600';
      if (compactCard && ref.caption) fig.title = ref.caption;
      return fig;
    };
    const cover = items.length > 0 ? block('div', 'bs-media bs-cover-wrap' + (compactA1 ? ' bs-cover-sticky' : ''), makeFig(items[0], 0, true)) : null;
    let more = null;
    if (items.length > 1) {
      const rest = items.slice(1);
      if (compactA1) {
        const cols = rest.length <= 2 ? rest.length : (rest.length === 3 || rest.length === 5 || rest.length === 6) ? 3 : 4;
        const gal = block('div', 'bs-a1-thumbs', ...rest.map((item, idx) => makeFig(item, idx + 1, false, true)));
        gal.style.setProperty('--a1-cols', String(cols));
        more = block('section', 'bs-a1-gallery',
          block('header', 'bs-a1-head', h('同组其余照片', 3),
            next('span', 'num', '02 — ' + pad2(items.length) + ' · 点击任意一张放大')),
          gal);
      } else {
        const gal = block('div', 'media-gallery bs-jgallery', ...rest.map((item, idx) => makeFig(item, idx + 1, false, false)));
        let rafId = 0;
        const runLayout = () => {
          if (rafId) return;
          rafId = requestAnimationFrame(() => { rafId = 0; layoutJustifiedGallery(gal); });
        };
        gal.addEventListener('ll-ratio', runLayout);
        if (typeof ResizeObserver === 'function') {
          const ro = new ResizeObserver(runLayout);
          ro.observe(gal);
        }
        requestAnimationFrame(runLayout);
        more = block('section', 'bs-more-section',
          block('header', 'bs-more-head', h('更多照片', 3), next('span', 'num', (items.length - 1) + ' 件')),
          gal);
      }
    }
    const attachments = refs.filter(ref => !showable(ref)).map(ref =>
      btn('下载附件 · ' + (ref.name || '附件'), () => original(ref), 'subtle'));
    return {
      cover,
      more,
      items,
      attachments: attachments.length > 0 ? block('div', 'bs-attachments', ...attachments) : null
    };
  }
  function original(ref) {
    return run(async () => {
      const blob = await mediaBlob(ref.original);
      L.assert(blob instanceof Blob && await L.sha(blob) === ref.original, '原始文件缺失或损坏');
      download(new Blob([blob], {type: 'application/octet-stream'}), ref.name || '附件');
    });
  }
  const lbPart = selector => lightbox.querySelector(selector);
  const lbStage = lbPart('.lb-stage'), lbFrame = lbPart('.lb-frame'), lbVisual = lbPart('.lb-visual');
  const lbVideo = lbPart('.lb-video'), lbError = lbPart('.lb-error'), lbNotice = lbPart('.lb-notice');
  const lbStrip = lbPart('.lb-strip'), lbInfo = lbPart('.lb-info'), lbInfoToggle = lbPart('.lb-info-toggle');
  let lightboxState;

  function setZoom(z, tx = 0, ty = 0) {
    const state = lightboxState;
    z = clamp(z, 1, 5);
    const overflowX = lbFrame.clientWidth * (z - 1) / 2;
    const overflowY = lbFrame.clientHeight * (z - 1) / 2;
    state.z = z;
    state.tx = clamp(tx, -overflowX, overflowX);
    state.ty = clamp(ty, -overflowY, overflowY);
    // shift：拖拽翻页后新图在显影前停在递入侧的偏移，显影时清零滑回中间。
    lbVisual.style.transform = 'translate3d(' + (state.tx + (state.shift || 0)) + 'px,' + state.ty + 'px,0) scale(' + z + ')';
    lightbox.classList.toggle('zoomed', z > 1);
    lbPart('.lb-zv').textContent = Math.round(z * 100) + '%';
  }
  function zoomAt(factor, x, y) {
    const {z, tx, ty} = lightboxState;
    const rect = lbFrame.getBoundingClientRect();
    const dx = x - rect.left - rect.width / 2, dy = y - rect.top - rect.height / 2;
    const nextZoom = clamp(z * factor, 1, 5), ratio = nextZoom / z;
    setZoom(nextZoom, dx - (dx - tx) * ratio, dy - (dy - ty) * ratio);
  }
  function zoomBy(factor) {
    const {z, tx, ty} = lightboxState;
    const nextZoom = clamp(z * factor, 1, 5), ratio = nextZoom / z;
    setZoom(nextZoom, tx * ratio, ty * ratio);
  }
  function fitLightbox() {
    const state = lightboxState;
    if (!state || !lightbox.open) return;
    const width = Math.max(1, lbStage.clientWidth - 40);
    const height = Math.max(1, lbStage.clientHeight - 28 - (state.video ? 64 : 0));
    const w = Math.min(width, height * state.ratio);
    lbFrame.style.width = w + 'px';
    lbFrame.style.height = w / state.ratio + 'px';
    setZoom(state.z, state.tx, state.ty);
  }
  function wakeLightbox() {
    const state = lightboxState;
    if (!state || lightbox.classList.contains('closing')) return;
    lightbox.classList.remove('idle');
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(() => { if (!state.drag) lightbox.classList.add('idle'); }, 2600);
  }
  function openLightbox(items, index, origin) {
    if (!items[index] || privacy || lightbox.open) return;
    const target = items[index].ref.id;
    const available = items.map(item => {
      if (!item.beat) return item;
      const beat = findBeat(model(), item.beat.id);
      return {beat, ref: beat?.media.find(ref => ref.id === item.ref.id)};
    }).filter(({ref}) => ref?.visible && showable(ref));
    index = available.findIndex(item => item.ref.id === target);
    if (index < 0) return;
    stopHoverPreview();
    lightboxState = {items: available, index, z: 1, tx: 0, ty: 0, ratio: 1.5, player: null};
    const originRect = origin?.getBoundingClientRect();
    setLightboxInfo(innerWidth > 900);
    lightbox.classList.remove('lb-chrome-hidden');
    M?.pushLayer('lightbox', () => closeLightbox());
    lbStrip.replaceChildren(...available.map(({ref, beat, description}, i) => {
      const button = btn('', () => showLightboxItem(i, false, null, Math.sign(i - (lightboxState?.index ?? i))), 'lb-thumb');
      button.dataset.kind = isVideo(ref) ? 'video' : 'photo';
      button.setAttribute('aria-label', ref.caption || description || (beat ? L.label(beat) : ref.name));
      button.append(mediaFace(ref));
      return button;
    }));
    lightbox.showModal();
    document.body.classList.add('lb-open');
    showLightboxItem(index, true, originRect);
  }
  // dir：+1 往后翻（新图从右侧递入），-1 往前翻（从左侧递入）；swipe：由拖拽手势提交。
  function showLightboxItem(index, first = false, originRect, dir = 0, swipe = false) {
    const state = lightboxState;
    if (!state || lightbox.classList.contains('closing') || (!first && index === state.index)) return;
    const item = state.items[index];
    if (!item) return;
    const {ref, beat, description} = item;
    stopHoverPreview();
    state.player?.destroy();
    state.player = null;
    state.animation?.cancel();
    state.index = index;
    state.video = isVideo(ref);
    // P0-11：先读缓存里的真实比例；没有缓存时下面等首帧解码（最多 120ms）再显影，不先画 3:2 再跳。
    const known = knownRatio(ref);
    state.ratio = known || (state.video ? 16 / 9 : 3 / 2);
    lightbox.classList.remove('anim-develop', 'anim-iris', 'anim-flip', 'anim-swap', 'anim-fade', 'playing');
    lightbox.classList.toggle('is-video', state.video);
    lightbox.style.setProperty('--dir', String(dir));
    lbError.hidden = true;
    const oldImage = lbPart('.lb-img');
    const image = photo(ref, 'lb-img');
    image.alt = state.video ? '' : ref.caption || description || (beat ? L.label(beat) : ref.name);
    image.loading = 'eager';
    oldImage.replaceWith(image);
    const current = () => lightboxState === state && state.items[state.index] === item;
    const updateRatio = () => {
      // 视频以 loadedmetadata 为准；元数据到之前先用封面比例占位。
      if (!current() || !image.naturalHeight || (state.video && lbVideo.videoWidth)) return;
      state.ratio = image.naturalWidth / image.naturalHeight;
      fitLightbox();
    };
    image.addEventListener('load', updateRatio);
    image.addEventListener('error', () => {
      if (!state.video) lightboxError('照片展示副本不可用');
    });
    // 换图时画面先瞬移到位：拖拽提交时放到手势前进方向的另一侧，显影时再滑回中间。
    lbVisual.style.transition = 'none';
    state.shift = swipe && dir ? dir * Math.min(160, innerWidth * .25) : 0;
    setZoom(1);
    fitLightbox();
    updateRatio();
    lbPart('.lb-title').textContent = ref.caption || description || (beat ? L.label(beat) : ref.name);
    lbPart('.lb-count').textContent = [index + 1, state.items.length].map(n => String(n).padStart(2, '0')).join(' / ');
    lbPart('.lb-nav.prev').disabled = lbPart('.lb-nav.next').disabled = state.items.length === 1;
    for (const [i, button] of [...lbStrip.children].entries()) {
      button.classList.toggle('on', i === index);
      if (i === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    lbStrip.children[index].scrollIntoView({inline: 'center', block: 'nearest', behavior: first || isReduced() ? 'auto' : 'smooth'});
    const {duration, cover} = lightboxInfo(item);
    // P0-12：只有从视频卡直接打开的第一项、且未减弱动效时才带声自动播放；
    // 翻页翻到视频只显示封面和播放钮，声音由用户点播决定。
    if (state.video) state.player = makePlayer(item, duration, cover, first && !isReduced() ? 700 : null);
    const token = state.reveal = {};
    const reveal = () => {
      if (!current() || state.reveal !== token || lightbox.classList.contains('closing')) return;
      lightbox.classList.remove('lb-pending');
      updateRatio();
      void lbVisual.offsetWidth;
      lbVisual.style.transition = '';
      if (state.shift) { state.shift = 0; setZoom(1); }
      animateLightbox(first, originRect);
      wakeLightbox();
    };
    if (known || isReduced() || !ref.preview) { reveal(); return; }
    lightbox.classList.add('lb-pending');
    const loaded = new Promise(resolve => {
      if (image.complete && image.naturalWidth) resolve();
      image.addEventListener('load', resolve, {once: true});
      image.addEventListener('error', resolve, {once: true});
    }).then(() => image.decode?.()).catch(() => {});
    Promise.race([loaded, new Promise(resolve => setTimeout(resolve, 120))]).then(reveal);
  }
  function lightboxError(message) {
    lbError.textContent = message;
    lbError.hidden = false;
  }
  function setLightboxInfo(open) {
    lightbox.classList.toggle('info-off', !open);
    lbInfo.inert = !open;
    lbInfoToggle.setAttribute('aria-expanded', String(open));
    fitLightbox();
  }
  function lightboxInfo(item) {
    const {ref, beat, description} = item;
    const video = isVideo(ref);
    const duration = next('dd', 'num', '—');
    const people = beat ? model().persons.filter(person => beat.people.includes(person.id)) : [];
    const cover = video && ref.kind === 'video' && beat && !readonly() ?
      btn('当前帧设为封面', () => saveVideoCover(item, cover), 'subtle') : null;
    if (cover) cover.disabled = true;
    const eventLink = beat && btn('在事件里打开', () => { closeLightbox(true); go(deskPath(beat.id)); }, 'subtle');
    lbInfo.replaceChildren(block('div', 'lbi-content',
      beat && p(placeName(beat), 'eyebrow'),
      h(beat ? L.label(beat) : description || ref.name, 3),
      beat && p(beat.date || '日期未填', 'lbi-date num'),
      ref.caption && p(ref.caption, 'lbi-cap'),
      beat && p(beat.story.happened || beat.story.felt || beat.story.later, 'lbi-text'),
      people.length > 0 && personChips(people),
      block('dl', 'lb-kv', next('dt', '', '类型'),
        next('dd', '', video ? (ref.kind === 'video' ? '视频 · 原生媒体' : '视频 · 附件兼容') : '照片 · 展示副本'),
        next('dt', '', '文件'), next('dd', '', ref.name || '未命名'),
        video && next('dt', '', '时长'), video && duration),
      block('div', 'lbi-actions', cover, eventLink, btn('下载原件', () => original(ref), 'subtle'))));
    return {duration, cover};
  }
  async function saveVideoCover(item, button) {
    if (readonly() || busy || lbVideo.readyState < 2 || lbVideo.seeking) return;
    const {ref, beat} = item, slot = current.slotId, time = lbVideo.currentTime;
    button.disabled = true;
    const poster = await run(async () => {
      const blob = await originalVideo(ref);
      L.assert(blob, '视频原件不可用');
      const frame = await P.captureVideoPoster(blob, {time});
      L.assert(frame, '无法从当前视频抽取封面');
      return frame;
    }, {write: true});
    button.disabled = false;
    if (!poster || current?.slotId !== slot || readonly()) return;
    if (!findBeat(model(), beat.id)?.media.some(m => m.id === ref.id && m.kind === 'video' && m.original === ref.original)) return;
    updateBeat(beat.id, x => {
      const media = x.media.find(m => m.id === ref.id);
      stagedBlobs.set(poster.hash, poster.blob);
      media.preview = poster.hash;
      media.previewType = poster.type;
    }, {structural: true});
    const updated = findBeat(model(), beat.id).media.find(m => m.id === ref.id);
    item.ref = updated;
    const faceSelector = '.mface[data-mid="' + CSS.escape(ref.id) + '"]';
    for (const face of document.querySelectorAll(faceSelector)) {
      const replacement = mediaFace(updated);
      replacement.className = face.className;
      replacement.classList.remove('is-playing', 'is-unavailable');
      face.replaceWith(replacement);
    }
    pruneVideoFaces();
    render();
    toast('已更新视频封面');
  }
  function animateLightbox(first, origin) {
    if (isReduced()) { lightbox.classList.add('anim-fade'); return; }
    void lightbox.offsetWidth;
    if (!first) { lightbox.classList.add('anim-swap'); return; }
    const mode = theme().lightbox;
    if (mode === 'iris') {
      const stage = lbStage.getBoundingClientRect();
      lbStage.style.setProperty('--ix', origin ? origin.left + origin.width / 2 - stage.left + 'px' : '50%');
      lbStage.style.setProperty('--iy', origin ? origin.top + origin.height / 2 - stage.top + 'px' : '50%');
    }
    if (mode === 'flip' && origin?.width && origin.height) {
      const frame = lbFrame.getBoundingClientRect();
      const dx = origin.left + origin.width / 2 - frame.left - frame.width / 2;
      const dy = origin.top + origin.height / 2 - frame.top - frame.height / 2;
      const scale = Math.min(origin.width / frame.width, origin.height / frame.height);
      lightboxState.animation = lbFrame.animate([
        {transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + scale + ')', opacity: .6},
        {transform: 'none', opacity: 1}
      ], {duration: 560, easing: 'cubic-bezier(.2,.9,.25,1.06)'});
    }
    lightbox.classList.add('anim-' + mode);
  }
  function makePlayer(item, infoDuration, cover, delay) {
    const {ref} = item, state = lightboxState, video = lbVideo;
    const controls = new AbortController(), {signal} = controls;
    const play = lbPart('.lp-play'), mute = lbPart('.lp-mute'), seek = lbPart('.lp-seek'), bar = lbPart('.lp-bar');
    const time = lbPart('.lp-time'), duration = lbPart('.lp-dur'), knob = lbPart('.lp-knob');
    const fill = lbPart('.lp-fill'), buffer = lbPart('.lp-buf'), tip = lbPart('.lp-tip');
    let timer, unavailable = false;
    play.disabled = mute.disabled = seek.disabled = true;
    video.muted = false;
    const refresh = () => {
      const total = hasDuration(video.duration) ? video.duration : 0;
      const current = video.currentTime || 0, fraction = total ? clamp(current / total, 0, 1) : 0;
      const buffered = total && video.buffered.length ? clamp(video.buffered.end(video.buffered.length - 1) / total, 0, 1) : 0;
      fill.style.transform = 'scaleX(' + fraction + ')';
      buffer.style.transform = 'scaleX(' + buffered + ')';
      knob.style.left = fraction * 100 + '%';
      seek.value = Math.round(fraction * 1000);
      seek.setAttribute('aria-valuetext', formatDuration(current) + ' / ' + formatDuration(total));
      time.textContent = formatDuration(current);
      duration.textContent = formatDuration(total);
      infoDuration.textContent = hasDuration(video.duration) ? formatDuration(total) : '—';
      seek.disabled = unavailable || !total;
      mute.setAttribute('aria-pressed', String(video.muted));
      mute.classList.toggle('off', video.muted);
      lightbox.classList.toggle('playing', !video.paused && !video.ended);
      play.setAttribute('aria-label', video.paused || video.ended ? '播放' : '暂停');
      if (cover && (unavailable || video.readyState < 2 || video.seeking)) cover.disabled = true;
      else if (cover && !busy) cover.disabled = false;
    };
    const fail = () => {
      if (signal.aborted || unavailable) return;
      unavailable = true;
      play.disabled = mute.disabled = true;
      lightboxError('视频 · 此浏览器无法预览');
      refresh();
    };
    const start = () => {
      if (signal.aborted || unavailable || play.disabled || lightbox.classList.contains('closing')) return;
      video.play().catch(() => { if (!signal.aborted) refresh(); });
    };
    const toggle = () => {
      clearTimeout(timer);
      if (video.paused || video.ended) start();
      else video.pause();
    };
    for (const type of ['loadeddata', 'durationchange', 'timeupdate', 'progress', 'play', 'pause', 'ended', 'volumechange', 'seeking', 'seeked']) {
      video.addEventListener(type, refresh, {signal});
    }
    video.addEventListener('loadedmetadata', () => {
      if (!video.videoWidth || !video.videoHeight) { fail(); return; }
      state.ratio = video.videoWidth / video.videoHeight;
      mediaRatios.set('v:' + ref.original, state.ratio);
      if (hasDuration(video.duration)) rememberVideoDuration(ref, video.duration);
      fitLightbox();
      refresh();
    }, {signal});
    video.addEventListener('error', fail, {signal});
    play.addEventListener('click', toggle, {signal});
    mute.addEventListener('click', () => { video.muted = !video.muted; }, {signal});
    seek.addEventListener('input', () => { if (video.duration > 0) video.currentTime = video.duration * Number(seek.value) / 1000; }, {signal});
    bar.addEventListener('pointermove', e => {
      const rect = bar.getBoundingClientRect();
      const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      tip.style.left = ratio * 100 + '%';
      tip.textContent = formatDuration(ratio * (hasDuration(video.duration) ? video.duration : 0));
    }, {signal});
    refresh();
    videoURL(ref).then(url => {
      if (signal.aborted || lightbox.classList.contains('closing')) return;
      if (!url) { fail(); return; }
      video.src = url;
      play.disabled = mute.disabled = false;
      if (delay !== null) timer = setTimeout(start, delay);
    }).catch(fail);
    return {toggle, toggleMute() {
      if (!mute.disabled) video.muted = !video.muted;
    }, seekBy(seconds) {
      if (unavailable || !hasDuration(video.duration) || !video.duration) return;
      video.currentTime = clamp(video.currentTime + seconds, 0, video.duration);
    }, fullscreen() {
      if (unavailable || play.disabled) return;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      else video.requestFullscreen?.().catch(() => {});
    }, destroy() {
      clearTimeout(timer);
      controls.abort();
      if (document.fullscreenElement === video) document.exitFullscreen?.().catch(() => {});
      clearVideo(video);
    }};
  }
  function clearLightbox() {
    const state = lightboxState;
    if (!state) return;
    lightboxState = null;
    clearTimeout(state.idleTimer);
    clearTimeout(state.closeTimer);
    state.player?.destroy();
    state.animation?.cancel();
    stopHoverPreview();
    lbPart('.lb-img').removeAttribute('src');
    lbVisual.style.transition = '';
    lbStrip.replaceChildren();
    lbInfo.replaceChildren();
    lbNotice.classList.remove('show');
    pruneVideoFaces();
    lightbox.className = 'lb';
    document.body.classList.remove('lb-open');
  }
  function findThumbForMedia(mid) {
    if (!mid) return null;
    const face = document.querySelector(
      '.memorial-gallery .mface[data-mid="' + CSS.escape(mid) + '"], ' +
      '.media-edit .mface[data-mid="' + CSS.escape(mid) + '"], ' +
      '.media-gallery .mface[data-mid="' + CSS.escape(mid) + '"], ' +
      '.inbox-thumbs .mface[data-mid="' + CSS.escape(mid) + '"]'
    );
    return face?.closest('button') || face || null;
  }
  function closeLightbox(immediate = false) {
    if (!lightbox.open) return;
    const state = lightboxState;
    const currentMid = state?.items[state.index]?.ref?.id || '';
    const finish = focusEl => {
      M?.popLayer('lightbox');
      lightbox.classList.remove('lb-chrome-hidden');
      clearLightbox();
      lightbox.close();
      if (focusEl?.isConnected && typeof focusEl.focus === 'function') focusEl.focus({preventScroll: true});
    };
    if (immediate || isReduced() || !state) { finish(findThumbForMedia(currentMid)); return; }
    if (lightbox.classList.contains('closing')) return;
    lightbox.classList.add('closing');
    lbVideo.pause();
    // P1-30：关闭时把当前项飞回墙上的对应缩略图（若不在视口先瞬时滚过去），A 主题末帧带上相纸倾角。
    const thumb = findThumbForMedia(currentMid);
    if (thumb) {
      const r0 = thumb.getBoundingClientRect();
      if (r0.bottom < 0 || r0.top > innerHeight || r0.right < 0 || r0.left > innerWidth) {
        thumb.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
      }
      const tr = thumb.getBoundingClientRect();
      const fr = lbFrame.getBoundingClientRect();
      if (tr.width > 8 && tr.height > 8 && fr.width > 8 && fr.height > 8 && typeof lbFrame.animate === 'function') {
        const dx = tr.left + tr.width / 2 - (fr.left + fr.width / 2);
        const dy = tr.top + tr.height / 2 - (fr.top + fr.height / 2);
        const sx = tr.width / fr.width, sy = tr.height / fr.height;
        const tiltDeg = (document.documentElement.dataset.theme === 'a' || document.documentElement.dataset.theme === 'd') ?
          (getComputedStyle(thumb.closest('.memory-frame') || thumb).getPropertyValue('--tilt').trim() || '0deg') : '0deg';
        state.animation?.cancel();
        state.animation = lbFrame.animate([
          {transform: 'none', opacity: 1},
          {transform: 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ') rotate(' + tiltDeg + ')', opacity: .25}
        ], {duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards'});
        state.closeTimer = setTimeout(() => finish(thumb), 320);
        return;
      }
    }
    state.closeTimer = setTimeout(() => finish(thumb), 280);
  }
  function bindLightbox() {
    lightbox.addEventListener('close', () => visual?.change?.()); // P0-8：灯箱关闭后恢复时间线波浪。
    const step = (direction, swipe = false) => {
      if (!lightboxState) return;
      const {index, items} = lightboxState;
      showLightboxItem((index + direction + items.length) % items.length, false, null, direction, swipe);
    };
    lbPart('.lightbox-close').addEventListener('click', () => closeLightbox());
    lbPart('.lb-nav.prev').addEventListener('click', () => step(-1));
    lbPart('.lb-nav.next').addEventListener('click', () => step(1));
    lbInfoToggle.addEventListener('click', () => setLightboxInfo(lbInfo.inert));
    lbInfo.addEventListener('click', e => {
      if (e.target.closest('a.person-chip') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) closeLightbox(true);
    });
    lbPart('.lb-zoom').addEventListener('click', e => {
      const action = e.target.dataset.z;
      if (action === 'fit') setZoom(1);
      else if (action) zoomBy(action === 'in' ? 1.4 : 1 / 1.4);
    });
    lightbox.addEventListener('click', e => {
      if (e.target === lightbox || e.target.classList.contains('lb-bg')) closeLightbox();
    });
    lightbox.addEventListener('cancel', e => {
      e.preventDefault();
      // 放大查看时第一次 Esc 先复位缩放，再按一次才关闭。
      if (lightboxState?.z > 1) { setZoom(1); wakeLightbox(); return; }
      closeLightbox();
    });
    lightbox.addEventListener('close', () => { if (!lightbox.open) clearLightbox(); });
    for (const type of ['pointermove', 'pointerdown', 'focusin']) lightbox.addEventListener(type, wakeLightbox);
    lightbox.addEventListener('keydown', e => {
      const state = lightboxState;
      if (!state || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      wakeLightbox();
      const key = e.key.toLowerCase();
      if ((key === 'arrowleft' || key === 'arrowright') && e.shiftKey && state.player) {
        state.player.seekBy(key === 'arrowleft' ? -5 : 5);
      } else if (key === 'arrowleft' || key === 'arrowright') {
        if (e.target.matches('.lp-seek')) return;
        step(key === 'arrowleft' ? -1 : 1);
      } else if (key === 'm' && state.player) state.player.toggleMute();
      else if (key === 'f' && state.player) state.player.fullscreen();
      else if (!state.video && ['+', '=', '-', '−', '0'].includes(key)) {
        if (key === '0') setZoom(1);
        else zoomBy(key === '+' || key === '=' ? 1.4 : 1 / 1.4);
      } else if (key === 'i') setLightboxInfo(lbInfo.inert);
      else if (key === ' ' && state.player && !e.target.matches('input')) state.player.toggle();
      else return;
      e.preventDefault();
    });
    lbStage.addEventListener('wheel', e => {
      if (!lightboxState || lightboxState.video || e.target.closest('.lb-player') || !e.deltaY) return;
      e.preventDefault();
      wakeLightbox();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
    }, {passive: false});
    lbFrame.addEventListener('dblclick', e => {
      if (!lightboxState || lightboxState.video) return;
      if (lightboxState.z > 1) setZoom(1);
      else zoomAt(2, e.clientX, e.clientY);
    });
    // P1-30：支持双指捏合缩放和未放大时下滑关闭。
    const activePointers = new Map();
    let pinch = null;
    lbFrame.addEventListener('pointerdown', e => {
      const state = lightboxState;
      if (!state) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      lbFrame.setPointerCapture(e.pointerId);
      if (activePointers.size === 2 && !state.video) {
        const [a, b] = [...activePointers.values()];
        pinch = {dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)), z: state.z};
        state.drag = null;
        lightbox.classList.add('dragging');
        return;
      }
      if (!e.isPrimary) return;
      state.drag = {id: e.pointerId, x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, axis: ''};
      lightbox.classList.add('dragging');
    });
    lbFrame.addEventListener('pointermove', e => {
      const state = lightboxState;
      if (!state) return;
      if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if (pinch && activePointers.size === 2 && !state.video) {
        const [a, b] = [...activePointers.values()];
        const dist = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y));
        const targetZ = clamp(pinch.z * (dist / pinch.dist), 1, 5);
        zoomAt(targetZ / state.z, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      const drag = state.drag;
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (state.z > 1) { setZoom(state.z, drag.tx + dx, drag.ty + dy); return; }
      if (!drag.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        drag.axis = dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15 ? 'y' : 'x';
      }
      if (drag.axis === 'y') {
        const down = Math.max(0, dy);
        const scale = Math.max(.78, 1 - down / 600);
        lbVisual.style.transform = 'translate3d(0,' + down + 'px,0) scale(' + scale.toFixed(3) + ')';
        lbPart('.lb-bg').style.opacity = String(Math.max(.25, 1 - down / 340));
      } else {
        lbVisual.style.transform = 'translate3d(' + dx + 'px,0,0) rotate(' + dx * .01 + 'deg)';
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) lbFrame.addEventListener(type, e => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) pinch = null;
      const state = lightboxState, drag = state?.drag;
      if (drag?.id !== e.pointerId) return;
      state.drag = null;
      lightbox.classList.remove('dragging');
      lbPart('.lb-bg').style.removeProperty('opacity');
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (e.type === 'pointerup' && state.z === 1 && drag.axis === 'y' && dy > 90) {
        closeLightbox();
        return;
      }
      // P0-11：往左拖 = 看下一张，新图从右侧递入；往右拖 = 上一张，从左侧递入。
      // 翻页时由 showLightboxItem 接管画面位置，不再从拖拽终点回弹到中间（那会让新图从反方向进来）。
      const swipe = e.type === 'pointerup' && state.z === 1 && drag.axis !== 'y' && state.items.length > 1 &&
        Math.abs(dx) > Math.max(60, Math.abs(dy));
      if (swipe) step(dx < 0 ? 1 : -1, true);
      else setZoom(state.z, state.tx, state.ty);
      if (e.type === 'pointerup' && state.video && Math.hypot(dx, dy) < 5) state.player?.toggle();
      else if (e.type === 'pointerup' && !state.video && isMobileView() && Math.hypot(dx, dy) < 6 && !swipe) {
        lightbox.classList.toggle('lb-chrome-hidden');
      }
      wakeLightbox();
    });
    new ResizeObserver(fitLightbox).observe(lbStage);
  }
  function avatar(person, cls = '', load = mediaBlob) {
    const ref = L.visibleMedia(person.avatar ? [person.avatar] : [], privacy)[0];
    return block('span', 'avatar ' + cls, ref ? photo(ref, '', load) : next('span', '', Array.from(person.name)[0] || '人'));
  }
  function personChips(people) {
    return block('div', 'chips', ...people.map(person => {
      const a = link('', 'person/' + person.id, 'chip person-chip');
      a.append(avatar(person, 'mini'), next('span', '', person.name));
      a.addEventListener('click', closeOverlay);
      return a;
    }));
  }
  function previewHeaderActions(id, zoom = '', label = '在事件里编辑', nav = null) {
    const edit = link(readonly() ? '在事件里打开' : label, deskPath(id, zoom), 'button primary sheet-edit-btn');
    edit.addEventListener('click', () => {
      if (isMobileView() && id && id !== 'inbox') {
        mobileDeskEditing = true;
        mobileInspOpen = false;
        M?.pushLayer('desk-edit', () => { mobileDeskEditing = false; mobileInspOpen = false; render(true); });
      }
      closeOverlay();
    });
    let pager = null;
    if (nav && nav.total > 1) {
      const prevBtn = btn('‹ 上一个', () => nav.prev?.(), 'subtle bs-nav', nav.prevTitle ? '上一个：' + nav.prevTitle + (isMobileView() ? '' : ' · ← / 滚轮') : '已是第一个');
      const nextBtn = btn('下一个 ›', () => nav.next?.(), 'subtle bs-nav', nav.nextTitle ? '下一个：' + nav.nextTitle + (isMobileView() ? '' : ' · → / 滚轮') : '已是最后一个');
      prevBtn.disabled = !nav.prev;
      nextBtn.disabled = !nav.next;
      pager = block('div', 'bs-pager', prevBtn,
        next('span', 'bs-pager-pos num', (nav.index + 1) + ' / ' + nav.total), nextBtn);
    }
    return [pager, edit];
  }
  function preview(beat, {list = null, backAct = null, dir = 0} = {}) {
    const d = model();
    const sequence = (list && list.length > 0 ? [...list] : d.beats.filter(b => beat.actId ? !!b.actId : !b.actId)).sort(L.beatDate);
    const idx = sequence.findIndex(b => b.id === beat.id);
    const prevBeat = idx > 0 ? sequence[idx - 1] : null;
    const nextBeat = idx >= 0 && idx < sequence.length - 1 ? sequence[idx + 1] : null;
    const nav = idx >= 0 ? {
      index: idx, total: sequence.length,
      prevTitle: prevBeat ? L.label(prevBeat) : '',
      nextTitle: nextBeat ? L.label(nextBeat) : '',
      prev: prevBeat ? () => preview(prevBeat, {list: sequence, backAct, dir: -1}) : null,
      next: nextBeat ? () => preview(nextBeat, {list: sequence, backAct, dir: 1}) : null
    } : null;
    const heading = L.label(beat);
    const story = [['经过', beat.story.happened], ['当时', beat.story.felt], ['回看', beat.story.later]];
    const dupHappened = !!beat.story.happened.trim() && beat.story.happened.trim() === heading.trim();
    const visibleStory = story.map(([label, value], index) => ({label, value: value.trim(), index}))
      .filter(({value, index}) => value && !(index === 0 && dupHappened));
    const mediaCount = beatMedia(beat).length;
    const textChars = visibleStory.reduce((sum, item) => sum + item.value.length, 0);
    const compactA1 = mediaCount > 1 && textChars <= 140 && visibleStory.length <= 2;
    const {cover, more, attachments, items} = mediaGallery(beat, {compactA1});
    const people = beat.people.map(id => d.persons.find(person => person.id === id)).filter(Boolean);
    const numbers = theme().storyNum;
    const backBtn = backAct && btn('‹ ' + chapterName(backAct.chapter) + ' · ' + L.label(backAct.act),
      () => previewAct(backAct.act, backAct.beats, backAct.chapter, -1), 'bs-back subtle');
    const promptBar = compactA1 && visibleStory.length === 0 && !readonly()
      ? block('div', 'bs-a1-note',
          next('span', '', '仅记录了一句话，随时可补写「当时怎么想 / 后来怎么看」。'),
          btn('补写感受 →', () => {
            if (isMobileView()) {
              mobileDeskEditing = true;
              mobileInspOpen = false;
              M?.pushLayer('desk-edit', () => { mobileDeskEditing = false; mobileInspOpen = false; render(true); });
            }
            closeSheet(true);
            go(deskPath(beat.id, beat.id));
          }, 'subtle tiny'))
      : null;
    const textCol = block('div', 'bs-text' + (compactA1 ? ' is-a1' : ''),
      ...visibleStory.map(({label, value, index}) =>
        block('section', 'bs-story',
          block('h3', '', numbers[index] && next('span', 'num', numbers[index]), label), p(value))),
      people.length > 0 && personChips(people),
      compactA1 && more,
      promptBar);
    const grid = block('div', 'bs-grid' + (cover ? '' : ' solo') + (compactA1 ? ' is-a1' : ''), cover, textCol);
    const placeBadge = beat.place ? block('span', 'badge bs-place-badge', next('i', 'ico-pin'), beat.place) : null;
    const featuredBadge = beat.featured ? next('span', 'badge bs-featured-badge', '★ 精选') : null;
    const photoBadge = items.length > 1
      ? (privacy
          ? next('span', 'badge bs-photo-count', items.length + ' 张影像')
          : btn(items.length + ' 张影像', () => openLightbox(items, 0), 'badge bs-photo-count', '点击打开全屏灯箱翻看'))
      : null;
    const body = block('div', 'preview-content',
      block('header', 'bs-head', backBtn, p(placeName(beat) + ' · ' + (beat.date || '日期未填'), 'eyebrow'), h(heading, 1),
        block('div', 'chips', placeBadge, featuredBadge, photoBadge, ...beat.tags.map(badge))),
      grid, !compactA1 && more, attachments);
    openSheet('瞬间 · ' + heading, body, {dir, nav, actions: previewHeaderActions(beat.id, '', '在事件里编辑', nav)});
  }

  let pasteSeq = 0;
  function clipboardMediaFiles(e, {allowVideo = false} = {}) {
    const cd = e.clipboardData;
    if (!cd) return [];
    const raw = [];
    if (cd.items && cd.items.length > 0) {
      for (const item of cd.items) {
        if (item.kind !== 'file') continue;
        const f = item.getAsFile();
        if (f) raw.push(f);
      }
    }
    if (raw.length === 0 && cd.files && cd.files.length > 0) {
      for (const f of cd.files) raw.push(f);
    }
    const stamp = () => {
      const d = new Date();
      const p2 = n => String(n).padStart(2, '0');
      return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    };
    const accepted = [];
    for (const file of raw) {
      const isImg = file.type.startsWith('image/');
      const isVid = allowVideo && file.type.startsWith('video/');
      if (!isImg && !isVid) continue;
      if (!file.name || /^image\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        pasteSeq++;
        const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        accepted.push(new File([file], '粘贴照片-' + stamp() + '-' + pasteSeq + '.' + ext, {type: file.type || 'image/png'}));
      } else {
        accepted.push(file);
      }
    }
    return accepted;
  }
  function captureFields(destination = null, floating = false) {
    const mob = isMobileView();
    const area = field('想记下什么？', capture.text, draftText,
      {area: true, rows: floating ? 3 : 4, placeholder: mob ? '写一句话，或点下方选图记下此刻…' : '一句话，或直接拖入 / Ctrl+V 粘贴照片…', disabled: readonly()});
    const upload = fileInput(true, 'image/*');
    upload.hidden = true;
    upload.setAttribute('aria-label', '添加照片');
    const list = next('div', 'capture-files');
    let thumbUrls = [];
    function revokeThumbs() {
      for (const u of thumbUrls) URL.revokeObjectURL(u);
      thumbUrls = [];
    }
    function paintFiles() {
      revokeThumbs();
      list.replaceChildren(...capture.files.map((file, i) => {
        const url = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
        if (url) thumbUrls.push(url);
        const thumb = url ? next('img', 'cf-thumb') : null;
        if (thumb) { thumb.src = url; thumb.alt = file.name || '照片'; }
        const removeBtn = btn('×', () => {
          if (busy) return;
          capture.files.splice(i, 1);
          capture.op = null;
          paintFiles();
          syncCaptureDraft();
        }, 'tiny cf-rm');
        removeBtn.setAttribute('aria-label', '移除照片 ' + (file.name || (i + 1)));
        return block('span', 'capture-file-item', thumb, next('span', 'cf-name', file.name || ('照片 ' + (i + 1))), removeBtn);
      }));
      syncCaptureDraft();
    }
    function appendCaptureFiles(files, source = 'add') {
      if (busy || readonly()) return;
      const imgs = [...files].filter(f => f && f.type.startsWith('image/'));
      if (imgs.length === 0) {
        if (files.length > 0) toast('这里只支持添加照片文件', true);
        return;
      }
      const sig = f => [f.name || '', f.size || 0, f.lastModified || 0, f.type || ''].join('|');
      const existing = new Set(capture.files.map(sig));
      const fresh = [];
      let dupes = 0;
      for (const f of imgs) {
        const key = sig(f);
        if (existing.has(key)) { dupes++; continue; }
        existing.add(key);
        fresh.push(f);
      }
      if (fresh.length) {
        capture.files.push(...fresh);
        capture.op = null;
        paintFiles();
      }
      if (dupes && fresh.length) toast('已添加 ' + fresh.length + ' 张，跳过 ' + dupes + ' 张重复照片');
      else if (dupes) toast('已跳过 ' + dupes + ' 张重复照片');
      else if (source === 'paste') toast('已粘贴 ' + fresh.length + ' 张照片');
    }
    paintFiles();
    upload.onchange = () => {
      if (upload.files && upload.files.length > 0) appendCaptureFiles(upload.files, 'pick');
      upload.value = '';
    };
    const drop = btn('', () => upload.click(), 'capture-dropzone');
    drop.disabled = readonly();
    const dropIcon = next('span', 'cd-icon', '↑');
    dropIcon.setAttribute('aria-hidden', 'true');
    drop.append(dropIcon, block('span', 'cd-copy',
      next('strong', '', mob ? '点击选择照片或拍照' : '点击选择、拖入照片，或 Ctrl+V 粘贴'),
      next('span', '', mob ? '支持一次选多张照片，自动存进收件箱' : '支持一次放入多张照片，自动带进收件箱')));
    const submit = btn('记下', () => submitCapture(destination), 'primary');
    submit.disabled = readonly();
    const textarea = area.querySelector('textarea');
    if (floating) textarea.dataset.key = 'quick-capture';
    textarea.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit.click(); }
    });
    const actions = block('div', 'actions', upload, floating && !mob && next('kbd', '', 'Ctrl+Enter'), submit);
    if (!floating) actions.append(btn('清空草稿', () => {
      if (busy || !confirm('清空这条尚未保存的草稿？')) return;
      draftText('');
      capture.files = [];
      capture.op = null;
      failed = '';
      pending = null;
      paintFiles();
      closeOverlay();
      render();
    }, 'subtle'));
    const progressBar = block('div', 'media-upload-progress capture-upload-progress',
      block('div', 'mup-head', next('span', 'mup-label', ''), next('span', 'mup-pct num', '0%')),
      block('div', 'mup-track', next('i', 'mup-fill')));
    progressBar.setAttribute('role', 'progressbar');
    progressBar.setAttribute('aria-valuemin', '0');
    progressBar.setAttribute('aria-valuemax', '100');
    progressBar.hidden = true;
    const wrap = block('div', floating ? 'capture-fields' : 'capture-full', area, drop, progressBar, list, actions);
    wrap._addPastedImages = files => appendCaptureFiles(files, 'paste');
    wrap._cleanupThumbs = revokeThumbs;
    for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) wrap.addEventListener(type, e => {
      if (readonly() || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      if (type === 'dragleave' && wrap.contains(e.relatedTarget)) return;
      const over = type === 'dragenter' || type === 'dragover';
      drop.classList.toggle('over', over);
      wrap.classList.toggle('is-dragover', over);
      if (type === 'dragover') e.dataTransfer.dropEffect = 'copy';
      if (type === 'drop') appendCaptureFiles(e.dataTransfer.files, 'drop');
    });
    wrap.addEventListener('paste', e => {
      if (e.defaultPrevented || readonly() || busy) return;
      const pasted = clipboardMediaFiles(e, {allowVideo: false});
      if (pasted.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      appendCaptureFiles(pasted, 'paste');
    });
    return wrap;
  }
  function floatingCapture(total) {
    const panel = next('section', 'capture-panel');
    panel.id = 'capture-panel';
    panel.inert = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '记一笔');
    const fab = btn('', () => {
      if (panel.inert) openCapture();
      else closeFloatingCapture(true);
    }, 'capture-fab' + (capture.text.trim() || capture.files.length ? ' has-draft' : ''), '记一笔 · N');
    fab.setAttribute('aria-haspopup', 'dialog');
    fab.setAttribute('aria-controls', panel.id);
    fab.setAttribute('aria-expanded', 'false');
    const plus = next('span', 'fab-plus', '＋');
    plus.setAttribute('aria-hidden', 'true');
    const count = next('span', 'fab-count num', total);
    count.setAttribute('aria-label', '收件箱 ' + total + ' 条');
    fab.append(plus, next('span', '', '记一笔'), count);
    return block('aside', 'floating-capture', fab, panel);
  }
  function showFloatingCapture(wrap, focus = true) {
    const panel = wrap.querySelector('.capture-panel');
    if (panel.inert) {
      panel.replaceChildren(block('header', '', h('记一笔', 2), p('先放进收件箱，之后再归位', 'muted')),
        captureFields(null, true));
      panel.inert = false;
      wrap.classList.add('open');
      wrap.querySelector('.capture-fab').setAttribute('aria-expanded', 'true');
    }
    if (focus) panel.querySelector('textarea')?.focus({preventScroll: true});
  }
  function closeFloatingCapture(focus = false) {
    const wrap = app.querySelector('.floating-capture.open');
    if (!wrap) return;
    const fab = wrap.querySelector('.capture-fab');
    if (focus || wrap.contains(document.activeElement)) fab.focus({preventScroll: true});
    wrap.querySelector('.capture-panel').inert = true;
    fab.setAttribute('aria-expanded', 'false');
    wrap.classList.remove('open');
  }
  function openCapture(destination = null) {
    if (!destination && tideBot && !readonly()) {
      tideBot.open();
      return;
    }
    const wrap = !destination && !isMobileView() && app.querySelector('.floating-capture');
    if (wrap) { showFloatingCapture(wrap); return; }
    const fields = captureFields(destination);
    if (isMobileView()) {
      fields.prepend(p('随手写两句或选图先存收件箱；后续接入内置汐迹 Agent 后将支持一键整理与陪伴记录。', 'capture-agent-hint'));
    }
    const dialog = openPanel(destination ? '记到 ' + L.label(L.node(model(), destination)) : '记一笔',
      fields, {cls: 'capture-dialog', onSave: () => fields.querySelector('.actions .primary')?.click()});
    M?.pushLayer('capture', () => { if (dialog.open) dialog.close(); });
    // 记一笔的文字与照片保存在 capture 草稿里（文字另存本机），关掉不会丢，只提示一句让人放心。
    dialog.addEventListener('close', () => {
      M?.popLayer('capture');
      if (current && (capture.text.trim() || capture.files.length)) toast('草稿已保留，下次打开「记一笔」接着写');
    });
    dialog.querySelector('textarea')?.focus();
  }
  function paintCaptureProgress(state) {
    const bars = document.querySelectorAll('.capture-upload-progress');
    for (const bar of bars) {
      if (!state) { bar.hidden = true; continue; }
      bar.hidden = false;
      bar.classList.toggle('is-done', !!state.done);
      bar.setAttribute('aria-valuenow', String(Math.round(state.pct)));
      bar.querySelector('.mup-label').textContent = state.label;
      bar.querySelector('.mup-pct').textContent = Math.round(state.pct) + '%';
      bar.querySelector('.mup-fill').style.width = clamp(state.pct, 4, 100).toFixed(1) + '%';
    }
  }
  async function submitCapture(destination, source = 'quick', suppliedText) {
    return run(async () => {
      const text = suppliedText ?? capture.text;
      const files = suppliedText === undefined ? [...capture.files] : [];
      L.assert(text.trim() || files.length, '写一句话，或加一张照片');
      const before = working;
      const draft = L.copy(model());
      const key = destination || 'inbox';
      const previous = source === 'quick' && capture.op;
      const sameAttempt = previous?.text === text && previous.destination === destination &&
        previous.base === current.id && previous.dirty === dirty;
      const b = sameAttempt ? L.copy(previous.beat) : L.beat(text, null, null, source);
      if (source === 'agent') b.sourceText = text;
      const blobs = new Map(stagedBlobs);
      let op = sameAttempt ? previous.op : operation(source === 'agent' ? '保存讲述原话' : '记一笔', {notes: repairNotes});
      let dupCount = 0;
      let creepTimer = 0;
      try {
        if (sameAttempt) for (const [hash, blob] of previous.blobs) blobs.set(hash, blob);
        else {
          if (destination) L.move(draft, b, key);
          else b.order = L.nextOrder(draft, key);
          const seenHashes = new Set(b.media.map(m => m.original));
          const total = files.length;
          for (let i = 0; i < total; i++) {
            const file = files[i];
            const basePct = (i / total) * 88;
            const capPct = ((i + .85) / total) * 88;
            let pct = Math.max(8, basePct + 8 / total);
            paintCaptureProgress({pct, done: false, label: '正在处理照片 ' + (i + 1) + ' / ' + total + ' · ' + (file.name || '照片')});
            clearInterval(creepTimer);
            creepTimer = setInterval(() => {
              if (pct < capPct) {
                pct = Math.min(capPct, pct + Math.max(1.5, (capPct - pct) * .22));
                paintCaptureProgress({pct, done: false, label: '正在处理照片 ' + (i + 1) + ' / ' + total + ' · ' + (file.name || '照片')});
              }
            }, 70);
            const staged = await P.processFile(file);
            clearInterval(creepTimer);
            if (seenHashes.has(staged.ref.original)) {
              dupCount++;
            } else {
              seenHashes.add(staged.ref.original);
              b.media.push(staged.ref);
              for (const [hash, blob] of staged.blobs) blobs.set(hash, blob);
            }
            paintCaptureProgress({
              pct: ((i + 1) / total) * 90,
              done: false,
              label: i === total - 1 ? '正在写入档案…' : '已处理 ' + (i + 1) + ' / ' + total + ' 张照片…'
            });
          }
          if (files.length && (!b.date || !b.place) && E?.parseMany) {
            const exif = await E.parseMany(files).catch(() => null);
            if (exif?.date && !b.date && L.dateValid(exif.date)) b.date = exif.date;
            if (exif?.place && !b.place) b.place = exif.place;
          }
          if (source === 'quick') capture.op = {text, destination, base: current.id, dirty, beat: L.copy(b), blobs, op};
        }
        draft.beats.push(b);
        const archive = await persist(store, current, draft, blobs, op);
        if (files.length) paintCaptureProgress({pct: 100, done: true, label: '处理完成'});
        if (source === 'quick') {
          draftText('');
          capture = {text: '', files: []};
        }
        adopt(archive, {reset: false});
        announce();
        closeOverlay();
        render();
        const dupNote = dupCount ? '（已自动跳过 ' + dupCount + ' 张重复照片）' : '';
        toast((destination ? '已记到 ' + L.label(L.node(model(), destination)) : '记下了 · 在收件箱') +
          dupNote + (before ? '，工作台修改也已保存' : ''));
        return b.id;
      } finally {
        clearInterval(creepTimer);
        paintCaptureProgress(null);
      }
    }, {write: true});
  }

  function brandMark() {
    const a = link('', '', 'wordmark');
    a.setAttribute('aria-label', '汐迹 Tidetrace');
    a.append(next('span', 'wm-cn', '汐迹'), next('span', 'wm-en', 'Tidetrace'));
    return a;
  }
  function header() {
    const hide = btn('', togglePrivacy, 'subtle privacy-button', '照片隐私 · P');
    const eye = next('i', 'privacy-eye');
    eye.setAttribute('aria-hidden', 'true');
    hide.append(eye, next('span', '', privacy ? '显示照片' : '隐藏照片'));
    hide.classList.toggle('photos-hidden', privacy);
    const statusLink = link('', 'archive', 'status-link');
    statusLink.append(status());
    return block('header', 'masthead',
      brandMark(),
      block('div', 'mast-actions',
        data?.meta.fictional && next('span', 'badge demo-badge', '虚构示例'),
        data?.meta.fictional && !readonly() && btn('进入我的时间线', () => newArchive(), 'demo-enter-btn', '新建空白档案，开启属于你的时间线'),
        statusLink, hide));
  }
  function togglePrivacy() {
    if (busy) return;
    privacy = !privacy;
    writePref('lifeline.ui.photoPrivacy', privacy ? 'hidden' : 'shown');
    if (lightbox.open || !sheet.inert || overlay.firstChild) closeOverlay();
    render();
  }
  function nav(view, total = L.children(model(), 'inbox').length) {
    const routes = [['时间线', ''], ['事件', 'desk'], ['人物', 'people'], ['星图', 'starmap'], ['纪念馆', 'memorial'], ['档案', 'archive']];
    const nav = block('nav', '', block('ol', '', ...routes.map(([name, route], index) => {
      const path = route === 'desk' ? deskPath(selected, zoom) : route;
      const a = link('', path, 'nav-item');
      if (view === route) a.setAttribute('aria-current', 'page');
      a.setAttribute('aria-label', name + (route === 'desk' && total ? '，收件箱 ' + total : ''));
      a.append(next('span', 'nav-num', '0' + (index + 1)),
        next('span', 'nav-label', name));
      if (route === 'desk' && total) {
        const dot = next('span', 'inbox-unread');
        dot.setAttribute('aria-hidden', 'true');
        a.append(dot);
      }
      return block('li', '', a);
    })));
    const glow = next('i', 'rail-glow');
    glow.setAttribute('aria-hidden', 'true');
    nav.append(glow);
    nav.id = 'side-nav';
    nav.setAttribute('aria-label', '主导航');
    return nav;
  }
  function positionNav() {
    const nav = app.querySelector('#side-nav');
    const current = nav?.querySelector('[aria-current="page"]');
    if (!current) { previousRailTop = undefined; return; }
    const glow = nav.querySelector('.rail-glow');
    const top = current.offsetTop;
    const from = isReduced() ? top : previousRailTop ?? top;
    glow.style.transform = 'translateY(' + from + 'px)';
    glow.classList.add('positioned');
    previousRailTop = top;
    if (from !== top) {
      // 提交起点样式，再让新建的滑块过渡到当前项。
      void glow.offsetWidth;
      requestAnimationFrame(() => { glow.style.transform = 'translateY(' + top + 'px)'; });
    }
  }
  function mobileSeg(options, activeValue, onSelect) {
    const wrap = next('div', 'm-seg');
    wrap.setAttribute('role', 'tablist');
    for (const [val, label] of options) {
      const b = next('button', 'm-seg-btn' + (val === activeValue ? ' active' : ''), label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(val === activeValue));
      b.addEventListener('click', () => { if (val !== activeValue) onSelect(val); });
      wrap.append(b);
    }
    return wrap;
  }
  function mobileDemoStrip(view = '') {
    if (!data?.meta.fictional || readonly() || view === 'starmap') return null;
    return block('div', 'm-demo-strip',
      next('span', '', '虚构示例 · 可自由体验'),
      btn('进入我的时间线 →', () => newArchive(), 'm-demo-go', '新建空白档案，开启属于你的时间线'));
  }
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const roman = n => ROMAN[n - 1] || String(n);
  const M_CAT_COLORS = {亲人: '#f4c27a', 同学: '#e9dc8e', 朋友: '#f0b98f', TA: '#ff9eb5', 良师: '#b9a6f2', 老师: '#b9a6f2', 毛孩子: '#9fdcc0', 同事: '#9fc6ff', 邻居: '#c9e6a0'};
  const mobileCatColor = cat => starCategoryColor(cat) || M_CAT_COLORS[cat] || '#f1cf98';
  function mobileTopBar(view, {deskItem = null, onDeskBack = null, onToggleInsp = null} = {}) {
    const [route = '', id = ''] = pathParts();
    const icons = M?.ICONS;
    const left = next('div', 'm-top-left');
    const center = next('div', 'm-top-center');
    const right = next('div', 'm-top-right');

    if (view === 'desk' && mobileDeskEditing && deskItem) {
      left.append(btn('‹ 返回', () => { onDeskBack?.(); }, 'm-text-btn'));
      center.append(next('h2', 'm-top-title', L.label(deskItem)));
      if (onToggleInsp) {
        const inspBtn = btn(mobileInspOpen ? '收起' : '归属与笺注', onToggleInsp, 'm-text-btn m-insp-btn');
        right.append(inspBtn);
      }
      if (!readonly() && store !== browser) {
        right.append(btn('保存', save, 'm-text-btn'));
      }
    } else if (route === 'person') {
      left.append(btn('‹ 名录', () => go('people'), 'm-text-btn'));
      const person = model()?.persons?.find(x => x.id === id);
      center.append(next('h2', 'm-top-title', person ? person.name : '人物'));
    } else if (route === 'act') {
      left.append(btn('‹ 时光', () => go(''), 'm-text-btn'));
      const act = model()?.acts?.find(x => x.id === id);
      center.append(next('h2', 'm-top-title', act ? L.label(act) : '幕阅读'));
    } else if (route === 'draft') {
      left.append(btn('‹ 事件', () => go(deskPath(id || 'inbox', '')), 'm-text-btn'));
      center.append(next('h2', 'm-top-title', '草稿审核'));
    } else if (route === 'archive' && id === 'backups') {
      left.append(btn('‹ 档案', () => go('archive'), 'm-text-btn'));
      center.append(next('h2', 'm-top-title', '历史版本'));
    } else if (route === 'archive' && id === 'agent') {
      left.append(btn('‹ 档案', () => go('archive'), 'm-text-btn'));
      center.append(next('h2', 'm-top-title', 'Agent 设置'));
    } else if (view === '' || view === 'memorial' || route === '' || route === 'timeline' || route === 'memorial') {
      left.append(link('汐迹', '', 'm-top-brand'));
      center.append(mobileSeg([['timeline', '时间线'], ['memorial', '纪念馆']],
        view === 'memorial' ? 'memorial' : 'timeline',
        val => go(val === 'memorial' ? 'memorial' : '')));
    } else if (view === 'desk') {
      left.append(link('汐迹', '', 'm-top-brand'));
      if (mobileDeskTab === 'outline' && !readonly()) {
        right.append(btn(mobileOutlineEdit ? '完成' : '调序', () => {
          mobileOutlineEdit = !mobileOutlineEdit;
          mobileOlSel = '';
          mobileOlPick = false;
          mobileOlOpen = new Set();
          render(true);
        }, 'm-tb-act' + (mobileOutlineEdit ? ' on' : '')));
      }
      center.append(mobileSeg([['inbox', '收件箱'], ['outline', '大纲']], mobileDeskTab, val => {
        mobileDeskTab = val;
        mobileDeskEditing = false;
        mobileOutlineEdit = false;
        mobileInspOpen = false;
        if (val === 'inbox') {
          selected = 'inbox';
          go(deskPath('inbox', ''), {replace: true});
          return;
        }
        render(true);
      }));
    } else if (view === 'people' || view === 'starmap') {
      left.append(link('汐迹', '', 'm-top-brand'));
      center.append(mobileSeg([['people', '名录'], ['starmap', '星图']],
        view === 'starmap' ? 'starmap' : 'people',
        val => go(val)));
    } else if (view === 'archive') {
      left.append(link('汐迹', '', 'm-top-brand'));
      const seg = mobileSeg([['archive', '档案与设置']], 'archive', () => {});
      seg.firstChild.classList.add('solo');
      center.append(seg);
    } else {
      center.append(next('h2', 'm-top-title', data?.meta.title || '汐迹'));
    }

    if (!(view === 'desk' && (mobileDeskEditing || (mobileDeskTab === 'outline' && !readonly())))) {
      const eyeBtn = next('button', 'm-icon-btn' + (privacy ? ' is-active' : ''));
      eyeBtn.type = 'button';
      eyeBtn.setAttribute('aria-label', privacy ? '显示照片' : '隐藏照片');
      eyeBtn.append(icons ? (privacy ? icons.eyeOff() : icons.eye()) : next('span', '', privacy ? '闭' : '眼'));
      eyeBtn.addEventListener('click', togglePrivacy);

      const dotCls = failed ? 'm-status-dot error' : dirty ? 'm-status-dot dirty' : 'm-status-dot';
      const dotLink = link('', 'archive', 'm-status-dot-btn');
      dotLink.setAttribute('aria-label', '同步与档案状态');
      dotLink.append(next('span', dotCls));
      right.append(eyeBtn, dotLink);
    }

    const feather = next('i', 'm-feather-t');
    feather.setAttribute('aria-hidden', 'true');
    return block('header', 'm-topbar', feather, left, center, right);
  }
  function mobileTabBar(view, total = L.children(model(), 'inbox').length) {
    const icons = M?.ICONS;
    const isTime = view === '' || view === 'memorial' || view === 'act';
    const isEvents = view === 'desk';
    const isPeople = view === 'people' || view === 'starmap';
    const isArchive = view === 'archive';

    const makeTab = (label, active, iconFn, onClick, badgeCount = 0) => {
      const b = next('button', 'm-tab');
      b.type = 'button';
      if (active) b.setAttribute('aria-current', 'page');
      if (iconFn) b.append(iconFn());
      b.append(next('span', '', label));
      if (badgeCount > 0) {
        b.append(next('span', 'm-tab-badge num', badgeCount > 99 ? '99+' : String(badgeCount)));
        b.setAttribute('aria-label', label + '，' + badgeCount + ' 条待归位');
      }
      b.addEventListener('click', onClick);
      return b;
    };

    const plusBtn = next('button', 'm-tab-plus' + (capture.text.trim() || capture.files.length ? ' has-draft' : ''));
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', '记一笔');
    plusBtn.disabled = readonly();
    if (tideBot) {
      tideBot.decorateMobilePlus(plusBtn);
    } else {
      plusBtn.append(icons ? icons.plus() : next('span', '', '＋'));
      plusBtn.addEventListener('click', () => { if (!readonly()) openCapture(); });
    }

    const featherB = next('i', 'm-feather-b');
    featherB.setAttribute('aria-hidden', 'true');
    const navEl = block('nav', 'm-tabbar', featherB,
      makeTab('时光', isTime, icons?.time, () => go('')),
      makeTab('事件', isEvents, icons?.events, () => {
        mobileDeskEditing = false;
        mobileInspOpen = false;
        go(deskPath('inbox', ''));
      }, total),
      block('div', 'm-tab-plus-slot', plusBtn),
      makeTab('人物', isPeople, icons?.people, () => go('people')),
      makeTab('档案', isArchive, icons?.archive, () => go('archive'))
    );
    navEl.setAttribute('aria-label', '底部导航');
    return navEl;
  }
  function shell(body, view = '') {
    const total = L.children(model(), 'inbox').length;
    const demoStrip = mobileDemoStrip(view);
    return block('div', 'shell' + (demoStrip ? ' has-demo-strip' : ''),
      header(), mobileTopBar(view), demoStrip, nav(view, total),
      block('main', 'main ' + (view ? view + '-main' : 'timeline-main'),
        current.problem && errorBanner(current.problem),
        !releaseOwner && block('div', 'banner row',
          '此标签页为只读。关闭正在编辑的标签页后可接管。',
          btn('刷新 / 接管', () => refreshReader().catch(e => toast(reason(e), true)), 'subtle')),
        repairNotes.length ? block('div', 'banner row', '已在内存修复 ' + repairNotes.length + ' 处归属。',
          btn('保存修复', save, 'subtle')) : null, body),
      mobileTabBar(view, total),
      !readonly() && floatingCapture(total));
  }
  function welcome() {
    const canFolder = !isMobileView() && typeof window.showDirectoryPicker === 'function';
    const folder = canFolder ? btn('选择档案文件夹', selectFolder, 'primary') : null;
    const blank = btn('在浏览器里建立空白档案', () => newArchive(), canFolder ? 'subtle' : 'primary');
    const demo = btn('打开虚构示例', () => newArchive(true), 'subtle wl-demo-btn');
    const demoTip = block('span', 'wl-demo-tip', next('i', 'wl-tip-dot'), '建议先打开虚构示例了解汐迹');
    const demoSlot = block('div', 'wl-demo-slot', demo, demoTip);
    const importButton = btn('导入 ZIP 备份', importPicker, 'subtle');
    for (const b of [folder, blank, demo, importButton].filter(Boolean)) b.disabled = !releaseOwner;
    const waiting = rememberedFolder && block('div', 'welcome-reopen',
      p('上次使用 · ' + rememberedFolder.name, 'muted'),
      btn('继续使用档案文件夹', () => run(restoreRemembered), 'primary'));
    const steps = [['记一笔', '一句话、一张照片、一段视频'], ['归位', '放进人生的某一幕'], ['回看', '打开时间线、星图与纪念馆']];
    return block('main', 'welcome', block('div', 'welcome-wrap',
      brandMark(),
      p('人生记录本', 'eyebrow'), h('把一生，\n放进一份档案。', 1),
      p('从一句话或一张照片开始。想整理时，再把它们放回人生的那一幕。', 'welcome-lead'),
      fatal && errorBanner(fatal), waiting,
      !releaseOwner && block('div', 'banner row', '另一标签页正在编辑。',
        btn('刷新 / 接管', () => refreshReader().catch(e => toast(reason(e), true)), 'subtle')),
      block('div', 'welcome-actions', folder, block('div', 'wl-row', blank, demoSlot, importButton)),
      block('ol', 'wl-steps', ...steps.map(([title, detail], index) => block('li', '',
        next('b', 'num', '0' + (index + 1)), next('span', '', title), next('small', '', detail)))),
      p(location.protocol === 'file:' ?
        '双击「启动 汐迹.bat」可使用档案文件夹。本页面也可在浏览器内建档，两种打开方式的浏览器档案各自独立。' :
        '档案保存在你选的文件夹或此浏览器。导出 ZIP 可带走文字、照片原件和视频。', 'muted welcome-note')
    ));
  }
  function emptyPanel(title, message, action) {
    return block('section', 'empty-panel', h(title), p(message, 'muted'), action);
  }
  function beatRow(beat, opts = {}) {
    const pic = shown(beat).find(showable);
    const row = btn('', () => preview(beat, opts), 'beat-row');
    row.setAttribute('aria-haspopup', 'dialog');
    const date = beat.date || '日期未填';
    const summary = beat.story.happened || beat.story.felt || beat.story.later;
    row.append(pic ? mediaFace(pic, {cls: 'beat-thumb'}) : next('time', 'beat-date num', date),
      block('span', 'beat-row-body', pic && next('time', 'beat-row-date num', date),
        next('strong', '', (beat.featured ? '★ ' : '') + L.label(beat)),
        summary && next('span', 'muted', summary)));
    return row;
  }
  function tilt(el, max = theme().tilt) {
    if (!max || isReduced()) return;
    let frame = 0, point;
    el.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch' && !isReduced()) el.classList.add('tilting');
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || isReduced()) return;
      el.classList.add('tilting');
      point = e;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!el.isConnected || isReduced()) return;
        const rect = el.getBoundingClientRect();
        const x = clamp((point.clientX - rect.left) / rect.width, 0, 1);
        const y = clamp((point.clientY - rect.top) / rect.height, 0, 1);
        el.style.setProperty('--ry', ((x - .5) * max).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((.5 - y) * max).toFixed(2) + 'deg');
        el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
      });
    });
    el.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      frame = 0;
      el.classList.remove('tilting');
      for (const prop of ['--rx', '--ry', '--gx', '--gy']) el.style.removeProperty(prop);
    });
  }
  function observeCardBlur(cards, root = null) {
    const visible = new Set();
    let blurred = [];
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      // §3.5、§7.2：只给可见卡片保留毛玻璃，同屏最多六张。
      const nextBlurred = [...visible].slice(0, 6);
      for (const card of blurred) if (!nextBlurred.includes(card)) card.classList.add('no-blur');
      for (const card of nextBlurred) card.classList.remove('no-blur');
      blurred = nextBlurred;
    }, {root});
    for (const card of cards) {
      card.classList.add('no-blur');
      observer.observe(card);
    }
    return observer;
  }
  const isBeatOnTimeline = b => typeof b.onTimeline === 'boolean' ? b.onTimeline : !!b.featured;
  function featuredCard(b) {
    const ref = b.media.find(item => item.visible && showable(item));
    const card = btn('', () => preview(b), 'polaroid' + (ref ? '' : ' text-card'));
    const video = !!ref && isVideo(ref);
    if (video) card.dataset.kind = 'video';
    card.setAttribute('aria-haspopup', 'dialog');
    const date = next('time', ref ? 'num' : 'text-date num', b.date || '日期未填');
    // P0-9：视频卡是带齿孔的底片，不贴胶带；照片与便笺照旧贴一条。
    if (!video) {
      const tape = next('i', 'tape');
      tape.setAttribute('aria-hidden', 'true');
      card.append(tape);
    }
    const captionEl = next('strong', 'film-caption', L.label(b));
    const scene = b.sceneId && L.node(model(), b.sceneId);
    const count = shown(b).length;
    const placeChip = b.place && (ref || b.story.happened) ?
      block('span', 'film-place-mark', next('i', 'ico-pin'), b.place) : null;
    const marksEl = block('span', 'film-marks', b.featured && next('span', 'important-mark', '★ 精选'),
      placeChip,
      scene && next('span', 'film-scene-mark', L.label(scene)),
      count > 1 && next('span', 'film-count-mark', count + ' 件'));
    if (ref) {
      const sideDate = next('time', 'film-side-date num', b.date || '日期未填');
      const sideExcerpt = b.story.happened ? next('span', 'film-side-excerpt', b.story.happened) : null;
      card.append(
        block('span', 'film-photo', privacy ? hiddenPhotoFallback('已开启隐私模式') : mediaFace(ref), date),
        block('span', 'film-body', sideDate, captionEl, sideExcerpt, marksEl));
    } else {
      card.append(date, captionEl,
        b.story.happened ? next('span', 'film-excerpt', b.story.happened) :
          b.place ? block('span', 'film-excerpt film-excerpt-place', next('i', 'ico-pin'), b.place) : next('span', 'film-excerpt', ''),
        marksEl);
    }
    tilt(card);
    // 人物小头像叠挂在相纸右下角：最多露出四位，其余收成「+N」。
    const people = b.people.map(id => model().persons.find(person => person.id === id)).filter(Boolean);
    const avatars = people.slice(0, 4).map(person => {
      const item = link('', 'person/' + person.id, 'card-person');
      item.setAttribute('aria-label', '查看人物：' + person.name);
      item.title = person.name;
      item.append(avatar(person, 'mini'));
      return item;
    });
    if (people.length > 4) {
      const more = next('span', 'card-person card-more num', '+' + (people.length - 4));
      more.title = people.slice(4).map(person => person.name).join('、');
      avatars.push(more);
    }
    return block('div', 'film-card', card, avatars.length > 0 && block('div', 'card-people', ...avatars));
  }

  function previewAct(act, beats, chapter, dir = 0) {
    const entries = [...beats].sort(L.beatDate);
    const direct = entries.filter(b => !b.sceneId);
    const scenes = L.children(model(), act.id).filter(item => L.kind(item) === 'scene');
    const ids = new Set(entries.flatMap(b => b.people));
    const people = model().persons.filter(person => ids.has(person.id));
    const stats = [[entries.length, '个瞬间'], [scenes.length, '场'], [people.length, '位同行']];
    const rowOpts = {list: entries, backAct: {act, beats, chapter}};
    const body = block('div', 'preview-content preview-act',
      block('header', 'bs-head', p(chapterName(chapter) + ' · ' + actSpan(act), 'eyebrow'), h(L.label(act), 1),
        act.summary && p(act.summary, 'act-summary'),
        block('div', 'act-stats', ...stats.map(([count, label]) => block('span', '', next('b', 'num', count), label)))),
      people.length > 0 && block('section', 'people-section', h(theme().peopleLabel || '一起的人', 3), personChips(people)),
      direct.length > 0 && block('section', '', h('幕下的瞬间', 3), ...direct.map(b => beatRow(b, rowOpts))),
      scenes.length > 0 && block('section', 'preview-scenes', h('幕下的场', 3), ...scenes.map(scene => {
        const moments = entries.filter(b => b.sceneId === scene.id);
        return block('section', 'preview-scene',
          block('header', '', next('i', 'diamond'), h(L.label(scene), 4), p(dateSpan(scene), 'muted')),
          moments.length ? block('div', '', ...moments.map(b => beatRow(b, rowOpts))) : p('这一场还没有瞬间。', 'muted'));
      })),
      entries.length === 0 && scenes.length === 0 && p('这一幕还没有瞬间。', 'muted'));
    openSheet('幕 · ' + L.label(act), body, {dir, actions: previewHeaderActions(act.id, act.id, '在事件里编辑这一幕')});
  }

  const axisDay = date => Date.parse(date + 'T00:00:00Z') / 86_400_000;
  function buildMap(d, selections) {
    const today = localDay(L.now());
    const days = new Set(), starts = new Set(), groups = new Map(), ranges = new Map();
    const scenes = new Map(d.scenes.map(scene => [scene.id, scene]));
    const displayedActs = new Set(d.beats.filter(beat => isBeatOnTimeline(beat) ||
      beat.media.some(ref => ref.kind === 'photo' && ref.visible)).map(beat => beat.actId));
    const fullRanges = [], emptyRanges = [];
    for (const act of d.acts) {
      // 无开始日期时以已填的结束日期定起点，两项都空时使用今天。
      const start = axisDay(L.dateStart(act.start || act.end || today));
      const end = Math.max(start, axisDay(act.end ? L.dateEnd(act.end) : today));
      const range = {start, end};
      ranges.set(act.id, range);
      (displayedActs.has(act.id) ? fullRanges : emptyRanges).push(range);
      days.add(start).add(end);
      starts.add(start);
    }
    for (const scene of d.scenes) {
      if (scene.start) days.add(axisDay(L.dateStart(scene.start)));
      if (scene.end) days.add(axisDay(L.dateEnd(scene.end)));
    }
    for (const beat of selections) {
      const scene = scenes.get(beat.sceneId), act = ranges.get(beat.actId);
      // 未填日期的精选仍可见，沿用所属场或幕的起点定位。
      const date = beat.date || scene?.start || scene?.end;
      const day = date ? axisDay(L.dateStart(date)) : act?.start ?? axisDay(today);
      days.add(day);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(beat);
    }
    if (!days.size) {
      const year = Number(today.slice(0, 4));
      days.add(axisDay(year + '-01-01')).add(axisDay((year + 1) + '-01-01'));
    }

    // v0.0.6 的共享日期轴。真实日距、同日簇和相邻节点共同确定 x。
    const knots = [], eventX = new Map();
    let x = 180, previous = null, lastEventX = null, lastStageX = null;
    for (const day of [...days].sort((a, b) => a - b)) {
      const group = (groups.get(day) || []).sort((a, b) => a.id.localeCompare(b.id));
      const span = Math.max(0, group.length - 1) * 138;
      if (previous !== null) {
        // 只压缩完全落在空幕里的段；有内容幕内若连续超过 1 年光秃无事件，平滑对数压缩，避免开屏大段空白线。
        const covers = range => range.start <= previous && day <= range.end;
        const years = (day - previous) / 365.2425;
        if (emptyRanges.some(covers) && !fullRanges.some(covers)) {
          x += years * 185 * .35;
        } else {
          x += years <= 1 ? years * 185 : 185 + Math.log1p((years - 1) * 1.4) * 105;
        }
      }
      if (group.length && lastEventX !== null) x = Math.max(x, lastEventX + 138 + span / 2);
      x = Math.max(x, (knots.at(-1)?.x ?? 168) + 12 + span / 2);
      if (starts.has(day)) {
        if (lastStageX !== null) x = Math.max(x, lastStageX + 170);
        lastStageX = x;
      }
      knots.push({day, x});
      group.forEach((beat, index) => eventX.set(beat.id, x - span / 2 + index * 138));
      if (group.length) lastEventX = x + span / 2;
      x += span / 2;
      previous = day;
    }
    // 同日簇向中心结点右侧延伸时，世界右边界也要覆盖最后一张卡。
    return {knots, eventX, ranges, worldEnd: Math.max(knots.at(-1).x, lastEventX ?? 0) + 260};
  }
  function mapX(day, knots) {
    const index = knots.findIndex(knot => knot.day >= day);
    if (index === 0) return knots[0].x;
    if (index < 0) return knots.at(-1).x;
    const a = knots[index - 1], b = knots[index];
    return a.x + (b.x - a.x) * (day - a.day) / (b.day - a.day);
  }
  const dayYear = day => new Date(day * 86_400_000).getUTCFullYear();
  function assignLanes(ranges) {
    const lanes = new Map(), ends = [];
    const ordered = [...ranges].sort(([, a], [, b]) => a.start - b.start || a.end - b.end);
    for (const [id, {start, end}] of ordered) {
      // 幕与幕年份首尾相连（如 1998-2010 与 2010-2014）合并在同一轨道，仅真正跨年重叠时才分层。
      const startYr = dayYear(start);
      const available = ends.findIndex(value => value < start || dayYear(value) <= startYr);
      const lane = available === -1 ? ends.length : available;
      ends[lane] = end;
      lanes.set(id, lane);
    }
    return {lanes, count: Math.max(1, ends.length)};
  }

  function filmStage(a, beats, lane, chapter, left, right) {
    const name = L.label(a);
    const range = actSpan(a);
    const end = Math.max(right, left + 12);
    const start = next('span', 'stage-ring');
    const band = next('button', 'stage-band');
    band.style.width = (end - left) + 'px';
    band.append(block('span', 'band-label', next('span', 'stage-chapter', chapterName(chapter)),
      next('span', 'band-name', name), next('span', 'band-range num', range)));
    band.title = name + ' · ' + range;
    const stage = block('button', 'film-stage', start);
    stage.title = band.title;
    stage.setAttribute('aria-label', chapterName(chapter) + ' · ' + band.title);
    for (const trigger of [stage, band]) {
      trigger.type = 'button';
      trigger.style.left = left + 'px';
      trigger.style.setProperty('--lane', lane);
      trigger.dataset.lane = lane;
      trigger.dataset.reveal = (trigger === band ? 'r:' : 'a:') + a.id;
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.addEventListener('click', () => previewAct(a, beats, chapter));
    }
    return {stage, band, left};
  }
  function filmYears(knots) {
    const first = new Date(knots[0].day * 86_400_000).getUTCFullYear();
    const last = new Date(knots.at(-1).day * 86_400_000).getUTCFullYear();
    const ticks = [];
    let previous = -Infinity;
    for (let year = first; year <= last; year++) {
      const label = String(year).padStart(4, '0');
      const x = mapX(axisDay(label + '-01-01'), knots);
      if (x - previous < 72) continue;
      const tick = next('span', 'year-tick', label);
      tick.style.left = x + 'px';
      ticks.push(tick);
      previous = x;
    }
    return ticks;
  }

  function filmTicks(d, knots, ranges) {
    const today = localDay(L.now());
    const scenes = new Map(d.scenes.map(s => [s.id, s]));
    const placed = d.beats.filter(b => b.actId && !b.featured);
    if (!placed.length) return [];
    const points = placed.map(beat => {
      const scene = scenes.get(beat.sceneId), act = ranges.get(beat.actId);
      const date = beat.date || scene?.start || scene?.end;
      const day = date ? axisDay(L.dateStart(date)) : act?.start ?? axisDay(today);
      return {beat, x: mapX(day, knots)};
    }).sort((a, b) => a.x - b.x || L.beatDate(a.beat, b.beat));
    const clusters = [];
    for (const pt of points) {
      const prev = clusters.at(-1);
      if (prev && Math.abs(pt.x - prev.anchorX) < 6) {
        prev.beats.push(pt.beat);
        prev.sumX += pt.x;
        prev.x = prev.sumX / prev.beats.length;
      } else clusters.push({anchorX: pt.x, sumX: pt.x, x: pt.x, beats: [pt.beat]});
    }
    return clusters.map(({x, beats}) => {
      const sorted = [...beats].sort(L.beatDate);
      const multi = sorted.length > 1;
      const label = multi ?
        sorted.length + ' 个瞬间 · ' + sorted.slice(0, 3).map(L.label).join('、') + (sorted.length > 3 ? '…' : '') :
        (sorted[0].date ? sorted[0].date + ' · ' : '') + L.label(sorted[0]);
      const tick = btn('', () => preview(sorted[0], multi ? {list: sorted} : {}), 'beat-tick' + (multi ? ' cluster' : ''), label);
      tick.style.left = x.toFixed(1) + 'px';
      tick.setAttribute('aria-label', label);
      tick.setAttribute('aria-haspopup', 'dialog');
      if (multi) tick.dataset.count = String(sorted.length);
      return tick;
    });
  }
  function yearAtX(worldX, knots) {
    if (!knots?.length) return '';
    if (worldX <= knots[0].x) return String(new Date(knots[0].day * 86_400_000).getUTCFullYear());
    if (worldX >= knots.at(-1).x) return String(new Date(knots.at(-1).day * 86_400_000).getUTCFullYear());
    for (let i = 1; i < knots.length; i++) {
      if (knots[i].x >= worldX) {
        const a = knots[i - 1], b = knots[i];
        const ratio = b.x === a.x ? 0 : (worldX - a.x) / (b.x - a.x);
        const day = a.day + (b.day - a.day) * ratio;
        return String(new Date(day * 86_400_000).getUTCFullYear());
      }
    }
    return String(new Date(knots.at(-1).day * 86_400_000).getUTCFullYear());
  }

  function timelineMotion(scene, scroller, canvas, title, progress, glow, layout, knots) {
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(scene);
    const waveInk = style.getPropertyValue('--wave-ink').trim() || '#ffe2af';
    const waveGlow = style.getPropertyValue('--wave-glow').trim() || '#ffd391';
    const waveSpark = style.getPropertyValue('--wave-spark').trim();
    const pointer = {x: 0, y: 0, prevX: 0, prevY: 0, prevT: 0, inside: false};
    // 1D 阻尼琴弦波动方程：鼠标划过金线时像拨动琴弦一样激发振动，并沿时间线向左右传播与自然衰减（不再吸附鼠标）。
    const STR_N = 160;
    const strU = new Float32Array(STR_N);
    const strV = new Float32Array(STR_N);
    const strAcc = new Float32Array(STR_N);
    let strEnergy = 0, lastPluckTime = 0, pluckOriginIdx = STR_N * .5;
    function sampleString(x) {
      if (strEnergy < .004 || !width) return 0;
      const pos = clamp(x / width, 0, 1) * (STR_N - 1);
      const i0 = pos | 0;
      const i1 = Math.min(STR_N - 1, i0 + 1);
      return strU[i0] + (strU[i1] - strU[i0]) * (pos - i0);
    }
    function pluckString(screenX, vy, now) {
      if (isReduced() || !width) return;
      lastPluckTime = now;
      const center = clamp(screenX / width, .02, .98) * (STR_N - 1);
      pluckOriginIdx = center;
      const dir = vy >= 0 ? 1 : -1;
      // 拨弦幅度整体收紧约 30%，弦张力更干脆利落（不发软）。
      const mag = clamp(Math.abs(vy) * .20, 145, 360);
      const impulse = dir * mag;
      for (let i = 1; i < STR_N - 1; i++) {
        const d = (i - center) / 2.8;
        if (Math.abs(d) > 4.0) continue;
        strV[i] += impulse * Math.exp(-d * d);
      }
      strEnergy = Math.max(strEnergy, 12);
      // 拨弦瞬间在触点溅出几粒暖金星尘，增强手感反馈。
      for (let k = 0; k < 5; k++) {
        if (trailParticles.length >= 110) trailParticles.shift();
        const max = .9 + Math.random() * .9;
        trailParticles.push({
          x: screenX + (Math.random() - .5) * 18,
          y: horizon + sampleString(screenX) + (Math.random() - .5) * 6,
          r: 2.8 + Math.random() * 3.8,
          vx: (Math.random() - .5) * 44,
          vy: -dir * (18 + Math.random() * 34) + (Math.random() - .5) * 16,
          life: max, max,
          ph: Math.random() * 6.283
        });
      }
      schedule();
    }
    // 参考 v0.0.6：首页鼠标划过留下轻轻上浮的暖金星尘点点（预渲染光晕贴图，零 shadowBlur 开销）。
    const trailSprite = next('canvas');
    trailSprite.width = trailSprite.height = 32;
    const trailInk = trailSprite.getContext('2d');
    if (trailInk) {
      const rgb = document.documentElement.dataset.theme === 'c' ? '200,224,255' : '255,220,147';
      const rg = trailInk.createRadialGradient(16, 16, 0, 16, 16, 16);
      rg.addColorStop(0, 'rgba(255,250,235,1)');
      rg.addColorStop(.25, `rgba(${rgb},.78)`);
      rg.addColorStop(.6, `rgba(${rgb},.24)`);
      rg.addColorStop(1, `rgba(${rgb},0)`);
      trailInk.fillStyle = rg;
      trailInk.fillRect(0, 0, 32, 32);
    }
    let trailParticles = [], lastTrail = 0;
    let drag, skipClick = false, raf = 0, width = 0, height = 0, horizon = 0;
    let previousTime, elapsed = 0, lastRatio, mounted = true;
    // P1-3：平滑滚轮目标与拖拽松手惯性速度（减弱动效下自动跳过）。
    let scrollTarget = null, dragVx = 0;
    // P0-8：波浪空转按 30fps（≈33ms）出帧，与天空预算一致；滚动、滑行、指针、尺寸变化触发的帧立即画，保证跟手。
    const frameGap = 1000 / 30 - .5;
    let lastDraw = -Infinity, urgent = false;
    const rails = scroller.querySelector('.stage-rails');
    const railTracks = rails?.firstElementChild;
    let railOffset = 0;
    const bandLabels = layout.map(({band, left}) => ({
      band, left, el: band.firstElementChild, maxShift: 0, shift: 0
    }));
    let bandInset = 22;
    const stageAnchors = layout.map(item => ({x: item.left, ring: item.stage.firstElementChild}));
    // 每个精选节点整体（光点 + 引线 + 卡片）随波浪线逐帧起伏；P1-5 悬停/聚焦时 hold 缓动到 0 让卡片停稳。
    const eventAnchors = [...scroller.querySelectorAll('.film-event')].map(event => {
      const anchor = {
        el: event, x: parseFloat(event.style.left), card: event.querySelector('.film-card'),
        photo: event.querySelector('.film-photo'), lower: event.classList.contains('lower'),
        top: 0, half: 0, held: false, hold: 1
      };
      const holdOn = () => { anchor.held = true; schedule(); };
      const holdOff = e => {
        if (e.type === 'focusout' && event.contains(e.relatedTarget)) return;
        if (event.matches(':hover') || event.matches(':focus-within')) return;
        anchor.held = false;
        schedule();
      };
      event.addEventListener('pointerenter', holdOn);
      event.addEventListener('focusin', holdOn);
      event.addEventListener('pointerleave', holdOff);
      event.addEventListener('focusout', holdOff);
      return anchor;
    });
    // P1-7 未精选微刻度 & P2-5 年份刻度同样挂在波浪上。
    const tickAnchors = [...scroller.querySelectorAll('.beat-tick')].map(el => ({el, x: parseFloat(el.style.left)}));
    const yearAnchors = [...scroller.querySelectorAll('.year-tick')].map(el => ({el, x: parseFloat(el.style.left)}));
    const titleBox = {left: 0, right: 0, bottom: 0};
    let sceneLeft = 0, sceneTop = 0, upperStem = 1, lowerStem = 1;
    let pointerStageX = null, activeStage = -1;
    function emphasizeStage(offset = scroller.scrollLeft) {
      let nearest = -1, distance = Infinity;
      if (pointerStageX !== null) {
        const worldX = pointerStageX - sceneLeft + offset;
        stageAnchors.forEach(({x}, index) => {
          const dx = Math.abs(worldX - x);
          if (dx < distance) { nearest = index; distance = dx; }
        });
      }
      if (nearest === activeStage) return;
      activeStage = nearest;
      layout.forEach(({stage, band}, index) => {
        for (const node of [stage, band]) {
          node.classList.toggle('active', index === nearest);
          node.classList.toggle('dim', nearest !== -1 && index !== nearest);
        }
      });
    }
    const maxScroll = () => Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const scrollToX = (targetX, smooth = false) => {
      const clamped = clamp(targetX, 0, maxScroll());
      dragVx = 0;
      if (smooth && !isReduced()) {
        scrollTarget = clamped;
        schedule();
      } else {
        scrollTarget = null;
        scroller.scrollLeft = clamped;
        schedule();
      }
    };
    const scrollByX = (delta, smooth = false) => {
      const base = smooth && scrollTarget !== null ? scrollTarget : scroller.scrollLeft;
      scrollToX(base + delta, smooth);
    };

    // 纵向移动轨道，横向位置由外层时间线统一处理；4 层以上重叠幕同步更新翻层按钮提示。
    const railPager = scene.querySelector('.rail-pager');
    function syncRailPager() {
      if (!railPager || !rails || !railTracks) return;
      const totalLanes = Math.max(1, Number(scene.style.getPropertyValue('--track-count')) || 1);
      const pitch = parseFloat(getComputedStyle(scene).getPropertyValue('--rail-pitch')) || 40;
      const visibleLanes = Math.min(3, totalLanes);
      const firstLane = Math.min(totalLanes - visibleLanes, Math.round(railOffset / pitch)) + 1;
      const lastLane = Math.min(totalLanes, firstLane + visibleLanes - 1);
      railPager.textContent = '重叠幕 ' + firstLane + '–' + lastLane + ' / ' + totalLanes + ' 层 ↕';
      rails.classList.toggle('has-more-below', railOffset < railTracks.offsetHeight - rails.clientHeight - 2);
    }
    function scrollRails(top) {
      if (!rails || !railTracks) return;
      railOffset = Math.max(0, Math.min(top, railTracks.offsetHeight - rails.clientHeight));
      railTracks.style.translate = '0 ' + -railOffset + 'px';
      syncRailPager();
    }
    railPager?.addEventListener('click', () => {
      const pitch = parseFloat(getComputedStyle(scene).getPropertyValue('--rail-pitch')) || 40;
      const maxRail = Math.max(0, railTracks.offsetHeight - rails.clientHeight);
      scrollRails(railOffset >= maxRail - 2 ? 0 : Math.min(maxRail, railOffset + pitch));
    });
    rails?.addEventListener('focusin', e => {
      const band = e.target.closest('.stage-band');
      if (!band) return;
      const top = band.offsetTop - (band.classList.contains('narrow') ? 32 : 0);
      const height = rails.clientHeight, bottom = band.offsetTop + band.offsetHeight;
      if (top < railOffset) scrollRails(top);
      else if (bottom > railOffset + height) scrollRails(bottom - height);
    });
    // v0.1.8：提示动画为 450ms，留 150ms 余量，并要求滚轮静默后再接收一波输入。
    const skyHintDelay = 600, skyHintWindow = 3000, wheelQuiet = 180;
    const skyHint = '继续滚动，前往人物星图 ✦';
    let endOverscroll = 0, hintedAt = null, lastEndWheel = null, freshWheel = false, jumpedToSky = false;
    function resetEndOverscroll() {
      if (hintedAt !== null && notice.textContent === skyHint) notice.classList.remove('show');
      endOverscroll = 0;
      hintedAt = lastEndWheel = null;
      freshWheel = false;
    }
    scroller.addEventListener('wheel', e => {
      if (e.ctrlKey) return;
      // P1-4：幕带轨道滚到顶/底边界后，把滚轮交还给外层横向时间线，不出现死区。
      if (rails?.contains(e.target) && railTracks.offsetHeight > rails.clientHeight && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const maxRail = railTracks.offsetHeight - rails.clientHeight;
        const atEdge = (e.deltaY < 0 && railOffset <= 0.5) || (e.deltaY > 0 && railOffset >= maxRail - 0.5);
        if (!atEdge) {
          e.preventDefault();
          const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? rails.clientHeight : 1;
          scrollRails(railOffset + e.deltaY * unit);
          return;
        }
      }
      const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? scroller.clientWidth : 1;
      const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit * .93;
      const span = maxScroll();
      // 主页滚到底后才受理星图提示，保留小数像素和滚动收尾的容差。
      const atEnd = span <= 2 || scroller.scrollLeft >= span - 8 ||
        (scrollTarget !== null && scrollTarget >= span - 1 && scroller.scrollLeft >= span - 42);
      if (delta > 0 && atEnd) {
        e.preventDefault();
        if (span > 0 && scroller.scrollLeft < span - 1) {
          scrollTarget = span;
          schedule();
        }
        const now = performance.now();
        if (hintedAt !== null && (now - hintedAt >= skyHintWindow ||
          notice.textContent !== skyHint || !notice.classList.contains('show'))) resetEndOverscroll();
        const quiet = lastEndWheel === null || now - lastEndWheel >= wheelQuiet;
        lastEndWheel = now;
        if (hintedAt === null) {
          if (quiet) endOverscroll = 0;
          endOverscroll += delta;
          if (endOverscroll >= 90) {
            hintedAt = now;
            endOverscroll = 0;
            toast(skyHint);
          }
          return;
        }
        if (jumpedToSky || now - hintedAt < skyHintDelay) return;
        if (quiet) {
          freshWheel = true;
          endOverscroll = 0;
        }
        if (freshWheel && (endOverscroll += delta) >= 220) {
          jumpedToSky = true;
          resetEndOverscroll();
          go('starmap');
        }
        return;
      }
      if (delta < 0 || scroller.scrollLeft < span - 48) resetEndOverscroll();
      if (span <= 0) return;
      e.preventDefault();
      if (isReduced()) {
        scrollTarget = null;
        dragVx = 0;
        scroller.scrollLeft = clamp(scroller.scrollLeft + delta, 0, span);
      } else {
        dragVx = 0;
        scrollTarget = clamp((scrollTarget ?? scroller.scrollLeft) + delta, 0, span);
        schedule();
      }
    }, {passive: false});
    function navigate(e) {
      if ((e.target !== document.body && !scroller.contains(e.target)) || !sheet.inert || overlay.querySelector('dialog[open]')) return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        scrollByX((e.key === 'ArrowLeft' ? -1 : 1) * Math.max(160, scroller.clientWidth * .35), true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        scrollToX(0, true);
      } else if (e.key === 'End') {
        e.preventDefault();
        scrollToX(maxScroll(), true);
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault();
        scrollByX((e.key === 'PageUp' ? -1 : 1) * Math.max(240, scroller.clientWidth * .85), true);
      } else if ((e.key === '[' || e.key === ']') && eventAnchors.length) {
        e.preventDefault();
        const center = (scrollTarget ?? scroller.scrollLeft) + scroller.clientWidth * .5;
        const target = e.key === ']' ?
          eventAnchors.find(ev => ev.x > center + 24) :
          [...eventAnchors].reverse().find(ev => ev.x < center - 24);
        if (target) scrollToX(target.x - scroller.clientWidth * .5, true);
      }
    }
    document.addEventListener('keydown', navigate);
    scroller.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      skipClick = false;
      scrollTarget = null;
      dragVx = 0;
      drag = {id: e.pointerId, x: e.clientX, left: scroller.scrollLeft, moved: false, samples: [{x: e.clientX, t: performance.now()}]};
    });
    scroller.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') {
        pointerStageX = e.clientX;
        emphasizeStage();
      }
      if (e.pointerType !== 'touch' && !isReduced()) {
        const now = performance.now();
        const nextX = e.clientX - sceneLeft;
        const nextY = e.clientY - sceneTop;
        if (!pointer.inside) {
          pointer.x = pointer.prevX = nextX;
          pointer.y = pointer.prevY = nextY;
          pointer.prevT = now;
          pointer.inside = true;
          schedule();
        } else {
          const dtMove = Math.max(.008, (now - pointer.prevT) / 1000);
          const dyMove = nextY - pointer.prevY;
          const vy = dyMove / dtMove;
          // 鼠标穿过时间线（或快速掠过弦心 ±18px）时拨动琴弦，触发向两侧传播的弦波，不吸附鼠标。
          if (!drag?.moved && sheet.inert && !lightbox.open && width > 0 && horizon > 0) {
            const yPrev = horizon + sampleString(pointer.prevX);
            const yCurr = horizon + sampleString(nextX);
            const crossed = (pointer.prevY - yPrev) * (nextY - yCurr) <= 0 && Math.abs(dyMove) >= 1.5;
            const brushed = Math.abs(nextY - yCurr) < 18 && Math.abs(dyMove) >= 7;
            if ((crossed && now - lastPluckTime > 55) || (brushed && now - lastPluckTime > 120)) {
              const frac = crossed && Math.abs(nextY - pointer.prevY) > .5 ?
                clamp((yPrev - pointer.prevY) / (nextY - pointer.prevY), 0, 1) : .5;
              const hitX = pointer.prevX + (nextX - pointer.prevX) * frac;
              pluckString(hitX, vy, now);
            }
          }
          pointer.prevX = pointer.x = nextX;
          pointer.prevY = pointer.y = nextY;
          pointer.prevT = now;
        }
        if (sheet.inert && !lightbox.open) {
          if (now - lastTrail >= 24) {
            lastTrail = now;
            for (let k = 0; k < 2; k++) {
              if (trailParticles.length >= 110) trailParticles.shift();
              const max = 1.5 + Math.random() * 1.3;
              trailParticles.push({
                x: pointer.x + (Math.random() - .5) * 10,
                y: pointer.y + (Math.random() - .5) * 10,
                r: 2.6 + Math.random() * 4.4,
                vx: (Math.random() - .5) * 14,
                vy: 12 + Math.random() * 20,
                life: max, max,
                ph: Math.random() * 6.283
              });
            }
            schedule();
          }
        }
        Sky.pointer(e.clientX, e.clientY);
      }
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) <= 6) return;
      if (!drag.moved) {
        drag.moved = skipClick = true;
        scroller.setPointerCapture(e.pointerId);
        scene.classList.add('dragging');
      }
      const now = performance.now();
      drag.samples.push({x: e.clientX, t: now});
      while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift();
      scroller.scrollLeft = drag.left - dx;
    });
    const stopDrag = e => {
      if (drag?.id !== e.pointerId) return;
      const wasMoved = drag.moved;
      const samples = drag.samples;
      drag = null;
      scene.classList.remove('dragging');
      if (wasMoved && !isReduced() && samples.length >= 2) {
        const first = samples[0], last = samples.at(-1);
        const dt = (last.t - first.t) / 1000;
        if (dt > .005 && performance.now() - last.t < 80) {
          const vx = -(last.x - first.x) / dt;
          if (Math.abs(vx) > 40) {
            dragVx = clamp(vx, -3600, 3600);
            schedule();
          }
        }
      }
    };
    scroller.addEventListener('pointerup', stopDrag);
    scroller.addEventListener('pointercancel', stopDrag);
    scroller.addEventListener('lostpointercapture', stopDrag);
    scroller.addEventListener('pointerleave', e => {
      pointerStageX = null;
      emphasizeStage();
      pointer.inside = false;
      glow.classList.remove('on');
      Sky.pointer();
      if (!drag?.moved) stopDrag(e);
    });
    scroller.addEventListener('click', e => {
      if (!skipClick || e.detail === 0) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    // P2-6：进度条变成可拖拽的年份拨盘。
    const scrubber = scene.querySelector('.progress-wrap');
    const bubble = scrubber?.querySelector('.progress-bubble');
    let scrubId = null;
    function scrubTo(clientX) {
      if (!scrubber) return;
      const rect = scrubber.getBoundingClientRect();
      const span = maxScroll();
      const r = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      scrollTarget = null;
      dragVx = 0;
      scroller.scrollLeft = r * span;
      if (bubble) {
        bubble.textContent = yearAtX(r * span + scroller.clientWidth * .5, knots);
        bubble.style.transform = 'translate3d(' + (r * rect.width).toFixed(1) + 'px, 0, 0) translateX(-50%)';
      }
      schedule();
    }
    if (scrubber) {
      scrubber.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;
        scrubId = e.pointerId;
        scrubber.setPointerCapture(e.pointerId);
        scrubber.classList.add('scrubbing');
        scrubTo(e.clientX);
        e.preventDefault();
      });
      scrubber.addEventListener('pointermove', e => {
        if (scrubId === e.pointerId) scrubTo(e.clientX);
      });
      const endScrub = e => {
        if (scrubId !== e.pointerId) return;
        scrubId = null;
        scrubber.classList.remove('scrubbing');
        if (scrubber.hasPointerCapture(e.pointerId)) scrubber.releasePointerCapture(e.pointerId);
      };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) scrubber.addEventListener(type, endScrub);
    }

    function draw(time) {
      raf = 0;
      if (document.hidden || !scene.isConnected || !width || !height) return;
      const still = isReduced();
      urgent = false;
      lastDraw = time;
      const dt = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, .05);
      previousTime = time;
      elapsed += still ? 0 : dt;
      const t = still ? 0 : elapsed;
      const worldEnd = scroller.scrollWidth, span = Math.max(0, worldEnd - scroller.clientWidth);
      if (!still && dt > 0) {
        if (scrollTarget !== null) {
          const target = clamp(scrollTarget, 0, span);
          const prevLeft = scroller.scrollLeft;
          const diff = target - prevLeft;
          if (Math.abs(diff) < 1.2) { scroller.scrollLeft = target; scrollTarget = null; }
          else {
            scroller.scrollLeft = prevLeft + diff * (1 - Math.exp(-dt * 14));
            if (Math.abs(scroller.scrollLeft - prevLeft) < .05) scrollTarget = null;
          }
        } else if (Math.abs(dragVx) > 12) {
          const nextLeft = clamp(scroller.scrollLeft + dragVx * dt, 0, span);
          if (Math.abs(nextLeft - scroller.scrollLeft) < .05) dragVx = 0;
          else {
            scroller.scrollLeft = nextLeft;
            dragVx *= Math.exp(-dt * 4.5);
          }
        } else dragVx = 0;
      }
      const offset = scroller.scrollLeft;
      // 沿用 v0.0.6 的逐帧滚动补偿，用实测文字宽度限制位移；滚动时仅让背景条从深色渐变透明，文字保持恒定清晰。
      for (const label of bandLabels) {
        const shift = clamp(offset + bandInset - label.left, 0, label.maxShift);
        if (shift !== label.shift) {
          label.shift = shift;
          label.el.style.transform = 'translate3d(' + shift + 'px,0,0)';
        }
        const fade = label.maxShift > 0 ? clamp(1 - (shift / label.maxShift) * .85, .12, 1) : 1;
        if (Math.abs(fade - (label.fade ?? -1)) > .02) {
          label.fade = fade;
          label.band.style.setProperty('--band-fade', fade.toFixed(2));
        }
      }
      // 标题防撞：上轨卡片顶到完整标题时让标题收拢，卡片保持原尺寸。
      let crowded = false;
      if (offset <= 40) for (const event of eventAnchors) {
        if (event.lower || event.top >= titleBox.bottom) continue;
        const left = event.x - offset - event.half, right = event.x - offset + event.half;
        if (left < titleBox.right + 14 && right > titleBox.left - 14) { crowded = true; break; }
      }
      title.classList.toggle('compact', offset > 40 || crowded);
      const ratio = span > 0 ? offset / span : 0;
      if (ratio !== lastRatio) {
        lastRatio = ratio;
        progress.style.transform = 'scaleX(' + ratio + ')';
        Sky.setScroll(offset, span);
      }

      ctx.clearRect(0, 0, width, height);
      if (pointer.inside && !still) {
        glow.style.transform = 'translate3d(' + (pointer.x - 170) + 'px,' + (pointer.y - 170) + 'px,0)';
        glow.classList.add('on');
      }
      // 推进紧致 1D 阻尼琴弦波动方程：高张力回复 + 随传播距离递增的空间阻尼衰减，拨弦干脆且波纹向两侧柔和消散。
      if (!still && dt > 0 && strEnergy > .003) {
        const subSteps = 4;
        const h = Math.min(dt, .033) / subSteps;
        const c2 = 2500, kRestore = 44, baseDamp = 3.1;
        for (let s = 0; s < subSteps; s++) {
          for (let i = 1; i < STR_N - 1; i++) {
            const edge = Math.min(i, STR_N - 1 - i);
            const edgeDamp = edge < 7 ? (7 - edge) * 1.4 : 0;
            const distFrac = Math.abs(i - pluckOriginIdx) / (STR_N * .42);
            const spreadDamp = distFrac * distFrac * 5.2;
            strAcc[i] = c2 * (strU[i - 1] - 2 * strU[i] + strU[i + 1]) - kRestore * strU[i] - (baseDamp + edgeDamp + spreadDamp) * strV[i];
          }
          for (let i = 1; i < STR_N - 1; i++) {
            strV[i] += strAcc[i] * h;
            strU[i] = clamp(strU[i] + strV[i] * h, -36, 36);
          }
          strU[0] = strU[STR_N - 1] = 0;
          strV[0] = strV[STR_N - 1] = 0;
        }
        let maxE = 0;
        for (let i = 1; i < STR_N - 1; i++) {
          const e = Math.abs(strU[i]) + Math.abs(strV[i]) * .02;
          if (e > maxE) maxE = e;
        }
        strEnergy = maxE;
        if (strEnergy <= .003) { strU.fill(0); strV.fill(0); strEnergy = 0; }
      }
      const wave = (t * 115 % (width + 440)) - 220;
      function lineY(x) {
        if (still) return horizon;
        const dx = x - wave;
        return horizon + Math.sin(x * .008 + t * .42) * 2.2 + Math.sin(x * .003 - t * .29) * .8 +
          Math.exp(-((dx / 130) ** 2)) * Math.sin(dx * .052 - t * 1.8) * 11 +
          sampleString(x);
      }
      // 主线加粗 50%（三层零模糊透明描边，兼顾 60fps 流畅度与暖金主轴存在感）。
      ctx.beginPath();
      ctx.moveTo(0, lineY(0));
      for (let x = 4; x <= width + 4; x += 4) ctx.lineTo(x, lineY(x));
      ctx.strokeStyle = waveGlow;
      ctx.globalAlpha = .17;
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.strokeStyle = waveInk;
      ctx.globalAlpha = .38;
      ctx.lineWidth = 6.8;
      ctx.stroke();
      ctx.globalAlpha = .95;
      ctx.lineWidth = 2.05;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (still) return;
      // 直接写合成层 translate（不再每帧写 CSS 变量 --line-y 触发全树样式重算），且仅在视口内节点变化超过 0.12px 时更新。
      for (const anchor of stageAnchors) {
        const sx = anchor.x - offset;
        if (sx < -80 || sx > width + 80) continue;
        const dy = lineY(sx) - horizon;
        if (Math.abs(dy - (anchor.lastY ?? 999)) > .12) {
          anchor.lastY = dy;
          anchor.ring.style.translate = '0 ' + dy.toFixed(1) + 'px';
        }
      }
      const holdEase = 1 - Math.exp(-dt * 12);
      for (const anchor of eventAnchors) {
        const targetHold = anchor.held ? 0 : 1;
        anchor.hold += (targetHold - anchor.hold) * holdEase;
        const sx = anchor.x - offset;
        if (sx < -280 || sx > width + 280) continue;
        const dy = (lineY(sx) - horizon) * anchor.hold;
        if (Math.abs(dy - (anchor.lastY ?? 999)) > .12) {
          anchor.lastY = dy;
          anchor.el.style.translate = '0 ' + dy.toFixed(2) + 'px';
        }
      }
      for (const anchor of tickAnchors) {
        const sx = anchor.x - offset;
        if (sx < -60 || sx > width + 60) continue;
        const dy = lineY(sx) - horizon;
        if (Math.abs(dy - (anchor.lastY ?? 999)) > .12) {
          anchor.lastY = dy;
          anchor.el.style.translate = '0 ' + dy.toFixed(1) + 'px';
        }
      }
      for (const anchor of yearAnchors) {
        const sx = anchor.x - offset;
        if (sx < -80 || sx > width + 80) continue;
        const dy = lineY(sx) - horizon;
        if (Math.abs(dy - (anchor.lastY ?? 999)) > .12) {
          anchor.lastY = dy;
          anchor.el.style.translate = '0 ' + dy.toFixed(1) + 'px';
        }
      }
      const sparkCol = waveSpark || '#fff0cf';
      ctx.strokeStyle = sparkCol;
      ctx.fillStyle = sparkCol;
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 7; i++) {
        const x = ((t * 43 + i * width / 7) % (width + 100)) - 50;
        if (x < -10 || x > width + 10) continue;
        ctx.globalAlpha = .32;
        ctx.beginPath();
        ctx.moveTo(x - 36, lineY(x - 36));
        for (let px = x - 30; px <= x - 12; px += 6) ctx.lineTo(px, lineY(px));
        ctx.stroke();
        ctx.globalAlpha = .78;
        ctx.beginPath();
        ctx.moveTo(x - 14, lineY(x - 14));
        for (let px = x - 10; px <= x; px += 5) ctx.lineTo(px, lineY(px));
        ctx.stroke();
        ctx.globalAlpha = .95;
        ctx.beginPath();
        ctx.arc(x, lineY(x), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (trailParticles.length) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = trailParticles.length - 1; i >= 0; i--) {
          const p = trailParticles[i];
          p.life -= dt;
          if (p.life <= 0) { trailParticles.splice(i, 1); continue; }
          p.x += p.vx * dt;
          p.y -= p.vy * dt;
          const ratio = p.life / p.max;
          const sparkle = .72 + .28 * Math.sin(t * 7 + p.ph);
          const sz = p.r * (1.2 + (1 - ratio) * .5) * sparkle;
          ctx.globalAlpha = Math.min(1, ratio * ratio * 1.15 * sparkle);
          ctx.drawImage(trailSprite, p.x - sz, p.y - sz, sz * 2, sz * 2);
        }
        ctx.restore();
      }
      // 暂停时停在当前这一帧；滚动/惯性滑行、琴弦尚在振动或光标星尘尚未散尽时持续平滑推进，恢复由 change() 接回循环。
      if (!paused() || scrollTarget !== null || Math.abs(dragVx) > 12 || strEnergy > .05 || trailParticles.length) schedule(true);
    }

    // P0-8：抽屉、灯箱、弹窗打开或窗口失焦时，波浪不再空转。
    const paused = () => !sheet.inert || lightbox.open || !!overlay.querySelector('dialog[open]') || !document.hasFocus();
    function schedule(loop = false) {
      if (!loop) urgent = true;
      if (!raf && !document.hidden && scene.isConnected) raf = requestAnimationFrame(draw);
    }
    function change() {
      cancelAnimationFrame(raf);
      raf = 0;
      previousTime = undefined;
      if (document.hidden) {
        pointerStageX = null;
        emphasizeStage();
      }
      if (isReduced()) {
        scrollTarget = null;
        dragVx = 0;
        for (const a of stageAnchors) { a.lastY = undefined; a.ring.style.removeProperty('translate'); }
        for (const a of eventAnchors) { a.lastY = undefined; a.el.style.removeProperty('translate'); }
        for (const a of tickAnchors) { a.lastY = undefined; a.el.style.removeProperty('translate'); }
        for (const a of yearAnchors) { a.lastY = undefined; a.el.style.removeProperty('translate'); }
      }
      if (isReduced() || document.hidden) {
        pointer.inside = false;
        trailParticles = [];
        strU.fill(0); strV.fill(0); strEnergy = 0;
        glow.classList.remove('on');
        Sky.pointer();
      }
      schedule();
    }
    // P0-7：只给本档案里还没入场过的节点播入场（首次进入时间线、新增的幕或精选）。
    // 已播过的节点直接静止显示，切页回来、按 P、记一笔后的重绘都不再闪。
    // 待入场节点先由 .reveal-pending 隐藏，在屏外 160px 就开始浮起。
    if (timelineSeen.slot !== current?.slotId) {
      timelineSeen.slot = current?.slotId;
      timelineSeen.keys.clear();
    }
    const reveal = new IntersectionObserver(entries => {
      let order = 0;
      for (const {target, isIntersecting} of entries) if (isIntersecting) {
        if (target.matches('.film-card')) target.style.setProperty('--d', order++ * 60 + 'ms');
        target.classList.add('film-revealed');
        target.classList.remove('reveal-pending');
        timelineSeen.keys.add(target.dataset.reveal);
        reveal.unobserve(target);
      }
    }, {root: scroller, rootMargin: '0px 160px', threshold: 0});
    for (const node of scroller.querySelectorAll('.film-stage, .stage-band, .film-card')) {
      const key = node.dataset.reveal;
      if (!key || timelineSeen.keys.has(key)) continue;
      if (isReduced()) { timelineSeen.keys.add(key); continue; }
      node.classList.add('reveal-pending');
      reveal.observe(node);
    }

    const blurObserver = document.documentElement.dataset.theme === 'c' ?
      observeCardBlur(scroller.querySelectorAll('.polaroid'), scroller) : null;

    function remeasure() {
      if (!mounted || !ctx) return;
      width = scene.clientWidth;
      height = scene.clientHeight;
      horizon = height * .5;
      const {left, top} = scene.getBoundingClientRect(), style = getComputedStyle(scene);
      bandInset = parseFloat(getComputedStyle(scroller).scrollPaddingLeft) || 22;
      sceneLeft = left;
      sceneTop = top;
      upperStem = parseFloat(style.getPropertyValue('--stem')) || 1;
      const lowerCard = eventAnchors.find(event => event.lower)?.card;
      lowerStem = lowerCard?.offsetTop || 1;
      // offset 尺寸保持未变换状态，已收拢的标题和已缩放的卡片也可直接重测。
      // 上轨只让开收拢后的标题和顶栏；完整标题靠 draw() 里的收拢避让，不再把卡片压成小方块。
      const heading = title.firstElementChild, sub = heading?.nextElementSibling;
      titleBox.left = title.offsetLeft;
      titleBox.right = title.offsetLeft + Math.max(heading?.offsetWidth || 0, sub?.offsetWidth || 0);
      titleBox.bottom = title.offsetTop + title.offsetHeight + 10;
      const lift = parseFloat(style.getPropertyValue('--title-lift')) || 38;
      const compactBottom = Math.max(70, title.offsetTop - lift + (heading?.offsetHeight || 0) * .6);
      for (const {card} of eventAnchors) {
        card.style.removeProperty('--photo-max');
        card.style.removeProperty('--photo-w');
        card.style.removeProperty('--photo-h');
        card.style.removeProperty('--card-fit-w');
        const pol = card.querySelector('.button.polaroid');
        pol?.classList.remove('side-note', 'mat');
      }
      const sizes = eventAnchors.map(({card, photo}) => [card.offsetWidth, card.offsetHeight, photo?.offsetHeight || 0]);
      const floor = .86;
      const fits = eventAnchors.map((event, i) => {
        const [w, h, photoH] = sizes[i];
        const room = event.lower ? height - 34 - horizon - lowerStem : horizon - upperStem - compactBottom - 14;
        const pol = event.card.querySelector('.button.polaroid');
        const isVideoCard = pol?.dataset.kind === 'video';
        const ar = parseFloat(event.photo?.style.getPropertyValue('--ar')) || 1.28;
        const chromeH = Math.max(82, h - photoH);
        // 竖屏/方图相纸（非视频）：按 Claude 方案——先走 Instax Mini 竖卡，空间放不下“照片+标题”时自动切横向「侧写卡」（左竖图右文字），永不裁切、下轨永不溢出。
        if (photoH && !isVideoCard && ar < 1.15) {
          const isPortrait = ar < .92;
          const minPh = isPortrait ? 158 : 136;
          let ph = isPortrait ? Math.min(220, 176 / ar) : 186;
          if (ph + chromeH > room) ph = room - chromeH;
          if (ph >= minPh) {
            const pw = Math.round(ph * ar);
            const cardW = Math.max(pw + 20, isPortrait ? 176 : pw + 20);
            const isMat = isPortrait && pw + 20 < 176;
            event.half = cardW / 2 + 6;
            event.top = horizon - upperStem - (ph + chromeH) - 20;
            return {fit: 1, photoMax: ph, photoW: pw, photoH: Math.round(ph), cardFitW: cardW, side: false, mat: isMat};
          }
          // 切为横向「侧写卡」
          const sidePh = Math.round(clamp(room - 24, 134, 218));
          const sidePw = Math.max(76, Math.round(sidePh * ar));
          const sideCardW = sidePw + 134 + 34;
          event.half = sideCardW / 2 + 6;
          event.top = horizon - upperStem - (sidePh + 24) - 20;
          return {fit: 1, photoMax: sidePh, photoW: sidePw, photoH: sidePh, cardFitW: sideCardW, side: true, mat: false};
        }
        // 横图或视频卡：按原比例自适应，空间紧张时等比微缩。
        const cut = room < h * floor && photoH ? Math.min(photoH - 56, h - room / floor) : 0;
        const fit = clamp(room / (h - cut), floor, 1);
        event.half = w * fit / 2 + 6;
        event.top = horizon - upperStem - (h - cut) * fit - 20;
        return {fit, photoMax: cut > 0 ? photoH - cut : 0, photoW: 0, photoH: 0, cardFitW: 0, side: false, mat: false};
      });
      const rooms = bandLabels.map(({band, el}) => band.offsetWidth - el.offsetWidth - 16);
      eventAnchors.forEach(({card}, i) => {
        const f = fits[i];
        const pol = card.querySelector('.button.polaroid');
        card.style.setProperty('--fit', f.fit.toFixed(3));
        if (f.photoMax) card.style.setProperty('--photo-max', f.photoMax.toFixed(1) + 'px');
        if (f.photoW) card.style.setProperty('--photo-w', f.photoW + 'px');
        if (f.photoH) card.style.setProperty('--photo-h', f.photoH + 'px');
        if (f.cardFitW) card.style.setProperty('--card-fit-w', f.cardFitW + 'px');
        pol?.classList.toggle('side-note', !!f.side);
        pol?.classList.toggle('mat', !!f.mat);
      });
      bandLabels.forEach((label, i) => {
        label.maxShift = Math.max(0, rooms[i]);
        label.band.classList.toggle('narrow', rooms[i] < 0);
      });
      if (rails) scrollRails(railOffset);
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      emphasizeStage();
      schedule();
    }
    let ratioRefit = 0;
    scroller.addEventListener('ll-ratio', () => {
      if (ratioRefit) return;
      ratioRefit = requestAnimationFrame(() => { ratioRefit = 0; remeasure(); });
    });
    const resize = new ResizeObserver(remeasure);
    resize.observe(scene);
    resize.observe(title);
    document.fonts.ready.then(remeasure);
    scroller.addEventListener('scroll', () => {
      emphasizeStage();
      schedule();
    }, {passive: true});
    return {
      change,
      close: () => {
        mounted = false;
        cancelAnimationFrame(ratioRefit);
        resize.disconnect();
        reveal.disconnect();
        blurObserver?.disconnect();
        cancelAnimationFrame(raf);
        Sky.pointer();
        document.removeEventListener('keydown', navigate);
      }
    };
  }

  const chronologicalActs = acts => [...acts].sort((a, b) => Number(!a.start) - Number(!b.start) ||
    L.dateStart(a.start).localeCompare(L.dateStart(b.start)) || a.id.localeCompare(b.id));
  function mobileTimeline() {
    const d = model(), acts = chronologicalActs(L.children(d));
    const placedBeats = d.beats.filter(b => b.actId);
    const selections = d.beats.filter(isBeatOnTimeline);
    const allYears = new Set();
    for (const a of acts) {
      if (a.start) allYears.add(a.start.slice(0, 4));
      if (a.end) allYears.add(a.end.slice(0, 4));
    }
    for (const b of d.beats) if (b.date) allYears.add(b.date.slice(0, 4));
    const sortedYears = [...allYears].filter(y => /^\d{4}$/.test(y)).sort();
    const yearSpan = sortedYears.length > 1 ? sortedYears[0] + ' — ' + sortedYears.at(-1) : (sortedYears[0] || '');

    const hero = block('header', 'm-tl-hero',
      p('人生记录本', 'm-tl-eyebrow'),
      h(d.meta.title || '我的人生记录本', 1),
      block('div', 'm-tl-sub', yearSpan && next('i', 'm-tl-span num', yearSpan),
        next('span', '', acts.length + ' 幕 · ' + placedBeats.length + ' 个瞬间')));

    const hasTimeline = acts.length > 0 || selections.length > 0;
    if (!hasTimeline) {
      return block('section', 'm-timeline', hero,
        block('div', 'm-tl-end',
          p('时间线从这里开始。点击底部中央「＋」记下第一笔，或新建第一幕。'),
          !readonly() && block('div', 'actions',
            btn('记一笔', () => openCapture(), 'primary'),
            btn('新建第一幕', () => insert('act', 'root'), 'subtle'))));
    }

    // 计算重叠幕（若本幕开始时间早于之前某幕的结束时间，则标识并行色轨）
    const railPalette = ['#c67b4b', '#6d8fc2', '#8f72bd', '#5ca689', '#c99b44'];
    const actRanges = acts.map((a, idx) => ({
      a, idx,
      start: a.start ? L.dateStart(a.start) : '',
      end: a.end ? L.dateEnd(a.end) : '9999-12-31',
      color: railPalette[idx % railPalette.length]
    }));

    const seenYears = new Set();
    const sections = [];
    let cardIndex = 0;

    actRanges.forEach((info, i) => {
      const {a, color} = info;
      const actBeats = d.beats.filter(b => b.actId === a.id).sort(L.beatDate);
      const showBeats = actBeats.filter(isBeatOnTimeline);
      const visibleBeats = showBeats.length ? showBeats : actBeats.slice(0, 4);
      const overlaps = actRanges.slice(0, i).filter(prev => prev.start && info.start && prev.end >= info.start);

      const stickyHead = next('button', 'm-act-sticky');
      stickyHead.type = 'button';
      const ys = a.start ? a.start.slice(0, 4) + (a.end ? '—' + a.end.slice(0, 4) : '—') : '';
      stickyHead.append(
        block('span', 'm-act-no', next('i', 'num', roman(i + 1))),
        block('span', 'm-act-meta',
          next('small', '', chapterName(i + 1)),
          next('strong', '', L.label(a))),
        block('span', 'm-act-y', ys && next('i', 'num', ys), next('em', '', actBeats.length + ' 个瞬间')));
      stickyHead.setAttribute('aria-label', chapterName(i + 1) + ' ' + L.label(a) + ' · ' + actSpan(a) + ' · ' + actBeats.length + ' 个瞬间');
      stickyHead.addEventListener('click', () => previewAct(a, actBeats, i + 1));

      const overlapStrip = overlaps.length ? block('div', 'm-overlap-strip',
        ...overlaps.map(ov => {
          const pill = next('button', 'm-overlap-pill');
          pill.type = 'button';
          const dot = next('i', 'm-overlap-dot');
          dot.style.setProperty('--rail-color', ov.color);
          pill.append(dot, next('span', '', '并行：' + L.label(ov.a)));
          pill.addEventListener('click', () => {
            const target = document.getElementById('m-act-' + ov.a.id);
            target?.scrollIntoView({behavior: isReduced() ? 'auto' : 'smooth', block: 'start'});
          });
          return pill;
        })) : null;

      const cardsHost = next('div', 'm-tl-cards' + (overlaps.length ? ' has-overlap' : ''));
      if (overlaps.length) cardsHost.style.setProperty('--rail-color', color);

      for (const beat of visibleBeats) {
        const y = beat.date ? beat.date.slice(0, 4) : '';
        if (y && !seenYears.has(y)) {
          seenYears.add(y);
          const yd = next('div', 'm-year-divider num', y);
          yd.dataset.year = y;
          cardsHost.append(yd);
        }
        const card = featuredCard(beat);
        const isRight = cardIndex % 2 === 1;
        const tiltDeg = ((cardIndex % 5) - 2) * 0.9;
        const wrap = block('div', 'm-tl-card-wrap' + (isRight ? ' is-right' : ''), card);
        wrap.style.setProperty('--m-tilt', tiltDeg.toFixed(2) + 'deg');
        cardsHost.append(wrap);
        cardIndex++;
      }

      if (!visibleBeats.length) {
        cardsHost.append(p('这一幕还没有精选瞬间，点击上方幕卡可查看全部。', 'muted'));
      }

      const sec = block('section', 'm-act-section', stickyHead, overlapStrip, cardsHost);
      sec.id = 'm-act-' + a.id;
      const actStartYear = a.start ? a.start.slice(0, 4) : '';
      if (actStartYear && !seenYears.has(actStartYear)) {
        seenYears.add(actStartYear);
        sec.dataset.year = actStartYear;
      }
      sections.push(sec);
    });

    const stream = block('div', 'm-tl-stream', next('i', 'm-tl-spine'), ...sections);
    const endCard = block('footer', 'm-tl-end',
      p('时光长卷已到此处 · 去看看一路同行的人'),
      btn('进入人物星图 →', () => go('starmap'), 'primary'));

    const tickCount = Math.min(sortedYears.length, 7);
    const ticks = Array.from({length: tickCount}, (_, k) => {
      const ratio = tickCount > 1 ? k / (tickCount - 1) : 0;
      const year = sortedYears[Math.round(ratio * (sortedYears.length - 1))];
      const tick = next('span', 'm-scrub-y num', year);
      tick.style.setProperty('--p', ratio.toFixed(4));
      tick.setAttribute('aria-hidden', 'true');
      return tick;
    });
    const scrubber = sortedYears.length > 1 ? block('div', 'm-scrubber',
      block('div', 'm-scrub-track', next('i', 'm-scrub-thumb')), ...ticks,
      next('span', 'm-scrub-bubble num', sortedYears[0])) : null;
    if (scrubber) scrubber.setAttribute('aria-label', '年份快速定位');

    const root = block('section', 'm-timeline', hero, stream, endCard, scrubber);
    mountVisual = () => {
      const unbind = scrubber && M?.bindScrubber(scrubber, sortedYears, year => {
        const anchor = root.querySelector('[data-year="' + CSS.escape(year) + '"]');
        if (anchor) anchor.scrollIntoView({behavior: 'auto', block: 'start'});
      });
      const thumb = scrubber?.querySelector('.m-scrub-thumb');
      let raf = 0;
      const follow = () => {
        raf = 0;
        if (!scrubber || scrubber.classList.contains('scrubbing')) return;
        const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
        const ratio = clamp(scrollY / max, 0, 1);
        if (thumb) thumb.style.top = (ratio * 100).toFixed(1) + '%';
        let best = null;
        for (const t of ticks) {
          const dist = Math.abs(Number(t.style.getPropertyValue('--p')) - ratio);
          if (!best || dist < best[1]) best = [t, dist];
        }
        for (const t of ticks) t.classList.toggle('on', t === best?.[0]);
      };
      const onScroll = () => { if (!raf) raf = requestAnimationFrame(follow); };
      if (scrubber) { addEventListener('scroll', onScroll, {passive: true}); follow(); }
      return {
        change() {},
        close() { unbind?.(); removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); }
      };
    };
    return root;
  }
  function timeline() {
    if (isMobileView()) return mobileTimeline();
    const d = model(), acts = L.children(d);
    const selections = d.beats.filter(isBeatOnTimeline);
    const {knots, eventX, ranges, worldEnd} = buildMap(d, selections);
    const {lanes, count} = assignLanes(ranges);
    const chapterOrder = chronologicalActs(acts);
    const chapters = new Map(chapterOrder.map((act, index) => [act.id, index + 1]));
    const yearAt = knot => String(new Date(knot.day * 86_400_000).getUTCFullYear()).padStart(4, '0');
    const firstYear = yearAt(knots[0]), lastYear = yearAt(knots.at(-1));
    const placedBeats = d.beats.filter(b => b.actId).length;
    const summary = block('p', 'timeline-sub', acts.length > 0 && block('span', 'num',
      firstYear, firstYear !== lastYear && ' — ' + lastYear, ' · '), acts.length + ' 幕 · ' + placedBeats + ' 个瞬间');
    const title = block('header', 'timeline-title', h(d.meta.title || '我的人生记录本', 1), summary);
    if (document.documentElement.dataset.theme === 'b') {
      const years = new Set();
      for (const {start, end} of [...d.acts, ...d.scenes]) {
        if (start) years.add(start.slice(0, 4));
        if (end) years.add(end.slice(0, 4));
      }
      for (const {date} of d.beats) if (date) years.add(date.slice(0, 4));
      const ordered = [...years].sort();
      if (ordered.length) title.dataset.span = ordered.length === 1 ? ordered[0] : ordered[0] + ' — ' + ordered.at(-1);
    }
    // 同轨首尾相连的幕（如 1998-2010 与 2010-2014）右侧留 8px 呼吸间隙，避免视觉叠压。
    const actMetrics = acts.map(a => {
      const {start, end} = ranges.get(a.id);
      return {a, lane: lanes.get(a.id), left: mapX(start, knots), right: mapX(end, knots)};
    });
    const byLane = new Map();
    for (const m of actMetrics) {
      if (!byLane.has(m.lane)) byLane.set(m.lane, []);
      byLane.get(m.lane).push(m);
    }
    for (const group of byLane.values()) {
      group.sort((x, y) => x.left - y.left);
      for (let i = 0; i < group.length - 1; i++) {
        if (group[i].right > group[i + 1].left - 8) {
          group[i].right = Math.max(group[i].left + 24, group[i + 1].left - 8);
        }
      }
    }
    const layout = actMetrics.map(({a, lane, left, right}) =>
      filmStage(a, d.beats.filter(b => b.actId === a.id), lane, chapters.get(a.id), left, right));
    const rails = block('div', 'stage-rails', block('div', 'stage-rail-tracks', ...layout.map(item => item.band)));
    rails.setAttribute('role', 'group');
    rails.setAttribute('aria-label', count > 2 ? '阶段带，可上下滚动查看更多轨道' : '阶段带');
    const events = selections.sort((a, b) => eventX.get(a.id) - eventX.get(b.id)).map((beat, index) => {
      const card = featuredCard(beat);
      card.dataset.reveal = 'b:' + beat.id;
      const event = block('div', 'film-event ' + (index % 2 ? 'lower' : 'upper'),
        next('span', 'stem'), next('span', 'event-dot'), card);
      event.style.left = eventX.get(beat.id) + 'px';
      event.style.setProperty('--tilt', (index % 5 - 2) * 1.1 + 'deg');
      return event;
    });
    const hasTimeline = acts.length > 0 || events.length > 0;
    const ticks = hasTimeline ? filmTicks(d, knots, ranges) : [];
    const world = block('div', '', ...layout.map(item => item.stage), acts.length > 0 && rails,
      ...ticks, ...events, ...(hasTimeline ? filmYears(knots) : []));
    world.id = 'world';
    world.style.setProperty('--world-end', worldEnd + 'px');
    const scroller = block('div', 'timeline-scroll', world);
    scroller.tabIndex = 0;
    scroller.setAttribute('aria-label', '横向人生时间线。滚轮、拖拽或左右方向键浏览');
    const canvas = next('canvas', 'timeline-wave');
    canvas.setAttribute('aria-hidden', 'true');
    const glow = next('div');
    glow.id = 'cursor-glow';
    glow.setAttribute('aria-hidden', 'true');
    const progress = next('i');
    const bubble = next('span', 'progress-bubble num');
    bubble.setAttribute('aria-hidden', 'true');
    const progressWrap = block('div', 'progress-wrap', block('div', 'progress-track', progress), bubble);
    progressWrap.title = '拖动快速定位年份';
    const blank = !hasTimeline && emptyPanel('时间线从这里开始', '新记录会先落在收件箱。',
      readonly() ? null : block('div', 'actions', btn('记一笔', () => openCapture(), 'primary'),
        btn('新建第一幕', () => insert('act', 'root'), 'subtle')));
    const railPagerBtn = count > 3 ? btn('重叠幕 1–3 / ' + count + ' 层 ↕', () => {}, 'rail-pager subtle tiny', '点击或悬停在幕带上滚动查看其余重叠幕') : null;
    const scene = block('section', 'timeline', glow, canvas, scroller, title,
      railPagerBtn,
      blank && block('div', 'timeline-empty', blank),
      hasTimeline && block('div', 'timeline-guide', p('滚轮漫游 / 拖拽 / ← → / [ ]'), progressWrap));
    scene.id = 'scene';
    scene.style.setProperty('--track-count', count);
    scene.dataset.lanes = count >= 4 ? 'many' : String(count);
    mountVisual = () => timelineMotion(scene, scroller, canvas, title, progress, glow, layout, knots);
    return scene;
  }
  function actPage(id) {
    const d = model(), a = d.acts.find(x => x.id === id);
    if (!a) return missing();
    const direct = d.beats.filter(b => b.actId === id && b.sceneId === null).sort(L.beatDate);
    const scenes = L.children(d, id).filter(x => L.kind(x) === 'scene');
    return block('article', 'reading ar-card', link('‹ 时间线', '', 'more'), p('幕 · ' + dateSpan(a), 'eyebrow'),
      h(L.label(a), 1), a.summary && p(a.summary, 'lead'),
      block('div', 'actions', link('在事件里打开', deskPath(id, id), 'button subtle'),
        !readonly() && btn('记一笔到这里', () => openCapture(id), 'primary')),
      direct.length > 0 && block('section', '', h('幕下的瞬间', 3), ...direct.map(beatRow)),
      ...scenes.map(s => block('section', '', h(L.label(s), 3), s.summary && p(s.summary, 'muted'),
        ...d.beats.filter(b => b.sceneId === s.id).sort(L.beatDate).map(beatRow))),
      direct.length === 0 && scenes.length === 0 && emptyPanel('这一幕还是空白', '从第一个瞬间开始。'));
  }
  function missing() {
    return emptyPanel('找不到这条记录', '它可能属于另一份档案或旧版本。', link('回时间线', '', 'button subtle'));
  }
  function mobilePeoplePage() {
    const d = model();
    const list = L.peopleStats(d, peopleSort);
    const configured = activePersonCategories(d);
    const used = [...new Set(d.persons.flatMap(person => person.categories))].filter(c => !configured.includes(c));
    const cats = [...configured, ...used].filter(c => list.some(({p: person}) => person.categories.includes(c)));
    if (category && !cats.includes(category)) category = '';
    const total = list.reduce((sum, r) => sum + r.count, 0);
    const sortBtn = btn(peopleSort === 'count' ? '按瞬间数 ⇅' : '按精选 ⇅', () => {
      peopleSort = peopleSort === 'count' ? 'featured' : 'count';
      render(true);
    }, 'm-pl-act', '切换人物排序方式');
    const catBtn = !readonly() ? btn('分类', () => openCategoryManager(), 'm-pl-act', '管理人物类别') : null;
    const head = block('header', 'm-pl-head',
      block('div', 'm-pl-kick', next('span', '', '03 人物 · 名录'),
        block('div', 'm-pl-head-acts', sortBtn, catBtn, !readonly() && btn('＋ 建档', () => editPerson(), 'm-pl-new', '新建人物档案'))),
      h('人物名录', 1),
      block('div', 'm-pl-meta', next('i', 'num', String(list.length)), next('span', '', '位故人'),
        next('i', 'num', String(total)), next('span', '', '个共同瞬间')));
    if (!list.length) {
      return block('div', 'm-people', head,
        emptyPanel('还没有人物可显示', '建档后，可在事件页把人物连到共同瞬间。'));
    }
    const input = next('input');
    input.type = 'search';
    input.placeholder = '搜索姓名、关系或一段回忆';
    input.setAttribute('aria-label', '搜索人物');
    const searchIcon = M?.svgIcon ? M.svgIcon([{tag: 'circle', cx: 11, cy: 11, r: 6.2}, {d: 'M15.6 15.6L20 20'}], 17) : next('span', '', '⌕');
    const search = block('label', 'm-pl-search', searchIcon, input);
    const empty = p('没有找到这位故人', 'm-pl-empty');
    const [yearStart, yearEnd] = archiveYears(d);
    const fitTagRows = [];
    const cards = list.map(({p: person, count, featured, linked}) => {
      const cat = person.categories[0] || '';
      const card = link('', 'person/' + person.id, 'person-tile m-pp');
      card.dataset.cat = cat;
      card.dataset.pid = person.id;
      card.style.setProperty('--c', mobileCatColor(cat));
      const frame = portrait(person, 'pc-portrait m-pp-portrait', 'xl');
      const tagsRow = next('div', 'm-pp-tags');
      const catList = person.categories.filter(Boolean);
      const tagEls = catList.map(c => {
        const pill = next('span', 'm-pp-tag', c);
        pill.style.setProperty('--c', mobileCatColor(c));
        return pill;
      });
      const morePill = next('span', 'm-pp-tag-more');
      morePill.hidden = true;
      tagsRow.append(...tagEls, morePill);
      if (catList.length > 0) {
        fitTagRows.push(() => {
          if (!tagsRow.isConnected || card.hidden) return;
          const avail = tagsRow.clientWidth;
          if (avail <= 0) return;
          for (const el of tagEls) el.hidden = false;
          morePill.hidden = true;
          if (tagsRow.scrollWidth <= avail + 1) return;
          const gap = 5;
          let overflow = 0;
          for (let i = tagEls.length - 1; i >= 1; i--) {
            tagEls[i].hidden = true;
            overflow++;
            morePill.textContent = '+' + overflow;
            morePill.hidden = false;
            if (tagsRow.scrollWidth <= avail + 1) break;
          }
          if (tagsRow.scrollWidth > avail + 1 && tagEls.length > 1) {
            morePill.style.marginLeft = '0';
          }
          void gap;
        });
      }
      const desc = (person.role || '').trim() || (person.view || '').trim() || '还没写一句话角色';
      const hasDesc = !!((person.role || '').trim() || (person.view || '').trim());
      const years = [...new Set(linked.filter(beat => beat.date).map(beat => yearOf(beat.date)))];
      const axis = block('span', 'pc-years',
        block('span', 'pc-year-track', next('i', 'track'), ...years.map(year => {
          const dot = next('i', 'dot');
          dot.title = String(year);
          const position = yearStart === yearEnd && year === yearEnd ? .5 : (year - yearStart) / Math.max(1, yearEnd - yearStart);
          dot.style.left = clamp(position, 0, 1) * 100 + '%';
          return dot;
        })),
        block('span', 'pc-year-labels num', next('span', '', yearStart), yearStart !== yearEnd && next('span', '', yearEnd)));
      axis.title = '共同经历年份：' + (years.join('、') || '尚无已注明日期的瞬间');
      axis.setAttribute('role', 'img');
      axis.setAttribute('aria-label', axis.title);
      card.append(
        frame,
        block('div', 'pc-body m-pp-body',
          catList.length > 0 && tagsRow,
          next('strong', 'pc-name m-pp-n', person.name || '未命名'),
          p(desc, 'pc-role m-pp-s' + (hasDesc ? '' : ' empty')),
          block('div', 'pc-stats m-pp-stats',
            block('span', '', next('b', 'num', String(count)), '共同瞬间'),
            block('span', '', next('b', 'num', String(featured)), '精选')),
          axis));
      card.dataset.search = [person.name, person.role, person.view, ...person.categories].join(' ').toLowerCase();
      card.dataset.cats = JSON.stringify(person.categories);
      return card;
    });
    const grid = block('div', 'm-pl-grid', ...cards);
    const runFitTags = () => { for (const fn of fitTagRows) fn(); };
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const card of cards) {
        const ok = (!category || JSON.parse(card.dataset.cats).includes(category)) && (!q || card.dataset.search.includes(q));
        card.hidden = !ok;
        if (ok) shown++;
      }
      empty.hidden = shown > 0;
      requestAnimationFrame(runFitTags);
    };
    const chips = block('div', 'm-pl-chips', ...[['', '全部'], ...cats.map(c => [c, c])].map(([value, text]) => {
      const chip = next('button', 'm-pl-chip' + (value === category ? ' on' : ''));
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(value === category));
      if (value) {
        chip.style.setProperty('--c', mobileCatColor(value));
        chip.append(next('i'));
      }
      chip.append(text);
      chip.addEventListener('click', () => {
        category = value;
        for (const other of chips.children) {
          const on = other === chip;
          other.classList.toggle('on', on);
          other.setAttribute('aria-pressed', String(on));
        }
        apply();
      });
      return chip;
    }));
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', '人物类别');
    input.addEventListener('input', apply);
    apply();
    const page = block('div', 'm-people', head, search, chips, grid, empty,
      block('div', 'm-pl-end', next('i', 'num', list.length + ' people'), next('span', '', '每个名字都是一段故事')));
    mountVisual = () => {
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(runFitTags) : null;
      ro?.observe(grid);
      document.fonts?.ready?.then(() => { if (grid.isConnected) runFitTags(); });
      return {close: () => ro?.disconnect()};
    };
    return page;
  }
  function peoplePage() {
    if (isMobileView()) return mobilePeoplePage();
    const d = model();
    const list = L.peopleStats(d, peopleSort);
    const configuredCats = activePersonCategories(d);
    const usedCats = [...new Set(d.persons.flatMap(person => person.categories))].filter(c => !configuredCats.includes(c));
    const categories = [...configuredCats, ...usedCats];
    if (category && !categories.includes(category)) category = '';
    const years = archiveYears(d);
    const subtitleText = matched => (category ? matched + ' / ' + list.length : list.length) + ' 位 · ' +
      (peopleSort === 'count' ? '按共同瞬间数排序' : '按精选瞬间优先排序');
    const matchedInitial = list.filter(({p}) => !category || p.categories.includes(category)).length;
    const subtitle = p(subtitleText(matchedInitial), 'muted');
    const tiles = list.map((record, index) => {
      const tile = personTile(record, years);
      // P1-22：入场延迟封顶 11*40ms，不再让后排卡片干等两秒。
      tile.style.setProperty('--d', Math.min(index, 11) * 40 + 'ms');
      tile.dataset.cats = JSON.stringify(record.p.categories);
      tile.hidden = !!category && !record.p.categories.includes(category);
      tilt(tile, theme().tilt * .7);
      // P2-9：点击人物卡进详情时标记肖像飞行目标。
      tile.addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || isReduced()) return;
        portraitFlyId = record.p.id;
      });
      return tile;
    });
    const grid = list.length ? block('div', 'person-grid', ...tiles) : null;
    const emptyFilter = p('这个类别下还没有人物。', 'muted people-empty-filter');
    emptyFilter.hidden = matchedInitial > 0 || !list.length;
    // P1-22：类别筛选原地切换 hidden，用独立 translate 属性做 FLIP 补位，不重建整页。
    function filterByCategory(nextCat) {
      category = nextCat;
      for (const btnEl of catChips.children) btnEl.setAttribute('aria-pressed', String(btnEl.dataset.key === '类别:' + category));
      const before = !isReduced() && grid ? new Map(tiles.filter(t => !t.hidden).map(t => [t, t.getBoundingClientRect()])) : null;
      let shownCount = 0;
      for (const tile of tiles) {
        const cats = JSON.parse(tile.dataset.cats || '[]');
        const show = !category || cats.includes(category);
        tile.hidden = !show;
        if (show) shownCount++;
      }
      subtitle.textContent = subtitleText(shownCount);
      emptyFilter.hidden = shownCount > 0;
      if (!before || !grid) return;
      for (const tile of tiles) {
        if (tile.hidden) continue;
        const prev = before.get(tile);
        if (prev) {
          const cur = tile.getBoundingClientRect();
          const dx = prev.left - cur.left, dy = prev.top - cur.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            tile.animate([{translate: dx + 'px ' + dy + 'px'}, {translate: '0 0'}],
              {duration: 360, easing: 'cubic-bezier(.22, 1, .36, 1)'});
          }
        } else {
          tile.animate([{opacity: 0, translate: '0 12px'}, {opacity: 1, translate: '0 0'}],
            {duration: 280, easing: 'cubic-bezier(.22, 1, .36, 1)'});
        }
      }
    }
    const catChips = choiceGroup('类别', 'filter-chips', [['', '全部'], ...categories.map(value => [value, value])], category, filterByCategory);
    let manageBtn = null;
    if (!readonly()) {
      manageBtn = btn('', () => openCategoryManager(), 'cat-manage-btn', '管理人物类别');
      manageBtn.setAttribute('aria-label', '管理人物类别');
      const gear = next('i', 'ico-gear');
      gear.setAttribute('aria-hidden', 'true');
      manageBtn.append(gear, next('span', 'cat-manage-label', '管理人物类别'));
    }
    const catFilterRow = block('div', 'cat-filter-row', catChips, manageBtn);
    const page = block('div', 'people-page',
      block('header', 'people-heading', p('03 人物', 'eyebrow'), h(theme().peopleLabel === '出场' ? '出场人物' : theme().peopleLabel === '同行' ? '同行星谱' : '一起走过的人', 1), subtitle),
      block('div', 'collection-bar',
        choiceGroup('排序', 'seg', [['featured', '精选优先'], ['count', '共同瞬间数优先']], peopleSort, v => { peopleSort = v; render(); }),
        catFilterRow,
        block('div', 'actions collection-actions', link('打开星图 →', 'starmap', 'button subtle'),
          !readonly() && btn('＋ 建人物档案', () => editPerson(), 'primary'))),
      grid ? block('div', 'person-grid-wrap', grid, emptyFilter) :
        emptyPanel('还没有人物可显示', '建档后，可在事件页把人物连到共同瞬间。'));
    if (list.length > 0 && document.documentElement.dataset.theme === 'c') {
      mountVisual = () => {
        const observer = observeCardBlur(page.querySelectorAll('.person-grid > .person-tile'));
        return {close: () => observer.disconnect()};
      };
    }
    return page;
  }
  function choiceGroup(label, cls, options, active, update) {
    const group = block('div', cls, ...options.map(([value, text, note]) => {
      const button = btn(text, () => {
        if (value !== active) update(value);
      }, cls === 'seg' ? '' : 'fchip');
      button.dataset.key = label + ':' + value;
      button.setAttribute('aria-pressed', String(value === active));
      if (note) button.append(next('small', 'theme-note', note));
      return button;
    }));
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    return group;
  }
  function starmapPage() {
    const list = L.peopleStats(model());
    const categories = new Set(list.map(({p: person}) => starCategory(person)));
    const searchInput = next('input', 'sm-search');
    searchInput.type = 'search';
    searchInput.placeholder = '找人… (/ 快捷键)';
    searchInput.setAttribute('aria-label', '搜索星图中的人物');
    const resetBtn = btn('复位', () => {}, 'tiny subtle sm-reset', '恢复星辰默认排布');
    const controls = list.length > 0 && block('div', 'sm-tools', searchInput, resetBtn);
    const configured = activePersonCategories();
    const legendCats = [...new Set([...configured, ...categories])].filter(cat => categories.has(cat));
    const legend = block('div', 'sm-legend', ...legendCats.map(cat => {
      const button = btn('', () => {
        const nextCat = viewport.dataset.focusCat === cat ? '' : cat;
        if (nextCat) viewport.dataset.focusCat = nextCat;
        else delete viewport.dataset.focusCat;
        for (const item of legend.children) item.setAttribute('aria-pressed', String(item.dataset.cat === nextCat));
        for (const star of viewport.querySelectorAll('.sky-node')) {
          star.classList.toggle('category-dim', !!nextCat && star.dataset.cat !== nextCat);
        }
        // P2-13：类别聚焦时把非该类别的连线也一并压暗。
        mapApi.syncCategoryEdges(nextCat);
      }, 'sky-category');
      button.dataset.cat = cat;
      const customColor = starCategoryColor(cat);
      if (customColor) button.style.setProperty('--c', customColor);
      button.setAttribute('aria-pressed', 'false');
      button.append(next('i'), cat);
      return button;
    }));
    legend.setAttribute('role', 'group');
    legend.setAttribute('aria-label', '人物类别');
    const heading = block('header', 'starmap-heading', link('‹ 人物名录', 'people', 'more'),
      h('人物星图', 1), list.length > 0 && p('悬停或聚焦预览 · 点击查看档案 · 拖动星辰', 'muted'),
      controls, list.length > 0 && legend,
      list.length > 0 && p('星越亮，精选与共同瞬间越多。连线越亮，两人的共同瞬间越多。', 'sm-note'));
    const mapApi = starMap(list, heading, {searchInput, resetBtn, focusId: params().get('focus') || ''});
    const map = mapApi.wrap, viewport = map.querySelector('.sky-viewport');
    const adj = next('button', 'm-adj' + (mobileStarEdit ? ' on' : ''));
    adj.type = 'button';
    adj.setAttribute('aria-pressed', String(mobileStarEdit));
    adj.append(next('i'), mobileStarEdit ? '完成排布' : '调整排布');
    adj.addEventListener('click', () => { mobileStarEdit = !mobileStarEdit; render(true); });
    const mSearch = next('input', 'm-star-search');
    mSearch.type = 'search';
    mSearch.placeholder = '找人…';
    mSearch.setAttribute('aria-label', '在星图中搜索人物');
    mSearch.addEventListener('input', () => {
      searchInput.value = mSearch.value;
      searchInput.dispatchEvent(new Event('input', {bubbles: true}));
    });
    const mReset = btn('复位', () => {
      resetBtn.click();
    }, 'm-adj m-star-reset', '恢复默认星图排布');
    const mTools = list.length > 0 ? block('div', 'm-star-tools',
      next('span', 'm-star-kick', mobileStarEdit ? '拖动星辰' : '04 星图'),
      mSearch,
      block('div', 'm-star-btns', mobileStarEdit && mReset, adj)) : null;
    const mTip = list.length > 0 ? p(mobileStarEdit ? '拖动星辰，松手即保存位置' : '轻点星辰 · 看 TA 的速览', 'm-star-tip') : null;
    if (mobileStarEdit) map.dataset.adjust = '1';
    return block('section', 'starmap-page', heading, mTools, map, mTip,
      list.length === 0 && emptyPanel('还没有人物', '建档后，可在事件页把人物连到共同瞬间。',
        link('打开人物名录', 'people', 'button subtle')));
  }
  const DEFAULT_PERSON_CATEGORIES = ['亲人', '同学', '朋友', 'TA'];
  const activePersonCategories = (d = model()) =>
    Array.isArray(d?.meta?.personCategories) ? [...d.meta.personCategories] : [...DEFAULT_PERSON_CATEGORIES];
  const CUSTOM_STAR_PALETTE = ['#ffbf7a', '#f4e7a6', '#ffd9b8', '#ff9fb4', '#9fc6ff', '#c7a6ff', '#8fe3c8', '#ffe27a'];
  function starCategoryColor(cat, d = model()) {
    const saved = d?.meta?.personCategoryColors?.[cat];
    if (saved) return saved;
    if (cat === 'TA') return '#ff9eb5';
    if (['亲人', '朋友', '同学', '同事', '老师', '邻居', '其他'].includes(cat)) return '';
    let h = 0;
    for (const ch of String(cat || '')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    return CUSTOM_STAR_PALETTE[h % CUSTOM_STAR_PALETTE.length];
  }
  const starCategory = person => person.categories?.[0] || '其他';
  const yearOf = date => Number(date.slice(0, 4));
  function archiveYears(d) {
    const end = new Date().getFullYear();
    let start = end;
    for (const item of [...d.acts, ...d.scenes, ...d.beats]) {
      for (const date of [item.start, item.end, item.date]) if (date) start = Math.min(start, yearOf(date));
    }
    return [start, end];
  }
  function portrait(person, cls, size, load) {
    const face = avatar(person, size, load);
    face.setAttribute('aria-hidden', 'true');
    const image = face.querySelector('img');
    if (image) { image.alt = ''; image.draggable = false; }
    const portraitFrame = block('span', cls, face, next('i', 'pc-orbit'), next('i', 'tape'));
    if (cls !== 'pc-portrait') portraitFrame.dataset.cat = starCategory(person);
    return portraitFrame;
  }
  function personTile({p: person, count, featured, linked}, [start, end], {load, interactive = true} = {}) {
    const years = [...new Set(linked.filter(beat => beat.date).map(beat => yearOf(beat.date)))];
    const axis = block('span', 'pc-years',
      block('span', 'pc-year-track', next('i', 'track'), ...years.map(year => {
        const dot = next('i', 'dot');
        dot.title = String(year);
        const position = start === end && year === end ? .5 : (year - start) / Math.max(1, end - start);
        dot.style.left = clamp(position, 0, 1) * 100 + '%';
        return dot;
      })),
      block('span', 'pc-year-labels num', next('span', '', start), start !== end && next('span', '', end)));
    axis.title = '共同经历年份：' + (years.join('、') || '尚无已注明日期的瞬间');
    axis.setAttribute('role', 'img');
    axis.setAttribute('aria-label', axis.title);
    // P1-22：类别最多显示 2 个，其余收成 +N；角色行固定两行高，未填给斜体占位。
    const catText = person.categories.length > 2 ?
      person.categories.slice(0, 2).join(' · ') + ' · +' + (person.categories.length - 2) :
      person.categories.join(' · ');
    const catsEl = next('span', 'pc-cats', catText);
    if (person.categories.length > 2) catsEl.title = person.categories.join(' · ');
    const roleEl = p(person.role.trim() || '还没写一句话角色', 'pc-role' + (person.role.trim() ? '' : ' empty'));
    const tile = block(interactive ? 'a' : 'div', 'person-tile', portrait(person, 'pc-portrait', 'xl', load),
      block('div', 'pc-body', catsEl,
        next('strong', 'pc-name', person.name || '未命名'), roleEl,
        block('div', 'pc-stats', block('span', '', next('b', 'num', count), '共同瞬间'),
          block('span', '', next('b', 'num', featured), '精选')), axis));
    tile.dataset.cat = person.categories[0] || '';
    tile.dataset.pid = person.id;
    if (interactive) {
      tile.href = rootHash + 'person/' + person.id;
      tile.dataset.key = 'tile-' + person.id;
    }
    return tile;
  }
  function skyPerson(record) {
    const {p: person, count, featured, linked} = record;
    const recent = [...linked].sort((a, b) =>
      (b.date || b.createdAt).localeCompare(a.date || a.createdAt)).slice(0, 3);
    const fmtDate = d => d ? d.replace(/-/g, ' · ') : '日期未填';
    return [
      block('div', 'peek-head', avatar(person, 'peek-avatar'), block('div', 'peek-title',
        next('strong', '', person.name), next('span', '', person.role || '角色未填写'))),
      next('p', 'peek-quote' + (person.view ? '' : ' empty'), person.view || '还没有写下「我眼中的 TA」'),
      block('p', 'peek-count', next('b', 'num', count), ' 个共同瞬间 · ', next('b', 'num', featured), ' 个精选'),
      recent.length > 0 && block('ul', 'peek-events', ...recent.map(b => block('li', b.featured ? 'is-important' : '',
        next('time', 'num', fmtDate(b.date)), next('span', '', L.label(b))))),
      p('点击星星查看人物档案 →', 'peek-hint')
    ].filter(Boolean);
  }

  function mobileSkyPerson({p: person, count, linked}, onClose) {
    const recent = [...linked].sort((a, b) =>
      (b.date || b.createdAt).localeCompare(a.date || a.createdAt)).slice(0, 2);
    const cat = person.categories[0] || '';
    const close = next('button', 'm-pk-x', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '收起速览');
    close.addEventListener('click', e => { e.stopPropagation(); onClose(); });
    const role = next('em', '', [cat, person.role].filter(Boolean).join(' · ') || '角色未填写');
    role.style.setProperty('--c', mobileCatColor(cat));
    const go2 = btn('查看人物详情 →', () => go('person/' + person.id), 'm-pk-go');
    return [close,
      block('div', 'm-pk-h', avatar(person, 'm-pk-av'), block('div', 'm-pk-t', next('strong', '', person.name), role),
        block('span', 'm-pk-n', next('i', 'num', String(count)), next('span', '', '个瞬间'))),
      person.view && p(person.view, 'm-pk-q'),
      recent.length > 0 && next('span', 'm-pk-k', '最近共同瞬间'),
      recent.length > 0 && block('ul', 'm-pk-l', ...recent.map(b => block('li', '',
        next('time', 'num', b.date ? b.date.replace(/-/g, '.') : '日期未填'), next('span', '', L.label(b))))),
      go2].filter(Boolean);
  }
  function galaxyMotion(viewport, trail, lines) {
    const g = trail.getContext('2d');
    const sprite = next('canvas');
    sprite.width = sprite.height = 40;
    const ink = sprite.getContext('2d');
    let raf = 0, lastFrame, pointer;
    let particles = [], width = 0, height = 0;
    if (ink) {
      const tint = document.documentElement.dataset.theme === 'c' ? '190,215,255' : '255,220,170';
      const light = ink.createRadialGradient(20, 20, 0, 20, 20, 20);
      light.addColorStop(0, 'rgb(' + tint + ')');
      light.addColorStop(1, 'rgba(' + tint + ',0)');
      ink.fillStyle = light;
      ink.fillRect(0, 0, 40, 40);
    }
    function frame(now) {
      raf = 0;
      if (document.hidden || isReduced()) return;
      const elapsed = lastFrame === undefined ? 34 : now - lastFrame;
      if (elapsed < 33) { schedule(); return; }
      const frames = elapsed / (1000 / 60);
      lastFrame = now;
      if (pointer) {
        Sky.parallax(...pointer);
        // P2-13：连线层做轻度反向微视差，拉开夜空景深。
        if (lines) lines.style.translate = (-pointer[0] * 10).toFixed(1) + 'px ' + (-pointer[1] * 10).toFixed(1) + 'px';
        pointer = undefined;
      }
      if (g) {
        g.clearRect(0, 0, width, height);
        g.globalCompositeOperation = 'lighter';
        for (let i = particles.length - 1; i >= 0; i--) {
          const particle = particles[i];
          particle.life -= .028 * frames;
          if (particle.life <= 0) { particles.splice(i, 1); continue; }
          particle.x += particle.vx * frames;
          particle.y += particle.vy * frames;
          const r = particle.radius;
          g.globalAlpha = particle.life;
          g.drawImage(sprite, particle.x - r, particle.y - r, r * 2, r * 2);
        }
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }
      if (particles.length) schedule();
      else lastFrame = undefined;
    }
    function schedule() {
      if (!raf && !document.hidden && !isReduced()) raf = requestAnimationFrame(frame);
    }
    function pointerMove(event) {
      if (!width || !height || event.pointerType === 'touch' || isReduced() || document.hidden) return;
      const rect = viewport.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      pointer = [clamp(x / width - .5, -.5, .5), clamp(y / height - .5, -.5, .5)];
      if (g && ink) {
        for (let i = 0; i < 2; i++) particles.push({x, y, life: .9, radius: 3 * (1 + Math.random() * 2.2),
          vx: (Math.random() - .5) * .6, vy: (Math.random() - .5) * .6 + .2});
        if (particles.length > 90) particles.splice(0, particles.length - 90);
      }
      schedule();
    }
    function pointerLeave() {
      pointer = undefined;
      if (lines) lines.style.removeProperty('translate');
      Sky.parallax(0, 0);
    }
    function change() {
      cancelAnimationFrame(raf);
      raf = 0;
      lastFrame = undefined;
      particles = [];
      g?.clearRect(0, 0, width, height);
      pointerLeave();
    }
    viewport.addEventListener('pointermove', pointerMove);
    viewport.addEventListener('pointerleave', pointerLeave);
    return {
      resize(w, h, dpr) {
        change();
        width = w;
        height = h;
        trail.width = Math.round(width * dpr);
        trail.height = Math.round(height * dpr);
        g?.setTransform(dpr, 0, 0, dpr, 0, 0);
      },
      change,
      close() {
        change();
        viewport.removeEventListener('pointermove', pointerMove);
        viewport.removeEventListener('pointerleave', pointerLeave);
      }
    };
  }

  function starMap(rawList, heading, {searchInput, resetBtn, focusId = ''} = {}) {
    // Obsidian 风格环形星团：按重要性（精选、共同瞬间、关系度）降序排布，越重要的人越靠近圆心。
    const rawAdj = rawList.map(() => new Map());
    const rawShared = new Map();
    rawList.forEach(({linked}, index) => {
      for (const b of linked) {
        if (!rawShared.has(b.id)) rawShared.set(b.id, []);
        rawShared.get(b.id).push(index);
      }
    });
    for (const grp of rawShared.values()) {
      for (let a = 0; a < grp.length; a++) for (let b = a + 1; b < grp.length; b++) {
        const i = grp[a], j = grp[b];
        rawAdj[i].set(j, (rawAdj[i].get(j) || 0) + 1);
        rawAdj[j].set(i, (rawAdj[j].get(i) || 0) + 1);
      }
    }
    const importanceOf = i => rawList[i].featured * 3 + rawList[i].count * 1.2 + rawAdj[i].size * .8;
    const orderedIdx = rawList.map((_, i) => i).sort((a, b) =>
      importanceOf(b) - importanceOf(a) || rawList[b].featured - rawList[a].featured ||
      rawList[b].count - rawList[a].count || rawList[a].p.id.localeCompare(rawList[b].p.id));
    const list = orderedIdx.map(i => rawList[i]);

    const orbit = next('i', 'sky-orbit');
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const meshSvg = document.createElementNS(SVG_NS, 'svg');
    meshSvg.setAttribute('class', 'sky-self-mesh');
    meshSvg.setAttribute('aria-hidden', 'true');
    const lines = block('span', 'sky-edges', orbit, meshSvg), trail = next('canvas', 'sky-trail');
    for (const layer of [lines, trail]) layer.setAttribute('aria-hidden', 'true');
    const grid = block('div', 'star-links', lines);
    const peekBody = next('div', 'peek-body');
    const peek = block('aside', 'sky-peek', peekBody);
    peek.id = 'sky-peek';
    const scroll = block('div', 'sky-scroll', grid);
    const viewport = block('div', 'sky-viewport', trail, scroll, peek);
    const wrap = block('div', 'star-map', viewport);
    let active, hovered, focus, pinned = null, selfActive = false, selfHovered = false, selfPinned = false;
    let peekTimer = 0, leavePeekTimer = 0, pinTimer = 0, drag, skipClick, resetRaf = 0;
    let width = 0, height = 0;
    const field = {left: 0, top: 0, right: 0, bottom: 0};
    const slotId = current.slotId;
    if (!skyPositions.has(slotId)) skyPositions.set(slotId, new Map());
    const positions = skyPositions.get(slotId);

    const shared = new Map();
    list.forEach(({linked}, index) => {
      for (const b of linked) {
        if (!shared.has(b.id)) shared.set(b.id, []);
        shared.get(b.id).push(index);
      }
    });
    const adjacent = list.map(() => new Map());
    for (const group of shared.values()) {
      group.forEach((i, index) => {
        for (let k = index + 1; k < group.length; k++) {
          const j = group[k];
          const count = (adjacent[i].get(j) || 0) + 1;
          adjacent[i].set(j, count);
          adjacent[j].set(i, count);
        }
      });
    }
    const edges = adjacent.flatMap((neighbors, i) => [...neighbors].filter(([j]) => i < j).map(([j, count]) => {
      const el = block('i', 'sky-edge', next('b'));
      el.style.setProperty('--w', Math.min(1, .35 + count * .22));
      return {i, j, count, el};
    }));
    lines.append(...edges.map(({el}) => el));
    const majorCount = Math.max(2, Math.ceil(list.length * .35));
    const stars = list.map((record, rank) => {
      const {p: person, count, featured} = record;
      const score = featured * 2.4 + count + adjacent[rank].size * .6;
      const major = rank < majorCount;
      let seed = 0;
      for (const c of person.id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
      const star = next('button', 'sky-node');
      star.type = 'button';
      star.dataset.cat = starCategory(person);
      star.dataset.pid = person.id;
      if (major) star.dataset.tier = 'major';
      star.setAttribute('aria-label', person.name + '，' + count + ' 个共同瞬间。打开人物档案');
      const starEl = block('span', 'sky-star',
        next('i', 'star-halo'),
        next('i', 'star-ripple r1'),
        next('i', 'star-ripple r2'),
        major && next('i', 'star-flare'),
        next('i', 'star-core'));
      starEl.dataset.cat = star.dataset.cat;
      const customStarColor = starCategoryColor(star.dataset.cat);
      if (customStarColor) starEl.style.setProperty('--c', customStarColor);
      const disc = block('span', 'sky-disc', starEl);
      disc.setAttribute('aria-hidden', 'true');
      star.append(disc, next('span', 'sky-name', person.name));
      // 小而璀璨的亮星：核心保持 4.5px~9.5px 精致针尖，靠高纯度白核与细锐星芒凸显存在感。
      star.style.setProperty('--s', (4.5 + Math.min(5, score * .38)).toFixed(1) + 'px');
      star.style.setProperty('--tw', (1.9 + (seed % 20) / 10).toFixed(1) + 's');
      star.style.setProperty('--twd', (-((seed >>> 5) % 40) / 10).toFixed(1) + 's');
      grid.append(star);
      return {id: person.id, rank, seed, cat: star.dataset.cat, el: star, x: 0, y: 0, baseX: 0, baseY: 0, radius: 24};
    });

    // 角落「我自己」常明星：不进人物名录、不进事件标签，选中时以曲线星网织连所有人。
    const selfData = selfProfile();
    const selfEl = next('button', 'sky-node is-self-star');
    selfEl.type = 'button';
    selfEl.dataset.self = '1';
    const selfName = selfData.name.trim() || '我';
    selfEl.setAttribute('aria-label', selfName + '（我自己）· 悬停或点击点亮全域星网');
    const selfStarEl = block('span', 'sky-star is-self-core',
      next('i', 'star-halo'),
      next('i', 'star-ripple r1'),
      next('i', 'star-ripple r2'),
      next('i', 'star-flare'),
      next('i', 'star-core'));
    const selfDisc = block('span', 'sky-disc', selfStarEl);
    selfDisc.setAttribute('aria-hidden', 'true');
    selfEl.append(selfDisc, next('span', 'sky-name', selfName));
    selfEl.style.setProperty('--s', '9.2px');
    selfEl.style.setProperty('--tw', '2.5s');
    selfEl.style.setProperty('--twd', '-0.6s');
    grid.append(selfEl);
    const selfStar = {el: selfEl, x: 0, y: 0, baseX: 0, baseY: 0, radius: 28};

    function renderSelfMesh() {
      const gw = grid.clientWidth, gh = grid.offsetHeight;
      if (!gw || !gh || !stars.length) { meshSvg.replaceChildren(); return; }
      meshSvg.setAttribute('viewBox', '0 0 ' + gw + ' ' + gh);
      const frag = document.createDocumentFragment();
      const added = new Set();
      const addCurve = (ax, ay, bx, by, bend, cls) => {
        const dx = bx - ax, dy = by - ay, dist = Math.hypot(dx, dy);
        if (dist < 4) return;
        const mx = (ax + bx) * .5, my = (ay + by) * .5;
        const nx = -dy / dist, ny = dx / dist;
        const cx = mx + nx * bend, cy = my + ny * bend;
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('class', cls);
        path.setAttribute('d', 'M ' + ax.toFixed(1) + ' ' + ay.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + bx.toFixed(1) + ' ' + by.toFixed(1));
        frag.append(path);
      };
      // 1. 从角落「我」延伸出的柔和弧形母丝，接入星团外缘/核心枢纽星（非放射状直线）
      const byDistToSelf = stars.map((s, idx) => ({idx, d: Math.hypot(s.x - selfStar.x, s.y - selfStar.y)}))
        .sort((a, b) => a.d - b.d);
      const anchorCount = Math.min(stars.length, Math.max(3, Math.min(5, Math.ceil(stars.length * .4))));
      const anchors = new Set();
      for (let k = 0; k < byDistToSelf.length && anchors.size < anchorCount; k++) {
        if (k < 2 || k % 2 === 0 || anchors.size < 3) anchors.add(byDistToSelf[k].idx);
      }
      let aOrder = 0;
      for (const idx of anchors) {
        const target = stars[idx];
        const dist = Math.hypot(target.x - selfStar.x, target.y - selfStar.y);
        const dir = aOrder % 2 === 0 ? 1 : -1;
        const bend = clamp(dist * .22, 24, 96) * dir;
        addCurve(selfStar.x, selfStar.y, target.x, target.y, bend, 'mesh-arc is-root');
        aOrder++;
      }
      // 2. 星团内部织网：保留所有共同瞬间边 + 为每颗星补连最近 2 颗邻星，织成流畅曲线星网
      const pairKey = (i, j) => i < j ? i + ':' + j : j + ':' + i;
      for (const e of edges) {
        const key = pairKey(e.i, e.j);
        if (added.has(key)) continue;
        added.add(key);
        const a = stars[e.i], b = stars[e.j];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const sign = ((e.i + e.j) % 2 === 0 ? 1 : -1);
        addCurve(a.x, a.y, b.x, b.y, clamp(dist * .16, 14, 52) * sign, 'mesh-arc is-co');
      }
      for (let i = 0; i < stars.length; i++) {
        const nearest = stars.map((s, j) => ({j, d: i === j ? Infinity : Math.hypot(s.x - stars[i].x, s.y - stars[i].y)}))
          .sort((a, b) => a.d - b.d).slice(0, 2);
        for (const {j, d} of nearest) {
          if (!Number.isFinite(d)) continue;
          const key = pairKey(i, j);
          if (added.has(key)) continue;
          added.add(key);
          const a = stars[i], b = stars[j];
          const sign = ((i * 3 + j) % 2 === 0 ? 1 : -1);
          addCurve(a.x, a.y, b.x, b.y, clamp(d * .18, 12, 46) * sign, 'mesh-arc is-web');
        }
      }
      meshSvg.replaceChildren(frag);
    }

    function skySelfPeek(onClose) {
      const d = model(), s = selfProfile(d), c = counts(d);
      const displayName = s.name.trim() || '我自己';
      const selfAvatarObj = {name: displayName, avatar: s.avatar};
      const editBtn = !readonly() ? btn('编辑我的资料 →', () => { hidePeek(true); openSelfEditor(); }, 'subtle tiny m-pk-go') : null;
      if (isMobileView()) {
        const close = next('button', 'm-pk-x', '×');
        close.type = 'button';
        close.setAttribute('aria-label', '收起速览');
        close.addEventListener('click', e => { e.stopPropagation(); onClose?.(); });
        const av = avatar(selfAvatarObj, 'm-pk-av');
        av.setAttribute('aria-hidden', 'true');
        return [
          close,
          block('div', 'm-pk-h', av,
            block('div', 'm-pk-t', next('strong', '', displayName), next('em', '', '档案主人 · 我自己')),
            block('div', 'm-pk-n', next('i', 'num', String(c.beats)), '个瞬间')),
          p(s.bio.trim() || '记在这里的每一个瞬间，都有我的参与。', 'm-pk-q'),
          s.birthday && p('生日 · ' + s.birthday, 'm-pk-k'),
          editBtn
        ].filter(Boolean);
      }
      return [
        block('div', 'peek-head', avatar(selfAvatarObj, 'peek-avatar'), block('div', 'peek-title',
          next('strong', '', displayName), next('span', '', '档案主人 · 我自己'))),
        next('p', 'peek-quote' + (s.bio.trim() ? '' : ' empty'), s.bio.trim() || '记在这里的每一个瞬间，都有我的参与。'),
        block('p', 'peek-count', next('b', 'num', c.acts), ' 幕 · ', next('b', 'num', c.beats), ' 个瞬间 · ', next('b', 'num', c.persons), ' 位同行者'),
        s.birthday && p('生日：' + s.birthday, 'peek-hint'),
        editBtn
      ].filter(Boolean);
    }

    function positionSelfPeek(glide = false) {
      const [x, y] = point(selfStar);
      const gap = 46, vw = viewport.clientWidth, vh = viewport.clientHeight;
      const side = x + gap + peek.offsetWidth > vw - 12 ? x - gap - peek.offsetWidth : x + gap;
      const px = Math.max(18, Math.min(side, vw - peek.offsetWidth - 18));
      const py = Math.max(76, Math.min(y - peek.offsetHeight * .2, vh - peek.offsetHeight - 28));
      peek.classList.toggle('gliding', glide && !isReduced());
      peek.style.translate = px.toFixed(1) + 'px ' + py.toFixed(1) + 'px';
      peek.classList.toggle('from-left', side < x);
    }

    function activateSelf(on) {
      if (selfActive === on) return;
      selfActive = on;
      selfEl.classList.toggle('active', on);
      lines.classList.toggle('self-mesh-on', on);
      if (on) {
        active = undefined;
        lines.classList.remove('focusing');
        for (const edge of edges) edge.el.classList.remove('on');
        for (const s of stars) {
          s.el.classList.remove('active', 'neighbor', 'dim');
          s.el.classList.add('self-linked');
        }
      } else {
        for (const s of stars) s.el.classList.remove('self-linked');
      }
    }

    function inspectSelf(delay = 0) {
      clearTimeout(peekTimer);
      clearTimeout(leavePeekTimer);
      peekTimer = leavePeekTimer = 0;
      activateSelf(true);
      const wasVisible = peek.classList.contains('on');
      const show = () => {
        peekTimer = 0;
        shownPeekIndex = -2;
        peekBody.replaceChildren(...skySelfPeek(() => {
          selfPinned = false;
          activateSelf(false);
          hidePeek(true);
        }));
        peek.classList.add('is-self-peek');
        positionSelfPeek(wasVisible);
        peek.classList.add('on');
      };
      if (wasVisible || !delay || isReduced()) show();
      else peekTimer = setTimeout(show, delay);
    }

    selfEl.addEventListener('pointerenter', e => {
      if (e.pointerType === 'touch' || drag) return;
      selfHovered = true;
      inspectSelf(70);
    });
    selfEl.addEventListener('pointerleave', () => {
      selfHovered = false;
      if (!selfPinned && !drag) {
        activateSelf(false);
        inspect(focus);
      }
    });
    selfEl.addEventListener('focus', () => {
      if (!selfEl.matches(':focus-visible')) return;
      inspectSelf(0);
    });
    selfEl.addEventListener('blur', () => {
      if (!selfPinned && !selfHovered) {
        activateSelf(false);
        inspect(hovered, 90);
      }
    });
    selfEl.addEventListener('click', e => {
      e.stopPropagation();
      if (selfPinned) {
        selfPinned = false;
        activateSelf(false);
        hidePeek(true);
      } else {
        pinned = null;
        clearTimeout(pinTimer);
        selfPinned = true;
        inspectSelf(0);
      }
    });

    function syncCategoryEdges(cat) {
      for (const edge of edges) {
        const match = !cat || stars[edge.i].cat === cat || stars[edge.j].cat === cat;
        edge.el.classList.toggle('cat-dim', !match);
      }
    }
    function point(star) {
      return [star.x, star.y - scroll.scrollTop];
    }
    function edgeLayer() {
      for (const {i, j, el} of edges) {
        const a = stars[i], b = stars[j], dx = b.x - a.x, dy = b.y - a.y;
        el.style.width = Math.hypot(dx, dy) + 'px';
        el.style.transform = 'translate3d(' + a.x + 'px,' + a.y + 'px,0) rotate(' + Math.atan2(dy, dx) + 'rad)';
      }
      renderSelfMesh();
    }
    function activate(i) {
      if (i !== undefined && selfActive) {
        selfPinned = false;
        activateSelf(false);
      }
      if (active === i) return;
      active = i;
      stars.forEach(({el}, index) => {
        const neighbor = i !== undefined && adjacent[i].has(index);
        el.classList.toggle('active', index === i);
        el.classList.toggle('neighbor', neighbor);
        el.classList.toggle('dim', i !== undefined && index !== i && !neighbor);
      });
      lines.classList.toggle('focusing', i !== undefined);
      for (const edge of edges) edge.el.classList.toggle('on', edge.i === i || edge.j === i);
    }
    function hidePeek(immediate = false) {
      clearTimeout(peekTimer);
      clearTimeout(leavePeekTimer);
      peekTimer = leavePeekTimer = 0;
      const doHide = () => {
        leavePeekTimer = 0;
        peek.classList.remove('on', 'gliding', 'is-self-peek');
        if (focus !== undefined) stars[focus]?.el.removeAttribute('aria-describedby');
      };
      if (immediate || !peek.classList.contains('on')) doHide();
      else leavePeekTimer = setTimeout(doHide, 150);
    }
    function positionPeek(i, glide = false) {
      const [x, y] = point(stars[i]);
      const gap = stars[i].el.offsetWidth * .45 + 24, vw = viewport.clientWidth, vh = viewport.clientHeight;
      const side = x + gap + peek.offsetWidth > vw - 12 ? x - gap - peek.offsetWidth : x + gap;
      const px = Math.max(18, Math.min(side, vw - peek.offsetWidth - 18));
      const py = Math.max(76, Math.min(y - peek.offsetHeight * .4, vh - peek.offsetHeight - 28));
      peek.classList.toggle('gliding', glide && !isReduced());
      peek.style.translate = px.toFixed(1) + 'px ' + py.toFixed(1) + 'px';
      peek.classList.toggle('from-left', side < x);
    }
    let shownPeekIndex = -1;
    function inspect(i, delay = 0) {
      clearTimeout(peekTimer);
      clearTimeout(leavePeekTimer);
      peekTimer = leavePeekTimer = 0;
      if (i === undefined) {
        if (pinned !== null) { activate(pinned); return; }
        activate(undefined);
        hidePeek(false);
        shownPeekIndex = -1;
        return;
      }
      activate(i);
      if (drag) return;
      const wasVisible = peek.classList.contains('on');
      const show = () => {
        peekTimer = 0;
        const changing = wasVisible && shownPeekIndex !== i && !isReduced();
        shownPeekIndex = i;
        if (isMobileView()) peekBody.replaceChildren(...mobileSkyPerson(list[i], () => {
          pinned = null;
          clearTimeout(pinTimer);
          inspect(undefined);
        }));
        else peekBody.replaceChildren(...skyPerson(list[i]));
        if (changing && typeof peekBody.animate === 'function') {
          peekBody.animate([{opacity: .35}, {opacity: 1}], {duration: 120, easing: 'ease-out'});
        }
        positionPeek(i, wasVisible);
        peek.classList.add('on');
        if (focus === i) stars[i].el.setAttribute('aria-describedby', peek.id);
      };
      // P1-29：卡片已可见时直接磁吸滑过去不隐藏，避免星间扫视闪烁。
      if (wasVisible || !delay || isReduced()) show();
      else peekTimer = setTimeout(show, delay);
    }
    function focusStar(index, duration = 2600) {
      const star = stars[index];
      if (!star) return;
      clearTimeout(pinTimer);
      const targetTop = clamp(star.y - viewport.clientHeight * .45, 0, Math.max(0, scroll.scrollHeight - scroll.clientHeight));
      scroll.scrollTo({top: targetTop, behavior: isReduced() ? 'auto' : 'smooth'});
      pinned = index;
      inspect(index, 0);
      star.el.classList.remove('focused-pulse');
      void star.el.offsetWidth;
      star.el.classList.add('focused-pulse');
      pinTimer = setTimeout(() => {
        star.el.classList.remove('focused-pulse');
        if (pinned === index) {
          pinned = null;
          if (hovered === undefined && focus === undefined) inspect(undefined);
        }
      }, duration);
    }

    // 防拖丢只看两件事：整张星图的安全边，和固定在上层的界面块（顶栏、侧栏、标题卡、记一笔）。
    // 星图中间和左侧不再有隐形墙；碰到界面块时就近推到块外。
    let obstacles = [];
    function measureObstacles() {
      const base = viewport.getBoundingClientRect();
      const blocks = [document.querySelector('.masthead'), document.getElementById('side-nav'), heading,
        document.querySelector('.floating-capture'), document.querySelector('.tbot-dock')];
      obstacles = blocks.filter(el => el?.isConnected && el.getClientRects().length).map(el => {
        const r = el.getBoundingClientRect();
        return el.matches('.masthead') ? {left: -1e5, right: 1e5, top: -1e5, bottom: r.bottom - base.top - 12} :
          {left: r.left - base.left, right: r.right - base.left, top: r.top - base.top, bottom: r.bottom - base.top};
      });
    }
    function constrain(r, x, y) {
      x = Math.max(field.left + r, Math.min(field.right - r, x));
      y = Math.max(field.top + r, Math.min(field.bottom - r, y));
      const top = scroll.scrollTop, pad = r + 6;
      for (let pass = 0; pass < 3; pass++) {
        let hit = false;
        for (const o of obstacles) {
          const vy = y - top, left = o.left - pad, right = o.right + pad, upper = o.top - pad, lower = o.bottom + pad;
          if (x <= left || x >= right || vy <= upper || vy >= lower) continue;
          let best = Infinity, nx = x, ny = y;
          for (const [cx, cy] of [[left, y], [right, y], [x, upper + top], [x, lower + top]]) {
            if (cx < field.left + r || cx > field.right - r || cy < field.top + r || cy > field.bottom - r) continue;
            const cost = Math.hypot(cx - x, cy - y);
            if (cost < best) { best = cost; nx = cx; ny = cy; }
          }
          if (best === Infinity) continue;
          x = nx;
          y = ny;
          hit = true;
        }
        if (!hit) break;
      }
      return [x, y];
    }
    function setPosition(star, x, y) {
      [star.x, star.y] = constrain(star.radius, x, y);
      star.el.style.translate = (star.x - star.baseX) + 'px ' + (star.y - star.baseY) + 'px';
    }
    function moveStar(star, x, y) {
      setPosition(star, x, y);
      positions.set(star.id, [(star.x - star.baseX) / width, (star.y - star.baseY) / height]);
    }
    // P1-29：复位按钮，400ms 插值收回所有被拖动的星。
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        cancelAnimationFrame(resetRaf);
        const startPos = stars.map(s => [s.x, s.y]);
        positions.clear();
        if (isReduced()) {
          for (const s of stars) setPosition(s, s.baseX, s.baseY);
          edgeLayer();
          if (active !== undefined && peek.classList.contains('on')) positionPeek(active);
          toast('星辰已复位');
          return;
        }
        const t0 = performance.now();
        const step = now => {
          const k = clamp((now - t0) / 400, 0, 1);
          const e = 1 - (1 - k) ** 3;
          stars.forEach((s, idx) => {
            const [sx, sy] = startPos[idx];
            setPosition(s, sx + (s.baseX - sx) * e, sy + (s.baseY - sy) * e);
          });
          edgeLayer();
          if (active !== undefined && peek.classList.contains('on')) positionPeek(active);
          if (k < 1) resetRaf = requestAnimationFrame(step);
          else { resetRaf = 0; toast('星辰已复位'); }
        };
        resetRaf = requestAnimationFrame(step);
      });
    }
    // P1-29：/ 快捷键找人，高亮匹配星，回车直接飞过去钉住。
    if (searchInput) {
      const applySearch = () => {
        const q = searchInput.value.trim().toLowerCase();
        const matches = [];
        stars.forEach((star, idx) => {
          const person = list[idx].p;
          const hay = [person.name, ...person.aliases, person.role, ...person.categories].join(' ').toLowerCase();
          const ok = !q || hay.includes(q);
          star.el.classList.toggle('search-dim', !ok);
          if (ok && q) matches.push(idx);
        });
        return matches;
      };
      searchInput.addEventListener('input', applySearch);
      searchInput.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing) {
          const matches = applySearch();
          if (matches.length) { e.preventDefault(); focusStar(matches[0], 3000); }
        } else if (e.key === 'Escape') {
          searchInput.value = '';
          applySearch();
          searchInput.blur();
        }
      });
    }
    function pushNeighbors(grabbed) {
      let moving = new Set([grabbed]);
      for (let pass = 0; pass < 6 && moving.size; pass++) {
        const displaced = new Set();
        for (const a of moving) for (const b of stars) {
          if (b === a || b === grabbed) continue;
          const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
          const separation = a.radius + b.radius + 14;
          if (distance >= separation - .1) continue;
          const angle = distance > .1 ? Math.atan2(dy, dx) : Math.atan2(b.baseY - a.baseY, b.baseX - a.baseX);
          const beforeX = b.x, beforeY = b.y;
          const r = b.radius, left = field.left + r, right = field.right - r;
          const top = field.top + r, bottom = field.bottom - r;
          let x = Math.max(left, Math.min(right, a.x + Math.cos(angle) * separation));
          let y = Math.max(top, Math.min(bottom, a.y + Math.sin(angle) * separation));
          if (Math.hypot(x - a.x, y - a.y) < separation - .1) {
            let best = Infinity;
            const candidate = (edgeX, edgeY) => {
              if (edgeX < left || edgeX > right || edgeY < top || edgeY > bottom) return;
              const cost = Math.hypot(edgeX - beforeX, edgeY - beforeY);
              if (cost < best) { best = cost; x = edgeX; y = edgeY; }
            };
            for (const edge of [left, right]) {
              const squared = separation ** 2 - (edge - a.x) ** 2;
              if (squared < 0) continue;
              const gap = Math.sqrt(squared);
              candidate(edge, a.y - gap);
              candidate(edge, a.y + gap);
            }
            for (const edge of [top, bottom]) {
              const squared = separation ** 2 - (edge - a.y) ** 2;
              if (squared < 0) continue;
              const gap = Math.sqrt(squared);
              candidate(a.x - gap, edge);
              candidate(a.x + gap, edge);
            }
          }
          moveStar(b, x, y);
          if (Math.hypot(b.x - beforeX, b.y - beforeY) > .1) displaced.add(b);
        }
        moving = displaced;
      }
    }
    stars.forEach((star, i) => {
      const el = star.el;
      let longPressTimer = 0;
      el.addEventListener('pointerenter', e => {
        if (e.pointerType === 'touch' || drag) return;
        hovered = i;
        inspect(i, 90);
      });
      el.addEventListener('pointerleave', () => {
        if (hovered === i) hovered = undefined;
        if (!drag) inspect(focus);
      });
      el.addEventListener('focus', () => {
        if (!el.matches(':focus-visible')) return;
        focus = i;
        inspect(i);
      });
      el.addEventListener('blur', () => {
        if (focus !== i) return;
        el.removeAttribute('aria-describedby');
        focus = undefined;
        inspect(hovered, 90);
      });
      // P2-13：方向键在 ±45° 扇形内寻找最近的下一颗星。
      el.addEventListener('keydown', e => {
        const dirs = {ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1]};
        const vec = dirs[e.key];
        if (!vec || e.altKey || e.ctrlKey || e.metaKey) return;
        let best = -1, bestDist = Infinity;
        for (let j = 0; j < stars.length; j++) {
          if (j === i) continue;
          const dx = stars[j].x - star.x, dy = stars[j].y - star.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) continue;
          const cos = (dx * vec[0] + dy * vec[1]) / dist;
          if (cos < Math.SQRT1_2) continue; // ±45° 扇形外
          if (dist < bestDist) { bestDist = dist; best = j; }
        }
        if (best >= 0) {
          e.preventDefault();
          stars[best].el.focus();
        }
      });
      el.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;
        clearTimeout(longPressTimer);
        if (e.pointerType === 'touch') {
          // P2-13：触屏长按 350ms 钉住预览卡。
          longPressTimer = setTimeout(() => {
            longPressTimer = 0;
            skipClick = true;
            pinned = i;
            inspect(i, 0);
          }, 350);
        } else hidePeek(true);
        measureObstacles();
        skipClick = false;
        drag = {id: e.pointerId, i, x: e.clientX, y: e.clientY + scroll.scrollTop,
          lastX: e.clientX, lastY: e.clientY, baseX: star.x, baseY: star.y, moved: false};
        el.setPointerCapture(e.pointerId);
        activate(i);
      });
      el.addEventListener('pointermove', e => {
        if (drag?.id !== e.pointerId || drag.i !== i) return;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        const dx = e.clientX - drag.x, dy = e.clientY + scroll.scrollTop - drag.y;
        if (isMobileView() && !mobileStarEdit) return;
        if (!drag.moved && Math.hypot(dx, dy) <= 6) return;
        clearTimeout(longPressTimer);
        longPressTimer = 0;
        drag.moved = true;
        hidePeek(true);
        moveStar(star, drag.baseX + dx, drag.baseY + dy);
        pushNeighbors(star);
        edgeLayer();
      });
      function finish(e) {
        clearTimeout(longPressTimer);
        longPressTimer = 0;
        if (drag?.id !== e.pointerId || drag.i !== i) return;
        const moved = drag.moved;
        skipClick = skipClick || moved || e.type !== 'pointerup';
        drag = undefined;
        if (moved && e.pointerType !== 'touch' && el.matches(':hover')) inspect(i, 220);
        else if (skipClick && pinned === null) inspect(focus);
      }
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);
      el.addEventListener('lostpointercapture', finish);
      el.addEventListener('click', e => {
        if (isMobileView()) {
          if (skipClick) { skipClick = false; return; }
          if (pinned === i && peek.classList.contains('on')) {
            go('person/' + star.id);
          } else {
            pinned = i;
            inspect(i, 0);
          }
          return;
        }
        if (!skipClick || e.detail === 0) go('person/' + star.id);
        skipClick = false;
      });
    });
    viewport.addEventListener('pointerdown', e => {
      if (isMobileView() && e.target.closest('.sky-peek')) return;
      if (e.target.closest('.sky-peek button')) return;
      if ((pinned !== null || selfPinned) && !e.target.closest('.sky-node')) {
        pinned = null;
        selfPinned = false;
        clearTimeout(pinTimer);
        activateSelf(false);
        inspect(undefined);
      }
    });
    function onKey(event) {
      if (event.defaultPrevented || overlay.querySelector('dialog[open]') || !sheet.inert || lightbox.open) return;
      if (event.key === '/' && searchInput && !event.target.closest?.('input, textarea, select')) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }
      if (event.key === 'Escape') {
        pinned = null;
        selfPinned = false;
        clearTimeout(pinTimer);
        activateSelf(false);
        if (peekTimer || peek.classList.contains('on')) {
          hidePeek(true);
          activate(undefined);
        }
      }
    }
    let didFocusDeepLink = false;
    mountVisual = () => {
      const motion = galaxyMotion(viewport, trail, lines);
      function resize() {
        const w = viewport.clientWidth, h = viewport.clientHeight;
        if (!w || !h) return;
        const baseRect = viewport.getBoundingClientRect();
        const headRect = heading.getBoundingClientRect();
        const headRight = Math.max(0, headRect.right - baseRect.left);
        const headingBottom = Math.ceil(headRect.bottom - baseRect.top);
        scroll.style.setProperty('--sky-head-bottom', headingBottom + 'px');
        const changed = w !== width || h !== height;
        width = w;
        height = h;

        const n = stars.length;
        const wide = w >= 960;
        let cx, cy, R;
        if (wide) {
          cx = Math.round(clamp(Math.max(w * .55, headRight + 245), w * .52, w * .63));
          cy = Math.round(clamp(h * .52, 190, h - 170));
          const maxR = Math.max(130, Math.min(cx - headRight - 28, w - cx - 64, cy - 84, h - cy - 64));
          R = Math.min(maxR, 175 + Math.sqrt(Math.max(1, n)) * 34);
          grid.style.height = h + 'px';
        } else {
          cx = Math.round(w * .5);
          R = Math.max(115, Math.min(w * .39, 230));
          cy = Math.round(Math.max(h * .58, headingBottom + R + 40));
          grid.style.height = Math.max(h, Math.ceil(cy + R + 76)) + 'px';
        }

        const totalH = grid.offsetHeight;
        field.left = 20;
        field.top = 16;
        field.right = grid.clientWidth - 20;
        field.bottom = totalH - 20;
        measureObstacles();
        const dpr = Math.min(devicePixelRatio || 1, 2);
        if (changed) motion.resize(width, height, dpr);

        // Obsidian 环形力导布局：按重要度映射目标半径（越重要越靠近圆心），并做关系吸引与防重叠松弛。
        const targetR = stars.map((_, i) => i === 0 ? (n > 2 ? R * .06 : 0) : R * (.24 + .76 * Math.sqrt(i / Math.max(1, n - 1))));
        const px = new Float64Array(n), py = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          const ang = i * 2.39996323 + .38;
          px[i] = cx + Math.cos(ang) * targetR[i];
          py[i] = cy + Math.sin(ang) * targetR[i];
        }
        const minSep = clamp(R * 1.48 / Math.sqrt(Math.max(n, 4)), 76, 118);
        for (let iter = 0; iter < 32; iter++) {
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
            let dx = px[j] - px[i], dy = py[j] - py[i], d = Math.hypot(dx, dy);
            if (d < minSep) {
              if (d < .1) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
              const push = (minSep - d) * .36 / d;
              px[i] -= dx * push; py[i] -= dy * push;
              px[j] += dx * push; py[j] += dy * push;
            }
          }
          for (const e of edges) {
            const dx = px[e.j] - px[e.i], dy = py[e.j] - py[e.i], d = Math.hypot(dx, dy);
            if (d > minSep * .95) {
              const pull = .022 * Math.min(3, e.count);
              px[e.i] += dx * pull; py[e.i] += dy * pull;
              px[e.j] -= dx * pull; py[e.j] -= dy * pull;
            }
          }
          for (let i = 0; i < n; i++) {
            const dx = px[i] - cx, dy = py[i] - cy, d = Math.hypot(dx, dy);
            const tr = targetR[i];
            if (d > .1) {
              const k = (tr - d) * .18 / d;
              px[i] += dx * k;
              py[i] += dy * k;
            }
          }
        }
        const or = Math.round(R * 1.08);
        orbit.style.left = (cx - or) + 'px';
        orbit.style.top = (cy - or) + 'px';
        orbit.style.width = orbit.style.height = (or * 2) + 'px';

        stars.forEach((star, i) => {
          star.radius = (star.el.offsetWidth || 48) / 2;
          const [bx, by] = constrain(star.radius, px[i], py[i]);
          star.baseX = bx;
          star.baseY = by;
          star.el.style.left = bx.toFixed(1) + 'px';
          star.el.style.top = by.toFixed(1) + 'px';
          const [dx, dy] = positions.get(star.id) || [0, 0];
          setPosition(star, star.baseX + dx * width, star.baseY + dy * height);
        });
        // 角落「我自己」常明星：桌面右上安全空域，手机左上图例下方，避免遮挡「调整排布」按钮
        selfStar.baseX = selfStar.x = wide ? Math.max(field.left + 120, field.right - 96) : 52;
        selfStar.baseY = selfStar.y = wide ? Math.max(field.top + 114, 118) : Math.max(headingBottom + 48, 184);
        selfStar.el.style.left = selfStar.x.toFixed(1) + 'px';
        selfStar.el.style.top = selfStar.y.toFixed(1) + 'px';
        selfStar.el.style.translate = '0px 0px';
        if (drag) {
          const star = stars[drag.i];
          Object.assign(drag, {x: drag.lastX, y: drag.lastY + scroll.scrollTop, baseX: star.x, baseY: star.y});
        }
        edgeLayer();
        if (selfActive && peek.classList.contains('on')) positionSelfPeek();
        else if (active !== undefined && peek.classList.contains('on')) positionPeek(active);
        if (focusId && !didFocusDeepLink) {
          didFocusDeepLink = true;
          const targetIdx = stars.findIndex(s => s.id === focusId);
          if (targetIdx >= 0) requestAnimationFrame(() => focusStar(targetIdx, 2600));
        }
      }
      const observer = new ResizeObserver(resize);
      resize();
      observer.observe(viewport);
      observer.observe(heading);
      scroll.addEventListener('scroll', () => {
        if (active !== undefined && peek.classList.contains('on')) positionPeek(active);
      }, {passive: true});
      document.addEventListener('keydown', onKey);
      return {
        change: motion.change,
        close() {
          cancelAnimationFrame(resetRaf);
          clearTimeout(pinTimer);
          observer.disconnect();
          motion.close();
          hidePeek(true);
          document.removeEventListener('keydown', onKey);
        }
      };
    };
    return {wrap, syncCategoryEdges};
  }

  function memorialPage() {
    const d = model();
    const [savedGroup, savedFilter] = readPref('lifeline.memorial').split('/');
    const group = savedGroup === 'year' ? 'year' : 'act';
    const filter = ['photo', 'video'].includes(savedFilter) ? savedFilter : 'all';
    const items = [...d.beats].sort(L.beatDate).flatMap(beatMedia);
    const years = [...new Set(items.flatMap(({beat}) => beat.date ? [beat.date.slice(0, 4)] : []))];
    const order = group === 'act' ? [
      ...L.children(d).map((act, index) => ({key: act.id, label: chapterName(index + 1), title: L.label(act), range: actSpan(act)})),
      {key: '', title: '尚未归位'}
    ] : [...years.map(year => ({key: year, title: year})), {key: '', title: '日期未填'}];
    const buckets = new Map(order.map(({key}) => [key, []]));
    for (const item of items) {
      const {beat} = item;
      const key = group === 'act' ? beat.actId : beat.date.slice(0, 4);
      (buckets.get(key) || buckets.get('')).push(item);
    }
    const allVisibleItems = [...buckets.values()].flat();
    const indices = new Map(allVisibleItems.map((item, index) => [item, index]));
    const videos = items.filter(({ref}) => isVideo(ref)).length;
    const summary = (items.length - videos) + ' 张照片 · ' + videos + ' 段视频' +
      (years.length > 1 ? ' · 跨越 ' + years[0] + ' — ' + years.at(-1) : years.length ? ' · ' + years[0] : '');
    const spot = next('div', 'mm-spot');
    spot.setAttribute('aria-hidden', 'true');
    // P1-30：全馆共用一个 IO，展品滑到视口 800px 以内才读取 Blob，避免一进页面就把几百张照片全部读出。
    const lazyStarts = new Map();
    const lazyIO = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) if (isIntersecting) {
        lazyIO.unobserve(target);
        const start = lazyStarts.get(target);
        lazyStarts.delete(target);
        if (target.isConnected) start?.();
      }
    }, {rootMargin: '800px'}) : null;
    const defer = lazyIO && ((img, start) => {
      lazyStarts.set(img, start);
      lazyIO.observe(img);
    });
    let number = 0;
    const sectionMeta = [];
    const sections = order.flatMap(({key, label, title, range}, secIdx) => {
      const exhibits = buckets.get(key).filter(({ref}) => filter === 'all' || filter === (isVideo(ref) ? 'video' : 'photo'));
      if (!exhibits.length) return [];
      const secId = 'mg-' + secIdx;
      const wall = block('div', 'mg-wall', ...exhibits.map(item => {
        const {ref, beat} = item, video = isVideo(ref), featured = !video && beat.featured;
        const name = L.label(beat), index = number++;
        const face = block('span', 'mi-mat', mediaFace(ref, {defer}));
        const frame = mediaButton(ref, 'memory-photo-button mi-frame', ref.caption || name,
          el => openLightbox(allVisibleItems, indices.get(item), el), face);
        const tape = featured && next('i', 'tape');
        if (tape) tape.setAttribute('aria-hidden', 'true');
        const numberLabel = String(index + 1).padStart(2, '0');
        frame.append(...[tape, next('span', 'mi-no num',
          numberLabel + (document.documentElement.dataset.theme === 'b' ? 'A' : ''))].filter(Boolean));
        const figure = block('figure', 'memory-frame mitem', frame,
          block('figcaption', '', next('time', 'num', beat.date || '日期未填'), next('strong', '', ref.caption || name),
            ref.caption && ref.caption !== name && next('span', '', name)));
        figure.dataset.kind = video ? 'video' : 'photo';
        if (video) figure.dataset.ar = '1.600';
        figure.dataset.size = video ? 'v' : featured ? 'l' : 'm';
        figure.style.setProperty('--tilt', ((index * 7) % 5 - 2) * .9 + 'deg');
        tilt(figure, theme().tilt * .6);
        return figure;
      }));
      // 纪念馆等高行画廊排版（A / D 纸感相框主题）：横/竖/方/视频同行等高、完整不裁切。
      const th = document.documentElement.dataset.theme;
      if (th !== 'b' && th !== 'c') {
        let wallRaf = 0;
        const layoutWall = () => {
          wallRaf = 0;
          if (!wall.isConnected) return;
          const W = wall.clientWidth - 14;
          if (W < 320) return;
          const figs = [...wall.children];
          const rows = justifyRows(figs.map(el => ({
            el,
            ar: parseFloat(el.dataset.ar) || (el.dataset.kind === 'video' ? 1.6 : 1.33),
            padW: 32
          })), W, 232, 24, 188, 276, [.5625, 2.4]);
          wall.classList.add('is-justified');
          for (const r of rows) {
            const portraits = r.items.filter(i => i.ar < .9).length;
            const rh = portraits >= 3 && !r.full ? r.h * .88 : r.h;
            for (const it of r.items) {
              const ar = clamp(it.ar, .5625, 2.4);
              it.el.style.width = Math.round(ar * rh + 32) + 'px';
              it.el.style.setProperty('--mm-h', Math.round(rh) + 'px');
            }
          }
        };
        const queueWall = () => { if (!wallRaf) wallRaf = requestAnimationFrame(layoutWall); };
        wall.addEventListener('ll-ratio', queueWall);
        if (typeof ResizeObserver === 'function') {
          const roW = new ResizeObserver(queueWall);
          roW.observe(wall);
        }
        requestAnimationFrame(queueWall);
      }
      const section = block('section', 'mg',
        block('header', 'mg-head', label && next('span', 'mg-no num', label), h(title, 2),
          range && next('span', 'mg-years num', range), next('span', 'mg-count', exhibits.length + ' 件')),
        wall);
      section.id = secId;
      sectionMeta.push({id: secId, el: section, short: label ? label.replace(/^第\s*|\s*幕$/g, '') : title.slice(0, 4), full: title});
      return [section];
    });
    const gallery = sections.length ? block('div', 'memorial-gallery' + (number > 60 ? ' large-gallery' : ''), ...sections) : null;
    // P1-30：右侧幕号/年份索引条，点击平滑跳区并随滚动高亮当前分区。
    const rail = sectionMeta.length > 1 ? block('nav', 'mm-rail', ...sectionMeta.map((meta, idx) => {
      const b = btn(meta.short, () => {
        meta.el.scrollIntoView({behavior: isReduced() ? 'auto' : 'smooth', block: 'start'});
      }, 'mm-rail-btn num', meta.full);
      if (idx === 0) b.classList.add('on');
      b.dataset.sec = meta.id;
      return b;
    })) : null;
    if (rail) rail.setAttribute('aria-label', '展区索引');
    const select = (nextGroup, nextFilter) => {
      writePref('lifeline.memorial', nextGroup + '/' + nextFilter);
      scrollTo(0, 0);
      render();
      if (!isReduced()) requestAnimationFrame(() => {
        const g = app.querySelector('.memorial-gallery');
        if (g && typeof g.animate === 'function') g.animate([{opacity: .35}, {opacity: 1}], {duration: 200, easing: 'ease-out'});
      });
    };
    const openMemorialWall = originBtn => {
      if (privacy || !items.length) return;
      document.querySelector('.mm-wall-fs')?.remove();
      let wallScheme = 'salon'; // 默认视图：沙龙满挂（方案 2），可切「按幕分面」（方案 1）
      let sFeatOnly = false, sPerson = '', sMedia = 'all';
      const wall = next('section', 'mm-wall-fs');
      wall.setAttribute('role', 'dialog');
      wall.setAttribute('aria-modal', 'true');
      wall.setAttribute('aria-label', '纪念馆全屏相框照片墙');
      wall.dataset.scheme = wallScheme;
      if (originBtn) {
        const r = originBtn.getBoundingClientRect();
        wall.style.setProperty('--ox', Math.round(r.left + r.width / 2) + 'px');
        wall.style.setProperty('--oy', Math.round(r.top + r.height / 2) + 'px');
      }
      const bg = next('div', 'mmw-bg');
      const titleSub = next('b', '', '精选主框 · 沙龙满挂');
      const tools = next('div', 'mmw-tools');
      const body = next('div', 'mmw-body');
      let closing = false;
      const closeWall = () => {
        if (closing) return;
        closing = true;
        document.removeEventListener('keydown', onWallKey);
        wall.classList.remove('on');
        const finish = () => {
          wall.remove();
          if (originBtn?.isConnected) originBtn.focus({preventScroll: true});
        };
        if (isReduced()) finish();
        else setTimeout(finish, 680);
      };
      const onWallKey = e => {
        if (e.key === 'Escape' && !lightbox.open && !overlay.querySelector('dialog[open]')) {
          e.preventDefault();
          closeWall();
        }
      };
      const exitBtn = next('button', 'mmw-exit');
      exitBtn.type = 'button';
      exitBtn.append('退出照片墙', ...(isMobileView() ? [] : [next('kbd', '', 'Esc')]), next('i', '', '✕'));
      exitBtn.addEventListener('click', closeWall);
      const schemeSeg = block('div', 'mmw-grp mmw-scheme-seg');
      const btnSalon = btn('沙龙满挂', () => { wallScheme = 'salon'; paintWall(); }, 'mmw-tab on');
      const btnAct = btn('按幕分面', () => { wallScheme = 'act'; paintWall(); }, 'mmw-tab');
      schemeSeg.append(btnSalon, btnAct);
      const topBar = block('header', 'mmw-top',
        block('div', 'mmw-title', next('span', 'mmw-eb', '纪念馆 · 照片墙'), titleSub),
        schemeSeg, tools, exitBtn);
      wall.append(bg, topBar, body);

      const frameStyleOf = (item, idx) => {
        if (isVideo(item.ref)) return 'st-film';
        if (item.beat.featured) return 'st-gilt';
        return ['st-walnut', 'st-black', 'st-cream'][idx % 3];
      };
      const makeWallFrame = (item, idx, listForLightbox, extraCls = '') => {
        const {ref, beat} = item, video = isVideo(ref), feat = !video && beat.featured;
        const name = ref.caption || L.label(beat);
        const fr = next('button', 'mmw-fr ' + frameStyleOf(item, idx) + (extraCls ? ' ' + extraCls : ''));
        fr.type = 'button';
        fr.setAttribute('aria-label', (beat.date ? beat.date + ' ' : '') + name + ' · 点击放大查看');
        const face = mediaFace(ref, {defer});
        const mat = block('span', 'mmw-mat', face);
        fr.append(mat);
        if (feat) fr.append(next('i', 'mmw-fav', '✦'));
        fr.addEventListener('click', () => openLightbox(listForLightbox, idx, fr));
        return fr;
      };

      // 统计在展品中出现的人物（按出现次数降序取前 6 位供沙龙墙快速筛选）
      const pCount = new Map();
      for (const it of items) for (const pid of it.beat.people) pCount.set(pid, (pCount.get(pid) || 0) + 1);
      const wallPeople = d.persons.filter(p => pCount.has(p.id))
        .sort((a, b) => (pCount.get(b.id) - pCount.get(a.id)) || a.name.localeCompare(b.name, 'zh-CN')).slice(0, 6);

      const paintWall = () => {
        wall.dataset.scheme = wallScheme;
        btnSalon.classList.toggle('on', wallScheme === 'salon');
        btnAct.classList.toggle('on', wallScheme === 'act');
        if (wallScheme === 'salon') {
          titleSub.textContent = '精选主框 · 沙龙满挂';
          const visible = items.filter(({ref, beat}) => {
            if (sFeatOnly && !beat.featured) return false;
            if (sPerson && !beat.people.includes(sPerson)) return false;
            if (sMedia === 'photo' && isVideo(ref)) return false;
            if (sMedia === 'video' && !isVideo(ref)) return false;
            return true;
          });
          // 顶部轻筛选条
          const featGrp = block('div', 'mmw-grp',
            btn('全部', () => { sFeatOnly = false; paintWall(); }, 'mmw-tab' + (!sFeatOnly ? ' on' : '')),
            btn('✦ 仅精选', () => { sFeatOnly = true; paintWall(); }, 'mmw-tab' + (sFeatOnly ? ' on' : '')));
          const personGrp = wallPeople.length ? block('div', 'mmw-grp', next('span', '', '人物'),
            ...wallPeople.map(p => btn(p.name, () => { sPerson = sPerson === p.id ? '' : p.id; paintWall(); },
              'mmw-tab' + (sPerson === p.id ? ' on' : '')))) : null;
          const mediaGrp = videos > 0 ? block('div', 'mmw-grp', next('span', '', '媒体'),
            btn('全部', () => { sMedia = 'all'; paintWall(); }, 'mmw-tab' + (sMedia === 'all' ? ' on' : '')),
            btn('照片', () => { sMedia = 'photo'; paintWall(); }, 'mmw-tab' + (sMedia === 'photo' ? ' on' : '')),
            btn('视频', () => { sMedia = 'video'; paintWall(); }, 'mmw-tab' + (sMedia === 'video' ? ' on' : ''))) : null;
          tools.replaceChildren(...[featGrp, personGrp, mediaGrp,
            next('span', 'mmw-cnt num', '显示 ' + visible.length + ' / ' + items.length)].filter(Boolean));
          const grid = next('div', 'mmw-grid2');
          if (!visible.length) {
            grid.append(p('当前筛选下没有匹配的展品，换个条件看看。', 'mmw-empty'));
          } else {
            visible.forEach((item, idx) => {
              const {ref, beat} = item, video = isVideo(ref), feat = !video && beat.featured;
              const fr = makeWallFrame(item, idx, visible, (feat ? 'hero ' : '') + 'mmw-hang');
              fr.style.setProperty('--d', Math.min(idx, 18) * 28 + 'ms');
              // 根据精选权重与视频/图片类型分配初始格跨，图片解码拿到真实宽高比后自动微调格跨
              const applySpan = ar => {
                let c, r;
                if (video) { c = feat ? 7 : 5; r = feat ? 4 : 3; }
                else if (feat) {
                  if (ar < .86) { c = 5; r = 7; }
                  else if (ar > 1.35) { c = 7; r = 5; }
                  else { c = 6; r = 6; }
                } else {
                  if (ar < .86) { c = 3; r = 5; }
                  else if (ar > 1.35) { c = 4; r = 3; }
                  else { c = 4; r = 4; }
                }
                fr.style.gridColumn = 'span ' + c;
                fr.style.gridRow = 'span ' + r;
              };
              applySpan(video ? 1.65 : 1.25);
              fr.addEventListener('ll-ratio', () => {
                const ar = parseFloat(fr.dataset.ar) || parseFloat(fr.querySelector('[data-ar]')?.dataset.ar);
                if (ar) applySpan(ar);
              });
              fr.append(next('span', 'mmw-s2-label', (beat.date ? beat.date + ' · ' : '') + (ref.caption || L.label(beat))));
              grid.append(fr);
            });
          }
          body.replaceChildren(block('div', 'mmw-s2', grid));
        } else {
          titleSub.textContent = '按「人生幕」分面展墙';
          const actList = chronologicalActs(d.acts);
          const wallGroups = [
            ...actList.map((act, i) => ({
              id: act.id, no: chapterName(i + 1), short: String(i + 1).padStart(2, '0') + ' ' + L.label(act),
              title: L.label(act), range: actSpan(act) || '时间未填', summary: act.summary,
              items: items.filter(it => it.beat.actId === act.id)
            })),
            {
              id: 'inbox', no: '未归位', short: '收件箱', title: '尚未归位', range: '', summary: '还在收件箱等待归位的影像。',
              items: items.filter(it => !it.beat.actId)
            }
          ].filter(g => g.items.length > 0);
          const allActItems = wallGroups.flatMap(g => g.items);
          const hs = next('div', 'mmw-hs mmw-s1');
          const wallTints = ['rgba(95,55,75,.16)', 'rgba(55,75,105,.16)', 'rgba(90,65,45,.16)', 'rgba(55,85,78,.16)', 'rgba(78,58,96,.16)'];
          const panels = [];
          let globalIdx = 0;
          wallGroups.forEach((g, gi) => {
            const featCnt = g.items.filter(it => it.beat.featured).length;
            const plaque = block('div', 'mmw-plaque',
              next('span', 'mmw-pn', g.no), h(g.title, 3),
              g.range && next('div', 'mmw-py num', g.range),
              next('hr'),
              next('div', 'mmw-pc', g.items.length + ' 件珍藏' + (featCnt ? ' · ' + featCnt + ' 件精选' : '')));
            const plqWrap = block('div', 'mmw-plq-wrap', plaque, g.summary && p(g.summary, 'mmw-plq-note'));
            const rowA = next('div', 'mmw-row1'), rowB = next('div', 'mmw-row1');
            const baseH = Math.round(clamp((innerHeight - 230) / 2, 160, 260));
            g.items.forEach((item, ii) => {
              const curIdx = globalIdx++;
              const {ref, beat} = item, video = isVideo(ref), feat = !video && beat.featured;
              const fr = makeWallFrame(item, curIdx, allActItems, 'mmw-hang');
              fr.style.setProperty('--d', Math.min(ii, 10) * 45 + 'ms');
              const setDim = ar => {
                const fh = Math.round(baseH * (feat ? 1.12 : .94));
                const fw = Math.round(clamp(fh * clamp(ar, .65, 1.85), 140, 420));
                fr.style.setProperty('--w', fw + 'px');
                fr.style.setProperty('--h', fh + 'px');
              };
              setDim(video ? 1.65 : 1.32);
              fr.addEventListener('ll-ratio', () => {
                const ar = parseFloat(fr.dataset.ar) || parseFloat(fr.querySelector('[data-ar]')?.dataset.ar);
                if (ar) setDim(ar);
              });
              const cartel = block('div', 'mmw-cartel',
                beat.date && next('time', 'num', beat.date),
                next('span', '', ref.caption || L.label(beat)));
              const slot = block('div', 'mmw-slot', fr, cartel);
              (ii % 2 === 0 ? rowA : rowB).append(slot);
            });
            const rowsWrap = block('div', 'mmw-rows1', rowA, rowB.children.length > 0 && rowB);
            const panel = block('section', 'mmw-p1', plqWrap, rowsWrap);
            panel.style.setProperty('--tint', wallTints[gi % wallTints.length]);
            panels.push(panel);
            hs.append(panel);
          });
          // 滚轮纵向转横向浏览分幕展墙：RAF 惯性目标平滑，杜绝 scroll-snap / CSS smooth 导致的逐格卡顿
          let wheelTarget = hs.scrollLeft, wheelRaf = 0;
          const stopWheelInertia = () => {
            if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
            wheelTarget = hs.scrollLeft;
          };
          const tickWheel = () => {
            wheelRaf = 0;
            const maxLeft = Math.max(0, hs.scrollWidth - hs.clientWidth);
            wheelTarget = clamp(wheelTarget, 0, maxLeft);
            const diff = wheelTarget - hs.scrollLeft;
            if (Math.abs(diff) < .6) {
              hs.scrollLeft = wheelTarget;
              return;
            }
            hs.scrollLeft += diff * .22;
            wheelRaf = requestAnimationFrame(tickWheel);
          };
          hs.addEventListener('pointerdown', stopWheelInertia, {passive: true});
          hs.addEventListener('wheel', e => {
            if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) { stopWheelInertia(); return; }
            e.preventDefault();
            const delta = e.deltaMode === 1 ? e.deltaY * 36 : e.deltaMode === 2 ? e.deltaY * hs.clientWidth * .85 : e.deltaY;
            const maxLeft = Math.max(0, hs.scrollWidth - hs.clientWidth);
            if (isReduced()) {
              hs.scrollLeft = clamp(hs.scrollLeft + delta * 1.25, 0, maxLeft);
              wheelTarget = hs.scrollLeft;
              return;
            }
            if (!wheelRaf) wheelTarget = hs.scrollLeft;
            wheelTarget = clamp(wheelTarget + delta * 1.35, 0, maxLeft);
            if (!wheelRaf) wheelRaf = requestAnimationFrame(tickWheel);
          }, {passive: false});
          const jumpBtns = wallGroups.map((g, gi) => {
            const jb = btn(g.short, () => {
              stopWheelInertia();
              panels[gi]?.scrollIntoView({behavior: isReduced() ? 'auto' : 'smooth', inline: 'start', block: 'nearest'});
              for (const b of jumpBtns) b.classList.toggle('on', b === jb);
            }, 'mmw-tab' + (gi === 0 ? ' on' : ''));
            return jb;
          });
          tools.replaceChildren(block('div', 'mmw-grp', next('span', '', '幕'), ...jumpBtns));
          body.replaceChildren(hs);
        }
      };

      paintWall();
      document.body.append(wall);
      document.addEventListener('keydown', onWallKey);
      requestAnimationFrame(() => wall.classList.add('on'));
      return closeWall;
    };
    const modeSwitch = block('div', 'mm-mode-seg',
      btn('陈列模式', () => {}, 'mm-mode-btn on'),
      btn('照片墙', e => { activeWallClose = openMemorialWall(e.currentTarget); }, 'mm-mode-btn'));
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', '纪念馆视图模式');
    const wallModeBtn = modeSwitch.children[1];
    wallModeBtn.disabled = privacy || !items.length;
    let activeWallClose = null;
    const page = block('section', 'memorial-page', spot,
      block('header', 'page-head', p('05 纪念馆', 'eyebrow'),
        block('div', 'mm-head-row', h('纪念馆', 1), modeSwitch),
        p(privacy ? '照片与视频已隐藏' : summary, 'muted')),
      block('div', 'memorial-toolbar',
        choiceGroup('媒体筛选', 'seg', [['all', '全部'], ['photo', '照片'], ['video', '视频']], filter, value => select(group, value)),
        choiceGroup('展品分组', 'seg', [['act', '按幕'], ['year', '按年']], group, value => select(value, filter)),
        next('span', 'memorial-total num', number + ' / ' + items.length + ' 件'),
        keyed(preferenceSwitch(isMobileView() ? '隐藏所有照片' : block('span', '', '隐藏所有照片 ', next('kbd', '', 'P')), privacy, togglePrivacy),
          'memorial-photo-privacy')),
      gallery || emptyPanel(privacy ? '照片已隐藏' : '还没有可展示的' + (filter === 'video' ? '视频' : filter === 'photo' ? '照片' : '照片或视频'),
        privacy ? (isMobileView() ? '关闭右上角隐私开关或下方开关恢复展示。' : '按 P 或关闭工具栏的照片隐私开关恢复展示。') : '可以在事件页为瞬间添加照片或视频。'), rail);
    // P1-30：相框入场改由 IO 触发，滚到下方分区也能看到依次浮起。
    const revealIO = !isReduced() && typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      let ord = 0;
      for (const {target, isIntersecting} of entries) if (isIntersecting) {
        target.style.setProperty('--d', Math.min(ord++, 8) * 45 + 'ms');
        target.classList.remove('mm-wait');
        target.classList.add('mm-in');
        revealIO.unobserve(target);
      }
    }, {rootMargin: '0px 0px 80px 0px', threshold: 0.02}) : null;
    if (revealIO && gallery) {
      for (const fig of gallery.querySelectorAll('.memory-frame')) {
        fig.classList.add('mm-wait');
        revealIO.observe(fig);
      }
    }
    const railIO = rail && typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const id = entry.target.id;
        for (const b of rail.children) b.classList.toggle('on', b.dataset.sec === id);
      }
    }, {rootMargin: '-25% 0px -65% 0px'}) : null;
    if (railIO) for (const meta of sectionMeta) railIO.observe(meta.el);
    let frame = 0, x, y;
    page.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || isReduced()) return;
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        spot.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      });
    }, {passive: true});
    mountVisual = () => ({close() {
      activeWallClose?.();
      cancelAnimationFrame(frame);
      lazyIO?.disconnect();
      revealIO?.disconnect();
      railIO?.disconnect();
      lazyStarts.clear();
    }});
    return page;
  }

  function personPage(id) {
    const d = model();
    const record = L.peopleStats(d).find(({p}) => p.id === id);
    if (!record) return missing();
    const {p: person, linked, count, featured} = record;
    const first = linked.find(beat => beat.date);
    const sinceNum = first ? Math.max(0, new Date().getFullYear() - yearOf(first.date)) : null;
    // P2-12：相识 0 年显示「今年」，避免尴尬的「0 相识年数」。
    const sinceDisplay = sinceNum === null ? ['—', '相识年数'] : sinceNum === 0 ? ['今年', '相识'] : [sinceNum, '相识年数'];
    const stats = block('div', 'ph-stats', ...[[count, '共同瞬间'], [featured, '精选'], sinceDisplay].map(([n, label]) =>
      block('div', '', next('b', typeof n === 'number' ? 'num' : 'ph-since-word', n), next('span', '', label))));
    stats.lastElementChild.title = '按最早有日期的共同瞬间计算，与今年的年份之差';
    const facts = [['别名', person.aliases.join('、')], ['生日', person.birthday], ['爱好', person.hobbies]].filter(([, value]) => value);
    const contacts = readContacts(person.contact).map(contact => [contactTitle(contact), contact.value]);
    const factsList = entries => block('dl', '', ...entries.flatMap(([key, value]) => [next('dt', '', key), next('dd', '', value)]));
    const byAct = new Map(), co = new Map();
    for (const beat of linked) {
      if (!byAct.has(beat.actId)) byAct.set(beat.actId, []);
      byAct.get(beat.actId).push(beat);
      for (const peer of new Set(beat.people)) if (peer !== id) co.set(peer, (co.get(peer) || 0) + 1);
    }
    const peers = d.persons.filter(peer => co.has(peer.id)).sort((a, b) =>
      co.get(b.id) - co.get(a.id) || a.name.localeCompare(b.name, 'zh-CN'));
    const groups = chronologicalActs(d.acts).map((act, index) => ({
      chapter: chapterName(index + 1), title: L.label(act), beats: byAct.get(act.id)
    }));
    groups.push({chapter: '收件箱', title: '尚未归位', beats: byAct.get(null)});
    const quote = person.view.trim() ? next('blockquote', '', person.view) : readonly() ?
      p('这页留给你眼中的 TA。', 'empty-quote') :
      btn('写下你眼中的 TA →', () => editPerson(id, 'person-view'), 'empty-quote');
    const dried = justEditedPerson?.id === id ? justEditedPerson.sections : null;
    if (dried) justEditedPerson = null;
    const backLink = link('‹ 人物名录', 'people', 'more');
    backLink.addEventListener('click', e => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !isReduced()) portraitFlyId = id;
    });
    const heroActions = block('div', 'actions ph-actions',
      !readonly() && btn('编辑人物', () => editPerson(id), 'primary'),
      link('在星图里看 ✦', 'starmap?focus=' + encodeURIComponent(id), 'button subtle'),
      !readonly() && d.persons.length > 1 && btn('合并别名人物', () => mergePeople(id), 'subtle'));
    const heroSection = isMobileView()
      ? block('header', 'person-head ph-hero m-ph-hero' + (dried?.includes('hero') ? ' ink-drying' : ''),
          block('div', 'm-ph-top',
            portrait(person, 'ph-portrait', 'hero'),
            block('div', 'ph-id',
              person.categories.length > 0 && block('div', 'm-ph-cats', ...person.categories.map(cat => {
                const pill = next('span', 'm-ph-cat', cat);
                pill.style.setProperty('--c', mobileCatColor(cat));
                return pill;
              })),
              h(person.name, 1), person.role && p(person.role, 'ph-role'))),
          stats, heroActions)
      : block('header', 'person-head ph-hero' + (dried?.includes('hero') ? ' ink-drying' : ''),
          portrait(person, 'ph-portrait', 'hero'),
          block('div', 'ph-id', person.categories.length > 0 && p(person.categories.join(' · '), 'eyebrow'),
            h(person.name, 1), person.role && p(person.role, 'ph-role'), stats, heroActions));
    heroSection.dataset.pid = id;
    const quoteSection = block('section', 'ph-quote' + (dried?.includes('quote') ? ' ink-drying' : ''),
      h('我眼中的 TA', 3), block('div', 'ph-quote-paper', quote));
    const factsSection = (facts.length > 0 || contacts.length > 0) && block('section', 'ph-facts' + (dried?.includes('facts') ? ' ink-drying' : ''),
      facts.length > 0 && h('资料', 3), facts.length > 0 && factsList(facts),
      contacts.length > 0 && h('联系方式', 3), contacts.length > 0 && factsList(contacts));
    return block('article', 'person-page', backLink, heroSection,
      block('div', 'ph-grid',
        block('div', 'ph-side', quoteSection, factsSection,
          peers.length > 0 && block('section', 'ph-co', h('常一起出现的人', 3),
            block('div', 'co-list', ...peers.map(peer => {
              const a = link('', 'person/' + peer.id, 'co');
              a.append(avatar(peer, 'mini'), next('span', '', peer.name), next('b', 'num', '×' + co.get(peer.id)));
              return a;
            })))),
        block('section', 'ph-moments', h('共同瞬间', 2), count ?
          block('div', 'mtl', ...groups.filter(group => group.beats?.length).map(({chapter, title, beats}) =>
            block('section', 'mtl-act',
              block('h3', 'mtl-act-name', next('span', 'mtl-act-no', chapter), next('span', '', title)),
              ...beats.map(personMoment)))) :
          p('还没有关联瞬间。', 'muted'))));
  }
  function personMoment(beat) {
    const image = shown(beat).find(showable);
    const summary = beat.story.happened || beat.story.felt || beat.story.later;
    const row = btn('', () => preview(beat), 'mrow');
    const node = next('i', 'node' + (beat.featured ? ' star' : ''));
    if (beat.featured) {
      node.setAttribute('role', 'img');
      node.setAttribute('aria-label', '精选');
    } else node.setAttribute('aria-hidden', 'true');
    row.setAttribute('aria-haspopup', 'dialog');
    row.append(beat.date ? next('time', 'num', beat.date) : next('span', 'mrow-undated', '日期未填'), node,
      block('span', 'mrow-card', image && mediaFace(image, {cls: 'mrow-thumb'}),
        block('span', 'mrow-text', next('strong', '', L.label(beat)), summary && next('span', '', summary))));
    return row;
  }
  function openCategoryManager({stack = false, onChanged} = {}) {
    if (readonly() || busy) return;
    const d = model();
    const listEl = next('div', 'cat-mgr-list');
    const summaryEl = next('p', 'cat-mgr-sub');
    const msgEl = next('p', 'cat-mgr-msg');
    let draftCats = activePersonCategories(d);
    let confirmingCat = '';
    let pickedColor = CUSTOM_STAR_PALETTE[4];
    const commit = async (nextCats, mutator, actionLabel, {undoSnapshot} = {}) => {
      await run(async () => {
        const draft = L.copy(model());
        draft.meta.personCategories = [...nextCats];
        mutator?.(draft);
        const generation = await persist(store, current, draft, stagedBlobs, operation(actionLabel, {notes: repairNotes}));
        adopt(generation, {reset: false});
        announce();
        draftCats = activePersonCategories();
        confirmingCat = '';
        paint();
        onChanged?.();
        render();
        const undoAction = undoSnapshot ? {
          label: '撤销',
          onClick: () => run(async () => {
            const restored = await persist(store, current, L.copy(undoSnapshot), stagedBlobs, operation('撤销' + actionLabel, {notes: repairNotes}));
            adopt(restored, {reset: false});
            announce();
            draftCats = activePersonCategories();
            paint();
            onChanged?.();
            render();
            toast('已撤销' + actionLabel);
          }, {write: true})
        } : undefined;
        toast(actionLabel + ' · 已保存', false, undoAction);
      }, {write: true});
    };
    const paint = () => {
      const curD = model();
      const countOf = cat => curD.persons.filter(p => p.categories.includes(cat)).length;
      const ungrouped = curD.persons.filter(p => !p.categories.length).length;
      summaryEl.textContent = '共 ' + draftCats.length + ' 个分组 · ' + curD.persons.length + ' 位人物';
      const rows = [];
      for (const cat of draftCats) {
        const n = countOf(cat);
        const star = block('span', 'cat-mgr-star', next('i'));
        star.dataset.cat = cat;
        const c = starCategoryColor(cat, curD);
        if (c) star.style.setProperty('--c', c);
        const isDef = DEFAULT_PERSON_CATEGORIES.includes(cat);
        const del = btn('×', () => {
          if (n > 0 && confirmingCat !== cat) {
            confirmingCat = cat;
            paint();
            return;
          }
          const snapshot = L.copy(model());
          const nextCats = draftCats.filter(x => x !== cat);
          if (category === cat) category = '';
          void commit(nextCats, draft => {
            for (const p of draft.persons) p.categories = p.categories.filter(x => x !== cat);
            if (draft.meta.personCategoryColors) delete draft.meta.personCategoryColors[cat];
          }, '删除人物类别「' + cat + '」', {undoSnapshot: snapshot});
        }, 'cat-mgr-del', '删除类别「' + cat + '」');
        del.setAttribute('aria-label', '删除类别「' + cat + '」');
        const row = block('div', 'cat-mgr-row', star, next('strong', 'cat-mgr-nm', cat),
          isDef && next('span', 'cat-mgr-tag', '默认'),
          block('span', 'cat-mgr-ct', next('b', 'num', String(n)), ' 位'), del);
        rows.push(row);
        if (confirmingCat === cat) {
          const cf = block('div', 'cat-mgr-confirm',
            block('p', '', '删除「', next('em', '', cat), '」后，', next('em', '', n + ' 位'), '人物将移入「未分组」，档案与瞬间不受影响。'),
            block('div', 'cat-mgr-cf-bt',
              btn('取消', () => { confirmingCat = ''; paint(); }, 'cat-mgr-no'),
              btn('确认删除', () => {
                const snapshot = L.copy(model());
                const nextCats = draftCats.filter(x => x !== cat);
                if (category === cat) category = '';
                void commit(nextCats, draft => {
                  for (const p of draft.persons) p.categories = p.categories.filter(x => x !== cat);
                  if (draft.meta.personCategoryColors) delete draft.meta.personCategoryColors[cat];
                }, '删除人物类别「' + cat + '」', {undoSnapshot: snapshot});
              }, 'cat-mgr-yes')));
          rows.push(cf);
        }
      }
      const unkStar = block('span', 'cat-mgr-star', next('i'));
      rows.push(block('div', 'cat-mgr-row unk', unkStar, next('strong', 'cat-mgr-nm', '未分组'),
        block('span', 'cat-mgr-ct', next('b', 'num', String(ungrouped)), ' 位'), next('span', 'cat-mgr-sp')));
      listEl.replaceChildren(...rows);
    };
    const addInput = next('input', 'cat-mgr-input');
    addInput.type = 'text';
    addInput.maxLength = 10;
    addInput.placeholder = '例如：老师、球友、邻居…';
    addInput.setAttribute('aria-label', '新增人物类别');
    const pal = block('div', 'cat-mgr-pal', next('span', 'cat-mgr-k2', '星色'));
    const swatches = CUSTOM_STAR_PALETTE.map(hex => {
      const sw = next('button', 'cat-mgr-sw' + (hex === pickedColor ? ' on' : ''));
      sw.type = 'button';
      sw.style.setProperty('--c', hex);
      sw.setAttribute('aria-label', '选择星色 ' + hex);
      sw.append(next('i'));
      sw.addEventListener('click', () => {
        pickedColor = hex;
        for (const s of swatches) s.classList.toggle('on', s === sw);
      });
      pal.append(sw);
      return sw;
    });
    const failInput = text => {
      msgEl.textContent = text;
      addInput.classList.remove('shake');
      void addInput.offsetWidth;
      addInput.classList.add('shake');
      addInput.focus();
    };
    const doAdd = () => {
      const name = addInput.value.trim();
      msgEl.textContent = '';
      if (!name) { failInput('先给新分组起个名字吧'); return; }
      if (draftCats.includes(name) || name === '未分组') { failInput('「' + name + '」已经存在'); addInput.select(); return; }
      addInput.value = '';
      const chosenColor = pickedColor;
      const nextIdx = (CUSTOM_STAR_PALETTE.indexOf(pickedColor) + 1) % CUSTOM_STAR_PALETTE.length;
      pickedColor = CUSTOM_STAR_PALETTE[nextIdx];
      swatches.forEach((s, i) => s.classList.toggle('on', i === nextIdx));
      void commit([...draftCats, name], draft => {
        draft.meta.personCategoryColors = {...(draft.meta.personCategoryColors || {}), [name]: chosenColor};
      }, '新增人物类别「' + name + '」');
    };
    addInput.addEventListener('input', () => { msgEl.textContent = ''; });
    addInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doAdd(); }
    });
    paint();
    const constSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    constSvg.setAttribute('class', 'cat-mgr-const');
    constSvg.setAttribute('viewBox', '0 0 110 56');
    constSvg.setAttribute('aria-hidden', 'true');
    const constPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    constPath.setAttribute('d', 'M6 40 L30 22 L52 30 L78 10 L104 20');
    constPath.setAttribute('fill', 'none');
    constPath.setAttribute('stroke', 'rgba(255,207,141,.38)');
    constPath.setAttribute('stroke-width', '.75');
    constSvg.append(constPath);
    for (const [cx, cy, r] of [[6, 40, 1.3], [30, 22, 1.7], [52, 30, 1.1], [78, 10, 1.9], [104, 20, 1.2]]) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', String(r));
      dot.setAttribute('fill', '#fff4dc');
      constSvg.append(dot);
    }
    let dialog = null;
    const closeX = btn('✕', () => dialog?.close(), 'cat-mgr-x', '关闭');
    closeX.setAttribute('aria-label', '关闭');
    const head = block('header', 'cat-mgr-hd',
      constSvg,
      block('div', '', h('管理人物类别', 2), summaryEl),
      closeX);
    const body = block('div', 'cat-mgr-body',
      head,
      listEl,
      block('div', 'cat-mgr-add-wrap',
        next('div', 'cat-mgr-k', '添加自定义分组'),
        block('div', 'cat-mgr-add', addInput, btn('添加', doAdd, 'cat-mgr-go')),
        pal,
        msgEl),
      p('删除分组不会删除人物，相关人物会移入「未分组」，随时可重新归类。', 'cat-mgr-foot'));
    dialog = openPanel('管理人物类别', body, {cls: 'cat-manage-dialog', stack, bare: true});
    requestAnimationFrame(() => addInput.focus());
  }
  const contactTitles = {微信: '微信号', QQ: 'QQ号', 手机: '手机号', 邮箱: '邮箱地址', 其他: '其他', 联系: '联系'};
  const contactTitle = contact => contact.label || contactTitles[contact.type];
  function readContacts(value) {
    if (!value) return [];
    try {
      const rows = JSON.parse(value);
      if (Array.isArray(rows) && rows.every(row =>
        row && typeof row.type === 'string' && Object.hasOwn(contactTitles, row.type) && typeof row.value === 'string' &&
        (row.label === undefined || typeof row.label === 'string'))) return rows;
    } catch { /* 旧档案允许保存任意纯文本联系方式。 */ }
    return [{type: '联系', value}];
  }
  function personField(name, value, update, options = {}) {
    const label = field(name, value, update, options);
    label.firstElementChild.classList.add('f-label');
    label.append(block('span', 'person-input', label.lastElementChild, next('i', 'f-line')));
    return label;
  }
  function categoryEditor(record, changed) {
    const wrap = next('div', 'f-cats');
    const paint = () => {
      const categories = [...new Set([...activePersonCategories(), ...record.categories])];
      const chips = categories.map(name => {
        // P2-10：按类别名哈希出 -4° ~ +2° 的印章手盖倾角。
        let h = 0;
        for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) & 0xffff;
        const turn = ((h % 7) - 4) + 'deg';
        const chip = btn(name, () => {
          const selected = !record.categories.includes(name);
          record.categories = selected ? [...record.categories, name] : record.categories.filter(value => value !== name);
          chip.setAttribute('aria-pressed', String(selected));
          if (!isReduced()) {
            chip.classList.remove('press');
            void chip.offsetWidth;
            chip.classList.add('press');
          }
          changed();
        }, 'stamp');
        chip.dataset.cat = name;
        chip.style.setProperty('--stamp-turn', turn);
        chip.setAttribute('aria-pressed', String(record.categories.includes(name)));
        return chip;
      });
      if (!readonly()) {
        const manageBtn = btn('＋', () => openCategoryManager({
          stack: true,
          onChanged: () => {
            const valid = new Set(activePersonCategories());
            const filtered = record.categories.filter(c => valid.has(c));
            if (filtered.length !== record.categories.length) {
              record.categories = filtered;
              changed();
            }
            paint();
          }
        }), 'stamp cat-add-trigger', '管理人物类别');
        manageBtn.setAttribute('aria-label', '管理人物类别');
        chips.push(manageBtn);
      }
      wrap.replaceChildren(...chips);
    };
    paint();
    return block('fieldset', 'person-categories', next('legend', 'f-label', '类别 · 可多选'), wrap);
  }
  // P1-25：别名标签输入器，回车或逗号添一颗，空框 Backspace 删末颗。
  function aliasEditor(record, changed) {
    const list = next('div', 'alias-chips');
    const input = next('input', 'alias-input');
    input.type = 'text';
    input.placeholder = '输入称呼后按回车';
    input.setAttribute('aria-label', '添加别名');
    const paint = () => {
      list.replaceChildren(...record.aliases.map((alias, idx) => block('span', 'chip alias-chip', alias,
        btn('×', () => { record.aliases.splice(idx, 1); paint(); changed(); }, 'tiny', '移除别名'))), input);
    };
    const commit = () => {
      const added = splitChips(input.value);
      if (!added.length) return false;
      record.aliases = [...new Set([...record.aliases, ...added])];
      input.value = '';
      paint();
      changed();
      return true;
    };
    input.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === ',' || e.key === '，' || e.key === '、') {
        if (input.value.trim()) { e.preventDefault(); e.stopPropagation(); commit(); }
      } else if (e.key === 'Backspace' && !input.value && record.aliases.length) {
        record.aliases.pop();
        paint();
        changed();
      }
    });
    input.addEventListener('blur', commit);
    paint();
    const box = block('div', 'field alias-field', next('span', 'f-label', '别名'), block('div', 'alias-box', list));
    box.addEventListener('click', e => { if (!e.target.closest('button')) input.focus(); });
    return box;
  }
  function contactEditor(record) {
    const original = record.contact, entries = readContacts(original);
    const initial = JSON.stringify(entries);
    const rows = next('div', 'contact-rows');
    const menu = next('div', 'contact-menu');
    menu.id = 'person-contact-types';
    menu.hidden = true;
    const add = btn('＋ 添加联系方式', () => {
      toggleMenu(menu.hidden);
      if (!menu.hidden) menu.firstElementChild.focus();
    }, 'subtle contact-add');
    add.setAttribute('aria-expanded', 'false');
    add.setAttribute('aria-controls', menu.id);
    function toggleMenu(open) {
      menu.hidden = !open;
      add.setAttribute('aria-expanded', String(open));
    }
    function addRow(entry) {
      const value = personField(contactTitle(entry), entry.value, v => { entry.value = v; }, {placeholder: '号码或地址'});
      const custom = entry.type === '其他' && personField('自定义名称', entry.label, v => {
        entry.label = v;
        value.firstElementChild.textContent = contactTitle(entry);
      }, {placeholder: '自定义名称'});
      const remove = btn('×', () => {
        entries.splice(entries.indexOf(entry), 1);
        row.remove();
        add.focus();
      }, 'subtle contact-remove', '移除此联系方式');
      remove.setAttribute('aria-label', '移除此联系方式');
      const row = block('div', 'contact-row', custom || next('span', 'contact-type', contactTitle(entry)), value, remove);
      rows.append(row);
      return (custom || value).querySelector('input');
    }
    for (const entry of entries) addRow(entry);
    for (const type of ['微信', 'QQ', '手机', '邮箱', '其他']) {
      menu.append(btn(type, () => {
        const entry = {type, value: ''};
        entries.push(entry);
        toggleMenu(false);
        addRow(entry).focus();
      }, 'subtle'));
    }
    const section = block('section', 'contact-editor',
      block('header', 'contact-head', h('联系方式', 3, 'f-label'), add, menu), rows);
    section.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || menu.hidden) return;
      e.preventDefault();
      toggleMenu(false);
      add.focus();
    });
    return {section, value() {
      if (JSON.stringify(entries) === initial) return original;
      const filled = entries.filter(entry => entry.value.trim() && (entry.type !== '其他' || entry.label?.trim()));
      const encoded = JSON.stringify(filled);
      return encoded === initial ? original : filled.length ? encoded : '';
    }};
  }
  const splitChips = text => [...new Set(text.split(/[,，、\n]/).map(x => x.trim()).filter(Boolean))];
  function editPerson(id, focus = 'person-name', {sourceBeatId = null} = {}) {
    if (readonly() || busy) return;
    const d = model(), existing = d.persons.find(person => person.id === id);
    if (id && !existing) return;
    const record = existing ? L.copy(existing) : L.person();
    const stats = existing ? L.peopleStats(d).find(({p}) => p.id === id) : {count: 0, featured: 0, linked: []};
    const years = archiveYears(d), uploaded = new Map();
    const load = async hash => uploaded.get(hash) || mediaBlob(hash);
    const previewCard = next('div', 'pe-preview-card');
    function paintPreview() {
      previewCard.replaceChildren(personTile({...stats, p: record}, years, {load, interactive: false}));
    }
    let previewTimer;
    function queuePreview() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => { if (previewCard.isConnected) paintPreview(); }, 120);
    }

    const avatarFile = fileInput(false, 'image/*');
    const avatarStatus = p('', 'pe-portrait-info');
    avatarStatus.setAttribute('role', 'status');
    const avatarPreview = btn('', () => avatarFile.click(), 'person-avatar-preview');
    avatarPreview.setAttribute('aria-label', '选择人物照片');
    const cropAvatar = btn('裁切', () => {
      if (!record.avatar || busy) return;
      void (async () => {
        const blob = await load(record.avatar.original || record.avatar.preview);
        if (!blob) { toast('无法读取当前照片', true); return; }
        openAvatarCropper(blob, {filename: record.avatar.name || 'avatar.webp', allowOriginal: false});
      })();
    }, 'subtle tiny');
    const removeAvatar = btn('移除', () => {
      avatarTask = null;
      record.avatar = null;
      uploaded.clear();
      avatarPreview.focus();
      refreshAvatar();
      queuePreview();
    }, 'subtle tiny');
    function refreshAvatar(size) {
      const face = portrait(record, 'pe-portrait', 'edit', load);
      const image = face.querySelector('img');
      avatarPreview.classList.remove('fresh');
      avatarPreview.replaceChildren(face, block('span', 'pe-drop-hint', next('i', 'pe-camera'), isMobileView() ? '点击更换照片' : '拖入或点击更换'));
      cropAvatar.hidden = !record.avatar;
      removeAvatar.hidden = !record.avatar;
      const status = !record.avatar ? '未设置照片' : size === undefined ? '已设置照片' : '已更换，保存后生效';
      const details = size === undefined ? status : Math.ceil(size / 1024) + ' KB · ' + status;
      avatarStatus.textContent = details;
      const showDimensions = () => {
        if (!avatarPreview.contains(image) || avatarStatus.textContent !== details || !image.naturalWidth) return;
        const dimensions = image.naturalWidth + ' × ' + image.naturalHeight;
        avatarStatus.textContent = size === undefined ? details + ' · ' + dimensions : dimensions + ' · ' + details;
        if (size !== undefined && !isReduced()) avatarPreview.classList.add('fresh');
      };
      if (image?.complete && image.naturalWidth) showDimensions();
      else image?.addEventListener('load', showDimensions, {once: true});
      if (image) image.loading = 'eager';
    }
    let avatarTask = null;
    function replaceAvatar(file) {
      if (!file || busy) return;
      avatarStatus.textContent = '处理照片…';
      const task = P.processFile(file).then(({ref, blobs}) => {
        if (avatarTask !== task) return;
        record.avatar = ref;
        uploaded.clear();
        for (const [hash, blob] of blobs) uploaded.set(hash, blob);
        refreshAvatar(blobs.get(ref.original).size);
        queuePreview();
      }).catch(() => { if (avatarTask === task) avatarStatus.textContent = '照片处理失败，请重新选择照片'; });
      avatarTask = task;
    }
    function openAvatarCropper(source, {filename = 'avatar.webp', allowOriginal = true} = {}) {
      if (!source || busy) return;
      if (typeof globalThis.Cropper !== 'function') {
        if (source instanceof File) replaceAvatar(source);
        return;
      }
      const srcUrl = URL.createObjectURL(source);
      const img = next('img', 'ac-img');
      img.alt = '待裁切的人物照片';
      img.src = srcUrl;
      const stage = block('div', 'ac-stage is-loading', img);
      const prevSquare = next('div', 'ac-preview ac-preview-square');
      const prevCircle = next('div', 'ac-preview ac-preview-circle');
      const metaInfo = p('正在载入照片…', 'ac-meta num');
      const zoomOut = btn('−', () => cropper?.zoom(-0.12), 'subtle tiny ac-icon-btn');
      zoomOut.setAttribute('aria-label', '缩小');
      const zoomIn = btn('＋', () => cropper?.zoom(0.12), 'subtle tiny ac-icon-btn');
      zoomIn.setAttribute('aria-label', '放大');
      const zoomRange = next('input', 'ac-zoom-range');
      zoomRange.type = 'range';
      zoomRange.min = '50';
      zoomRange.max = '400';
      zoomRange.step = '1';
      zoomRange.value = '100';
      zoomRange.setAttribute('aria-label', '缩放比例');
      const zoomLabel = next('span', 'ac-zoom-val num', '100%');
      const rotL = btn('↺ 左转', () => cropper?.rotate(-90), 'subtle tiny');
      const rotR = btn('↻ 右转', () => cropper?.rotate(90), 'subtle tiny');
      const resetBtn = btn('复位', () => {
        if (!cropper) return;
        cropper.reset();
        syncZoomDisplay(baseRatio);
      }, 'subtle tiny');
      const controls = [zoomOut, zoomIn, zoomRange, rotL, rotR, resetBtn];
      for (const el of controls) el.disabled = true;

      const confirmBtn = btn('使用裁切结果', applyCrop, 'primary');
      confirmBtn.disabled = true;
      const cancelBtn = btn('取消', () => closeCropper(), 'subtle');
      const rawBtn = allowOriginal && source instanceof File
        ? btn('直接用原图', () => { closeCropper(); replaceAvatar(source); }, 'subtle')
        : null;

      const tools = block('div', 'ac-tools',
        block('div', 'ac-zoom-group', zoomOut, zoomRange, zoomIn, zoomLabel),
        block('div', 'ac-transform-group', rotL, rotR, resetBtn));
      const stageCol = block('div', 'ac-stage-col',
        stage, tools, p(isMobileView() ? '拖动画面调整构图 · 双指或滑块缩放' : '拖动画面调整构图 · 滚轮或滑块缩放 · 拖边角调节范围', 'ac-tip'));
      const sideCol = block('aside', 'ac-side',
        p('效果预览', 'f-label'),
        block('div', 'ac-preview-grid',
          block('div', 'ac-preview-item',
            block('div', 'ac-card-frame', prevSquare),
            next('span', 'ac-preview-cap', '名录肖像')),
          block('div', 'ac-preview-item',
            block('div', 'ac-orb-frame', prevCircle),
            next('span', 'ac-preview-cap', '星图星辰'))),
        metaInfo);
      const body = block('div', 'dialog-content ac-body', stageCol, sideCol);
      const footer = block('footer', 'ac-footer',
        next('span', 'hint', isMobileView() ? '双指缩放 · 点击下方确认' : '滚轮缩放 · Enter 确认 · Esc 取消'),
        rawBtn, cancelBtn, confirmBtn);

      let cropper = null, baseRatio = 1, syncing = false, exporting = false;
      function syncZoomDisplay(ratio) {
        if (!baseRatio || !Number.isFinite(ratio)) return;
        const pct = Math.max(50, Math.min(400, Math.round((ratio / baseRatio) * 100)));
        syncing = true;
        zoomRange.value = String(pct);
        zoomLabel.textContent = pct + '%';
        syncing = false;
      }
      zoomRange.addEventListener('input', () => {
        if (syncing || !cropper || !baseRatio) return;
        const pct = Number(zoomRange.value);
        zoomLabel.textContent = pct + '%';
        cropper.zoomTo(baseRatio * (pct / 100));
      });
      function closeCropper() {
        if (cropDialog.open && cropDialog.isConnected) cropDialog.close();
      }
      async function applyCrop() {
        if (!cropper || exporting) return;
        exporting = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = '裁切中…';
        try {
          const canvas = cropper.getCroppedCanvas({
            width: 640, height: 640,
            imageSmoothingEnabled: true, imageSmoothingQuality: 'high'
          });
          if (!canvas) throw new Error('无法生成裁切画面');
          const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, 0.92));
          let blob = await encode('image/webp');
          if (!blob || !['image/webp', 'image/png'].includes(blob.type)) blob = await encode('image/png');
          if (!blob) throw new Error('裁切图片导出失败');
          const stem = (filename || 'avatar').replace(/\.[^.]+$/, '') || 'avatar';
          const ext = blob.type === 'image/png' ? '.png' : '.webp';
          const croppedFile = new File([blob], stem + '-crop' + ext, {type: blob.type});
          closeCropper();
          replaceAvatar(croppedFile);
        } catch {
          exporting = false;
          confirmBtn.disabled = false;
          confirmBtn.textContent = '使用裁切结果';
          toast('头像裁切失败，请重试', true);
        }
      }

      const cropDialog = openPanel('裁切人物照片', [body, footer], {
        stack: true,
        cls: 'avatar-crop-dialog',
        eyebrow: '头像裁切',
        onRequestClose: closeCropper
      });
      cropDialog.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          return;
        }
        if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !e.altKey && !e.target.closest('button')) {
          e.preventDefault();
          e.stopPropagation();
          void applyCrop();
        }
      });
      cropDialog.addEventListener('close', () => {
        if (cropper) {
          try { cropper.destroy(); } catch { /* ignore */ }
          cropper = null;
        }
        img.removeAttribute('src');
        URL.revokeObjectURL(srcUrl);
      });

      const mountCropper = () => {
        if (!cropDialog.isConnected || !cropDialog.open) return;
        requestAnimationFrame(() => {
          if (!cropDialog.isConnected || !cropDialog.open) return;
          cropper = new globalThis.Cropper(img, {
            aspectRatio: 1,
            checkOrientation: false,
            viewMode: 1,
            dragMode: 'move',
            autoCropArea: 0.84,
            guides: true,
            center: true,
            highlight: false,
            background: false,
            responsive: true,
            restore: false,
            cropBoxMovable: true,
            cropBoxResizable: true,
            toggleDragModeOnDblclick: false,
            preview: [prevSquare, prevCircle],
            ready() {
              stage.classList.remove('is-loading');
              const imageData = cropper.getImageData();
              const canvasData = cropper.getCanvasData();
              baseRatio = imageData.naturalWidth ? (canvasData.width / imageData.naturalWidth) : 1;
              syncZoomDisplay(baseRatio);
              metaInfo.replaceChildren(block('span', '', '原图 ' + imageData.naturalWidth + ' × ' + imageData.naturalHeight), block('span', '', '导出 640 × 640'));
              for (const el of controls) el.disabled = false;
              confirmBtn.disabled = false;
            },
            zoom(e) {
              if (!baseRatio) return;
              const minRatio = baseRatio * 0.5;
              const maxRatio = baseRatio * 4;
              if (e.detail.ratio < minRatio || e.detail.ratio > maxRatio) {
                e.preventDefault();
                return;
              }
              syncZoomDisplay(e.detail.ratio);
            }
          });
        });
      };
      img.addEventListener('error', () => {
        closeCropper();
        toast('无法读取这张照片，请换一张图片试试', true);
      }, {once: true});
      if (img.complete && img.naturalWidth) mountCropper();
      else img.addEventListener('load', mountCropper, {once: true});
      if (isReduced()) cropDialog.classList.add('in');
      else requestAnimationFrame(() => requestAnimationFrame(() => { if (cropDialog.open) cropDialog.classList.add('in'); }));
    }
    avatarFile.addEventListener('change', () => {
      const file = avatarFile.files[0];
      avatarFile.value = '';
      if (file) openAvatarCropper(file, {filename: file.name, allowOriginal: true});
    });
    function acceptsImage(transfer) {
      return [...transfer.items].some(item => item.kind === 'file' && item.type.startsWith('image/'));
    }
    for (const event of ['dragenter', 'dragover']) avatarPreview.addEventListener(event, e => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      const accepted = !busy && acceptsImage(e.dataTransfer);
      avatarPreview.classList.toggle('over', accepted);
      e.dataTransfer.dropEffect = accepted ? 'copy' : 'none';
    });
    avatarPreview.addEventListener('dragleave', e => {
      if (!avatarPreview.contains(e.relatedTarget)) avatarPreview.classList.remove('over');
    });
    avatarPreview.addEventListener('drop', e => {
      e.preventDefault();
      avatarPreview.classList.remove('over');
      const file = [...e.dataTransfer.files].find(file => file.type.startsWith('image/'));
      if (file) openAvatarCropper(file, {filename: file.name, allowOriginal: true});
    });
    refreshAvatar();

    const defaultTitle = existing ? existing.name : '新的人';
    const name = keyed(personField('名字', record.name, v => {
      record.name = v;
      dialog.querySelector('#panel-title').textContent = v.trim() || defaultTitle;
      const monogram = avatarPreview.querySelector('.avatar > span');
      if (monogram) monogram.textContent = Array.from(v.trim())[0] || '人';
    }, {placeholder: '怎么称呼 TA'}), 'person-name');
    name.classList.add('f-name');
    const nameInput = name.querySelector('input');
    nameInput.setAttribute('aria-required', 'true');
    nameInput.addEventListener('input', () => nameInput.removeAttribute('aria-invalid'));
    // §6.6 的原型上限为 300，旧档案与合并后超过上限的原文仍可编辑。
    const viewLimit = Math.max(300, record.view.length);
    const counter = next('span', 'num', record.view.length + ' / ' + viewLimit);
    const view = keyed(personField('我眼中的 TA', record.view, v => {
      record.view = v;
      counter.textContent = v.length + ' / ' + viewLimit;
    }, {area: true, rows: 3, maxLength: viewLimit, placeholder: '写一件只有你知道的小事'}), 'person-view');
    const hobbies = personField('爱好', record.hobbies, v => { record.hobbies = v; }, {area: true, rows: 2, placeholder: '比如：包饺子、下象棋'});
    for (const area of [view, hobbies].map(label => label.querySelector('textarea'))) growArea(area);
    const birthday = personField('生日', record.birthday, v => { record.birthday = v; },
      {cls: 'num-field', placeholder: '年、年月或年月日'});
    const contacts = contactEditor(record);
    // P1-25：右栏拆成「身份 / 记忆 / 资料」三段，单行输入回车跳下一项。
    const identityCol = block('div', 'person-identity',
      block('section', 'pe-sec', h('身份', 3, 'pe-sec-h'), name,
        personField('关系 / 一句话角色', record.role, v => { record.role = v; }, {placeholder: '比如：大学室友，总是第一个到球场的人'}),
        categoryEditor(record, queuePreview),
        aliasEditor(record, queuePreview)),
      block('section', 'pe-sec', h('记忆', 3, 'pe-sec-h'),
        block('div', '', view, block('div', 'person-field-note', next('span', '', '从一个具体的瞬间写起。'), counter)),
        hobbies),
      block('section', 'pe-sec', h('资料', 3, 'pe-sec-h'), birthday, contacts.section));
    identityCol.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (!e.target.matches('input:not([type="checkbox"]):not([type="file"])')) return;
      e.preventDefault();
      const fields = [...identityCol.querySelectorAll('input:not([type="checkbox"]):not([type="file"]):not(:disabled), textarea:not(:disabled)')];
      const idx = fields.indexOf(e.target);
      if (idx >= 0 && idx < fields.length - 1) fields[idx + 1].focus();
    });
    const wrap = block('div', 'dialog-content person-form',
      block('aside', 'person-avatar-editor', avatarPreview, avatarStatus, avatarFile,
        block('div', 'actions pe-left-actions', btn('更换照片', () => avatarFile.click(), 'subtle tiny'), cropAvatar, removeAvatar),
        block('div', 'pe-preview', p('名录卡预览', 'f-label'), previewCard)),
      identityCol);
    wrap.addEventListener('input', queuePreview);
    paintPreview();

    // 打开时的快照；联系方式在子编辑器里，比较时按保存时的口径折算回 record。
    const snapshot = JSON.stringify(record);
    const changed = () => JSON.stringify({...record, contact: contacts.value()}) !== snapshot;
    const keyHint = isMobileView() ? '点击下方保存人物' : 'Ctrl+S / Ctrl+Enter 保存 · Esc 关闭';
    const hint = next('span', 'hint');
    hint.setAttribute('role', 'status');
    const guard = unsavedGuard(changed, hint, keyHint);
    let phase = '';
    async function dismiss(dialog) {
      if (!dialog.open || dialog.classList.contains('out')) return;
      if (!isReduced()) {
        dialog.classList.add('out');
        await new Promise(resolve => setTimeout(resolve, 260));
      }
      if (dialog.open && dialog.isConnected) dialog.close();
    }
    const requestClose = () => { if (!phase && guard.allow(dialog)) void dismiss(dialog); };
    const saveButton = btn('保存人物', savePerson, 'primary save');
    const saveLabel = next('span', '', saveButton.textContent);
    saveLabel.setAttribute('role', 'status');
    saveButton.replaceChildren(saveLabel);
    const cancel = btn('取消', requestClose, 'subtle');
    function savePerson() {
      if (phase || dialog.classList.contains('out') || busy) return;
      guard.reset();
      if (!record.name.trim()) {
        nameInput.setAttribute('aria-invalid', 'true');
        nameInput.focus();
        toast('请输入名字', true);
        return;
      }
      void run(async () => {
        phase = 'saving';
        wrap.inert = cancel.disabled = true;
        saveButton.setAttribute('aria-disabled', 'true');
        saveButton.classList.add('saving');
        saveLabel.textContent = '保存中…';
        try {
          if (avatarTask) await avatarTask;
          if (readonly()) throw new Error('当前页面为只读');
          record.name = record.name.trim();
          record.contact = contacts.value();
          // P2-11：对比保存前后快照，标记变动过的区块做 1.4s「墨迹干透」回落提示。
          const changedSecs = [];
          if (!existing || existing.name !== record.name || existing.role !== record.role ||
            JSON.stringify(existing.categories) !== JSON.stringify(record.categories) ||
            JSON.stringify(existing.avatar) !== JSON.stringify(record.avatar)) changedSecs.push('hero');
          if (!existing || existing.view !== record.view) changedSecs.push('quote');
          if (!existing || existing.birthday !== record.birthday || existing.hobbies !== record.hobbies ||
            existing.contact !== record.contact || JSON.stringify(existing.aliases) !== JSON.stringify(record.aliases)) changedSecs.push('facts');
          if (changedSecs.length && !isReduced()) justEditedPerson = {id: record.id, sections: changedSecs};
          const draft = L.copy(model()), index = draft.persons.findIndex(person => person.id === record.id);
          if (index < 0) draft.persons.push(record); else draft.persons[index] = record;
          // 从事件页「新建人物」进入时，保存后自动关联到当前瞬间。
          if (sourceBeatId) {
            const targetBeat = findBeat(draft, sourceBeatId);
            if (targetBeat && !targetBeat.people.includes(record.id)) targetBeat.people.push(record.id);
          }
          const generation = await persist(store, current, draft, new Map([...stagedBlobs, ...uploaded]),
            operation(existing ? '编辑人物' : '建人物档案', {notes: repairNotes}));
          adopt(generation, {reset: false});
          announce();
          phase = 'saved';
          saveButton.classList.replace('saving', 'saved');
          saveLabel.textContent = '已保存';
          if (dialog.isConnected && !isReduced()) await new Promise(resolve => setTimeout(resolve, 650));
          await dismiss(dialog);
          if (sourceBeatId) {
            render(true);
            toast('已新建并关联人物：' + record.name);
          } else {
            go('person/' + record.id);
            toast('人物档案已保存');
          }
        } finally {
          saveButton.classList.remove('saving');
          if (phase !== 'saved') {
            phase = '';
            wrap.inert = cancel.disabled = false;
            saveButton.removeAttribute('aria-disabled');
            saveLabel.textContent = '保存人物';
          }
        }
      }, {write: true});
    }
    const footer = block('footer', 'person-form-actions', hint, cancel, saveButton);
    pendingFocus = focus;
    const dialog = openPanel(defaultTitle, [wrap, footer], {cls: 'person-dialog',
      eyebrow: existing ? '人物档案' : '新建人物档案', onRequestClose: requestClose, onSave: savePerson, focusKey: pendingFocus});
    pendingFocus = '';
    // 弹窗内的 Ctrl+S / Ctrl+Enter 只保存这个人，不再冒泡到全局「已自动保存」。
    dialog.addEventListener('keydown', e => {
      const k = (e.key || '').toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || (k !== 's' && k !== 'enter')) return;
      e.preventDefault();
      e.stopPropagation();
      savePerson();
    });
    dialog.addEventListener('close', () => clearTimeout(previewTimer));
    if (isReduced()) dialog.classList.add('in');
    else requestAnimationFrame(() => requestAnimationFrame(() => { if (dialog.open) dialog.classList.add('in'); }));
  }
  function mergePeople(id) {
    const others = model().persons.filter(p => p.id !== id);
    let target = others[0]?.id;
    if (!target) return;
    openPanel('合并别名人物', block('div', 'dialog-content form-stack',
      p('合并后会把对方的共同瞬间连到当前人物，并保留旧版本。'),
      select('被合并的人物', others.map(p => [p.id, p.name]), target, v => { target = v; }),
      btn('确认合并', () => run(async () => {
        const draft = L.copy(model()), a = draft.persons.find(p => p.id === id), b = draft.persons.find(p => p.id === target);
        L.assert(a && b, '找不到要合并的人物');
        a.aliases = [...new Set([...a.aliases, b.name, ...b.aliases])].filter(name => name !== a.name);
        a.categories = [...new Set([...a.categories, ...b.categories])];
        for (const key of ['role','view','hobbies','birthday']) {
          if (b[key] && a[key] !== b[key]) a[key] = [a[key], b[key]].filter(Boolean).join('\n');
        }
        // 多条联系方式用 JSON 数组保存，合并人物时沿用原有的两边都保留。
        if (b.contact && a.contact !== b.contact) {
          a.contact = a.contact ? JSON.stringify([...readContacts(a.contact), ...readContacts(b.contact)]) : b.contact;
        }
        a.avatar ||= b.avatar;
        a.starred ||= b.starred;
        for (const item of draft.beats) if (item.people.includes(b.id)) {
          item.people = [...new Set(item.people.map(pid => pid === b.id ? a.id : pid))];
          item.updatedAt = L.now();
        }
        draft.persons = draft.persons.filter(p => p.id !== b.id);
        const generation = await persist(store, current, draft, stagedBlobs, operation('合并人物', {notes: repairNotes}));
        adopt(generation, {reset:false});
        announce();
        closeOverlay();
        render();
        toast('人物已合并');
      }, {write:true}), 'primary')));
  }

  // ───────────── 工作台：状态与写入 ─────────────
  let treeHost = null, pendingFocus = '', seededFor = null, autoTimer = 0, queued = [], lastRoute = null;
  function deskPath(node = selected, branch = zoom) {
    return 'desk/' + (node || 'inbox') + (branch ? '?zoom=' + encodeURIComponent(branch) : '');
  }
  const findBeat = (d, id) => d.beats.find(b => b.id === id);
  const localDay = iso => new Date(iso).toLocaleDateString('sv');
  const sourceName = {quick: '记一笔', desk: '整理时新建', agent: '讲一段', 'import-v060': 'v0.6.0 迁移'};
  // Desk edits stay in memory; the browser archive saves them shortly after, the folder archive on Ctrl+S.
  function deskEdit(mutator, opts = {}) {
    if (readonly()) return;
    if (busy) { queued.push([mutator, opts]); scheduleAuto(300); return; }
    edit(mutator, opts);
    if (opts.refresh) render();
    scheduleAuto(opts.structural ? 60 : 900);
  }
  function scheduleAuto(ms) {
    if (store !== browser) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(autosave, ms);
  }
  async function autosave() {
    if (store !== browser || readonly() || failed) return;
    if (busy) { scheduleAuto(300); return; }
    if (dirty && !groupDateDrafts.size) {
      const undo = deskUndo;
      await run(async () => {
        pending ||= operation('整理', {notes: repairNotes});
        const saved = await persist(store, current, model(), stagedBlobs, pending);
        adopt(saved, {reset: false});
        deskUndo = undo;
        announce();
      }, {write: true});
    }
    const waiting = queued;
    queued = [];
    for (const [mutator, opts] of waiting) edit(mutator, opts);
    if (waiting.some(([, opts]) => opts.refresh)) render();
    if (waiting.length) scheduleAuto(200);
    paintStatus();
  }
  function commitNow(mutator, action, after) {
    return run(async () => {
      const draft = L.copy(model());
      mutator(draft);
      const generation = await persist(store, current, draft, stagedBlobs, operation(action, {notes: repairNotes}));
      adopt(generation, {reset: false});
      announce();
      after?.();
      render();
      toast(action + ' · 已保存');
    }, {write: true});
  }
  function updateBeat(id, fn, opts) {
    deskEdit(d => { const b = findBeat(d, id); if (b) { fn(b, d); b.updatedAt = L.now(); } }, opts);
  }
  function updateGroup(id, fn, opts) {
    deskEdit(d => { const g = L.node(d, id); if (g) fn(g, d); }, opts);
  }
  function undoDesk() {
    if (busy || readonly() || !deskUndo.length) return;
    const last = deskUndo.pop();
    working = last.data;
    stagedBlobs = last.blobs;
    dirty++;
    pending = null;
    failed = '';
    if (last.selected && (last.selected === 'inbox' || L.node(working, last.selected))) {
      selected = last.selected;
      if (zoom && !L.node(working, zoom)) zoom = '';
      go(deskPath(selected, zoom), {replace: true});
    } else render();
    scheduleAuto(60);
    toast('已撤销' + (last.label ? '：' + last.label : ''));
  }
  function keyed(wrapper, key) {
    const widget = wrapper.matches('button[role="switch"],input,textarea,select') ? wrapper : wrapper.querySelector('input,textarea,select');
    if (widget) widget.dataset.key = key;
    return wrapper;
  }
  function group(title, ...children) {
    const body = block('div', 'isec-b', ...children);
    const arrow = next('i', '', '⌄');
    arrow.setAttribute('aria-hidden', 'true');
    const head = btn(title, () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
      if (body.hidden) closedInspectorGroups.add(title);
      else closedInspectorGroups.delete(title);
      writePref('lifeline.insp.closed', [...closedInspectorGroups].join('|'));
    }, 'isec-h');
    head.append(arrow);
    body.hidden = closedInspectorGroups.has(title);
    head.setAttribute('aria-expanded', String(!body.hidden));
    return block('section', 'insp-group isec', head, body);
  }
  const closedInspectorGroups = new Set(readPref('lifeline.insp.closed').split('|').filter(Boolean));
  function banners() {
    return [current.problem && errorBanner(current.problem),
      !releaseOwner && block('div', 'banner row', '此标签页为只读。关闭正在编辑的标签页后可接管。',
        btn('刷新 / 接管', () => refreshReader().catch(e => toast(reason(e), true)), 'subtle')),
      repairNotes.length ? block('div', 'banner row', '已在内存修复 ' + repairNotes.length + ' 处归属。',
        btn('保存修复', save, 'subtle')) : null];
  }
  function placeChoices(d, forType) {
    const out = forType === 'beat' ? [['inbox', '收件箱']] : [];
    for (const a of L.children(d)) {
      out.push([a.id, L.label(a)]);
      if (forType === 'beat') for (const s of L.children(d, a.id).filter(x => L.kind(x) === 'scene'))
        out.push([s.id, L.label(a) + ' › ' + L.label(s)]);
    }
    return out;
  }
  function moveTo(id, target) {
    const item = L.node(model(), id);
    if (!item || L.parentKey(item) === target || readonly()) return;
    const destName = target === 'inbox' ? '收件箱' : L.label(L.node(model(), target));
    deskEdit(d => L.move(d, L.node(d, id), target), {structural: true, label: '移动「' + L.label(item) + '」'});
    render();
    toast('已移到 ' + destName, false, {label: '撤销', onClick: undoDesk});
  }
  function insert(type, parent = 'root') {
    if (readonly() || busy) return;
    let made = null;
    const label = {act: '新建幕', scene: '新建场', beat: '新建瞬间'}[type] || '新建';
    deskEdit(d => {
      if (type === 'act') { made = L.act(); made.order = L.nextOrder(d, 'root'); d.acts.push(made); return; }
      if (type === 'scene') { made = L.scene(parent); made.order = L.nextOrder(d, parent); d.scenes.push(made); return; }
      made = L.beat('', null, null, 'desk');
      if (parent && parent !== 'inbox' && parent !== 'root') L.move(d, made, parent);
      else made.order = L.nextOrder(d, 'inbox');
      d.beats.push(made);
    }, {structural: true, label});
    if (!made) return;
    if (type !== 'beat') expanded.add(made.id);
    if (parent && parent !== 'root' && parent !== 'inbox') expanded.add(parent);
    pendingFocus = 'title-' + made.id;
    go(deskPath(made.id, zoom), {replace: pathParts()[0] === 'desk'});
  }
  function groupIntoScene(id) {
    let made = null;
    deskEdit(d => {
      const b = findBeat(d, id);
      made = L.scene(b.actId);
      made.order = b.order;
      d.scenes.push(made);
      L.move(d, b, made.id);
    }, {structural: true, label: '合成一场'});
    if (!made) return;
    expanded.add(made.id);
    pendingFocus = 'title-' + made.id;
    go(deskPath(made.id, zoom), {replace: true});
  }
  function removeNode(id) {
    const d = model(), item = L.node(d, id);
    if (!item || readonly()) return;
    const type = L.kind(item), parent = L.parentKey(item), name = L.label(item);
    if (type === 'act') {
      const n = d.beats.filter(b => b.actId === id).length;
      if (n && !confirm('「' + name + '」里的 ' + n + ' 个瞬间会回到收件箱，场一并删除。继续？')) return;
    }
    deskEdit(dd => L.remove(dd, L.node(dd, id)), {structural: true, label: '删除「' + name + '」'});
    selected = parent === 'root' ? 'inbox' : parent;
    if (zoom && !L.node(model(), zoom)) zoom = '';
    go(deskPath(selected, zoom), {replace: true});
    toast({act: '幕已删除，瞬间回到收件箱', scene: '场已拆散，瞬间留在幕里', beat: '瞬间已删除'}[type], false,
      {label: '撤销', onClick: undoDesk});
  }

  // ───────────── 工作台：大纲树 ─────────────
  const filtering = () => !!(filters.query?.trim() || filters.person || filters.tag || filters.featured || filters.from || filters.to);
  function treeModel() {
    const d = model(), rows = [], active = filtering();
    const keep = x => L.kind(x) !== 'beat' || !active || L.matches(d, x, filters);
    const visit = (item, depth) => {
      const type = L.kind(item);
      const kids = type === 'beat' ? [] : L.children(d, item.id).filter(keep);
      const total = type === 'act' ? d.beats.filter(b => b.actId === item.id).length :
        type === 'scene' ? d.beats.filter(b => b.sceneId === item.id).length : 0;
      const open = type !== 'beat' && (expanded.has(item.id) || item.id === zoom || (active && kids.length > 0));
      rows.push({item, type, depth, total, open, empty: type !== 'beat' && !kids.length});
      if (open) for (const kid of kids) visit(kid, depth + 1);
    };
    const root = zoom && L.node(d, zoom);
    for (const item of root ? [root] : L.children(d)) visit(item, 0);
    return rows;
  }
  function toggleOpen(id) {
    if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
    paintTree();
  }
  function paintTree() {
    if (!treeHost?.isConnected) return;
    treeHost.querySelector('.tree-items').replaceChildren(...treeContent());
    paintOutlineBar(treeHost);
  }
  function paintOutlineBar(tree, ensureVisible = false) {
    const row = tree.querySelector('.tree-row.selected');
    const bar = tree.querySelector('.ol-bar');
    if (row) {
      bar.style.transform = 'translateY(' + row.offsetTop + 'px)';
      // P1-11：手算 offsetTop，只滚动大纲树容器本身，不触发页面滚动。
      if (ensureVisible) {
        const top = row.offsetTop, bottom = top + row.offsetHeight;
        if (top < tree.scrollTop + 6) tree.scrollTop = Math.max(0, top - 6);
        else if (bottom > tree.scrollTop + tree.clientHeight - 6) tree.scrollTop = bottom - tree.clientHeight + 6;
      }
    }
    bar.classList.toggle('on', !!row);
  }
  function treeContent() {
    const d = model(), rows = treeModel(), ro = readonly();
    const inboxCount = L.children(d, 'inbox').length;
    const inbox = next('div', 'tree-row inbox' + (selected === 'inbox' ? ' selected' : ''));
    inbox.setAttribute('role', 'treeitem');
    inbox.setAttribute('aria-label', inboxCount ? '收件箱 ' + inboxCount + ' 个待处理' : '收件箱');
    const dot = next('span', 'inbox-unread');
    dot.setAttribute('aria-hidden', 'true');
    inbox.setAttribute('aria-selected', String(selected === 'inbox'));
    inbox.append(next('span', 'twisty-gap'), next('span', 'dot inbox'), next('span', 'tree-label', '收件箱'));
    if (inboxCount) inbox.append(dot, next('span', 'tree-meta num', String(inboxCount)));
    inbox.addEventListener('click', () => go(deskPath('inbox', zoom), {replace: true}));
    if (!ro) dropTarget(inbox);
    const list = [];
    for (const r of rows) {
      list.push(treeRow(r, ro));
      if (r.open && r.empty) {
        const hint = next('div', 'tree-hint', r.type === 'act' ? '还没有瞬间' : '这一场还空着');
        hint.style.setProperty('--depth', r.depth + 1);
        if (!ro) hint.append(btn('＋', () => insert('beat', r.item.id), 'tree-add', '在这里记一个瞬间'));
        list.push(hint);
      }
    }
    if (!rows.length) list.push(p('还没有幕。点下面的「＋ 新的一幕」开始。', 'tree-hint'));
    return [inbox, ...list];
  }
  function treeRow(r, ro) {
    const {item, type, depth} = r;
    const row = next('div', 'tree-row ' + type + (item.id === selected ? ' selected' : ''));
    row.dataset.id = item.id;
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-selected', String(item.id === selected));
    row.style.setProperty('--depth', depth);
    if (type === 'beat') row.append(next('span', 'twisty-gap'), next('span', 'dot beat' + (item.featured ? ' featured' : '')));
    else {
      row.setAttribute('aria-expanded', String(r.open));
      // P1-16：箭头固定为 ›，展开时由 CSS 旋转 90°。
      const twisty = btn('›', e => { e.stopPropagation(); toggleOpen(item.id); }, 'twisty', r.open ? '折叠' : '展开');
      twisty.tabIndex = -1;
      const dot = btn('', e => { e.stopPropagation(); go(deskPath(item.id, item.id), {replace: true}); }, 'dot ' + type, '只看这一支');
      dot.tabIndex = -1;
      row.append(twisty, dot);
    }
    row.append(next('span', 'tree-label', L.label(item)));
    if (item.featured) row.append(next('span', 'star', '★'));
    const when = type === 'beat' ? (item.date ? item.date.slice(0, 7) : '') : item.start;
    if (when) row.append(next('span', 'tree-meta num', when));
    if (type !== 'beat') row.append(next('span', 'tree-meta num count', String(r.total)));
    if (isMobileView() && mobileOutlineEdit && !ro) {
      const upBtn = btn('↑', e => { e.stopPropagation(); shiftNode(item, -1); }, 'm-shift-btn', '上移');
      const dnBtn = btn('↓', e => { e.stopPropagation(); shiftNode(item, 1); }, 'm-shift-btn', '下移');
      const handle = next('span', 'm-drag-handle');
      handle.setAttribute('aria-label', '长按拖动调序');
      handle.append(M?.ICONS?.grip ? M.ICONS.grip() : next('span', '', '≡'));
      row.append(block('span', 'm-drag-controls', upBtn, dnBtn, handle));
    } else if (!ro && type !== 'beat') {
      const add = btn('＋', e => { e.stopPropagation(); insert('beat', item.id); }, 'tree-add', '在这里记一个瞬间');
      add.tabIndex = -1;
      row.append(add);
    }
    row.addEventListener('click', () => {
      if (isMobileView() && mobileOutlineEdit) return;
      if (isMobileView()) {
        mobileDeskEditing = true;
        mobileInspOpen = false;
        M?.pushLayer('desk-edit', () => {
          mobileDeskEditing = false;
          mobileInspOpen = false;
          render(true);
        });
      }
      pendingFocus = 'tree';
      go(deskPath(item.id, zoom), {replace: true});
    });
    if (!ro) dragSource(row, item);
    if (!ro) dropTarget(row, item);
    return row;
  }
  function dropMode(row, item, e) {
    const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / Math.max(1, r.height);
    if (L.kind(item) === 'beat') return y < 0.5 ? 'before' : 'after';
    return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'into';
  }
  function dropAllowed(d, dragged, targetId, mode) {
    // 本批允许从幕、场退回收件箱，收件箱仍按原有顺序显示。
    if (targetId === 'inbox') return !!dragged?.actId && L.kind(dragged) === 'beat';
    const target = L.node(d, targetId);
    if (!dragged || !target || dragged.id === target.id) return false;
    const dt = L.kind(dragged), tt = L.kind(target);
    if (mode === 'into') return dt === 'beat' ? tt !== 'beat' : dt === 'scene' && tt === 'act';
    const key = L.parentKey(target);
    if (dt === 'act') return key === 'root';
    if (key === 'root' || key === 'inbox') return false;
    if (dt === 'scene') return L.kind(L.node(d, key)) === 'act';
    return true;
  }
  function applyDrop(draggedId, targetId, mode) {
    const before = model();
    if (!dropAllowed(before, L.node(before, draggedId), targetId, mode)) {
      toast('这里放不下', true);
      return;
    }
    if (targetId === 'inbox') {
      moveTo(draggedId, 'inbox');
      return;
    }
    let note = '';
    const draggedNode = L.node(before, draggedId);
    const targetNode = L.node(before, targetId);
    const destKey = mode === 'into' ? targetNode.id : L.parentKey(targetNode);
    const holderBefore = destKey === 'root' ? null : L.node(before, destKey);
    const sortModeBefore = holderBefore ? holderBefore.sortMode : before.meta.rootSortMode;
    // 子项默认按时间排，除非用户在右侧设置里显式切为「手排」；按日期排序时拖放仅改变归属，不悄悄切手排。
    if (mode !== 'into' && sortModeBefore !== 'manual') {
      if (L.parentKey(draggedNode) === destKey) {
        toast(isMobileView() ? '当前按时间排序 · 请先点上方「手排」再调序' : '当前按日期自动排序 · 如需手排请在右侧将「排序」切为手排');
        return;
      }
      moveTo(draggedId, destKey);
      return;
    }
    deskEdit(d => {
      const dragged = L.node(d, draggedId), target = L.node(d, targetId);
      if (mode === 'into') { L.move(d, dragged, target.id); return; }
      const key = L.parentKey(target);
      if (L.parentKey(dragged) !== key) L.move(d, dragged, key);
      const list = L.children(d, key).filter(x => x.id !== dragged.id);
      list.splice(list.indexOf(target) + (mode === 'after' ? 1 : 0), 0, dragged);
      L.reorder(d, key, list);
    }, {structural: true, label: '调整「' + (draggedNode ? L.label(draggedNode) : '条目') + '」位置'});
    if (L.kind(L.node(model(), targetId)) !== 'beat' && mode === 'into') expanded.add(targetId);
    render();
    if (note) toast(note, false, {label: '撤销', onClick: undoDesk});
  }
  function clearHoverExpand() {
    clearTimeout(hoverExpandTimer);
    hoverExpandTimer = 0;
    hoverExpandId = '';
  }
  function clearDrop() {
    clearHoverExpand();
    for (const e of document.querySelectorAll('.drop-before,.drop-after,.drop-on'))
      e.classList.remove('drop-before', 'drop-after', 'drop-on');
  }
  // 收件箱卡片拖动时的迷你信封残影（替代整张大卡片残影）。
  function makeEnvelopeDragGhost(title) {
    const c = next('canvas');
    const w = 112, h = 68, dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = w * dpr; c.height = h * dpr;
    c.className = 'drag-envelope-ghost';
    const g = c.getContext('2d');
    if (g) {
      g.scale(dpr, dpr);
      // 暖米信封底
      g.fillStyle = '#fbf3e5';
      g.strokeStyle = 'rgba(138, 88, 66, .55)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect(4, 6, w - 8, h - 12, 6);
      g.fill();
      g.stroke();
      // 折角封盖
      g.beginPath();
      g.moveTo(5, 8);
      g.lineTo(w / 2, 34);
      g.lineTo(w - 5, 8);
      g.strokeStyle = 'rgba(154, 96, 72, .45)';
      g.lineWidth = 1.2;
      g.stroke();
      // 朱砂火漆印
      g.beginPath();
      g.arc(w / 2, 34, 7.5, 0, Math.PI * 2);
      g.fillStyle = '#a8432f';
      g.fill();
      g.fillStyle = '#fff5e6';
      g.font = '600 8px serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('记', w / 2, 34.5);
      // 底部标题微字
      const brief = Array.from((title || '瞬间').trim()).slice(0, 7).join('');
      g.fillStyle = 'rgba(70, 48, 42, .78)';
      g.font = '10.5px sans-serif';
      g.fillText(brief, w / 2, h - 13);
    }
    return c;
  }
  let dragScrollSpeed = 0, dragScrollRaf = 0;
  function tickTreeDragScroll() {
    dragScrollRaf = 0;
    if (!dragId || !treeHost?.isConnected || !dragScrollSpeed) return;
    treeHost.scrollTop += dragScrollSpeed;
    dragScrollRaf = requestAnimationFrame(tickTreeDragScroll);
  }
  function onDocDragOverTreeScroll(e) {
    if (!dragId || !treeHost?.isConnected) return;
    if (treeHost.scrollHeight <= treeHost.clientHeight + 1) { dragScrollSpeed = 0; return; }
    const r = treeHost.getBoundingClientRect();
    const topHot = Math.max(r.top + 56, 68);
    const botHot = Math.min(r.bottom - 56, innerHeight - 68);
    if (e.clientY <= topHot) {
      const ratio = clamp((topHot - e.clientY) / Math.max(48, topHot), .18, 1);
      dragScrollSpeed = -(4 + ratio * 12);
    } else if (e.clientY >= botHot) {
      const ratio = clamp((e.clientY - botHot) / Math.max(48, innerHeight - botHot), .18, 1);
      dragScrollSpeed = 4 + ratio * 12;
    } else {
      dragScrollSpeed = 0;
    }
    if (dragScrollSpeed && !dragScrollRaf) dragScrollRaf = requestAnimationFrame(tickTreeDragScroll);
  }
  function onDocWheelTreeScroll(e) {
    if (!dragId || !treeHost?.isConnected || e.ctrlKey) return;
    if (treeHost.scrollHeight <= treeHost.clientHeight + 1) return;
    const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? treeHost.clientHeight : 1;
    treeHost.scrollTop += e.deltaY * unit;
    e.preventDefault();
  }
  function startTreeDragScroll() {
    document.addEventListener('dragover', onDocDragOverTreeScroll);
    document.addEventListener('wheel', onDocWheelTreeScroll, {passive: false});
  }
  function stopTreeDragScroll() {
    dragScrollSpeed = 0;
    cancelAnimationFrame(dragScrollRaf);
    dragScrollRaf = 0;
    document.removeEventListener('dragover', onDocDragOverTreeScroll);
    document.removeEventListener('wheel', onDocWheelTreeScroll);
  }
  function syncInboxDropHints(beatId) {
    const bar = app.querySelector('.inbox-dropbar');
    if (!bar) return;
    const d = model();
    const beat = beatId ? L.node(d, beatId) : null;
    const yr = beat?.date && /^\d{4}/.test(beat.date) ? Number(beat.date.slice(0, 4)) : null;
    const nowY = new Date().getFullYear();
    let matched = 0;
    for (const slot of bar.querySelectorAll('.idb-act')) {
      const act = L.node(d, slot.dataset.actId);
      let fit = false;
      if (yr !== null && act && (act.start || act.end)) {
        const s = act.start && /^\d{4}/.test(act.start) ? Number(act.start.slice(0, 4)) : -Infinity;
        const e = act.end && /^\d{4}/.test(act.end) ? Number(act.end.slice(0, 4)) : nowY;
        fit = yr >= s && yr <= e;
      }
      slot.classList.toggle('suggest', fit);
      if (fit) matched++;
    }
    const hint = bar.querySelector('.idb-hint');
    if (hint) {
      if (beat) {
        hint.textContent = matched ?
          '「' + (beat.date || '待归位') + '」· 暖金信箱为日期吻合建议，松手或点击即可投递' :
          '「' + L.label(beat) + '」· 点击下方任意信箱投递' + (isMobileView() ? '（再点「投递 ▾」取消）' : '（Esc 取消）');
      } else {
        hint.textContent = isMobileView() ? '点卡片「投递 ▾」后轻点下方信箱，或直接拖入信口' : '把瞬间拖进下方信箱口，或点卡片「投递 ▾」后点选一座信箱';
      }
    }
  }
  let inboxPickId = '';
  function setInboxPick(id) {
    inboxPickId = id || '';
    document.body.classList.toggle('inbox-picking', !!inboxPickId);
    for (const c of app.querySelectorAll('.inbox-card')) {
      c.classList.toggle('picking', !!inboxPickId && c.dataset.id === inboxPickId);
    }
    syncInboxDropHints(inboxPickId);
  }
  let inboxGhostEl = null;
  function getInboxGhost() {
    if (inboxGhostEl?.isConnected) return inboxGhostEl;
    const flap = next('div', 'idb-g-flap');
    const stamp = next('span', 'idb-g-stamp num');
    const seal = next('span', 'idb-g-seal', '忆');
    const lbl = next('span', 'idb-g-lbl');
    inboxGhostEl = block('div', 'idb-ghost', block('div', 'idb-g-env', flap, stamp, seal, lbl));
    inboxGhostEl.setAttribute('aria-hidden', 'true');
    document.body.append(inboxGhostEl);
    return inboxGhostEl;
  }
  function deliverInboxToAct(beatId, actId, slotEl, {fromDrag = false, cardEl = null} = {}) {
    if (!beatId || !actId || readonly()) return;
    const d = model(), beat = L.node(d, beatId), act = L.node(d, actId);
    if (!beat || !act || L.kind(beat) !== 'beat') return;
    setInboxPick('');
    document.body.classList.remove('dragging-inbox');
    const slot = slotEl || app.querySelector('.idb-act[data-act-id="' + CSS.escape(actId) + '"]');
    const actIdx = chronologicalActs(d.acts).findIndex(a => a.id === actId);
    const actNo = actIdx >= 0 ? String(actIdx + 1).padStart(2, '0') + ' ' : '';
    const commitMove = () => {
      const noDate = !beat.date;
      deskEdit(x => {
        const b = L.node(x, beatId);
        if (b && L.node(x, actId)) L.move(x, b, actId);
      }, {structural: true, label: '投递「' + L.label(beat) + '」至「' + L.label(act) + '」'});
      render();
      toast('已投递至「' + actNo + L.label(act) + '」' + (noDate ? ' · 记得补上日期' : ''), false, {label: '撤销', onClick: undoDesk});
    };
    if (slot && !isReduced()) {
      const ghost = getInboxGhost();
      ghost.querySelector('.idb-g-lbl').textContent = L.label(beat);
      ghost.querySelector('.idb-g-stamp').textContent = beat.date ? beat.date.slice(0, 4) : '—';
      if (!fromDrag) {
        const srcCard = cardEl || app.querySelector('.inbox-card[data-id="' + CSS.escape(beatId) + '"]');
        const cr = srcCard?.getBoundingClientRect();
        ghost.className = 'idb-ghost';
        ghost.style.opacity = '1';
        ghost.style.display = 'block';
        if (cr) ghost.style.transform = 'translate3d(' + (cr.left + cr.width / 2 - 66) + 'px,' + (cr.top + 10) + 'px,0)';
        ghost.getBoundingClientRect();
      }
      slot.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'smooth'});
      const ar = slot.getBoundingClientRect();
      ghost.classList.remove('snap');
      ghost.classList.add('fly');
      requestAnimationFrame(() => {
        ghost.style.transform = 'translate3d(' + (ar.left + ar.width / 2 - 66) + 'px,' + (ar.top - 22) + 'px,0) scale(.22,.12)';
        ghost.style.opacity = '.15';
      });
      slot.classList.remove('over', 'recv');
      setTimeout(() => {
        ghost.style.display = 'none';
        ghost.className = 'idb-ghost';
        slot.classList.add('recv', 'got');
      }, 360);
      settleInbox(beatId, commitMove);
    } else {
      settleInbox(beatId, commitMove);
    }
  }
  function bindInboxPointerDrag(listEl) {
    let pd = null, treeAutoRaf = 0, treeAutoSpeed = 0;
    const stopTreeAuto = () => { treeAutoSpeed = 0; cancelAnimationFrame(treeAutoRaf); treeAutoRaf = 0; };
    const tickTreeAuto = () => {
      treeAutoRaf = 0;
      if (!pd?.on || !treeHost?.isConnected || !treeAutoSpeed) return;
      treeHost.scrollTop += treeAutoSpeed;
      treeAutoRaf = requestAnimationFrame(tickTreeAuto);
    };
    const clearHoverTargets = () => {
      for (const s of app.querySelectorAll('.idb-act.over')) s.classList.remove('over');
      clearDrop();
    };
    const startDrag = () => {
      pd.on = true;
      setInboxPick('');
      document.body.classList.add('dragging-inbox', 'dragging-beat');
      pd.card.classList.add('lifted');
      syncInboxDropHints(pd.beat.id);
      const ghost = getInboxGhost();
      ghost.querySelector('.idb-g-lbl').textContent = L.label(pd.beat);
      ghost.querySelector('.idb-g-stamp').textContent = pd.beat.date ? pd.beat.date.slice(0, 4) : '—';
      ghost.className = 'idb-ghost';
      ghost.style.opacity = '1';
      ghost.style.display = 'block';
      pd.gx = pd.x - 66;
      pd.gy = pd.y - 42;
      const tick = () => {
        if (!pd?.on) return;
        let tx = pd.x - 66, ty = pd.y - 42;
        if (pd.slot) {
          const r = pd.slot.getBoundingClientRect();
          tx += (r.left + r.width / 2 - 66 - tx) * .38;
          ty += (r.top - 58 - ty) * .38;
        }
        pd.gx += (tx - pd.gx) * .36;
        pd.gy += (ty - pd.gy) * .36;
        const rot = clamp(pd.vx * .85, -12, 12);
        pd.vx *= .85;
        ghost.style.transform = 'translate3d(' + pd.gx.toFixed(1) + 'px,' + pd.gy.toFixed(1) + 'px,0) rotate(' + (pd.slot ? 0 : (rot - 3)).toFixed(2) + 'deg)';
        pd.raf = requestAnimationFrame(tick);
      };
      tick();
    };
    listEl.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      const card = e.target.closest('.inbox-card');
      if (!card || card.classList.contains('leaving') || e.target.closest('button, a, input, .pop')) return;
      const beat = L.node(model(), card.dataset.id);
      if (!beat) return;
      pd = {card, beat, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, gx: e.clientX, gy: e.clientY, vx: 0, on: false, slot: null, treeRow: null, raf: 0};
      try { card.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    listEl.addEventListener('pointermove', e => {
      if (!pd || e.pointerId !== pd.id) return;
      if (!pd.on) {
        if (Math.hypot(e.clientX - pd.sx, e.clientY - pd.sy) < 5) return;
        startDrag();
      }
      pd.vx = e.clientX - pd.x;
      pd.x = e.clientX;
      pd.y = e.clientY;
      const ghost = getInboxGhost();
      ghost.style.display = 'none';
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      ghost.style.display = 'block';
      const nextSlot = hit?.closest('.idb-act') || null;
      const rawRow = !nextSlot ? hit?.closest('.tree-row[data-id]') : null;
      const nextTreeRow = rawRow && rawRow.dataset.id && rawRow.dataset.id !== 'inbox' && L.kind(L.node(model(), rawRow.dataset.id)) !== 'beat' ? rawRow : null;
      if (nextSlot !== pd.slot) {
        pd.slot?.classList.remove('over');
        pd.slot = nextSlot;
        nextSlot?.classList.add('over');
        ghost.classList.toggle('snap', !!nextSlot);
      }
      if (nextTreeRow !== pd.treeRow) {
        clearDrop();
        pd.treeRow = nextTreeRow;
        nextTreeRow?.classList.add('drop-on');
      }
      // 投递箱多幕靠边自动横滚
      const track = app.querySelector('.idb-track');
      if (track && track.scrollWidth > track.clientWidth + 4) {
        const tr = track.getBoundingClientRect();
        if (e.clientY > tr.top - 30 && e.clientY < tr.bottom + 24) {
          if (e.clientX < tr.left + 50) track.scrollLeft -= 12;
          else if (e.clientX > tr.right - 50) track.scrollLeft += 12;
        }
      }
      // 左侧大纲靠顶/底边缘自动纵滚
      if (treeHost?.isConnected && treeHost.scrollHeight > treeHost.clientHeight + 1) {
        const r = treeHost.getBoundingClientRect();
        if (e.clientX >= r.left - 12 && e.clientX <= r.right + 12) {
          const topHot = Math.max(r.top + 52, 68), botHot = Math.min(r.bottom - 52, innerHeight - 68);
          if (e.clientY <= topHot) treeAutoSpeed = -10;
          else if (e.clientY >= botHot) treeAutoSpeed = 10;
          else treeAutoSpeed = 0;
          if (treeAutoSpeed && !treeAutoRaf) treeAutoRaf = requestAnimationFrame(tickTreeAuto);
        } else stopTreeAuto();
      }
    });
    const finishDrag = e => {
      if (!pd || e.pointerId !== pd.id) return;
      const cur = pd;
      pd = null;
      stopTreeAuto();
      if (!cur.on) return;
      cancelAnimationFrame(cur.raf);
      document.body.classList.remove('dragging-inbox', 'dragging-beat');
      const ghost = getInboxGhost();
      if (cur.slot) {
        deliverInboxToAct(cur.beat.id, cur.slot.dataset.actId, cur.slot, {fromDrag: true, cardEl: cur.card});
      } else if (cur.treeRow) {
        ghost.style.display = 'none';
        ghost.className = 'idb-ghost';
        clearHoverTargets();
        for (const s of app.querySelectorAll('.idb-act.suggest')) s.classList.remove('suggest');
        syncInboxDropHints('');
        cur.card.classList.remove('lifted');
        const destId = cur.treeRow.dataset.id;
        settleInbox(cur.beat.id, () => moveTo(cur.beat.id, destId));
      } else {
        const cr = cur.card.getBoundingClientRect();
        ghost.classList.remove('snap');
        ghost.classList.add('back');
        ghost.style.transform = 'translate3d(' + (cr.left + 40) + 'px,' + (cr.top + 10) + 'px,0) scale(.6)';
        ghost.style.opacity = '0';
        setTimeout(() => {
          ghost.style.display = 'none';
          ghost.className = 'idb-ghost';
          cur.card.classList.remove('lifted');
        }, 380);
        clearHoverTargets();
        for (const s of app.querySelectorAll('.idb-act.suggest')) s.classList.remove('suggest');
        syncInboxDropHints('');
      }
    };
    listEl.addEventListener('pointerup', finishDrag);
    listEl.addEventListener('pointercancel', finishDrag);
  }
  function dragSource(el, item) {
    el.draggable = true;
    el.addEventListener('dragstart', e => {
      if (el.classList.contains('leaving') || e.target.closest('.pop')) { e.preventDefault(); return; }
      dragId = item.id;
      startTreeDragScroll();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.id);
      if (el.classList.contains('inbox-card')) {
        const ghost = makeEnvelopeDragGhost(L.label(item));
        document.body.append(ghost);
        e.dataTransfer.setDragImage(ghost, 56, 34);
        requestAnimationFrame(() => ghost.remove());
        document.body.classList.add('dragging-inbox');
        syncInboxDropHints(item.id);
      }
      el.classList.add('dragging');
      if (L.kind(item) === 'beat') document.body.classList.add('dragging-beat');
    });
    el.addEventListener('dragend', () => {
      dragId = '';
      stopTreeDragScroll();
      el.classList.remove('dragging');
      document.body.classList.remove('dragging-beat', 'dragging-inbox');
      for (const s of app.querySelectorAll('.idb-act.over, .idb-act.suggest')) s.classList.remove('over', 'suggest');
      if (!inboxPickId) syncInboxDropHints('');
      clearDrop();
    });
  }
  function dropTarget(el, item = null) {
    const targetId = item?.id || 'inbox';
    el.addEventListener('dragover', e => {
      if (!dragId) return;
      const d = model(), mode = item ? dropMode(el, item, e) : 'into';
      if (!dropAllowed(d, L.node(d, dragId), targetId, mode)) { clearDrop(); return; }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const marker = mode === 'into' ? 'drop-on' : 'drop-' + mode;
      if (!el.classList.contains(marker)) { clearDrop(); el.classList.add(marker); }
      // P1-16：拖拽悬停在收起的幕/场上 600ms 自动展开。
      if (item && L.kind(item) !== 'beat' && !expanded.has(item.id) && hoverExpandId !== item.id) {
        clearHoverExpand();
        hoverExpandId = item.id;
        hoverExpandTimer = setTimeout(() => {
          if (dragId && hoverExpandId === item.id) {
            expanded.add(item.id);
            paintTree();
          }
          clearHoverExpand();
        }, 600);
      }
    });
    el.addEventListener('dragleave', e => {
      if (!el.contains(e.relatedTarget)) {
        if (hoverExpandId === targetId) clearHoverExpand();
        el.classList.remove('drop-before', 'drop-after', 'drop-on');
      }
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      const id = dragId, mode = item ? dropMode(el, item, e) : 'into';
      dragId = '';
      stopTreeDragScroll();
      document.body.classList.remove('dragging-beat');
      clearDrop();
      if (!id) return;
      const d = model(), dragged = L.node(d, id);
      if (targetId !== 'inbox' && dragged && L.parentKey(dragged) === 'inbox' && dropAllowed(d, dragged, targetId, mode)) {
        settleInbox(id, () => applyDrop(id, targetId, mode));
      } else applyDrop(id, targetId, mode);
    });
  }
  function shiftNode(item, dir) {
    const key = L.parentKey(item);
    if (key === 'inbox') return;
    const list = L.children(model(), key), i = list.findIndex(x => x.id === item.id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    pendingFocus = 'tree';
    applyDrop(item.id, list[j].id, dir < 0 ? 'before' : 'after');
  }
  function zoomOut() {
    selected = 'inbox';
    zoom = '';
    for (const act of model().acts) expanded.add(act.id);
    pendingFocus = 'tree';
    go(deskPath('inbox', ''), {replace: true});
  }
  function stepDeskItem(dir) {
    const ids = ['inbox', ...treeModel().map(r => r.item.id)];
    const i = Math.max(0, ids.indexOf(selected));
    const j = clamp(i + dir, 0, ids.length - 1);
    if (j === i) return;
    go(deskPath(ids[j], zoom), {replace: true});
  }
  function treeKey(e) {
    if (e.target !== treeHost) return;
    const d = model(), mod = e.ctrlKey || e.metaKey;
    const ids = ['inbox', ...treeModel().map(r => r.item.id)];
    const item = selected === 'inbox' ? null : L.node(d, selected);
    const type = item ? L.kind(item) : 'inbox';
    const ro = readonly();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (e.altKey) { if (item && !ro) shiftNode(item, e.key === 'ArrowUp' ? -1 : 1); return; }
      const i = Math.max(0, ids.indexOf(selected));
      const j = Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      pendingFocus = 'tree';
      go(deskPath(ids[j], zoom), {replace: true});
    } else if (e.key === 'ArrowRight' && item && type !== 'beat') {
      e.preventDefault();
      expanded.add(item.id);
      paintTree();
    } else if (e.key === 'ArrowLeft' && item) {
      e.preventDefault();
      if (type !== 'beat' && expanded.has(item.id)) { expanded.delete(item.id); paintTree(); return; }
      const up = L.parentKey(item);
      if (up !== 'root') { pendingFocus = 'tree'; go(deskPath(up, zoom), {replace: true}); }
    } else if (e.key === 'Enter' && !ro) {
      e.preventDefault();
      insert('beat', item ? (type === 'beat' ? L.parentKey(item) : item.id) : 'inbox');
    } else if (e.key === 'Delete' && item && !ro) {
      e.preventDefault();
      // 本批收件箱只通过可见按钮删除，其他层级保留 Delete。
      if (type !== 'beat' || item.actId) removeNode(item.id);
    } else if (mod && e.key === '.' && item && type !== 'beat') {
      e.preventDefault();
      pendingFocus = 'tree';
      go(deskPath(selected, item.id), {replace: true});
    } else if ((mod && e.key === ',') || (e.key === 'Escape' && zoom)) {
      e.preventDefault();
      if (zoom) zoomOut();
    }
  }
  function archiveTagStats(d = model()) {
    const counts = new Map();
    for (const beat of d.beats) for (const t of beat.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    return [...counts.entries()].sort((a, z) => z[1] - a[1] || a[0].localeCompare(z[0], 'zh-CN'));
  }
  function openTagMaintainDialog(oldTag) {
    if (readonly() || busy || !oldTag) return;
    const stats = archiveTagStats();
    const others = stats.map(([t]) => t).filter(t => t !== oldTag);
    let nextName = oldTag;
    const nameField = field('改为新名称，或输入已有标签名以合并', nextName, v => { nextName = v; },
      {placeholder: '输入标签名'});
    const input = nameField.querySelector('input');
    const apply = () => {
      const target = nextName.trim();
      if (!target || target === oldTag) { dialog.close(); return; }
      const isMerge = others.includes(target);
      let touched = 0;
      deskEdit(draft => {
        for (const beat of draft.beats) {
          if (!beat.tags.includes(oldTag)) continue;
          beat.tags = [...new Set(beat.tags.map(t => t === oldTag ? target : t))];
          beat.updatedAt = L.now();
          touched++;
        }
      }, {structural: true, label: (isMerge ? '合并标签' : '重命名标签') + '「' + oldTag + ' → ' + target + '」'});
      filters = {...filters, tag: target};
      dialog.close();
      render();
      toast((isMerge ? '已合并到 #' : '已重命名为 #') + target + '（更新 ' + touched + ' 个瞬间）', false, {label: '撤销', onClick: undoDesk});
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); }
    });
    const picks = others.length ? block('div', 'tag-merge-picks',
      p('或直接点选合并到已有标签：', 'muted sm'),
      block('div', 'chips', ...others.slice(0, 12).map(t => btn('# ' + t, () => {
        nextName = t;
        input.value = t;
        apply();
      }, 'tiny subtle')))) : null;
    const body = block('div', 'dialog-content form-stack',
      p('当前标签：# ' + oldTag + (isMobileView() ? '（将在全部关联瞬间中一次性更新，可撤销）' : '（将在全部关联瞬间中一次性更新，支持 Ctrl+Z 撤销）'), 'muted'),
      nameField, picks,
      block('div', 'actions end', btn('取消', () => dialog.close(), 'subtle'), btn('确认', apply, 'primary')));
    const dialog = openPanel('整理标签', body, {cls: 'tag-maintain-dialog', eyebrow: '轻量索引维护'});
    requestAnimationFrame(() => { input.focus(); input.select(); });
  }
  function removeTagGlobally(tag) {
    if (readonly() || busy || !tag) return;
    let touched = 0;
    deskEdit(draft => {
      for (const beat of draft.beats) {
        if (!beat.tags.includes(tag)) continue;
        beat.tags = beat.tags.filter(t => t !== tag);
        beat.updatedAt = L.now();
        touched++;
      }
    }, {structural: true, label: '删除标签「' + tag + '」'});
    filters = {...filters, tag: ''};
    render();
    toast('已从 ' + touched + ' 个瞬间移除标签 #' + tag, false, {label: '撤销', onClick: undoDesk});
  }
  function filterPanel() {
    const d = model();
    // 只局部刷新大纲树与收件箱列表，不整页 render()，输入框不被重建，焦点与输入法组字都不会断。
    const set = (k, v) => {
      if ((filters[k] ?? '') === v) return;
      filters = {...filters, [k]: v};
      refreshFiltered();
    };
    const range = (label, k) => keyed(field(label, filters[k], (v, w) => {
      const ok = L.dateValid(v.trim());
      w.classList.toggle('invalid', !ok);
      if (ok) set(k, v.trim());
    }, {placeholder: 'YYYY'}), 'filter-' + k);
    let composing = false, queryTimer = 0;
    const queueQuery = v => {
      clearTimeout(queryTimer);
      queryTimer = setTimeout(() => set('query', v), 200);
    };
    const query = keyed(field('搜索', filters.query, v => { if (!composing) queueQuery(v); },
      {placeholder: '标题、正文、标签、人物'}), 'filter-query');
    const queryInput = query.querySelector('input');
    queryInput.addEventListener('compositionstart', () => { composing = true; clearTimeout(queryTimer); });
    queryInput.addEventListener('compositionend', () => { composing = false; queueQuery(queryInput.value); });
    const tags = archiveTagStats(d);
    const tagOps = block('div', 'filter-tag-ops');
    const paintTagOps = () => {
      const activeTag = filters.tag;
      tagOps.hidden = !activeTag || readonly();
      if (!activeTag || readonly()) { tagOps.replaceChildren(); return; }
      tagOps.replaceChildren(
        btn('重命名 / 合并', () => openTagMaintainDialog(activeTag), 'tiny subtle'),
        btn('移除此标签', () => removeTagGlobally(activeTag), 'tiny subtle danger-text'));
    };
    const tagSelect = tags.length ? select('标签',
      [['', '全部标签'], ...tags.map(([t, n]) => [t, '# ' + t + ' (' + n + ')'])],
      filters.tag || '', v => { set('tag', v); paintTagOps(); }) : null;
    paintTagOps();
    const clear = btn('清除筛选', () => { filters = {}; render(); }, 'tiny filter-clear');
    clear.hidden = !filtering();
    if (isMobileView()) {
      const makePillRow = (label, options, curVal, onPick) => {
        const rail = next('div', 'm-fp-rail');
        const sync = val => {
          for (const b of rail.children) b.setAttribute('aria-pressed', String(b.dataset.val === val));
        };
        for (const [val, text] of options) {
          const pill = btn(text, () => { sync(val); onPick(val); }, 'm-fp-pill');
          pill.dataset.val = val;
          pill.setAttribute('aria-pressed', String(val === curVal));
          rail.append(pill);
        }
        return block('div', 'm-fp-group', next('span', 'm-fp-label', label), rail);
      };
      const featChip = btn('✦ 只看精选', () => {
        const nextVal = !filters.featured;
        featChip.setAttribute('aria-pressed', String(nextVal));
        set('featured', nextVal);
      }, 'm-fp-pill m-fp-feat');
      featChip.setAttribute('aria-pressed', String(!!filters.featured));
      const personGroup = d.persons.length ? makePillRow('人物', [['', '全部'], ...d.persons.map(x => [x.id, x.name])], filters.person || '', v => set('person', v)) : null;
      const tagGroup = tags.length ? makePillRow('标签', [['', '全部'], ...tags.map(([t, n]) => [t, '#' + t + ' ' + n])], filters.tag || '', v => { set('tag', v); paintTagOps(); }) : null;
      const collapse = btn('收起', () => { filterOpen = false; render(true); }, 'tiny subtle m-fp-close');
      return block('div', 'filter-panel m-filter-panel',
        block('div', 'm-fp-search-row', query, featChip),
        personGroup,
        tagGroup, tagOps,
        block('div', 'm-fp-dates', range('从', 'from'), next('span', 'm-fp-sep', '—'), range('到', 'to')),
        block('div', 'm-fp-foot', clear, collapse));
    }
    return block('div', 'filter-panel', query,
      select('人物', [['', '全部人物'], ...d.persons.map(x => [x.id, x.name])], filters.person || '', v => set('person', v)),
      tagSelect, tagOps,
      check('只看精选', !!filters.featured, v => set('featured', v)),
      block('div', 'date-pair', range('从', 'from'), range('到', 'to')), clear);
  }
  function refreshFiltered() {
    const desk = app.querySelector('.desk');
    if (!desk) { render(); return; }
    if (treeHost?.isConnected) {
      paintTree();
    } else {
      const mOl = desk.querySelector('.desk-tree.m-ol');
      if (mOl) {
        const ro = readonly();
        const freshParts = mobileOutline(ro);
        const freshActs = freshParts.find(el => el?.classList?.contains('m-ol-acts'));
        const curActs = mOl.querySelector('.m-ol-acts');
        if (curActs && freshActs) curActs.replaceWith(freshActs);
        const filterBtn = mOl.querySelector('.m-ol-head .m-ol-tool-btn');
        for (const b of mOl.querySelectorAll('.m-ol-head .m-ol-tool-btn')) {
          if (b.textContent.includes('筛选')) b.classList.toggle('on', filtering());
        }
        void filterBtn;
      }
    }
    const clear = desk.querySelector('.filter-panel .filter-clear');
    if (clear) clear.hidden = !filtering();
    const sheet = desk.querySelector('.desk-doc > .inbox-sheet');
    if (sheet) {
      const freshDoc = inboxDoc(readonly());
      const curScroll = sheet.querySelector('.inbox-scroll');
      const freshScroll = freshDoc.querySelector('.inbox-scroll');
      if (curScroll && freshScroll) curScroll.replaceWith(freshScroll);
      const curHead = sheet.querySelector('.inbox-head');
      const freshHead = freshDoc.querySelector('.inbox-head');
      if (curHead && freshHead) {
        for (const cls of ['.inbox-head-top', '.inbox-head-acts']) {
          const curPart = curHead.querySelector(cls), freshPart = freshHead.querySelector(cls);
          if (curPart && freshPart) curPart.replaceWith(freshPart);
        }
      }
    }
  }
  function crumbs(item) {
    const d = model(), trail = [];
    let z = zoom && L.node(d, zoom);
    while (z) { trail.unshift(z); z = L.kind(z) === 'scene' ? L.node(d, z.actId) : null; }
    const location = item ? [item.actId, item.sceneId].map(id => L.node(d, id)).filter(Boolean) : [];
    const groups = [...new Set([...trail.filter(x => x !== item), ...location])];
    const parts = [['全部', ''], ...groups.map(x => [L.label(x), x.id]), [item ? L.label(item) : '收件箱', null]];
    const bar = next('nav', 'crumbs');
    bar.setAttribute('aria-label', '聚焦层级');
    parts.forEach(([name, id], i) => {
      if (i) bar.append(next('span', 'sep', '›'));
      if (i === parts.length - 1) { bar.append(next('span', 'here', name)); return; }
      const exit = id === '' && !!zoom;
      const path = exit ? deskPath('inbox', '') : trail.some(x => x.id === id) ? deskPath(selected, id) : deskPath(id || selected, zoom);
      const crumb = link(name, path, 'crumb');
      if (exit) crumb.addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        zoomOut();
      });
      bar.append(crumb);
    });
    return bar;
  }

  // ───────────── 工作台：文档区与检查器 ─────────────
  function titleInput(item, ro) {
    const type = L.kind(item);
    // P1-13：标题改成自动长高的 textarea，自然折行；回车直接进正文。
    const input = next('textarea', 'doc-title');
    input.rows = 1;
    input.value = item.title;
    input.placeholder = {beat: '给这个瞬间起个名字', act: '这一幕叫什么', scene: '这一场叫什么'}[type];
    input.disabled = ro;
    input.maxLength = 160;
    input.dataset.key = 'title-' + item.id;
    input.setAttribute('aria-label', '标题');
    const nativeGrowth = CSS.supports('field-sizing', 'content');
    const fitTitle = () => {
      if (nativeGrowth || !input.isConnected) return;
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 'px';
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const nextArea = input.closest('.doc-sheet')?.querySelector('.story-text, textarea.f-lined');
        nextArea?.focus();
      }
    });
    input.addEventListener('input', () => {
      const clean = input.value.replace(/[\r\n]+/g, ' ');
      if (clean !== input.value) input.value = clean;
      const v = input.value;
      (type === 'beat' ? updateBeat : updateGroup)(item.id, x => { x.title = v; });
      const label = L.label({...item, title: v});
      const currentCrumb = app.querySelector('.desk .crumbs .here');
      if (currentCrumb) currentCrumb.textContent = label;
      // P1-10：打字只更新大纲对应行文本，不重建整棵大纲树。
      const rowLabel = treeHost?.querySelector('.tree-row[data-id="' + CSS.escape(item.id) + '"] .tree-label');
      if (rowLabel) rowLabel.textContent = label;
      fitTitle();
    });
    if (!nativeGrowth) requestAnimationFrame(fitTitle);
    return input;
  }
  function beatFields(b, ro) {
    const format = '日期请写 2020、2020-03 或 2020-03-15，并填写实际存在的日期。';
    const views = Object.fromEntries(['doc', 'inspector'].map(view => {
      const prefix = view === 'doc' ? 'doc-' : '';
      const date = keyed(field('日期', b.date, (v, input) => {
        const value = v.trim(), valid = L.dateValid(value);
        showError(input, error, valid ? '' : format);
        if (!valid) return;
        updateBeat(b.id, x => { x.date = value; });
        const other = peer(view);
        const mirror = other.date.querySelector('input');
        mirror.value = value;
        showError(mirror, other.error, '');
        const meta = treeHost?.querySelector('.tree-row[data-id="' + CSS.escape(b.id) + '"] .tree-meta');
        if (meta) meta.textContent = value ? value.slice(0, 7) : '';
      }, {placeholder: 'YYYY-MM-DD', disabled: ro, maxLength: 10, cls: 'num'}), prefix + 'date-' + b.id);
      const dateInput = date.querySelector('input');
      // P1-10：日期只在 change/blur 时再重绘大纲排序，输入时不抖动。
      for (const evt of ['change', 'blur']) dateInput.addEventListener(evt, () => {
        if (L.dateValid(dateInput.value.trim())) paintTree();
      });
      const error = next('span', 'date-error');
      error.id = dateInput.dataset.key + '-error';
      error.setAttribute('aria-live', 'polite');
      dateInput.setAttribute('aria-describedby', error.id);
      const place = keyed(field('地点', b.place, v => {
        updateBeat(b.id, x => { x.place = v; });
        peer(view).place.querySelector('input').value = v;
      }, {disabled: ro, placeholder: '在哪里'}), prefix + 'place-' + b.id);
      const featured = view === 'doc' ? btn('★ 精选', () => setFeatured(featured.getAttribute('aria-pressed') !== 'true'), 'star-toggle') :
        keyed(check('★ 精选', b.featured, setFeatured, ro), 'featured-' + b.id);
      const onTimeline = view === 'inspector' ?
        keyed(check('放上时间线主线', isBeatOnTimeline(b), setOnTimeline, ro), 'ontimeline-' + b.id) : null;
      if (view === 'doc') {
        featured.disabled = ro;
        featured.dataset.key = 'doc-featured-' + b.id;
        featured.setAttribute('aria-pressed', String(b.featured));
        date.classList.add('meta-chip', 'meta-date');
        place.classList.add('meta-chip', 'meta-place');
      }
      return [view, {date, error, place, featured, onTimeline}];
    }));
    function peer(view) { return views[view === 'doc' ? 'inspector' : 'doc']; }
    function showError(input, error, message) {
      input.classList.toggle('invalid', !!message);
      input.setAttribute('aria-invalid', String(!!message));
      input.title = error.textContent = message;
    }
    function setFeatured(value) {
      // 勾选「精选」默认同时放上主线；取消精选时若未手动单独开启主线则一并撤下；用户仍可独立开关「放上时间线主线」。
      updateBeat(b.id, x => {
        x.featured = value;
        if (value) x.onTimeline = true;
        else if (x.onTimeline === undefined) x.onTimeline = false;
      });
      views.doc.featured.setAttribute('aria-pressed', String(value));
      views.inspector.featured.querySelector('input').checked = value;
      const cur = findBeat(model(), b.id);
      if (views.inspector.onTimeline) views.inspector.onTimeline.querySelector('input').checked = isBeatOnTimeline(cur || {...b, featured: value});
      paintTree();
    }
    function setOnTimeline(value) {
      updateBeat(b.id, x => { x.onTimeline = value; });
      if (views.inspector.onTimeline) views.inspector.onTimeline.querySelector('input').checked = value;
    }
    return views;
  }
  function focusInvalidGroupDate() {
    if (!groupDateDrafts.size) return false;
    const id = groupDateDrafts.has(selected) ? selected : groupDateDrafts.keys().next().value;
    const key = groupDateDrafts.get(id).field + '-' + id;
    const input = app.querySelector('[data-key="' + CSS.escape(key) + '"]');
    closeOverlay();
    if (input && !input.disabled) input.focus();
    else {
      pendingFocus = key;
      go(deskPath(id, ''), {replace: pathParts()[0] === 'desk'});
    }
    return true;
  }
  function groupDates(g, ro) {
    const draft = groupDateDrafts.get(g.id);
    const inputs = {}, errors = {};
    const axis = next('div', 'range-bar');
    const format = '日期请写 2020、2020-03 或 2020-03-15，并填写实际存在的日期。';
    function validateDates(changed, commit) {
      const start = inputs.start.value.trim(), end = inputs.end.value.trim();
      const messages = {start: L.dateValid(start) ? '' : format, end: L.dateValid(end) ? '' : format};
      // 幕和场各自比较精度补齐后的边界，不限制场是否落在所属幕内。
      if (!messages.start && !messages.end && start && end && L.dateStart(start) > L.dateEnd(end)) {
        messages[changed] = '结束日期不能早于开始日期。';
      }
      for (const key of ['start', 'end']) {
        const message = messages[key];
        inputs[key].classList.toggle('invalid', !!message);
        inputs[key].setAttribute('aria-invalid', String(!!message));
        errors[key].textContent = message;
      }
      if (!commit) return;
      if (messages.start || messages.end) {
        const field = messages[changed] ? changed : messages.start ? 'start' : 'end';
        groupDateDrafts.set(g.id, {start: inputs.start.value, end: inputs.end.value, field});
      } else {
        groupDateDrafts.delete(g.id);
        // 同批写入两个合法边界，避免自动保存写到只更新了一侧的范围。
        updateGroup(g.id, x => { x.start = start; x.end = end; });
        paintGroupRange(axis, {...g, start, end});
      }
      paintStatus();
    }
    const fields = [['start', '开始'], ['end', '结束']].map(([key, name]) => {
      const id = key + '-' + g.id;
      const wrapper = keyed(field(name, draft?.[key] ?? g[key], () => validateDates(key, true),
        {placeholder: 'YYYY / YYYY-MM / YYYY-MM-DD', disabled: ro}), id);
      inputs[key] = wrapper.querySelector('input');
      for (const evt of ['change', 'blur']) inputs[key].addEventListener(evt, () => {
        if (!groupDateDrafts.has(g.id)) paintTree();
      });
      errors[key] = next('span', 'date-error');
      errors[key].id = id + '-error';
      errors[key].setAttribute('aria-live', 'polite');
      inputs[key].setAttribute('aria-describedby', errors[key].id);
      return block('div', '', wrapper, errors[key]);
    });
    if (draft) validateDates(draft.field, false);
    paintGroupRange(axis, g);
    const dash = next('span', 'range-dash', '—');
    dash.setAttribute('aria-hidden', 'true');
    return block('div', 'date-pair range', fields[0], dash, fields[1], axis);
  }
  function storySection(b, key, label, hint, ro, index) {
    const area = next('textarea', 'story-text');
    area.value = b.story[key];
    area.rows = 1;
    area.placeholder = hint;
    area.disabled = ro;
    area.dataset.key = key + '-' + b.id;
    area.setAttribute('aria-label', label);
    const editor = block('div', 'sl-editor', block('div', '', area));
    const ghost = btn('＋ ' + hint, () => { sec.classList.add('open'); paint(); area.focus(); }, 'sl-ghost');
    ghost.disabled = ro;
    const sec = block('section', 'story-sec',
      block('header', 'sl', next('span', 'sl-num num', theme().storyNum[index]), next('i', 'sl-node'),
        next('strong', 'sl-name', label), next('span', 'sl-hint', hint)),
      editor, ghost);
    sec.dataset.k = key;
    const nativeGrowth = CSS.supports('field-sizing', 'content');
    let prevHeight = 0;
    function fit() {
      if (nativeGrowth || editor.inert || !area.isConnected) return;
      area.style.height = 'auto';
      area.style.height = (area.scrollHeight + 2) + 'px';
    }
    function paint() {
      const empty = !area.value.trim();
      sec.classList.toggle('empty', empty);
      editor.inert = key !== 'happened' && empty && !sec.classList.contains('open');
      fit();
    }
    area.addEventListener('focus', () => {
      sec.classList.add('open', 'focus');
      paint();
      prevHeight = area.offsetHeight;
    });
    area.addEventListener('blur', () => { sec.classList.remove('open', 'focus'); paint(); });
    area.addEventListener('input', () => {
      const v = area.value;
      updateBeat(b.id, x => { x.story[key] = v; });
      paint();
      // P2-1 打字机滚动：长段落增高且光标在末尾时，把书写行稳在可视区约 62% 处。
      const h = area.offsetHeight;
      if (h > prevHeight && area.selectionStart >= area.value.length - 1) {
        const scroller = area.closest('.desk-doc');
        if (scroller) {
          const sr = scroller.getBoundingClientRect(), ar = area.getBoundingClientRect();
          const targetY = sr.top + sr.height * .62;
          if (ar.bottom > targetY) scroller.scrollTop += ar.bottom - targetY;
        }
      }
      prevHeight = h;
    });
    if (document.activeElement?.dataset.key === area.dataset.key) sec.classList.add('open');
    paint();
    if (!nativeGrowth) requestAnimationFrame(fit);
    return sec;
  }
  function mediaKind(file) {
    if (file.type.startsWith('image/')) return 'photo';
    if (file.type.startsWith('video/') || Object.hasOwn(VIDEO_EXT, extOf(file.name))) return 'video';
    return 'attachment';
  }
  let mediaUploadState = null;
  let mediaUploadHideTimer = 0;
  function paintMediaUploadProgress(beatId) {
    const host = app.querySelector('.doc-media[data-media-beat="' + CSS.escape(beatId) + '"]');
    if (!host) return;
    let bar = host.querySelector('.media-upload-progress');
    if (!mediaUploadState || mediaUploadState.beatId !== beatId) {
      bar?.remove();
      return;
    }
    if (!bar) {
      bar = block('div', 'media-upload-progress',
        block('div', 'mup-head', next('span', 'mup-label'), next('span', 'mup-pct num')),
        block('div', 'mup-track', next('i', 'mup-fill')));
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      const dz = host.querySelector('.dropzone');
      if (dz) host.insertBefore(bar, dz);
      else host.append(bar);
    }
    const {pct, label, done} = mediaUploadState;
    bar.classList.toggle('is-done', !!done);
    bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    bar.querySelector('.mup-label').textContent = label;
    bar.querySelector('.mup-pct').textContent = Math.round(pct) + '%';
    bar.querySelector('.mup-fill').style.width = clamp(pct, 4, 100).toFixed(1) + '%';
  }
  async function addMedia(id, files, kind) {
    if (readonly() || busy) return;
    const rejected = files.filter(file => file.size > P.MAX_MEDIA);
    const accepted = files.filter(file => file.size <= P.MAX_MEDIA);
    const skipped = rejected.map(file => '「' + file.name + '」超过 64 MB，没有加入');
    if (!accepted.length) {
      if (skipped.length) toast(skipped.join(' · '), true);
      return;
    }
    const slot = current.slotId;
    clearTimeout(mediaUploadHideTimer);
    mediaUploadState = {
      beatId: id, pct: 8, done: false,
      label: '正在上传处理 1 / ' + accepted.length + ' · ' + accepted[0].name
    };
    paintMediaUploadProgress(id);
    let creepTimer = 0;
    const existingHashes = new Set((findBeat(model(), id)?.media || []).map(m => m.original));
    let dupCount = 0;
    const staged = await run(async () => {
      const items = [];
      const total = accepted.length;
      for (let i = 0; i < total; i++) {
        const file = accepted[i];
        const basePct = (i / total) * 100;
        const capPct = ((i + .86) / total) * 100;
        mediaUploadState = {
          beatId: id,
          pct: Math.max(mediaUploadState?.pct || 8, basePct + 8 / total),
          done: false,
          label: '正在上传处理 ' + (i + 1) + ' / ' + total + ' · ' + file.name
        };
        paintMediaUploadProgress(id);
        clearInterval(creepTimer);
        creepTimer = setInterval(() => {
          if (!mediaUploadState || mediaUploadState.beatId !== id || mediaUploadState.done) return;
          if (mediaUploadState.pct < capPct) {
            mediaUploadState.pct = Math.min(capPct, mediaUploadState.pct + Math.max(1.5, (capPct - mediaUploadState.pct) * .22));
            paintMediaUploadProgress(id);
          }
        }, 70);
        try {
          const processed = await P.processFile(file, kind || mediaKind(file));
          if (existingHashes.has(processed.ref.original)) {
            dupCount++;
          } else {
            existingHashes.add(processed.ref.original);
            items.push(processed);
          }
        }
        catch (e) { skipped.push('「' + file.name + '」没有加入，' + reason(e)); }
        finally { clearInterval(creepTimer); }
        mediaUploadState = {
          beatId: id,
          pct: ((i + 1) / total) * 100,
          done: i === total - 1,
          label: i === total - 1 ? '上传完成 · 已加入 ' + items.length + ' / ' + total + ' 个文件' :
            '已处理 ' + (i + 1) + ' / ' + total + ' 个文件…'
        };
        paintMediaUploadProgress(id);
      }
      return items;
    }, {write: true});
    if (dupCount > 0) skipped.push('已跳过 ' + dupCount + ' 张重复照片');
    clearInterval(creepTimer);
    if (!staged || current?.slotId !== slot || readonly() || !findBeat(model(), id)) {
      mediaUploadState = null;
      paintMediaUploadProgress(id);
      return;
    }
    if (staged.length) {
      updateBeat(id, x => {
        for (const item of staged) {
          for (const [hash, blob] of item.blobs) stagedBlobs.set(hash, blob);
          x.media.push(item.ref);
        }
      }, {structural: true, refresh: true});
    }
    if (staged.length && files.length && E?.parseMany) {
      const curBeat = findBeat(model(), id);
      if (curBeat && (!curBeat.date || !curBeat.place)) {
        const exif = await E.parseMany(files).catch(() => null);
        if (exif && ((exif.date && !curBeat.date && L.dateValid(exif.date)) || (exif.place && !curBeat.place))) {
          updateBeat(id, x => {
            if (exif.date && !x.date && L.dateValid(exif.date)) x.date = exif.date;
            if (exif.place && !x.place) x.place = exif.place;
          }, {refresh: true});
          const filled = [exif.date && !curBeat.date && exif.date, exif.place && !curBeat.place && exif.place].filter(Boolean);
          if (filled.length) toast('已从照片 EXIF 自动识别：' + filled.join(' · '));
        }
      }
    }
    paintMediaUploadProgress(id);
    mediaUploadHideTimer = setTimeout(() => {
      if (mediaUploadState?.beatId === id && mediaUploadState.done) {
        mediaUploadState = null;
        paintMediaUploadProgress(id);
      }
    }, 650);
    toast([staged.length ? '已加入 ' + staged.length + ' 个文件' : '', ...skipped].filter(Boolean).join(' · '), skipped.length > 0);
  }
  function mediaFilmstrip(ref, cell) {
    const strip = next('span', 'mt-strip');
    strip.setAttribute('aria-hidden', 'true');
    cell.addEventListener('pointerenter', async e => {
      if (e.pointerType === 'touch' || privacy || strip.childElementCount) return;
      const urls = await getVideoFrames(ref, true);
      if (!cell.isConnected || privacy) return;
      strip.replaceChildren(...urls.map(url => {
        const image = next('img');
        image.alt = '';
        image.src = url;
        return image;
      }));
      cell.classList.toggle('has-strip', urls.length > 0);
    });
    return strip;
  }
  function mediaEditor(b, ro) {
    const photos = b.media.filter(ref => ref.kind === 'photo').length;
    const videos = b.media.filter(isVideo).length;
    const grid = next('div', 'media-edit mgrid');
    grid.dataset.mediaBeat = b.id;
    const header = block('header', 'db-head', h('照片与视频', 3),
      next('span', 'num', photos + ' 张照片 · ' + videos + ' 段视频 · ' + (b.media.length - photos - videos) + ' 个附件'),
      next('span', 'grow'), !ro && next('span', 'muted sm', isMobileView() ? '第一件是封面 · 点照片下方按钮调序或设为封面' : '第一件是封面 · 支持直接拖动调序，拖到首位即设为封面'));
    const change = (fn, reorder = false, label = '编辑媒体') => {
      if (readonly() || busy) return;
      const previous = reorder && !isReduced() ? new Map([...grid.children].map(cell => [cell.dataset.mid, cell.getBoundingClientRect()])) : null;
      updateBeat(b.id, fn, {structural: true, refresh: true, label});
      if (previous) requestAnimationFrame(() => {
        if (isReduced()) return;
        const updated = app.querySelector('.media-edit[data-media-beat="' + CSS.escape(b.id) + '"]');
        for (const cell of updated?.children || []) {
          const before = previous.get(cell.dataset.mid);
          if (!before) continue;
          const after = cell.getBoundingClientRect(), dx = before.left - after.left, dy = before.top - after.top;
          const sx = before.width / after.width, sy = before.height / after.height;
          if (dx || dy || sx !== 1 || sy !== 1) cell.animate([
            {transformOrigin: 'top left', transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')'},
            {transformOrigin: 'top left', transform: 'none'}
          ], {duration: 460, easing: 'cubic-bezier(.22,1,.36,1)'});
        }
      });
    };
    const items = beatMedia(b);
    const refs = ro ? shown(b) : b.media;
    let draggingMid = null;
    const clearDragVisuals = () => {
      for (const el of grid.children) el.classList.remove('is-dragging', 'drop-target', 'drop-as-cover');
    };
    refs.forEach((ref, i) => {
      const visual = showable(ref);
      const index = items.findIndex(item => item.ref.id === ref.id);
      const at = x => x.media.findIndex(m => m.id === ref.id);
      const move = offset => change(x => {
        const from = at(x);
        const to = offset === 'cover' ? 0 : from + offset;
        x.media.splice(to, 0, ...x.media.splice(from, 1));
      }, true, offset === 'cover' ? '设为封面' : '调整媒体顺序');
      const media = block('span', 'mt-media', index >= 0 ?
        mediaButton(ref, 'mt-open', ref.caption || L.label(b), origin => openLightbox(items, index, origin)) :
        visual && !ref.visible ? hiddenPhotoFallback('这张照片已隐藏') : mediaFace(ref));
      const cell = block('figure', 'media-cell mtile' + (i === 0 ? ' is-cover' : '') + (ref.visible ? '' : ' is-hidden'),
        media, i === 0 && next('span', 'cover-badge', '封面'), !ref.visible && next('span', 'hidden-mark', '已隐藏'));
      cell.dataset.kind = isVideo(ref) ? 'video' : ref.kind === 'photo' ? 'photo' : 'file';
      cell.dataset.mid = ref.id;
      if (!ro && refs.length > 1) {
        cell.draggable = true;
        cell.classList.add('is-draggable');
        cell.addEventListener('dragstart', e => {
          if (e.target.closest('input, textarea, .media-tools')) { e.preventDefault(); return; }
          draggingMid = ref.id;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', ref.id);
          requestAnimationFrame(() => cell.classList.add('is-dragging'));
        });
        cell.addEventListener('dragover', e => {
          if (!draggingMid || draggingMid === ref.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          cell.classList.add('drop-target');
          if (i === 0) cell.classList.add('drop-as-cover');
        });
        cell.addEventListener('dragleave', e => {
          if (!cell.contains(e.relatedTarget)) cell.classList.remove('drop-target', 'drop-as-cover');
        });
        cell.addEventListener('drop', e => {
          if (!draggingMid || draggingMid === ref.id) return;
          e.preventDefault();
          e.stopPropagation();
          const fromId = draggingMid;
          draggingMid = null;
          clearDragVisuals();
          change(x => {
            const from = x.media.findIndex(m => m.id === fromId);
            const to = x.media.findIndex(m => m.id === ref.id);
            if (from < 0 || to < 0 || from === to) return;
            const [picked] = x.media.splice(from, 1);
            x.media.splice(to, 0, picked);
          }, true, i === 0 ? '拖到首位设为封面' : '拖动调整媒体顺序');
        });
        cell.addEventListener('dragend', () => {
          draggingMid = null;
          clearDragVisuals();
        });
      }
      if (!ro) {
        const tool = (text, name, action, extra = '') => {
          const button = keyed(btn(text, action, 'tiny ' + extra, name), 'media-' + ref.id + '-' + name);
          button.setAttribute('aria-label', name);
          return button;
        };
        // P1-17：28×28 深色毛玻璃图标方块，贴在相片右上角，不换行压画面。
        cell.append(block('div', 'media-tools',
          i > 0 && tool('★', '设为封面', () => move('cover')),
          i > 0 && tool('‹', '前移', () => move(-1)),
          i < refs.length - 1 && tool('›', '后移', () => move(1)),
          tool(ref.visible ? '⊘' : '◎', ref.visible ? '隐藏' : '显示',
            () => change(x => { const m = x.media[at(x)]; m.visible = !m.visible; }, false, ref.visible ? '隐藏媒体' : '显示媒体')),
          tool('×', '移除', () => change(x => { x.media.splice(at(x), 1); }, false, '移除媒体'), 'danger-text')));
      }
      if (index >= 0 && isVideo(ref)) cell.append(mediaFilmstrip(ref, cell));
      if (!visual) cell.append(btn('下载', () => original(ref), 'tiny'));
      else if (!ro) {
        const caption = keyed(next('input', 'mt-cap'), 'caption-' + ref.id);
        caption.type = 'text';
        caption.value = ref.caption;
        caption.placeholder = '说明';
        caption.maxLength = 300;
        caption.setAttribute('aria-label', '媒体说明');
        caption.addEventListener('input', () => updateBeat(b.id, x => {
          const item = x.media.find(m => m.id === ref.id);
          if (item) item.caption = caption.value;
        }));
        cell.append(caption);
      } else if (ref.caption) cell.append(next('figcaption', '', ref.caption));
      if (index >= 0 && isVideo(ref) && !ref.preview) {
        cell.append(btn('下载原件', () => original(ref), 'tiny video-fallback-download'));
      }
      grid.append(cell);
    });
    // 工作台「封面锚定 + 右栏双行贴合」双向求解排版（替代传统 span 2，彻底消除竖屏封面右侧空洞）。
    function layoutDeskMedia() {
      if (!grid.isConnected) return;
      const cells = [...grid.children];
      if (!cells.length) return;
      const W = grid.clientWidth;
      if (W < 240) return;
      const CAP = ro ? 18 : 28, GAP = 12;
      const items = cells.map(el => ({
        el,
        kind: el.dataset.kind || 'photo',
        ar: clamp(parseFloat(el.dataset.ar) || (el.dataset.kind === 'video' ? 1.6 : 1.33), .50, 2.2),
        padW: 10
      }));
      // 多图（尤其 5+ 张竖屏照片 / 9 宫格竖图）改用清爽等比矩阵排版，避免封面锚定造成大量挤压与参差空洞。
      const portraitCount = items.filter(it => it.kind === 'photo' && it.ar < .95).length;
      const mostlyPortrait = portraitCount >= Math.ceil(items.length * .55);
      if (items.length >= 5 && (mostlyPortrait || items.length >= 7)) {
        grid.classList.remove('is-anchored');
        grid.classList.add('is-portrait-grid');
        grid.classList.toggle('is-portrait-cells', mostlyPortrait);
        grid.style.height = '';
        for (const it of items) {
          it.el.style.left = '';
          it.el.style.top = '';
          it.el.style.width = '';
          it.el.style.removeProperty('--mt-h');
        }
        return;
      }
      grid.classList.remove('is-portrait-grid', 'is-portrait-cells');
      if (items.length === 1) {
        const cov = items[0];
        const maxH = cov.ar < .92 ? 300 : 280;
        const w = Math.min(W, Math.round(maxH * cov.ar + 10));
        const h = Math.round((w - 10) / cov.ar);
        grid.classList.add('is-anchored');
        grid.style.height = (h + 10 + CAP) + 'px';
        cov.el.style.left = '0px';
        cov.el.style.top = '0px';
        cov.el.style.width = w + 'px';
        cov.el.style.setProperty('--mt-h', (h + (cov.kind === 'video' ? 26 : 10)) + 'px');
        return;
      }
      const cov = items[0], rest = items.slice(1);
      let H = 304, coverW = 220, rows = [];
      for (let pass = 0; pass < 3; pass++) {
        coverW = Math.min(cov.ar >= .92 ? W * .46 : W * .40, (H - CAP - 10) * cov.ar + 10);
        coverW = Math.max(132, Math.round(coverW));
        const rw = Math.max(160, W - coverW - 16);
        const target = Math.max(76, (H - CAP * 2 - GAP) / 2 - 10);
        rows = justifyRows(rest.map(r => ({...r})), rw, target, GAP, 82, 210, [.54, 2.4]);
        const two = rows.slice(0, 2);
        const sum = two.reduce((a, r) => a + r.h + 10 + CAP, 0) + GAP * Math.max(0, two.length - 1);
        if (two.length < 2 || Math.abs(sum - H) < 2) break;
        H = clamp(sum, 240, 340);
      }
      grid.classList.add('is-anchored');
      const covH = Math.max(140, Math.round((coverW - 10) / cov.ar));
      const coverBoxH = covH + (cov.kind === 'video' ? 26 : 10);
      cov.el.style.left = '0px';
      cov.el.style.top = '0px';
      cov.el.style.width = coverW + 'px';
      cov.el.style.setProperty('--mt-h', coverBoxH + 'px');
      let y = 0;
      const rightStart = coverW + 16;
      const rightLimit = W;
      rows.slice(0, 2).forEach(r => {
        let x = rightStart;
        for (const it of r.items) {
          const cw = Math.max(40, Math.min(Math.floor(it.w + 10), Math.floor(rightLimit - x)));
          const ch = Math.round(r.h) + (it.kind === 'video' ? 26 : 10);
          it.el.style.left = x + 'px';
          it.el.style.top = y + 'px';
          it.el.style.width = cw + 'px';
          it.el.style.setProperty('--mt-h', ch + 'px');
          x += cw + GAP;
        }
        y += Math.round(r.h) + 10 + CAP + GAP;
      });
      let totalH = Math.max(coverBoxH + CAP, y - GAP);
      if (rows.length > 2) {
        const overflow = rows.slice(2).flatMap(rr => rr.items.map(it => ({...it})));
        const fullRows = justifyRows(overflow, W, 160, GAP, 96, 210, [.54, 2.4]);
        let fy = totalH + GAP + 4;
        for (const fr of fullRows) {
          let fx = 0;
          for (const it of fr.items) {
            const cw = Math.max(40, Math.min(Math.floor(it.w + 10), Math.floor(W - fx)));
            const ch = Math.round(fr.h) + (it.kind === 'video' ? 26 : 10);
            it.el.style.left = fx + 'px';
            it.el.style.top = fy + 'px';
            it.el.style.width = cw + 'px';
            it.el.style.setProperty('--mt-h', ch + 'px');
            fx += cw + GAP;
          }
          fy += Math.round(fr.h) + 10 + CAP + GAP;
        }
        totalH = fy - GAP;
      }
      grid.style.height = Math.round(totalH) + 'px';
    }
    let deskMediaRaf = 0;
    const queueDeskLayout = () => {
      if (deskMediaRaf) return;
      deskMediaRaf = requestAnimationFrame(() => { deskMediaRaf = 0; layoutDeskMedia(); });
    };
    grid.addEventListener('ll-ratio', queueDeskLayout);
    if (typeof ResizeObserver === 'function') {
      const roGrid = new ResizeObserver(queueDeskLayout);
      roGrid.observe(grid);
    }
    requestAnimationFrame(queueDeskLayout);
    const section = block('section', 'doc-block doc-media', header, grid.childElementCount > 0 && grid,
      ro && refs.length === 0 && p('没有照片', 'muted'));
    section.dataset.mediaBeat = b.id;
    if (ro) return section;
    const mediaFiles = fileInput(true, 'image/*,video/*'), files = fileInput(true);
    const selectFiles = (input, kind) => {
      input.hidden = true;
      input.addEventListener('change', () => {
        addMedia(b.id, [...input.files], kind);
        input.value = '';
      });
    };
    selectFiles(mediaFiles);
    selectFiles(files, 'attachment');
    const drop = btn('', () => mediaFiles.click(), 'dropzone');
    const icon = next('span', 'upload-icon', '↑');
    icon.setAttribute('aria-hidden', 'true');
    drop.append(icon, block('span', '', next('strong', '', isMobileView() ? '点击选择照片或视频' : '拖入、点击选择，或 Ctrl+V 粘贴照片'),
      next('span', '', '支持照片与视频（.mp4 .webm .mov），单个不超过 64 MB')));
    for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) drop.addEventListener(type, e => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      if (type === 'dragleave' && drop.contains(e.relatedTarget)) return;
      drop.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'dragover') e.dataTransfer.dropEffect = 'copy';
      if (type === 'drop') addMedia(b.id, [...e.dataTransfer.files]);
    });
    section.append(drop, btn('添加其他附件', () => files.click(), 'media-attach subtle'), mediaFiles, files);
    return section;
  }
  function setBeatPerson(beatId, personId, linked) {
    updateBeat(beatId, (beat, d) => {
      if (linked && d.persons.some(person => person.id === personId)) {
        if (!beat.people.includes(personId)) beat.people.push(personId);
      } else beat.people = beat.people.filter(id => id !== personId);
    }, {structural: true, refresh: true});
  }
  function openPeoplePicker(beatId) {
    const beat = findBeat(model(), beatId);
    if (!beat || readonly()) return;
    const people = model().persons;
    const linked = new Set(beat.people);
    const rows = next('div', 'people-picker-list');
    function personRow(person) {
      const mark = next('span', 'people-picker-mark');
      const row = btn('', () => {
        if (readonly()) return;
        const add = !linked.has(person.id);
        if (add) linked.add(person.id);
        else linked.delete(person.id);
        paint();
        setBeatPerson(beatId, person.id, add);
      }, 'people-picker-row');
      const paint = () => {
        const selected = linked.has(person.id);
        row.setAttribute('aria-pressed', String(selected));
        mark.textContent = selected ? '✓ 已关联' : '';
      };
      mark.setAttribute('aria-hidden', 'true');
      row.append(avatar(person), block('span', 'people-picker-identity',
        next('strong', '', person.name),
        next('span', 'muted', [person.role, ...person.categories].filter(Boolean).join(' · '))), mark);
      paint();
      return row;
    }
    function filterPeople(value) {
      const query = value.trim().toLowerCase();
      const matches = people.filter(person =>
        [person.name, ...person.aliases, person.role, ...person.categories].join(' ').toLowerCase().includes(query));
      rows.replaceChildren(...(matches.length ? matches.map(personRow) : [
        p('没有找到匹配的人物。', 'muted')
      ]));
    }
    const openNewPerson = () => {
      dialog.close();
      editPerson(null, 'person-name', {sourceBeatId: beatId});
    };
    const search = people.length > 0 && field('搜索人物', '', filterPeople, {type: 'search', placeholder: '姓名、别名、角色或类别'});
    if (search) filterPeople('');
    else rows.append(p('档案里还没有人物，可以直接在这里新建并关联到这个瞬间。', 'muted'));
    const body = block('div', 'dialog-content form-stack people-picker-body', search, rows,
      block('div', 'actions people-picker-foot',
        btn('＋ 新建人物', openNewPerson, 'subtle people-picker-create'),
        next('span', 'grow'),
        btn('完成', () => dialog.close(), 'primary')));
    const dialog = openPanel('添加人物', body, {cls: 'people-picker-dialog', eyebrow: '关联同行的人'});
    dialog.addEventListener('close', () => {
      app.querySelector('[data-key="' + CSS.escape('people-' + beatId) + '"]')?.focus({preventScroll: true});
    });
    if (search) search.querySelector('input').focus();
  }
  function peopleEditor(b, ro) {
    const d = model();
    const chips = b.people.map(pid => d.persons.find(x => x.id === pid)).filter(Boolean).map(person =>
      block('span', 'chip person-chip', avatar(person, 'mini'), link(person.name, 'person/' + person.id),
        !ro && btn('×', () => setBeatPerson(b.id, person.id, false), 'tiny', '移除')));
    if (ro) return block('div', 'chips', ...chips, chips.length === 0 && p('没有关联人物', 'muted'));
    const add = btn('＋ 添加人物', () => openPeoplePicker(b.id), 'subtle add-person');
    add.dataset.key = 'people-' + b.id;
    add.setAttribute('aria-haspopup', 'dialog');
    return block('div', 'chips people-edit', ...chips, add);
  }
  function placePills(...names) {
    return block('p', 'crumb-pills', ...names.map(name => next('span', '', name)));
  }
  function beatPlacePills(b) {
    const d = model(), act = L.node(d, b.actId), scene = L.node(d, b.sceneId);
    return placePills(...(act ? [act, scene].filter(Boolean).map(L.label) : ['收件箱']));
  }
  function beatTagEditor(b, ro) {
    const wrap = next('div', 'doc-tags');
    const syncInspectorTags = tags => {
      const inp = app.querySelector('input[data-key="' + CSS.escape('tags-' + b.id) + '"]');
      if (inp) inp.value = tags.join('，');
    };
    const archiveTags = () => {
      const counts = new Map();
      for (const beat of model().beats) for (const t of beat.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
      return [...counts.entries()].sort((a, z) => z[1] - a[1] || a[0].localeCompare(z[0])).map(([t]) => t);
    };
    let adding = false;
    function commitTag(raw) {
      const incoming = splitChips(raw);
      if (!incoming.length) return;
      const cur = findBeat(model(), b.id)?.tags || b.tags;
      const merged = [...new Set([...cur, ...incoming])];
      if (merged.length === cur.length) return;
      b.tags = merged;
      updateBeat(b.id, x => { x.tags = [...merged]; });
      syncInspectorTags(merged);
      paint();
    }
    function removeTag(tag) {
      const cur = findBeat(model(), b.id)?.tags || b.tags;
      const nextTags = cur.filter(t => t !== tag);
      b.tags = nextTags;
      updateBeat(b.id, x => { x.tags = [...nextTags]; });
      syncInspectorTags(nextTags);
      paint();
    }
    function paint() {
      const cur = findBeat(model(), b.id)?.tags || b.tags || [];
      const chips = cur.map(tag => block('span', 'doc-tag-chip',
        next('span', '', '# ' + tag),
        !ro && btn('×', () => removeTag(tag), 'doc-tag-rm', '移除标签「' + tag + '」')));
      if (ro) {
        wrap.replaceChildren(...chips);
        return;
      }
      if (!adding) {
        const addBtn = btn('＋ 标签', () => { adding = true; paint(); }, 'doc-tag-add', '为此瞬间添加标签');
        wrap.replaceChildren(...chips, addBtn);
        return;
      }
      const input = next('input', 'doc-tag-input');
      input.type = 'text';
      input.placeholder = '输入标签后回车';
      input.maxLength = 30;
      input.setAttribute('aria-label', '添加标签');
      const existing = archiveTags().filter(t => !cur.includes(t)).slice(0, 8);
      const suggest = existing.length ? block('div', 'doc-tag-suggest',
        ...existing.map(t => {
          const sb = btn('# ' + t, () => { commitTag(t); input.value = ''; input.focus(); }, 'doc-tag-opt');
          sb.addEventListener('pointerdown', e => e.preventDefault());
          return sb;
        })) : null;
      const close = () => {
        if (input.value.trim()) commitTag(input.value);
        adding = false;
        paint();
      };
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          if (input.value.trim()) { commitTag(input.value); input.value = ''; }
          else close();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          input.value = '';
          adding = false;
          paint();
        }
      });
      input.addEventListener('blur', () => setTimeout(() => { if (adding && document.activeElement !== input) close(); }, 80));
      const box = block('span', 'doc-tag-entry', input, suggest);
      wrap.replaceChildren(...chips, box);
      requestAnimationFrame(() => input.focus());
    }
    paint();
    return wrap;
  }
  function beatDoc(b, ro, fields) {
    const stories = [['happened', '经过', '写下发生了什么'], ['felt', '当时', '那时候的感受'], ['later', '回看', '现在怎么看']];
    const savedHint = next('span', 'muted', store === browser ?
      (current ? '已写入 ' + shortClock(current.at) : '自动保存') : 'Ctrl+S 保存到档案文件夹');
    savedHint.dataset.docSaved = '';
    const placeBar = beatPlacePills(b);
    if (isMobileView() && !ro) {
      placeBar.classList.add('is-m-tap');
      placeBar.title = '点此调整归属幕与主线设置';
      placeBar.addEventListener('click', () => {
        document.querySelector('.m-topbar .m-insp-btn')?.click();
      });
    }
    const article = block('article', 'doc-sheet doc-beat',
      block('header', 'doc-head', placeBar, titleInput(b, ro),
        block('div', 'doc-meta', fields.date, fields.place, fields.featured, beatTagEditor(b, ro), fields.error)),
      block('div', 'story', ...stories.map(([key, label, hint], index) => storySection(b, key, label, hint, ro, index))),
      b.sourceText && block('details', 'source-text', next('summary', '', '原话'), p(b.sourceText)),
      mediaEditor(b, ro),
      block('section', 'doc-block', h('人物', 3), peopleEditor(b, ro)),
      !ro && block('footer', 'doc-foot', deleteBeatButton(b), savedHint));
    article.dataset.beatId = b.id;
    if (!ro) {
      article.addEventListener('paste', e => {
        if (e.defaultPrevented || readonly() || busy) return;
        const pasted = clipboardMediaFiles(e, {allowVideo: true});
        if (pasted.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        void addMedia(b.id, pasted);
      });
    }
    return article;
  }
  function deleteBeatButton(b, label = '删除这个瞬间') {
    let timer;
    const button = btn(label, () => {
      if (readonly()) return;
      if (timer) {
        clearTimeout(timer);
        reset();
        removeNode(b.id);
        return;
      }
      button.classList.add('armed');
      button.textContent = '再点一次删除';
      timer = setTimeout(reset, 3000);
    }, 'subtle danger-text', isMobileView() ? '删除后可通过提示条撤销' : '删除后可按 Ctrl+Z 撤销');
    function reset() {
      timer = 0;
      button.classList.remove('armed');
      button.textContent = label;
    }
    return button;
  }
  const storyWordCount = texts => Array.from(texts.join('').replace(/\s/g, '')).length;
  const statsGrid = (...stats) => block('div', 'mini-stats', ...stats.map(([value, label]) =>
    block('span', '', next('b', 'num', value), label)));
  function inspectorPanel(groups, actions) {
    const scroll = block('div', 'insp-scroll', ...groups);
    scroll.dataset.scroll = 'inspector';
    return block('aside', 'inspector', scroll, actions);
  }
  function beatInspector(b, ro, fields) {
    const d = model();
    const people = b.people.map(pid => d.persons.find(x => x.id === pid)).filter(Boolean);
    const media = shown(b), draft = localSuggestions.get(b.id);
    const stats = statsGrid([storyWordCount(Object.values(b.story)), '字数'], [media.filter(x => x.kind === 'photo').length, '照片'],
      [media.filter(isVideo).length, '视频'], [people.length, '人物']);
    stats.querySelector('b').dataset.storyCount = '';
    const avatars = people.map(person => {
      const profile = link('', 'person/' + person.id);
      profile.title = person.name;
      profile.setAttribute('aria-label', person.name);
      profile.append(avatar(person, 'mini'));
      return profile;
    });
    return inspectorPanel([
      group('位置', beatPlacePills(b), !ro && select('移动到…', placeChoices(d, 'beat'), L.parentKey(b), v => moveTo(b.id, v))),
      group('日期与地点', block('div', 'insp-dates', fields.date, fields.place, fields.error)),
      group('精选与标签', fields.featured, fields.onTimeline, keyed(field('标签', b.tags.join('，'), v => updateBeat(b.id, x => { x.tags = splitChips(v); }),
        {disabled: ro, placeholder: '用逗号分开'}), 'tags-' + b.id)),
      group('人物', people.length ? block('div', 'stack', ...avatars, next('span', 'muted', people.length + ' 位')) :
        p('还没有关联人物', 'muted')),
      group('统计', stats),
      group('来源与草稿', p(sourceName[b.source] || b.source, 'muted'),
        draft && link(draftLabel[draft.status], 'draft/' + b.id, 'draft-tag ' + draft.status),
        p('建于 ' + timeText(b.createdAt), 'muted'), p('改于 ' + timeText(b.updatedAt), 'muted'))
    ],
      !ro && group('操作', block('div', 'actions',
        b.actId && !b.sceneId && btn('合成一场', () => groupIntoScene(b.id), 'subtle', '新建一场，并把这个瞬间放进去'),
        deleteBeatButton(b))));
  }
  function paintGroupRange(axis, group) {
    const d = model();
    const groups = [...d.acts, ...d.scenes].map(x => x.id === group.id ? group : x);
    const today = localDay(L.now());
    const starts = [], ends = [];
    const boundaries = groups.flatMap(x => [
      x.start, x.end || (x.start && L.kind(x) === 'act' && today > L.dateEnd(x.start) ? today : '')
    ]);
    for (const value of [...boundaries, ...d.beats.map(b => b.date)]) {
      if (!value) continue;
      starts.push(L.dateStart(value));
      ends.push(L.dateEnd(value));
    }
    const first = starts.sort()[0], last = ends.sort().at(-1);
    if (!first) {
      axis.removeAttribute('title');
      axis.replaceChildren(next('span', 'muted', '档案还没有日期'));
      return;
    }
    const isAct = L.kind(group) === 'act';
    const dates = d.beats.filter(b => b.date && (isAct ? b.actId === group.id : b.sceneId === group.id))
      .map(b => b.date).sort();
    const start = group.start ? L.dateStart(group.start) :
      [L.dateStart(dates[0]), L.dateStart(group.end)].filter(Boolean).sort()[0];
    const end = group.end ? L.dateEnd(group.end) :
      [L.dateEnd(dates.at(-1) || ''), L.dateEnd(group.start), isAct && group.start ? today : ''].sort().at(-1);
    const span = next('i', 'span');
    const origin = axisDay(first), duration = axisDay(last) - origin;
    const offset = date => duration ? clamp((axisDay(date) - origin) / duration, 0, 1) : .5;
    if (start && end) {
      const from = offset(start), to = Math.max(from, offset(end));
      span.style.setProperty('--range-start', from * 100 + '%');
      span.style.width = (to - from) * 100 + '%';
    }
    axis.title = '档案时间跨度：' + first + ' — ' + last +
      (start && end ? ' · 当前范围：' + start + ' — ' + end : ' · 当前范围未注明');
    axis.replaceChildren(next('span', 'num', first.slice(0, 4)), next('span', 'num', last.slice(0, 4)),
      block('div', 'range-track', start && end ? span : null));
  }
  function childLink(item, d) {
    const scene = L.kind(item) === 'scene';
    const row = btn('', () => {
      if (isMobileView() && selected && selected !== 'inbox' && selected !== item.id) {
        mobileDeskStack.push(selected);
        mobileDeskEditing = true;
        mobileInspOpen = false;
      }
      go(deskPath(item.id, zoom), {replace: true});
    }, scene ? 'child-row cs-head' : 'child-row crow');
    row.append(next(scene ? 'span' : 'time', 'c-date num', scene ? dateSpan(item) : item.date || '日期未填'),
      next('i', 'c-node' + (scene ? ' diamond' : item.featured ? ' featured' : '')),
      next('span', 'c-title', L.label(item)));
    if (!scene) {
      const media = shown(item);
      const people = item.people.map(id => d.persons.find(x => x.id === id)).filter(Boolean);
      const photos = media.filter(x => x.kind === 'photo').length, videos = media.filter(isVideo).length;
      const attachments = media.length - photos - videos;
      const marks = [[item.featured, '★', '精选'], [photos, '照片 ' + photos], [videos, '视频 ' + videos],
        [attachments, '附件 ' + attachments]];
      const badges = block('span', 'c-badges', ...marks.filter(([on]) => on).map(([, text, label]) => {
        const mark = next('span', 'cb', text);
        if (label) mark.title = label;
        return mark;
      }));
      const heads = block('span', 'c-people', ...people.slice(0, 3).map(person => avatar(person, 'mini')),
        people.length > 3 && next('span', 'c-more num', '+' + (people.length - 3)));
      if (people.length) heads.title = people.map(person => person.name).join('、');
      row.append(block('span', 'c-extras', badges, heads));
    }
    return row;
  }
  function groupDoc(g, ro) {
    const d = model(), type = L.kind(g), kids = L.children(d, g.id);
    const rows = kids.map(item => L.kind(item) === 'scene' ? block('div', 'cscene', childLink(item, d),
      ...L.children(d, item.id).map(beat => childLink(beat, d))) : childLink(item, d));
    const actIdx = type === 'act' ? chronologicalActs(d.acts).findIndex(a => a.id === g.id) : -1;
    const eyebrow = type === 'act' ? (actIdx >= 0 ? chapterName(actIdx + 1) : '幕') : '场 · ' + L.label(L.node(d, g.actId));
    // P1-20：幕/场概要改成与瞬间一致的自动长高横线纸。
    const summaryField = keyed(field('概要', g.summary, v => updateGroup(g.id, x => { x.summary = v; }), {area: true, rows: 3, disabled: ro,
      cls: 'f-lined', placeholder: type === 'act' ? '这一幕大致是怎样的日子' : '这一场从哪里开始，到哪里结束'}), 'summary-' + g.id);
    const summaryArea = summaryField.querySelector('textarea');
    if (summaryArea && !CSS.supports('field-sizing', 'content')) {
      const fitSummary = () => {
        if (!summaryArea.isConnected) return;
        summaryArea.style.height = 'auto';
        summaryArea.style.height = (summaryArea.scrollHeight + 2) + 'px';
      };
      summaryArea.addEventListener('input', fitSummary);
      requestAnimationFrame(fitSummary);
    }
    return block('article', 'doc-sheet doc-act',
      p(eyebrow, 'eyebrow'), titleInput(g, ro),
      groupDates(g, ro), summaryField,
      block('section', 'doc-block', h(type === 'act' ? '这一幕里' : '这一场里', 3),
        rows.length ? block('div', 'child-list clist', ...rows) :
          p(type === 'act' ? '这一幕还没有瞬间' : '这一场还没有瞬间', 'muted')),
      !ro && block('div', 'actions', btn('＋ 记一个瞬间', () => insert('beat', g.id), 'primary'),
        type === 'act' && btn('＋ 新的一场', () => insert('scene', g.id), 'subtle')));
  }
  function groupInspector(g, ro) {
    const d = model(), type = L.kind(g);
    const beats = d.beats.filter(b => type === 'act' ? b.actId === g.id : b.sceneId === g.id);
    const media = beats.flatMap(shown);
    return inspectorPanel([
      group('类型', p(type === 'act' ? '幕' : '场')),
      type === 'scene' && group('位置', placePills(L.label(L.node(d, g.actId)), L.label(g)),
        !ro && select('移动到…', placeChoices(d, 'scene'), g.actId, v => moveTo(g.id, v))),
      group('排序', select('子项', [['date', '按日期'], ['manual', '手排']], g.sortMode,
        v => { updateGroup(g.id, x => { x.sortMode = v; }, {structural: true}); render(); }, ro)),
      group('统计', statsGrid([beats.length, '瞬间'], [media.filter(x => x.kind === 'photo').length, '照片'],
        [media.filter(isVideo).length, '视频'], [new Set(beats.flatMap(b => b.people)).size, '人物'])),
      group('视图', block('div', 'actions',
        btn(zoom === g.id ? '退出聚焦' : '只看这一支', () => zoom === g.id ? zoomOut() : go(deskPath(g.id, g.id)), 'subtle'),
        link('阅读视图', 'act/' + (type === 'act' ? g.id : g.actId), 'button subtle')))
    ],
      !ro && group('操作', btn(type === 'act' ? '删除这一幕' : '拆散这一场', () => removeNode(g.id), 'subtle danger-text')));
  }
  function suggestion(d, b) {
    const match = b.date && d.acts.filter(a => a.start && L.dateStart(a.start) <= L.dateEnd(b.date) &&
      (!a.end || L.dateEnd(a.end) >= L.dateStart(b.date))).sort((x, y) => x.order - y.order)[0];
    if (match) return {act: match, why: '按日期 ' + b.date.slice(0, 4) + ' 年落在这一幕'};
    const recent = [...d.acts].sort((a, z) => L.dateStart(z.start || z.end).localeCompare(L.dateStart(a.start || a.end)) ||
      z.order - a.order)[0];
    return recent ? {act: recent, why: b.date ? '日期未落在已有幕内 · 推荐最近的一幕' : '最近的一幕'} : null;
  }
  const draftLabel = {requesting: '整理中', ready: '有草稿', failed: '整理失败 · 重试'};
  const outgoingInbox = new Map();
  const inboxFlight = 380; // §6.7.5 收件箱卡片在归位写入前淡出 380ms。
  function inboxDeparting(id) {
    const flight = outgoingInbox.get(id);
    return !!flight && flight.store === store && flight.slot === current?.slotId;
  }
  function markInboxLeaving(card, leaving) {
    card.classList.toggle('leaving', leaving);
    card.inert = leaving;
  }
  function settleInbox(id, action) {
    if (readonly() || inboxDeparting(id)) return;
    const flight = {store, slot: current.slotId};
    const cardFor = () => app.querySelector('.inbox-card[data-id="' + CSS.escape(id) + '"]');
    const card = cardFor(), animate = card && !isReduced();
    outgoingInbox.set(id, flight);
    function runWithFlip() {
      const list = app.querySelector('.inbox-list');
      const cards = list ? [...list.querySelectorAll('.inbox-card')] : [];
      const idx = cards.findIndex(c => c.dataset.id === id);
      const nextCard = cards[idx + 1] || cards[idx - 1];
      const nextId = nextCard?.dataset.id || '';
      const before = !isReduced() && cards.length > 1 ?
        new Map(cards.filter(c => c.dataset.id !== id).map(c => [c.dataset.id, c.getBoundingClientRect().top])) : null;
      if (nextId) pendingFocus = 'inbox-primary-' + nextId;
      action();
      if (before?.size) requestAnimationFrame(() => {
        if (isReduced()) return;
        for (const el of app.querySelectorAll('.inbox-list .inbox-card')) {
          const prevTop = before.get(el.dataset.id);
          if (prevTop === undefined) continue;
          const dy = prevTop - el.getBoundingClientRect().top;
          if (Math.abs(dy) > 1) el.animate([
            {translate: '0 ' + dy + 'px'},
            {translate: '0 0'}
          ], {duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)'});
        }
      });
    }
    function finish() {
      if (outgoingInbox.get(id) !== flight) return;
      const sameArchive = inboxDeparting(id);
      if (sameArchive && busy && !readonly()) { setTimeout(finish, 60); return; }
      outgoingInbox.delete(id);
      if (!sameArchive) return;
      const item = L.node(model(), id);
      if (item && L.parentKey(item) === 'inbox' && !readonly()) runWithFlip();
      const remaining = cardFor();
      if (remaining) markInboxLeaving(remaining, false);
    }
    if (!animate) { finish(); return; }
    markInboxLeaving(card, true);
    setTimeout(finish, inboxFlight);
  }
  function settleAllInbox(pairs) {
    if (readonly() || busy || !pairs.length) return;
    deskEdit(d => {
      for (const {beatId, actId} of pairs) {
        const beat = findBeat(d, beatId), dest = L.node(d, actId);
        if (beat && !beat.actId && dest && L.kind(dest) !== 'beat') L.move(d, beat, dest.id);
      }
    }, {structural: true, label: '批量归位 ' + pairs.length + ' 个瞬间'});
    render();
    toast('已按推荐归位 ' + pairs.length + ' 个瞬间', false, {label: '撤销', onClick: undoDesk});
  }
  function inboxMoveMenu(b, d, move) {
    const id = 'inbox-move-' + b.id;
    const menu = block('div', 'menu', p('移动到…', 'menu-h'));
    const pop = block('div', 'pop', menu);
    pop.id = id;
    pop.setAttribute('popover', 'auto');
    const trigger = next('button', 'button subtle', '移动到…');
    trigger.type = 'button';
    trigger.setAttribute('popovertarget', id);
    trigger.dataset.key = id + '-trigger';
    for (const act of L.children(d)) {
      const scenes = L.children(d, act.id).filter(x => L.kind(x) === 'scene');
      for (const place of [act, ...scenes]) {
        const type = L.kind(place);
        const row = btn(L.label(place), () => { pop.hidePopover(); move(place.id); }, type === 'scene' ? 'sub' : '');
        row.prepend(next('i', 'dot ' + type));
        menu.append(row);
      }
    }
    trigger.disabled = !d.acts.length;
    pop.addEventListener('beforetoggle', event => {
      if (event.newState !== 'open') return;
      const rect = trigger.getBoundingClientRect(), above = rect.bottom > innerHeight / 2;
      pop.style.setProperty('--move-anchor', rect.right + 'px');
      pop.style.top = above ? 'auto' : rect.bottom + 6 + 'px';
      pop.style.bottom = above ? innerHeight - rect.top + 6 + 'px' : 'auto';
      pop.style.maxHeight = Math.max(40, (above ? rect.top : innerHeight - rect.bottom) - 14) + 'px';
    });
    return block('div', 'inbox-move', trigger, pop);
  }
  function openMobileAssignSheet(b) {
    const d = model(), hint = suggestion(d, b);
    const acts = chronologicalActs(d.acts);
    const list = next('div', 'm-assign-list');
    const ordered = hint ? [hint.act, ...acts.filter(a => a.id !== hint.act.id)] : acts;
    const dialog = openPanel('归位到哪一幕？', block('div', 'dialog-content',
      p('选好后会立即归入对应幕，底部可随时撤销。', 'muted'),
      list), {cls: 'capture-dialog'});
    M?.pushLayer('assign', () => { if (dialog.open) dialog.close(); });
    dialog.addEventListener('close', () => M?.popLayer('assign'));
    for (const act of ordered) {
      const isRec = hint?.act.id === act.id;
      const row = next('button', 'm-assign-item' + (isRec ? ' is-rec' : ''));
      row.type = 'button';
      row.append(
        block('span', '', next('strong', '', L.label(act)), next('small', 'muted', ' · ' + actSpan(act))),
        isRec ? next('span', 'm-assign-tag', '推荐') : next('span', 'muted', '›'));
      row.addEventListener('click', () => {
        dialog.close();
        settleInbox(b.id, () => moveTo(b.id, act.id));
      });
      list.append(row);
      const actScenes = L.children(d, act.id).filter(x => L.kind(x) === 'scene');
      for (const sc of actScenes) {
        const sRow = next('button', 'm-assign-item is-scene');
        sRow.type = 'button';
        sRow.append(
          block('span', '', next('strong', '', '↳ 场 · ' + L.label(sc)), sc.start && next('small', 'muted', ' · ' + dateSpan(sc))),
          next('span', 'muted', '›'));
        sRow.addEventListener('click', () => {
          dialog.close();
          settleInbox(b.id, () => moveTo(b.id, sc.id));
        });
        list.append(sRow);
      }
    }
    if (!ordered.length) {
      list.append(p('还没有幕，先在大纲里新建第一幕吧。', 'muted'));
    }
  }
  function inboxCard(b, ro) {
    const d = model(), hint = suggestion(d, b), draft = localSuggestions.get(b.id);
    const items = beatMedia(b);
    const excerpt = b.story.happened.trim() !== b.title.trim() ? b.story.happened : '';
    const actsOrder = chronologicalActs(d.acts);
    const hintIdx = hint ? actsOrder.findIndex(a => a.id === hint.act.id) : -1;
    const hintLabel = hint ? ((hintIdx >= 0 ? String(hintIdx + 1).padStart(2, '0') + ' ' : '') + L.label(hint.act)) : '';
    const move = target => settleInbox(b.id, () => {
      const destination = L.node(model(), target);
      if (destination && L.kind(destination) !== 'beat') moveTo(b.id, target);
    });
    const pickBtn = !ro && d.acts.length ? btn('投递 ▾', () => setInboxPick(inboxPickId === b.id ? '' : b.id), 'ic-post-btn ic-pick-btn', '点选下方迷你时间轴投递箱归入某一幕') : null;
    const assignBtn = !ro && isMobileView() ? btn('归位到…', () => openMobileAssignSheet(b), 'primary m-assign-btn') : null;
    const suggBtn = !ro && hint ? keyed(btn(hintLabel, () => deliverInboxToAct(b.id, hint.act.id, null, {cardEl: card}), 'ic-sugg-btn', hint.why), 'inbox-primary-' + b.id) : null;
    const editBtn = btn(ro ? '打开' : '编辑', () => {
      if (isMobileView()) {
        const target = rootHash + deskPath(b.id, zoom);
        mobileDeskStack = [];
        mobileDeskEditing = true;
        mobileInspOpen = false;
        selected = b.id;
        render(true);
        M?.pushLayer('desk-edit', () => { mobileDeskStack = []; mobileDeskEditing = false; mobileInspOpen = false; render(true); }, target);
        return;
      }
      go(deskPath(b.id, zoom), {replace: true});
    }, 'subtle');
    if (!suggBtn) editBtn.dataset.key = 'inbox-primary-' + b.id;
    const dateCell = block('div', 'inbox-date' + (b.date ? '' : ' none'),
      b.date ? next('time', 'num', b.date) : next('span', '', '未标日期'),
      !b.date && next('small', '', '投递时补记'));
    const card = block('article', 'inbox-card' + (inboxPickId === b.id ? ' picking' : ''),
      !ro && next('i', 'ic-grip'),
      dateCell,
      block('div', 'inbox-body',
        block('div', 'inbox-tx',
          next('strong', '', L.label(b)),
          block('div', 'inbox-source',
            b.source && next('span', 'ic-src', sourceName[b.source] || b.source),
            items.length > 0 && next('span', 'ic-src', '照片 ×' + items.length),
            draft && link(draftLabel[draft.status], 'draft/' + b.id, 'draft-tag ' + draft.status)),
          excerpt && p(excerpt, 'excerpt')),
        items.length > 0 && block('div', 'inbox-thumbs', ...items.slice(0, 2).map(({ref}, index) =>
          mediaButton(ref, 'ic-media', ref.caption || L.label(b), origin => openLightbox(items, index, origin))))),
      block('div', 'inbox-actions',
        assignBtn,
        pickBtn,
        suggBtn && block('span', 'ic-sugg-wrap', next('span', 'ic-sugg-k', '建议'), suggBtn),
        !ro && !isMobileView() && inboxMoveMenu(b, d, move), editBtn,
        !ro && deleteBeatButton(b, '删除')));
    card.dataset.id = b.id;
    markInboxLeaving(card, inboxDeparting(b.id));
    if (!ro) dropTarget(card);
    return card;
  }
  function inboxDropBar(d, ro) {
    const acts = chronologicalActs(d.acts);
    if (!acts.length) {
      const mailSvg = M?.svgIcon ? M.svgIcon([
        {d: 'M4 11a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v8H4v-8z'},
        {d: 'M8 10h8'},
        {d: 'M15 5v4h4'}
      ], 28) : null;
      if (mailSvg) mailSvg.classList.add('idb-empty-svg');
      const emptyBox = block('div', 'idb-empty-box',
        mailSvg,
        next('p', 'idb-empty-msg', '还没有时光信箱，先展开你的第一幕吧'),
        !ro && btn('＋ 新建第一幕', () => insert('act', 'root'), 'primary tiny idb-empty-btn'));
      return block('footer', 'inbox-dropbar is-empty',
        block('div', 'idb-head',
          next('span', 'idb-title', '投递箱'),
          next('span', 'idb-hint', '建好第一幕后，把信封拖进这里即可归位')),
        emptyBox);
    }
    const countMap = new Map();
    for (const b of d.beats) if (b.actId) countMap.set(b.actId, (countMap.get(b.actId) || 0) + 1);
    const track = next('div', 'idb-track');
    for (let i = 0; i < acts.length; i++) {
      const act = acts[i];
      const cnt = countMap.get(act.id) || 0;
      const yr = actSpan(act) || '时间未填';
      const slot = next('button', 'idb-act');
      slot.type = 'button';
      slot.dataset.actId = act.id;
      slot.disabled = ro;
      slot.append(
        next('i', 'idb-slot'),
        next('span', 'idb-no num', String(i + 1).padStart(2, '0')),
        block('span', 'idb-cnt', next('b', 'num', String(cnt)), ' 个瞬间'),
        next('span', 'idb-plus', '+1'),
        next('strong', 'idb-nm', L.label(act)),
        next('span', 'idb-yr num', yr),
        next('i', 'idb-node'),
        next('span', 'idb-tip', '✦ 日期吻合')
      );
      if (!ro) {
        slot.addEventListener('click', () => {
          if (inboxPickId) deliverInboxToAct(inboxPickId, act.id, slot);
          else {
            const firstInbox = L.children(model(), 'inbox')[0];
            if (firstInbox) toast('先拖起上方瞬间或点卡片「投递 ↓」，再点选「' + L.label(act) + '」');
            else go(deskPath(act.id, zoom), {replace: true});
          }
        });
        slot.addEventListener('dragover', e => {
          if (!dragId) return;
          const node = L.node(model(), dragId);
          if (!node || L.kind(node) !== 'beat') return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          slot.classList.add('over');
        });
        slot.addEventListener('dragleave', e => {
          if (!slot.contains(e.relatedTarget)) slot.classList.remove('over');
        });
        slot.addEventListener('drop', e => {
          if (!dragId) return;
          const id = dragId;
          const node = L.node(model(), id);
          if (!node || L.kind(node) !== 'beat') return;
          e.preventDefault();
          dragId = '';
          stopTreeDragScroll();
          document.body.classList.remove('dragging-beat', 'dragging-inbox');
          clearDrop();
          deliverInboxToAct(id, act.id, slot);
        });
      }
      track.append(slot);
    }
    const prevBtn = btn('‹', () => track.scrollBy({left: -260, behavior: isReduced() ? 'auto' : 'smooth'}), 'idb-nav l', '向左滚动');
    const nextBtn = btn('›', () => track.scrollBy({left: 260, behavior: isReduced() ? 'auto' : 'smooth'}), 'idb-nav r', '向右滚动');
    prevBtn.setAttribute('aria-label', '向左滚动');
    nextBtn.setAttribute('aria-label', '向右滚动');
    const wrap = block('div', 'idb-wrap', prevBtn, track, nextBtn);
    const syncScroll = () => {
      const scrollable = track.scrollWidth > track.clientWidth + 4;
      wrap.classList.toggle('is-scroll', scrollable);
      wrap.classList.toggle('at-start', track.scrollLeft <= 2);
      wrap.classList.toggle('at-end', track.scrollLeft >= track.scrollWidth - track.clientWidth - 2);
    };
    track.addEventListener('scroll', syncScroll, {passive: true});
    track.addEventListener('wheel', e => {
      if (track.scrollWidth <= track.clientWidth + 4 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      track.scrollLeft += e.deltaY;
    }, {passive: false});
    track.addEventListener('dragover', e => {
      if (!dragId || track.scrollWidth <= track.clientWidth + 4) return;
      const r = track.getBoundingClientRect();
      if (e.clientX < r.left + 44) track.scrollLeft -= 12;
      else if (e.clientX > r.right - 44) track.scrollLeft += 12;
    });
    requestAnimationFrame(syncScroll);
    const legend = block('span', 'idb-legend', next('i'), '日期吻合 · 建议投递');
    const bar = block('footer', 'inbox-dropbar',
      block('div', 'idb-head',
        next('span', 'idb-title', '投递箱'),
        next('span', 'idb-hint', isMobileView() ? '点卡片「投递 ▾」后轻点下方信箱，或直接拖入信口' : '把瞬间拖进下方信箱口，或点卡片「投递 ▾」后点选一座信箱'),
        legend),
      wrap);
    return bar;
  }
  function inboxDoc(ro) {
    const d = model(), all = L.children(d, 'inbox');
    if (inboxPickId && !all.some(b => b.id === inboxPickId)) setInboxPick('');
    const items = filtering() ? all.filter(b => L.matches(d, b, filters)) : all;
    const settleable = !ro ? items.map(b => {
      const h = suggestion(d, b);
      return h ? {beatId: b.id, actId: h.act.id} : null;
    }).filter(Boolean) : [];
    const list = all.length ? block('div', 'inbox-list', ...items.map(b => inboxCard(b, ro))) : null;
    // P1-19：收件箱支持指针拖拽火漆信封投递 + J/K 上下切卡 + Enter 直接按推荐归位 + Esc 退出点选态。
    if (list && !ro) {
      bindInboxPointerDrag(list);
      list.addEventListener('keydown', e => {
        if (e.key === 'Escape' && inboxPickId) { e.preventDefault(); setInboxPick(''); return; }
        if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        const card = e.target.closest('.inbox-card');
        if (!card) return;
        const cards = [...list.querySelectorAll('.inbox-card:not(.leaving)')];
        const i = cards.indexOf(card);
        if (i < 0) return;
        const k = e.key.toLowerCase();
        if (k === 'j' || k === 'k') {
          e.preventDefault();
          const nextCard = cards[clamp(i + (k === 'j' ? 1 : -1), 0, cards.length - 1)];
          nextCard?.querySelector('[data-key^="inbox-primary-"]')?.focus();
        } else if (e.key === 'Enter' && e.target === card) {
          e.preventDefault();
          card.querySelector('.ic-sugg-btn')?.click();
        }
      });
    }
    const dropBar = inboxDropBar(d, ro);
    const head = block('header', 'inbox-head',
      block('div', 'inbox-head-top',
        next('span', 'inbox-eb', 'INBOX'),
        h('收件箱', 1),
        next('span', 'inbox-head-cnt', all.length ? all.length + ' 个瞬间等待归入幕' : '暂无待整理')),
      (!ro || isMobileView()) && block('div', 'inbox-head-acts',
        !ro && btn('＋ 记一笔', () => openCapture(), 'primary tiny'),
        !ro && btn('讲一段', openAgent, 'subtle tiny'),
        !ro && settleable.length > 1 && btn('按推荐全部归位（' + settleable.length + '）', () => settleAllInbox(settleable), 'subtle tiny'),
        isMobileView() && btn(filterOpen ? '收起筛选' : (filtering() ? '筛选中 ▾' : '筛选 ▾'), () => { filterOpen = !filterOpen; render(true); }, 'subtle tiny'),
        !ro && isMobileView() && deskUndo.length > 0 && btn('撤销', undoDesk, 'subtle tiny'),
        filtering() && (all.length !== items.length) && next('span', 'inbox-head-cnt', '筛选显示 ' + items.length + ' / ' + all.length)),
      isMobileView() && filterOpen && filterPanel());
    const scrollArea = block('div', 'inbox-scroll',
      list || (globalThis.TidetraceCards?.mail
        ? globalThis.TidetraceCards.mail({empty: true, icon: 'mailbox', postmark: true, title: '收件箱清空了', body: '所有瞬间都找到了自己的那一幕，新的「记一笔」会先落在这里。', cls: 'inbox-empty'})
        : block('div', 'inbox-empty', next('b', '', '收件箱清空了'), p('所有瞬间都找到了自己的那一幕，新的「记一笔」会先落在这里。', 'muted'))));
    const sheetEl = block('article', 'doc-sheet inbox-sheet', head, scrollArea, dropBar);
    sheetEl.addEventListener('keydown', e => {
      if (e.key === 'Escape' && inboxPickId) { e.preventDefault(); setInboxPick(''); }
    });
    if (inboxPickId) requestAnimationFrame(() => syncInboxDropHints(inboxPickId));
    return sheetEl;
  }
  const narrowDesk = matchMedia('(max-width: 1280px)');
  const narrowOutline = matchMedia('(max-width: 699px)');
  const deskPanelKey = 'lifeline.desk.panels';
  const hiddenDeskPanels = new Set(readPref(deskPanelKey, 'outline-drawer|insp-drawer').split('|').filter(Boolean));
  const deskPanelNarrow = name => (name === 'outline' ? narrowOutline : narrowDesk).matches;
  const deskPanelPref = name => deskPanelNarrow(name) ? name + '-drawer' : name;
  function syncDeskPanels(desk) {
    if (!desk) return;
    if (isMobileView()) {
      desk.classList.remove('no-outline', 'no-insp');
      const outlineEl = desk.querySelector('#desk-outline');
      const inspEl = desk.querySelector('#desk-inspector');
      if (outlineEl) outlineEl.inert = desk.dataset.mDesk !== 'outline';
      if (inspEl) inspEl.inert = !(desk.dataset.mDesk === 'edit' && desk.dataset.mInsp === 'open');
      return;
    }
    for (const toggle of desk.querySelectorAll('.desk-toggle')) {
      const name = toggle.dataset.panel;
      const panel = desk.querySelector('#' + toggle.getAttribute('aria-controls'));
      const open = !hiddenDeskPanels.has(deskPanelPref(name));
      if (!open && panel.contains(document.activeElement)) toggle.focus({preventScroll: true});
      desk.classList.toggle('no-' + name, !open);
      panel.inert = !open;
      toggle.setAttribute('aria-pressed', String(open));
    }
  }
  // 移动端 02 大纲：浏览态 = 折叠幕卡；调序态 = 全部幕收成单行通透卡 + 底部单层玻璃浮条（底栏收起）。
  function mobileOutline(ro) {
    const d = model(), acts = L.children(d), editing = mobileOutlineEdit && !ro;
    const beatsIn = id => d.beats.filter(b => b.actId === id).length;
    if (mobileOlSel && !L.node(d, mobileOlSel)) mobileOlSel = '';
    const grip = () => {
      const g = block('span', 'm-drag-handle m-grip', next('i'), next('i'));
      g.setAttribute('aria-label', '按住拖动调序');
      return g;
    };
    const inboxCount = L.children(d, 'inbox').length;
    const inbox = next('button', 'm-ol-inbox');
    inbox.type = 'button';
    inbox.append(next('i', 'm-ol-dot'), next('span', '', '收件箱'),
      next('em', '', inboxCount ? inboxCount + ' 条瞬间等待归位' : '暂无待归位'), next('span', 'm-ol-chev', '›'));
    inbox.addEventListener('click', () => {
      mobileDeskTab = 'inbox';
      mobileOutlineEdit = false;
      mobileDeskEditing = false;
      selected = 'inbox';
      go(deskPath('inbox', ''), {replace: true});
    });
    const host = next('div', 'm-ol-acts');
    const enterEditMode = (targetUrl = '') => {
      mobileDeskStack = [];
      mobileDeskEditing = true;
      mobileInspOpen = false;
      M?.pushLayer('desk-edit', () => { mobileDeskStack = []; mobileDeskEditing = false; mobileInspOpen = false; render(true); }, targetUrl);
    };
    const openNode = nodeItem => {
      const target = rootHash + deskPath(nodeItem.id, zoom);
      mobileDeskStack = [];
      mobileDeskEditing = true;
      mobileInspOpen = false;
      selected = nodeItem.id;
      render(true);
      M?.pushLayer('desk-edit', () => { mobileDeskStack = []; mobileDeskEditing = false; mobileInspOpen = false; render(true); }, target);
    };
    const openBeat = openNode;
    const select = (id, actId) => {
      mobileOlSel = mobileOlSel === id ? '' : id;
      mobileOlPick = false;
      if (actId) mobileOlOpen.add(actId);
      paintSel();
    };
    const beatRow = beat => {
      const row = next('li', 'm-ol-b m-ol-row');
      row.dataset.id = beat.id;
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.append(...[
        next('i', 'm-ol-bd' + (beat.featured ? ' st' : '')),
        next('span', 'm-ol-bt', L.label(beat)),
        beat.date && next('time', 'num', beat.date.slice(0, 7)),
        editing && grip()
      ].filter(Boolean));
      row.addEventListener('click', () => editing ? select(beat.id, beat.actId) : openBeat(beat));
      return row;
    };
    acts.forEach((act, i) => {
      const open = editing ? mobileOlOpen.has(act.id) : expanded.has(act.id);
      const head = next('div', 'm-ol-ah m-ol-row');
      head.dataset.id = act.id;
      head.setAttribute('role', 'button');
      head.setAttribute('aria-expanded', String(open));
      const g = editing && grip();
      if (g) g.addEventListener('click', e => { e.stopPropagation(); select(act.id); });
      const editActBtn = !editing ? btn('编辑', e => { e.stopPropagation(); openNode(act); }, 'm-ol-act-edit', '编辑或删除这一幕') : null;
      head.append(...[
        next('span', 'm-ol-chev', '›'),
        next('i', 'm-ol-no num', roman(i + 1)),
        block('span', 'm-ol-at', next('small', '', chapterName(i + 1)), next('b', '', L.label(act))),
        block('span', 'm-ol-ay', act.start && next('i', 'num', act.start.slice(0, 4)), next('em', 'num', beatsIn(act.id) + ' 个')),
        editActBtn,
        g
      ].filter(Boolean));
      head.addEventListener('click', () => {
        const set = editing ? mobileOlOpen : expanded;
        if (set.has(act.id)) set.delete(act.id); else set.add(act.id);
        render(true);
      });
      const list = next('ul', 'm-ol-beats');
      const isFilt = filtering();
      for (const child of L.children(d, act.id)) {
        if (L.kind(child) === 'beat') {
          if (!isFilt || L.matches(d, child, filters)) list.append(beatRow(child));
        } else {
          const scBeats = L.children(d, child.id).filter(b => !isFilt || L.matches(d, b, filters));
          if (isFilt && !scBeats.length) continue;
          const scLi = next('li', 'm-ol-scene is-clickable');
          scLi.append(next('span', '', L.label(child)), !editing && next('em', 'm-ol-sc-edit', '编辑 ›'));
          if (!editing) {
            scLi.setAttribute('role', 'button');
            scLi.tabIndex = 0;
            scLi.addEventListener('click', () => openNode(child));
          }
          list.append(scLi);
          for (const beat of scBeats) list.append(beatRow(beat));
        }
      }
      if (!list.children.length) list.append(next('li', 'm-ol-scene', isFilt ? '这一幕没有符合筛选的瞬间' : '这一幕还没有瞬间'));
      if (!ro && !editing) {
        list.append(block('li', 'm-ol-act-foot',
          btn('＋ 记一笔到此幕', () => {
            enterEditMode();
            insert('beat', act.id);
          }, 'm-ol-mini-btn'),
          btn('＋ 新的一场', () => {
            enterEditMode();
            insert('scene', act.id);
          }, 'm-ol-mini-btn')));
      }
      host.append(block('section', 'm-ol-act' + (open ? ' open' : ''), head, list));
    });
    if (!acts.length) host.append(globalThis.TidetraceCards?.mail
      ? globalThis.TidetraceCards.mail({empty: true, icon: 'book', title: '还没有幕', body: '点下方「＋ 新的一幕」，为人生故事翻开第一页。', cls: 'm-ol-empty'})
      : p('还没有幕。', 'm-ol-empty'));
    const isManual = d.meta.rootSortMode === 'manual';
    const setSortMode = mode => {
      if (ro || d.meta.rootSortMode === mode) return;
      deskEdit(nextData => {
        nextData.meta.rootSortMode = mode;
        for (const a of nextData.acts) a.sortMode = mode;
        for (const s of nextData.scenes) s.sortMode = mode;
      }, {structural: true, label: mode === 'manual' ? '切换大纲为手排' : '切换大纲为按时间排序'});
      render(true);
      toast(mode === 'manual' ? '已切为手排 · 点「调序」可自由拖动幕与瞬间' : '已切为按时间自动排序');
    };
    const sortSwitch = !ro ? block('div', 'm-ol-sort',
      ...[['date', '按时间'], ['manual', '手排']].map(([mode, label]) => {
        const b = next('button', 'm-ol-sort-btn' + (d.meta.rootSortMode === mode ? ' on' : ''), label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(d.meta.rootSortMode === mode));
        b.addEventListener('click', () => setSortMode(mode));
        return b;
      })) : null;
    if (sortSwitch) {
      sortSwitch.setAttribute('role', 'group');
      sortSwitch.setAttribute('aria-label', '大纲排序方式');
    }
    const mFilterBtn = btn(filterOpen ? '收起筛选' : (filtering() ? '筛选中 ▾' : '筛选'), () => { filterOpen = !filterOpen; render(true); }, 'm-ol-tool-btn' + (filtering() ? ' on' : ''));
    const mUndoBtn = !ro && deskUndo.length > 0 ? btn('撤销', undoDesk, 'm-ol-tool-btn') : null;
    const head = block('header', 'm-ol-head',
      block('div', 'm-ol-toprow', p('02 事件 · 大纲', 'm-ol-kick'), block('div', 'm-ol-tools', mUndoBtn, mFilterBtn, sortSwitch)),
      h('大纲', 1),
      block('span', 'm-ol-sub', next('i', 'num', String(acts.length)), ' 幕 · ', next('i', 'num', String(d.beats.filter(b => b.actId).length)), ' 个瞬间'),
      filterOpen && filterPanel(),
      editing && p(isManual ? '手排已开启 · 轻点或按住右侧双线拖动即可自由调序' : '当前按时间排序 · 切到上方「手排」后可自由拖动同级顺序，或点「移到别的幕」跨幕移动', 'm-ol-hint'));
    const parts = [head, inbox, host];
    if (!ro && !editing) parts.push(btn('＋ 新的一幕', () => insert('act', 'root'), 'm-ol-new'));
    if (!editing) return parts;
    const selText = next('i', 'm-ob-sel');
    const hint = next('i', 'm-ob-hint', '轻点一行瞬间，在这里调整位置');
    const mk = (t, fn, cls) => { const b = next('button', cls, t); b.type = 'button'; b.addEventListener('click', fn); return b; };
    const pick = next('div', 'm-ob-pick');
    acts.forEach((act, i) => {
      const b = mk('', () => {
        const id = mobileOlSel;
        if (!id) return;
        mobileOlPick = false;
        mobileOlOpen.add(act.id);
        moveTo(id, act.id);
      }, 'm-ob-to');
      b.append(next('i', 'num', roman(i + 1)), L.label(act));
      b.dataset.act = act.id;
      pick.append(b);
    });
    const pickBtn = mk('移到别的幕', () => { mobileOlPick = !mobileOlPick; paintSel(); }, 'mv m-ob-pickbtn');
    const bar = block('div', 'm-ol-bar', block('span', 'm-ob-t', hint, selText),
      block('div', 'm-ob-acts',
        mk('上移', () => { const it = L.node(model(), mobileOlSel); if (it) shiftNode(it, -1); }, 'mv'),
        mk('下移', () => { const it = L.node(model(), mobileOlSel); if (it) shiftNode(it, 1); }, 'mv'),
        pickBtn,
        mk('完成', () => { mobileOutlineEdit = false; mobileOlSel = ''; mobileOlPick = false; render(true); }, 'm-ob-ok')),
      pick);
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', '调序操作');
    function paintSel() {
      const it = mobileOlSel && L.node(model(), mobileOlSel);
      const isBeat = it && L.kind(it) === 'beat';
      for (const row of host.querySelectorAll('.m-ol-row')) row.classList.toggle('sel', row.dataset.id === mobileOlSel);
      bar.classList.toggle('has-sel', !!it);
      bar.classList.toggle('picking', !!(mobileOlPick && isBeat));
      pickBtn.disabled = !isBeat;
      selText.textContent = it ? '已选「' + L.label(it) + '」' : '';
      for (const b of pick.children) b.classList.toggle('cur', !!isBeat && b.dataset.act === it.actId);
    }
    paintSel();
    M?.bindOutlineDrag(host, {
      isEditMode: () => mobileOutlineEdit,
      onReorder: (dragId, targetId, mode) => {
        const dragged = L.node(model(), dragId), target = L.node(model(), targetId);
        if (dragged && target && L.kind(dragged) !== 'act' && L.kind(target) === 'act') applyDrop(dragId, targetId, 'into');
        else applyDrop(dragId, targetId, mode);
      }
    });
    return [...parts, bar];
  }
  function deskView() {
    const d = model(), ro = readonly();
    if (seededFor !== expanded) { seededFor = expanded; for (const a of d.acts) expanded.add(a.id); }
    if (selected !== 'inbox' && !L.node(d, selected)) selected = 'inbox';
    const z = zoom && L.node(d, zoom);
    if (!z || L.kind(z) === 'beat') zoom = '';
    const item = selected === 'inbox' ? null : L.node(d, selected);
    if (item) for (const id of [item.actId, item.sceneId]) if (id && L.kind(item) !== 'act') expanded.add(id);
    const kind = item ? L.kind(item) : 'inbox';
    const mOutline = isMobileView() && mobileDeskTab === 'outline' && !(mobileDeskEditing && item);
    let tree;
    if (mOutline) {
      tree = block('section', 'desk-tree m-ol' + (mobileOutlineEdit && !ro ? ' editing' : ''), ...mobileOutline(ro));
    } else if (isMobileView()) {
      treeHost = null;
      tree = block('section', 'desk-tree');
      tree.hidden = true;
    } else {
      const oldBar = treeHost?.isConnected && treeHost.querySelector('.ol-bar.on');
      const bar = next('div', 'ol-bar');
      bar.setAttribute('aria-hidden', 'true');
      if (oldBar) {
        bar.style.transform = oldBar.style.transform;
        bar.classList.add('on');
      }
      treeHost = next('div', 'tree-rows');
      treeHost.setAttribute('role', 'tree');
      treeHost.setAttribute('aria-label', '大纲');
      treeHost.tabIndex = 0;
      treeHost.dataset.key = 'tree';
      treeHost.dataset.scroll = 'tree';
      treeHost.addEventListener('keydown', treeKey);
      treeHost.append(bar, block('div', 'tree-items', ...treeContent()));
      if (isMobileView() && !ro) {
        M?.bindOutlineDrag(treeHost, {
          isEditMode: () => mobileOutlineEdit,
          onReorder: (draggedId, targetId, mode) => applyDrop(draggedId, targetId, mode)
        });
      }
      const mountedTree = treeHost;
      const paintBar = () => {
        if (mountedTree.isConnected) paintOutlineBar(mountedTree, true);
      };
      requestAnimationFrame(() => { if (oldBar) requestAnimationFrame(paintBar); else paintBar(); });
      tree = block('section', 'desk-tree',
        block('div', 'tree-head', next('h4', '', '大纲'),
          btn(filterOpen ? '收起筛选' : (filtering() ? '筛选中 ▾' : '筛选 ▾'), () => { filterOpen = !filterOpen; render(); }, 'tiny')),
        filterOpen && filterPanel(), treeHost,
        !ro && btn('＋ 新的一幕', () => insert('act', 'root'), 'tree-new'));
    }
    tree.id = 'desk-outline';
    const fields = kind === 'beat' ? beatFields(item, ro) : null;
    const doc = block('section', 'desk-doc', kind === 'inbox' ? inboxDoc(ro) : kind === 'beat' ? beatDoc(item, ro, fields.doc) : groupDoc(item, ro));
    // 每个瞬间 / 幕 / 场 / 收件箱各记各的滚动位置，切到新文档从顶部开始。
    doc.dataset.scroll = 'doc:' + selected;
    if (kind === 'inbox' && !ro) doc.addEventListener('scroll', () => doc.querySelector('.pop:popover-open')?.hidePopover());
    const inspector = kind === 'inbox' ? inspectorPanel([group('收件箱', p('选中左边的一项，这里会显示它的位置、日期和来源。', 'muted')),
      group('快捷键', p('↑↓ 选择 · Alt+PgUp/PgDn 跨焦点切换 · F2 进正文 · Esc 回大纲 · Ctrl+Shift+F 专注 · Ctrl+Z 撤销 · Ctrl+S 保存', 'muted'))]) :
      kind === 'beat' ? beatInspector(item, ro, fields.inspector) : groupInspector(item, ro);
    if (kind === 'beat') {
      const areas = [...doc.querySelectorAll('.story-text')];
      const count = inspector.querySelector('[data-story-count]');
      doc.querySelector('.story').addEventListener('input', () => {
        count.textContent = storyWordCount(areas.map(area => area.value));
      });
    }
    inspector.id = 'desk-inspector';
    const inspectorScroll = inspector.querySelector('[data-scroll]');
    if (inspectorScroll) inspectorScroll.dataset.scroll = 'insp:' + kind;
    const saveButton = btn('保存', save, 'primary', 'Ctrl+S');
    saveButton.dataset.saveButton = '';
    const discard = !ro && store !== browser && btn('丢弃修改', discardDesk, 'subtle');
    if (discard) discard.dataset.discardButton = '';
    const statusLink = link('', 'archive', 'status-link');
    statusLink.append(status());
    function togglePanel(label, name, controls) {
      const toggle = btn(label, () => {
        const open = toggle.getAttribute('aria-pressed') === 'true';
        const pref = deskPanelPref(name);
        if (open) hiddenDeskPanels.add(pref); else hiddenDeskPanels.delete(pref);
        writePref(deskPanelKey, [...hiddenDeskPanels].join('|'));
        syncDeskPanels(page);
        if (!open && deskPanelNarrow(name)) {
          page.querySelector('#' + controls)?.querySelector('[data-key="tree"], .isec-h')?.focus({preventScroll: true});
        }
      }, 'tiny desk-toggle');
      toggle.dataset.panel = name;
      toggle.dataset.key = 'toggle-' + name;
      toggle.setAttribute('aria-controls', controls);
      return toggle;
    }
    const outlineToggle = togglePanel('大纲', 'outline', tree.id);
    const inspectorToggle = togglePanel('笺注', 'insp', inspector.id);
    const zenToggle = btn(deskZen ? '退出专注' : '专注', () => toggleDeskZen(), 'tiny desk-zen-btn', '专注写作 · Ctrl+Shift+F');
    zenToggle.setAttribute('aria-pressed', String(deskZen));
    const demoStrip = mobileDemoStrip();
    const mTop = mobileTopBar('desk', {
      deskItem: item,
      onDeskBack: () => {
        mobileInspOpen = false;
        while (mobileDeskStack.length) {
          const prevId = mobileDeskStack.pop();
          if (L.node(model(), prevId)) {
            mobileDeskEditing = true;
            go(deskPath(prevId, zoom), {replace: true});
            return;
          }
        }
        mobileDeskEditing = false;
        M?.popLayer('desk-edit');
        if (mobileDeskTab === 'inbox') {
          selected = 'inbox';
          go(deskPath('inbox', ''), {replace: true});
          return;
        }
        render(true);
      },
      onToggleInsp: () => {
        mobileInspOpen = !mobileInspOpen;
        page.dataset.mInsp = mobileInspOpen ? 'open' : 'closed';
        const btnEl = page.querySelector('.m-topbar .m-insp-btn');
        if (btnEl) btnEl.textContent = mobileInspOpen ? '收起' : '归属与笺注';
      }
    });
    const page = block('div', 'desk' + (deskZen ? ' zen' : '') + (demoStrip ? ' has-demo-strip' : ''),
      nav('desk'),
      mTop,
      demoStrip,
      block('header', 'desk-top', link('← 时间线', '', 'back'), crumbs(item),
        block('div', 'desk-actions', data?.meta.fictional && !ro && btn('进入我的时间线', () => newArchive(), 'demo-enter-btn', '新建空白档案，开启属于你的时间线'), statusLink, !ro && btn('记一笔', () => openCapture(), 'tiny', '记一笔 · N'),
          !ro && btn('讲一段', openAgent, 'subtle'),
          discard, saveButton, outlineToggle, inspectorToggle, zenToggle)),
      block('div', 'desk-body', ...banners(), block('div', 'desk-cols', tree, doc, inspector)),
      mobileTabBar('desk', L.children(d, 'inbox').length));
    page.dataset.mDesk = mobileDeskEditing && item ? 'edit' : mobileDeskTab;
    if (mOutline && mobileOutlineEdit && !ro) page.classList.add('m-ol-edit');
    page.dataset.mInsp = mobileInspOpen ? 'open' : 'closed';
    syncDeskPanels(page);
    return page;
  }
  function toggleDeskZen() {
    const desk = app.querySelector('.desk');
    if (!desk) return;
    deskZen = !deskZen;
    desk.classList.toggle('zen', deskZen);
    const zBtn = desk.querySelector('.desk-zen-btn');
    if (zBtn) {
      zBtn.textContent = deskZen ? '退出专注' : '专注';
      zBtn.setAttribute('aria-pressed', String(deskZen));
    }
    toast(deskZen ? '专注写作模式 · 再按 Ctrl+Shift+F 恢复' : '已退出专注模式');
  }

  // ───────────── 档案：导出、导入、迁移、历史 ─────────────
  function counts(d) {
    const media = d.beats.flatMap(b => b.media);
    return {acts: d.acts.length, scenes: d.scenes.length, beats: d.beats.length, persons: d.persons.length,
      photos: media.filter(m => m.kind === 'photo').length, attachments: media.filter(m => m.kind !== 'photo').length,
      hidden: media.filter(m => !m.visible).length, links: d.beats.reduce((n, b) => n + b.people.length, 0),
      places: d.beats.filter(b => b.place).length, inbox: d.beats.filter(b => !b.actId).length};
  }
  const countLine = c => [c.acts + ' 幕', c.scenes + ' 场', c.beats + ' 个瞬间', c.persons + ' 人', c.photos + ' 张照片'].join(' · ');
  const exportKey = () => 'lifeline.lastExport.' + current.slotId;
  function exportZip(archive = model(), getBlob = mediaBlob, label = '') {
    return run(async () => {
      if (isMobileView()) {
        let est = 0;
        for (const hash of L.hashes(archive)) {
          const b = await getBlob(hash).catch(() => null);
          if (b?.size) est += b.size;
        }
        if (est > 150 * 1024 * 1024 && !confirm('当前档案媒体约 ' + Math.round(est / 1048576) + ' MB，手机端导出完整 ZIP 可能导致内存不足。建议在电脑端导出，仍要继续吗？')) return;
      }
      const blob = await P.pack(archive, getBlob);
      const day = new Date().toLocaleDateString('sv').replaceAll('-', '');
      download(blob, '汐迹-' + (archive.meta.title || '档案') + (label ? '-' + label : '') + '-' + day + '.zip');
      if (current && archive === model()) writePref(exportKey(), L.now());
      toast('已导出 · ' + countLine(counts(archive)));
      if (current) render();
    });
  }
  function guardSwitch() {
    if (!current) return true;
    try { blockSwitch(); return true; } catch (e) { toast(reason(e), true); return false; }
  }
  function commitSlot(archive, blobs, action) {
    return run(async () => {
      if (current) blockSwitch();
      const target = rememberedFolder || !store ? browser : store;
      const base = target === store && current ? current : await target.load();
      const saved = await persist(target, base, archive, blobs, operation(action, {newSlot: true}));
      if (rememberedFolder) { await S.setKV(db, folderPref, null); rememberedFolder = null; }
      store = target;
      fatal = '';
      adopt(saved);
      announce();
      closeOverlay();
      go();
      toast(action + '完成 · 原来的档案保留着，可在「档案」页切回');
    }, {write: true});
  }
  function confirmSwitch(title, incoming, blobs, notes, {action, blocked = []}) {
    const mine = current ? counts(model()) : null, theirs = counts(incoming);
    const accept = btn('切换到这份', () => commitSlot(incoming, blobs, action), 'primary');
    accept.disabled = blocked.length > 0 || readonly();
    openPanel(title, block('div', 'dialog-content form-stack',
      p('「' + (incoming.meta.title || '未命名档案') + '」'),
      p('导入的档案：' + countLine(theirs) + ' · ' + theirs.hidden + ' 个隐藏媒体 · ' + theirs.links + ' 处人物关联'),
      mine && p('当前档案：' + countLine(mine), 'muted'),
      p('导入不做合并。它会成为一份独立档案，当前档案原样保留，之后可在「档案」页切回。', 'muted'),
      blocked.length > 0 && block('div', 'banner error column', next('strong', '', '核对不一致，不能切换'), ...blocked.map(x => p(x))),
      notes.length > 0 && block('details', 'report', next('summary', '', notes.length + ' 条说明'), ...notes.map(x => p(x, 'muted'))),
      block('div', 'actions end', btn('取消', closeOverlay, 'subtle'), accept)));
  }
  function importPicker() {
    if (!guardSwitch()) return;
    const input = fileInput(false, '.zip,application/zip');
    input.addEventListener('change', () => { const file = input.files[0]; if (file) importZip(file); });
    input.click();
  }
  function importZip(file) {
    return run(async () => {
      let unpacked;
      try { unpacked = await P.unpack(file); }
      catch (e) { throw new Error('这个文件打不开，或不是有效的汐迹档案包（' + reason(e) + '）。当前档案没有变动。'); }
      confirmSwitch('导入档案包', unpacked.data, unpacked.blobs, unpacked.fixes, {action: '导入 ZIP'});
    });
  }
  function legacyFigures(old) {
    const shownRow = row => typeof row === 'string' || (row.visible === undefined ? row.hidden !== true : row.visible === true && row.hidden !== true);
    const rows = old.events.flatMap(e => ['photos', 'attachments'].flatMap(k => Array.isArray(e[k]) ? e[k].filter(Boolean) : []));
    return {beats: old.events.length, places: old.events.filter(e => typeof e.place === 'string' && e.place).length,
      hidden: rows.filter(row => !shownRow(row)).length, media: rows.length,
      links: old.events.reduce((n, e) => n + (Array.isArray(e.people) ? new Set(e.people).size : 0), 0)};
  }
  function compareLegacy(old, migrated) {
    const a = legacyFigures(old), c = counts(migrated);
    const b = {beats: c.beats, places: c.places, hidden: c.hidden, media: c.photos + c.attachments, links: c.links};
    const names = {beats: '瞬间数', places: '带地点的瞬间', hidden: '隐藏的照片/附件', media: '照片与附件', links: '人物关联'};
    return Object.keys(names).filter(k => a[k] !== b[k]).map(k => names[k] + '：旧版 ' + a[k] + '，迁移后 ' + b[k]);
  }
  function migratePicker() {
    if (!guardSwitch()) return;
    const input = fileInput(true);
    input.webkitdirectory = true;
    input.addEventListener('change', () => migrateFolder([...input.files]));
    input.click();
  }
  function migrateFolder(files) {
    return run(async () => {
      L.assert(files.length, '没有选中文件');
      const rel = f => (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
      const byPath = new Map(files.map(f => [rel(f), f]));
      const source = byPath.get('data.js');
      L.assert(source, '这个文件夹里没有 data.js。请选择 v0.6.0 的根目录。');
      const text = await source.text();
      const old = P.parseLegacy(text);
      const result = await P.migrate(text, async path => byPath.get(path) || null);
      confirmSwitch('迁移 v0.6.0 档案', result.data, result.blobs, result.report,
        {action: '迁移 v0.6.0', blocked: compareLegacy(old, result.data)});
    });
  }
  function switchBack() {
    return run(async () => {
      blockSwitch();
      L.assert(current.previous, '没有可切回的档案');
      const prior = await store.generation(current.previous);
      const saved = await persist(store, current, prior.archive, new Map(),
        operation('切回之前的档案', {slotId: prior.slotId, previous: current.id}));
      adopt(saved);
      announce();
      go('archive');
      toast('已切回「' + saved.archive.meta.title + '」');
    }, {write: true});
  }
  function restoreVersion(id) {
    return run(async () => {
      blockSwitch();
      const g = await store.generation(id);
      const saved = await persist(store, current, g.archive, new Map(), operation('恢复到版本 #' + g.seq,
        {slotId: g.slotId, previous: g.slotId !== current.slotId ? current.id : undefined}));
      adopt(saved);
      announce();
      go('archive');
      toast('已恢复到 ' + timeText(g.at) + ' 的版本，之后的版本仍在历史里');
    }, {write: true});
  }
  function rescueRestore(id) {
    return run(async () => {
      const g = await browser.generation(id);
      const all = await browser.history();
      const head = await S.readKV(db, 'head');
      const seq = Math.max(0, ...all.map(x => Number.isSafeInteger(x?.seq) ? x.seq : 0));
      const rev = Math.max(0, ...all.map(x => Number.isSafeInteger(x?.archive?.rev) ? x.archive.rev : 0));
      const base = {id: head || null, seq, slotId: g.slotId, previous: null, archive: {rev}};
      const saved = await persist(browser, head ? base : null, g.archive, new Map(),
        operation('救援恢复', {newSlot: true, previous: g.id}));
      store = browser;
      fatal = '';
      adopt(saved);
      announce();
      go();
      toast('已从历史版本恢复');
    }, {write: true});
  }
  async function loadHistory(target, host, rescue, compact = false) {
    try {
      const entries = (await target.history()).slice(0, compact ? 3 : 80);
      if (!host.isConnected) return;
      host.replaceChildren(entries.length ? block('ol', 'hist', ...entries.map(e => historyRow(target, e, rescue, compact))) :
        p('保存过一次之后，这里会出现历史版本。', 'muted'));
    } catch (e) {
      host.replaceChildren(errorBanner('历史版本读不出来：' + reason(e)));
    }
  }
  function historyRow(target, entry, rescue, compact) {
    let c = null;
    try { if (!compact && entry?.archive) c = counts(entry.archive); } catch { c = null; }
    const isCurrent = current?.id === entry?.id;
    const info = block('div', 'history-info',
      next('strong', '', entry?.action || '未知操作'),
      next('span', 'muted', (entry?.at ? timeText(entry.at) : '时间未知') + (c ? ' · ' + countLine(c) : '')),
      isCurrent && badge('当前'), current && entry?.slotId && entry.slotId !== current.slotId && badge('另一份档案'));
    const node = next('i', 'hnode');
    node.setAttribute('aria-hidden', 'true');
    const row = block('li', 'history-row' + (isCurrent ? ' current' : ''), node, next('span', 'hv num', '#' + (entry?.seq ?? '?')), info);
    if (compact) return row;
    const actions = block('div', 'actions history-actions',
      btn('导出这一版', async () => {
        const g = await run(() => target.generation(entry.id));
        if (g) exportZip(g.archive, hash => target.getBlob(hash), '版本' + g.seq);
      }, 'subtle'));
    if (!isCurrent && !rescue && !readonly()) actions.append(btn('恢复到这一版', () => restoreVersion(entry.id), 'subtle'));
    if (rescue && releaseOwner) actions.append(btn('恢复为当前档案', () => rescueRestore(entry.id), 'primary'));
    row.append(actions);
    return row;
  }
  function historyPage() {
    const host = block('div', 'history-list', p('正在读取历史版本…', 'muted'));
    loadHistory(store, host, false);
    return block('article', 'reading ar-card', link('‹ 档案', 'archive', 'more'), p('档案 · 救援与备份', 'eyebrow'), h('历史版本', 1),
      p('每次保存都会留下一个完整版本，照片只增不删。恢复会把所选版本作为新的一次保存，之后的版本不会被抹掉。', 'lead'),
      current.problem && p('当前打开的是较早的完好快照，只能查看和导出。请先复制整个档案文件夹，再处理受损的提交。', 'banner error'),
      p('历史版本和档案存放在同一个位置。整个文件夹被删、或浏览器站点数据被清除时，它们会一起消失。只有导出的 ZIP 才算独立备份。', 'muted'),
      host);
  }
  function rescuePage() {
    const host = block('div', 'history-list', p('正在读取…', 'muted'));
    loadHistory(browser, host, true);
    return block('main', 'welcome', block('div', 'welcome-wrap wide ar-card',
      brandMark(), p('救援', 'eyebrow'), h('档案读不出来', 1),
      fatal && errorBanner(fatal),
      p('下面是这个浏览器里保存过的版本。挑一份能读的恢复为当前档案，或者先把它导出。恢复不会删除任何已有版本。', 'muted'),
      host, block('div', 'actions', releaseOwner && btn('导入 ZIP 备份', importPicker, 'subtle'), link('返回', '', 'button subtle'))));
  }
  function preferenceSwitch(label, checked, update) {
    const control = btn('', update, 'switch');
    control.setAttribute('role', 'switch');
    control.setAttribute('aria-checked', String(checked));
    const track = next('i');
    track.setAttribute('aria-hidden', 'true');
    control.append(track, label);
    return control;
  }
  function selfProfile(d = model()) {
    const s = d?.meta?.self;
    return {
      name: typeof s?.name === 'string' ? s.name : '',
      bio: typeof s?.bio === 'string' ? s.bio : '',
      birthday: typeof s?.birthday === 'string' ? s.birthday : '',
      avatar: s?.avatar ? L.copy(s.avatar) : null
    };
  }
  function openSelfEditor() {
    if (readonly()) return;
    const record = selfProfile();
    const uploaded = new Map();
    const load = hash => uploaded.has(hash) ? Promise.resolve(uploaded.get(hash)) : mediaBlob(hash);
    const avatarFile = fileInput(false, 'image/*');
    avatarFile.hidden = true;
    const avatarWrap = next('div', 'self-ed-av');
    const avatarStatus = p('', 'muted sm');
    const removeBtn = btn('移除头像', () => {
      record.avatar = null;
      uploaded.clear();
      paintAvatar();
    }, 'subtle tiny');
    function paintAvatar() {
      const face = avatar({name: record.name.trim() || '我', avatar: record.avatar}, 'self-av-lg', load);
      avatarWrap.replaceChildren(face);
      removeBtn.hidden = !record.avatar;
      avatarStatus.textContent = record.avatar ? '已设置头像' : '未设置头像，将用首字印记展示';
    }
    avatarFile.addEventListener('change', async () => {
      const file = avatarFile.files?.[0];
      avatarFile.value = '';
      if (!file || busy) return;
      avatarStatus.textContent = '正在处理照片…';
      try {
        const {ref, blobs} = await P.processFile(file, 'photo');
        record.avatar = ref;
        uploaded.clear();
        for (const [h, blob] of blobs) uploaded.set(h, blob);
        paintAvatar();
      } catch (e) {
        avatarStatus.textContent = '照片处理失败：' + reason(e);
      }
    });
    paintAvatar();
    const nameField = field('我的名字 / 称呼', record.name, v => { record.name = v; paintAvatar(); }, {maxLength: 40, placeholder: '例如：苏屿 / 我自己'});
    const birthField = field('生日（选填）', record.birthday, v => { record.birthday = v; }, {maxLength: 30, placeholder: '例如：1992-05-14 或 5月14日'});
    const bioField = field('一句话介绍自己（选填）', record.bio, v => { record.bio = v; }, {area: true, rows: 3, maxLength: 240, placeholder: '写一句给未来回看时的自己…'});
    const saveSelf = () => {
      for (const [h, blob] of uploaded) stagedBlobs.set(h, blob);
      deskEdit(d => {
        d.meta.self = {
          name: record.name.trim(),
          bio: record.bio.trim(),
          birthday: record.birthday.trim(),
          avatar: record.avatar ? L.copy(record.avatar) : null
        };
      }, {structural: true, label: '更新「我自己」资料'});
      closeOverlay();
      render(true);
      toast('已更新我的资料');
    };
    const body = block('div', 'dialog-content self-editor',
      block('div', 'self-ed-head',
        avatarWrap,
        block('div', 'self-ed-av-acts',
          block('div', 'actions', btn('选择头像', () => avatarFile.click(), 'subtle tiny'), removeBtn),
          avatarStatus)),
      nameField, birthField, bioField,
      p('这份资料属于档案主人本人，只显示在「06 档案」与「04 星图」角落常明星，不会出现在人物名录或事件人物标签里。', 'muted sm'),
      block('div', 'actions self-ed-foot', btn('取消', closeOverlay, 'subtle'), btn('保存资料', saveSelf, 'primary')),
      avatarFile);
    openPanel('我的资料（我自己）', body, {cls: 'self-dialog', onSave: saveSelf});
  }
  function archivePage() {
    const d = model(), c = counts(d), ro = readonly();
    const last = readPref(exportKey());
    const videos = d.beats.reduce((total, beat) => total + beat.media.filter(isVideo).length, 0);
    const where = store === browser ? '此浏览器 · ' + (location.protocol === 'file:' ? '本地文件页面' : location.origin) + ' 的 IndexedDB' :
      '文件夹「' + store.root.name + '」';
    const saveButton = btn('保存', save, 'primary', 'Ctrl+S');
    saveButton.dataset.saveButton = '';
    const fact = (k, v) => [next('dt', '', k), next('dd', '', v)];
    const savedPulse = next('i', 'pulse');
    savedPulse.setAttribute('aria-hidden', 'true');
    const saved = block('dd', 'ar-saved', savedPulse, timeText(current.at) + ' · ' + current.action);
    const statEls = [];
    const stat = (label, ...values) => block('div', 'ar-stat', h(label, 2),
      block('div', 'ar-values', ...values.map(([n, unit]) => {
        const numEl = next('b', 'num', n);
        if (typeof n === 'number' && n > 0) statEls.push([numEl, n]);
        return block('span', '', numEl, next('span', '', unit));
      })));
    const canFolder = !isMobileView() && typeof window.showDirectoryPicker === 'function';
    const storage = [canFolder && btn('选择档案文件夹', selectFolder, 'subtle'),
      store !== browser && btn('改用浏览器里的档案', selectBrowser, 'subtle'),
      btn('新建空白档案', () => newArchive(), 'subtle'), btn('打开虚构示例', () => newArchive(true), 'subtle')].filter(Boolean);
    for (const b of storage) b.disabled = ro;
    const history = block('div', 'history-list', p('正在读取历史版本…', 'muted'));
    loadHistory(store, history, false, true);
    const reduce = choiceGroup('减弱动效', 'seg xs', [['system', '跟随系统'], ['on', '开'], ['off', '关']],
      reducedMotionPref, value => { writePref(reducedMotionKey, value); render(); });
    const skyTransition = readPref(skyTransitionKey) !== 'off';
    const appearance = block('div', 'ar-pref ar-appearance', h('外观', 3),
      choiceGroup('外观', 'seg theme-choices', Object.entries(themes).map(([key, {name, note}]) => [key, name, note]),
        document.documentElement.dataset.theme, key => {
          writePref(themeKey, key);
          applyTheme(key);
        }));
    const warnTri = next('span', 'ar-warning', '!');
    warnTri.setAttribute('aria-hidden', 'true');
    const page = block('div', 'archive-page',
      block('header', 'page-head', p('06 档案', 'eyebrow'), h(d.meta.title || '我的人生档案', 1), p(where, 'muted')),
      block('div', 'ar-stats',
        stat('幕与场', [c.acts, '幕'], [c.scenes, '场']), stat('瞬间', [c.beats, '个'], [c.inbox, '待归位']),
        stat('人物', [c.persons, '位']), stat('照片与视频', [c.photos, '张照片'], [videos, '段视频'])),
      !last && block('div', 'ar-alert',
        warnTri, block('div', '', next('strong', '', '这份档案还没有导出过。'),
          p(store === browser ? '清理浏览器的站点数据会一起清掉这份档案。可以导出一份 ZIP 存到别处。' :
            '导出一份 ZIP 存到别处，可以在原档案文件夹遗失时恢复。', 'muted')),
        btn('现在导出 ZIP', () => exportZip(), 'primary')),
      block('div', 'ar-grid',
      (() => {
        const s = selfProfile(d);
        const displayName = s.name.trim() || '我自己';
        const selfAv = avatar({name: displayName, avatar: s.avatar}, 'ar-self-av');
        return block('section', 'panel ar-card ar-self-card',
          block('div', 'ar-self-top',
            selfAv,
            block('div', 'ar-self-id',
              next('span', 'ar-self-tag', '档案主人 · 角落常明星'),
              h(displayName, 2),
              p(s.bio.trim() || '记在这里的每一个瞬间，都有我的参与。', 'muted'),
              s.birthday && p('生日 · ' + s.birthday, 'muted sm'))),
          block('div', 'actions',
            !ro && btn('编辑我的资料', openSelfEditor, 'primary'),
            link('在星图里看我 →', 'starmap', 'button subtle')),
          p('不出现在人物名录与事件标签里；在「04 星图」角落常明，选中后以星网连起所有同行者。', 'muted'));
      })(),
      block('section', 'panel ar-card', h('状态', 2),
        block('dl', 'facts', ...fact('存放位置', where), next('dt', '', '最近保存'), saved,
          ...fact('版本', '#' + current.seq), ...fact('上次导出', last ? timeText(last) : '从未导出'),
          ...fact('保存方式', store === browser ? '事件页的改动会自动保存' : '事件页的改动先留在内存，按 Ctrl+S 或「保存」写入文件夹')),
        !ro && keyed(field('档案名', d.meta.title, v => { if (v.trim()) deskEdit(x => { x.meta.title = v.trim(); }); }, {maxLength: 120}), 'meta-title'),
        !ro && store !== browser && block('div', 'actions', saveButton)),
      block('section', 'panel ar-card', h('备份与导入', 2),
        block('div', 'actions',
          btn('导出 ZIP 备份', () => exportZip(), 'primary'),
          !ro && btn('导入 ZIP 备份', importPicker, 'subtle'),
          // 旧版迁移入口暂从界面隐藏；migratePicker / migrateFolder / P.migrate 保留作未来版本数据同步预留口
          !ro && current.previous && btn('切回上一份档案', switchBack, 'subtle', '导入或新建之前打开的那份档案')),
        p('ZIP 里有 archive.json、manifest.json，以及全部照片原件、展示副本和附件（含视频）。草稿不进 ZIP。', 'muted'),
        p('导入不做合并：它会成为一份独立档案，当前档案原样保留，可以随时切回。', 'muted')),
      block('section', 'panel ar-card', h('历史版本', 2), history,
        link('查看全部历史版本', 'archive/backups', 'button subtle')),
      block('section', 'panel ar-card', h('偏好与外观', 2),
        keyed(preferenceSwitch(isMobileView() ? '隐藏所有照片' : block('span', '', '隐藏所有照片 ', next('kbd', '', 'P')), privacy, togglePrivacy), 'archive-photo-privacy'),
        block('div', 'ar-pref', h('减弱动效', 3), reduce),
        keyed(preferenceSwitch('切页时天色渐变', skyTransition, () => {
          writePref(skyTransitionKey, skyTransition ? 'off' : 'on');
          render();
        }), 'archive-sky-transition'),
        tideBot && keyed(preferenceSwitch('竹蜻蜓安静模式（关闭主动情绪气泡）', tideBot.isQuiet(), () => {
          tideBot.setQuiet(!tideBot.isQuiet(), true);
        }), 'archive-bot-quiet'),
        p('减弱动效后，天色瞬切、粒子与视频预览停止，抽屉无回弹。', 'muted'), appearance),
      block('section', 'panel ar-card', h('存储位置', 2),
        p(location.protocol === 'file:' ? '双击打开的页面只能用浏览器内档案。要用档案文件夹，请双击「启动 汐迹.bat」。' :
          '文件夹档案：每次保存写一个完整快照到你选的文件夹。浏览器档案：存在这个浏览器的站点数据里。', 'muted'),
        block('div', 'actions', ...storage),
        p('重新打开虚构示例会用当前素材创建一份独立档案，历史版本中仍可找回旧示例。', 'muted')),
      block('section', 'panel ar-card', h('Agent 整理', 2),
        p(agentSettings ? '已在本页内存配置：' + new URL(agentSettings.endpoint).host + ' · ' + agentSettings.model :
          '未配置。密钥只保存在本页内存里，刷新即清除。', 'muted'),
        link('Agent 设置', 'archive/agent', 'button subtle')),
      repairNotes.length > 0 && block('section', 'panel ar-card', h('已在内存修复', 2), ...repairNotes.map(x => p(x, 'muted')))));
    // P2-14：首次进入档案页对统计数字做 600ms 计数动画。
    if (!isReduced() && statEls.length && !archiveCountedSlots.has(current.slotId)) {
      archiveCountedSlots.add(current.slotId);
      mountVisual = () => {
        let raf = 0;
        const t0 = performance.now();
        for (const [el] of statEls) el.textContent = '0';
        const step = now => {
          const k = clamp((now - t0) / 600, 0, 1);
          const ease = 1 - (1 - k) ** 3;
          for (const [el, target] of statEls) el.textContent = String(Math.round(target * ease));
          if (k < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return {close() { cancelAnimationFrame(raf); }};
      };
    }
    return page;
  }

  // ───────────── Agent：讲一段与草稿 ─────────────
  function agentPage() {
    let endpoint = agentSettings?.endpoint || readPref('lifeline.agent.endpoint');
    let modelName = agentSettings?.model || readPref('lifeline.agent.model');
    let key = '';
    return block('article', 'reading ar-card', link('‹ 档案', 'archive', 'more'), p('档案', 'eyebrow'), h('Agent 设置', 1),
      p('讲一段时，原话会先作为一个瞬间存进收件箱，再发给你配置的 Chat Completions 接口整理成草稿。草稿只在本页内存里，确认后才写进档案。', 'lead'),
      block('div', 'panel form-stack',
        field('接口地址', endpoint, v => { endpoint = v; }, {placeholder: 'https://…/v1/chat/completions', autocomplete: 'off'}),
        field('模型', modelName, v => { modelName = v; }, {autocomplete: 'off'}),
        field('API 密钥', '', v => { key = v; }, {type: 'password', autocomplete: 'off',
          placeholder: agentSettings ? '已在内存中，留空则沿用' : '只存在本页内存'}),
        p('密钥不写入档案、不写入浏览器存储，刷新或关闭页面即清除。接口地址和模型名会记在本机。', 'muted'),
        block('div', 'actions',
          btn('使用这些设置', () => {
            try {
              agentSettings = A.config(endpoint, modelName, key || agentSettings?.key || '');
              writePref('lifeline.agent.endpoint', agentSettings.endpoint);
              writePref('lifeline.agent.model', agentSettings.model);
              toast('已设置，本页关闭后密钥即清除');
              render();
            } catch (e) { toast(reason(e), true); }
          }, 'primary'),
          agentSettings && btn('清除密钥', () => { agentSettings = null; render(); toast('密钥已从内存清除'); }, 'subtle'))));
  }
  function openAgent() {
    if (readonly()) return;
    let text = '';
    const setup = link('去设置', 'archive/agent', 'button subtle');
    setup.addEventListener('click', closeOverlay);
    const hint = next('span', 'hint');
    hint.setAttribute('role', 'status');
    const guard = unsavedGuard(() => !!text.trim(), hint, isMobileView() ? '点击下方保存原话' : 'Ctrl+S 只存原话 · Esc 关闭');
    const keepRaw = () => text.trim() ? submitCapture(null, 'agent', text) : toast('先讲一段', true);
    const dialog = openPanel('讲一段', block('div', 'dialog-content form-stack',
      !agentSettings && block('div', 'banner row', '还没有配置整理接口。可以先只存原话。', setup),
      field('想到哪说到哪', '', v => { text = v; guard.reset(); }, {area: true, rows: 8, placeholder: '原话会先存进收件箱，整理稿要你确认后才写进档案。'}),
      block('div', 'actions end', hint,
        btn('只存原话', keepRaw, 'subtle'),
        btn('整理', () => tellStory(text), 'primary'))),
    {onRequestClose: target => { if (guard.allow(target)) target.close(); }, onSave: keepRaw});
    dialog.querySelector('textarea')?.focus();
  }
  async function tellStory(text) {
    if (!text.trim()) { toast('先讲一段', true); return; }
    if (!agentSettings) { toast('请先在 Agent 设置里填写接口和密钥，或点「只存原话」', true); return; }
    const id = await submitCapture(null, 'agent', text);
    if (!id) return;
    requestDraft(id, text);
    go('draft/' + id);
  }
  function requestDraft(id, text) {
    const settings = agentSettings;
    if (!settings) { toast('请先在 Agent 设置里填写接口和密钥', true); return; }
    localSuggestions.set(id, {status: 'requesting', text});
    A.suggest(settings, text)
      .then(result => localSuggestions.set(id, {status: 'ready', text, result, done: {}}))
      .catch(e => localSuggestions.set(id, {status: 'failed', text, error: reason(e)}))
      .finally(() => { if (['draft', 'desk'].includes(pathParts()[0])) render(); });
  }
  function draftCards(b, s, ro) {
    const r = s.result;
    const main = s.done.main ? block('div', 'draft-card done', p(s.done.main === 'skip' ? '已跳过整理稿' : '已采用整理稿', 'muted')) :
      block('section', 'draft-card',
        block('header', 'draft-head', next('span', 'tag accent', '事件草稿'), next('span', 'muted', '只放能指回原话的内容；可以先改一下再采用')),
        field('标题', s.title ?? r.title, v => { s.title = v; }, {maxLength: 160}),
        field('经过', s.happened ?? r.happened, v => { s.happened = v; }, {area: true, rows: 6}),
        !ro && block('div', 'actions',
          btn('采用', () => commitNow(d => {
            const x = findBeat(d, b.id);
            L.assert(x, '找不到这条瞬间');
            x.title = (s.title ?? r.title).trim().slice(0, 160) || x.title;
            x.story.happened = s.happened ?? r.happened;
            x.sourceText ||= s.text;
            x.updatedAt = L.now();
          }, '采用整理稿', () => { s.done.main = 'adopt'; }), 'primary'),
          btn('不要', () => { s.done.main = 'skip'; render(); }, 'subtle')));
    const inferences = r.inferences.map((text, i) => {
      const k = 'inference-' + i;
      if (s.done[k]) return block('div', 'draft-card done', p((s.done[k] === 'skip' ? '已跳过：' : '已写进' + s.done[k] + '：') + text, 'muted'));
      let dest = 'felt';
      return block('section', 'draft-card inference',
        block('header', 'draft-head', next('span', 'tag warn', '推断'), next('span', 'muted', '这是推断，原话里没有直接说')),
        p(text),
        !ro && block('div', 'actions',
          select('写进', [['felt', '当时'], ['later', '回看']], dest, v => { dest = v; }),
          btn('采用', () => commitNow(d => {
            const x = findBeat(d, b.id);
            L.assert(x, '找不到这条瞬间');
            x.story[dest] = [x.story[dest], text].filter(Boolean).join('\n');
            x.updatedAt = L.now();
          }, '采用一条推断', () => { s.done[k] = dest === 'felt' ? '「当时」' : '「回看」'; }), 'subtle'),
          btn('不要', () => { s.done[k] = 'skip'; render(); }, 'subtle')));
    });
    return block('div', 'draft-cards', main, ...inferences);
  }
  function draftPage(id) {
    const b = findBeat(model(), id);
    if (!b) return missing();
    const s = localSuggestions.get(id), ro = readonly(), source = b.sourceText || b.story.happened;
    const said = block('details', 'source-text', next('summary', '', '原话'), p(source));
    said.open = true;
    const retry = !ro && btn(agentSettings ? '重新整理' : '先去设置接口', () => {
      if (!agentSettings) { go('archive/agent'); return; }
      requestDraft(id, source);
      render();
    }, 'primary');
    let content;
    if (!s) content = emptyPanel('这条没有本机草稿', '草稿只保存在本页内存里，刷新后需要重新整理。', retry);
    else if (s.status === 'requesting') content = p('整理中…', 'breathe draft-wait');
    else if (s.status === 'failed') content = block('div', 'form-stack', errorBanner(s.error), retry);
    else content = draftCards(b, s, ro);
    return block('article', 'reading ar-card draft-page',
      link('‹ 收件箱', deskPath('inbox', ''), 'more'), p('草稿确认 · ' + placeName(b), 'eyebrow'), h(L.label(b), 1),
      said, content,
      block('div', 'actions', btn('稍后再看', () => go(deskPath('inbox', '')), 'subtle'),
        link('去事件页看看', deskPath(id, ''), 'button subtle')));
  }

  // ───────────── 天空层 ─────────────
  // v0.1.8：天空按导航顺序推进，事件用晚霞，人物及其档案用蓝调时刻。
  const SKY_T = Object.freeze({'': 0, timeline: 0, act: .6, desk: 1, people: 2, person: 2.18,
    starmap: 3, memorial: 4, archive: 5, draft: 5, rescue: 5});
  const welcomeSky = Symbol('welcome');
  const skyTransitionKey = 'lifeline.skyTransition';

  const Sky = (() => {
    const PALETTES = {
      a: {
        grads: [
          ['#241838','#4a2d50','#8e4a63','#d9746a','#f6a36d','#ffd08a','#b8696b','#7a4a62','#34213c'],
          ['#1d1634','#36275a','#6d3f72','#b65a78','#e98a7c','#f7b48a','#6e4364','#4a2f50','#2c1d38'],
          ['#0f1736','#1c2a5a','#334a85','#6b6aa0','#c88a8c','#eaa88a','#26284e','#1b1a3a','#121027'],
          ['#07081a','#0d0e2c','#171840','#251f50','#2f2658','#3a2c5e','#2e2554','#161131','#0a0716'],
          ['#08060f','#0f0a1a','#170f24','#1f1428','#271627','#2c1828','#1a0e18','#120a12','#0b060a'],
          ['#060814','#0a0f24','#121a38','#1c2648','#2c3456','#5a4a5e','#17142a','#0f0c1c','#0a0814']
        ],
        sun: ['#fff4d8', '#ffd48e', '#ff9e66'], halo: 'rgba(255,196,120,.55)',
        ridgeWarm: ['rgba(125,72,104,.78)', '#5b3655'], ridgeCold: ['rgba(38,38,78,.85)', '#181633'], near: '#120b1a',
        cloud: ['rgba(255,170,150,', 'rgba(255,205,150,'], stars: ['#fff3e0', '#ffe2c0', '#dfe6ff'], starDensity: 1,
        nebula: ['rgba(190,120,200,', 'rgba(255,170,150,', 'rgba(120,120,220,', 'rgba(255,220,200,'], dust: '255,214,150', glitter: '255,214,160',
        safelight: 'rgba(200,60,50,.5)', dawn: 'rgba(255,170,120,.4)', moon: '#fff3dc'
      },
      b: {
        grads: [
          ['#160f22','#2e1a3a','#6a2f48','#c2503f','#f08a3c','#ffc26a','#8a4436','#4a2630','#1e1218'],
          ['#120d22','#2a1c44','#5c2c58','#b0475a','#e9775a','#f5a26a','#46253a','#2a1828','#120a12'],
          ['#0a1424','#12284a','#1f4a72','#4f6f90','#c98a6e','#f0a070','#15203a','#0f1628','#080b14'],
          ['#05060f','#090b1c','#10132c','#181c3c','#1f2346','#2a2e52','#20244a','#0f0f22','#06050c'],
          ['#060406','#0c070a','#140a0e','#1c0d10','#261012','#2e1214','#160909','#0c0505','#070303'],
          ['#04060c','#080d1a','#0e182c','#16243c','#22344c','#455458','#10141e','#090b12','#05060a']
        ],
        sun: ['#fff1cc', '#ffbe5c', '#ff7a3a'], halo: 'rgba(255,150,70,.6)',
        ridgeWarm: ['rgba(110,46,52,.85)', '#33161f'], ridgeCold: ['rgba(22,32,56,.9)', '#0a0e1c'], near: '#060407',
        cloud: ['rgba(255,130,90,', 'rgba(255,190,110,'], stars: ['#fff6e6', '#ffd9a8', '#cfe0ff'], starDensity: .85,
        nebula: ['rgba(255,140,90,', 'rgba(120,150,220,', 'rgba(255,200,140,', 'rgba(90,120,180,'], dust: '255,186,110', glitter: '255,190,120',
        safelight: 'rgba(230,50,40,.6)', dawn: 'rgba(120,200,220,.3)', moon: '#f3ecdf', flare: true
      },
      c: {
        grads: [
          ['#1a1640','#3a2a66','#7a4a86','#d0708e','#f7a08e','#ffd2a6','#8a5e86','#54407a','#1a1638'],
          ['#141236','#2a2560','#54408a','#9a5a96','#e08a98','#f5b2a0','#45386e','#2c2450','#171433'],
          ['#0a1232','#13245a','#24418a','#4f6cb0','#a08ab8','#e0b0b0','#1b2350','#121838','#0a0d24'],
          ['#04051a','#080b28','#0f1440','#161d52','#1c245e','#262e6a','#1e2660','#0f1434','#050616'],
          ['#05060f','#090a1a','#0f1024','#15162e','#1b1a36','#22203e','#0f0e22','#0a0a18','#06060e'],
          ['#03050f','#071024','#0c1a3a','#142a56','#1e3a66','#4a6a86','#0f1a34','#0a1226','#060a16']
        ],
        sun: ['#fff6ec', '#ffd2b0', '#ff9a9a'], halo: 'rgba(255,180,170,.5)',
        ridgeWarm: ['rgba(112,82,140,.72)', '#463270'], ridgeCold: ['rgba(30,40,92,.85)', '#0e1436'], near: '#070920',
        cloud: ['rgba(255,170,190,', 'rgba(255,210,200,'], stars: ['#f4f7ff', '#cfe0ff', '#ffe9f0'], starDensity: 1.35,
        nebula: ['rgba(130,110,255,', 'rgba(120,200,255,', 'rgba(255,150,200,', 'rgba(170,140,255,'], dust: '200,220,255', glitter: '230,220,255',
        safelight: 'rgba(120,90,220,.35)', dawn: 'rgba(130,200,255,.35)', moon: '#eef3ff', grid: true
      }
    };
    PALETTES.d = PALETTES.a;
    // 地平线曲线：切到星图时推至 100% 纯夜空，不让地平线切断星群；纪念馆与档案再缓缓回落。
    const HZ = [58, 71, 89, 100, 85, 72];
    const HZ_MAX = Math.max(...HZ), HZ_MIN = Math.min(...HZ);
    const DEFAULT_FRAME = Object.freeze({w: 2048, h: 1728, horizon: .648, sunX: .68});
    const DEFAULT_HIDE = Object.freeze([
      ['grads', 'clouds'], ['grads', 'clouds'], ['grads', 'clouds'],
      ['grads', 'milky'], ['grads'], ['grads']
    ]);
    function gradient(colors, hz) {
      if (hz >= 100) {
        const positions = [0, 28, 55, 78, 93, 100];
        return `linear-gradient(180deg, ${positions.map((pos, i) => colors[i] + ' ' + pos + '%').join(', ')})`;
      }
      const positions = [0, hz * .28, hz * .55, hz * .78, hz * .93, hz, hz + .5, hz + (100 - hz) * .45, 100];
      return `linear-gradient(180deg, ${colors.map((color, i) => color + ' ' + positions[i] + '%').join(', ')})`;
    }
    const clamp = (value, max = 5) => Math.min(max, Math.max(0, value));
    const mix = (a, b, k) => a + (b - a) * k;
    function smooth(a, b, value) {
      const t = clamp((value - a) / (b - a), 1);
      return t * t * (3 - 2 * t);
    }
    const bell = (x, c, r) => Math.max(0, 1 - Math.abs(x - c) / r);
    const ease = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
    function rng(seed) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    const layersToHide = ['grads', 'halo', 'clouds', 'sun', 'ridges', 'near', 'milky', 'stars'];
    const particleThreshold = .02;
    // §7.2 要求 2 秒内停帧。粒子在最后一次输入后最多续播 1.5 秒。
    const activityDuration = 1500;
    const particleInterval = 1000 / 30;
    const plateFadeDuration = 300;
    let manifest, instance, host;
    let route, scheme = 'a';

    function platesManifest() {
      // file:// 下浏览器会记录被拒绝的 fetch，直接使用程序天空。
      if (location.protocol === 'file:') return Promise.resolve(null);
      return manifest ??= fetch('assets/sky/plates.json', {cache: 'no-cache'})
        .then(response => response.ok ? response.json() : null)
        .then(data => data?.version === 1 ? data : null)
        .catch(() => null);
    }

    function ridgePath(seed, width, height, base, amplitude, waves) {
      const R = rng(seed);
      const parts = Array.from({length: waves}, (_, i) => ({
        frequency: (.8 + R() * 2.4) * (i + 1) / width * 3.2,
        phase: R() * 6.28,
        amplitude: amplitude / (i * .8 + 1) * (.5 + R() * .6)
      }));
      let d = `M0 ${height}`;
      for (let x = 0; x <= width; x += 10) {
        const y = parts.reduce((sum, p) => sum + Math.sin(x * p.frequency + p.phase) * p.amplitude, base);
        d += ` L${x} ${y.toFixed(1)}`;
      }
      return d + ` L${width} ${height} Z`;
    }

    function ridgeSvg(height, layers) {
      const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', `0 0 1600 ${height}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      for (const [seed, base, amplitude, waves, fill] of layers) {
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', ridgePath(seed, 1600, height, base, amplitude, waves));
        path.setAttribute('fill', fill);
        svg.append(path);
      }
      return svg;
    }

    function create(host, {scheme, t, reduced}) {
      const P = PALETTES[scheme];
      const root = next('div', 'll-sky');
      root.style.setProperty('--safe', P.safelight);
      root.style.setProperty('--dawn', P.dawn);
      root.style.setProperty('--reflection', `rgba(${P.glitter},.24)`);
      const grads = P.grads.map((colors, i) => {
        const layer = next('div', 'g');
        layer.style.backgroundImage = gradient(colors, HZ[i]);
        return layer;
      });
      const plates = HZ.map(() => ({layer: next('div', 'plate'), ready: 0, started: false}));
      // 方案二云台：纯天水底片共用 .plates 随地平线平移；全屏深空银河（full:true）放进 .plates-full 原比例铺满不拉伸。
      const platesBox = block('div', 'plates', ...plates.map(({layer}) => layer));
      const fullPlatesBox = block('div', 'plates-full');
      let plateFrame = DEFAULT_FRAME, pw = 0, ph = 0, plateLeft = 0;
      const halo = next('div', 'halo');
      halo.style.backgroundImage = `radial-gradient(ellipse at center, ${P.halo} 0%, rgba(255,180,110,.16) 22%, transparent 55%)`;
      const cloudCv = next('canvas'), clouds = block('div', 'clouds', cloudCv);
      const milkyCv = next('canvas'), milky = block('div', 'milky', block('div', 'milky-in', milkyCv));
      const st = [1, 2, 3].map(i => next('canvas', 'st st' + i));
      const sparks = Array.from({length: 7}, (_, i) => {
        const spark = next('i', 'spark'), R = rng(500 + i);
        spark.style.left = (6 + R() * 88) + '%';
        spark.style.top = (4 + R() * 64) + '%';
        spark.style.animationDelay = (-R() * 5) + 's';
        return spark;
      });
      const stars = block('div', 'stars', ...st, ...sparks);
      // 方案二：星层与银河画到 80% 屏高，外包滑动裁切框紧贴当前地平线，星星绝不漏到湖面。
      const celestialIn = block('div', 'celestial-in', milky, stars);
      const celestialClip = block('div', 'celestial-clip', celestialIn);
      const venus = block('div', 'venus-wrap', next('i', 'venus'));
      const sun = next('div', 'sun'), sunclip = block('div', 'sunclip', sun);
      sun.style.backgroundImage = `radial-gradient(circle at 50% 42%, ${P.sun[0]} 0%, ${P.sun[1]} 52%, ${P.sun[2]} 100%)`;
      sun.style.setProperty('--sun-shadow', `0 0 40px ${P.sun[1]}aa, 0 0 120px ${P.sun[2]}55`);
      const flare = P.flare ? next('div', 'flare') : null;
      const moon = next('div', 'moon');
      moon.style.setProperty('--moon-shadow', `inset -13px 7px 0 0 ${P.moon}, -4px 2px 26px -6px ${P.moon}aa`);
      const farRidge = colors => ridgeSvg(400, [[31, 170, 95, 7, colors[0]], [37, 300, 55, 6, colors[1]]]);
      const warm = farRidge(P.ridgeWarm), cold = farRidge(P.ridgeCold);
      const ridges = block('div', 'ridges', warm, cold);
      const near = block('div', 'near-wrap', ridgeSvg(300, [[97, 150, 40, 4, P.near]]));
      const reflection = next('div', 'reflection');
      const fx = next('canvas', 'fx'), ctx = fx.getContext('2d');
      const safelight = next('div', 'safelight'), dawn = next('div', 'dawn'), grid = next('div', 'grid');
      const glow = next('div', 'pointer-glow');
      root.append(...grads, platesBox, fullPlatesBox, halo, grid, celestialClip, venus, clouds, sunclip,
        ...(flare ? [flare] : []), moon, ridges, reflection, near, safelight, dawn, fx, glow, next('div', 'vig'));
      host.prepend(root);

      let W = 0, H = 0, cur = clamp(t), horizon = HZ[0];
      let visible = true, destroyed = false, suspendedAt = null;
      let raf = 0, resizeTimer = 0, pruneTimer = 0, idleId = 0, transition = null, activityUntil = 0;
      let lastParticle = -Infinity, particleTime = 0, meteor = null, meteorAt = 0, painted = false;
      let dust = 0, water = 0, meteorWeight = 0;
      const fades = new Set();
      const active = () => !destroyed && visible && !document.hidden;
      const particlesVisible = () => Math.max(dust, water, meteorWeight) > particleThreshold;

      function computeGimbal() {
        if (!W || !H) return;
        const IW = plateFrame.w || DEFAULT_FRAME.w, IH = plateFrame.h || DEFAULT_FRAME.h;
        const IR = plateFrame.horizon || DEFAULT_FRAME.horizon, IX = plateFrame.sunX || DEFAULT_FRAME.sunX;
        const s = Math.max(
          W / IW,
          1.03 * (HZ_MAX / 100) * H / (IR * IH),
          1.03 * ((100 - HZ_MIN) / 100) * H / ((1 - IR) * IH)
        );
        pw = IW * s;
        ph = IH * s;
        // 图上 68% 余晖列对齐视口 68% 程序太阳列，超出时贴边裁切。
        plateLeft = Math.max(W - pw, Math.min(0, .68 * W - IX * pw));
        platesBox.style.setProperty('--pw', pw.toFixed(1) + 'px');
        platesBox.style.setProperty('--ph', ph.toFixed(1) + 'px');
      }

      function paintStatic() {
        W = host.clientWidth;
        H = host.clientHeight;
        if (!W || !H) return;
        computeGimbal();

        // 星层保留 6% 的画布余量供视差位移，纵向上画满到 HZ_MAX（80% 屏高），让星图 60%~80% 不再空荡。
        st.forEach((canvas, i) => {
          const w = canvas.width = Math.round(W * 1.06);
          canvas.height = Math.round(H * 1.06);
          const g = canvas.getContext('2d');
          if (!g) return;
          const R = rng(100 + i), hz = H * (HZ_MAX / 100);
          const count = Math.round(W * H / [2600, 5200, 16000][i] * P.starDensity * (HZ_MAX / 60));
          const base = [.45, .7, 1.05][i], spread = [.35, .45, .6][i];
          for (let k = 0; k < count; k++) {
            const y = R() ** 1.35 * hz * 1.02, x = R() * w, r = base + R() * spread;
            g.globalAlpha = (.35 + R() * .65) * (1 - y / (hz * 1.15) * .55);
            g.fillStyle = P.stars[(R() * P.stars.length) | 0];
            g.beginPath();
            g.arc(x, y, r, 0, Math.PI * 2);
            g.fill();
            if (i === 2 && R() < .5) {
              const glow = g.createRadialGradient(x, y, 0, x, y, r * 5);
              glow.addColorStop(0, 'rgba(255,255,255,.35)');
              glow.addColorStop(1, 'rgba(255,255,255,0)');
              g.fillStyle = glow;
              g.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
            }
          }
        });
        paintMilky();
        paintClouds();
        fx.width = Math.round(W * .75);
        fx.height = Math.round(H * .75);
        meteor = null;
        painted = false;
        apply(cur);
        if (!reduced && (dust > particleThreshold || water > particleThreshold)) {
          paintParticles(0, 0);
        }
      }

      function paintMilky() {
        // 1:1 清晰度绘制（最高 1920px 宽），只在尺寸变化时重绘一次；
        // 保持对角银河构图与各主题星云色板，改用沿银道面拉长的纤细尘埃带替代旧圆洞，并叠加高密度星云与细锐星团。
        const scale = Math.min(Math.min(devicePixelRatio || 1, 1.25), 1920 / Math.max(1, W));
        const w = milkyCv.width = Math.max(320, Math.round(W * scale));
        const h = milkyCv.height = Math.max(240, Math.round(H * scale));
        const g = milkyCv.getContext('2d');
        if (!g) return;
        const R = rng(77), gauss = () => (R() + R() + R() - 1.5) / 1.5;
        const ax = -.1 * w, ay = .92 * h, dx = 1.2 * w, dy = -.9 * h;
        const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
        const nx = -dy / len, ny = dx / len, band = Math.hypot(w, h) * .21;
        const riftAt = s => Math.sin(s * 9.5 + .6) * band * .055 + Math.cos(s * 17.2) * band * .022;
        const paintEllipse = (x, y, rx, ry, rot, inner, outer) => {
          g.save();
          g.translate(x, y);
          g.rotate(rot);
          g.scale(1, ry / rx);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
          gr.addColorStop(0, inner);
          gr.addColorStop(1, outer);
          g.fillStyle = gr;
          g.beginPath();
          g.arc(0, 0, rx, 0, Math.PI * 2);
          g.fill();
          g.restore();
        };

        // 1) 外层宽幅柔光星雾与沿银道拉长的星云带
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 120; i++) {
          const s = R(), off = gauss() * band * .56;
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const rx = band * (.28 + R() * .44), ry = rx * (.34 + R() * .32);
          const color = P.nebula[(R() * P.nebula.length) | 0];
          paintEllipse(x, y, rx, ry, ang + (R() - .5) * .35, color + (.038 + R() * .055) + ')', color + '0)');
        }
        // 2) 银心与双翼绚烂亮核（紫霞、暖桃金、星蓝交织，靠近银心更璀璨）
        for (let i = 0; i < 230; i++) {
          const s = .04 + R() * .92;
          const side = R() < .5 ? -1 : 1;
          const coreBoost = Math.exp(-(((s - .52) / .38) ** 2));
          const off = riftAt(s) + side * band * (.04 + Math.abs(gauss()) * .28);
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const rx = band * (.09 + R() * .24), ry = rx * (.28 + R() * .42);
          const color = P.nebula[(R() * P.nebula.length) | 0];
          const alpha = (.045 + R() * .075) * (.65 + .65 * coreBoost);
          paintEllipse(x, y, rx, ry, ang + (R() - .5) * .45, color + alpha.toFixed(3) + ')', color + '0)');
        }
        // 3) 纤细蜿蜒的暗尘埃裂隙（拉长细丝轻度雕刻，彻底消除黑圆洞）
        g.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 110; i++) {
          const s = .05 + R() * .9;
          const off = riftAt(s) + gauss() * band * .07;
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const rx = band * (.11 + R() * .22), ry = rx * (.14 + R() * .16);
          const a = .06 + R() * .10;
          paintEllipse(x, y, rx, ry, ang + (R() - .5) * .28, `rgba(0,0,0,${a.toFixed(3)})`, 'rgba(0,0,0,0)');
        }
        // 4) 沿裂隙边缘的细亮流光丝带，增强层次与绚烂感
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 65; i++) {
          const s = .08 + R() * .84;
          const side = R() < .5 ? -1 : 1;
          const off = riftAt(s) + side * band * (.06 + R() * .15);
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const rx = band * (.08 + R() * .18), ry = rx * (.16 + R() * .18);
          const color = P.nebula[(R() * P.nebula.length) | 0];
          paintEllipse(x, y, rx, ry, ang + (R() - .5) * .22, color + (.065 + R() * .075) + ')', color + '0)');
        }
        // 5) 高清晰度细锐星云星团（约 8000 颗清晰针尖星点 + 55 颗微光彩星）
        const tints = ['255,248,236', '255,224,196', '224,234,255', '246,214,255'];
        for (let i = 0; i < 6400; i++) {
          const s = R();
          const clump = Math.sin(s * 23) * band * .04;
          const off = riftAt(s) + clump + gauss() * band * .38;
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const r = (.35 + R() * .55) * scale;
          const core = Math.exp(-((off / (band * .32)) ** 2));
          const a = (.16 + R() * .52) * (.45 + .65 * core);
          g.fillStyle = `rgba(${tints[(R() * tints.length) | 0]},${a.toFixed(3)})`;
          g.fillRect(x, y, r, r);
        }
        for (let i = 0; i < 1600; i++) {
          const s = R();
          const off = riftAt(s) + gauss() * band * .30;
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const r = (.55 + R() * .65) * scale;
          const a = .32 + R() * .55;
          g.fillStyle = `rgba(${tints[(R() * tints.length) | 0]},${a.toFixed(3)})`;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
        for (let i = 0; i < 55; i++) {
          const s = .06 + R() * .88;
          const off = riftAt(s) + gauss() * band * .34;
          const x = ax + dx * s + nx * off, y = ay + dy * s + ny * off;
          const r = (1.0 + R() * .65) * scale;
          const tint = tints[(R() * tints.length) | 0];
          const glow = g.createRadialGradient(x, y, 0, x, y, r * 4.2);
          glow.addColorStop(0, `rgba(255,255,255,.85)`);
          glow.addColorStop(.3, `rgba(${tint},.42)`);
          glow.addColorStop(1, `rgba(${tint},0)`);
          g.fillStyle = glow;
          g.fillRect(x - r * 4.2, y - r * 4.2, r * 8.4, r * 8.4);
        }
        g.globalCompositeOperation = 'source-over';
      }

      function paintClouds() {
        const w = cloudCv.width = Math.round(W * .5), h = cloudCv.height = Math.round(H * .5);
        const g = cloudCv.getContext('2d');
        if (!g) return;
        const R = rng(55);
        g.filter = 'blur(3px)';
        for (let i = 0; i < 18; i++) {
          const y = h * (.16 + R() * .4), x = R() * w, cw = w * (.18 + R() * .4), ch = h * (.012 + R() * .03);
          const color = g.createLinearGradient(0, y - ch, 0, y + ch);
          color.addColorStop(0, 'rgba(90,50,110,.18)');
          color.addColorStop(.7, P.cloud[i % 2] + (.28 + R() * .3) + ')');
          color.addColorStop(1, P.cloud[(i + 1) % 2] + '.55)');
          g.fillStyle = color;
          g.beginPath();
          g.ellipse(x, y, cw / 2, ch, (R() - .5) * .05, 0, Math.PI * 2);
          g.fill();
        }
        g.filter = 'none';
      }

      // 金尘和波光沿用原型的固定种子，暂停时保留最后一帧。
      const dustP = Array.from({length: 46}, (_, i) => {
        const R = rng(900 + i);
        return {x: R(), y: R(), s: .3 + R() * .7, ph: R() * 6.28, r: .6 + R() * 1.8};
      });
      const glitP = Array.from({length: 110}, (_, i) => {
        const R = rng(1300 + i);
        return {d: R(), x: R() - .5, ph: R() * 6.28, sp: .6 + R() * 1.6, len: .4 + R()};
      });

      function clearParticles() {
        if (painted) ctx?.clearRect(0, 0, fx.width, fx.height);
        painted = false;
        meteor = null;
      }

      function paintParticles(now, dt) {
        if (!ctx || !W || !H) return;
        const g = ctx, w = fx.width, h = fx.height, hz = h * horizon / 100, sec = particleTime / 1000;
        g.clearRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter';
        if (dust > particleThreshold) {
          for (const p of dustP) {
            const y = ((p.y - sec * .012 * p.s) % 1 + 1) % 1;
            const x = (p.x + Math.sin(sec * .4 + p.ph) * .012) * w;
            const a = dust * (.25 + .5 * (Math.sin(sec * 1.3 + p.ph) * .5 + .5)) * Math.min(1, y * 3);
            const top = y * h * .9, glow = g.createRadialGradient(x, top, 0, x, top, p.r * 3.2);
            glow.addColorStop(0, `rgba(${P.dust},${a})`);
            glow.addColorStop(1, `rgba(${P.dust},0)`);
            g.fillStyle = glow;
            g.fillRect(x - p.r * 4, top - p.r * 4, p.r * 8, p.r * 8);
          }
        }
        if (water > particleThreshold) {
          for (const p of glitP) {
            const y = hz + 3 + p.d ** 1.5 * (h - hz) * .9, spread = w * (.03 + p.d * .14);
            const a = water * Math.max(0, Math.sin(sec * 2.2 * p.sp + p.ph)) ** 3 * (1 - p.d * .6) * .85;
            if (a < .02) continue;
            g.fillStyle = `rgba(${P.glitter},${a})`;
            g.fillRect(w * .68 + p.x * 2 * spread, y, (6 + 26 * p.len) * (1 - p.d * .5), 1.4);
          }
        }
        if (now && meteorWeight > particleThreshold) paintMeteor(g, w, h, now, dt);
        else meteor = null;
        painted = true;
      }

      function paintMeteor(g, w, h, now, dt) {
        if (!meteor && now >= meteorAt) {
          const R = Math.random;
          const x = w * (.2 + R() * .7), y = h * (.05 + R() * .25);
          const angle = 2.5 + R() * .5, length = w * (.08 + R() * .08);
          meteor = {x, y, dx: Math.cos(angle), dy: Math.sin(angle), length, progress: 0};
          meteorAt = now + 4200 + R() * 6000;
        }
        if (!meteor) return;
        meteor.progress += dt / 900;
        const k = meteor.progress, travel = k * w * .25;
        const {dx, dy, length} = meteor;
        const x = meteor.x + dx * travel, y = meteor.y + dy * travel;
        const fade = Math.sin(Math.min(1, k) * Math.PI) * meteorWeight;
        const line = g.createLinearGradient(x - dx * length, y - dy * length, x, y);
        line.addColorStop(0, 'rgba(255,255,255,0)');
        line.addColorStop(1, `rgba(255,250,240,${.9 * fade})`);
        g.strokeStyle = line;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x - dx * length, y - dy * length);
        g.lineTo(x, y);
        g.stroke();
        if (k >= 1) meteor = null;
      }

      function apply(t) {
        cur = clamp(t);
        const i = Math.floor(cur), fr = cur - i;
        const lower = (1 - fr) * plates[i].ready;
        const upper = fr * (plates[i + 1]?.ready ?? 0);
        const gradientShare = 1 - lower - upper;
        // §5.5 的套图和程序渐变共四层。把场景权重换算成叠放透明度，允许任一景缺 JPG。
        const fadedUpper = gradientShare > 0 ? clamp((fr - upper) / gradientShare, 1) : 0;
        const fadedLowerPlate = upper < 1 ? clamp(lower / (1 - upper), 1) : 0;
        grads.forEach((layer, n) => { layer.style.opacity = n === i ? 1 : n === i + 1 ? fadedUpper : 0; });
        plates.forEach(({layer}, n) => { layer.style.opacity = n === i ? fadedLowerPlate : n === i + 1 ? upper : 0; });
        // JPG 本身盖住渐变，其他程序层按相同的场景贡献比例淡出。
        const show = name => 1 - (plates[i].hide?.has(name) ? lower : 0) -
          (plates[i + 1]?.hide?.has(name) ? upper : 0);

        horizon = mix(HZ[i], HZ[i + 1] ?? HZ[i], fr);
        const horizonPx = horizon / 100 * H;
        const horizonShift = ((horizon - HZ[0]) / 100 * H).toFixed(2) + 'px';
        const shift = `translate3d(0, ${horizonShift}, 0)`;
        const sunDown = smooth(0, 1.05, cur), sunOpacity = 1 - smooth(.9, 1.25, cur);
        sunclip.style.transform = ridges.style.transform = venus.style.transform =
          reflection.style.transform = dawn.style.transform = shift;
        if (ph > 0) {
          const plateTop = horizonPx - (plateFrame.horizon || DEFAULT_FRAME.horizon) * ph;
          platesBox.style.transform = `translate3d(${plateLeft.toFixed(2)}px, ${plateTop.toFixed(2)}px, 0)`;
        }
        // 滑动裁切框：外层上移到 horizonPx，内层反向抵消，星层与银河始终严格停在地平线以上。
        const clipY = horizonPx - H;
        celestialClip.style.transform = `translate3d(0, ${clipY.toFixed(2)}px, 0)`;
        celestialIn.style.transform = `translate3d(0, ${(-clipY).toFixed(2)}px, 0)`;
        sun.style.transform = `translate3d(0, ${(-98 + sunDown * 160).toFixed(2)}%, 0)`;
        sun.style.opacity = (sunOpacity * show('sun')).toFixed(3);
        halo.style.opacity = ((1 - smooth(.2, 2.1, cur) * .95) * show('halo')).toFixed(3);
        halo.style.transform = `translate(-50%, calc(${(-54 + sunDown * 4).toFixed(2)}% + ${horizonShift})) scale(${(1 - smooth(0, 2, cur) * .25).toFixed(3)})`;
        if (flare) {
          flare.style.transform = `translate(-50%, calc(-50% + ${horizonShift}))`;
          flare.style.opacity = ((1 - smooth(0, 1, cur)) * .9 * show('sun')).toFixed(3);
        }
        clouds.style.opacity = ((cur <= 1 ? .5 + cur * .5 : 1 - smooth(1, 2.4, cur)) * show('clouds')).toFixed(3);
        const starsOpacity = smooth(1.15, 3, cur) * (cur > 3 ? 1 - (Math.min(cur, 4) - 3) * .22 : 1) +
          (cur > 4 ? (cur - 4) * .1 : 0);
        stars.style.opacity = (starsOpacity * show('stars')).toFixed(3);
        venus.style.opacity = (Math.max(bell(cur, 1.7, .95), smooth(2.6, 3.2, cur) * .5) * show('stars')).toFixed(3);
        const milkyOpacity = smooth(2.2, 3, cur) * (cur > 3 ? 1 - smooth(3, 4, cur) * .65 : 1) +
          (cur > 4 ? smooth(4, 5, cur) * .1 : 0);
        milky.style.opacity = (milkyOpacity * show('milky')).toFixed(3);
        moon.style.opacity = smooth(3.55, 4.15, cur).toFixed(3);
        moon.style.transform = `translate3d(0, ${((1 - smooth(3.5, 4.6, cur)) * 60).toFixed(1)}px, 0)`;
        const coldK = smooth(1.15, 2.6, cur);
        warm.style.opacity = (1 - coldK).toFixed(3);
        cold.style.opacity = coldK.toFixed(3);
        near.style.opacity = (smooth(.6, 1.6, cur) * (1 - smooth(2.3, 2.9, cur)) * show('near')).toFixed(3);
        ridges.style.opacity = ((1 - bell(cur, 3, .8)) * (1 - bell(cur, 4, 1) * .3) * show('ridges')).toFixed(3);
        safelight.style.opacity = bell(cur, 4, .9).toFixed(3);
        dawn.style.opacity = smooth(4.3, 5, cur).toFixed(3);
        grid.style.opacity = P.grid ? (smooth(2.4, 3, cur) * .8).toFixed(3) : 0;
        dust = 1 - smooth(.7, 1.8, cur);
        water = (1 - smooth(.5, 1.3, cur)) * show('sun');
        meteorWeight = smooth(2.5, 3, cur) * (1 - smooth(4.2, 4.8, cur));
        reflection.style.opacity = water.toFixed(3);
      }

      function schedule(now = performance.now()) {
        const live = active() && (transition || fades.size ||
          (!reduced && particlesVisible() && now < activityUntil));
        if (live && !raf) raf = requestAnimationFrame(frame);
        if (!live && raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      }

      function wake(now = performance.now()) {
        if (!active() || reduced) return;
        if (now >= activityUntil) {
          meteorAt = now + 250;
          lastParticle = -Infinity;
        }
        activityUntil = now + activityDuration;
        schedule(now);
      }

      function frame(now) {
        raf = 0;
        if (!active()) return;
        let t = cur;
        if (transition) {
          const k = clamp((now - transition.start) / transition.duration, 1);
          t = mix(transition.from, transition.target, ease(k));
          if (k === 1) transition = null;
        }
        let platesChanged = false;
        for (const plate of fades) {
          plate.ready = clamp((now - plate.fadeStart) / plateFadeDuration, 1);
          if (plate.ready === 1) fades.delete(plate);
          platesChanged = true;
        }
        if (t !== cur || platesChanged) apply(t);
        if (!reduced && particlesVisible() && (transition || now < activityUntil)) {
          if (now - lastParticle >= particleInterval - .5) {
            const dt = lastParticle === -Infinity ? 0 : Math.min(64, now - lastParticle);
            lastParticle = now;
            particleTime += dt;
            paintParticles(now, dt);
          }
        } else if (painted && (reduced || !particlesVisible() || meteor)) {
          clearParticles();
        }
        schedule(now);
      }

      function schedulePrunePlates() {
        clearTimeout(pruneTimer);
        pruneTimer = setTimeout(() => {
          pruneTimer = 0;
          if (destroyed || transition) return;
          plates.forEach((plate, i) => {
            if (Math.abs(cur - i) > 1.5 && plate.started) {
              plate.started = false;
              plate.ready = 0;
              fades.delete(plate);
              plate.layer.style.removeProperty('background-image');
            }
          });
        }, 2000);
      }

      function setTarget(target, {duration = Math.min(1900, 650 + Math.abs(target - cur) * 300)} = {}) {
        target = clamp(target);
        transition = duration && !reduced && active() && Math.abs(target - cur) >= .001 ?
          {from: cur, target, duration, start: performance.now()} : null;
        if (!transition) apply(target);
        loadNeighbors(target);
        schedulePrunePlates();
        clearParticlesIfNeeded();
        wake();
        schedule();
      }

      function clearParticlesIfNeeded() {
        if (reduced || !particlesVisible()) clearParticles();
      }

      function setScroll(t) {
        if (transition) {
          // §5.2 让进场过渡继续接管天色，滚动只更新它的终点。
          transition.target = t;
        } else if (t !== cur) {
          apply(t);
          wake();
        }
      }

      function setReduced(value) {
        reduced = value;
        root.classList.toggle('reduced', value);
        if (value) {
          const target = transition?.target ?? cur;
          transition = null;
          for (const plate of fades) plate.ready = 1;
          fades.clear();
          clearParticles();
          parallax(0, 0);
          pointer();
          apply(target);
        } else wake();
        schedule();
      }

      function parallax(x, y) {
        st.forEach((layer, i) => {
          layer.style.transform = `translate3d(${-x * (4 + i * 5)}px, ${-y * (3 + i * 4)}px, 0)`;
        });
        milky.style.transform = `translate3d(${-x * 3}px, ${-y * 2}px, 0)`;
        fullPlatesBox.style.transform = `translate3d(${(-x * 10).toFixed(1)}px, ${(-y * 7).toFixed(1)}px, 0)`;
      }

      function pointer(x, y) {
        const on = x !== undefined && active() && !reduced;
        if (on) glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        glow.style.opacity = on ? .9 : 0;
        if (on) wake();
      }

      function loadPlate(i) {
        const plate = plates[i];
        if (!plate?.src || plate.started) return;
        plate.started = true;
        const img = new Image();
        const url = 'assets/sky/' + encodeURIComponent(plate.src);
        img.src = url;
        img.decode().then(() => {
          if (destroyed) return;
          plate.layer.style.backgroundImage = `url("${url}")`;
          const onScreen = Math.abs(cur - i) < 1;
          if (!onScreen) {
            plate.ready = 1;
          } else if (reduced || !active()) {
            plate.ready = 1;
            apply(cur);
          } else {
            plate.fadeStart = performance.now();
            fades.add(plate);
            schedule();
          }
        }).catch(() => {});
      }

      function loadNeighbors(t) {
        const i = Math.round(t);
        loadPlate(i);
        loadPlate(i - 1);
        loadPlate(i + 1);
      }

      function resize() {
        clearTimeout(resizeTimer);
        if (!active()) return;
        const {clientWidth, clientHeight} = host;
        if (W === clientWidth && H === clientHeight) return;
        resizeTimer = setTimeout(paintStatic, 120);
      }

      function syncVisibility() {
        root.classList.toggle('paused', !active());
        if (!active()) {
          suspendedAt ??= performance.now();
          lastParticle = -Infinity;
          clearTimeout(resizeTimer);
          pointer();
          parallax(0, 0);
        } else if (suspendedAt !== null) {
          const now = performance.now();
          if (transition) transition.start += now - suspendedAt;
          for (const plate of fades) plate.fadeStart += now - suspendedAt;
          suspendedAt = null;
          resize();
          wake(now);
        }
        schedule();
      }

      const io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncVisibility();
      });
      const ro = new ResizeObserver(resize);
      io.observe(host);
      ro.observe(host);
      document.addEventListener('visibilitychange', syncVisibility);
      paintStatic();
      setReduced(reduced);
      syncVisibility();
      platesManifest().then(config => {
        if (destroyed || !Array.isArray(config?.[scheme])) return;
        if (config.frame && typeof config.frame === 'object') {
          plateFrame = {
            w: Number(config.frame.w) || DEFAULT_FRAME.w,
            h: Number(config.frame.h) || DEFAULT_FRAME.h,
            horizon: Number(config.frame.horizon) || DEFAULT_FRAME.horizon,
            sunX: Number(config.frame.sunX) || DEFAULT_FRAME.sunX
          };
          computeGimbal();
          apply(cur);
        }
        plates.forEach((plate, i) => {
          const entry = config[scheme][i];
          if (typeof entry?.src !== 'string' || !/^[^/\\]+\.jpe?g$/i.test(entry.src) ||
              entry.src !== entry.src.toWellFormed()) return;
          plate.src = entry.src;
          if (entry.full) fullPlatesBox.append(plate.layer);
          // 方案二默认安全 hide：0-2 景隐藏 grads/clouds，3 景隐藏 grads/milky，4-5 景隐藏 grads，保留程序山影与太阳。
          const hide = Array.isArray(entry.hide) ? entry.hide : DEFAULT_HIDE[i];
          plate.hide = new Set(hide.filter(name => layersToHide.includes(name)));
        });
        loadNeighbors(cur);
        if (transition) loadNeighbors(transition.target);
      });
      function destroy() {
        destroyed = true;
        io.disconnect();
        ro.disconnect();
        document.removeEventListener('visibilitychange', syncVisibility);
        clearTimeout(resizeTimer);
        clearTimeout(pruneTimer);
        cancelIdleCallback(idleId);
        cancelAnimationFrame(raf);
        raf = 0;
        root.remove();
      }
      return {
        setTarget, setScroll, setReduced, parallax, pointer, wake,
        get: () => cur,
        pending: () => transition && {target: transition.target,
          duration: Math.max(0, transition.duration - ((suspendedAt ?? performance.now()) - transition.start))},
        activeLoop: () => !!raf,
        fadeOut(ms = 600) {
          cancelAnimationFrame(raf);
          raf = 0;
          root.classList.add('fading-out');
          setTimeout(destroy, ms + 40);
        },
        destroy
      };
    }

    function setTarget(t, options) {
      instance?.setTarget(t, readPref(skyTransitionKey) === 'off' ? {duration: 0} : options);
    }

    const timelineRoute = key => key === '' || key === 'timeline' || key === 'welcome';
    const routeTime = key => Object.hasOwn(SKY_T, key) ? SKY_T[key] : timelineRoute(key) ? 0 : 5;
    const validTheme = value => Object.hasOwn(PALETTES, value) ? value : 'a';
    // P1-32：抽屉打开时天色朝「入夜」挪 .12（t=3 是最深的夜；3 之前往后挪，之后的暗房 / 黎明往回挪）。
    let duskBase = null;
    const duskT = t => t < 3 ? Math.min(3, t + .12) : Math.max(3, t - .12);

    return {
      mount(node, {scheme: initialScheme, route: initialRoute}) {
        if (instance) return;
        host = node;
        scheme = validTheme(initialScheme);
        route = initialRoute;
        const welcomeMotion = route === welcomeSky && !isReduced() && readPref(skyTransitionKey) !== 'off';
        const t = route === welcomeSky ? (welcomeMotion ? 3 : 1.3) : routeTime(route);
        instance = create(host, {scheme, t, reduced: isReduced()});
        if (route === welcomeSky) setTarget(1.3, {duration: 5200});
      },
      setRoute(key) {
        if (!instance || route === key) return;
        route = key;
        duskBase = null;
        instance.parallax(0, 0);
        instance.pointer();
        if (key === welcomeSky) {
          if (!isReduced() && readPref(skyTransitionKey) !== 'off') setTarget(3, {duration: 0});
          setTarget(1.3, {duration: 5200});
          return;
        }
        const nextT = routeTime(key);
        if (Math.abs(nextT - instance.get()) < 0.001) return;
        if (isReduced() || readPref(skyTransitionKey) === 'off') {
          setTarget(nextT, {duration: 0});
          return;
        }
        // 任意两个页面背景直接交叉淡入淡出，不再途经中间场景（如人名录→档案不再闪过星河）。
        const prev = instance;
        instance = create(host, {scheme, t: nextT, reduced: isReduced()});
        prev.fadeOut(600);
      },
      setTarget,
      setScroll(offset, span) {
        if (!timelineRoute(route)) return;
        const t = span > 0 ? clamp(offset / span, 1) * .5 : 0;
        if (duskBase) duskBase.t = t;
        instance?.setScroll(duskBase ? duskT(t) : t);
      },
      dusk(on) {
        if (!instance || on === !!duskBase) return;
        if (on) {
          const t = instance.pending()?.target ?? instance.get();
          duskBase = {t};
          setTarget(duskT(t), {duration: 420});
        } else {
          const {t} = duskBase;
          duskBase = null;
          setTarget(t, {duration: 420});
        }
      },
      setTheme(value) {
        const nextScheme = validTheme(value);
        if (!instance || nextScheme === scheme) return;
        const t = instance.get(), pending = instance.pending();
        const prev = instance;
        scheme = nextScheme;
        // P1-32：新天空 prepend 到旧天空下方，旧天空 .6s 淡出后再 destroy，避免星层瞬移卡顿。
        instance = create(host, {scheme, t, reduced: isReduced()});
        if (pending) setTarget(pending.target, pending);
        if (isReduced()) prev.destroy();
        else prev.fadeOut(600);
      },
      setReduced: value => instance?.setReduced(value),
      syncTransition() {
        const pending = instance?.pending();
        if (pending && readPref(skyTransitionKey) === 'off') setTarget(pending.target);
      },
      pointer(x, y) {
        if (timelineRoute(route)) instance?.pointer(x, y);
      },
      parallax(x, y) {
        if (!instance || route !== 'starmap' || isReduced() || isMobileView() || document.hidden) return;
        instance.parallax(x, y);
        if (x || y) instance.wake();
      },
      activeLoop: () => instance?.activeLoop() ?? false,
      destroy() {
        instance?.destroy();
        instance = null;
      }
    };
  })();

  // ───────────── 渲染与启动 ─────────────
  function pageFor(route, id) {
    switch (route) {
      case '': case 'timeline': case 'welcome': return timeline();
      case 'act': return actPage(id);
      case 'people': return peoplePage();
      case 'person': return personPage(id);
      case 'starmap': return starmapPage();
      case 'memorial': return memorialPage();
      case 'archive': return id === 'backups' ? historyPage() : id === 'agent' ? agentPage() : archivePage();
      case 'draft': return draftPage(id);
      default: return missing();
    }
  }
  const viewName = route => ({act: 'act', people: 'people', person: 'people', starmap: 'starmap', memorial: 'memorial',
    archive: 'archive', draft: 'desk'})[route] || '';
  function welcomeView() {
    const page = welcome();
    const actions = page.querySelector('.welcome-actions');
    if (rememberedFolder && browser && releaseOwner) actions.append(btn('打开浏览器里的档案', selectBrowser, 'subtle'));
    if (fatal && db) actions.append(link('查看历史版本（救援）', 'rescue', 'button subtle'));
    [...page.firstElementChild.children].forEach((child, index) => child.style.setProperty('--d', index * 100 + 'ms'));
    return page;
  }
  function welcomeIntroView() {
    const enter = (after) => {
      welcomeIntro = false;
      go();
      if (after) requestAnimationFrame(() => requestAnimationFrame(after));
    };
    const startTimeline = btn('进入我的时间线', () => enter(), 'primary');
    const firstNote = btn('记下第一笔', () => enter(() => openCapture()), 'subtle');
    const firstAct = btn('新建第一幕', () => enter(() => insert('act', 'root')), 'subtle');
    const third = current?.previous && !readonly()
      ? btn('切回上一份档案', () => { welcomeIntro = false; switchBack(); }, 'subtle')
      : btn('去档案页设置', () => { welcomeIntro = false; go('archive'); }, 'subtle');
    if (readonly()) { firstNote.disabled = true; firstAct.disabled = true; }
    const steps = [['记一笔', '一句话、一张照片、一段视频'], ['归位', '放进人生的某一幕'], ['回看', '打开时间线、星图与纪念馆']];
    const whereNote = store === browser
      ? '新档案已保存在此浏览器。建议定期在「06 档案」导出 ZIP 备份。'
      : '新档案已保存在文件夹「' + store.root.name + '」。导出 ZIP 可带走文字、照片原件和视频。';
    const page = block('main', 'welcome', block('div', 'welcome-wrap',
      brandMark(),
      p('新档案已建立 · 人生记录本', 'eyebrow'), h('把一生，\n放进一份档案。', 1),
      p('从一句话或一张照片开始。想整理时，再把它们放回人生的那一幕。', 'welcome-lead'),
      block('div', 'welcome-actions', startTimeline, block('div', 'wl-row', firstNote, firstAct, third)),
      block('ol', 'wl-steps', ...steps.map(([title, detail], index) => block('li', '',
        next('b', 'num', '0' + (index + 1)), next('span', '', title), next('small', '', detail)))),
      p(whereNote, 'muted welcome-note')
    ));
    const wm = page.querySelector('.wordmark');
    if (wm) wm.addEventListener('click', () => { welcomeIntro = false; });
    [...page.firstElementChild.children].forEach((child, index) => child.style.setProperty('--d', index * 100 + 'ms'));
    return page;
  }
  let started = false, welcomeIntro = false, renderedViewRoute, renderedSlot, leaveTimer = 0;
  // 返回时回到离开前位置的列表类路由：时间线长卷、人物名录（纪念馆每次进入自动回到顶部）。
  const rememberedRoutes = new Set(['', 'timeline', 'people']);
  const skyViewRoute = (route, id) => {
    if (!current) return route === 'rescue' && db ? 'rescue' : welcomeSky;
    if (welcomeIntro && route === 'welcome') return welcomeSky;
    if (route === 'inbox') return 'desk';
    if (route === 'people' && id === 'stars') return 'starmap';
    return route === 'timeline' || route === 'welcome' ? '' : route;
  };

  function render(skipLeave = false) {
    if (!started) return;
    const [route = '', id = ''] = pathParts();
    if (welcomeIntro && route !== 'welcome') welcomeIntro = false;
    if (route === 'inbox') { location.replace(rootHash + deskPath('inbox', '')); return; }
    if (route === 'people' && id === 'stars') { location.replace(rootHash + 'starmap'); return; }
    const viewRoute = skyViewRoute(route, id);
    Sky.setRoute(viewRoute);
    // P2-9：名录 ↔ 人物详情的肖像 View Transition 飞行（不支持或减弱动效时静默回退）。
    const flyId = portraitFlyId;
    portraitFlyId = '';
    const canFly = !!flyId && !isReduced() && !document.hidden && typeof document.startViewTransition === 'function' &&
      ((lastRoute === '#/people' && route === 'person') || (lastRoute?.startsWith('#/person/') && route === 'people'));
    const srcPortrait = canFly ? app.querySelector('[data-pid="' + CSS.escape(flyId) + '"] :is(.pc-portrait, .ph-portrait)') : null;
    const animate = !isMobileView() && !srcPortrait && renderedViewRoute !== undefined && renderedViewRoute !== viewRoute && !isReduced() && !document.hidden;
    const previous = animate && !skipLeave && app.querySelector(':scope > .desk, :scope > .shell > .main');
    if (previous) {
      if (!leaveTimer) {
        previous.classList.add('page-transition', 'leaving');
        leaveTimer = setTimeout(() => render(true), 170);
      }
      return;
    }
    clearTimeout(leaveTimer);
    leaveTimer = 0;
    const active = document.activeElement;
    const key = app.contains(active) ? active?.dataset?.key : '';
    let range = null;
    try { if (key && typeof active.selectionStart === 'number') range = [active.selectionStart, active.selectionEnd]; } catch { range = null; }
    const path = location.hash.split('?')[0];
    const sameRoute = lastRoute === path;
    const oldCapture = sameRoute && app.querySelector('.floating-capture.open');
    const windowY = scrollY;
    const filmOffset = app.querySelector('.timeline-scroll')?.scrollLeft;
    // 同一份档案内：工作台各文档区的位置按 key 并入 deskScrolls；离开某路由时把窗口与时间线位置记进 routeMemory。
    if (renderedSlot === current?.slotId) {
      for (const e of app.querySelectorAll('[data-scroll]')) deskScrolls.set(e.dataset.scroll, e.scrollTop);
      if (!sameRoute && lastRoute !== null && renderedSlot) {
        routeMemory.set(renderedSlot + '|' + lastRoute, {y: windowY, film: filmOffset || 0, focus: key || ''});
      }
    }
    const memo = !sameRoute && current && rememberedRoutes.has(route) ? routeMemory.get(current.slotId + '|' + path) : null;
    visual?.close();
    mountVisual = undefined;
    const mountDOM = () => {
      // 人物肖像转场会延后 DOM 挂载，媒体读取必须等到挂载时启动。
      let view;
      const showIntro = !!current && welcomeIntro && route === 'welcome';
      if (!current) view = route === 'rescue' && db ? rescuePage() : welcomeView();
      else if (showIntro) view = welcomeIntroView();
      else if (route === 'desk') {
        if (!(isMobileView() && mobileDeskEditing && selected && selected !== 'inbox' && (!id || id === 'inbox'))) {
          selected = id || selected || 'inbox';
        }
        zoom = params().get('zoom') || '';
        if (isMobileView() && !sameRoute && id && id !== 'inbox') {
          mobileDeskEditing = true;
          mobileInspOpen = false;
        }
        view = deskView();
      } else view = shell(pageFor(route, id), viewName(route));
      document.body.dataset.route = (!current || showIntro) ? 'welcome' : (viewRoute || 'timeline');
      const entering = animate && (view.matches('.desk') ? view : view.querySelector(':scope > .main'));
      if (entering) entering.classList.add('entering');
      app.replaceChildren(view);
      pruneVideoFaces();
      if (oldCapture) {
        const newCapture = view.querySelector('.floating-capture');
        if (newCapture) showFloatingCapture(newCapture, false);
      }
      renderedViewRoute = viewRoute;
      if (entering) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (entering.isConnected) {
          entering.classList.add('page-transition');
          entering.classList.remove('entering');
        }
      }));
      const filmLeft = sameRoute ? filmOffset : memo?.film;
      if (filmLeft) {
        const film = app.querySelector('.timeline-scroll');
        if (film) film.scrollLeft = filmLeft;
      }
      visual = mountVisual?.();
      lastRoute = path;
      renderedSlot = current?.slotId;
      if (route === 'desk' || sameRoute) {
        for (const e of app.querySelectorAll('[data-scroll]')) {
          const top = deskScrolls.get(e.dataset.scroll);
          if (top) e.scrollTop = top;
        }
        if (sameRoute) scrollTo(0, windowY);
      } else scrollTo(0, memo?.y || 0);
      const target = pendingFocus || key || memo?.focus;
      pendingFocus = '';
      if (target) {
        const el = app.querySelector('[data-key="' + CSS.escape(target) + '"]');
        if (el && !el.disabled) {
          el.focus({preventScroll: el.getAttribute('aria-invalid') !== 'true'});
          if (range && target === key) try { el.setSelectionRange(...range); } catch { /* Not a text control. */ }
        }
      }
      document.title = (current ? (data?.meta.title || '档案') + ' · ' : '') + '汐迹 · Tidetrace';
      paintStatus();
      positionNav();
      tideBot?.sync();
    };
    if (srcPortrait) {
      srcPortrait.style.viewTransitionName = 'portrait';
      const vt = document.startViewTransition(() => {
        srcPortrait.style.viewTransitionName = '';
        mountDOM();
        const dst = app.querySelector('[data-pid="' + CSS.escape(flyId) + '"] :is(.pc-portrait, .ph-portrait)');
        if (dst) dst.style.viewTransitionName = 'portrait';
      });
      vt.finished.finally(() => {
        const dst = app.querySelector('[data-pid="' + CSS.escape(flyId) + '"] :is(.pc-portrait, .ph-portrait)');
        if (dst) dst.style.viewTransitionName = '';
      });
    } else mountDOM();
  }
  function bindGlobal() {
    reducedMotionQuery.addEventListener('change', syncReduced);
    for (const breakpoint of [narrowDesk, narrowOutline]) {
      breakpoint.addEventListener('change', () => syncDeskPanels(app.querySelector('.desk')));
    }
    addEventListener('storage', event => {
      if (event.key === reducedMotionKey || event.key === null) syncReduced();
      if (event.key === themeKey || event.key === null) applyTheme(readPref(themeKey, 'a'));
      if (event.key === skyTransitionKey || event.key === null) Sky.syncTransition();
    });
    syncReduced();
    addEventListener('hashchange', () => { closeOverlay(); render(); });
    document.getElementById('backdrop').addEventListener('click', () => closeSheet());
    sheetClose.addEventListener('click', () => closeSheet());
    sheetHandle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || sheet.inert || sheet.classList.contains('closing')) return;
      stopSheetSpring?.();
      sheetDrag = {id: e.pointerId, start: e.clientY, from: sheetY, samples: [{y: e.clientY, t: performance.now()}]};
      sheetHandle.setPointerCapture(e.pointerId);
      sheetHandle.classList.add('dragging');
      e.preventDefault();
    });
    sheetHandle.addEventListener('pointermove', e => {
      if (sheetDrag?.id !== e.pointerId) return;
      const now = performance.now();
      sheetDrag.samples.push({y: e.clientY, t: now});
      while (sheetDrag.samples.length > 2 && now - sheetDrag.samples[0].t > 80) sheetDrag.samples.shift();
      // P1-2：上拉橡皮筋阻力 -24*(1-exp(dy/80))，下拉线性跟手。
      const raw = sheetDrag.from + e.clientY - sheetDrag.start;
      moveSheet(raw < 0 ? -24 * (1 - Math.exp(raw / 80)) : raw);
    });
    const settleSheet = e => {
      if (sheetDrag?.id !== e.pointerId) return;
      const dy = e.clientY - sheetDrag.start;
      const samples = sheetDrag.samples;
      let vy = 0;
      if (samples.length >= 2) {
        const first = samples[0], last = samples.at(-1);
        const dt = (last.t - first.t) / 1000;
        if (dt > .005 && performance.now() - last.t < 80) vy = clamp((last.y - first.y) / dt, -2600, 3200);
      }
      releaseSheetDrag();
      if (e.type === 'pointerup' && (dy > 120 || vy > 900)) closeSheet(false, Math.max(0, vy));
      else animateSheet(0, {...theme().spring, v: vy});
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) sheetHandle.addEventListener(type, settleSheet);
    M?.bindPreviewSheet(sheet, sheetInner, sheetHandle, {
      getNav: () => sheetNav,
      onClose: () => closeSheet()
    });
    M?.mobileMQ?.addEventListener('change', () => {
      if (started) render(true);
    });
    bindLightbox();
    sheet.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSheet();
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey &&
        !e.target.closest?.('input, textarea, select')) {
        const fn = e.key === 'ArrowLeft' ? sheetNav?.prev : sheetNav?.next;
        if (fn) { e.preventDefault(); fn(); }
      } else if (e.key === 'Tab') {
        const stops = sheet.querySelectorAll('button:not(:disabled), a[href]');
        const first = stops[0], last = stops[stops.length - 1];
        const edge = e.shiftKey ? first : last;
        if (document.activeElement === edge) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    });
    addEventListener('beforeunload', e => {
      if (dirty || failed || busy || queued.length || groupDateDrafts.size) { e.preventDefault(); e.returnValue = ''; }
    });
    addEventListener('pagehide', () => { if (dirty && store === browser) autosave(); });
    // P1-8：草稿已自动保存在本地，点外面或按 Esc 一律可随手收起，FAB 小点提示还有草稿。
    document.addEventListener('click', e => {
      if (!e.target.closest?.('.floating-capture')) closeFloatingCapture();
    }, true);
    document.addEventListener('keydown', e => {
      const mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
      if (mod && k === 's') {
        e.preventDefault();
        if (!current) return;
        // 弹窗里改的是本地副本，全局 dirty 不反映它；有弹窗时只交给弹窗自己的保存，绝不报「已自动保存」。
        const modal = overlay.querySelector('dialog[open]');
        if (modal) {
          const saveModal = dialogSavers.get(modal);
          if (saveModal) saveModal();
          else toast('请先用弹窗里的按钮完成或关闭当前弹窗，再保存档案');
          return;
        }
        if (focusInvalidGroupDate()) return;
        if (store === browser && !dirty && !repairNotes.length) toast('已自动保存');
        else save();
        return;
      }
      if (overlay.querySelector('dialog[open]') || e.isComposing) return;
      if (k === 'escape' && sheet.inert && !lightbox.open && app.querySelector('.floating-capture.open')) {
        closeFloatingCapture(true);
        return;
      }
      if (current && pathParts()[0] === 'desk' && sheet.inert && !lightbox.open) {
        // P1-12 & P2-1：工作台跨焦点切条目、F2 进正文、Esc 回大纲、Ctrl+Shift+F 专注模式。
        if (e.altKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
          e.preventDefault();
          stepDeskItem(e.key === 'PageUp' ? -1 : 1);
          return;
        }
        if (mod && e.shiftKey && k === 'f') {
          e.preventDefault();
          toggleDeskZen();
          return;
        }
        if (e.key === 'F2' && !mod && !e.altKey) {
          e.preventDefault();
          const doc = app.querySelector('.desk-doc');
          const inTitle = document.activeElement?.classList.contains('doc-title');
          const target = inTitle ? doc?.querySelector('.story-text, textarea.f-lined') :
            doc?.querySelector('.doc-title, [data-key^="inbox-primary-"]');
          target?.focus();
          return;
        }
        if (k === 'escape' && e.target.closest?.('.desk-doc') && !app.querySelector('.pop:popover-open')) {
          e.preventDefault();
          treeHost?.focus();
          return;
        }
      }
      if (e.target.closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable="true"]')) return;
      if (!current) return;
      const route = pathParts()[0];
      if (mod && k === 'z' && !e.shiftKey && route === 'desk') { e.preventDefault(); undoDesk(); return; }
      if (mod || e.altKey) return;
      if (k === 'p') { e.preventDefault(); togglePrivacy(); }
      else if (!sheet.inert || lightbox.open) return;
      else if (k === 'n' && !readonly()) {
        e.preventDefault();
        openCapture();
      }
    });
    document.addEventListener('visibilitychange', () => visual?.change?.());
    // P0-8：窗口失焦时时间线波浪停帧，回到窗口再接上。
    for (const type of ['blur', 'focus']) addEventListener(type, () => visual?.change?.());
  }
  document.addEventListener('paste', e => {
    if (e.defaultPrevented || !current || readonly() || busy) return;
    const openCaptureFields = overlay.querySelector('dialog.capture-dialog[open] .capture-full') ||
      app.querySelector('.floating-capture.open .capture-fields');
    if (openCaptureFields && typeof openCaptureFields._addPastedImages === 'function') {
      const pasted = clipboardMediaFiles(e, {allowVideo: false});
      if (pasted.length === 0) return;
      e.preventDefault();
      openCaptureFields._addPastedImages(pasted);
      return;
    }
    if (overlay.querySelector('dialog[open]') || !sheet.inert || lightbox.open) return;
    const beatDocEl = app.querySelector('.doc-beat[data-beat-id]');
    if (beatDocEl) {
      const pasted = clipboardMediaFiles(e, {allowVideo: true});
      if (pasted.length === 0) return;
      e.preventDefault();
      void addMedia(beatDocEl.dataset.beatId, pasted);
    }
  });
  async function boot() {
    applyTheme(readPref(themeKey, 'a'));
    privacy = readPref('lifeline.ui.photoPrivacy') === 'hidden';
    bindGlobal();
    try {
      db = await S.openDB();
      browser = new S.BrowserStore(db);
      store = browser;
      releaseOwner = await S.acquireOwner();
      const handle = await S.readKV(db, folderPref);
      if (handle) {
        rememberedFolder = handle;
        let state = 'prompt';
        try { state = await handle.queryPermission({mode: releaseOwner ? 'readwrite' : 'read'}); } catch { state = 'prompt'; }
        if (state === 'granted') {
          try { await restoreRemembered(false); }
          catch (e) { fatal = '上次的档案文件夹打不开：' + reason(e); }
        }
      } else adopt(await browser.load());
    } catch (e) {
      fatal = reason(e);
    }
    Sky.mount(document.getElementById('sky'), {
      scheme: document.documentElement.dataset.theme, route: skyViewRoute(...pathParts())
    });
    Object.defineProperty(window, '__llSky', {value: Object.freeze({activeLoop: Sky.activeLoop})});
    if (globalThis.TidetraceBot?.create) {
      tideBot = globalThis.TidetraceBot.create({
        hasArchive: () => !!current && !welcomeIntro,
        isReadonly: readonly,
        isMobile: isMobileView,
        isReduced,
        getModel: model,
        getInboxCount: () => current ? L.children(model(), 'inbox').length : 0,
        getAgentSettings: () => agentSettings,
        openManualCapture: () => openCapture(),
        toast,
        onQuietChange: () => { if (pathParts()[0] === 'archive') render(true); },
        quickSaveToInbox: async ({text, files}) => {
          capture.text = text || '';
          capture.files = [...(files || [])];
          capture.op = null;
          return submitCapture(null, 'quick');
        },
        commitProposal: async prop => {
          if (readonly() || busy) return false;
          const uploadedBlobs = new Map();
          const mediaRefs = [];
          const seenHashes = new Set();
          for (const file of (prop.files || [])) {
            try {
              const processed = await P.processFile(file, 'photo');
              if (seenHashes.has(processed.ref.original)) continue;
              seenHashes.add(processed.ref.original);
              mediaRefs.push(processed.ref);
              for (const [h, blob] of processed.blobs) uploadedBlobs.set(h, blob);
            } catch { /* skip unreadable file */ }
          }
          for (const [h, blob] of uploadedBlobs) stagedBlobs.set(h, blob);
          deskEdit(d => {
            const b = L.beat(prop.happened || prop.rawText || '', null, null, 'agent');
            if (prop.title?.trim()) b.title = prop.title.trim().slice(0, 120);
            if (prop.date && L.dateValid(prop.date)) b.date = prop.date;
            if (prop.place?.trim()) b.place = prop.place.trim().slice(0, 80);
            b.sourceText = prop.rawText || '';
            b.featured = !!prop.featured;
            b.onTimeline = prop.onTimeline !== false;
            const validPeople = new Set(d.persons.map(p => p.id));
            b.people = [...new Set((prop.people || []).filter(pid => validPeople.has(pid)))];
            b.media.push(...mediaRefs);
            if (prop.actId && prop.actId !== 'inbox' && d.acts.some(a => a.id === prop.actId)) {
              L.move(d, b, prop.actId);
            } else {
              b.order = L.nextOrder(d, 'inbox');
            }
            d.beats.push(b);
          }, {structural: true, label: '竹蜻蜓提案入库：' + (prop.title || '瞬间')});
          render();
          toast('提案已确认入库：「' + (prop.title || '瞬间') + '」', false, {label: '撤销', onClick: undoDesk});
          return true;
        }
      });
    }
    started = true;
    render();
  }
  boot().catch(e => {
    fatal = reason(e);
    app.replaceChildren(errorBanner('汐迹启动失败：' + fatal));
  });
})();
