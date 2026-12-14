import { computeTimelineCardFit } from '@tidetrace/engines';
import { THEMES, type ThemeId } from '@tidetrace/ui-tokens';
import { type CSSProperties, useMemo, useState } from 'react';
import { MediaImage } from '../../components/MediaImage';
import { VectorIcon } from '../../components/VectorIcon';
import { isVisualMedia } from '../../lib/archive-helpers';
import type { TimelineCardPlacement } from './timeline-layout';

export interface TimelineCardProps {
  readonly item: TimelineCardPlacement;
  readonly actTitle: string;
  readonly sceneHeight: number;
  readonly theme: ThemeId;
  readonly onOpenBeat: (beatId: string) => void;
}

function stableTiltFactor(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  }
  return ((hash % 11) - 5) / 5;
}

export function TimelineCard({
  item,
  actTitle,
  sceneHeight,
  theme,
  onOpenBeat,
}: TimelineCardProps) {
  const primaryMedia = useMemo(
    () => item.beat.media.find(isVisualMedia) ?? null,
    [item.beat.media],
  );
  const hasVisual = primaryMedia !== null;
  const isVideo = primaryMedia?.kind === 'video';

  const [naturalRatio, setNaturalRatio] = useState<number | null>(null);

  const safeSceneH = sceneHeight > 0 ? sceneHeight : 820;
  const horizon = safeSceneH * 0.58;
  const room = item.lower
    ? Math.max(160, safeSceneH - horizon - 108)
    : Math.max(180, horizon - 118);

  const fit = useMemo(
    () =>
      computeTimelineCardFit({
        cardWidth: 236,
        cardHeight: hasVisual ? 256 : 148,
        photoHeight: hasVisual ? 156 : 0,
        aspectRatio: naturalRatio ?? 1.28,
        isVideo,
        lower: item.lower,
        room,
        horizon,
        upperStem: 44,
      }),
    [hasVisual, naturalRatio, isVideo, item.lower, room, horizon],
  );

  const tiltDeg = useMemo(
    () => stableTiltFactor(item.beat.id) * (THEMES[theme].tilt * 0.36),
    [item.beat.id, theme],
  );

  const styleVars = {
    left: `${item.x}px`,
    '--fit': fit.fit.toFixed(3),
    '--photo-max': fit.photoMax > 0 ? `${Math.round(fit.photoMax)}px` : '156px',
    '--photo-w': fit.photoW > 0 ? `${fit.photoW}px` : '100%',
    '--photo-h': fit.photoH > 0 ? `${fit.photoH}px` : 'auto',
    '--card-fit-w': fit.cardFitW > 0 ? `${fit.cardFitW}px` : '236px',
    '--tilt': `${tiltDeg.toFixed(2)}deg`,
  } as CSSProperties;

  const classes = [
    'film-event',
    item.lower ? 'lower' : 'upper',
    fit.side ? 'is-side' : '',
    fit.mat ? 'is-mat' : '',
    !hasVisual ? 'is-text-only' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const excerpt =
    item.beat.story.happened || item.beat.story.felt || item.beat.story.later || '';

  return (
    <article className={classes} style={styleVars} data-beat-id={item.beat.id}>
      <span className="film-stem" aria-hidden="true" />
      <span className="film-dot" aria-hidden="true" />

      <button
        type="button"
        className="tt-card tt-card-paper film-card-btn"
        onClick={() => onOpenBeat(item.beat.id)}
      >
        {theme === 'a' || theme === 'd' ? <VectorIcon id="washiTape" /> : null}
        {theme === 'b' ? (
          <VectorIcon id="filmSprocket" className="film-orn-sprocket" width={88} height={12} />
        ) : null}
        {theme === 'c' ? (
          <>
            <VectorIcon id="photoCorner" className="tt-orn-corner tl" />
            <VectorIcon id="photoCorner" className="tt-orn-corner br" />
          </>
        ) : null}

        {hasVisual && primaryMedia ? (
          <div className="film-photo-box">
            <MediaImage
              media={primaryMedia}
              alt={primaryMedia.caption || item.beat.title || '时光照片'}
              className="film-media-frame"
              onLoadDimensions={(width, height) => {
                if (width > 0 && height > 0) {
                  setNaturalRatio(width / height);
                }
              }}
            />
          </div>
        ) : null}

        <div className="film-caption">
          <div className="film-caption-meta">
            <span className="film-date">{item.beat.date || '日期未填'}</span>
            {actTitle ? <span className="film-act-tag">{actTitle}</span> : null}
          </div>
          <h3 className="film-title">{item.beat.title || '未命名瞬间'}</h3>
          {!hasVisual && excerpt ? <p className="film-excerpt">{excerpt}</p> : null}
          {item.beat.place ? <p className="film-place">{item.beat.place}</p> : null}
        </div>
      </button>
    </article>
  );
}
