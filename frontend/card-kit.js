'use strict';

// Pure-DOM zero-dependency SVG vector library & 4-layer Card Factory for Tidetrace.
// Strict CSP compliant: pure DOM & SVG nodes only, no external URLs.
globalThis.TidetraceVectors = (() => {
  const NS = 'http://www.w3.org/2000/svg';

  function svg(viewBox, cls = '', nodes = []) {
    const el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', viewBox);
    el.setAttribute('fill', 'none');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('class', 'tt-vec' + (cls ? ' ' + cls : ''));
    for (const spec of nodes) {
      const child = document.createElementNS(NS, spec.tag || 'path');
      for (const [k, v] of Object.entries(spec)) {
        if (k !== 'tag') child.setAttribute(k, String(v));
      }
      el.append(child);
    }
    return el;
  }

  // ── L1 · 相纸类矢量 ──
  const washiTape = (cls = 'tt-orn-tape') => svg('0 0 80 24', cls, [
    {d: 'M4 3 L76 2 L74 7 L77 12 L74 17 L76 21 L4 22 L6 17 L3 12 L6 7 Z', fill: 'currentColor', opacity: '0.68'},
    {d: 'M10 8 H70', stroke: 'currentColor', 'stroke-width': '0.6', 'stroke-dasharray': '3 4', opacity: '0.45'}
  ]);

  const photoCorner = (cls = 'tt-orn-corner tl') => svg('0 0 24 24', cls, [
    {d: 'M2 18 V4 Q2 2 4 2 H18', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round'},
    {d: 'M2 12 L12 2', stroke: 'currentColor', 'stroke-width': '1.1', opacity: '0.65'}
  ]);

  const starMark = (cls = '') => svg('0 0 24 24', cls, [
    {d: 'M12 2 L14.1 9.9 L22 12 L14.1 14.1 L12 22 L9.9 14.1 L2 12 L9.9 9.9 Z', fill: 'currentColor'}
  ]);

  const filmSprocket = (cls = '') => svg('0 0 96 14', cls, [
    {tag: 'rect', x: 2, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42'},
    {tag: 'rect', x: 22, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42'},
    {tag: 'rect', x: 42, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42'},
    {tag: 'rect', x: 62, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42'},
    {tag: 'rect', x: 82, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42'}
  ]);

  // ── L2 · 信笺与邮筒类矢量 ──
  const mailbox = (cls = 'tt-orn-illus') => svg('0 0 48 48', cls, [
    {d: 'M10 22 A14 14 0 0 1 38 22 V38 H10 Z', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linejoin': 'round'},
    {d: 'M16 20 H32', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round'},
    {d: 'M24 38 V44', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round'},
    {d: 'M18 44 H30', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round'},
    {d: 'M34 11 V19 M34 11 L41 13.5 L34 16', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}
  ]);

  const waxSeal = (cls = 'tt-orn-seal') => svg('0 0 28 28', cls, [
    {tag: 'circle', cx: 14, cy: 14, r: 10.5, fill: 'currentColor', opacity: '0.9'},
    {tag: 'circle', cx: 14, cy: 14, r: 7.5, stroke: '#fff4e6', 'stroke-width': '0.9', opacity: '0.7'},
    {d: 'M14 8.8 L15.3 12.7 L19.2 14 L15.3 15.3 L14 19.2 L12.7 15.3 L8.8 14 L12.7 12.7 Z', fill: '#fff4e6', opacity: '0.92'}
  ]);

  const postmark = (cls = 'tt-orn-postmark') => svg('0 0 56 56', cls, [
    {tag: 'circle', cx: 24, cy: 28, r: 17, stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': '3 2'},
    {tag: 'circle', cx: 24, cy: 28, r: 12, stroke: 'currentColor', 'stroke-width': '0.9'},
    {d: 'M12 28 H36', stroke: 'currentColor', 'stroke-width': '0.9'},
    {d: 'M39 20 Q44 18 48 20 T55 20', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round'},
    {d: 'M39 28 Q44 26 48 28 T55 28', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round'},
    {d: 'M39 36 Q44 34 48 36 T55 36', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round'}
  ]);

  const flightPath = (cls = '') => svg('0 0 88 28', cls, [
    {d: 'M4 22 Q32 4 64 14', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': '3 3', 'stroke-linecap': 'round'},
    {d: 'M64 14 L82 8 L73 20 L71 15 Z', fill: 'currentColor'}
  ]);

  // ── L3 · 浮光功能卡类矢量 ──
  const constellationCorner = (cls = 'tt-orn-constellation') => svg('0 0 64 40', cls, [
    {d: 'M8 30 L24 14 L42 20 L56 8', stroke: 'currentColor', 'stroke-width': '0.9', opacity: '0.65'},
    {tag: 'circle', cx: 8, cy: 30, r: 2, fill: 'currentColor'},
    {tag: 'circle', cx: 24, cy: 14, r: 2.5, fill: 'currentColor'},
    {tag: 'circle', cx: 42, cy: 20, r: 1.8, fill: 'currentColor'},
    {tag: 'circle', cx: 56, cy: 8, r: 2.8, fill: 'currentColor'}
  ]);

  const emptyBook = (cls = 'tt-orn-illus') => svg('0 0 48 48', cls, [
    {d: 'M8 12 Q16 9 24 13 Q32 9 40 12 V37 Q32 34 24 38 Q16 34 8 37 Z', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linejoin': 'round'},
    {d: 'M24 13 V38', stroke: 'currentColor', 'stroke-width': '1.3'},
    {d: 'M13 20 H20 M13 25 H19 M28 20 H35 M28 25 H34', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round', opacity: '0.7'}
  ]);

  const storageBadge = (mode = 'local', cls = '') => mode === 'cloud'
    ? svg('0 0 24 24', cls, [
        {d: 'M7 18 H17.5 A4 4 0 0 0 18 10.1 A5.5 5.5 0 0 0 7.3 8.8 A4.2 4.2 0 0 0 7 18 Z', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linejoin': 'round'}
      ])
    : svg('0 0 24 24', cls, [
        {d: 'M3 7 A2 2 0 0 1 5 5 H9.5 L11.5 7.5 H19 A2 2 0 0 1 21 9.5 V17 A2 2 0 0 1 19 19 H5 A2 2 0 0 1 3 17 Z', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linejoin': 'round'}
      ]);

  // ── L4 · 速览与浮层类矢量 ──
  const starDivider = (cls = 'tt-orn-divider') => svg('0 0 200 14', cls, [
    {d: 'M4 7 H88 M112 7 H196', stroke: 'currentColor', 'stroke-width': '0.8', opacity: '0.5'},
    {d: 'M100 2 L101.6 5.4 L105 7 L101.6 8.6 L100 12 L98.4 8.6 L95 7 L98.4 5.4 Z', fill: 'currentColor'}
  ]);

  const botStamp = (cls = '') => svg('0 0 28 28', cls, [
    {d: 'M14 5 V10', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round'},
    {tag: 'ellipse', cx: 9.5, cy: 5.5, rx: 4.5, ry: 1.4, fill: 'currentColor', opacity: '0.85'},
    {tag: 'ellipse', cx: 18.5, cy: 5.5, rx: 4.5, ry: 1.4, fill: 'currentColor', opacity: '0.85'},
    {tag: 'circle', cx: 14, cy: 17.5, r: 7.5, stroke: 'currentColor', 'stroke-width': '1.5'},
    {tag: 'circle', cx: 11.5, cy: 16.5, r: 1, fill: 'currentColor'},
    {tag: 'circle', cx: 16.5, cy: 16.5, r: 1, fill: 'currentColor'},
    {d: 'M12 20 Q14 21.8 16 20', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round'}
  ]);

  return {
    washiTape, photoCorner, starMark, filmSprocket,
    mailbox, waxSeal, postmark, flightPath,
    constellationCorner, emptyBook, storageBadge,
    starDivider, botStamp
  };
})();

globalThis.TidetraceCards = (() => {
  const V = globalThis.TidetraceVectors;

  function node(tag, cls, ...children) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    for (const c of children) {
      if (c == null || c === false) continue;
      el.append(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  function buildHeader({eyebrow = '', title = '', meta = '', badge = ''} = {}) {
    if (!eyebrow && !title && !meta && !badge) return null;
    const left = node('div', '',
      eyebrow && node('p', 'tt-card-eyebrow', eyebrow),
      title && node('h3', 'tt-card-title', title),
      meta && node('p', 'tt-card-meta', meta)
    );
    return node('header', 'tt-card-head', left, badge && node('span', 'tt-card-badge', badge));
  }

  function appendBody(card, body) {
    if (!body) return;
    const wrap = node('div', 'tt-card-body');
    if (Array.isArray(body)) {
      for (const item of body) if (item != null && item !== false) wrap.append(item);
    } else if (typeof body === 'string') {
      wrap.textContent = body;
    } else {
      wrap.append(body);
    }
    card.append(wrap);
  }

  function appendActions(card, actions) {
    if (!Array.isArray(actions) || !actions.length) return;
    const valid = actions.filter(Boolean);
    if (valid.length) card.append(node('div', 'tt-card-actions', ...valid));
  }

  // L1 · 记忆相纸卡
  function paper({eyebrow, title, meta, badge, media, body, actions, tilted = false, ornament = 'tape', cls = ''} = {}) {
    const card = node('article', 'tt-card tt-card-paper' + (tilted ? ' is-tilted' : '') + (cls ? ' ' + cls : ''));
    if (ornament === 'tape') card.append(V.washiTape());
    else if (ornament === 'corners') card.append(V.photoCorner('tt-orn-corner tl'), V.photoCorner('tt-orn-corner br'));
    if (media) card.append(media);
    const head = buildHeader({eyebrow, title, meta, badge});
    if (head) card.append(head);
    appendBody(card, body);
    appendActions(card, actions);
    return card;
  }

  // L2 · 信笺与邮筒卡
  function mail({eyebrow, title, meta, badge, body, actions, empty = false, icon = 'mailbox', postmark = false, cls = ''} = {}) {
    const card = node('article', 'tt-card tt-card-mail' + (empty ? ' is-empty' : '') + (cls ? ' ' + cls : ''));
    if (postmark) card.append(V.postmark());
    if (empty) {
      if (icon === 'book') card.append(V.emptyBook());
      else if (icon === 'mailbox') card.append(V.mailbox());
    }
    const head = buildHeader({eyebrow, title, meta, badge});
    if (head) card.append(head);
    appendBody(card, body);
    appendActions(card, actions);
    return card;
  }

  // L3 · 浮光磨砂功能卡
  function glass({eyebrow, title, meta, badge, facts, body, actions, constellation = false, cls = ''} = {}) {
    const card = node('section', 'tt-card tt-card-glass' + (cls ? ' ' + cls : ''));
    if (constellation) card.append(V.constellationCorner());
    const head = buildHeader({eyebrow, title, meta, badge});
    if (head) card.append(head);
    if (Array.isArray(facts) && facts.length) {
      const dl = node('dl', 'tt-card-facts');
      for (const [k, v] of facts) {
        dl.append(node('dt', '', k), node('dd', '', v));
      }
      card.append(dl);
    }
    appendBody(card, body);
    appendActions(card, actions);
    return card;
  }

  // L4 · 速览与决策浮卡
  function sheet({eyebrow, title, meta, badge, body, footer, divider = true, cls = ''} = {}) {
    const card = node('section', 'tt-card tt-card-sheet' + (cls ? ' ' + cls : ''));
    const head = buildHeader({eyebrow, title, meta, badge});
    if (head) card.append(head);
    if (divider) card.append(V.starDivider());
    if (body) {
      const scroll = node('div', 'tt-card-scroll');
      appendBody(scroll, body);
      card.append(scroll);
    }
    if (Array.isArray(footer) && footer.length) {
      const valid = footer.filter(Boolean);
      if (valid.length) card.append(node('footer', 'tt-card-foot', ...valid));
    }
    return card;
  }

  return {paper, mail, glass, sheet};
})();
