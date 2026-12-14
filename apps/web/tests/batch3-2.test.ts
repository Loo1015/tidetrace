import {
  type MediaRef,
  buildDemoArchive,
  createAct,
  createBeat,
  createEmptyArchive,
  createMediaRef,
} from '@tidetrace/core';
import { afterEach, describe, expect, it } from 'vitest';
import { computeTimelineLayout } from '../src/features/timeline/timeline-layout';
import {
  formatDateSpan,
  inferMediaMime,
  isBeatOnTimeline,
  isVisualMedia,
} from '../src/lib/archive-helpers';
import { useUiStore } from '../src/stores/ui-store';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function makeMedia(overrides: Partial<MediaRef> = {}): MediaRef {
  return {
    ...createMediaRef('sample.jpg', 'photo', HASH_A, HASH_B, 'image/jpeg'),
    ...overrides,
  };
}

describe('computeTimelineLayout', () => {
  it('keeps boundary-touching acts on lane 0 while placing parallel overlapping act on lane 1 (B4.2)', async () => {
    const demo = await buildDemoArchive();
    const layout = computeTimelineLayout(demo.data, { nowDate: '2026-06-15' });

    expect(layout.acts).toHaveLength(5);
    const laneByTitle = new Map(layout.acts.map((b) => [b.act.title, b.lane]));

    // 1998–2010, 2010–2014, 2014–2021, 2021– 共用 lane 0；并行 2018–2024 独立占 lane 1
    expect(laneByTitle.get('梧桐街的童年与中学')).toBe(0);
    expect(laneByTitle.get('珞珈山下四年')).toBe(0);
    expect(laneByTitle.get('沪漂站稳脚跟')).toBe(0);
    expect(laneByTitle.get('把日子过慢下来')).toBe(0);
    expect(laneByTitle.get('业余胶片记录计划')).toBe(1);
    expect(layout.laneCount).toBe(2);

    // 同轨相邻幕带之间保留 8px 视觉缝隙
    const lane0 = layout.acts.filter((b) => b.lane === 0).sort((a, b) => a.left - b.left);
    for (let i = 0; i < lane0.length - 1; i += 1) {
      const prev = lane0[i]!;
      const next = lane0[i + 1]!;
      expect(prev.left + prev.width).toBeLessThanOrEqual(next.left - 8);
    }
  });

  it('respects explicit onTimeline true/false overrides regardless of featured flag (B4)', () => {
    const doc = createEmptyArchive('测试时间线', false);
    const act = { ...createAct('第一幕'), start: '2020', end: '2024', order: 1024 };
    doc.acts.push(act);

    const featuredHidden = {
      ...createBeat('精选但强制下轴', act.id, null),
      title: '隐藏精选',
      date: '2021-03-01',
      featured: true,
      onTimeline: false,
      order: 1024,
    };
    const normalShown = {
      ...createBeat('普通但强制上轴', act.id, null),
      title: '显式上轴',
      date: '2022-05-01',
      featured: false,
      onTimeline: true,
      order: 2048,
    };
    const normalHidden = {
      ...createBeat('普通刻度', act.id, null),
      title: '普通刻度',
      date: '2023-07-01',
      featured: false,
      order: 3072,
    };
    doc.beats.push(featuredHidden, normalShown, normalHidden);

    expect(isBeatOnTimeline(featuredHidden)).toBe(false);
    expect(isBeatOnTimeline(normalShown)).toBe(true);
    expect(isBeatOnTimeline(normalHidden)).toBe(false);

    const layout = computeTimelineLayout(doc, { nowDate: '2025-01-01' });
    expect(layout.cards.map((c) => c.beat.title)).toEqual(['显式上轴']);
    expect(layout.ticks.map((t) => t.beat.title)).toEqual(['隐藏精选', '普通刻度']);
  });

  it('uses deterministic nowDate for open-ended acts and produces strictly non-decreasing knots (B4.3 & B4.4)', () => {
    const doc = createEmptyArchive('开放结尾测试', false);
    doc.acts.push({ ...createAct('当下这一幕'), start: '2020', end: '', order: 1024 });

    const a1 = computeTimelineLayout(doc, { nowDate: '2025-06-01' });
    const a2 = computeTimelineLayout(doc, { nowDate: '2025-06-01' });
    const b = computeTimelineLayout(doc, { nowDate: '2030-06-01' });

    expect(a1.layoutSignature).toBe(a2.layoutSignature);
    expect(b.totalWidth).toBeGreaterThan(a1.totalWidth);
    expect(b.acts[0]!.endYear).toBeGreaterThan(a1.acts[0]!.endYear);

    expect(b.knots.length).toBeGreaterThan(1);
    for (let i = 1; i < b.knots.length; i += 1) {
      expect(b.knots[i]!.x).toBeGreaterThanOrEqual(b.knots[i - 1]!.x);
      expect(b.knots[i]!.year).toBeGreaterThanOrEqual(b.knots[i - 1]!.year);
    }
  });

  it('handles empty archive cleanly without NaN or crashes', () => {
    const empty = createEmptyArchive('空档案', false);
    const layout = computeTimelineLayout(empty, { nowDate: '2026-01-01' });

    expect(layout.acts).toEqual([]);
    expect(layout.cards).toEqual([]);
    expect(layout.ticks).toEqual([]);
    expect(layout.knots).toEqual([]);
    expect(layout.totalWidth).toBe(0);
    expect(layout.layoutSignature).toBe('empty');
    expect(formatDateSpan('', '')).toBe('日期未填');
    expect(formatDateSpan('2021', '')).toBe('2021 – 至今');
    expect(formatDateSpan('1998', '2010')).toBe('1998 – 2010');
  });
});

