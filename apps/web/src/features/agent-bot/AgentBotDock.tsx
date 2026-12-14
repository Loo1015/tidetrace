import { type ArchiveDocument, createId, requestByokDraft } from '@tidetrace/core';
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { getActiveByokConfig } from '../../lib/byok-config';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';
import { AgentBotAvatar } from './AgentBotAvatar';
import { BotProposalCard } from './BotProposalCard';
import { type BotProposal, extractLocalProposal, mergeByokDraftIntoProposal } from './bot-heuristics';

export interface AgentBotDockProps {
  readonly archive: ArchiveDocument;
}

interface BotLogMessage {
  readonly id: string;
  readonly role: 'user' | 'bot';
  readonly text: string;
}

const LONG_PRESS_MS = 500;
const BUBBLE_TTL_MS = 6000;
const HAPPY_MOOD_MS = 1800;

export function AgentBotDock({ archive }: AgentBotDockProps) {
  const botOpen = useUiStore((s) => s.botOpen);
  const setBotOpen = useUiStore((s) => s.setBotOpen);
  const quietMode = useUiStore((s) => s.quietMode);
  const toggleQuietMode = useUiStore((s) => s.toggleQuietMode);
  const pushToast = useUiStore((s) => s.pushToast);

  const readOnly = useArchiveStore((s) => s.readOnly);
  const addBeat = useArchiveStore((s) => s.addBeat);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);

  const [inputText, setInputText] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [logExpanded, setLogExpanded] = useState(false);
  const [happyMood, setHappyMood] = useState(false);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [proposals, setProposals] = useState<BotProposal[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [logMessages, setLogMessages] = useState<BotLogMessage[]>([
    {
      id: 'welcome-bot',
      role: 'bot',
      text: '你好呀，我是小汐。把零碎回忆直接丢给我，我会先整理成待审批提案，等你确认后再入库。',
    },
  ]);

  const mountedRef = useRef(true);
  const requestTokenRef = useRef(0);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const happyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPressRef = useRef(false);

  // B3.5：组件卸载时清理所有计时器并令在途异步请求失效
  useEffect(() => {
    mountedRef.current = true;
    const reqRef = requestTokenRef;
    return () => {
      mountedRef.current = false;
      reqRef.current += 1;
      if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
      if (bubbleTimerRef.current !== null) clearTimeout(bubbleTimerRef.current);
      if (happyTimerRef.current !== null) clearTimeout(happyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!quietMode) return;
    setBubbleText(null);
    if (bubbleTimerRef.current !== null) {
      clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = null;
    }
  }, [quietMode]);

  // B4.3：Esc 仅在无 DetailDrawer 且无 Lightbox 覆盖时关闭 Bot 面板
  useEffect(() => {
    if (!botOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      const ui = useUiStore.getState();
      if (!ui.botOpen || ui.drawer !== null || ui.lightbox !== null) return;
      event.preventDefault();
      setBotOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [botOpen, setBotOpen]);

  const appendLog = useCallback((role: 'user' | 'bot', text: string) => {
    setLogMessages((prev) => [...prev.slice(-19), { id: createId(), role, text }]);
  }, []);

  const showBubble = useCallback((text: string) => {
    if (useUiStore.getState().quietMode) return;
    if (bubbleTimerRef.current !== null) clearTimeout(bubbleTimerRef.current);
    setBubbleText(text);
    bubbleTimerRef.current = setTimeout(() => {
      bubbleTimerRef.current = null;
      if (mountedRef.current) setBubbleText(null);
    }, BUBBLE_TTL_MS);
  }, []);

  const triggerHappyMood = useCallback(() => {
    if (happyTimerRef.current !== null) clearTimeout(happyTimerRef.current);
    setHappyMood(true);
    happyTimerRef.current = setTimeout(() => {
      happyTimerRef.current = null;
      if (mountedRef.current) setHappyMood(false);
    }, HAPPY_MOOD_MS);
  }, []);

  const clearLongPressTimer = (): void => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleOrbPointerDown = (): void => {
    didLongPressRef.current = false;
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      didLongPressRef.current = true;
      toggleQuietMode();
      pushToast({
        message: useUiStore.getState().quietMode ? '已开启竹蜻蜓安静模式' : '已关闭竹蜻蜓安静模式',
        tone: 'info',
      });
    }, LONG_PRESS_MS);
  };

  const handleOrbClick = (): void => {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    const nextOpen = !botOpen;
    setBotOpen(nextOpen);
    if (nextOpen) setBubbleText(null);
  };

  const pushProposal = useCallback((proposal: BotProposal) => {
    setProposals((prev) => {
      const next = [...prev, proposal];
      setActiveIndex(next.length - 1);
      return next;
    });
  }, []);

  const submitText = async (): Promise<void> => {
    const clean = inputText.trim();
    if (!clean || thinking) return;

    setInputText('');
    appendLog('user', clean);

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      if (readOnly) {
        pushToast({ message: '当前档案为只读模式，离线记录无法写入收件箱', tone: 'warn' });
        return;
      }
      try {
        await addBeat({ text: clean, actId: null, sceneId: null, source: 'quick' });
        const reply = '现在离线啦，我先帮你原样收进收件箱，联网后再整理～';
        appendLog('bot', reply);
        showBubble(reply);
        pushToast({
          message: '离线状态下已原样收进收件箱',
          tone: 'info',
          durationMs: 4200,
          action: {
            label: '撤回',
            onAction: async () => {
              if (await undoLastChange()) pushToast({ message: '已撤回离线记录', tone: 'info' });
            },
          },
        });
      } catch (err) {
        pushToast({ message: `收件箱写入失败：${err instanceof Error ? err.message : String(err)}`, tone: 'error' });
      }
      return;
    }

    const localProposal = extractLocalProposal(clean, archive);
    const byok = getActiveByokConfig();

    if (byok) {
      const reqToken = ++requestTokenRef.current;
      setThinking(true);
      try {
        const draft = await requestByokDraft(byok, clean);
        if (!mountedRef.current || requestTokenRef.current !== reqToken) return;
        const merged = mergeByokDraftIntoProposal(localProposal, draft);
        pushProposal(merged);
        appendLog('bot', merged.reply);
        showBubble('云端整理好待审批提案啦～');
      } catch (err) {
        if (!mountedRef.current || requestTokenRef.current !== reqToken) return;
        pushProposal(localProposal);
        appendLog('bot', '云端整理暂时不可用，已用离线轻整理生成提案。');
        pushToast({
          message: `云端整理失败，已降级为本地提案：${err instanceof Error ? err.message : String(err)}`,
          tone: 'warn',
        });
      } finally {
        if (mountedRef.current && requestTokenRef.current === reqToken) setThinking(false);
      }
      return;
    }

    pushProposal(localProposal);
    appendLog('bot', localProposal.reply);
    showBubble('整理好待审批提案啦～');
  };

  const handleFormSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submitText();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitText();
    }
  };

  const removeProposalById = (proposalId: string): void => {
    setProposals((prev) => {
      const next = prev.filter((item) => item.id !== proposalId);
      setActiveIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const commitProposal = async (draft: BotProposal, forceInbox: boolean): Promise<void> => {
    if (readOnly || committing) return;
    setCommitting(true);
    try {
      const liveArchive = useArchiveStore.getState().archive ?? archive;
      const validPersonIds = new Set(liveArchive.persons.map((p) => p.id));
      const safeActId =
        forceInbox || draft.actId === null
          ? null
          : liveArchive.acts.some((a) => a.id === draft.actId)
            ? draft.actId
            : null;
      const safePeople = draft.people.filter((id) => validPersonIds.has(id));

      await addBeat({
        title: draft.title,
        text: draft.happened,
        sourceText: draft.rawText,
        date: draft.date,
        place: draft.place,
        actId: safeActId,
        sceneId: null,
        people: safePeople,
        featured: draft.featured,
        onTimeline: draft.onTimeline,
        source: 'agent',
      });

      removeProposalById(draft.id);
      triggerHappyMood();
      const targetName = safeActId
        ? liveArchive.acts.find((a) => a.id === safeActId)?.title ?? '指定幕'
        : '收件箱';
      appendLog('bot', `已将「${draft.title}」写入「${targetName}」～`);
      pushToast({
        message: `已将「${draft.title}」存入「${targetName}」`,
        tone: 'success',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            if (await undoLastChange()) pushToast({ message: '已撤回刚才的提案入库', tone: 'info' });
          },
        },
      });
    } catch (err) {
      pushToast({ message: `入库失败：${err instanceof Error ? err.message : String(err)}`, tone: 'error' });
    } finally {
      setCommitting(false);
    }
  };

  const safeIndex = Math.max(0, Math.min(activeIndex, proposals.length - 1));
  const activeProposal = proposals[safeIndex] ?? null;
  const botState: 'idle' | 'listening' | 'thinking' | 'proposal' = thinking
    ? 'thinking'
    : proposals.length > 0
      ? 'proposal'
      : botOpen && (inputFocused || inputText.trim().length > 0)
        ? 'listening'
        : 'idle';

  return (
    <div className="tbot-dock" data-state={botState} data-quiet={quietMode ? '1' : '0'} data-mood={happyMood ? 'happy' : 'normal'}>
      {botOpen ? (
        <section className="tt-card tt-card-sheet tbot-panel" role="dialog" aria-label="小汐陪伴整理面板">
          <header className="tbot-panel-head">
            <div className="tbot-panel-ident">
              <AgentBotAvatar mini mood={happyMood ? 'happy' : 'normal'} />
              <span className="tbot-panel-title">小汐 · 陪伴整理</span>
            </div>
            <div className="tbot-panel-tools">
              <button type="button" className="tt-filter-pill tbot-head-pill" aria-pressed={quietMode} onClick={toggleQuietMode}>
                安静模式
              </button>
              <button type="button" className="tt-filter-pill tbot-head-pill" aria-expanded={logExpanded} onClick={() => setLogExpanded((v) => !v)}>
                {logExpanded ? '收起对话' : '展开对话'}
              </button>
              <button type="button" className="tt-btn icon-btn tbot-close-btn" aria-label="关闭小汐面板" onClick={() => setBotOpen(false)}>
                ×
              </button>
            </div>
          </header>

          <div className="tbot-panel-scroll">
            {logExpanded ? (
              <div className="tbot-log" aria-label="陪伴对话记录">
                {logMessages.map((msg) => (
                  <div key={msg.id} className={msg.role === 'user' ? 'tbot-log-item is-user' : 'tbot-log-item is-bot'}>
                    {msg.text}
                  </div>
                ))}
              </div>
            ) : null}

            <form className="tbot-capture-form" onSubmit={handleFormSubmit}>
              <textarea
                rows={2}
                className="tt-input tbot-textarea"
                aria-label="向小汐随手记录一段回忆"
                placeholder="说一句今天或从前的事（Ctrl/Cmd + Enter 快速整理）…"
                value={inputText}
                disabled={thinking}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
              />
              <div className="tbot-capture-actions">
                <span className="tt-card-meta">
                  {thinking ? '竹蜻蜓高速运转中…' : '提案先审后入库，绝不悄悄改档'}
                </span>
                <button type="submit" className="tt-btn primary outliner-sm-btn" disabled={thinking || !inputText.trim()}>
                  {thinking ? '整理中…' : '整理成提案'}
                </button>
              </div>
            </form>

            {activeProposal ? (
              <div className="tbot-deck">
                {proposals.length > 1 ? (
                  <div className="tbot-deck-nav">
                    <span className="tt-card-meta">待审批提案 {safeIndex + 1} / {proposals.length}</span>
                    <div className="tbot-deck-btns">
                      <button type="button" className="outliner-icon-btn" aria-label="上一条提案" disabled={safeIndex === 0} onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}>‹</button>
                      <button type="button" className="outliner-icon-btn" aria-label="下一条提案" disabled={safeIndex >= proposals.length - 1} onClick={() => setActiveIndex((i) => Math.min(proposals.length - 1, i + 1))}>›</button>
                    </div>
                  </div>
                ) : null}
                <BotProposalCard
                  key={activeProposal.id}
                  archive={archive}
                  proposal={activeProposal}
                  readOnly={readOnly}
                  busy={committing}
                  onApprove={(draft) => void commitProposal(draft, false)}
                  onSaveInbox={(draft) => void commitProposal(draft, true)}
                  onDiscard={removeProposalById}
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {!botOpen && !quietMode && bubbleText ? (
        <div className="tbot-bubble" role="status">
          <span>{bubbleText}</span>
          <button type="button" className="tbot-bubble-close" aria-label="关闭气泡提示" onClick={() => setBubbleText(null)}>×</button>
        </div>
      ) : null}

      <button
        type="button"
        className="tbot-orb-btn"
        aria-label="小汐 · 陪伴整理"
        aria-expanded={botOpen}
        title="点击打开小汐，长按 500ms 切换安静模式"
        onPointerDown={handleOrbPointerDown}
        onPointerUp={clearLongPressTimer}
        onPointerCancel={clearLongPressTimer}
        onPointerLeave={clearLongPressTimer}
        onClick={handleOrbClick}
      >
        <AgentBotAvatar mood={happyMood ? 'happy' : 'normal'} />
        {proposals.length > 0 ? (
          <span className="tbot-orb-badge" aria-label={`${proposals.length} 条待审批提案`}>
            {proposals.length}
          </span>
        ) : null}
      </button>
    </div>
  );
}
