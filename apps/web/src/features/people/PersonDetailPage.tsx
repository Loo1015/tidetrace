import {
  type ArchiveDocument,
  type BeatRecord,
  compareBeatsByDate,
  isValidArchiveDate,
} from '@tidetrace/core';
import { type FormEvent, useMemo, useState } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import {
  buildBeatLightboxItems,
  getMergedPersonCategories,
  getPersonMonogram,
  isVisualMedia,
  resolveCategoryColor,
  splitDelimitedTokens,
} from '../../lib/archive-helpers';
import { useArchiveStore } from '../../stores/archive-store';
import { navigateTo } from '../../stores/router';
import { useUiStore } from '../../stores/ui-store';

export interface PersonDetailPageProps {
  readonly archive: ArchiveDocument;
  readonly personId: string;
}

export function PersonDetailPage({ archive, personId }: PersonDetailPageProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const upsertPerson = useArchiveStore((s) => s.upsertPerson);
  const deletePerson = useArchiveStore((s) => s.deletePerson);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);

  const openDrawer = useUiStore((s) => s.openDrawer);
  const openLightbox = useUiStore((s) => s.openLightbox);
  const pushToast = useUiStore((s) => s.pushToast);

  const person = useMemo(
    () => archive.persons.find((p) => p.id === personId),
    [archive.persons, personId],
  );
  const categories = useMemo(() => getMergedPersonCategories(archive), [archive]);
  const actTitleMap = useMemo(
    () => new Map(archive.acts.map((a) => [a.id, a.title])),
    [archive.acts],
  );
  const linkedBeats = useMemo(
    () =>
      person
        ? archive.beats.filter((b) => b.people.includes(person.id)).sort(compareBeatsByDate)
        : [],
    [archive.beats, person],
  );

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [role, setRole] = useState('');
  const [view, setView] = useState('');
  const [hobbies, setHobbies] = useState('');
  const [birthday, setBirthday] = useState('');
  const [contact, setContact] = useState('');

  if (!person) {
    return (
      <section className="page-stage">
        <div className="tt-card tt-card-glass page-empty-card">
          <VectorIcon id="emptyBook" width={44} height={44} />
          <h1 className="tt-card-title">找不到该人物</h1>
          <p className="tt-card-meta">该人物档案可能已被删除或链接无效。</p>
          <div className="tt-card-actions">
            <a href="#/people" className="tt-btn primary">
              返回人物列表
            </a>
          </div>
        </div>
      </section>
    );
  }

  const accent = resolveCategoryColor(
    person.categories[0] ?? '其他',
    archive.meta.personCategoryColors,
  );

  const startEdit = (): void => {
    setName(person.name);
    setAliasesText(person.aliases.join('、'));
    setSelectedCategories([...person.categories]);
    setRole(person.role);
    setView(person.view);
    setHobbies(person.hobbies);
    setBirthday(person.birthday);
    setContact(person.contact);
    setFormError(null);
    setConfirmDelete(false);
    setEditing(true);
  };

  const toggleCategory = (cat: string): void => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const handleSave = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('人物姓名不能为空。');
      return;
    }
    const cleanBirthday = birthday.trim();
    if (!isValidArchiveDate(cleanBirthday)) {
      setFormError('生日格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await upsertPerson({
        id: person.id,
        name: cleanName,
        aliases: splitDelimitedTokens(aliasesText),
        categories: selectedCategories,
        role: role.trim(),
        view: view.trim(),
        hobbies: hobbies.trim(),
        birthday: cleanBirthday,
        contact: contact.trim(),
      });
      setEditing(false);
      pushToast({ message: `已更新「${cleanName}」的档案`, tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      pushToast({ message: `保存失败：${msg}`, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStar = async (): Promise<void> => {
    if (readOnly || submitting) return;
    try {
      await upsertPerson({ id: person.id, name: person.name, starred: !person.starred });
    } catch (err) {
      pushToast({
        message: `星标更新失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    }
  };

  const handleDelete = async (): Promise<void> => {
    if (readOnly) return;
    const deletedName = person.name;
    setSubmitting(true);
    try {
      await deletePerson(person.id);
      navigateTo('#/people');
      pushToast({
        message: `已删除人物「${deletedName}」`,
        tone: 'info',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            const ok = await undoLastChange();
            if (ok) {
              pushToast({ message: `已恢复「${deletedName}」`, tone: 'success' });
            }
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

  const handleOpenMedia = (beat: BeatRecord): void => {
    const actTitle = beat.actId ? actTitleMap.get(beat.actId) : undefined;
    const items = buildBeatLightboxItems(beat, actTitle);
    if (items.length > 0) {
      openLightbox({ items, index: 0 });
    }
  };

  return (
    <section className="page-stage person-detail-stage" aria-labelledby="person-detail-heading">
      <div className="page-breadcrumb">
        <a href="#/people" className="tt-btn ghost">
          ← 返回人物列表
        </a>
        <a href="#/starmap" className="tt-btn ghost">
          查看人物星图
        </a>
      </div>

      <article className="tt-card tt-card-glass person-profile-card">
        <VectorIcon id="constellationCorner" />

        <div className="person-profile-head">
          {person.avatar ? (
            <MediaImage media={person.avatar} alt={person.name} className="person-avatar-lg" />
          ) : (
            <div
              className="person-avatar-lg person-avatar-mono"
              style={{ borderColor: accent }}
            >
              {getPersonMonogram(person.name)}
            </div>
          )}

          <div className="person-profile-ident">
            <p className="tt-card-eyebrow">03 · PERSON</p>
            <h1 id="person-detail-heading" className="page-title">
              {person.name}
            </h1>
            {person.aliases.length > 0 ? (
              <p className="tt-card-meta">称呼：{person.aliases.join('、')}</p>
            ) : null}
            <div className="drawer-pill-list">
              {person.categories.map((cat) => (
                <span
                  key={cat}
                  className="tt-cat-chip"
                  style={{
                    borderColor: resolveCategoryColor(cat, archive.meta.personCategoryColors),
                  }}
                >
                  {cat}
                </span>
              ))}
            </div>
          </div>

          <div className="tt-card-actions">
            <button
              type="button"
              className="tt-btn"
              disabled={readOnly || submitting}
              aria-pressed={person.starred}
              onClick={() => void handleToggleStar()}
            >
              {person.starred ? '★ 已星标' : '☆ 设为星标'}
            </button>
            {!readOnly && !editing ? (
              <button type="button" className="tt-btn" onClick={startEdit}>
                编辑资料
              </button>
            ) : null}
          </div>
        </div>

        {editing && !readOnly ? (
          <form className="drawer-form" onSubmit={(e) => void handleSave(e)}>
            <div className="form-grid-2">
              <label className="tt-field">
                <span>姓名 *</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="tt-field">
                <span>别名 / 昵称（顿号或逗号分隔）</span>
                <input
                  type="text"
                  value={aliasesText}
                  onChange={(e) => setAliasesText(e.target.value)}
                />
              </label>
            </div>

            <div className="tt-field">
              <span>关系分类</span>
              <div className="filter-pill-row" role="group" aria-label="编辑关系分类">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="tt-filter-pill"
                    aria-pressed={selectedCategories.includes(cat)}
                    onClick={() => toggleCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <label className="tt-field">
              <span>身份与关系</span>
              <input type="text" value={role} onChange={(e) => setRole(e.target.value)} />
            </label>

            <label className="tt-field">
              <span>印象与回忆</span>
              <textarea rows={3} value={view} onChange={(e) => setView(e.target.value)} />
            </label>

            <div className="form-grid-3">
              <label className="tt-field">
                <span>爱好</span>
                <input type="text" value={hobbies} onChange={(e) => setHobbies(e.target.value)} />
              </label>
              <label className="tt-field">
                <span>生日</span>
                <input
                  type="text"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  placeholder="YYYY-MM-DD"
                />
              </label>
              <label className="tt-field">
                <span>联络方式</span>
                <input type="text" value={contact} onChange={(e) => setContact(e.target.value)} />
              </label>
            </div>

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
            {person.role ? <p className="page-lead">{person.role}</p> : null}
            {person.view ? <blockquote className="drawer-quote">{person.view}</blockquote> : null}

            <dl className="tt-card-facts">
              {person.hobbies ? (
                <>
                  <dt>爱好</dt>
                  <dd>{person.hobbies}</dd>
                </>
              ) : null}
              {person.birthday ? (
                <>
                  <dt>生日</dt>
                  <dd>{person.birthday}</dd>
                </>
              ) : null}
              {person.contact ? (
                <>
                  <dt>联络</dt>
                  <dd>{person.contact}</dd>
                </>
              ) : null}
            </dl>

            {!readOnly ? (
              <div className="person-danger-row">
                {confirmDelete ? (
                  <div className="drawer-confirm-delete">
                    <span className="tt-card-meta">确认删除该人物并解除其瞬间关联？</span>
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
                    删除人物
                  </button>
                )}
              </div>
            ) : null}
          </>
        )}
      </article>

      <section className="act-section" aria-label="共同瞬间">
        <header className="act-section-head">
          <h2 className="act-section-title">一起经历的瞬间</h2>
          <span className="tt-card-meta">{linkedBeats.length} 条</span>
        </header>

        {linkedBeats.length === 0 ? (
          <div className="tt-card tt-card-glass page-empty-card">
            <p className="tt-card-meta">还没有关联到 {person.name} 的瞬间。</p>
          </div>
        ) : (
          <div className="act-beat-grid">
            {linkedBeats.map((beat) => {
              const firstVisual = beat.media.find(isVisualMedia) ?? null;
              const excerpt = beat.story.happened || beat.story.felt || beat.story.later || '';
              return (
                <article key={beat.id} className="tt-card tt-card-glass act-beat-card">
                  {firstVisual ? (
                    <button
                      type="button"
                      className="beat-thumb-btn"
                      aria-label={`查看大图：${firstVisual.caption || beat.title}`}
                      onClick={() => handleOpenMedia(beat)}
                    >
                      <MediaImage
                        media={firstVisual}
                        alt={firstVisual.caption || beat.title || person.name}
                        className="beat-thumb-frame"
                      />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="beat-body-btn"
                    onClick={() => openDrawer({ kind: 'beat', beatId: beat.id })}
                  >
                    <div className="beat-body-meta">
                      <span>{beat.date || '日期未填'}</span>
                      {beat.place ? <span>· {beat.place}</span> : null}
                      {beat.featured ? <span className="tt-card-badge">精选</span> : null}
                    </div>
                    <h3 className="tt-card-title">{beat.title || '未命名瞬间'}</h3>
                    {excerpt ? <p className="beat-body-excerpt">{excerpt}</p> : null}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
