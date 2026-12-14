import {
  type ArchiveDocument,
  type BeatRecord,
  isBeatNode,
  isSceneNode,
  listChildren,
} from '@tidetrace/core';
import { useMemo } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import {
  buildBeatLightboxItems,
  formatDateSpan,
  isVisualMedia,
} from '../../lib/archive-helpers';
import { useUiStore } from '../../stores/ui-store';

export interface ActDetailPageProps {
  readonly archive: ArchiveDocument;
  readonly actId: string;
}

interface ActBeatRowProps {
  readonly beat: BeatRecord;
  readonly actTitle: string;
  readonly onOpenBeat: (beatId: string) => void;
  readonly onOpenMedia: (beat: BeatRecord) => void;
}

function ActBeatCard({ beat, actTitle, onOpenBeat, onOpenMedia }: ActBeatRowProps) {
  const firstVisual = useMemo(() => beat.media.find(isVisualMedia) ?? null, [beat.media]);
  const excerpt = beat.story.happened || beat.story.felt || beat.story.later || '';

  return (
    <article className="tt-card tt-card-glass act-beat-card">
      {firstVisual ? (
        <button
          type="button"
          className="beat-thumb-btn"
          aria-label={`查看大图：${firstVisual.caption || beat.title || actTitle}`}
          onClick={() => onOpenMedia(beat)}
        >
          <MediaImage
            media={firstVisual}
            alt={firstVisual.caption || beat.title || '瞬间照片'}
            className="beat-thumb-frame"
          />
        </button>
      ) : null}

      <button
        type="button"
        className="beat-body-btn"
        onClick={() => onOpenBeat(beat.id)}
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
}

export function ActDetailPage({ archive, actId }: ActDetailPageProps) {
  const openDrawer = useUiStore((s) => s.openDrawer);
  const openLightbox = useUiStore((s) => s.openLightbox);

  const act = useMemo(() => archive.acts.find((a) => a.id === actId), [archive.acts, actId]);

  const { scenesWithBeats, directBeats, totalBeats } = useMemo(() => {
    if (!act) {
      return { scenesWithBeats: [], directBeats: [] as BeatRecord[], totalBeats: 0 };
    }
    const children = listChildren(archive, act.id);
    const scenes = children.filter(isSceneNode).map((scene) => ({
      scene,
      beats: listChildren(archive, scene.id).filter(isBeatNode),
    }));
    const direct = children.filter(isBeatNode);
    const total = direct.length + scenes.reduce((sum, s) => sum + s.beats.length, 0);
    return { scenesWithBeats: scenes, directBeats: direct, totalBeats: total };
  }, [archive, act]);

  if (!act) {
    return (
      <section className="page-stage">
        <div className="tt-card tt-card-glass page-empty-card">
          <VectorIcon id="emptyBook" width={44} height={44} />
          <h1 className="tt-card-title">找不到这一幕</h1>
          <p className="tt-card-meta">这一幕可能已被删除，或链接参数无效。</p>
          <div className="tt-card-actions">
            <a href="#/timeline" className="tt-btn primary">
              返回时间线
            </a>
          </div>
        </div>
      </section>
    );
  }

  const handleOpenMedia = (beat: BeatRecord): void => {
    const items = buildBeatLightboxItems(beat, act.title);
    if (items.length > 0) {
      openLightbox({ items, index: 0 });
    }
  };

  return (
    <section className="page-stage act-detail-stage" aria-labelledby="act-detail-heading">
      <div className="page-breadcrumb">
        <a href="#/timeline" className="tt-btn ghost">
          ← 返回时间线
        </a>
      </div>

      <header className="tt-card tt-card-glass page-hero-card">
        <VectorIcon id="constellationCorner" />
        <p className="tt-card-eyebrow">01 · ACT DETAIL</p>
        <h1 id="act-detail-heading" className="page-title">
          {act.title || '未命名幕'}
        </h1>
        <p className="page-meta-line">
          <span>{formatDateSpan(act.start, act.end)}</span>
          <span>· {scenesWithBeats.length} 场</span>
          <span>· {totalBeats} 条瞬间</span>
        </p>
        {act.summary ? <p className="page-lead">{act.summary}</p> : null}
      </header>

      {scenesWithBeats.map(({ scene, beats }) => (
        <section key={scene.id} className="act-section">
          <header className="act-section-head">
            <h2 className="act-section-title">{scene.title || '未命名场'}</h2>
            <span className="tt-card-meta">{formatDateSpan(scene.start, scene.end)}</span>
          </header>
          {scene.summary ? <p className="act-section-summary">{scene.summary}</p> : null}
          {beats.length === 0 ? (
            <p className="tt-card-meta">这一场暂无瞬间记录。</p>
          ) : (
            <div className="act-beat-grid">
              {beats.map((beat) => (
                <ActBeatCard
                  key={beat.id}
                  beat={beat}
                  actTitle={act.title}
                  onOpenBeat={(id) => openDrawer({ kind: 'beat', beatId: id })}
                  onOpenMedia={handleOpenMedia}
                />
              ))}
            </div>
          )}
        </section>
      ))}

      {directBeats.length > 0 ? (
        <section className="act-section">
          <header className="act-section-head">
            <h2 className="act-section-title">
              {scenesWithBeats.length > 0 ? '直属这一幕的瞬间' : '全部瞬间'}
            </h2>
            <span className="tt-card-meta">{directBeats.length} 条</span>
          </header>
          <div className="act-beat-grid">
            {directBeats.map((beat) => (
              <ActBeatCard
                key={beat.id}
                beat={beat}
                actTitle={act.title}
                onOpenBeat={(id) => openDrawer({ kind: 'beat', beatId: id })}
                onOpenMedia={handleOpenMedia}
              />
            ))}
          </div>
        </section>
      ) : null}

      {totalBeats === 0 ? (
        <div className="tt-card tt-card-glass page-empty-card">
          <p className="tt-card-title">这一幕还没有安放瞬间</p>
          <a href="#/desk" className="tt-btn primary">
            去工作台归类瞬间
          </a>
        </div>
      ) : null}
    </section>
  );
}
