import { type ArchiveDocument, computePeopleStats } from '@tidetrace/core';
import {
  type GalaxyTrailController,
  type PlacedStarNode,
  type StarDirection,
  computePeekPosition,
  computeSelfMeshArcs,
  computeStarMapLayout,
  constrainStarPoint,
  findDirectionalNeighbor,
  mountGalaxyTrail,
  resolveNeighborPush,
} from '@tidetrace/engines';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getMergedPersonCategories } from '../../lib/archive-helpers';
import { isEditableTarget } from '../../lib/dom-utils';
import { setSkyParallax } from '../../stores/sky-bridge';
import { useUiStore } from '../../stores/ui-store';
import { StarMapHud, StarMapNodes, StarMapSvgLayer } from './StarMapStageParts';
import { StarPeekCard } from './StarPeekCard';
import {
  type StarOffsetMap,
  type StarStageMetrics,
  loadSavedStarOffsets,
  measureStarStageMetrics,
  resolveTrailTintRgb,
  saveStarOffsets,
} from './starmap-helpers';

export interface StarMapPageProps {
  readonly archive: ArchiveDocument;
}

interface DragState {
  readonly idx: number;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly originX: number;
  readonly originY: number;
  moved: boolean;
  readonly touched: Set<number>;
}

const PEEK_WIDTH = 296;
const PEEK_HEIGHT = 276;

