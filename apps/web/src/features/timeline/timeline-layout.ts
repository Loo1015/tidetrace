import {
  type ActRecord,
  type ArchiveDocument,
  type BeatRecord,
  compareBeatsByDate,
  isActNode,
  listChildren,
  matchesBeatFilter,
} from '@tidetrace/core';
import type { TimelineYearKnot } from '@tidetrace/engines';
import { formatDateSpan, isBeatOnTimeline } from '../../lib/archive-helpers';

export interface TimelineLayoutOptions {
  readonly nowDate?: string;
  readonly query?: string;
}

export interface TimelineActBand {
  readonly act: ActRecord;
  readonly startYear: number;
  readonly endYear: number;
  readonly lane: number;
  readonly left: number;
  width: number;
  readonly beatCount: number;
}

export interface TimelineCardPlacement {
  readonly beat: BeatRecord;
  readonly index: number;
  readonly x: number;
  readonly year: number;
  readonly lower: boolean;
}

export interface TimelineTickPlacement {
  readonly beat: BeatRecord;
  readonly x: number;
  readonly year: number;
}

export interface TimelineYearTick {
  readonly year: number;
  readonly x: number;
  readonly major: boolean;
}

export interface TimelineLayoutModel {
  readonly acts: readonly TimelineActBand[];
  readonly cards: readonly TimelineCardPlacement[];
  readonly ticks: readonly TimelineTickPlacement[];
  readonly yearTicks: readonly TimelineYearTick[];
  readonly knots: readonly TimelineYearKnot[];
  readonly totalWidth: number;
  readonly laneCount: number;
  readonly dateSpanLabel: string;
  readonly layoutSignature: string;
}

const STAGE_LEFT_PAD = 480;
const STAGE_RIGHT_PAD = 320;
const BASE_YEAR_WIDTH = 112;
const PER_CARD_YEAR_WIDTH = 224;
const SAME_TRACK_MIN_GAP = 268;
const ALT_TRACK_MIN_GAP = 148;
const TICK_MIN_GAP = 26;
const BAND_GAP = 8;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

function dayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, Math.max(0, month - 1), Math.max(1, day));
  return Math.max(0, Math.round((current - start) / 86_400_000));
}

/**
 * 将档案日期字符串（YYYY / YYYY-MM / YYYY-MM-DD）解析为十进制年份。
 * - `lane-end`：纯年份按年边界值解析（如 `'2010'` -> `2010`），确保 `1998–2010` 与 `2010–2014` 复用同一轨道（B4.2）。
 * - `visual-end`：纯年份覆盖整年（`'2024'` -> `2024.95`），确保该年内的瞬间落于幕带内。
 */
export function parseArchiveYear(
  raw: string,
  mode: 'start' | 'mid' | 'lane-end' | 'visual-end',
): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const parts = clean.split('-').map((p) => Number(p));
  const y = parts[0];
  if (y === undefined || !Number.isFinite(y) || y <= 0) return null;

  if (parts.length === 1) {
    if (mode === 'start' || mode === 'lane-end') return y;
    if (mode === 'mid') return y + 0.5;
    return y + 0.95;
  }

  const m = parts[1] ?? 1;
  if (parts.length === 2) {
    if (mode === 'start') return y + (m - 1) / 12;
    if (mode === 'mid') return y + (m - 0.5) / 12;
    return y + m / 12;
  }

  const d = parts[2] ?? 1;
  return y + dayOfYear(y, m, d) / daysInYear(y);
}

interface ResolvedActSpan {
  readonly act: ActRecord;
  readonly laneStart: number;
  readonly laneEnd: number;
  readonly visualStart: number;
  readonly visualEnd: number;
  readonly beatCount: number;
}

function resolveNowYear(nowDate?: string): number {
  const fallback = nowDate ?? new Date().toISOString().slice(0, 10);
  return parseArchiveYear(fallback, 'visual-end') ?? new Date().getUTCFullYear() + 0.5;
}

/**
 * 计算时间线水平布局、重叠幕分轨（B4.2）、上轴/刻度瞬间落位与严格单调年份节点（B4.4）。
 * 纯 TypeScript 零 DOM/React 依赖，支持注入确定性 `nowDate` 在 Node 下直接单测。
 */
