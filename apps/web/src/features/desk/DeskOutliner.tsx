import {
  type ActRecord,
  type ArchiveDocument,
  type BeatRecord,
  type SceneRecord,
  archiveDateEnd,
  archiveDateStart,
  getNodeLabel,
  isActNode,
  isBeatNode,
  isSceneNode,
  isValidArchiveDate,
  listChildren,
} from '@tidetrace/core';
import { type FormEvent, useMemo, useState } from 'react';
import { formatDateSpan } from '../../lib/archive-helpers';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface DeskOutlinerProps {
  readonly archive: ArchiveDocument;
  readonly activePane: 'inbox' | 'beat';
  readonly selectedBeatId: string | null;
  readonly onOpenInbox: () => void;
  readonly onSelectBeat: (beatId: string) => void;
}

interface GroupDraft {
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly summary: string;
}

type ActiveForm =
  | { readonly kind: 'new-act' }
  | { readonly kind: 'edit-act'; readonly act: ActRecord }
  | { readonly kind: 'new-scene'; readonly actId: string }
  | { readonly kind: 'edit-scene'; readonly scene: SceneRecord };

function swapIds(ids: readonly string[], index: number, delta: -1 | 1): string[] | null {
  const target = index + delta;
  if (target < 0 || target >= ids.length) return null;
  const copy = [...ids];
  const current = copy[index]!;
  copy[index] = copy[target]!;
  copy[target] = current;
  return copy;
}

function validateGroupDraft(draft: GroupDraft): string | null {
  if (!draft.title.trim()) return '请填写标题。';
  const start = draft.start.trim();
  const end = draft.end.trim();
  if (!isValidArchiveDate(start) || !isValidArchiveDate(end)) {
    return '日期格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（可留空）。';
  }
  if (start && end && archiveDateStart(start) > archiveDateEnd(end)) {
    return '开始日期不能晚于结束日期。';
  }
  return null;
}

interface InlineGroupFormProps {
  readonly heading: string;
  readonly initial: GroupDraft;
  readonly saving: boolean;
  readonly error: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (draft: GroupDraft) => void;
}

function InlineGroupForm({ heading, initial, saving, error, onCancel, onSubmit }: InlineGroupFormProps) {
  const [title, setTitle] = useState(initial.title);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [summary, setSummary] = useState(initial.summary);

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    onSubmit({ title, start, end, summary });
  };

  return (
    <form className="outliner-inline-form" onSubmit={handleSubmit}>
      <p className="outliner-form-title">{heading}</p>
      <label className="tt-field">
        <span>标题 *</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="form-grid-2">
        <label className="tt-field">
          <span>开始日期</span>
          <input type="text" value={start} onChange={(e) => setStart(e.target.value)} placeholder="YYYY 或 YYYY-MM" />
        </label>
        <label className="tt-field">
          <span>结束日期</span>
          <input type="text" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="留空表示至今" />
        </label>
      </div>
      <label className="tt-field">
        <span>简介</span>
        <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      {error ? <p className="tt-form-error" role="alert">{error}</p> : null}
      <div className="tt-card-actions">
        <button type="submit" className="tt-btn primary outliner-sm-btn" disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button type="button" className="tt-btn ghost outliner-sm-btn" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  );
}

interface DeleteTriggerProps {
  readonly confirming: boolean;
  readonly disabled: boolean;
  readonly onStart: () => void;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

function DeleteTrigger({ confirming, disabled, onStart, onCancel, onConfirm }: DeleteTriggerProps) {
  if (!confirming) {
    return (
      <button type="button" className="outliner-text-btn" disabled={disabled} onClick={onStart}>
        删
      </button>
    );
  }
  return (
    <>
      <button type="button" className="outliner-text-btn is-danger" disabled={disabled} onClick={onConfirm}>
        确认删
      </button>
      <button type="button" className="outliner-text-btn" onClick={onCancel}>
        取消
      </button>
    </>
  );
}

export function DeskOutliner({
  archive,
  activePane,
  selectedBeatId,
  onOpenInbox,
  onSelectBeat,
}: DeskOutlinerProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const upsertAct = useArchiveStore((s) => s.upsertAct);
  const deleteAct = useArchiveStore((s) => s.deleteAct);
  const upsertScene = useArchiveStore((s) => s.upsertScene);
  const deleteScene = useArchiveStore((s) => s.deleteScene);
  const addBeat = useArchiveStore((s) => s.addBeat);
  const moveNode = useArchiveStore((s) => s.moveNode);
  const reorderNodes = useArchiveStore((s) => s.reorderNodes);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);
  const pushToast = useUiStore((s) => s.pushToast);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [activeForm, setActiveForm] = useState<ActiveForm | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const inboxBeats = useMemo(() => listChildren(archive, 'inbox').filter(isBeatNode), [archive]);
  const acts = useMemo(() => listChildren(archive, 'root').filter(isActNode), [archive]);
  const actIds = useMemo(() => acts.map((a) => a.id), [acts]);
  const locked = readOnly || busy;

