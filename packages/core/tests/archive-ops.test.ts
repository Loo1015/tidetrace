import { describe, expect, it } from 'vitest';
import {
  collectMediaHashes,
  collectMediaRefs,
  computePeopleStats,
  createAct,
  createBeat,
  createEmptyArchive,
  createMediaRef,
  createPerson,
  createScene,
  filterVisibleMedia,
  findArchiveNode,
  getNodeKind,
  getNodeLabel,
  getParentKey,
  listChildren,
  matchesBeatFilter,
  moveArchiveNode,
  removeArchiveNode,
  reorderChildren,
} from '../src/index.ts';

const H1 = '1'.repeat(64);
const H2 = '2'.repeat(64);
const H3 = '3'.repeat(64);
const H4 = '4'.repeat(64);

describe('@tidetrace/core archive operations', () => {
  it('collects media refs & unique sorted hashes across beats, persons, and self profile', () => {
    const doc = createEmptyArchive('媒体集合');
    const photo = createMediaRef('a.jpg', 'photo', H2, H1, 'image/webp');
    const hiddenPhoto = { ...createMediaRef('b.jpg', 'photo', H3, H3, 'image/png'), visible: false };
    const avatar = createMediaRef('p.jpg', 'photo', H4, H4, 'image/jpeg');
    const selfAvatar = createMediaRef('me.jpg', 'photo', H1, H1, 'image/webp');

    const beat = createBeat('带图瞬间');
    beat.media.push(photo, hiddenPhoto);
    const person = createPerson('苏念');
    person.avatar = avatar;
    doc.meta.self = { name: '苏屿', bio: '记录者', birthday: '1992-01-01', avatar: selfAvatar };
    doc.beats.push(beat);
    doc.persons.push(person);

    expect(collectMediaRefs(doc)).toHaveLength(4);
    expect(collectMediaHashes(doc)).toEqual([H1, H2, H3, H4]);
    expect(filterVisibleMedia(beat.media, false)).toEqual([photo]);
    expect(filterVisibleMedia(beat.media, true)).toEqual([]);
  });

  it('lists children by date/manual modes, supports scene earliest-beat fallback and inbox sorting', () => {
    const doc = createEmptyArchive('排序测试');
    const actLate = { ...createAct('第二幕'), start: '2020', order: 1024 };
    const actEarly = { ...createAct('第一幕'), start: '2010', order: 2048 };
    doc.acts.push(actLate, actEarly);

    // Date mode on root -> actEarly first
    expect(listChildren(doc, 'root').map((x) => x.id)).toEqual([actEarly.id, actLate.id]);

    // Reorder switches rootSortMode to manual and updates orders
    reorderChildren(doc, 'root', [actLate, actEarly]);
    expect(doc.meta.rootSortMode).toBe('manual');
    expect(listChildren(doc, 'root').map((x) => x.id)).toEqual([actLate.id, actEarly.id]);
    expect(actLate.order).toBe(1024);
    expect(actEarly.order).toBe(2048);

    // Scene without start falls back to its earliest beat date
    const scene = createScene(actEarly.id, '无起始日期的场');
    const beatInScene = { ...createBeat('场内瞬间', actEarly.id, scene.id), date: '2012-03-01' };
    const beatDirect = { ...createBeat('幕下较晚瞬间', actEarly.id, null), date: '2013-01-01' };
    doc.scenes.push(scene);
    doc.beats.push(beatDirect, beatInScene);
    expect(listChildren(doc, actEarly.id).map((x) => x.id)).toEqual([scene.id, beatDirect.id]);

    // Inbox sorts newest createdAt first
    const inboxOld = { ...createBeat('旧收件箱'), createdAt: '2026-01-01T00:00:00.000Z' };
    const inboxNew = { ...createBeat('新收件箱'), createdAt: '2026-06-01T00:00:00.000Z' };
    doc.beats.push(inboxOld, inboxNew);
    expect(listChildren(doc, 'inbox').map((x) => x.id)).toEqual([inboxNew.id, inboxOld.id]);
  });

  it('moves beats and scenes with cascading updates and removes nodes cleanly', () => {
    const doc = createEmptyArchive('移动删除');
    const act1 = createAct('幕一');
    const act2 = createAct('幕二');
    const scene1 = createScene(act1.id, '场一');
    const beat1 = createBeat('瞬间一', act1.id, scene1.id);
    const beat2 = createBeat('', act1.id, null);
    doc.acts.push(act1, act2);
    doc.scenes.push(scene1);
    doc.beats.push(beat1, beat2);

    expect(findArchiveNode(doc, scene1.id)?.id).toBe(scene1.id);
    expect(getNodeKind(act1)).toBe('act');
    expect(getNodeKind(scene1)).toBe('scene');
    expect(getNodeKind(beat1)).toBe('beat');
    expect(getNodeLabel(beat2)).toBe('未命名瞬间');
    expect(getParentKey(beat1)).toBe(scene1.id);

    // Move scene1 from act1 -> act2 cascades beat1.actId
    moveArchiveNode(doc, scene1, act2.id);
    expect(scene1.actId).toBe(act2.id);
    expect(beat1.actId).toBe(act2.id);
    expect(beat1.sceneId).toBe(scene1.id);

    // Cannot move scene into inbox or another beat
    expect(() => moveArchiveNode(doc, scene1, 'inbox')).toThrow('场只能移动到幕下');

    // Remove scene1 -> beat1 moves up to act2
    removeArchiveNode(doc, scene1);
    expect(doc.scenes).toHaveLength(0);
    expect(beat1.actId).toBe(act2.id);
    expect(beat1.sceneId).toBeNull();

    // Remove act2 -> beat1 moves to inbox
    removeArchiveNode(doc, act2);
    expect(beat1.actId).toBeNull();
    expect(getParentKey(beat1)).toBe('inbox');

    // Remove beat2
    removeArchiveNode(doc, beat2);
    expect(doc.beats.map((b) => b.id)).toEqual([beat1.id]);
  });

  it('computes people stats and filters beats by query, aliases, tags, and date windows', () => {
    const doc = createEmptyArchive('检索测试');
    const p1 = { ...createPerson('林真'), aliases: ['妈妈', '林老师'] };
    const p2 = { ...createPerson('周舟'), aliases: ['老周'] };
    doc.persons.push(p1, p2);

    const b1 = {
      ...createBeat('放学买糖葫芦'),
      date: '2002-04-12',
      place: '梧桐街',
      people: [p1.id],
      tags: ['童年'],
      featured: true,
    };
    const b2 = {
      ...createBeat('高中同桌分尺子'),
      date: '2007-09',
      place: '市一中',
      people: [p2.id],
      tags: ['校园'],
      featured: false,
    };
    const b3 = {
      ...createBeat('大学聚餐'),
      date: '2012',
      place: '武汉',
      people: [p2.id],
      tags: ['校园'],
      featured: false,
    };
    doc.beats.push(b1, b2, b3);

    // Featured sort puts p1 (1 featured) ahead of p2 (0 featured, 2 total)
    expect(computePeopleStats(doc, 'featured').map((s) => s.person.id)).toEqual([p1.id, p2.id]);
    // Count sort puts p2 (2 total) ahead of p1 (1 total)
    expect(computePeopleStats(doc, 'count').map((s) => s.person.id)).toEqual([p2.id, p1.id]);

    // Alias matching
    expect(matchesBeatFilter(doc, b1, { query: '林老师' })).toBe(true);
    expect(matchesBeatFilter(doc, b2, { query: '林老师' })).toBe(false);

    // Date range matching with partial dates
    expect(matchesBeatFilter(doc, b2, { from: '2007-01', to: '2007-12' })).toBe(true);
    expect(matchesBeatFilter(doc, b1, { from: '2007', to: '2010' })).toBe(false);
    expect(matchesBeatFilter(doc, b3, { tag: '校园', person: p2.id })).toBe(true);
    expect(matchesBeatFilter(doc, b3, { featured: true })).toBe(false);
  });
});
