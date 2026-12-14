import { THEMES } from '@tidetrace/ui-tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { inferMediaMime } from '../lib/archive-helpers';
import { isEditableTarget } from '../lib/dom-utils';
import { type LightboxMediaItem, type LightboxState, useUiStore } from '../stores/ui-store';
import { MediaImage } from './MediaImage';
import { useMediaUrl } from './useMediaUrl';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const STRIP_WINDOW_MAX = 48;

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}

function formatCounter(index: number, total: number): string {
  const pad = total >= 10 ? 2 : 1;
  return `${String(index + 1).padStart(pad, '0')} / ${String(total).padStart(pad, '0')}`;
}

interface LightboxModalProps {
  readonly lightbox: LightboxState;
}

function LightboxModal({ lightbox }: LightboxModalProps) {
  const theme = useUiStore((s) => s.theme);
  const privateMode = useUiStore((s) => s.privateMode);
  const togglePrivateMode = useUiStore((s) => s.togglePrivateMode);
  const setLightboxIndex = useUiStore((s) => s.setLightboxIndex);
  const closeLightbox = useUiStore((s) => s.closeLightbox);
  const openDrawer = useUiStore((s) => s.openDrawer);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement | null>(null);

  const [infoOpen, setInfoOpen] = useState(false);
  const [zoomState, setZoomState] = useState<{ index: number; value: number }>({
    index: lightbox.index,
    value: 1,
  });

  const zoom = zoomState.index === lightbox.index ? zoomState.value : 1;
  const setZoom = useCallback(
    (next: number | ((prev: number) => number)) => {
      setZoomState((cur) => {
        const base = cur.index === lightbox.index ? cur.value : 1;
        const resolved = typeof next === 'function' ? next(base) : next;
        return { index: lightbox.index, value: clampZoom(resolved) };
      });
    },
    [lightbox.index],
  );

  const item: LightboxMediaItem = lightbox.items[lightbox.index] ?? lightbox.items[0]!;
  const isVideo = item.media.kind === 'video';
  const total = lightbox.items.length;

  const originalUrl = useMediaUrl(
    item.media.original,
    inferMediaMime(item.media, 'original'),
  );
  const previewUrl = useMediaUrl(
    item.media.preview || null,
    inferMediaMime(item.media, 'preview'),
  );

  // 原生 <dialog> showModal 生命周期（StrictMode 安全，绝不在 onClose 回调 closeLightbox — B6.1）
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  // 隐私隐匿开启时自动暂停正在播放的视频（B6.2）
  useEffect(() => {
    if (privateMode && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [privateMode]);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [lightbox.index]);

  // 键盘快捷键绑定在 dialog 上，消费后立即 stopPropagation 避免穿透到背景舞台（B6.2, B6.4）
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === 'ArrowLeft' && total > 1) {
        event.preventDefault();
        event.stopPropagation();
        setLightboxIndex(lightbox.index - 1);
        return;
      }
      if (event.key === 'ArrowRight' && total > 1) {
        event.preventDefault();
        event.stopPropagation();
        setLightboxIndex(lightbox.index + 1);
        return;
      }
      if (event.key === 'i' || event.key === 'I') {
        event.preventDefault();
        event.stopPropagation();
        setInfoOpen((v) => !v);
        return;
      }

      if (!isVideo) {
        if (event.key === '+' || event.key === '=') {
          event.preventDefault();
          event.stopPropagation();
          setZoom((z) => z + 0.25);
          return;
        }
        if (event.key === '-' || event.key === '_') {
          event.preventDefault();
          event.stopPropagation();
          setZoom((z) => z - 0.25);
          return;
        }
        if (event.key === '0') {
          event.preventDefault();
          event.stopPropagation();
          setZoom(1);
        }
        return;
      }

      if (
        event.target instanceof HTMLElement &&
        event.target.closest('button, a, input, select, textarea')
      ) {
        return;
      }
      if (event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        const vid = videoRef.current;
        if (!vid) return;
        if (vid.paused) {
          if (!privateMode) void vid.play();
        } else {
          vid.pause();
        }
        return;
      }
      if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        event.stopPropagation();
        const vid = videoRef.current;
        if (vid) vid.muted = !vid.muted;
      }
    };

    dialog.addEventListener('keydown', onKeyDown);
    return () => {
      dialog.removeEventListener('keydown', onKeyDown);
    };
  }, [isVideo, lightbox.index, privateMode, setLightboxIndex, setZoom, total]);

  const stripItems = useMemo(() => {
    if (total <= STRIP_WINDOW_MAX) {
      return lightbox.items.map((entry, idx) => ({ entry, idx }));
    }
    const half = Math.floor(STRIP_WINDOW_MAX / 2);
    const start = Math.max(0, Math.min(total - STRIP_WINDOW_MAX, lightbox.index - half));
    return lightbox.items.slice(start, start + STRIP_WINDOW_MAX).map((entry, offset) => ({
      entry,
      idx: start + offset,
    }));
  }, [lightbox.items, lightbox.index, total]);

  const photoSrc = originalUrl ?? previewUrl;
  const displayCaption = item.media.caption || item.beatTitle || item.media.name;

  return (
    <dialog
      ref={dialogRef}
      className="lb"
      data-lb-effect={THEMES[theme].lightbox}
      aria-label="照片与视频"
      onCancel={(event) => {
        event.preventDefault();
        closeLightbox();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current || event.target === stageRef.current) {
          closeLightbox();
        }
      }}
    >
      <div className="lb-shell">
        <header className="lb-bar">
          <div className="lb-bar-left">
            <span className="lb-counter" data-testid="lb-counter">
              {formatCounter(lightbox.index, total)}
            </span>
            <span className="lb-caption" title={displayCaption}>
              {displayCaption}
            </span>
          </div>

          <div className="lb-controls">
            {!isVideo ? (
              <div className="lb-zoom-group" role="group" aria-label="缩放控制">
                <button
                  type="button"
                  className="tt-btn icon-btn"
                  aria-label="缩小"
                  disabled={zoom <= MIN_ZOOM}
                  onClick={() => setZoom((z) => z - 0.25)}
                >
                  −
                </button>
                <button
                  type="button"
                  className="tt-btn lb-zoom-readout"
                  aria-label="重置缩放"
                  onClick={() => setZoom(1)}
                >
                  {zoom === 1 ? '适应' : `${Math.round(zoom * 100)}%`}
                </button>
                <button
                  type="button"
                  className="tt-btn icon-btn"
                  aria-label="放大"
                  disabled={zoom >= MAX_ZOOM}
                  onClick={() => setZoom((z) => z + 0.25)}
                >
                  +
                </button>
              </div>
            ) : null}

            <button
              type="button"
              className="tt-btn"
              aria-pressed={infoOpen}
              onClick={() => setInfoOpen((v) => !v)}
            >
              信息 (I)
            </button>
            <button
              type="button"
              className="tt-btn icon-btn"
              aria-label="关闭灯箱"
              onClick={closeLightbox}
            >
              ×
            </button>
          </div>
        </header>

        <div className="lb-main">
          <div ref={stageRef} className="lb-stage">
            {total > 1 ? (
              <button
                type="button"
                className="tt-btn icon-btn lb-nav lb-prev"
                aria-label="上一张"
                onClick={() => setLightboxIndex(lightbox.index - 1)}
              >
                ‹
              </button>
            ) : null}

            <div
              key={`${item.media.id}-${lightbox.index}`}
              className="lb-visual"
              style={!isVideo ? { transform: `scale(${zoom})` } : undefined}
            >
              {isVideo ? (
                <video
                  ref={videoRef}
                  className="lb-video"
                  src={originalUrl ?? undefined}
                  poster={previewUrl ?? undefined}
                  data-private-media="true"
                  controls
                  playsInline
                  preload="metadata"
                />
              ) : photoSrc ? (
                <img
                  src={photoSrc}
                  alt={displayCaption}
                  className="photo lb-photo"
                  data-private-media="true"
                />
              ) : (
                <div className="lb-loading">正在载入影像…</div>
              )}
            </div>

            {privateMode ? (
              <div className="lb-privacy-veil" role="status">
                <p>照片隐私隐匿已开启</p>
                <button type="button" className="tt-btn primary" onClick={togglePrivateMode}>
                  暂时显示影像 (P)
                </button>
              </div>
            ) : null}

            {total > 1 ? (
              <button
                type="button"
                className="tt-btn icon-btn lb-nav lb-next"
                aria-label="下一张"
                onClick={() => setLightboxIndex(lightbox.index + 1)}
              >
                ›
              </button>
            ) : null}
          </div>

          {infoOpen ? (
            <aside className="lb-info tt-card-sheet" aria-label="影像信息">
              <h3 className="tt-card-title">{displayCaption}</h3>
              <dl className="tt-card-facts">
                {item.beatTitle ? (
                  <>
                    <dt>所属瞬间</dt>
                    <dd>{item.beatTitle}</dd>
                  </>
                ) : null}
                {item.actTitle ? (
                  <>
                    <dt>所属幕</dt>
                    <dd>{item.actTitle}</dd>
                  </>
                ) : null}
                {item.date ? (
                  <>
                    <dt>日期</dt>
                    <dd>{item.date}</dd>
                  </>
                ) : null}
                {item.place ? (
                  <>
                    <dt>地点</dt>
                    <dd>{item.place}</dd>
                  </>
                ) : null}
                <dt>文件名</dt>
                <dd>{item.media.name || '未命名'}</dd>
                <dt>类型</dt>
                <dd>{isVideo ? '视频' : '照片'}</dd>
              </dl>
              {item.beatId ? (
                <div className="tt-card-actions">
                  <button
                    type="button"
                    className="tt-btn"
                    onClick={() => {
                      const targetBeatId = item.beatId!;
                      closeLightbox();
                      openDrawer({ kind: 'beat', beatId: targetBeatId });
                    }}
                  >
                    查看瞬间详情
                  </button>
                </div>
              ) : null}
            </aside>
          ) : null}
        </div>

        {total > 1 ? (
          <div className="lb-strip" role="tablist" aria-label="缩略图列表">
            {stripItems.map(({ entry, idx }) => {
              const active = idx === lightbox.index;
              return (
                <button
                  key={`${entry.media.id}-${idx}`}
                  ref={active ? activeThumbRef : undefined}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`切换到第 ${idx + 1} 项`}
                  className={active ? 'lb-thumb active' : 'lb-thumb'}
                  onClick={() => setLightboxIndex(idx)}
                >
                  <MediaImage
                    media={entry.media}
                    alt={entry.media.caption || entry.beatTitle || ''}
                    className="lb-thumb-frame"
                  />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

export function Lightbox() {
  const lightbox = useUiStore((s) => s.lightbox);
  if (!lightbox || lightbox.items.length === 0) return null;
  return <LightboxModal lightbox={lightbox} />;
}