  const toggleCollapse = (id: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runMutation = async (action: () => Promise<void>, errorPrefix: string): Promise<void> => {
    if (readOnly || busy) return;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      pushToast({
        message: `${errorPrefix}：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const pushUndoToast = (message: string): void => {
    pushToast({
      message,
      tone: 'info',
      durationMs: 4200,
      action: {
        label: '撤回',
        onAction: async () => {
          if (await undoLastChange()) pushToast({ message: '已撤回上一步操作', tone: 'success' });
        },
      },
    });
  };

  const handleGroupSubmit = async (draft: GroupDraft): Promise<void> => {
    if (!activeForm) return;
    const validationError = validateGroupDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    await runMutation(async () => {
      const payload = {
        title: draft.title.trim(),
        start: draft.start.trim(),
        end: draft.end.trim(),
        summary: draft.summary.trim(),
      };
      if (activeForm.kind === 'new-act') {
        await upsertAct(payload);
        pushToast({ message: `已新建幕「${payload.title}」`, tone: 'success' });
      } else if (activeForm.kind === 'edit-act') {
        await upsertAct({ id: activeForm.act.id, ...payload });
        pushToast({ message: `已更新幕「${payload.title}」`, tone: 'success' });
      } else if (activeForm.kind === 'new-scene') {
        await upsertScene({ actId: activeForm.actId, ...payload });
        pushToast({ message: `已新建场「${payload.title}」`, tone: 'success' });
      } else {
        await upsertScene({ id: activeForm.scene.id, actId: activeForm.scene.actId, ...payload });
        pushToast({ message: `已更新场「${payload.title}」`, tone: 'success' });
      }
      setActiveForm(null);
    }, '保存目录结构失败');
  };

  const handleReorder = (parentKey: string, fullIds: readonly string[], idx: number, delta: -1 | 1): void => {
    const nextIds = swapIds(fullIds, idx, delta);
    if (!nextIds) return;
    void runMutation(async () => {
      await reorderNodes(parentKey, nextIds);
    }, '调整顺序失败');
  };

  const handleCreateBeat = (actId: string, sceneId: string | null): void => {
    void runMutation(async () => {
      const created = await addBeat({ title: '未命名瞬间', actId, sceneId, source: 'desk' });
      onSelectBeat(created.id);
      pushToast({ message: '已新建瞬间，可在右侧继续补充细节', tone: 'success' });
    }, '新建瞬间失败');
  };

  const renderBeatRow = (beat: BeatRecord, parentKey: string, siblingIds: readonly string[], idx: number) => (
    <li key={beat.id} className={selectedBeatId === beat.id ? 'outliner-beat is-selected' : 'outliner-beat'}>
      <button type="button" className="outliner-beat-btn" onClick={() => onSelectBeat(beat.id)}>
        <span className="outliner-beat-date">{beat.date || '待补'}</span>
        <span className="outliner-beat-title">{getNodeLabel(beat)}</span>
      </button>
      <div className="outliner-mini-actions">
        <button type="button" className="outliner-icon-btn" aria-label={`上移瞬间：${getNodeLabel(beat)}`} disabled={locked || idx === 0} onClick={() => handleReorder(parentKey, siblingIds, idx, -1)}>↑</button>
        <button type="button" className="outliner-icon-btn" aria-label={`下移瞬间：${getNodeLabel(beat)}`} disabled={locked || idx === siblingIds.length - 1} onClick={() => handleReorder(parentKey, siblingIds, idx, 1)}>↓</button>
        <button
          type="button"
          className="outliner-icon-btn"
          title="移回收件箱"
          aria-label={`移回收件箱：${getNodeLabel(beat)}`}
          disabled={locked}
          onClick={() => void runMutation(async () => { await moveNode(beat.id, 'inbox'); pushUndoToast(`已将「${getNodeLabel(beat)}」移回收件箱`); }, '移回收件箱失败')}
        >
          ↩
        </button>
      </div>
    </li>
  );

  return (
    <aside className="tt-card tt-card-glass desk-outliner" aria-label="档案大纲">
      <div className="outliner-inbox-block">
        <button
          type="button"
          className={activePane === 'inbox' ? 'outliner-inbox-btn is-active' : 'outliner-inbox-btn'}
          aria-pressed={activePane === 'inbox'}
          onClick={onOpenInbox}
        >
          <span>收件箱</span>
          <span className="outliner-badge" data-testid="outliner-inbox-count">
            {inboxBeats.length}
          </span>
        </button>
        {inboxBeats.length > 0 ? (
          <ul className="outliner-inbox-list" aria-label="收件箱条目">
            {inboxBeats.map((beat) => (
              <li key={beat.id} className={selectedBeatId === beat.id ? 'outliner-beat is-selected' : 'outliner-beat'}>
                <button type="button" className="outliner-beat-btn" onClick={() => onSelectBeat(beat.id)}>
                  <span className="outliner-beat-date">{beat.date || '待补'}</span>
                  <span className="outliner-beat-title">{getNodeLabel(beat)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="outliner-tree-head">
        <h2 className="outliner-section-label">幕与场大纲</h2>
        <button
          type="button"
          className="tt-btn outliner-sm-btn"
          disabled={locked}
          onClick={() => {
            setFormError(null);
            setActiveForm(activeForm?.kind === 'new-act' ? null : { kind: 'new-act' });
          }}
        >
          + 新建幕
        </button>
      </div>

      {activeForm?.kind === 'new-act' ? (
        <InlineGroupForm
          key="new-act"
          heading="新建一幕"
          initial={{ title: '', start: '', end: '', summary: '' }}
          saving={busy}
          error={formError}
          onCancel={() => setActiveForm(null)}
          onSubmit={(draft) => void handleGroupSubmit(draft)}
        />
      ) : null}

      <div className="outliner-tree">
        {acts.map((act, actIdx) => {
          const isCollapsed = collapsed.has(act.id);
          // B5.3：操作完整 act 子节点有序 ID 列表（含场与直属瞬间），避免手动 order 碰撞
          const actChildren = listChildren(archive, act.id);
          const actChildIds = actChildren.map((child) => child.id);

          return (
            <section key={act.id} className="outliner-act">
              <div className="outliner-row">
                <button type="button" className="outliner-toggle" aria-expanded={!isCollapsed} onClick={() => toggleCollapse(act.id)}>
                  <span aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>
                  <span className="outliner-node-title">{act.title || '未命名幕'}</span>
                  <span className="outliner-span">{formatDateSpan(act.start, act.end)}</span>
                </button>
                <div className="outliner-mini-actions">
                  <button type="button" className="outliner-icon-btn" aria-label={`上移幕：${act.title}`} disabled={locked || actIdx === 0} onClick={() => handleReorder('root', actIds, actIdx, -1)}>↑</button>
                  <button type="button" className="outliner-icon-btn" aria-label={`下移幕：${act.title}`} disabled={locked || actIdx === actIds.length - 1} onClick={() => handleReorder('root', actIds, actIdx, 1)}>↓</button>
                  <button type="button" className="outliner-text-btn" disabled={locked} onClick={() => { setFormError(null); setActiveForm({ kind: 'new-scene', actId: act.id }); }}>+ 场</button>
                  <button type="button" className="outliner-text-btn" disabled={locked} onClick={() => handleCreateBeat(act.id, null)}>+ 瞬间</button>
                  <button type="button" className="outliner-text-btn" disabled={locked} onClick={() => { setFormError(null); setActiveForm({ kind: 'edit-act', act }); }}>改</button>
                  <DeleteTrigger
                    confirming={confirmDeleteId === act.id}
                    disabled={locked}
                    onStart={() => setConfirmDeleteId(act.id)}
                    onCancel={() => setConfirmDeleteId(null)}
                    onConfirm={() =>
                      void runMutation(async () => {
                        await deleteAct(act.id);
                        setConfirmDeleteId(null);
                        pushUndoToast(`已删除幕「${act.title}」，其下瞬间已回收到收件箱`);
                      }, '删除幕失败')
                    }
                  />
                </div>
              </div>

              {activeForm?.kind === 'edit-act' && activeForm.act.id === act.id ? (
                <InlineGroupForm key={`edit-act-${act.id}`} heading={`编辑幕：${act.title}`} initial={{ title: act.title, start: act.start, end: act.end, summary: act.summary }} saving={busy} error={formError} onCancel={() => setActiveForm(null)} onSubmit={(draft) => void handleGroupSubmit(draft)} />
              ) : null}
              {activeForm?.kind === 'new-scene' && activeForm.actId === act.id ? (
                <InlineGroupForm key={`new-scene-${act.id}`} heading={`在「${act.title}」下新建场`} initial={{ title: '', start: '', end: '', summary: '' }} saving={busy} error={formError} onCancel={() => setActiveForm(null)} onSubmit={(draft) => void handleGroupSubmit(draft)} />
              ) : null}

              {!isCollapsed ? (
                <ul className="outliner-children">
                  {actChildren.map((child, childIdx) => {
                    if (isBeatNode(child)) return renderBeatRow(child, act.id, actChildIds, childIdx);
                    if (!isSceneNode(child)) return null;
                    const sceneCollapsed = collapsed.has(child.id);
                    const sceneBeats = listChildren(archive, child.id).filter(isBeatNode);
                    const sceneBeatIds = sceneBeats.map((b) => b.id);
                    return (
                      <li key={child.id} className="outliner-scene">
                        <div className="outliner-row">
                          <button type="button" className="outliner-toggle" aria-expanded={!sceneCollapsed} onClick={() => toggleCollapse(child.id)}>
                            <span aria-hidden="true">{sceneCollapsed ? '▸' : '▾'}</span>
                            <span className="outliner-node-title">{child.title || '未命名场'}</span>
                          </button>
                          <div className="outliner-mini-actions">
                            <button type="button" className="outliner-icon-btn" aria-label={`上移场：${child.title}`} disabled={locked || childIdx === 0} onClick={() => handleReorder(act.id, actChildIds, childIdx, -1)}>↑</button>
                            <button type="button" className="outliner-icon-btn" aria-label={`下移场：${child.title}`} disabled={locked || childIdx === actChildIds.length - 1} onClick={() => handleReorder(act.id, actChildIds, childIdx, 1)}>↓</button>
                            <button type="button" className="outliner-text-btn" disabled={locked} onClick={() => handleCreateBeat(act.id, child.id)}>+ 瞬间</button>
                            <button type="button" className="outliner-text-btn" disabled={locked} onClick={() => { setFormError(null); setActiveForm({ kind: 'edit-scene', scene: child }); }}>改</button>
                            <DeleteTrigger
                              confirming={confirmDeleteId === child.id}
                              disabled={locked}
                              onStart={() => setConfirmDeleteId(child.id)}
                              onCancel={() => setConfirmDeleteId(null)}
                              onConfirm={() =>
                                void runMutation(async () => {
                                  await deleteScene(child.id);
                                  setConfirmDeleteId(null);
                                  pushUndoToast(`已删除场「${child.title}」`);
                                }, '删除场失败')
                              }
                            />
                          </div>
                        </div>

                        {activeForm?.kind === 'edit-scene' && activeForm.scene.id === child.id ? (
                          <InlineGroupForm key={`edit-scene-${child.id}`} heading={`编辑场：${child.title}`} initial={{ title: child.title, start: child.start, end: child.end, summary: child.summary }} saving={busy} error={formError} onCancel={() => setActiveForm(null)} onSubmit={(draft) => void handleGroupSubmit(draft)} />
                        ) : null}

                        {!sceneCollapsed ? (
                          <ul className="outliner-scene-beats">
                            {sceneBeats.map((b, bIdx) => renderBeatRow(b, child.id, sceneBeatIds, bIdx))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    </aside>
  );
}
