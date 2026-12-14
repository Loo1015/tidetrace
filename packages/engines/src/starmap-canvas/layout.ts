const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface StarNodeInput {
  readonly id: string;
  readonly count: number;
  readonly featured: number;
  readonly beatIds: readonly string[];
  readonly radius?: number;
}

export interface StarEdge {
  readonly i: number;
  readonly j: number;
  readonly count: number;
}

export interface StarGraphResult {
  readonly orderedIndices: readonly number[];
  readonly edges: readonly StarEdge[];
  readonly adjacency: readonly Map<number, number>[];
}

export interface StarFieldBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface StarObstacleRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface PlacedStarNode {
  readonly id: string;
  readonly rank: number;
  readonly major: boolean;
  readonly seed: number;
  readonly coreSizePx: number;
  readonly twinkleDurationSec: number;
  readonly twinkleDelaySec: number;
  readonly radius: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

export interface StarMapLayoutInput {
  readonly nodes: readonly StarNodeInput[];
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly headingRight?: number;
  readonly headingBottom?: number;
  readonly obstacles?: readonly StarObstacleRect[];
  readonly savedOffsets?: ReadonlyMap<string, readonly [dxRatio: number, dyRatio: number]>;
}

export interface StarMapLayoutResult {
  readonly wide: boolean;
  readonly totalHeight: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly clusterRadius: number;
  readonly orbitRadius: number;
  readonly field: StarFieldBounds;
  readonly stars: PlacedStarNode[];
  readonly edges: readonly StarEdge[];
  readonly adjacency: readonly Map<number, number>[];
  readonly selfStar: { readonly x: number; readonly y: number; readonly radius: number };
}

export function buildCoOccurrenceGraph(rawNodes: readonly StarNodeInput[]): StarGraphResult {
  const rawAdj: Array<Map<number, number>> = rawNodes.map(() => new Map());
  const rawShared = new Map<string, number[]>();

  rawNodes.forEach((node, index) => {
    for (const beatId of node.beatIds) {
      let group = rawShared.get(beatId);
      if (!group) {
        group = [];
        rawShared.set(beatId, group);
      }
      group.push(index);
    }
  });

  for (const grp of rawShared.values()) {
    for (let a = 0; a < grp.length; a++) {
      for (let b = a + 1; b < grp.length; b++) {
        const i = grp[a]!;
        const j = grp[b]!;
        rawAdj[i]!.set(j, (rawAdj[i]!.get(j) ?? 0) + 1);
        rawAdj[j]!.set(i, (rawAdj[j]!.get(i) ?? 0) + 1);
      }
    }
  }

  const importanceOf = (i: number): number => {
    const node = rawNodes[i]!;
    return node.featured * 3 + node.count * 1.2 + (rawAdj[i]?.size ?? 0) * 0.8;
  };

  const orderedIndices = rawNodes
    .map((_, i) => i)
    .sort(
      (a, b) =>
        importanceOf(b) - importanceOf(a) ||
        rawNodes[b]!.featured - rawNodes[a]!.featured ||
        rawNodes[b]!.count - rawNodes[a]!.count ||
        rawNodes[a]!.id.localeCompare(rawNodes[b]!.id),
    );

  const rankOf = new Map<number, number>();
  orderedIndices.forEach((origIdx, rank) => rankOf.set(origIdx, rank));

  const adjacency: Array<Map<number, number>> = orderedIndices.map(() => new Map());
  const edges: StarEdge[] = [];
  for (let rankA = 0; rankA < orderedIndices.length; rankA++) {
    const origA = orderedIndices[rankA]!;
    for (const [origB, count] of rawAdj[origA]!) {
      const rankB = rankOf.get(origB);
      if (rankB === undefined) continue;
      adjacency[rankA]!.set(rankB, count);
      if (rankA < rankB) edges.push({ i: rankA, j: rankB, count });
    }
  }

  return { orderedIndices, edges, adjacency };
}

/**
 * 将星点约束在安全边与界面障碍物（顶栏/侧栏/标题卡/悬浮按钮/竹蜻蜓）之外，碰障时就近推出。
 */
export function constrainStarPoint(
  radius: number,
  rawX: number,
  rawY: number,
  field: StarFieldBounds,
  obstacles: readonly StarObstacleRect[],
  scrollTop = 0,
): [number, number] {
  let x = clamp(rawX, field.left + radius, Math.max(field.left + radius, field.right - radius));
  let y = clamp(rawY, field.top + radius, Math.max(field.top + radius, field.bottom - radius));
  const pad = radius + 6;

  for (let pass = 0; pass < 3; pass++) {
    let hit = false;
    for (const o of obstacles) {
      const vy = y - scrollTop;
      const left = o.left - pad;
      const right = o.right + pad;
      const upper = o.top - pad;
      const lower = o.bottom + pad;
      if (x <= left || x >= right || vy <= upper || vy >= lower) continue;

      let best = Infinity;
      let nx = x;
      let ny = y;
      const candidates: ReadonlyArray<readonly [number, number]> = [
        [left, y],
        [right, y],
        [x, upper + scrollTop],
        [x, lower + scrollTop],
      ];
      for (const [cx, cy] of candidates) {
        if (
          cx < field.left + radius ||
          cx > field.right - radius ||
          cy < field.top + radius ||
          cy > field.bottom - radius
        ) {
          continue;
        }
        const cost = Math.hypot(cx - x, cy - y);
        if (cost < best) {
          best = cost;
          nx = cx;
          ny = cy;
        }
      }
      if (!Number.isFinite(best)) continue;
      x = nx;
      y = ny;
      hit = true;
    }
    if (!hit) break;
  }
  return [x, y];
}

function hashSeed(id: string): number {
  let seed = 0;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  return seed;
}

/**
 * Obsidian 风格环形力导向星团布局算法（黄金角初始化 + 32 轮斥力/共同瞬间引力/目标半径弹簧松弛）。
 */
export function computeStarMapLayout(input: StarMapLayoutInput): StarMapLayoutResult {
  const {
    nodes: rawNodes,
    viewportWidth: w,
    viewportHeight: h,
    headingRight = 0,
    headingBottom = 0,
    obstacles = [],
    savedOffsets,
  } = input;

  const { orderedIndices, edges, adjacency } = buildCoOccurrenceGraph(rawNodes);
  const n = orderedIndices.length;
  const wide = w >= 960;

  let cx: number;
  let cy: number;
  let clusterRadius: number;
  let totalHeight: number;

  if (wide) {
    cx = Math.round(clamp(Math.max(w * 0.55, headingRight + 245), w * 0.52, w * 0.63));
    cy = Math.round(clamp(h * 0.52, 190, Math.max(190, h - 170)));
    const maxR = Math.max(130, Math.min(cx - headingRight - 28, w - cx - 64, cy - 84, h - cy - 64));
    clusterRadius = Math.min(maxR, 175 + Math.sqrt(Math.max(1, n)) * 34);
    totalHeight = h;
  } else {
    cx = Math.round(w * 0.5);
    clusterRadius = Math.max(115, Math.min(w * 0.39, 230));
    cy = Math.round(Math.max(h * 0.58, headingBottom + clusterRadius + 40));
    totalHeight = Math.max(h, Math.ceil(cy + clusterRadius + 76));
  }

  const field: StarFieldBounds = {
    left: 20,
    top: 16,
    right: Math.max(60, w - 20),
    bottom: Math.max(60, totalHeight - 20),
  };

  const targetR = orderedIndices.map((_, i) =>
    i === 0 ? (n > 2 ? clusterRadius * 0.06 : 0) : clusterRadius * (0.24 + 0.76 * Math.sqrt(i / Math.max(1, n - 1))),
  );
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ang = i * 2.39996323 + 0.38;
    px[i] = cx + Math.cos(ang) * (targetR[i] ?? 0);
    py[i] = cy + Math.sin(ang) * (targetR[i] ?? 0);
  }