export function StarMapPage({ archive }: StarMapPageProps) {
  const theme = useUiStore((s) => s.theme);
  const openDrawer = useUiStore((s) => s.openDrawer);
  const pushToast = useUiStore((s) => s.pushToast);

  const viewportRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLDivElement | null>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const edgesLayerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const trailCtrlRef = useRef<GalaxyTrailController | null>(null);
  const starBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [activeCategory, setActiveCategory] = useState<string>('全部');
  const [query, setQuery] = useState('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selfMeshActive, setSelfMeshActive] = useState(false);
  const [offsetVersion, setOffsetVersion] = useState(0);

  const [metrics, setMetrics] = useState<StarStageMetrics>({
    width: 1440,
    height: 900,
    headingRight: 390,
    headingBottom: 270,
    mastheadBottom: 76,
    obstacles: [],
  });
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

  const savedOffsetsRef = useRef<StarOffsetMap>(loadSavedStarOffsets(archive.archiveId));
  useEffect(() => {
    savedOffsetsRef.current = loadSavedStarOffsets(archive.archiveId);
    setSelectedId(null);
    setSelfMeshActive(false);
    setOffsetVersion((v) => v + 1);
  }, [archive.archiveId]);

  const categories = useMemo(() => getMergedPersonCategories(archive), [archive]);
  const personStats = useMemo(() => computePeopleStats(archive, 'featured'), [archive]);
  // B7.3：严格按 star.id 查表，绝不按数组下标读取
  const statById = useMemo(
    () => new Map(personStats.map((stat) => [stat.person.id, stat])),
    [personStats],
  );

  // 实测视口与真实 DOM 障碍物矩形（B7.1）
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const sync = (): void => {
      const next = measureStarStageMetrics(viewport, headingRef.current);
      setMetrics((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.headingRight === next.headingRight &&
        prev.headingBottom === next.headingBottom &&
        prev.mastheadBottom === next.mastheadBottom &&
        prev.obstacles.length === next.obstacles.length
          ? prev
          : next,
      );
    };
    sync();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null;
    ro?.observe(viewport);
    if (headingRef.current) ro?.observe(headingRef.current);
    window.addEventListener('resize', sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);

  const layout = useMemo(() => {
    const nodes = personStats.map((stat) => ({
      id: stat.person.id,
      count: stat.count,
      featured: stat.featured,
      beatIds: stat.linked.map((b) => b.id),
    }));
    void offsetVersion;
    return computeStarMapLayout({
      nodes,
      viewportWidth: metrics.width,
      viewportHeight: metrics.height,
      headingRight: metrics.headingRight,
      headingBottom: metrics.headingBottom,
      obstacles: metrics.obstacles,
      savedOffsets: savedOffsetsRef.current,
    });
  }, [personStats, metrics, offsetVersion]);

  // B7.4：将布局结果克隆为独立可变星点态，永不原地修改 useMemo 返回的 layout.stars
  const [liveStars, setLiveStars] = useState<PlacedStarNode[]>(() =>
    layout.stars.map((star) => ({ ...star })),
  );
  useEffect(() => {
    setLiveStars(layout.stars.map((star) => ({ ...star })));
  }, [layout]);

  const liveStarsRef = useRef(liveStars);
  liveStarsRef.current = liveStars;
  const dragRef = useRef<DragState | null>(null);
  const skipClickRef = useRef(false);

  // B7.2：挂载星尘尾迹与夜空视差引擎（edgesLayer 指向包裹 SVG 的 div 容器）
  useEffect(() => {
    const viewport = viewportRef.current;
    const canvas = trailCanvasRef.current;
    if (!viewport || !canvas) return;
    const ctrl = mountGalaxyTrail({
      viewport,
      trailCanvas: canvas,
      edgesLayer: edgesLayerRef.current,
      tintRgb: resolveTrailTintRgb(theme),
      isReducedMotion: () => useUiStore.getState().reducedMotion,
      onParallax: (nx, ny) => setSkyParallax(nx, ny),
    });
    trailCtrlRef.current = ctrl;
    ctrl.resize(metricsRef.current.width, metricsRef.current.height);
    return () => {
      ctrl.destroy();
      if (trailCtrlRef.current === ctrl) trailCtrlRef.current = null;
      setSkyParallax(0, 0);
    };
  }, [theme]);

  useEffect(() => {
    trailCtrlRef.current?.resize(metrics.width, metrics.height);
  }, [metrics.width, metrics.height]);

  // B6.4：`/` 聚焦搜索框、`Esc` 清除选中与常明星网（仅在无抽屉/灯箱覆盖时生效）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const ui = useUiStore.getState();
      if (ui.drawer !== null || ui.lightbox !== null || ui.botOpen) return;
      if (event.key === 'Escape') {
        setSelectedId(null);
        setSelfMeshActive(false);
        return;
      }
      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.isComposing &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // B7.1：常明星 Y 坐标严格夹在 .masthead 底部下方
  const selfStarPos = useMemo(
    () => ({
      x: layout.selfStar.x,
      y: Math.max(layout.selfStar.y, metrics.mastheadBottom + 44),
      radius: layout.selfStar.radius,
    }),
    [layout.selfStar, metrics.mastheadBottom],
  );

  const matchingIds = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const matched = new Set<string>();
    for (const stat of personStats) {
      if (activeCategory !== '全部' && !stat.person.categories.includes(activeCategory)) continue;
      if (needle) {
        const hay = [
          stat.person.name,
          ...stat.person.aliases,
          stat.person.role,
          stat.person.view,
          ...stat.person.categories,
        ]
          .join(' ')
          .toLocaleLowerCase();
        if (!hay.includes(needle)) continue;
      }
      matched.add(stat.person.id);
    }
    return matched;
  }, [personStats, activeCategory, query]);

  const filterActive = activeCategory !== '全部' || query.trim().length > 0;
  const selfMeshArcs = useMemo(
    () => (selfMeshActive ? computeSelfMeshArcs(selfStarPos, liveStars, layout.edges) : []),
    [selfMeshActive, selfStarPos, liveStars, layout.edges],
  );

  const handleResetPositions = useCallback(() => {
    savedOffsetsRef.current = new Map();
    saveStarOffsets(archive.archiveId, savedOffsetsRef.current);
    setOffsetVersion((v) => v + 1);
    pushToast({ message: '已重置全部星点位置', tone: 'info' });
  }, [archive.archiveId, pushToast]);

  const handleStarPointerDown = useCallback(
    (idx: number, event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const star = liveStarsRef.current[idx];
      if (!star) return;
      skipClickRef.current = false;
      dragRef.current = {
        idx,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: star.x,
        originY: star.y,
        moved: false,
        touched: new Set<number>([idx]),
      };
    },
    [],
  );

  const handleStarPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) <= 5) return;
      if (!drag.moved) {
        drag.moved = true;
        skipClickRef.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }

      const next = liveStarsRef.current.map((s) => ({ ...s }));
      const target = next[drag.idx];
      if (!target) return;
      const scrollTop = viewportRef.current?.scrollTop ?? 0;
      const [cx, cy] = constrainStarPoint(
        target.radius,
        drag.originX + dx,
        drag.originY + dy,
        layout.field,
        metricsRef.current.obstacles,
        scrollTop,
      );
      target.x = cx;
      target.y = cy;
      for (const pushedIdx of resolveNeighborPush(
        drag.idx,
        next,
        layout.field,
        metricsRef.current.obstacles,
        scrollTop,
      )) {
        drag.touched.add(pushedIdx);
      }
      setLiveStars(next);
    },
    [layout.field],
  );

  const handleStarPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (!drag.moved) return;

      const { width, height } = metricsRef.current;
      const currentStars = liveStarsRef.current;
      const nextOffsets = new Map(savedOffsetsRef.current);
      for (const touchedIdx of drag.touched) {
        const star = currentStars[touchedIdx];
        if (!star) continue;
        nextOffsets.set(star.id, [
          (star.x - star.baseX) / Math.max(1, width),
          (star.y - star.baseY) / Math.max(1, height),
        ]);
      }
      savedOffsetsRef.current = nextOffsets;
      saveStarOffsets(archive.archiveId, nextOffsets);
    },
    [archive.archiveId],
  );

  const handleStarKeyDown = useCallback(
    (idx: number, key: string, preventDefault: () => void) => {
      if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') {
        return;
      }
      const neighborIdx = findDirectionalNeighbor(liveStarsRef.current, idx, key as StarDirection);
      const neighbor = neighborIdx >= 0 ? liveStarsRef.current[neighborIdx] : undefined;
      if (!neighbor) return;
      preventDefault();
      starBtnRefs.current.get(neighbor.id)?.focus();
    },
    [],
  );

  const handleRegisterBtn = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) starBtnRefs.current.set(id, el);
    else starBtnRefs.current.delete(id);
  }, []);

  const handleStarClick = useCallback((id: string) => {
    if (skipClickRef.current) {
      skipClickRef.current = false;
      return;
    }
    setSelectedId((cur) => (cur === id ? null : id));
  }, []);

  const selectedStar = useMemo(
    () => (selectedId ? liveStars.find((s) => s.id === selectedId) ?? null : null),
    [liveStars, selectedId],
  );
  const selectedStat = selectedId ? statById.get(selectedId) ?? null : null;
  const peekPosition = useMemo(() => {
    if (!selectedStar) return null;
    return computePeekPosition(
      selectedStar.x,
      selectedStar.y,
      viewportRef.current?.scrollTop ?? 0,
      selectedStar.radius * 2,
      PEEK_WIDTH,
      PEEK_HEIGHT,
      metrics.width,
      metrics.height,
    );
  }, [selectedStar, metrics.width, metrics.height]);

  const stageHeight = Math.max(metrics.height, layout.totalHeight);

  return (
    <section ref={viewportRef} className="starmap-viewport" aria-label="人物星图">
      <canvas ref={trailCanvasRef} className="starmap-trail-canvas" aria-hidden="true" />

      <div className="starmap-stage" style={{ minHeight: `${stageHeight}px` }}>
        <StarMapSvgLayer
          edgesLayerRef={edgesLayerRef}
          width={metrics.width}
          height={stageHeight}
          centerX={layout.centerX}
          centerY={layout.centerY}
          orbitRadius={layout.orbitRadius}
          edges={layout.edges}
          stars={liveStars}
          activeFocusId={hoveredId ?? selectedId}
          filterActive={filterActive}
          matchingIds={matchingIds}
          selfMeshArcs={selfMeshArcs}
        />

        <StarMapHud
          headingRef={headingRef}
          searchInputRef={searchInputRef}
          personCount={personStats.length}
          categories={categories}
          activeCategory={activeCategory}
          query={query}
          onCategoryChange={setActiveCategory}
          onQueryChange={setQuery}
          onResetPositions={handleResetPositions}
        />

        <StarMapNodes
          archive={archive}
          selfStarPos={selfStarPos}
          selfMeshActive={selfMeshActive}
          liveStars={liveStars}
          statById={statById}
          selectedId={selectedId}
          filterActive={filterActive}
          matchingIds={matchingIds}
          onToggleSelfMesh={() => setSelfMeshActive((v) => !v)}
          onEditSelf={() => openDrawer({ kind: 'self' })}
          onRegisterBtn={handleRegisterBtn}
          onHover={setHoveredId}
          onPointerDown={handleStarPointerDown}
          onPointerMove={handleStarPointerMove}
          onPointerUp={handleStarPointerUp}
          onKeyDown={handleStarKeyDown}
          onStarClick={handleStarClick}
        />

        {personStats.length === 0 ? (
          <div className="starmap-empty tt-card tt-card-glass">
            <p className="tt-card-title">星图里还没有同行的人</p>
            <p className="tt-card-meta">前往人物页面新增生命里重要的人，星轨就会自动亮起。</p>
            <div className="tt-card-actions">
              <a href="#/people" className="tt-btn primary">
                去新增人物
              </a>
            </div>
          </div>
        ) : null}
      </div>

      {selectedStat && peekPosition ? (
        <StarPeekCard
          stat={selectedStat}
          categoryColors={archive.meta.personCategoryColors}
          position={peekPosition}
          onClose={() => setSelectedId(null)}
          onOpenBeat={(beatId) => openDrawer({ kind: 'beat', beatId })}
        />
      ) : null}
    </section>
  );
}