export function computeTimelineLayout(
  archive: ArchiveDocument,
  options?: TimelineLayoutOptions,
): TimelineLayoutModel {
  const rawActs = listChildren(archive, 'root').filter(isActNode);
  const query = options?.query?.trim() ?? '';
  const allAssignedBeats = archive.beats.filter((b) => b.actId !== null);
  const filteredBeats = query
    ? allAssignedBeats.filter((b) => matchesBeatFilter(archive, b, { query }))
    : allAssignedBeats;

  const cardBeats = filteredBeats.filter(isBeatOnTimeline).sort(compareBeatsByDate);
  const tickBeats = filteredBeats.filter((b) => !isBeatOnTimeline(b)).sort(compareBeatsByDate);

  if (rawActs.length === 0 && cardBeats.length === 0 && tickBeats.length === 0) {
    return {
      acts: [],
      cards: [],
      ticks: [],
      yearTicks: [],
      knots: [],
      totalWidth: 0,
      laneCount: 0,
      dateSpanLabel: '',
      layoutSignature: 'empty',
    };
  }

  const nowYear = resolveNowYear(options?.nowDate);
  const beatsByAct = new Map<string, BeatRecord[]>();
  for (const beat of allAssignedBeats) {
    if (!beat.actId) continue;
    const list = beatsByAct.get(beat.actId);
    if (list) list.push(beat);
    else beatsByAct.set(beat.actId, [beat]);
  }

  // 1. 解析每一幕的轨道起止年与视觉起止年（开放结尾统一使用 deterministic nowDate — B4.3）
  const actSpans: ResolvedActSpan[] = rawActs.map((act) => {
    const actBeats = beatsByAct.get(act.id) ?? [];
    const beatYears = actBeats
      .map((b) => parseArchiveYear(b.date, 'mid'))
      .filter((y): y is number => y !== null);

    const parsedStart = parseArchiveYear(act.start, 'start');
    const parsedLaneEnd = act.end ? parseArchiveYear(act.end, 'lane-end') : nowYear;
    const parsedVisualEnd = act.end ? parseArchiveYear(act.end, 'visual-end') : nowYear;

    const minBeatYear = beatYears.length ? Math.min(...beatYears) : nowYear;
    const maxBeatYear = beatYears.length ? Math.max(...beatYears) : nowYear;

    const visualStart = parsedStart ?? Math.floor(minBeatYear);
    const visualEnd = Math.max(
      visualStart + 0.35,
      parsedVisualEnd ?? Math.max(visualStart + 0.5, maxBeatYear),
    );
    const laneStart = parsedStart ?? Math.floor(minBeatYear);
    const rawLaneEnd = parsedLaneEnd ?? Math.max(laneStart, maxBeatYear);
    const laneEnd = rawLaneEnd <= laneStart ? laneStart + 0.5 : rawLaneEnd;

    return {
      act,
      laneStart,
      laneEnd,
      visualStart,
      visualEnd,
      beatCount: actBeats.length,
    };
  });

  const actSpanById = new Map(actSpans.map((s) => [s.act.id, s]));

  // 2. 确定全轴年份范围（覆盖所有幕与瞬间）
  const sampleYears: number[] = [];
  for (const span of actSpans) {
    sampleYears.push(span.visualStart, span.visualEnd);
  }
  const resolveBeatYear = (beat: BeatRecord): number => {
    const parsed = parseArchiveYear(beat.date, 'mid');
    if (parsed !== null) return parsed;
    const actSpan = beat.actId ? actSpanById.get(beat.actId) : undefined;
    if (actSpan) return (actSpan.visualStart + actSpan.visualEnd) * 0.5;
    return nowYear;
  };
  for (const beat of [...cardBeats, ...tickBeats]) {
    sampleYears.push(resolveBeatYear(beat));
  }

  const minYearInt = Math.floor(Math.min(...sampleYears));
  const maxYearFloat = Math.max(...sampleYears);
  const maxYearInt = Math.max(minYearInt + 1, Math.ceil(maxYearFloat));

  // 3. 构造按年卡片密度自适应的分段线性年轴，保证 knots 严格单调递增（B4.4）
  const cardsPerYear = new Map<number, number>();
  for (const beat of cardBeats) {
    const yInt = Math.max(minYearInt, Math.min(maxYearInt - 1, Math.floor(resolveBeatYear(beat))));
    cardsPerYear.set(yInt, (cardsPerYear.get(yInt) ?? 0) + 1);
  }

  const yearX = new Map<number, number>();
  const yearWidths = new Map<number, number>();
  const knots: TimelineYearKnot[] = [];
  const yearTicks: TimelineYearTick[] = [];

  let cursorX = STAGE_LEFT_PAD;
  for (let y = minYearInt; y <= maxYearInt; y += 1) {
    yearX.set(y, cursorX);
    knots.push({ x: cursorX, year: y });
    yearTicks.push({
      year: y,
      x: cursorX,
      major: y === minYearInt || y === maxYearInt || y % 5 === 0,
    });
    if (y < maxYearInt) {
      const count = cardsPerYear.get(y) ?? 0;
      const w = Math.max(BASE_YEAR_WIDTH, count * PER_CARD_YEAR_WIDTH);
      yearWidths.set(y, w);
      cursorX += w;
    }
  }

  const yearToX = (decimalYear: number): number => {
    const clamped = Math.max(minYearInt, Math.min(maxYearInt, decimalYear));
    const baseYear = Math.min(maxYearInt - 1, Math.floor(clamped));
    const baseX = yearX.get(baseYear) ?? STAGE_LEFT_PAD;
    const spanW = yearWidths.get(baseYear) ?? BASE_YEAR_WIDTH;
    const frac = Math.max(0, Math.min(1, clamped - baseYear));
    return Math.round(baseX + frac * spanW);
  };

  // 4. 幕带轨道分配：边界相接的幕（prevEndYear <= nextStartYear）复用同一 lane（B4.2）
  const laneIntervals: Array<Array<{ start: number; end: number }>> = [];
  const placedBands: TimelineActBand[] = actSpans.map((span) => {
    let assignedLane = -1;
    for (let lane = 0; lane < laneIntervals.length; lane += 1) {
      const occupied = laneIntervals[lane]!;
      const fits = occupied.every(
        (seg) => seg.end <= span.laneStart || span.laneEnd <= seg.start,
      );
      if (fits) {
        assignedLane = lane;
        occupied.push({ start: span.laneStart, end: span.laneEnd });
        break;
      }
    }
    if (assignedLane < 0) {
      assignedLane = laneIntervals.length;
      laneIntervals.push([{ start: span.laneStart, end: span.laneEnd }]);
    }

    const left = yearToX(span.visualStart);
    const right = yearToX(span.visualEnd);
    return {
      act: span.act,
      startYear: span.visualStart,
      endYear: span.visualEnd,
      lane: assignedLane,
      left,
      width: Math.max(96, right - left),
      beatCount: span.beatCount,
    };
  });

  // 同轨相邻幕带裁出 8px 视觉缝隙（B4.2）
  const bandsByLane = new Map<number, TimelineActBand[]>();
  for (const band of placedBands) {
    const group = bandsByLane.get(band.lane);
    if (group) group.push(band);
    else bandsByLane.set(band.lane, [band]);
  }
  for (const group of bandsByLane.values()) {
    group.sort((a, b) => a.left - b.left);
    for (let i = 0; i < group.length - 1; i += 1) {
      const prev = group[i]!;
      const next = group[i + 1]!;
      prev.width = Math.max(24, next.left - prev.left - BAND_GAP);
    }
  }

  // 5. 上轴精选/覆盖卡片落位（上下交替，避免同轨和邻轨碰撞，且避开左侧导览）
  const cards: TimelineCardPlacement[] = [];
  let lastUpperX = -Infinity;
  let lastLowerX = -Infinity;
  let lastAnyX = -Infinity;

  cardBeats.forEach((beat, index) => {
    const year = resolveBeatYear(beat);
    const lower = index % 2 === 1;
    const rawX = yearToX(year);
    const sameMin = (lower ? lastLowerX : lastUpperX) + SAME_TRACK_MIN_GAP;
    const altMin = lastAnyX + ALT_TRACK_MIN_GAP;
    const x = Math.round(Math.max(STAGE_LEFT_PAD, rawX, sameMin, altMin));
    cards.push({ beat, index, x, year, lower });
    if (lower) lastLowerX = x;
    else lastUpperX = x;
    lastAnyX = x;
  });

  // 6. 轴上普通瞬间刻度落位
  const ticks: TimelineTickPlacement[] = [];
  let lastTickX = -Infinity;
  for (const beat of tickBeats) {
    const year = resolveBeatYear(beat);
    const x = Math.round(Math.max(STAGE_LEFT_PAD, yearToX(year), lastTickX + TICK_MIN_GAP));
    ticks.push({ beat, x, year });
    lastTickX = x;
  }

  const maxRight = Math.max(
    cursorX,
    ...placedBands.map((b) => b.left + b.width),
    ...cards.map((c) => c.x + 140),
    ...ticks.map((t) => t.x + 40),
  );
  const totalWidth = Math.max(1280, Math.round(maxRight + STAGE_RIGHT_PAD));

  const startLabel = String(minYearInt);
  const hasOpenAct = rawActs.some((a) => a.end === '');
  const endLabel = hasOpenAct ? '' : String(Math.floor(maxYearFloat));
  const dateSpanLabel = formatDateSpan(startLabel, endLabel);

  const layoutSignature = [
    totalWidth,
    placedBands.map((b) => `${b.act.id}:${b.left}:${b.width}:${b.lane}`).join(','),
    cards.map((c) => `${c.beat.id}:${c.x}:${c.lower ? 1 : 0}`).join(','),
    ticks.map((t) => `${t.beat.id}:${t.x}`).join(','),
  ].join('|');

  return {
    acts: placedBands,
    cards,
    ticks,
    yearTicks,
    knots,
    totalWidth,
    laneCount: Math.max(1, laneIntervals.length),
    dateSpanLabel,
    layoutSignature,
  };
}
