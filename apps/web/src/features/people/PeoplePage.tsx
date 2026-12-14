import {
  type ArchiveDocument,
  computePeopleStats,
  isValidArchiveDate,
} from '@tidetrace/core';
import { type FormEvent, useMemo, useState } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import {
  getMergedPersonCategories,
  getPersonMonogram,
  resolveCategoryColor,
} from '../../lib/archive-helpers';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface PeoplePageProps {
  readonly archive: ArchiveDocument;
}

export function PeoplePage({ archive }: PeoplePageProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const upsertPerson = useArchiveStore((s) => s.upsertPerson);
  const pushToast = useUiStore((s) => s.pushToast);

  const [sortBy, setSortBy] = useState<'featured' | 'count'>('featured');
  const [activeCategory, setActiveCategory] = useState<string>('全部');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCategories, setNewCategories] = useState<string[]>(['朋友']);
  const [newRole, setNewRole] = useState('');
  const [newView, setNewView] = useState('');
  const [newHobbies, setNewHobbies] = useState('');
  const [newBirthday, setNewBirthday] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = useMemo(() => getMergedPersonCategories(archive), [archive]);
  const allStats = useMemo(() => computePeopleStats(archive, sortBy), [archive, sortBy]);

  const filteredStats = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return allStats.filter(({ person }) => {
      if (activeCategory !== '全部' && !person.categories.includes(activeCategory)) {
        return false;
      }
      if (!needle) return true;
      const hay = [
        person.name,
        ...person.aliases,
        person.role,
        person.view,
        ...person.categories,
      ]
        .join(' ')
        .toLocaleLowerCase();
      return hay.includes(needle);
    });
  }, [allStats, activeCategory, query]);

  const toggleNewCategory = (cat: string): void => {
    setNewCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const resetCreateForm = (): void => {
    setNewName('');
    setNewCategories(['朋友']);
    setNewRole('');
    setNewView('');
    setNewHobbies('');
    setNewBirthday('');
    setFormError(null);
  };

  const handleCreateSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly) return;
    const cleanName = newName.trim();
    if (!cleanName) {
      setFormError('请填写人物姓名。');
      return;
    }
    const cleanBirthday = newBirthday.trim();
    if (!isValidArchiveDate(cleanBirthday)) {
      setFormError('生日格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const created = await upsertPerson({
        name: cleanName,
        categories: newCategories.length > 0 ? newCategories : ['朋友'],
        role: newRole.trim(),
        view: newView.trim(),
        hobbies: newHobbies.trim(),
        birthday: cleanBirthday,
      });
      resetCreateForm();
      setCreating(false);
      pushToast({ message: `已新增人物「${created.name}」`, tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      pushToast({ message: `新增人物失败：${msg}`, tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStar = async (
    personId: string,
    name: string,
    starred: boolean,
  ): Promise<void> => {
    if (readOnly) return;
    try {
      await upsertPerson({ id: personId, name, starred: !starred });
    } catch (err) {
      pushToast({
        message: `星标更新失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    }
  };

  return (
    <section className="page-stage people-stage" aria-labelledby="people-page-heading">
      <header className="tt-card tt-card-glass page-hero-card">
        <VectorIcon id="constellationCorner" />
        <div className="page-hero-top">
          <div>
            <p className="tt-card-eyebrow">03 · PEOPLE</p>
            <h1 id="people-page-heading" className="page-title">
              生命里的人
            </h1>
            <p className="page-lead">
              共记录 {allStats.length} 位同行者，按回忆热度与共度瞬间汇成人物档案。
            </p>
          </div>
          <div className="tt-card-actions">
            <a href="#/starmap" className="tt-btn">
              人物星图
            </a>
            <button
              type="button"
              className="tt-btn primary"
              disabled={readOnly}
              aria-expanded={creating}
              onClick={() => {
                setFormError(null);
                setCreating((v) => !v);
              }}
            >
              {creating ? '收起表单' : '新增人物'}
            </button>
          </div>
        </div>
      </header>

      {creating && !readOnly ? (
        <form
          className="tt-card tt-card-glass people-create-panel"
          onSubmit={(e) => void handleCreateSubmit(e)}
        >
          <h2 className="tt-card-title">新增一位生命里的人</h2>
          <div className="form-grid-2">
            <label className="tt-field">
              <span>姓名 *</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如：林川"
              />
            </label>
            <label className="tt-field">
              <span>生日</span>
              <input
                type="text"
                value={newBirthday}
                onChange={(e) => setNewBirthday(e.target.value)}
                placeholder="YYYY-MM-DD（可留空）"
              />
            </label>
          </div>

          <div className="tt-field">
            <span>关系分类</span>
            <div className="filter-pill-row" role="group" aria-label="选择人物分类">
              {categories.map((cat) => {
                const selected = newCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    className="tt-filter-pill"
                    aria-pressed={selected}
                    onClick={() => toggleNewCategory(cat)}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid-2">
            <label className="tt-field">
              <span>身份与相处</span>
              <input
                type="text"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="例如：大学同窗、老邻居"
              />
            </label>
            <label className="tt-field">
              <span>爱好</span>
              <input
                type="text"
                value={newHobbies}
                onChange={(e) => setNewHobbies(e.target.value)}
                placeholder="例如：跑步、手冲咖啡"
              />
            </label>
          </div>

          <label className="tt-field">
            <span>印象与念想</span>
            <textarea
              rows={2}
              value={newView}
              onChange={(e) => setNewView(e.target.value)}
              placeholder="一句想起 TA 时脑海里最先浮现的画面"
            />
          </label>

          {formError ? (
            <p className="tt-form-error" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="tt-card-actions">
            <button type="submit" className="tt-btn primary" disabled={saving}>
              {saving ? '正在保存…' : '保存人物'}
            </button>
            <button
              type="button"
              className="tt-btn ghost"
              disabled={saving}
              onClick={() => {
                resetCreateForm();
                setCreating(false);
              }}
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      <div className="page-toolbar tt-card tt-card-glass" role="region" aria-label="人物筛选与排序">
        <div className="toolbar-row">
          <input
            type="search"
            className="tt-input toolbar-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索姓名、昵称、身份或印象…"
            aria-label="搜索人物"
          />

          <div className="segmented-toggle" role="group" aria-label="排序方式">
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={sortBy === 'featured'}
              onClick={() => setSortBy('featured')}
            >
              精选优先
            </button>
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={sortBy === 'count'}
              onClick={() => setSortBy('count')}
            >
              瞬间最多
            </button>
          </div>
        </div>

        <div className="filter-pill-row" role="group" aria-label="按分类筛选人物">
          {['全部', ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              className="tt-filter-pill"
              aria-pressed={activeCategory === cat}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {allStats.length === 0 ? (
        <div className="tt-card tt-card-glass page-empty-card">
          <VectorIcon id="emptyBook" width={44} height={44} />
          <h2 className="tt-card-title">还没有记录同行的人物</h2>
          <p className="tt-card-meta">点击上方「新增人物」，把值得记住的名字写进档案。</p>
        </div>
      ) : filteredStats.length === 0 ? (
        <div className="tt-card tt-card-glass page-empty-card">
          <p className="tt-card-title">没有符合当前筛选条件的人物</p>
          <button
            type="button"
            className="tt-btn"
            onClick={() => {
              setActiveCategory('全部');
              setQuery('');
            }}
          >
            清空筛选
          </button>
        </div>
      ) : (
        <div className="people-grid" aria-label="人物卡片列表">
          {filteredStats.map(({ person, count, featured }) => {
            const accent = resolveCategoryColor(
              person.categories[0] ?? '其他',
              archive.meta.personCategoryColors,
            );
            return (
              <article key={person.id} className="tt-card tt-card-glass person-card">
                <a
                  href={`#/person/${encodeURIComponent(person.id)}`}
                  className="person-card-link"
                >
                  <div className="person-card-head">
                    {person.avatar ? (
                      <MediaImage
                        media={person.avatar}
                        alt={person.name}
                        className="person-avatar"
                      />
                    ) : (
                      <div
                        className="person-avatar person-avatar-mono"
                        style={{ borderColor: accent }}
                      >
                        {getPersonMonogram(person.name)}
                      </div>
                    )}
                    <div className="person-card-ident">
                      <h2 className="tt-card-title">{person.name}</h2>
                      <p className="tt-card-meta">
                        {count} 条瞬间{featured > 0 ? ` · 精选 ${featured}` : ''}
                      </p>
                    </div>
                  </div>

                  {person.categories.length > 0 ? (
                    <div className="drawer-pill-list">
                      {person.categories.map((cat) => (
                        <span
                          key={cat}
                          className="tt-cat-chip"
                          style={{
                            borderColor: resolveCategoryColor(
                              cat,
                              archive.meta.personCategoryColors,
                            ),
                          }}
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {person.role ? <p className="person-card-role">{person.role}</p> : null}
                </a>

                <button
                  type="button"
                  className={person.starred ? 'person-star-btn is-starred' : 'person-star-btn'}
                  disabled={readOnly}
                  aria-pressed={person.starred}
                  aria-label={person.starred ? `取消星标：${person.name}` : `设为星标：${person.name}`}
                  onClick={() => void handleToggleStar(person.id, person.name, person.starred)}
                >
                  {person.starred ? '★' : '☆'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
