import {
  type PlacedStarNode,
  type StarEdge,
  type StarFieldBounds,
  type StarObstacleRect,
  constrainStarPoint,
} from './layout.ts';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface MeshArc {
  readonly ax: number;
  readonly ay: number;
  readonly cx: number;
  readonly cy: number;
  readonly bx: number;
  readonly by: number;
  readonly pathD: string;
  readonly kind: 'root' | 'co' | 'web';
}

export type StarDirection = 'ArrowRight' | 'ArrowLeft' | 'ArrowDown' | 'ArrowUp';

export interface PeekPosition {
  readonly x: number;
  readonly y: number;
  readonly fromLeft: boolean;
}

/**
 * 拖拽单颗星时 6 轮涟漪推开邻星，保证星点不重叠且不越出安全域。
 */
export function resolveNeighborPush(
  grabbedIndex: number,
  stars: PlacedStarNode[],
  field: StarFieldBounds,
  obstacles: readonly StarObstacleRect[],
  scrollTop = 0,
): Set<number> {
  const grabbed = stars[grabbedIndex];
  const touched = new Set<number>();
  if (!grabbed) return touched;

  let moving = new Set<number>([grabbedIndex]);
  for (let pass = 0; pass < 6 && moving.size > 0; pass++) {
    const displaced = new Set<number>();
    for (const aIdx of moving) {
      const a = stars[aIdx]!;
      for (let bIdx = 0; bIdx < stars.length; bIdx++) {
        if (bIdx === aIdx || bIdx === grabbedIndex) continue;
        const b = stars[bIdx]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const separation = a.radius + b.radius + 14;
        if (distance >= separation - 0.1) continue;

        const angle =
          distance > 0.1 ? Math.atan2(dy, dx) : Math.atan2(b.baseY - a.baseY, b.baseX - a.baseX);
        const beforeX = b.x;
        const beforeY = b.y;
        const r = b.radius;
        const left = field.left + r;
        const right = field.right - r;
        const top = field.top + r;
        const bottom = field.bottom - r;

        let nx = clamp(a.x + Math.cos(angle) * separation, left, right);
        let ny = clamp(a.y + Math.sin(angle) * separation, top, bottom);

        if (Math.hypot(nx - a.x, ny - a.y) < separation - 0.1) {
          let best = Infinity;
          const tryCandidate = (ex: number, ey: number): void => {
            if (ex < left || ex > right || ey < top || ey > bottom) return;
            const cost = Math.hypot(ex - beforeX, ey - beforeY);
            if (cost < best) {
              best = cost;
              nx = ex;
              ny = ey;
            }
          };
          for (const edgeX of [left, right]) {
            const sq = separation ** 2 - (edgeX - a.x) ** 2;
            if (sq < 0) continue;
            const gap = Math.sqrt(sq);
            tryCandidate(edgeX, a.y - gap);
            tryCandidate(edgeX, a.y + gap);
          }
          for (const edgeY of [top, bottom]) {
            const sq = separation ** 2 - (edgeY - a.y) ** 2;
            if (sq < 0) continue;
            const gap = Math.sqrt(sq);
            tryCandidate(a.x - gap, edgeY);
            tryCandidate(a.x + gap, edgeY);
          }
        }

        const [cx, cy] = constrainStarPoint(b.radius, nx, ny, field, obstacles, scrollTop);
        b.x = cx;
        b.y = cy;
        if (Math.hypot(b.x - beforeX, b.y - beforeY) > 0.1) {
          displaced.add(bIdx);
          touched.add(bIdx);
        }
      }
    }
    moving = displaced;
  }
  return touched;
}

/**
 * 生成「我自己」常明星点亮后的全屏二次贝塞尔曲线星网（母丝 + 共同瞬间边 + 2 近邻织网）。
 */
