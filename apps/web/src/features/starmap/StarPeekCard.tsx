import type { PersonStat } from '@tidetrace/core';
import type { PeekPosition } from '@tidetrace/engines';
import { MediaImage } from '../../components/MediaImage';
import { getPersonMonogram, resolveCategoryColor } from '../../lib/archive-helpers';

export interface StarPeekCardProps {
  readonly stat: PersonStat;
  readonly categoryColors?: Readonly<Record<string, string>> | null;
  readonly position: PeekPosition;
  readonly onClose: () => void;
  readonly onOpenBeat: (beatId: string) => void;
}

export function StarPeekCard({
  stat,
  categoryColors,
  position,
  onClose,
  onOpenBeat,
}: StarPeekCardProps) {
  const { person, count, featured, linked } = stat;
  const recentBeats = linked.slice(-2).reverse();
  const accentColor = resolveCategoryColor(person.categories[0] ?? '其他', categoryColors);

  return (
    <aside
      className={`tt-card tt-card-sheet star-peek-card ${position.fromLeft ? 'from-left' : 'from-right'}`}
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
      aria-label={`${person.name} 星点速览`}
    >
      <div className="star-peek-head">
        {person.avatar ? (
          <MediaImage media={person.avatar} alt={person.name} className="star-peek-avatar" />
        ) : (
          <div className="star-peek-avatar star-peek-mono" style={{ borderColor: accentColor }}>
            {getPersonMonogram(person.name)}
          </div>
        )}
        <div className="star-peek-ident">
          <h2 className="tt-card-title">{person.name}</h2>
          <p className="tt-card-meta">
            共 {count} 条瞬间{featured > 0 ? ` · 精选 ${featured}` : ''}
          </p>
        </div>
        <button
          type="button"
          className="tt-btn icon-btn star-peek-close"
          aria-label="关闭星点速览"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      {person.categories.length > 0 ? (
        <div className="drawer-pill-list">
          {person.categories.map((cat) => (
            <span
              key={cat}
              className="tt-cat-chip"
              style={{ borderColor: resolveCategoryColor(cat, categoryColors) }}
            >
              {cat}
            </span>
          ))}
        </div>
      ) : null}

      {person.role ? <p className="star-peek-role">{person.role}</p> : null}

      {recentBeats.length > 0 ? (
        <div className="star-peek-beats">
          <span className="star-peek-label">最近共同瞬间</span>
          <ul className="star-peek-list">
            {recentBeats.map((beat) => (
              <li key={beat.id}>
                <button
                  type="button"
                  className="star-peek-beat-btn"
                  onClick={() => onOpenBeat(beat.id)}
                >
                  <span className="star-peek-beat-date">{beat.date || '日期未填'}</span>
                  <span className="star-peek-beat-title">{beat.title || '未命名瞬间'}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="tt-card-foot">
        <a href={`#/person/${encodeURIComponent(person.id)}`} className="tt-btn primary">
          查看人物档案
        </a>
      </div>
    </aside>
  );
}
