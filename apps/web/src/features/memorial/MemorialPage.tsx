import {
  type ArchiveDocument,
  type BeatRecord,
  type MediaRef,
  compareBeatsByDate,
  isActNode,
  listChildren,
} from '@tidetrace/core';
import { useMemo, useState } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import { isVisualMedia } from '../../lib/archive-helpers';
import { type LightboxMediaItem, useUiStore } from '../../stores/ui-store';

export interface MemorialPageProps {
  readonly archive: ArchiveDocument;
}

type GroupMode = 'act' | 'year';
type MediaFilter = 'all' | 'photo' | 'video';

interface MemorialEntry {
  readonly key: string;
  readonly media: MediaRef;
  readonly beat: BeatRecord;
  readonly actTitle: string;
  readonly lightboxItem: LightboxMediaItem;
}

interface MemorialGroup {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly items: readonly (MemorialEntry & { readonly flatIndex: number })[];
}

function extractYearKey(date: string): string {
  const clean = date.trim();
  return /^\d{4}/.test(clean) ? clean.slice(0, 4) : '';
}

export function MemorialPage({ archive }: MemorialPageProps) {
  const privateMode = useUiStore((s) => s.privateMode);
  const togglePrivateMode = useUiStore((s) => s.togglePrivateMode);
  const openLightbox = useUiStore((s) => s.openLightbox);
  const openDrawer = useUiStore((s) => s.openDrawer);

  const [groupMode, setGroupMode] = useState<GroupMode>('act');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [query, setQuery] = useState('');

  const orderedActs = useMemo(
    () => listChildren(archive, 'root').filter(isActNode),
    [archive],
  );
  const actTitleMap = useMemo(
    () => new Map(orderedActs.map((act) => [act.id, act.title || '未命名幕'])),
    [orderedActs],
  );
  const personNameMap = useMemo(
    () => new Map(archive.persons.map((p) => [p.id, [p.name, ...p.aliases].join(' ')])),
    [archive.persons],
  );

  // 收集全部可见影像（photo / video，严格排除 attachment — B8）
  const allEntries = useMemo<MemorialEntry[]>(() => {
    const out: MemorialEntry[] = [];
    for (const beat of archive.beats) {
      const actTitle = beat.actId ? actTitleMap.get(beat.actId) ?? '' : '尚未归位';
      for (const media of beat.media) {
        if (!isVisualMedia(media)) continue;
        out.push({
          key: `${beat.id}:${media.id}`,
          media,
          beat,
          actTitle,
          lightboxItem: {
            media,
            beatId: beat.id,
            beatTitle: beat.title || '未命名瞬间',
            date: beat.date,
            place: beat.place,
            actTitle,
          },
        });
      }
    }
    return out;
  }, [archive.beats, actTitleMap]);

  const filteredEntries = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return allEntries.filter((entry) => {
      if (mediaFilter !== 'all' && entry.media.kind !== mediaFilter) return false;
      if (!needle) return true;
      const peopleText = entry.beat.people
        .map((id) => personNameMap.get(id) ?? '')
        .join(' ');
      const hay = [
        entry.media.caption,
        entry.media.name,
        entry.beat.title,
        entry.beat.place,
        entry.beat.date,
        entry.actTitle,
        ...entry.beat.tags,
        peopleText,
      ]
        .join(' ')
        .toLocaleLowerCase();
      return hay.includes(needle);
    });
  }, [allEntries, mediaFilter, query, personNameMap]);

  // 先按当前分组模式完整归组，再按屏幕视觉顺序展平生成 Lightbox 序列（Improvement 2）
  const { groups, orderedLightboxItems } = useMemo(() => {
    const rawGroups: Array<{ id: string; title: string; subtitle: string; items: MemorialEntry[] }> =
      [];

    if (groupMode === 'act') {
      const byAct = new Map<string, MemorialEntry[]>();
      const unassigned: MemorialEntry[] = [];

      for (const entry of filteredEntries) {
        if (entry.beat.actId && actTitleMap.has(entry.beat.actId)) {
          const list = byAct.get(entry.beat.actId);
          if (list) list.push(entry);
          else byAct.set(entry.beat.actId, [entry]);
        } else {
          unassigned.push(entry);
        }
      }

      for (const act of orderedActs) {
        const items = byAct.get(act.id);
        if (!items || items.length === 0) continue;
        items.sort((a, b) => compareBeatsByDate(a.beat, b.beat));
        rawGroups.push({
          id: `act:${act.id}`,
          title: act.title || '未命名幕',
          subtitle: `${items.length} 件影像`,
          items,
        });
      }

      if (unassigned.length > 0) {
        unassigned.sort((a, b) => compareBeatsByDate(a.beat, b.beat));
        rawGroups.push({
          id: 'act:inbox',
          title: '尚未归位',
          subtitle: `${unassigned.length} 件收件箱影像`,
          items: unassigned,
        });
      }
    } else {
      const byYear = new Map<string, MemorialEntry[]>();
      const undated: MemorialEntry[] = [];

      for (const entry of filteredEntries) {
        const year = extractYearKey(entry.beat.date);
        if (year) {
          const list = byYear.get(year);
          if (list) list.push(entry);
          else byYear.set(year, [entry]);
        } else {
          undated.push(entry);
        }
      }

      const sortedYears = [...byYear.keys()].sort((a, b) => b.localeCompare(a));
      for (const year of sortedYears) {
        const items = byYear.get(year)!;
        items.sort((a, b) => compareBeatsByDate(a.beat, b.beat));
        rawGroups.push({
          id: `year:${year}`,
          title: `${year} 年`,
          subtitle: `${items.length} 件影像`,
          items,
        });
      }

      if (undated.length > 0) {
        rawGroups.push({
          id: 'year:undated',
          title: '日期未填',
          subtitle: `${undated.length} 件影像`,
          items: undated,
        });
      }
    }

    let flatCursor = 0;
    const finalizedGroups: MemorialGroup[] = rawGroups.map((group) => ({
      id: group.id,
      title: group.title,
      subtitle: group.subtitle,
      items: group.items.map((item) => ({
        ...item,
        flatIndex: flatCursor++,
      })),
    }));

    const flatItems = finalizedGroups.flatMap((g) => g.items.map((i) => i.lightboxItem));
    return { groups: finalizedGroups, orderedLightboxItems: flatItems };
  }, [filteredEntries, groupMode, orderedActs, actTitleMap]);

  const photoCount = useMemo(
    () => allEntries.filter((e) => e.media.kind === 'photo').length,
    [allEntries],
  );
  const videoCount = allEntries.length - photoCount;

  return (
    <section className="page-stage memorial-stage" aria-labelledby="memorial-page-heading">
      <header className="tt-card tt-card-glass page-hero-card">
        <VectorIcon id="constellationCorner" />
        <p className="tt-card-eyebrow">05 · MEMORIAL</p>
        <h1 id="memorial-page-heading" className="page-title">
          纪念馆
        </h1>
        <p className="page-lead">
          共珍藏 {allEntries.length} 件视觉记忆（照片 {photoCount}
          {videoCount > 0 ? ` · 视频 ${videoCount}` : ''}），点击相纸可在灯箱内按当前顺序连续翻阅。
        </p>
      </header>

      {privateMode ? (
        <div className="banner warn memorial-privacy-banner" role="status">
          <span>当前已开启照片隐私隐匿模式（快捷键 P），馆内相纸处于模糊保护状态。</span>
          <button type="button" className="tt-btn" onClick={togglePrivateMode}>
            暂时显示影像 (P)
          </button>
        </div>
      ) : null}

      <div className="page-toolbar tt-card tt-card-glass" role="region" aria-label="纪念馆筛选与分组">
        <div className="toolbar-row">
          <div className="segmented-toggle" role="group" aria-label="分组模式">
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={groupMode === 'act'}
              onClick={() => setGroupMode('act')}
            >
              按幕分组
            </button>
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={groupMode === 'year'}
              onClick={() => setGroupMode('year')}
            >
              按年份分组
            </button>
          </div>

          <div className="segmented-toggle" role="group" aria-label="媒体类型">
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={mediaFilter === 'all'}
              onClick={() => setMediaFilter('all')}
            >
              全部
            </button>
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={mediaFilter === 'photo'}
              onClick={() => setMediaFilter('photo')}
            >
              照片
            </button>
            <button
              type="button"
              className="tt-filter-pill"
              aria-pressed={mediaFilter === 'video'}
              onClick={() => setMediaFilter('video')}
            >
              视频
            </button>
          </div>

          <input
            type="search"
            className="tt-input toolbar-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索图注、地点、标签或人物…"
            aria-label="搜索纪念馆影像"
          />
        </div>
      </div>

      {allEntries.length === 0 ? (
        <div className="tt-card tt-card-glass page-empty-card">
          <VectorIcon id="emptyBook" width={44} height={44} />
          <h2 className="tt-card-title">纪念馆还没有展出的影像</h2>
          <p className="tt-card-meta">在工作台为瞬间附上照片或视频，它们会自动陈列于此。</p>
          <a href="#/desk" className="tt-btn primary">
            前往工作台上传影像
          </a>
        </div>
      ) : groups.length === 0 ? (
        <div className="tt-card tt-card-glass page-empty-card">
          <p className="tt-card-title">当前筛选下没有匹配的影像</p>
          <button
            type="button"
            className="tt-btn"
            onClick={() => {
              setMediaFilter('all');
              setQuery('');
            }}
          >
            清空筛选
          </button>
        </div>
      ) : (
        <div className="memorial-groups">
          {groups.map((group) => (
            <section key={group.id} className="memorial-group">
              <header className="act-section-head">
                <h2 className="act-section-title">{group.title}</h2>
                <span className="tt-card-meta">{group.subtitle}</span>
              </header>

              <div className="memorial-grid">
                {group.items.map((entry) => {
                  const titleText = entry.media.caption || entry.beat.title || '未命名影像';
                  return (
                    <figure key={entry.key} className="tt-card tt-card-paper memorial-tile">
                      <button
                        type="button"
                        className="memorial-media-btn"
                        aria-label={`在灯箱中查看：${titleText}`}
                        onClick={() =>
                          openLightbox({
                            items: orderedLightboxItems,
                            index: entry.flatIndex,
                          })
                        }
                      >
                        <MediaImage
                          media={entry.media}
                          alt={titleText}
                          className="memorial-media-frame"
                        />
                      </button>

                      <figcaption className="memorial-tile-meta">
                        <button
                          type="button"
                          className="memorial-beat-link"
                          onClick={() => openDrawer({ kind: 'beat', beatId: entry.beat.id })}
                        >
                          <span className="memorial-tile-date">
                            {entry.beat.date || '日期未填'}
                            {entry.beat.place ? ` · ${entry.beat.place}` : ''}
                          </span>
                          <span className="memorial-tile-title">{titleText}</span>
                        </button>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
