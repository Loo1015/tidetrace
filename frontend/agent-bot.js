'use strict';

// 汐迹 · Tidetrace 悬浮 Q 版球状竹蜻蜓 Agent Bot（纯原生 DOM + SVG，严格 CSP 零外链）
globalThis.TidetraceBot = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const QUIET_KEY = 'lifeline.bot.quiet';

  const el = (tag, cls = '', text = '') => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  function readQuiet() {
    try { return localStorage.getItem(QUIET_KEY) === '1'; } catch { return false; }
  }
  function writeQuiet(on) {
    try { localStorage.setItem(QUIET_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  }

  let gradSeq = 0;
  function createAvatarSvg(mini = false) {
    const gid = 'tbot-orb-grad-' + (++gradSeq);
    const svg = svgEl('svg', {
      viewBox: '0 0 64 64',
      class: 'tbot-svg' + (mini ? ' is-mini' : ''),
      'aria-hidden': 'true'
    });
    const defs = svgEl('defs');
    const grad = svgEl('radialGradient', {id: gid, cx: '36%', cy: '28%', r: '72%'});
    const s1 = svgEl('stop', {offset: '0%'});
    s1.style.stopColor = 'var(--bot-orb-top)';
    const s2 = svgEl('stop', {offset: '62%'});
    s2.style.stopColor = 'var(--bot-orb-mid)';
    const s3 = svgEl('stop', {offset: '100%'});
    s3.style.stopColor = 'var(--bot-orb-bot)';
    grad.append(s1, s2, s3);
    defs.append(grad);

    const halo = svgEl('circle', {cx: 32, cy: 38, r: 24, class: 'tbot-halo'});
    const bodyGroup = svgEl('g', {class: 'tbot-body-group'});

    // 竹蜻蜓旋翼与杆
    const stem = svgEl('line', {x1: 32, y1: 11, x2: 32, y2: 20, class: 'tbot-stem'});
    const rotorBlur = svgEl('ellipse', {cx: 32, cy: 11, rx: 17, ry: 2.8, class: 'tbot-rotor-blur'});
    const rotor = svgEl('g', {class: 'tbot-rotor'});
    rotor.append(
      svgEl('ellipse', {cx: 23.5, cy: 11, rx: 8.5, ry: 2.3, class: 'tbot-blade'}),
      svgEl('ellipse', {cx: 40.5, cy: 11, rx: 8.5, ry: 2.3, class: 'tbot-blade'}),
      svgEl('circle', {cx: 32, cy: 11, r: 2.6, class: 'tbot-hub'})
    );

    // Q 版圆球身体
    const sphere = svgEl('circle', {cx: 32, cy: 38, r: 19, class: 'tbot-sphere'});
    sphere.style.fill = 'url(#' + gid + ')';
    const shine = svgEl('ellipse', {cx: 24.5, cy: 29, rx: 5.5, ry: 3.1, transform: 'rotate(-24 24.5 29)', class: 'tbot-shine'});
    const cheekL = svgEl('ellipse', {cx: 21.5, cy: 40.5, rx: 3.1, ry: 1.9, class: 'tbot-cheek'});
    const cheekR = svgEl('ellipse', {cx: 42.5, cy: 40.5, rx: 3.1, ry: 1.9, class: 'tbot-cheek'});
    const eyeL = svgEl('circle', {cx: 26, cy: 36.5, r: 2.2, class: 'tbot-eye'});
    const eyeR = svgEl('circle', {cx: 38, cy: 36.5, r: 2.2, class: 'tbot-eye'});
    const happyL = svgEl('path', {d: 'M 23.5 37 Q 26 34 28.5 37', class: 'tbot-eye-happy'});
    const happyR = svgEl('path', {d: 'M 35.5 37 Q 38 34 40.5 37', class: 'tbot-eye-happy'});
    const quietL = svgEl('path', {d: 'M 23.8 37 Q 26 38.6 28.2 37', class: 'tbot-eye-quiet'});
    const quietR = svgEl('path', {d: 'M 35.8 37 Q 38 38.6 40.2 37', class: 'tbot-eye-quiet'});
    const smile = svgEl('path', {d: 'M 28.5 42.2 Q 32 45 35.5 42.2', class: 'tbot-smile'});

    bodyGroup.append(stem, rotorBlur, rotor, sphere, shine, cheekL, cheekR, eyeL, eyeR, happyL, happyR, quietL, quietR, smile);
    svg.append(defs, halo, bodyGroup);
    return svg;
  }

  function extractLocalProposal(text, data) {
    const clean = text.trim();
    const firstLine = clean.split(/\r?\n/)[0] || '';
    // 1. 提取日期（支持 YYYY-MM-DD / YYYY年M月D日 / YYYY年M月 / YYYY年 / 今天）
    let date = '';
    const iso = clean.match(/\b(19\d{2}|20\d{2})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?\b/);
    const cnFull = clean.match(/(19\d{2}|20\d{2})\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日号])?/);
    const cnYear = clean.match(/(19\d{2}|20\d{2})\s*年/);
    const pad2 = n => String(Number(n)).padStart(2, '0');
    if (iso) {
      date = iso[1] + '-' + pad2(iso[2]) + (iso[3] ? '-' + pad2(iso[3]) : '');
    } else if (cnFull) {
      date = cnFull[1] + '-' + pad2(cnFull[2]) + (cnFull[3] ? '-' + pad2(cnFull[3]) : '');
    } else if (cnYear) {
      date = cnYear[1];
    } else if (/今天|刚才|今晚|刚刚/.test(clean)) {
      const now = new Date();
      date = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    }
    // 2. 提取地点（例如「在XX」「去了XX」）
    let place = '';
    const placeMatch = clean.match(/(?:在|去了|回到)([\u4e00-\u9fa5A-Za-z0-9·]{2,12}?)(?:[，。！？,\s]|一起|和|跟|吃|看|拍|散步|遇见|聊)/);
    if (placeMatch) place = placeMatch[1];
    // 3. 匹配档案人物（姓名 + 别名）
    const matchedPeople = [];
    for (const p of (data?.persons || [])) {
      const keys = [p.name, ...(p.aliases || [])].filter(Boolean);
      if (keys.some(k => k.length >= 1 && clean.includes(k))) matchedPeople.push(p.id);
    }
    // 4. 推荐所属幕（优先日期命中，否则最近一幕，无幕则 inbox）
    const acts = data?.acts || [];
    let recActId = 'inbox';
    if (acts.length) {
      const year = date ? date.slice(0, 4) : '';
      const dateMatch = year && acts.find(a => {
        const s = (a.start || '').slice(0, 4), e = (a.end || '').slice(0, 4);
        return s && year >= s && (!e || year <= e);
      });
      if (dateMatch) recActId = dateMatch.id;
      else {
        const sorted = [...acts].sort((a, b) => (b.start || b.end || '').localeCompare(a.start || a.end || ''));
        recActId = sorted[0].id;
      }
    }
    const title = Array.from(firstLine.replace(/[，。！？]+$/, '')).slice(0, 22).join('') || '新记下的瞬间';
    const warmReply = matchedPeople.length
      ? '这段和重要的人有关的回忆真好，我帮你草拟好归档提案啦～'
      : '收到这段时光啦！我先帮你理好了标题与归属建议，点开确认就能入库～';
    return {
      id: 'prop-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      title,
      date,
      place,
      happened: clean,
      rawText: clean,
      actId: recActId,
      recommendedActId: recActId,
      people: matchedPeople,
      featured: /难忘|第一次|毕业|纪念|永远|感动|开心|珍贵/.test(clean),
      onTimeline: true,
      files: [],
      reply: warmReply
    };
  }

  function create(hostApi) {
    let state = 'idle'; // idle | listening | thinking | proposal
    let mood = 'normal'; // normal | happy
    let quiet = readQuiet();
    let open = false;
    let chatExpanded = false;
    let proposals = [];
    let activeProposalIdx = 0;
    let messages = [
      {role: 'bot', text: '嗨，我是你的竹蜻蜓记录助手小汐。写两句今天发生的事，或直接点我存进收件箱～'}
    ];
    let pendingFiles = [];
    let bubbleTimer = 0;
    let moodTimer = 0;
    let draftText = '';
    let greetedOnce = false;

    const dock = el('aside', 'tbot-dock');
    dock.setAttribute('aria-label', '汐迹陪伴助手');

    const bubble = el('div', 'tbot-bubble');
    bubble.hidden = true;
    const bubbleText = el('div', 'tbot-bubble-text');
    const bubbleCta = el('span', 'tbot-bubble-cta');
    bubbleCta.hidden = true;
    const bubbleClose = el('button', 'tbot-bubble-x', '×');
    bubbleClose.type = 'button';
    bubbleClose.setAttribute('aria-label', '关闭气泡');
    bubbleClose.addEventListener('click', e => { e.stopPropagation(); hideBubble(); });
    bubble.append(bubbleText, bubbleCta, bubbleClose);
    bubble.addEventListener('click', () => { hideBubble(); openPanel(); });

    const panel = el('section', 'tbot-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '竹蜻蜓记录与提案审批');

    const orbBtn = el('button', 'tbot-orb-btn');
    orbBtn.type = 'button';
    orbBtn.dataset.state = state;
    orbBtn.dataset.quiet = quiet ? '1' : '0';
    orbBtn.setAttribute('aria-label', '打开竹蜻蜓陪伴助手与记一笔');
    orbBtn.title = '点击记一笔 / 审批提案 · 长按切换安静模式';
    const orbBadge = el('span', 'tbot-badge');
    orbBadge.hidden = true;
    const orbQuiet = el('span', 'tbot-quiet-pill', '☾');
    orbQuiet.title = '安静模式已开启';
    orbQuiet.hidden = !quiet;
    orbBtn.append(createAvatarSvg(false), orbBadge, orbQuiet);

    // 长按 500ms 快捷切换安静模式
    function attachLongPress(buttonEl, onClickAction) {
      let timer = 0, didLong = false;
      buttonEl.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        didLong = false;
        clearTimeout(timer);
        timer = setTimeout(() => {
          didLong = true;
          setQuiet(!quiet, true);
        }, 520);
      });
      const clear = () => { clearTimeout(timer); timer = 0; };
      buttonEl.addEventListener('pointerup', clear);
      buttonEl.addEventListener('pointercancel', clear);
      buttonEl.addEventListener('pointerleave', clear);
      buttonEl.addEventListener('click', e => {
        if (didLong) { e.preventDefault(); e.stopPropagation(); didLong = false; return; }
        onClickAction();
      });
    }
    attachLongPress(orbBtn, () => {
      if (open) closePanel();
      else openPanel();
    });

    dock.append(bubble, panel, orbBtn);
    document.body.append(dock);

    function syncVisualState() {
      const effectiveState = state === 'thinking' ? 'thinking'
        : proposals.length > 0 ? 'proposal'
        : open ? 'listening' : 'idle';
      orbBtn.dataset.state = effectiveState;
      orbBtn.dataset.mood = mood;
      orbBtn.dataset.quiet = quiet ? '1' : '0';
      orbQuiet.hidden = !quiet;
      const inboxCnt = hostApi.getInboxCount?.() || 0;
      if (proposals.length > 0) {
        orbBadge.hidden = false;
        orbBadge.classList.add('is-proposal');
        orbBadge.textContent = String(proposals.length);
      } else if (inboxCnt > 0) {
        orbBadge.hidden = false;
        orbBadge.classList.remove('is-proposal');
        orbBadge.textContent = inboxCnt > 99 ? '99+' : String(inboxCnt);
      } else {
        orbBadge.hidden = true;
      }
      // 同步移动端底栏中央合体钮状态
      const mobBtn = document.querySelector('.m-tab-plus.is-tbot');
      if (mobBtn) {
        mobBtn.dataset.state = effectiveState;
        mobBtn.dataset.mood = mood;
        mobBtn.dataset.quiet = quiet ? '1' : '0';
        const mb = mobBtn.querySelector('.tbot-mini-badge');
        if (mb) {
          mb.hidden = proposals.length === 0;
          mb.textContent = String(proposals.length);
        }
      }
    }

    function flashHappy(ms = 2200) {
      mood = 'happy';
      clearTimeout(moodTimer);
      syncVisualState();
      moodTimer = setTimeout(() => { mood = 'normal'; syncVisualState(); }, ms);
    }

    function showBubble(text, {cta = '', proactive = false, duration = 6200} = {}) {
      if (proactive && quiet) return;
      if (open) return;
      bubbleText.textContent = text;
      bubbleCta.textContent = cta;
      bubbleCta.hidden = !cta;
      bubble.hidden = false;
      clearTimeout(bubbleTimer);
      if (duration > 0) bubbleTimer = setTimeout(hideBubble, duration);
    }
    function hideBubble() {
      clearTimeout(bubbleTimer);
      bubbleTimer = 0;
      bubble.hidden = true;
    }

    function setQuiet(nextQuiet, announce = false) {
      quiet = !!nextQuiet;
      writeQuiet(quiet);
      if (quiet) hideBubble();
      syncVisualState();
      if (open) paintPanel();
      if (announce) hostApi.toast?.(quiet ? '竹蜻蜓已进入安静模式 · 仅在你呼出时响应' : '竹蜻蜓已恢复陪伴模式');
      hostApi.onQuietChange?.(quiet);
    }

    function openPanel() {
      if (hostApi.isReadonly?.()) {
        hostApi.toast?.('当前标签页为只读状态', true);
        return;
      }
      open = true;
      hideBubble();
      panel.hidden = false;
      paintPanel();
      syncVisualState();
      requestAnimationFrame(() => panel.querySelector('.tbot-textarea')?.focus({preventScroll: true}));
    }
    function closePanel() {
      open = false;
      panel.hidden = true;
      syncVisualState();
    }

    async function handleOrganize() {
      const text = draftText.trim();
      const files = [...pendingFiles];
      if (!text && !files.length) {
        hostApi.toast?.('先写一句话，或者选一张照片吧', true);
        return;
      }
      // 1. 离线优雅降级：直接原样存入收件箱 + 柔和气泡
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await hostApi.quickSaveToInbox({text, files});
        draftText = '';
        pendingFiles = [];
        messages.push({role: 'user', text: text || '（照片记录）'});
        messages.push({role: 'bot', text: '现在离线啦，我先帮你原样收进收件箱，联网后再整理～'});
        closePanel();
        showBubble('现在离线啦，我先帮你原样收进收件箱，联网后再整理～', {proactive: false});
        return;
      }
      state = 'thinking';
      syncVisualState();
      paintPanel();
      messages.push({role: 'user', text: text || '（上传了 ' + files.length + ' 张照片）'});
      const data = hostApi.getModel?.();
      const exif = files.length && globalThis.LifelineExif?.parseMany
        ? await globalThis.LifelineExif.parseMany(files).catch(() => null)
        : null;
      let proposal = extractLocalProposal(text || '拍下的瞬间', data);
      proposal.files = files;
      proposal.exif = exif;
      if (exif?.date && !proposal.date) {
        proposal.date = exif.date;
        const year = exif.date.slice(0, 4);
        const matchAct = (data?.acts || []).find(a => {
          const s = (a.start || '').slice(0, 4), e = (a.end || '').slice(0, 4);
          return s && year >= s && (!e || year <= e);
        });
        if (matchAct) {
          proposal.actId = matchAct.id;
          proposal.recommendedActId = matchAct.id;
        }
      }
      if (exif?.place && !proposal.place) {
        proposal.place = exif.place;
      }

      const remoteCfg = hostApi.getAgentSettings?.();
      if (remoteCfg && globalThis.LifelineAgent?.suggest && text) {
        try {
          const remote = await globalThis.LifelineAgent.suggest(remoteCfg, text);
          if (remote?.title) proposal.title = remote.title;
          if (remote?.happened) proposal.happened = remote.happened;
          if (remote?.inferences?.length) {
            proposal.reply = '云端整理好啦，还附带了 ' + remote.inferences.length + ' 条温和线索，请确认一下～';
          }
        } catch {
          proposal.reply = '云端接口暂时连不上，我先用本地轻整理帮你草拟了一份提案卡片～';
        }
      } else {
        // 轻微思考节奏，让竹蜻蜓旋转一下再弹出提案卡片
        await new Promise(r => setTimeout(r, hostApi.isReduced?.() ? 40 : 620));
        if (exif?.date || exif?.place) {
          proposal.reply = '已从照片 EXIF 自动识别' +
            [exif.date && '拍摄日期', exif.place && ('地点（' + exif.place + '）')].filter(Boolean).join('与') +
            '，确认就能直接入库～';
        } else if (!remoteCfg) {
          proposal.reply = '还没配置云端模型，我先用本地轻整理帮你草拟了一份提案卡片，确认信息就能入库～';
        }
      }
      proposals.unshift(proposal);
      activeProposalIdx = 0;
      draftText = '';
      pendingFiles = [];
      state = 'proposal';
      messages.push({role: 'bot', text: proposal.reply});
      syncVisualState();
      if (open) paintPanel();
      else showBubble(proposal.reply, {cta: '点我确认提案 →', proactive: false});
    }

    async function handlePureInbox() {
      const text = draftText.trim();
      const files = [...pendingFiles];
      if (!text && !files.length) {
        hostApi.toast?.('先写一句话，或者选一张照片吧', true);
        return;
      }
      await hostApi.quickSaveToInbox({text, files});
      draftText = '';
      pendingFiles = [];
      flashHappy();
      closePanel();
      showBubble('帮你在收件箱妥善收好啦～', {proactive: true, duration: 4200});
    }

    function paintPanel() {
      const data = hostApi.getModel?.();
      const acts = data?.acts || [];
      const persons = data?.persons || [];
      const thinking = state === 'thinking';

      const headTitle = el('div', 'tbot-phead-title');
      headTitle.append(
        el('strong', '', '竹蜻蜓 · 陪伴记录'),
        el('small', '', thinking ? '竹蜻蜓正在飞速整理中…' : quiet ? '安静模式 · 仅按需响应' : '默认隐藏对话 · 提案确认后才入库')
      );
      const chatBtn = el('button', 'tbot-pill-btn' + (chatExpanded ? ' on' : ''),
        (chatExpanded ? '收起对话' : '展开对话') + ' (' + messages.length + ')');
      chatBtn.type = 'button';
      chatBtn.addEventListener('click', () => { chatExpanded = !chatExpanded; paintPanel(); });

      const quietBtn = el('button', 'tbot-pill-btn' + (quiet ? ' on' : ''), quiet ? '☾ 安静中' : '安静');
      quietBtn.type = 'button';
      quietBtn.title = '安静模式：关闭主动情绪气泡';
      quietBtn.addEventListener('click', () => setQuiet(!quiet, true));

      const manualBtn = hostApi.openManualCapture ? el('button', 'tbot-pill-btn', '手写记一笔') : null;
      if (manualBtn) {
        manualBtn.type = 'button';
        manualBtn.title = '打开传统记一笔（支持指定幕与草稿暂存）';
        manualBtn.addEventListener('click', () => { closePanel(); hostApi.openManualCapture(); });
      }

      const closeBtn = el('button', 'tbot-close-btn', '×');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', '关闭面板');
      closeBtn.addEventListener('click', closePanel);

      const pHead = el('header', 'tbot-phead');
      const pActs = el('div', 'tbot-phead-acts');
      pActs.append(...(manualBtn ? [manualBtn] : []), chatBtn, quietBtn, closeBtn);
      pHead.append(headTitle, pActs);

      const pBody = el('div', 'tbot-pbody');

      // 1. 默认隐藏的对话记录抽屉
      const chatDrawer = el('div', 'tbot-chat-drawer');
      chatDrawer.hidden = !chatExpanded;
      for (const m of messages) {
        chatDrawer.append(el('div', 'tbot-msg ' + m.role, m.text));
      }
      pBody.append(chatDrawer);

      // 2. 待审批提案问答卡片栈
      if (proposals.length > 0) {
        activeProposalIdx = Math.max(0, Math.min(activeProposalIdx, proposals.length - 1));
        const prop = proposals[activeProposalIdx];
        const deck = el('section', 'tbot-deck');
        const deckHead = el('div', 'tbot-deck-head');
        deckHead.append(el('strong', '', '待审批提案 · ' + (activeProposalIdx + 1) + ' / ' + proposals.length));
        if (proposals.length > 1) {
          const nav = el('div', 'tbot-deck-nav');
          const prev = el('button', '', '‹');
          prev.type = 'button';
          prev.disabled = activeProposalIdx === 0;
          prev.addEventListener('click', () => { activeProposalIdx--; paintPanel(); });
          const nextBtn = el('button', '', '›');
          nextBtn.type = 'button';
          nextBtn.disabled = activeProposalIdx >= proposals.length - 1;
          nextBtn.addEventListener('click', () => { activeProposalIdx++; paintPanel(); });
          nav.append(prev, nextBtn);
          deckHead.append(nav);
        }

        const card = el('div', 'tbot-prop-card');
        const titleInput = el('input', 'tbot-prop-title-input');
        titleInput.type = 'text';
        titleInput.value = prop.title;
        titleInput.placeholder = '瞬间标题';
        titleInput.setAttribute('aria-label', '提案标题');
        titleInput.addEventListener('input', () => { prop.title = titleInput.value; });

        const metaRow = el('div', 'tbot-prop-meta-row');
        const dateIn = el('input', 'tbot-prop-meta-input');
        dateIn.type = 'text';
        dateIn.value = prop.date;
        dateIn.placeholder = '日期（如 2024-06-15）';
        dateIn.setAttribute('aria-label', '提案日期');
        dateIn.addEventListener('input', () => { prop.date = dateIn.value.trim(); });

        const placeIn = el('input', 'tbot-prop-meta-input');
        placeIn.type = 'text';
        placeIn.value = prop.place;
        placeIn.placeholder = '地点（选填）';
        placeIn.setAttribute('aria-label', '提案地点');
        placeIn.addEventListener('input', () => { prop.place = placeIn.value.trim(); });
        metaRow.append(dateIn, placeIn);

        const exifParts = [];
        if (prop.exif?.date) exifParts.push('拍摄 ' + prop.exif.date + (prop.exif.time ? ' ' + prop.exif.time.slice(0, 5) : ''));
        if (prop.exif?.place) exifParts.push(prop.exif.place + (prop.exif.gpsText ? ' (' + prop.exif.gpsText + ')' : ''));
        else if (prop.exif?.gpsText) exifParts.push('GPS ' + prop.exif.gpsText);
        if (prop.exif?.camera) exifParts.push(prop.exif.camera);
        const exifHint = exifParts.length ? el('div', 'tbot-prop-exif', 'EXIF · ' + exifParts.join(' · ')) : null;

        const excerpt = el('p', 'tbot-prop-excerpt', prop.happened);
        const rawDetails = el('details', 'tbot-prop-raw');
        rawDetails.append(el('summary', '', '查看原始讲述'), el('p', '', prop.rawText));

        // 问答 1：归属哪一幕？
        const actQa = el('div', 'tbot-qa-block');
        actQa.append(el('span', 'tbot-qa-q', '1. 归属到哪一幕？'));
        const actChips = el('div', 'tbot-qa-chips');
        const actOptions = [
          ...acts.map(a => ({id: a.id, label: (a.id === prop.recommendedActId ? '✦ ' : '') + (a.title || '未命名幕'), rec: a.id === prop.recommendedActId})),
          {id: 'inbox', label: '先放收件箱', rec: prop.recommendedActId === 'inbox'}
        ];
        for (const opt of actOptions) {
          const c = el('button', 'tbot-qa-chip' + (prop.actId === opt.id ? ' on' : '') + (opt.rec ? ' is-rec' : ''), opt.label);
          c.type = 'button';
          c.addEventListener('click', () => { prop.actId = opt.id; paintPanel(); });
          actChips.append(c);
        }
        actQa.append(actChips);

        // 问答 2：关联人物消歧
        const peopleQa = persons.length ? el('div', 'tbot-qa-block') : null;
        if (peopleQa) {
          peopleQa.append(el('span', 'tbot-qa-q', '2. 这件事里有谁同行？（点击勾选 / 取消）'));
          const pChips = el('div', 'tbot-qa-chips');
          for (const p of persons.slice(0, 10)) {
            const on = prop.people.includes(p.id);
            const c = el('button', 'tbot-qa-chip' + (on ? ' on' : ''), p.name);
            c.type = 'button';
            c.addEventListener('click', () => {
              if (on) prop.people = prop.people.filter(x => x !== p.id);
              else prop.people.push(p.id);
              paintPanel();
            });
            pChips.append(c);
          }
          peopleQa.append(pChips);
        }

        // 问答 3：精选与时间线标记
        const flagQa = el('div', 'tbot-qa-block');
        flagQa.append(el('span', 'tbot-qa-q', (peopleQa ? '3.' : '2.') + ' 归档标记'));
        const flagChips = el('div', 'tbot-qa-chips');
        const featChip = el('button', 'tbot-qa-chip' + (prop.featured ? ' on' : ''), '★ 设为精选');
        featChip.type = 'button';
        featChip.addEventListener('click', () => { prop.featured = !prop.featured; paintPanel(); });
        const tlChip = el('button', 'tbot-qa-chip' + (prop.onTimeline ? ' on' : ''), '展示在时间线');
        tlChip.type = 'button';
        tlChip.addEventListener('click', () => { prop.onTimeline = !prop.onTimeline; paintPanel(); });
        flagChips.append(featChip, tlChip);
        flagQa.append(flagChips);

        // 审批操作按钮
        const actRow = el('div', 'tbot-prop-actions');
        const approveBtn = el('button', 'button primary', '✓ 确认入库');
        approveBtn.type = 'button';
        approveBtn.addEventListener('click', async () => {
          const ok = await hostApi.commitProposal(prop);
          if (!ok) return;
          proposals.splice(activeProposalIdx, 1);
          messages.push({role: 'bot', text: '已帮你把「' + (prop.title || '瞬间') + '」稳稳归档啦～'});
          state = proposals.length ? 'proposal' : 'idle';
          flashHappy();
          syncVisualState();
          if (proposals.length) paintPanel();
          else {
            closePanel();
            showBubble('「' + (prop.title || '瞬间') + '」入库成功啦，时间线里已经能看到它～', {proactive: true, duration: 4800});
          }
        });
        const toInboxBtn = el('button', 'button subtle', '先存收件箱');
        toInboxBtn.type = 'button';
        toInboxBtn.addEventListener('click', async () => {
          await hostApi.commitProposal({...prop, actId: 'inbox'});
          proposals.splice(activeProposalIdx, 1);
          state = proposals.length ? 'proposal' : 'idle';
          syncVisualState();
          paintPanel();
        });
        const dropBtn = el('button', 'button subtle', '× 丢弃');
        dropBtn.type = 'button';
        dropBtn.addEventListener('click', () => {
          proposals.splice(activeProposalIdx, 1);
          state = proposals.length ? 'proposal' : 'idle';
          syncVisualState();
          paintPanel();
          hostApi.toast?.('已丢弃该提案');
        });
        actRow.append(approveBtn, toInboxBtn, dropBtn);

        card.append(titleInput, metaRow, ...(exifHint ? [exifHint] : []), excerpt, rawDetails, actQa);
        if (peopleQa) card.append(peopleQa);
        card.append(flagQa, actRow);
        deck.append(deckHead, card);
        pBody.append(deck);
      }

      // 3. 随手记录输入区
      const compose = el('div', 'tbot-compose');
      const ta = el('textarea', 'tbot-textarea');
      ta.value = draftText;
      ta.disabled = thinking;
      ta.placeholder = hostApi.isMobile?.()
        ? '写两句此刻想记下的事，或点下方选照片…'
        : '写两句此刻想记下的事（支持直接交由竹蜻蜓生成提案卡片，或原样存收件箱）…';
      ta.addEventListener('input', () => { draftText = ta.value; });
      ta.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); handleOrganize(); }
      });

      const fileInputEl = el('input');
      fileInputEl.type = 'file';
      fileInputEl.accept = 'image/*';
      fileInputEl.multiple = true;
      fileInputEl.hidden = true;
      fileInputEl.addEventListener('change', () => {
        const picked = [...(fileInputEl.files || [])].filter(f => f.type.startsWith('image/'));
        fileInputEl.value = '';
        if (!picked.length) return;
        const sig = f => [f.name, f.size, f.lastModified].join('|');
        const seen = new Set(pendingFiles.map(sig));
        let dupes = 0;
        for (const f of picked) {
          if (seen.has(sig(f))) dupes++;
          else { seen.add(sig(f)); pendingFiles.push(f); }
        }
        if (dupes) hostApi.toast?.('已跳过 ' + dupes + ' 张重复照片');
        paintPanel();
      });

      const filesRow = el('div', 'tbot-files');
      pendingFiles.forEach((f, idx) => {
        const rm = el('button', '', '×');
        rm.type = 'button';
        rm.setAttribute('aria-label', '移除照片');
        rm.addEventListener('click', () => { pendingFiles.splice(idx, 1); paintPanel(); });
        const chip = el('span', 'tbot-file-chip', f.name || ('照片 ' + (idx + 1)));
        chip.append(rm);
        filesRow.append(chip);
      });

      const bar = el('div', 'tbot-compose-bar');
      const pickBtn = el('button', 'button subtle', '＋ 照片');
      pickBtn.type = 'button';
      pickBtn.disabled = thinking;
      pickBtn.addEventListener('click', () => fileInputEl.click());

      const saveInboxBtn = el('button', 'button subtle', '存收件箱');
      saveInboxBtn.type = 'button';
      saveInboxBtn.disabled = thinking;
      saveInboxBtn.addEventListener('click', handlePureInbox);

      const organizeBtn = el('button', 'button primary', thinking ? '整理中…' : '竹蜻蜓整理 ✦');
      organizeBtn.type = 'button';
      organizeBtn.disabled = thinking;
      organizeBtn.addEventListener('click', handleOrganize);

      bar.append(pickBtn, el('span', 'grow'), saveInboxBtn, organizeBtn);
      compose.append(ta, filesRow, bar, fileInputEl);
      pBody.append(compose);

      panel.replaceChildren(pHead, pBody);
    }

    // 供移动端底栏中央圆钮挂载竹蜻蜓迷你头像
    function decorateMobilePlus(buttonEl) {
      buttonEl.classList.add('is-tbot');
      buttonEl.setAttribute('aria-label', '打开竹蜻蜓陪伴助手与记一笔');
      const badge = el('span', 'tbot-mini-badge');
      badge.hidden = proposals.length === 0;
      badge.textContent = String(proposals.length);
      buttonEl.replaceChildren(createAvatarSvg(true), badge);
      attachLongPress(buttonEl, () => {
        if (open) closePanel();
        else openPanel();
      });
      syncVisualState();
    }

    // 外部点击与 Esc 收起
    document.addEventListener('pointerdown', e => {
      if (!open) return;
      if (dock.contains(e.target) || e.target.closest?.('.m-tab-plus.is-tbot')) return;
      closePanel();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && open) { e.preventDefault(); closePanel(); }
    });

    function sync() {
      const hasArchive = !!hostApi.hasArchive?.();
      dock.hidden = !hasArchive;
      syncVisualState();
      if (hasArchive && !greetedOnce && !quiet) {
        greetedOnce = true;
        setTimeout(() => {
          if (!open && hostApi.hasArchive?.()) {
            showBubble('随时点我记一笔，或聊两句让我帮你整理成提案卡片～', {proactive: true, duration: 5200});
          }
        }, 1600);
      }
    }

    return {
      sync,
      open: openPanel,
      close: closePanel,
      isQuiet: () => quiet,
      setQuiet,
      decorateMobilePlus,
      showBubble,
      getProposalCount: () => proposals.length
    };
  }

  return {create, createAvatarSvg};
})();
