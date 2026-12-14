import {
  type ArchiveDocument,
  type BeatRecord,
  getNodeLabel,
  isActNode,
  isSceneNode,
  listChildren,
} from '@tidetrace/core';
import { type FormEvent, type KeyboardEvent, useMemo, useState } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import { isVisualMedia, recommendActForDate } from '../../lib/archive-helpers';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface DeskInboxPanelProps {
  readonly archive: ArchiveDocument;
  readonly inboxBeats: readonly BeatRecord[];
  readonly onSelectBeat: (beatId: string) => void;
}

interface TargetOption {
  readonly id: string;
  readonly label: string;
}

export function DeskInboxPanel({ archive, inboxBeats, onSelectBeat }: DeskInboxPanelProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const addBeat = useArchiveStore((s) => s.addBeat);
  const moveNode = useArchiveStore((s) => s.moveNode);
  const deleteBeat = useArchiveStore((s) => s.deleteBeat);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);
  const pushToast = useUiStore((s) => s.pushToast);

  const [draftText, setDraftText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [targetByBeat, setTargetByBeat] = useState<Record<string, string>>({});

  const targetOptions = useMemo<TargetOption[]>(() => {
    const out: TargetOption[] = [];
    for (const act of listChildren(archive, 'root').filter(isActNode)) {
      out.push({ id: act.id, label: act.title || '未命名幕' });
      for (const scene of listChildren(archive, act.id).filter(isSceneNode)) {
        out.push({ id: scene.id, label: `${act.title || '未命名幕'} / ${scene.title || '未命名场'}` });
      }
    }
    return out;
  }, [archive]);

  const submitInboxQuick = async (): Promise<void> => {
    const clean = draftText.trim();
    if (!clean || readOnly || submitting) return;
    setSubmitting(true);
    try {
      await addBeat({ text: clean, actId: null, sceneId: null, source: 'quick' });
      setDraftText('');
      pushToast({
        message: '已收进收件箱',
        tone: 'success',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            if (await undoLastChange()) pushToast({ message: '已撤回收件箱记录', tone: 'info' });
          },
        },
      });
    } catch (err) {
      pushToast({
        message: `写入失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submitInboxQuick();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitInboxQuick();
    }
  };

  const handleRouteBeat = async (beat: BeatRecord, targetId: string, targetLabel: string): Promise<void> => {
    if (readOnly || !targetId) return;
    setBusyId(beat.id);
    try {
      await moveNode(beat.id, targetId);
      pushToast({
        message: `已将「${getNodeLabel(beat)}」投递到「${targetLabel}」`,
        tone: 'success',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            if (await undoLastChange()) pushToast({ message: '已撤回投递', tone: 'info' });
          },
        },
      });
    } catch (err) {
      pushToast({
        message: `归位失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (beat: BeatRecord): Promise<void> => {
    if (readOnly) return;
    setBusyId(beat.id);
    try {
      await deleteBeat(beat.id);
      setConfirmDeleteId(null);
      pushToast({
        message: `已删除「${getNodeLabel(beat)}」`,
        tone: 'info',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            if (await undoLastChange()) pushToast({ message: '已撤回删除', tone: 'success' });
          },
        },
      });
    } catch (err) {
      pushToast({
        message: `删除失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="desk-inbox-panel" aria-label="收件箱待归位">
      <form className="tt-card tt-card-glass desk-inbox-capture" onSubmit={handleQuickSubmit}>
        <label className="tt-field">
          <span>随手收件箱（Ctrl/Cmd + Enter 快捷记录）</span>
          <textarea
            rows={2}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="先记下此刻想到的片段、人名或一句话，回头再慢慢归位…"
            disabled={readOnly || submitting}
          />
        </label>
        <div className="tt-card-actions">
          <button
            type="submit"
            className="tt-btn primary"
            disabled={readOnly || submitting || !draftText.trim()}
          >
            {submitting ? '写入中…' : '记入收件箱'}
          </button>
        </div>
      </form>

      {inboxBeats.length === 0 ? (
        <div className="tt-card tt-card-mail is-empty">
          <VectorIcon id="mailbox" />
          <h2 className="tt-card-title">收件箱已经整理干净啦</h2>
          <p className="tt-card-meta">
            随时在上方输入一句话，或请右下角竹蜻蜓小汐帮你整理新回忆。
          </p>
        </div>
      ) : (
        <div className="desk-inbox-list">
          {inboxBeats.map((beat) => {
            const visual = beat.media.find(isVisualMedia);
            const recommendedAct = recommendActForDate(archive, beat.date);
            const selectedTarget =
              targetByBeat[beat.id] ?? recommendedAct?.id ?? targetOptions[0]?.id ?? '';
            const selectedLabel =
              targetOptions.find((opt) => opt.id === selectedTarget)?.label ?? '所选目录';
            const isBusy = busyId === beat.id;

            return (
              <article key={beat.id} className="tt-card tt-card-mail desk-mail-card">
                <VectorIcon id="postmark" />
                <div className="desk-mail-main">
                  {visual ? (
                    <MediaImage
                      media={visual}
                      alt={visual.caption || getNodeLabel(beat)}
                      className="desk-mail-thumb"
                    />
                  ) : null}
                  <div className="desk-mail-copy">
                    <div className="desk-mail-meta">
                      <span className="drawer-date">{beat.date || '日期未填'}</span>
                      {beat.place ? <span>{beat.place}</span> : null}
                    </div>
                    <h3 className="tt-card-title">{getNodeLabel(beat)}</h3>
                    {beat.story.happened || beat.sourceText ? (
                      <p className="desk-mail-excerpt">
                        {beat.story.happened || beat.sourceText}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="desk-mail-controls">
                  {recommendedAct ? (
                    <button
                      type="button"
                      className="tt-btn primary"
                      disabled={readOnly || isBusy}
                      onClick={() =>
                        void handleRouteBeat(beat, recommendedAct.id, recommendedAct.title)
                      }
                    >
                      投递到「{recommendedAct.title}」
                    </button>
                  ) : null}

                  {targetOptions.length > 0 ? (
                    <div className="desk-mail-route-group">
                      <select
                        className="tt-input desk-mail-select"
                        aria-label={`选择归属目录：${getNodeLabel(beat)}`}
                        value={selectedTarget}
                        disabled={readOnly || isBusy}
                        onChange={(e) =>
                          setTargetByBeat((prev) => ({ ...prev, [beat.id]: e.target.value }))
                        }
                      >
                        {targetOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="tt-btn"
                        disabled={readOnly || isBusy || !selectedTarget}
                        onClick={() => void handleRouteBeat(beat, selectedTarget, selectedLabel)}
                      >
                        归位
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className="tt-btn"
                    onClick={() => onSelectBeat(beat.id)}
                  >
                    打开编辑
                  </button>

                  {confirmDeleteId === beat.id ? (
                    <div className="desk-confirm-inline">
                      <button
                        type="button"
                        className="tt-btn danger"
                        disabled={readOnly || isBusy}
                        onClick={() => void handleDelete(beat)}
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        className="tt-btn ghost"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="tt-btn ghost"
                      disabled={readOnly || isBusy}
                      onClick={() => setConfirmDeleteId(beat.id)}
                    >
                      删除
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