export function computeSelfMeshArcs(
  selfPos: { readonly x: number; readonly y: number },
  stars: readonly Pick<PlacedStarNode, 'x' | 'y'>[],
  edges: readonly StarEdge[],
): MeshArc[] {
  if (!stars.length) return [];
  const arcs: MeshArc[] = [];
  const added = new Set<string>();

  const pushArc = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    bend: number,
    kind: MeshArc['kind'],
  ): void => {
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const cx = mx + (-dy / dist) * bend;
    const cy = my + (dx / dist) * bend;
    arcs.push({
      ax,
      ay,
      cx,
      cy,
      bx,
      by,
      pathD: `M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`,
      kind,
    });
  };

  const byDistToSelf = stars
    .map((s, idx) => ({ idx, d: Math.hypot(s.x - selfPos.x, s.y - selfPos.y) }))
    .sort((a, b) => a.d - b.d);
  const anchorCount = Math.min(stars.length, Math.max(3, Math.min(5, Math.ceil(stars.length * 0.4))));
  const anchors = new Set<number>();
  for (let k = 0; k < byDistToSelf.length && anchors.size < anchorCount; k++) {
    if (k < 2 || k % 2 === 0 || anchors.size < 3) anchors.add(byDistToSelf[k]!.idx);
  }
  let order = 0;
  for (const idx of anchors) {
    const target = stars[idx]!;
    const dist = Math.hypot(target.x - selfPos.x, target.y - selfPos.y);
    const dir = order % 2 === 0 ? 1 : -1;
    pushArc(selfPos.x, selfPos.y, target.x, target.y, clamp(dist * 0.22, 24, 96) * dir, 'root');
    order++;
  }

  const pairKey = (i: number, j: number): string => (i < j ? `${i}:${j}` : `${j}:${i}`);
  for (const e of edges) {
    const key = pairKey(e.i, e.j);
    if (added.has(key)) continue;
    added.add(key);
    const a = stars[e.i];
    const b = stars[e.j];
    if (!a || !b) continue;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const sign = (e.i + e.j) % 2 === 0 ? 1 : -1;
    pushArc(a.x, a.y, b.x, b.y, clamp(dist * 0.16, 14, 52) * sign, 'co');
  }

  for (let i = 0; i < stars.length; i++) {
    const a = stars[i]!;
    const nearest = stars
      .map((s, j) => ({ j, d: i === j ? Infinity : Math.hypot(s.x - a.x, s.y - a.y) }))
      .sort((u, v) => u.d - v.d)
      .slice(0, 2);
    for (const { j, d } of nearest) {
      if (!Number.isFinite(d)) continue;
      const key = pairKey(i, j);
      if (added.has(key)) continue;
      added.add(key);
      const b = stars[j]!;
      const sign = (i * 3 + j) % 2 === 0 ? 1 : -1;
      pushArc(a.x, a.y, b.x, b.y, clamp(d * 0.18, 12, 46) * sign, 'web');
    }
  }

  return arcs;
}

/**
 * 方向键在 ±45° 扇形内查找最近邻星。
 */
export function findDirectionalNeighbor(
  stars: readonly Pick<PlacedStarNode, 'x' | 'y'>[],
  currentIndex: number,
  direction: StarDirection,
): number {
  const current = stars[currentIndex];
  if (!current) return -1;
  const vectors: Record<StarDirection, readonly [number, number]> = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowUp: [0, -1],
  };
  const [vx, vy] = vectors[direction];
  let best = -1;
  let bestDist = Infinity;
  for (let j = 0; j < stars.length; j++) {
    if (j === currentIndex) continue;
    const target = stars[j]!;
    const dx = target.x - current.x;
    const dy = target.y - current.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) continue;
    const cos = (dx * vx + dy * vy) / dist;
    if (cos < Math.SQRT1_2) continue;
    if (dist < bestDist) {
      bestDist = dist;
      best = j;
    }
  }
  return best;
}

export function computePeekPosition(
  starX: number,
  starY: number,
  scrollTop: number,
  starWidth: number,
  peekWidth: number,
  peekHeight: number,
  viewportW: number,
  viewportH: number,
): PeekPosition {
  const y = starY - scrollTop;
  const gap = starWidth * 0.45 + 24;
  const side = starX + gap + peekWidth > viewportW - 12 ? starX - gap - peekWidth : starX + gap;
  return {
    x: clamp(side, 18, Math.max(18, viewportW - peekWidth - 18)),
    y: clamp(y - peekHeight * 0.4, 76, Math.max(76, viewportH - peekHeight - 28)),
    fromLeft: side < starX,
  };
}
