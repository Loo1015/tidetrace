import {
  type ArchiveDocument,
  compareBeatsByDate,
  isSceneNode,
  isValidArchiveDate,
  listChildren,
} from '@tidetrace/core';
import { type FormEvent, useMemo, useState } from 'react';
import { formatDateSpan, getPersonMonogram, resolveCategoryColor } from '../lib/archive-helpers';
import { useArchiveStore } from '../stores/archive-store';
import { navigateTo } from '../stores/router';
import { useUiStore } from '../stores/ui-store';
import { MediaImage } from './MediaImage';

export interface DetailDrawerActProps {
  readonly archive: ArchiveDocument;
  readonly actId: string;
}

export function DetailDrawerAct({ archive, actId }: DetailDrawerActProps) {
  const openDrawer = useUiStore((s) => s.openDrawer);
  const closeDrawer = useUiStore((s) => s.closeDrawer);

  const act = useMemo(() => archive.acts.find((a) => a.id === actId), [archive.acts, actId]);
  const scenes = useMemo(
    () => (act ? listChildren(archive, act.id).filter(isSceneNode) : []),
    [archive, act],
  );
  const beats = useMemo(
    () => (act ? archive.beats.filter((b) => b.actId === act.id).sort(compareBeatsByDate) : []),
    [archive.beats, act],
  );

  if (!act) {
    return (
      <div className="drawer-empty">
        <p className="tt-card-title">未找到目标内容</p>
        <p className="tt-card-meta">这一幕可能已被删除。</p>
      </div>
    );
  }

  return (
    <div className="drawer-entity">
      <div className="drawer-meta-row">
        <span className="drawer-date">{formatDateSpan(act.start, act.end)}</span>
        <span className="tt-card-badge">{beats.length} 条瞬间</span>
      </div>
      <h2 className="drawer-title">{act.title || '未命名幕'}</h2>
      {act.summary ? <p className="drawer-summary">{act.summary}</p> : null}

      <div className="tt-card-actions">
        <button
          type="button"
          className="tt-btn primary"
          onClick={() => {
            closeDrawer();
            navigateTo(`#/act/${encodeURIComponent(act.id)}`);
          }}
        >
          进入幕内详情
        </button>
      </div>

      {scenes.length > 0 ? (
        <section className="drawer-section">
          <h3 className="drawer-section-title">场次 ({scenes.length})</h3>
          <div className="drawer-pill-list">
            {scenes.map((scene) => (
              <span key={scene.id} className="tt-tag-chip">
                {scene.title}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="drawer-section">
        <h3 className="drawer-section-title">幕内瞬间</h3>
        {beats.length === 0 ? (
          <p className="tt-card-meta">这一幕还没有记录瞬间。</p>
        ) : (
          <ul className="drawer-beat-list">
            {beats.map((beat) => (
              <li key={beat.id}>
                <button
                  type="button"
                  className="drawer-beat-row"
                  onClick={() => openDrawer({ kind: 'beat', beatId: beat.id })}
                >
                  <span className="drawer-beat-date">{beat.date || '日期未填'}</span>
                  <span className="drawer-beat-title">{beat.title || '未命名瞬间'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export interface DetailDrawerPersonProps {
  readonly archive: ArchiveDocument;
  readonly personId: string;
}

export function DetailDrawerPerson({ archive, personId }: DetailDrawerPersonProps) {
  const openDrawer = useUiStore((s) => s.openDrawer);
  const closeDrawer = useUiStore((s) => s.closeDrawer);
  const pushToast = useUiStore((s) => s.pushToast);
  const readOnly = useArchiveStore((s) => s.readOnly);
  const upsertPerson = useArchiveStore((s) => s.upsertPerson);

  const person = useMemo(
    () => archive.persons.find((p) => p.id === personId),
    [archive.persons, personId],
  );
  const linkedBeats = useMemo(
    () =>
      person
        ? archive.beats.filter((b) => b.people.includes(person.id)).sort(compareBeatsByDate)
        : [],
    [archive.beats, person],
  );
  const [togglingStar, setTogglingStar] = useState(false);

  if (!person) {
    return (
      <div className="drawer-empty">
        <p className="tt-card-title">未找到目标内容</p>
        <p className="tt-card-meta">该人物可能已被删除。</p>
      </div>
    );
  }

  const color = resolveCategoryColor(person.categories[0] ?? '其他', archive.meta.personCategoryColors);
  const handleToggleStar = async (): Promise<void> => {
    if (readOnly || togglingStar) return;
    setTogglingStar(true);
    try {
      await upsertPerson({ id: person.id, name: person.name, starred: !person.starred });
    } catch (err) {
      pushToast({
        message: `更新星标失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setTogglingStar(false);
    }
  };

  return (
    <div className="drawer-entity">
      <div className="drawer-person-head">
        {person.avatar ? (
          <MediaImage media={person.avatar} alt={person.name} className="drawer-avatar" />
        ) : (
          <div className="drawer-avatar drawer-avatar-mono" style={{ borderColor: color }}>
            {getPersonMonogram(person.name)}
          </div>
        )}
        <div className="drawer-person-ident">
          <h2 className="drawer-title">{person.name}</h2>
          {person.aliases.length > 0 ? (
            <p className="tt-card-meta">也称：{person.aliases.join('、')}</p>
          ) : null}
          <div className="drawer-pill-list">
            {person.categories.map((cat) => (
              <span
                key={cat}
                className="tt-cat-chip"
                style={{ borderColor: resolveCategoryColor(cat, archive.meta.personCategoryColors) }}
              >
                {cat}
              </span>
            ))}
          </div>
        </div>
      </div>

      {person.role ? <p className="drawer-summary">{person.role}</p> : null}
      {person.view ? <blockquote className="drawer-quote">{person.view}</blockquote> : null}

      <dl className="tt-card-facts">
        {person.hobbies ? (<><dt>爱好</dt><dd>{person.hobbies}</dd></>) : null}
        {person.birthday ? (<><dt>生日</dt><dd>{person.birthday}</dd></>) : null}
        {person.contact ? (<><dt>联络</dt><dd>{person.contact}</dd></>) : null}
      </dl>

      <div className="tt-card-actions">
        <button
          type="button"
          className="tt-btn primary"
          onClick={() => {
            closeDrawer();
            navigateTo(`#/person/${encodeURIComponent(person.id)}`);
          }}
        >
          查看完整人物档案
        </button>
        <button
          type="button"
          className="tt-btn"
          disabled={readOnly || togglingStar}
          aria-pressed={person.starred}
          onClick={() => void handleToggleStar()}
        >
          {person.starred ? '★ 已星标' : '☆ 设为星标'}
        </button>
      </div>

      <section className="drawer-section">
        <h3 className="drawer-section-title">共同瞬间 ({linkedBeats.length})</h3>
        {linkedBeats.length === 0 ? (
          <p className="tt-card-meta">暂未关联共同瞬间。</p>
        ) : (
          <ul className="drawer-beat-list">
            {linkedBeats.slice(-6).reverse().map((beat) => (
              <li key={beat.id}>
                <button
                  type="button"
                  className="drawer-beat-row"
                  onClick={() => openDrawer({ kind: 'beat', beatId: beat.id })}
                >
                  <span className="drawer-beat-date">{beat.date || '日期未填'}</span>
                  <span className="drawer-beat-title">{beat.title || '未命名瞬间'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export interface DetailDrawerSelfProps {
  readonly archive: ArchiveDocument;
}

export function DetailDrawerSelf({ archive }: DetailDrawerSelfProps) {
  const pushToast = useUiStore((s) => s.pushToast);
  const readOnly = useArchiveStore((s) => s.readOnly);
  const updateSelfProfile = useArchiveStore((s) => s.updateSelfProfile);
  const profile = archive.meta.self ?? { name: '', bio: '', birthday: '', avatar: null };

  const [name, setName] = useState(profile.name);
  const [birthday, setBirthday] = useState(profile.birthday);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly) return;
    const cleanBirthday = birthday.trim();
    if (!isValidArchiveDate(cleanBirthday)) {
      setError('生日格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await updateSelfProfile({ name: name.trim(), birthday: cleanBirthday, bio: bio.trim() });
      pushToast({ message: '已更新我的档案', tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      pushToast({ message: `更新失败：${msg}`, tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="drawer-entity">
      <div className="drawer-meta-row">
        <span className="tt-card-badge">常明星</span>
        <span className="drawer-date">{archive.meta.title}</span>
      </div>
      <h2 className="drawer-title">{profile.name || '我自己'}</h2>
      {profile.bio ? <p className="drawer-summary">{profile.bio}</p> : null}

      <dl className="tt-card-facts">
        <dt>已记瞬间</dt>
        <dd>{archive.beats.length} 条</dd>
        <dt>同行人物</dt>
        <dd>{archive.persons.length} 位</dd>
        {profile.birthday ? (<><dt>生日</dt><dd>{profile.birthday}</dd></>) : null}
      </dl>

      {!readOnly ? (
        <form className="drawer-form" onSubmit={(e) => void handleSubmit(e)}>
          <h3 className="drawer-section-title">编辑我的档案</h3>
          <label className="tt-field">
            <span>称呼</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：苏屿" />
          </label>
          <label className="tt-field">
            <span>生日</span>
            <input type="text" value={birthday} onChange={(e) => setBirthday(e.target.value)} placeholder="YYYY-MM-DD" />
          </label>
          <label className="tt-field">
            <span>写给自己的简介</span>
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
          </label>
          {error ? <p className="tt-form-error" role="alert">{error}</p> : null}
          <div className="tt-card-actions">
            <button type="submit" className="tt-btn primary" disabled={saving}>
              {saving ? '正在保存…' : '保存档案'}
            </button>
          </div>
        </form>
      ) : (
        <p className="tt-card-meta">当前档案为只读模式，无法编辑个人资料。</p>
      )}
    </div>
  );
}
