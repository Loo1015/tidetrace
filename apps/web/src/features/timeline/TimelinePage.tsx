import { type ArchiveDocument, listChildren } from '@tidetrace/core';
import {
  type TimelineMotionController,
  type TimelineStageLayoutItem,
  mountTimelineMotion,
} from '@tidetrace/engines';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VectorIcon } from '../../components/VectorIcon';
import { useArchiveStore } from '../../stores/archive-store';
import { navigateTo } from '../../stores/router';
import { setSkyPointer, setSkyScroll } from '../../stores/sky-bridge';
import { useUiStore } from '../../stores/ui-store';
import { TimelineCard } from './TimelineCard';
import { computeTimelineLayout } from './timeline-layout';

export interface TimelinePageProps {
  readonly archive: ArchiveDocument;
}

export function TimelinePage({ archive }: TimelinePageProps) {
  const theme = useUiStore((s) => s.theme);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const overlayOpen = useUiStore((s) => s.drawer !== null || s.lightbox !== null);
  const openDrawer = useUiStore((s) => s.openDrawer);
  const openDemoArchive = useArchiveStore((s) => s.openDemoArchive);

  const [query, setQuery] = useState('');
  const [sceneHeight, setSceneHeight] = useState(820);
  const [starmapHintVisible, setStarmapHintVisible] = useState(false);

  const sceneRef = useRef<HTMLElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleRef = useRef<HTMLElement | null>(null);
  const progressRef = useRef<HTMLElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TimelineMotionController | null>(null);

  const bandRefs = useRef<Map<string, HTMLElement>>(new Map());
  const stageRefs = useRef<Map<string, HTMLElement>>(new Map());
  const savedScrollLeftRef = useRef(0);
  const hintVisibleRef = useRef(false);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const layout = useMemo(
    () => computeTimelineLayout(archive, { query }),
    [archive, query],
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const inboxCount = useMemo(() => listChildren(archive, 'inbox').length, [archive]);
  const actTitleMap = useMemo(
    () => new Map(archive.acts.map((a) => [a.id, a.title])),
    [archive.acts],
  );

  const isTrulyEmpty =
    !query.trim() &&
    layout.acts.length === 0 &&
    layout.cards.length === 0 &&
    layout.ticks.length === 0;
  const isFilterEmpty =
    Boolean(query.trim()) && layout.cards.length === 0 && layout.ticks.length === 0;

  const hideStarmapHint = useCallback(() => {
    if (hintTimerRef.current !== undefined) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = undefined;
    }
    hintVisibleRef.current = false;
    setStarmapHintVisible(false);
  }, []);

  const showStarmapHint = useCallback(() => {
    if (hintTimerRef.current !== undefined) {
      clearTimeout(hintTimerRef.current);
    }
    hintVisibleRef.current = true;
    setStarmapHintVisible(true);
    hintTimerRef.current = setTimeout(() => {
      hintTimerRef.current = undefined;
      hintVisibleRef.current = false;
      setStarmapHintVisible(false);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current !== undefined) {
        clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  // 监测舞台高度变化以驱动相纸卡自适配（B3.1）
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const syncHeight = (): void => {
      if (scene.clientHeight > 0) setSceneHeight(scene.clientHeight);
    };
    syncHeight();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(scene);
    return () => {
      ro.disconnect();
    };
  }, []);

  // 挂载时间线物理波动与惯性滚动引擎（仅在布局签名或主题变化时重建，并保留 scrollLeft — B2.1）
  useEffect(() => {
    if (isTrulyEmpty) {
      setSkyScroll(0, 0);
      return;
    }
    const scene = sceneRef.current;
    const scroller = scrollerRef.current;
    const canvas = canvasRef.current;
    const title = titleRef.current;
    const progress = progressRef.current;
    const glow = glowRef.current;
    if (!scene || !scroller || !canvas || !title || !progress || !glow) return;

    const currentLayout = layoutRef.current;
    const stageItems: TimelineStageLayoutItem[] = [];
    for (const band of currentLayout.acts) {
      const bandEl = bandRefs.current.get(band.act.id);
      const stageEl = stageRefs.current.get(band.act.id);
      if (bandEl && stageEl) {
        stageItems.push({ left: band.left, band: bandEl, stage: stageEl });
      }
    }

    const maxScrollable = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    scroller.scrollLeft = Math.max(0, Math.min(maxScrollable, savedScrollLeftRef.current));

    const ctrl = mountTimelineMotion({
      scene,
      scroller,
      canvas,
      title,
      progress,
      glow,
      layout: stageItems,
      knots: currentLayout.knots,
      themeId: theme,
      isReducedMotion: () => useUiStore.getState().reducedMotion,
      isPaused: () =>
        document.hidden ||
        useUiStore.getState().drawer !== null ||
        useUiStore.getState().lightbox !== null,
      onScrollRatio: (offset, span) => setSkyScroll(offset, span),
      onPointerSky: (x, y) => setSkyPointer(x, y),
      onStarmapHint: showStarmapHint,
      onStarmapHintReset: hideStarmapHint,
      isStarmapHintVisible: () => hintVisibleRef.current,
      onJumpStarmap: () => navigateTo('#/starmap'),
    });

    controllerRef.current = ctrl;
    ctrl.remeasure();

    return () => {
      savedScrollLeftRef.current = scroller.scrollLeft;
      ctrl.destroy();
      if (controllerRef.current === ctrl) {
        controllerRef.current = null;
      }
      setSkyPointer();
    };
  }, [isTrulyEmpty, layout.layoutSignature, theme, showStarmapHint, hideStarmapHint]);

  // 响应减动效、抽屉/灯箱浮层与页面可见性变化（B2.3）
  useEffect(() => {
    controllerRef.current?.notifyStateChange();
  }, [reducedMotion, overlayOpen]);

  useEffect(() => {
    const onVisibility = (): void => {
      controllerRef.current?.notifyStateChange();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleOpenBeat = useCallback(
    (beatId: string) => {
      openDrawer({ kind: 'beat', beatId });
    },
    [openDrawer],
  );

  return (
    <section
      ref={sceneRef}
      className="timeline-scene"
      aria-label="人生时间线"
      style={{ '--lane-count': layout.laneCount } as CSSProperties}
    >
      <header ref={titleRef} className="timeline-title">
        <p className="tt-card-eyebrow">01 · TIMELINE</p>
        <h1 className="timeline-heading">{archive.meta.title || '人生时间线'}</h1>
        <p className="timeline-subtitle">
          {layout.dateSpanLabel
            ? `${layout.dateSpanLabel} · ${layout.acts.length} 幕 · ${layout.cards.length + layout.ticks.length} 条瞬间`
            : '用漫长的一生铺成一条可以拨动的时间河'}
        </p>
      </header>

      {/* 工具栏独立于 .timeline-title 与 scroller，避免 .compact 折叠误伤交互（B2.2） */}
      {!isTrulyEmpty ? (
        <div className="timeline-toolbar" role="toolbar" aria-label="时间线筛选与幕导航">
          <div className="timeline-search-wrap">
            <input
              type="search"
              className="tt-input timeline-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选瞬间、地点或人物…"
              aria-label="筛选时间线瞬间"
            />
            {query ? (
              <button
                type="button"
                className="tt-btn ghost timeline-clear-btn"
                onClick={() => setQuery('')}
              >
                清空
              </button>
            ) : null}
          </div>

          <div className="timeline-act-pills" aria-label="快速定位到各幕">
            {layout.acts.map((band) => (
              <div key={band.act.id} className="timeline-act-pill-group">
                <button
                  type="button"
                  className="timeline-act-pill"
                  onClick={() =>
                    controllerRef.current?.scrollToX(Math.max(0, band.left - 180), true)
                  }
                >
                  {band.act.title || '未命名幕'}
                </button>
                <a
                  href={`#/act/${encodeURIComponent(band.act.id)}`}
                  className="timeline-act-link"
                  title={`进入「${band.act.title}」详情`}
                  aria-label={`进入「${band.act.title}」详情`}
                >
                  ↗
                </a>
              </div>
            ))}
          </div>

          <a href="#/desk" className="tt-btn ghost timeline-desk-link">
            去工作台记录
          </a>
        </div>
      ) : null}

      {isTrulyEmpty ? (
        <div className="timeline-empty-wrap">
          <div className="tt-card tt-card-glass timeline-empty-card">
            <VectorIcon id="emptyBook" width={48} height={48} />
            <h2 className="tt-card-title">时间线还是一张空白胶片</h2>
            <p className="tt-card-body">
              {inboxCount > 0
                ? `收件箱里已有 ${inboxCount} 条待归位瞬间，前往工作台把它们安放进第一幕即可点亮时间河。`
                : '从工作台新建第一幕与第一个瞬间，或者先逛逛交互式示例档案感受光影。'}
            </p>
            <div className="tt-card-actions">
              <a href="#/desk" className="tt-btn primary">
                前往工作台记录
              </a>
              <button
                type="button"
                className="tt-btn"
                onClick={() => {
                  void openDemoArchive();
                }}
              >
                体验示例档案
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <canvas ref={canvasRef} className="timeline-wave-canvas" aria-hidden="true" />
          <div ref={glowRef} className="timeline-pointer-glow" aria-hidden="true" />

          <div ref={scrollerRef} className="timeline-scroller" tabIndex={0}>
            <div className="timeline-stage" style={{ width: `${layout.totalWidth}px` }}>
              {/* 幕区间轨道（firstElementChild 必须为 .band-label — B2.2） */}
              {layout.acts.map((band) => (
                <a
                  key={band.act.id}
                  ref={(el) => {
                    if (el) bandRefs.current.set(band.act.id, el);
                    else bandRefs.current.delete(band.act.id);
                  }}
                  href={`#/act/${encodeURIComponent(band.act.id)}`}
                  className="act-band"
                  data-lane={band.lane}
                  style={
                    {
                      left: `${band.left}px`,
                      width: `${band.width}px`,
                      '--lane': band.lane,
                    } as CSSProperties
                  }
                >
                  <span className="band-label">
                    <span className="band-title">{band.act.title || '未命名幕'}</span>
                    <span className="band-years">
                      {band.act.start || '…'}–{band.act.end || '至今'}
                    </span>
                  </span>
                </a>
              ))}

              {/* 幕起点波轴锚环（firstElementChild 必须为 .stage-ring） */}
              {layout.acts.map((band) => (
                <div
                  key={`stage-${band.act.id}`}
                  ref={(el) => {
                    if (el) stageRefs.current.set(band.act.id, el);
                    else stageRefs.current.delete(band.act.id);
                  }}
                  className="act-stage"
                  style={{ left: `${band.left}px` }}
                  aria-hidden="true"
                >
                  <span className="stage-ring" />
                </div>
              ))}

              {/* 年份刻度 */}
              {layout.yearTicks.map((yt) => (
                <div
                  key={yt.year}
                  className={yt.major ? 'year-tick major' : 'year-tick'}
                  style={{ left: `${yt.x}px` }}
                  aria-hidden="true"
                >
                  <span className="year-tick-mark" />
                  <span className="year-tick-label">{yt.year}</span>
                </div>
              ))}

              {/* 轴上普通瞬间刻度点 */}
              {layout.ticks.map((tick) => (
                <button
                  key={tick.beat.id}
                  type="button"
                  className="beat-tick"
                  style={{ left: `${tick.x}px` }}
                  title={`${tick.beat.date || '日期未填'} · ${tick.beat.title || '未命名瞬间'}`}
                  aria-label={`查看瞬间：${tick.beat.title || '未命名瞬间'}`}
                  onClick={() => handleOpenBeat(tick.beat.id)}
                >
                  <span className="beat-tick-dot" aria-hidden="true" />
                  <span className="beat-tick-tip">{tick.beat.title || '未命名瞬间'}</span>
                </button>
              ))}

              {/* 上轴精选 / 显式上轴相纸卡片 */}
              {layout.cards.map((card) => (
                <TimelineCard
                  key={card.beat.id}
                  item={card}
                  actTitle={(card.beat.actId ? actTitleMap.get(card.beat.actId) : '') ?? ''}
                  sceneHeight={sceneHeight}
                  theme={theme}
                  onOpenBeat={handleOpenBeat}
                />
              ))}
            </div>
          </div>

          {isFilterEmpty ? (
            <div className="timeline-filter-empty tt-card tt-card-glass" role="status">
              <span>未找到匹配「{query}」的瞬间</span>
              <button type="button" className="tt-btn" onClick={() => setQuery('')}>
                清空筛选
              </button>
            </div>
          ) : null}

          {/* 底部可拖拽年份进度条（位于 scene 内，.progress-bubble 由引擎独占更新 — B2.2） */}
          <div className="progress-wrap" aria-label="时间线滚动进度">
            <div className="progress-track">
              <i ref={progressRef} className="progress-fill" />
            </div>
            <span className="progress-bubble" aria-hidden="true" />
          </div>

          {starmapHintVisible ? (
            <button
              type="button"
              className="tt-btn primary timeline-starmap-hint"
              onClick={() => navigateTo('#/starmap')}
            >
              继续向右滚动，前往人物星图 →
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
