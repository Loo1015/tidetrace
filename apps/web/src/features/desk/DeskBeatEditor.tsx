import {
  type ArchiveDocument,
  type BeatRecord,
  MAX_MEDIA,
  type MediaRef,
  ingestMediaFile,
  isActNode,
  isSceneNode,
  isValidArchiveDate,
  listChildren,
  parseExifMany,
} from '@tidetrace/core';
import { type ChangeEvent, type FormEvent, useMemo, useState } from 'react';
import { createBrowserMediaTranscoder } from '../../adapters';
import { MediaImage } from '../../components/MediaImage';
import {
  classifyUploadMediaKind,
  resolveCategoryColor,
  splitDelimitedTokens,
} from '../../lib/archive-helpers';
import type { UpdateBeatPatch } from '../../stores/archive-mutations';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface DeskBeatEditorProps {
  readonly archive: ArchiveDocument;
  readonly beat: BeatRecord;
  readonly onBackToInbox: () => void;
  readonly onDeleted: () => void;
}

type TimelineMode = 'auto' | 'true' | 'false';

function toTimelineMode(value: boolean | null | undefined): TimelineMode {
  return value === true ? 'true' : value === false ? 'false' : 'auto';
}

export function DeskBeatEditor({ archive, beat, onBackToInbox, onDeleted }: DeskBeatEditorProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const updateBeat = useArchiveStore((s) => s.updateBeat);
  const deleteBeat = useArchiveStore((s) => s.deleteBeat);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);
  const openDrawer = useUiStore((s) => s.openDrawer);
  const openLightbox = useUiStore((s) => s.openLightbox);
  const pushToast = useUiStore((s) => s.pushToast);

  // B6.2：媒体列表直接读取 live beat.media，绝不复制到文本表单 state
  const [title, setTitle] = useState(beat.title);
  const [date, setDate] = useState(beat.date);
  const [place, setPlace] = useState(beat.place);
  const [actId, setActId] = useState(beat.actId ?? '');
  const [sceneId, setSceneId] = useState(beat.sceneId ?? '');
  const [happened, setHappened] = useState(beat.story.happened);
  const [felt, setFelt] = useState(beat.story.felt);
  const [later, setLater] = useState(beat.story.later);
  const [featured, setFeatured] = useState(beat.featured);
  const [timelineMode, setTimelineMode] = useState<TimelineMode>(() => toTimelineMode(beat.onTimeline));
  const [people, setPeople] = useState<string[]>(() => [...beat.people]);
  const [tagsText, setTagsText] = useState(beat.tags.join('、'));
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const acts = useMemo(() => listChildren(archive, 'root').filter(isActNode), [archive]);
  const scenesInAct = useMemo(() => (actId ? listChildren(archive, actId).filter(isSceneNode) : []), [archive, actId]);
  const currentAct = useMemo(() => (beat.actId ? archive.acts.find((a) => a.id === beat.actId) : undefined), [archive.acts, beat.actId]);

  const togglePerson = (personId: string): void => {
    setPeople((prev) => (prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]));
  };

  const handleSave = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly || saving) return;
    const cleanDate = date.trim();
    if (!isValidArchiveDate(cleanDate)) {
      setFormError('日期格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const validPeople = new Set(archive.persons.map((p) => p.id));
      const nextActId = actId && archive.acts.some((a) => a.id === actId) ? actId : null;
      const nextSceneId =
        nextActId && sceneId && archive.scenes.some((s) => s.id === sceneId && s.actId === nextActId)
          ? sceneId
          : null;
      const onTimeline = timelineMode === 'true' ? true : timelineMode === 'false' ? false : null;

      await updateBeat(beat.id, {
        title: title.trim(),
        date: cleanDate,
        place: place.trim(),
        actId: nextActId,
        sceneId: nextSceneId,
        story: { happened: happened.trim(), felt: felt.trim(), later: later.trim() },
        featured,
        onTimeline,
        people: people.filter((pid) => validPeople.has(pid)),
        tags: splitDelimitedTokens(tagsText),
      });
      pushToast({ message: '已保存瞬间修改', tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      pushToast({ message: `保存失败：${msg}`, tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleMediaUpload = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (readOnly || files.length === 0) {
      input.value = '';
      return;
    }
    setUploading(true);
    try {
      const transcoder = createBrowserMediaTranscoder();
      const loaded: Array<{ file: File; bytes: Uint8Array; kind: ReturnType<typeof classifyUploadMediaKind> }> = [];
      for (const file of files) {
        if (file.size <= 0 || file.size > MAX_MEDIA) {
          pushToast({ message: `跳过「${file.name}」：单文件须大于 0 且不超过 64 MiB`, tone: 'warn' });
          continue;
        }
        loaded.push({ file, bytes: new Uint8Array(await file.arrayBuffer()), kind: classifyUploadMediaKind(file) });
      }
      if (loaded.length === 0) return;

      const photoSources = loaded.filter((i) => i.kind === 'photo').map((i) => ({ name: i.file.name, bytes: i.bytes }));
      const exif = photoSources.length > 0 ? await parseExifMany(photoSources) : null;
      const newRefs: MediaRef[] = [];
      const combinedMedia = new Map<string, Uint8Array>();

      for (const item of loaded) {
        try {
          const ingested = await ingestMediaFile(
            { name: item.file.name, bytes: item.bytes, mime: item.file.type || undefined },
            item.kind,
            transcoder,
          );
          newRefs.push(ingested.ref);
          for (const [hash, raw] of ingested.media) combinedMedia.set(hash, raw);
        } catch (err) {
          pushToast({
            message: `跳过无法解析的文件「${item.file.name}」：${err instanceof Error ? err.message : String(err)}`,
            tone: 'warn',
          });
        }
      }
      if (newRefs.length === 0) return;

      // B6.1：落盘前重新读取 liveBeat，避免覆盖并发媒体变更
      const liveBeat = useArchiveStore.getState().archive?.beats.find((b) => b.id === beat.id);
      if (!liveBeat) return;

      const fillDate = !liveBeat.date && !date.trim() && exif?.date && isValidArchiveDate(exif.date) ? exif.date : undefined;
      const fillPlace = !liveBeat.place && !place.trim() && exif?.place ? exif.place : undefined;
      const patch: UpdateBeatPatch = {
        media: [...liveBeat.media, ...newRefs],
        ...(fillDate ? { date: fillDate } : {}),
        ...(fillPlace ? { place: fillPlace } : {}),
      };
      await updateBeat(beat.id, patch, combinedMedia);
      if (fillDate) setDate(fillDate);
      if (fillPlace) setPlace(fillPlace);

      const filled = [fillDate ? `日期 ${fillDate}` : '', fillPlace ? `地点 ${fillPlace}` : ''].filter(Boolean);
      pushToast({
        message: filled.length
          ? `已添加 ${newRefs.length} 个文件，并从 EXIF 自动补全${filled.join('、')}`
          : `已添加 ${newRefs.length} 个媒体文件`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ message: `媒体上传失败：${err instanceof Error ? err.message : String(err)}`, tone: 'error' });
    } finally {
      input.value = '';
      setUploading(false);
    }
  };

  const mutateLiveMedia = async (
    updater: (items: readonly MediaRef[]) => MediaRef[],
    successMsg?: string,
    withUndo = false,
  ): Promise<void> => {
    if (readOnly) return;
    const liveBeat = useArchiveStore.getState().archive?.beats.find((b) => b.id === beat.id);
    if (!liveBeat) return;
    try {
      await updateBeat(beat.id, { media: updater(liveBeat.media) });
      if (successMsg) {
        pushToast({
          message: successMsg,
          tone: 'info',
          durationMs: 4200,
          action: withUndo
            ? { label: '撤回', onAction: async () => { if (await undoLastChange()) pushToast({ message: '已撤回媒体修改', tone: 'success' }); } }
            : undefined,
        });
      }
    } catch (err) {
      pushToast({ message: `更新媒体失败：${err instanceof Error ? err.message : String(err)}`, tone: 'error' });
    }
  };

  // B6.3：预览列表包含全部 photo/video（含隐藏项），便于档案主人核验
  const handlePreviewMedia = (mediaId: string): void => {
    const previewable = beat.media.filter((m) => m.kind === 'photo' || m.kind === 'video');
    const index = previewable.findIndex((m) => m.id === mediaId);
    if (index < 0) return;
    openLightbox({
      items: previewable.map((media) => ({
        media,
        beatId: beat.id,
        beatTitle: beat.title || '未命名瞬间',
        date: beat.date,
        place: beat.place,
        actTitle: currentAct?.title,
      })),
      index,
    });
  };

  const handleDeleteBeat = async (): Promise<void> => {
    if (readOnly || saving) return;
    setSaving(true);
    try {
      await deleteBeat(beat.id);
      onDeleted();
      pushToast({
        message: `已删除瞬间「${beat.title || '未命名瞬间'}」`,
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
      pushToast({ message: `删除失败：${err instanceof Error ? err.message : String(err)}`, tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="tt-card tt-card-glass desk-editor" aria-label="编辑瞬间">
      <div className="desk-editor-head">
        <div>
          <p className="tt-card-eyebrow">BEAT EDITOR</p>
          <h2 className="tt-card-title">{beat.title || '未命名瞬间'}</h2>
        </div>
        <button type="button" className="tt-btn ghost" onClick={onBackToInbox}>
          返回收件箱
        </button>
      </div>

      <form className="desk-editor-form" onSubmit={(e) => void handleSave(e)}>
        <label className="tt-field">
          <span>标题</span>
          <input type="text" value={title} disabled={readOnly} onChange={(e) => setTitle(e.target.value)} placeholder="给这段回忆起一个简短标题" />
        </label>

        <div className="form-grid-2">
          <label className="tt-field">
            <span>日期</span>
            <input type="text" value={date} disabled={readOnly} onChange={(e) => setDate(e.target.value)} placeholder="YYYY、YYYY-MM 或 YYYY-MM-DD" />
          </label>
          <label className="tt-field">
            <span>地点</span>
            <input type="text" value={place} disabled={readOnly} onChange={(e) => setPlace(e.target.value)} placeholder="城市、街道或房间" />
          </label>
        </div>

        <div className="form-grid-2">
          <label className="tt-field">
            <span>所属幕</span>
            <select value={actId} disabled={readOnly} onChange={(e) => { setActId(e.target.value); setSceneId(''); }}>
              <option value="">收件箱（暂不归位）</option>
              {acts.map((act) => (
                <option key={act.id} value={act.id}>{act.title || '未命名幕'}</option>
              ))}
            </select>
          </label>
          <label className="tt-field">
            <span>所属场</span>
            <select value={sceneId} disabled={readOnly || !actId} onChange={(e) => setSceneId(e.target.value)}>
              <option value="">直接放在幕下</option>
              {scenesInAct.map((scene) => (
                <option key={scene.id} value={scene.id}>{scene.title || '未命名场'}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="tt-field">
          <span>发生了什么</span>
          <textarea rows={4} value={happened} disabled={readOnly} onChange={(e) => setHappened(e.target.value)} />
        </label>
        <div className="form-grid-2">
          <label className="tt-field">
            <span>当时的感受</span>
            <textarea rows={3} value={felt} disabled={readOnly} onChange={(e) => setFelt(e.target.value)} />
          </label>
          <label className="tt-field">
            <span>后来的回响</span>
            <textarea rows={3} value={later} disabled={readOnly} onChange={(e) => setLater(e.target.value)} />
          </label>
        </div>

        <div className="desk-editor-flags">
          <label className="tt-check">
            <input type="checkbox" checked={featured} disabled={readOnly} onChange={(e) => setFeatured(e.target.checked)} />
            <span>标记为精选瞬间</span>
          </label>

          <div className="segmented-toggle" role="group" aria-label="时间线展示策略">
            {([['auto', '跟随精选'], ['true', '强制上时间线'], ['false', '仅留刻度点']] as const).map(([mode, label]) => (
              <button key={mode} type="button" className="tt-filter-pill" disabled={readOnly} aria-pressed={timelineMode === mode} onClick={() => setTimelineMode(mode)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="tt-field">
          <span>关联人物</span>
          <div className="filter-pill-row" role="group" aria-label="选择关联人物">
            {archive.persons.map((person) => {
              const color = resolveCategoryColor(person.categories[0] ?? '其他', archive.meta.personCategoryColors);
              return (
                <button key={person.id} type="button" className="tt-filter-pill desk-person-chip" disabled={readOnly} aria-pressed={people.includes(person.id)} onClick={() => togglePerson(person.id)}>
                  <span className="person-dot" style={{ backgroundColor: color }} aria-hidden="true" />
                  <span>{person.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="tt-field">
          <span>标签（逗号或顿号分隔）</span>
          <input type="text" value={tagsText} disabled={readOnly} onChange={(e) => setTagsText(e.target.value)} placeholder="例如：老街、一顿饭、胶片" />
        </label>

        {formError ? <p className="tt-form-error" role="alert">{formError}</p> : null}

        <div className="desk-editor-footer">
          <div className="tt-card-actions">
            <button type="submit" className="tt-btn primary" disabled={readOnly || saving}>
              {saving ? '保存中…' : '保存瞬间'}
            </button>
            <button type="button" className="tt-btn" onClick={() => openDrawer({ kind: 'beat', beatId: beat.id })}>
              速览抽屉
            </button>
          </div>
          {!readOnly ? (
            confirmDelete ? (
              <div className="desk-confirm-inline">
                <button type="button" className="tt-btn danger" disabled={saving} onClick={() => void handleDeleteBeat()}>确认删除</button>
                <button type="button" className="tt-btn ghost" disabled={saving} onClick={() => setConfirmDelete(false)}>取消</button>
              </div>
            ) : (
              <button type="button" className="tt-btn ghost" disabled={saving} onClick={() => setConfirmDelete(true)}>删除瞬间</button>
            )
          ) : null}
        </div>
      </form>

      <section className="desk-media-section" aria-label="照片与附件管理">
        <div className="desk-media-head">
          <h3 className="tt-card-title">影像与附件（{beat.media.length}）</h3>
          <label className={readOnly || uploading ? 'tt-btn is-disabled' : 'tt-btn'}>
            <span>{uploading ? '处理中…' : '+ 上传照片 / 视频 / 附件'}</span>
            <input type="file" className="desk-file-input" multiple accept="image/*,video/*,.pdf,.txt,.md,.doc,.docx" disabled={readOnly || uploading} onChange={(e) => void handleMediaUpload(e)} />
          </label>
        </div>

        {beat.media.length === 0 ? (
          <p className="tt-card-meta">暂无媒体文件。上传照片时会自动离线读取拍摄时间与地点 EXIF。</p>
        ) : (
          <ul className="desk-media-list">
            {beat.media.map((media) => {
              const isPreviewable = media.kind === 'photo' || media.kind === 'video';
              const captionVal = captionDrafts[media.id] ?? media.caption;
              return (
                <li key={media.id} className="desk-media-row">
                  {isPreviewable ? (
                    <MediaImage media={media} alt={media.caption || media.name} className="desk-media-thumb" />
                  ) : (
                    <div className="desk-media-file-badge" aria-hidden="true">附件</div>
                  )}
                  <div className="desk-media-body">
                    <div className="desk-media-meta">
                      <span className="desk-media-name">{media.name}</span>
                      <span className="tt-tag-chip">{media.kind === 'photo' ? '照片' : media.kind === 'video' ? '视频' : '附件'}</span>
                      {!media.visible ? <span className="tt-tag-chip">已隐藏</span> : null}
                    </div>
                    <input
                      type="text"
                      className="tt-input desk-caption-input"
                      value={captionVal}
                      disabled={readOnly}
                      placeholder="添加图注（失焦自动保存）"
                      aria-label={`图注：${media.name}`}
                      onChange={(e) => setCaptionDrafts((prev) => ({ ...prev, [media.id]: e.target.value }))}
                      onBlur={() => {
                        const nextCaption = captionVal.trim();
                        if (nextCaption === media.caption) return;
                        void mutateLiveMedia(
                          (items) => items.map((i) => (i.id === media.id ? { ...i, caption: nextCaption } : i)),
                          '已更新图注',
                        );
                      }}
                    />
                  </div>
                  <div className="desk-media-actions">
                    <button type="button" className="tt-btn ghost outliner-sm-btn" disabled={readOnly} onClick={() => void mutateLiveMedia((items) => items.map((i) => (i.id === media.id ? { ...i, visible: !i.visible } : i)))}>
                      {media.visible ? '隐藏' : '显示'}
                    </button>
                    <button type="button" className="tt-btn outliner-sm-btn" disabled={!isPreviewable} onClick={() => handlePreviewMedia(media.id)}>
                      预览
                    </button>
                    <button type="button" className="tt-btn ghost outliner-sm-btn" disabled={readOnly} onClick={() => void mutateLiveMedia((items) => items.filter((i) => i.id !== media.id), `已移除「${media.name}」`, true)}>
                      移除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
