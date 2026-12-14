import type { StarObstacleRect } from '@tidetrace/engines';
import type { ThemeId } from '@tidetrace/ui-tokens';

export type StarOffsetMap = Map<string, readonly [number, number]>;

export interface StarStageMetrics {
  readonly width: number;
  readonly height: number;
  readonly headingRight: number;
  readonly headingBottom: number;
  readonly mastheadBottom: number;
  readonly obstacles: readonly StarObstacleRect[];
}

export function getStarOffsetStorageKey(archiveId: string): string {
  return `tidetrace.starmap.offsets.${archiveId}`;
}

export function loadSavedStarOffsets(archiveId: string): StarOffsetMap {
  const out: StarOffsetMap = new Map();
  if (typeof window === 'undefined') return out;
  try {
    const raw = window.localStorage.getItem(getStarOffsetStorageKey(archiveId));
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value) || value.length !== 2) continue;
      const dx = Number(value[0]);
      const dy = Number(value[1]);
      if (Number.isFinite(dx) && Number.isFinite(dy) && Math.abs(dx) <= 2 && Math.abs(dy) <= 2) {
        out.set(id, [dx, dy]);
      }
    }
  } catch {
    // 忽略损坏的本地缓存或受限存储环境
  }
  return out;
}

export function saveStarOffsets(archiveId: string, offsets: StarOffsetMap): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getStarOffsetStorageKey(archiveId);
    if (offsets.size === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    const obj: Record<string, readonly [number, number]> = {};
    for (const [id, pair] of offsets) {
      obj[id] = [Number(pair[0].toFixed(4)), Number(pair[1].toFixed(4))];
    }
    window.localStorage.setItem(key, JSON.stringify(obj));
  } catch {
    // 隐私模式或配额受限时静默忽略
  }
}

export function resolveTrailTintRgb(theme: ThemeId): string {
  if (theme === 'b') return '255,180,108';
  if (theme === 'c') return '168,212,255';
  return '255,212,155';
}

function toRelativeRect(rect: DOMRect, vpRect: DOMRect): StarObstacleRect {
  return {
    left: Math.round(rect.left - vpRect.left),
    right: Math.round(rect.right - vpRect.left),
    top: Math.round(rect.top - vpRect.top),
    bottom: Math.round(rect.bottom - vpRect.top),
  };
}

/**
 * 实测星图视口尺寸与真实界面障碍物矩形（顶栏 / 侧栏 / 左上角控制区 — B7.1）。
 */
export function measureStarStageMetrics(
  viewport: HTMLElement,
  heading: HTMLElement | null,
): StarStageMetrics {
  const vpRect = viewport.getBoundingClientRect();
  const width = Math.max(320, Math.round(viewport.clientWidth || vpRect.width || 1280));
  const height = Math.max(320, Math.round(viewport.clientHeight || vpRect.height || 800));
  const obstacles: StarObstacleRect[] = [];

  let mastheadBottom = 76;
  const masthead = document.querySelector<HTMLElement>('.masthead');
  if (masthead) {
    const rel = toRelativeRect(masthead.getBoundingClientRect(), vpRect);
    if (rel.right > rel.left && rel.bottom > rel.top) {
      obstacles.push(rel);
      mastheadBottom = Math.max(72, rel.bottom);
    }
  }

  const sideNav = document.querySelector<HTMLElement>('#side-nav');
  if (sideNav) {
    const rel = toRelativeRect(sideNav.getBoundingClientRect(), vpRect);
    if (rel.right > rel.left && rel.bottom > rel.top) {
      obstacles.push(rel);
    }
  }

  const botOrb = document.querySelector<HTMLElement>('.tbot-orb-btn');
  if (botOrb) {
    const rel = toRelativeRect(botOrb.getBoundingClientRect(), vpRect);
    if (rel.right > rel.left && rel.bottom > rel.top) {
      obstacles.push(rel);
    }
  }

  let headingRight = 360;
  let headingBottom = 260;
  if (heading) {
    const rel = toRelativeRect(heading.getBoundingClientRect(), vpRect);
    if (rel.right > rel.left && rel.bottom > rel.top) {
      obstacles.push(rel);
      headingRight = Math.max(0, rel.right);
      headingBottom = Math.max(0, rel.bottom);
    }
  }

  return {
    width,
    height,
    headingRight,
    headingBottom,
    mastheadBottom,
    obstacles,
  };
}
