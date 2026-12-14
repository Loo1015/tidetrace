import type { ArchiveDocument, PersonStat } from '@tidetrace/core';
import type { MeshArc, PlacedStarNode, StarEdge } from '@tidetrace/engines';
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
import { resolveCategoryColor } from '../../lib/archive-helpers';

export interface StarMapSvgLayerProps {
  readonly edgesLayerRef: RefObject<HTMLDivElement | null>;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly orbitRadius: number;
  readonly edges: readonly StarEdge[];
  readonly stars: readonly PlacedStarNode[];
  readonly activeFocusId: string | null;
  readonly filterActive: boolean;
  readonly matchingIds: ReadonlySet<string>;
  readonly selfMeshArcs: readonly MeshArc[];
}

export function StarMapSvgLayer({
  edgesLayerRef,
  width,
  height,
  centerX,
  centerY,
  orbitRadius,
  edges,
  stars,
  activeFocusId,
  filterActive,
  matchingIds,
  selfMeshArcs,
}: StarMapSvgLayerProps) {
  return (
    <div ref={edgesLayerRef} className="starmap-edges-layer" aria-hidden="true">
      <svg
        className="starmap-svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
      >
        <circle className="starmap-orbit-ring" cx={centerX} cy={centerY} r={orbitRadius} />
        {edges.map((edge) => {
          const a = stars[edge.i];
          const b = stars[edge.j];
          if (!a || !b) return null;
          const isHighlighted =
            activeFocusId !== null && (a.id === activeFocusId || b.id === activeFocusId);
          const isDim = filterActive && (!matchingIds.has(a.id) || !matchingIds.has(b.id));
          return (
            <line
              key={`${a.id}-${b.id}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={['star-edge', isHighlighted ? 'is-active' : '', isDim ? 'is-dim' : '']
                .filter(Boolean)
                .join(' ')}
              strokeWidth={Math.min(2.6, 0.7 + edge.count * 0.35)}
            />
          );
        })}
        {selfMeshArcs.map((arc, i) => (
          <path key={`mesh-${arc.kind}-${i}`} d={arc.pathD} className={`mesh-arc mesh-${arc.kind}`} />
        ))}
      </svg>
    </div>
  );
}

export interface StarMapHudProps {
  readonly headingRef: RefObject<HTMLDivElement | null>;
  readonly searchInputRef: RefObject<HTMLInputElement | null>;
  readonly personCount: number;
  readonly categories: readonly string[];
  readonly activeCategory: string;
  readonly query: string;
  readonly onCategoryChange: (cat: string) => void;
  readonly onQueryChange: (value: string) => void;
  readonly onResetPositions: () => void;
}

export function StarMapHud({
  headingRef,
  searchInputRef,
  personCount,
  categories,
  activeCategory,
  query,
  onCategoryChange,
  onQueryChange,
  onResetPositions,
}: StarMapHudProps) {
  return (
    <div ref={headingRef} className="starmap-hud">
      <p className="tt-card-eyebrow">04 · STARMAP</p>
      <h1 className="starmap-title">人物星图</h1>
      <p className="starmap-subtitle">{personCount} 颗同行之星 · 拖拽可自由挪移星位</p>

      <div className="starmap-controls">
        <input
          ref={searchInputRef}
          type="search"
          className="tt-input starmap-search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="搜索姓名或称呼（按 / 聚焦）"
          aria-label="搜索星图人物"
        />
        <div className="starmap-cats" role="group" aria-label="按关系分类筛选">
          {['全部', ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              className="tt-filter-pill"
              aria-pressed={activeCategory === cat}
              onClick={() => onCategoryChange(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="starmap-hud-actions">
          <button type="button" className="tt-btn ghost" onClick={onResetPositions}>
            重置星位
          </button>
          <a href="#/people" className="tt-btn ghost">
            人物列表
          </a>
        </div>
      </div>
    </div>
  );
}

export interface StarMapNodesProps {
  readonly archive: ArchiveDocument;
  readonly selfStarPos: { readonly x: number; readonly y: number };
  readonly selfMeshActive: boolean;
  readonly liveStars: readonly PlacedStarNode[];
  readonly statById: ReadonlyMap<string, PersonStat>;
  readonly selectedId: string | null;
  readonly filterActive: boolean;
  readonly matchingIds: ReadonlySet<string>;
  readonly onToggleSelfMesh: () => void;
  readonly onEditSelf: () => void;
  readonly onRegisterBtn: (id: string, el: HTMLButtonElement | null) => void;
  readonly onHover: (id: string | null) => void;
  readonly onPointerDown: (idx: number, event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onKeyDown: (idx: number, key: string, preventDefault: () => void) => void;
  readonly onStarClick: (id: string) => void;
}

export function StarMapNodes({
  archive,
  selfStarPos,
  selfMeshActive,
  liveStars,
  statById,
  selectedId,
  filterActive,
  matchingIds,
  onToggleSelfMesh,
  onEditSelf,
  onRegisterBtn,
  onHover,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
  onStarClick,
}: StarMapNodesProps) {
  return (
    <>
      <div
        className="star-self-cluster"
        style={{ left: `${selfStarPos.x}px`, top: `${selfStarPos.y}px` }}
      >
        <button
          type="button"
          className={`star-node star-self ${selfMeshActive ? 'is-active' : ''}`}
          aria-pressed={selfMeshActive}
          aria-label="点亮我自己常明星与全图星网"
          onClick={onToggleSelfMesh}
        >
          <span className="star-halo" aria-hidden="true" />
          <span className="star-core" aria-hidden="true" />
          <span className="star-label">{archive.meta.self?.name || '我自己'}</span>
        </button>
        <button type="button" className="tt-btn ghost star-self-edit" onClick={onEditSelf}>
          编辑我的档案
        </button>
      </div>

      {liveStars.map((star, idx) => {
        const stat = statById.get(star.id);
        if (!stat) return null;
        const color = resolveCategoryColor(
          stat.person.categories[0] ?? '其他',
          archive.meta.personCategoryColors,
        );
        const isSelected = selectedId === star.id;
        const isDim = filterActive && !matchingIds.has(star.id);
        const starStyle = {
          left: `${star.x}px`,
          top: `${star.y}px`,
          '--star-color': color,
          '--star-core': `${star.coreSizePx}px`,
          '--tw-dur': `${star.twinkleDurationSec}s`,
          '--tw-delay': `${star.twinkleDelaySec}s`,
        } as CSSProperties;

        return (
          <button
            key={star.id}
            ref={(el) => onRegisterBtn(star.id, el)}
            type="button"
            className={[
              'star-node',
              'star-person',
              star.major ? 'is-major' : '',
              isSelected ? 'is-selected' : '',
              isDim ? 'is-dim' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={starStyle}
            aria-pressed={isSelected}
            aria-label={`${stat.person.name}（${stat.count} 条瞬间）`}
            onPointerEnter={() => onHover(star.id)}
            onPointerLeave={() => onHover(null)}
            onPointerDown={(e) => onPointerDown(idx, e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={(e) => onKeyDown(idx, e.key, () => e.preventDefault())}
            onClick={() => onStarClick(star.id)}
          >
            <span className="star-halo" aria-hidden="true" />
            <span className="star-core" aria-hidden="true" />
            <span className="star-label">{stat.person.name}</span>
          </button>
        );
      })}
    </>
  );
}
