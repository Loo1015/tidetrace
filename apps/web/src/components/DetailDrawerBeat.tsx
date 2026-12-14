import { type ArchiveDocument, isValidArchiveDate } from '@tidetrace/core';
import { THEMES } from '@tidetrace/ui-tokens';
import { type FormEvent, useMemo, useState } from 'react';
import {
  buildBeatLightboxItems,
  resolveCategoryColor,
  splitDelimitedTokens,
} from '../lib/archive-helpers';
import { useArchiveStore } from '../stores/archive-store';
import { navigateTo } from '../stores/router';
import { useUiStore } from '../stores/ui-store';
import { MediaImage } from './MediaImage';

export interface DetailDrawerBeatProps {
  readonly archive: ArchiveDocument;
  readonly beatId: string;
}

export function DetailDrawerBeat({ archive, beatId }: DetailDrawerBeatProps) {
  const theme = useUiStore((s) => s.theme);
  const openLightbox = useUiStore((s) => s.openLightbox);
  const closeDrawer = useUiStore((s) => s.closeDrawer);
  const pushToast = useUiStore((s) => s.pushToast);

  const readOnly = useArchiveStore((s) => s.readOnly);
  const updateBeat = useArchiveStore((s) => s.updateBeat);
  const deleteBeat = useArchiveStore((s) => s.deleteBeat);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);

  const beat = useMemo(() => archive.beats.find((b) => b.id === beatId), [archive.beats, beatId]);
  const parentAct = useMemo(
    () => (beat?.actId ? archive.acts.find((a) => a.id === beat.actId) : undefined),
    [archive.acts, beat],
  );
  const parentScene = useMemo(
    () => (beat?.sceneId ? archive.scenes.find((s) => s.id === beat.sceneId) : undefined),
    [archive.scenes, beat],
  );
  const linkedPeople = useMemo(() => {
    if (!beat) return [];
    const personMap = new Map(archive.persons.map((p) => [p.id, p]));
    return beat.people
      .map((id) => personMap.get(id))
      .filter((p): p is NonNullable<typeof p> => p !== undefined);
  }, [archive.persons, beat]);

  const lightboxItems = useMemo(
    () => (beat ? buildBeatLightboxItems(beat, parentAct?.title) : []),
    [beat, parentAct?.title],
  );

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState(beat?.title ?? '');
  const [date, setDate] = useState(beat?.date ?? '');
  const [place, setPlace] = useState(beat?.place ?? '');
  const [happened, setHappened] = useState(beat?.story.happened ?? '');
  const [felt, setFelt] = useState(beat?.story.felt ?? '');
  const [later, setLater] = useState(beat?.story.later ?? '');
  const [tagsText, setTagsText] = useState(beat?.tags.join('、') ?? '');
  const [featured, setFeatured] = useState(beat?.featured ?? false);

  if (!beat) {
    return (
      <div className="drawer-empty">
        <p className="tt-card-title">未找到目标内容</p>
        <p className="tt-card-meta">这条瞬间可能已被删除或移除。</p>
      </div>
    );
  }

  const startEditing = (): void => {
    setTitle(beat.title);
    setDate(beat.date);
    setPlace(beat.place);
    setHappened(beat.story.happened);
    setFelt(beat.story.felt);
    setLater(beat.story.later);
    setTagsText(beat.tags.join('、'));
    setFeatured(beat.featured);
    setFormError(null);
    setConfirmDelete(false);
    setEditing(true);
  };

  const handleSave = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const nextDate = date.trim();
    if (!isValidArchiveDate(nextDate)) {
      setFormError('日期格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await updateBeat(beat.id, {
        title: title.trim(),
        date: nextDate,
        place: place.trim(),
        story: { happened: happened.trim(), felt: felt.trim(), later: later.trim() },
        tags: splitDelimitedTokens(tagsText),
        featured,
      });
      setEditing(false);
      pushToast({ message: '已保存瞬间修改', tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      pushToast({ message: `保存失败：${msg}`, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (): Promise<void> => {
    setSubmitting(true);
    try {
      await deleteBeat(beat.id);
      closeDrawer();
      pushToast({
        message: `已删除「${beat.title || '未命名瞬间'}」`,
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
      setSubmitting(false);
    }
  };

  const themeMeta = THEMES[theme];
  const storyParts = [
    { key: 'happened', label: '发生了什么', text: beat.story.happened },
    { key: 'felt', label: '当时的感受', text: beat.story.felt },
    { key: 'later', label: '后来的回响', text: beat.story.later },
  ];

  return (
    <div className="drawer-entity">
      <div className="drawer-meta-row">
        <span className="drawer-date">{beat.date || '日期未填'}</span>
        {beat.place ? <span className="drawer-place">{beat.place}</span> : null}
        {beat.featured ? <span className="tt-card-badge">精选</span> : null}
      </div>

      <div className="drawer-crumbs">
        {parentAct ? (
          <>
            <button
              type="button"
              className="drawer-crumb-btn"
              onClick={() => {
                closeDrawer();
                navigateTo(`#/act/${encodeURIComponent(parentAct.id)}`);
              }}
            >
              {parentAct.title || '未命名幕'}
            </button>
            {parentScene ? <span className="drawer-crumb-sep">/ {parentScene.title}</span> : null}
          </>
        ) : (
          <span className="drawer-crumb-sep">收件箱 · 尚未归位</span>
        )}
      </div>

      <h2 className="drawer-title">{beat.title || '未命名瞬间'}</h2>

      {editing ? (
        <form className="drawer-form" onSubmit={(e) => void handleSave(e)}>
          <label className="tt-field">
            <span>标题</span>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="drawer-form-row">
            <label className="tt-field">
              <span>日期</span>
              <input
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                placeholder="YYYY-MM-DD"
              />
            </label>
            <label className="tt-field">
              <span>地点</span>
              <input type="text" value={place} onChange={(e) => setPlace(e.target.value)} />
            </label>
          </div>
          <label className="tt-field">
            <span>发生了什么</span>
            <textarea rows={3} value={happened} onChange={(e) => setHappened(e.target.value)} />
          </label>
          <label className="tt-field">
            <span>当时的感受</span>
            <textarea rows={2} value={felt} onChange={(e) => setFelt(e.target.value)} />
          </label>
          <label className="tt-field">
            <span>后来的回响</span>
            <textarea rows={2} value={later} onChange={(e) => setLater(e.target.value)} />
          </label>
          <label className="tt-field">
            <span>标签（逗号或顿号分隔）</span>
            <input type="text" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
          </label>
          <label className="tt-check">
            <input
              type="checkbox"
              checked={featured}
              onChange={(e) => setFeatured(e.target.checked)}
            />
            <span>标记为精选瞬间</span>
          </label>
          {formError ? (
            <p className="tt-form-error" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="tt-card-actions">
            <button type="submit" className="tt-btn primary" disabled={submitting}>
              {submitting ? '正在保存…' : '保存修改'}
            </button>
            <button
              type="button"
              className="tt-btn ghost"
              disabled={submitting}
              onClick={() => setEditing(false)}
            >
              取消
            </button>
          </div>
        </form>
      ) : (
        <>
          {lightboxItems.length > 0 ? (
            <div className="drawer-media-grid" aria-label="影像记录">
              {lightboxItems.map((item, idx) => (
                <button
                  key={item.media.id}
                  type="button"
                  className="drawer-media-btn"
                  aria-label={`查看大图：${item.media.caption || beat.title || '照片'}`}
                  onClick={() => openLightbox({ items: lightboxItems, index: idx })}
                >
                  <MediaImage
                    media={item.media}
                    alt={item.media.caption || beat.title || '影像'}
                    className="drawer-media-frame"
                  />
                  {item.media.caption ? (
                    <span className="drawer-media-caption">{item.media.caption}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          <div className="drawer-story" aria-label="三段式故事">
            {storyParts.map((part, idx) => {
              if (!part.text.trim()) return null;
              const numBadge = themeMeta.storyNum[idx];
              return (
                <section key={part.key} className="drawer-story-block">
                  <header className="drawer-story-head">
                    {numBadge ? <span className="drawer-story-num">{numBadge}</span> : null}
                    <h3 className="drawer-story-label">{part.label}</h3>
                  </header>
                  <p className="drawer-story-text">{part.text}</p>
                </section>
              );
            })}
          </div>

          {linkedPeople.length > 0 ? (
            <section className="drawer-section">
              <h3 className="drawer-section-title">{themeMeta.peopleLabel}</h3>
              <div className="drawer-pill-list">
                {linkedPeople.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    className="drawer-person-pill"
                    onClick={() => {
                      closeDrawer();
                      navigateTo(`#/person/${encodeURIComponent(person.id)}`);
                    }}
                  >
                    <span
                      className="person-dot"
                      style={{
                        backgroundColor: resolveCategoryColor(
                          person.categories[0] ?? '其他',
                          archive.meta.personCategoryColors,
                        ),
                      }}
                      aria-hidden="true"
                    />
                    <span>{person.name}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {beat.tags.length > 0 ? (
            <div className="drawer-tags" aria-label="标签">
              {beat.tags.map((tag) => (
                <span key={tag} className="tt-tag-chip">
                  #{tag}
                </span>
              ))}
            </div>
          ) : null}

          {!readOnly ? (
            <div className="drawer-actions">
              <button type="button" className="tt-btn" onClick={startEditing}>
                快速编辑
              </button>
              {confirmDelete ? (
                <div className="drawer-confirm-delete">
                  <button
                    type="button"
                    className="tt-btn danger"
                    disabled={submitting}
                    onClick={() => void handleDelete()}
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    className="tt-btn ghost"
                    disabled={submitting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="tt-btn ghost"
                  onClick={() => setConfirmDelete(true)}
                >
                  删除瞬间
                </button>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