describe('ui-store typed overlays (B6.5)', () => {
  afterEach(() => {
    useUiStore.getState().resetOverlays();
  });

  it('manages typed drawer state, empty-items guard, index clamping, wrapping, and resetOverlays', () => {
    const api = () => useUiStore.getState();

    api().openDrawer({ kind: 'beat', beatId: 'beat-1' });
    expect(api().drawer).toEqual({ kind: 'beat', beatId: 'beat-1' });

    api().openDrawer({ kind: 'self' });
    expect(api().drawer).toEqual({ kind: 'self' });

    api().closeDrawer();
    expect(api().drawer).toBeNull();

    // 空 items 守卫：绝不打开空灯箱
    api().openLightbox({ items: [], index: 0 });
    expect(api().lightbox).toBeNull();

    const items = [
      { media: makeMedia({ id: 'm1', name: '1.jpg' }), beatTitle: '一' },
      { media: makeMedia({ id: 'm2', name: '2.jpg' }), beatTitle: '二' },
      { media: makeMedia({ id: 'm3', name: '3.jpg' }), beatTitle: '三' },
    ];

    // 越界 index 夹紧
    api().openLightbox({ items, index: 99 });
    expect(api().lightbox?.index).toBe(2);

    api().openLightbox({ items, index: -5 });
    expect(api().lightbox?.index).toBe(0);

    // 循环翻页回绕
    api().setLightboxIndex(-1);
    expect(api().lightbox?.index).toBe(2);

    api().setLightboxIndex(3);
    expect(api().lightbox?.index).toBe(0);

    // resetOverlays 同时清空抽屉与灯箱
    api().openDrawer({ kind: 'person', personId: 'p-1' });
    expect(api().drawer).not.toBeNull();
    expect(api().lightbox).not.toBeNull();
    api().resetOverlays();
    expect(api().drawer).toBeNull();
    expect(api().lightbox).toBeNull();
  });
});

describe('inferMediaMime & isVisualMedia (B5.2, B5.3, B8)', () => {
  it('maps photo and video extensions accurately and handles video with empty preview', () => {
    const pngPhoto = makeMedia({ name: 'frame.PNG', kind: 'photo', previewType: 'image/webp' });
    expect(inferMediaMime(pngPhoto, 'preview')).toBe('image/webp');
    expect(inferMediaMime(pngPhoto, 'original')).toBe('image/png');

    const movVideoNoPreview: MediaRef = {
      id: 'vid-1',
      name: 'night-train.MOV',
      kind: 'video',
      original: HASH_A,
      preview: '',
      previewType: '',
      visible: true,
      caption: '夜行列车',
    };
    expect(inferMediaMime(movVideoNoPreview, 'original')).toBe('video/quicktime');
    expect(inferMediaMime(movVideoNoPreview, 'preview')).toBe('image/jpeg');
    expect(isVisualMedia(movVideoNoPreview)).toBe(true);

    const webmVideo: MediaRef = {
      ...movVideoNoPreview,
      id: 'vid-2',
      name: 'clip.webm',
    };
    expect(inferMediaMime(webmVideo, 'original')).toBe('video/webm');

    const unknownVideo: MediaRef = {
      ...movVideoNoPreview,
      id: 'vid-3',
      name: 'clip.bin',
    };
    expect(inferMediaMime(unknownVideo, 'original')).toBe('video/mp4');
  });

  it('strictly excludes attachment and hidden media from visual media', () => {
    const attachment: MediaRef = {
      id: 'att-1',
      name: 'ticket.pdf',
      kind: 'attachment',
      original: HASH_A,
      preview: '',
      previewType: '',
      visible: true,
      caption: '车票',
    };
    const hiddenPhoto = makeMedia({ visible: false });
    const visiblePhoto = makeMedia({ visible: true });

    expect(isVisualMedia(attachment)).toBe(false);
    expect(isVisualMedia(hiddenPhoto)).toBe(false);
    expect(isVisualMedia(visiblePhoto)).toBe(true);
  });
});