  const minSep = clamp((clusterRadius * 1.48) / Math.sqrt(Math.max(n, 4)), 76, 118);
  for (let iter = 0; iter < 32; iter++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = (px[j] ?? 0) - (px[i] ?? 0);
        let dy = (py[j] ?? 0) - (py[i] ?? 0);
        let d = Math.hypot(dx, dy);
        if (d < minSep) {
          if (d < 0.1) {
            dx = Math.cos(i + j);
            dy = Math.sin(i + j);
            d = 1;
          }
          const push = ((minSep - d) * 0.36) / d;
          px[i] = (px[i] ?? 0) - dx * push;
          py[i] = (py[i] ?? 0) - dy * push;
          px[j] = (px[j] ?? 0) + dx * push;
          py[j] = (py[j] ?? 0) + dy * push;
        }
      }
    }
    for (const e of edges) {
      const dx = (px[e.j] ?? 0) - (px[e.i] ?? 0);
      const dy = (py[e.j] ?? 0) - (py[e.i] ?? 0);
      const d = Math.hypot(dx, dy);
      if (d > minSep * 0.95) {
        const pull = 0.022 * Math.min(3, e.count);
        px[e.i] = (px[e.i] ?? 0) + dx * pull;
        py[e.i] = (py[e.i] ?? 0) + dy * pull;
        px[e.j] = (px[e.j] ?? 0) - dx * pull;
        py[e.j] = (py[e.j] ?? 0) - dy * pull;
      }
    }
    for (let i = 0; i < n; i++) {
      const dx = (px[i] ?? 0) - cx;
      const dy = (py[i] ?? 0) - cy;
      const d = Math.hypot(dx, dy);
      const tr = targetR[i] ?? 0;
      if (d > 0.1) {
        const k = ((tr - d) * 0.18) / d;
        px[i] = (px[i] ?? 0) + dx * k;
        py[i] = (py[i] ?? 0) + dy * k;
      }
    }
  }

  const majorCount = Math.max(2, Math.ceil(n * 0.35));
  const stars: PlacedStarNode[] = orderedIndices.map((origIdx, rank) => {
    const raw = rawNodes[origIdx]!;
    const score = raw.featured * 2.4 + raw.count + (adjacency[rank]?.size ?? 0) * 0.6;
    const seed = hashSeed(raw.id);
    const radius = raw.radius ?? 24;
    const [bx, by] = constrainStarPoint(radius, px[rank] ?? cx, py[rank] ?? cy, field, obstacles, 0);
    const saved = savedOffsets?.get(raw.id);
    const [fx, fy] = saved
      ? constrainStarPoint(radius, bx + saved[0] * w, by + saved[1] * h, field, obstacles, 0)
      : [bx, by];
    return {
      id: raw.id,
      rank,
      major: rank < majorCount,
      seed,
      coreSizePx: Number((4.5 + Math.min(5, score * 0.38)).toFixed(1)),
      twinkleDurationSec: Number((1.9 + (seed % 20) / 10).toFixed(1)),
      twinkleDelaySec: Number((-((seed >>> 5) % 40) / 10).toFixed(1)),
      radius,
      baseX: bx,
      baseY: by,
      x: fx,
      y: fy,
    };
  });

  const selfStar = {
    x: wide ? Math.max(field.left + 120, field.right - 96) : 52,
    y: wide ? Math.max(field.top + 114, 118) : Math.max(headingBottom + 48, 184),
    radius: 28,
  };

  return {
    wide,
    totalHeight,
    centerX: cx,
    centerY: cy,
    clusterRadius,
    orbitRadius: Math.round(clusterRadius * 1.08),
    field,
    stars,
    edges,
    adjacency,
    selfStar,
  };
}
