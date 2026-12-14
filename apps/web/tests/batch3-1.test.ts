import { createEmptyArchive, validateArchive } from '@tidetrace/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaUrlCache, MemoryWebArchiveStore } from '../src/adapters';
import { useArchiveStore } from '../src/stores/archive-store';
import { formatRouteHash, parseHashRoute, routeToSkyScene } from '../src/stores/router';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('router', () => {
  it('parses all canonical routes, legacy aliases, query strings, and malformed percent encodings', () => {
    expect(parseHashRoute('')).toEqual({ name: 'timeline' });
    expect(parseHashRoute('#/')).toEqual({ name: 'timeline' });
    expect(parseHashRoute('#/timeline')).toEqual({ name: 'timeline' });
    expect(parseHashRoute('#/welcome?from=mobile')).toEqual({ name: 'welcome' });
    expect(parseHashRoute('#/act/act-1?tab=beats')).toEqual({ name: 'act', actId: 'act-1' });
    expect(parseHashRoute('#/act/%E7%AC%AC%E4%B8%80%E5%B9%95')).toEqual({
      name: 'act',
      actId: '第一幕',
    });
    expect(parseHashRoute('#/act/%E0%A4%A')).toEqual({ name: 'act', actId: '%E0%A4%A' });
    expect(parseHashRoute('#/desk')).toEqual({ name: 'desk' });
    expect(parseHashRoute('#/desk/beat-42?focus=1')).toEqual({ name: 'desk' });
    expect(parseHashRoute('#/inbox')).toEqual({ name: 'desk' });
    expect(parseHashRoute('#/people')).toEqual({ name: 'people' });
    expect(parseHashRoute('#/people/stars')).toEqual({ name: 'starmap' });
    expect(parseHashRoute('#/starmap')).toEqual({ name: 'starmap' });
    expect(parseHashRoute('#/person/p%201')).toEqual({ name: 'person', personId: 'p 1' });
    expect(parseHashRoute('#/person/%ZZ')).toEqual({ name: 'person', personId: '%ZZ' });
    expect(parseHashRoute('#/memorial')).toEqual({ name: 'memorial' });
    expect(parseHashRoute('#/archive')).toEqual({ name: 'archive' });
    expect(parseHashRoute('#/archive/backups')).toEqual({ name: 'archive' });
    expect(parseHashRoute('#/archive/agent')).toEqual({ name: 'archive' });
    expect(parseHashRoute('#/unknown/path')).toEqual({ name: 'timeline' });
  });

  it('formats route hashes and maps sky scenes accurately', () => {
    expect(formatRouteHash({ name: 'welcome' })).toBe('#/welcome');
    expect(formatRouteHash({ name: 'timeline' })).toBe('#/timeline');
    expect(formatRouteHash({ name: 'act', actId: '幕 1' })).toBe('#/act/%E5%B9%95%201');
    expect(formatRouteHash({ name: 'desk' })).toBe('#/desk');
    expect(formatRouteHash({ name: 'people' })).toBe('#/people');
    expect(formatRouteHash({ name: 'person', personId: 'p/1' })).toBe('#/person/p%2F1');
    expect(formatRouteHash({ name: 'starmap' })).toBe('#/starmap');
    expect(formatRouteHash({ name: 'memorial' })).toBe('#/memorial');
    expect(formatRouteHash({ name: 'archive' })).toBe('#/archive');

    expect(routeToSkyScene({ name: 'welcome' })).toBe('welcome');
    expect(routeToSkyScene({ name: 'act', actId: 'a1' })).toBe('timeline');
    expect(routeToSkyScene({ name: 'person', personId: 'p1' })).toBe('people');
    expect(routeToSkyScene({ name: 'starmap' })).toBe('starmap');
    expect(routeToSkyScene({ name: 'memorial' })).toBe('memorial');
    expect(routeToSkyScene({ name: 'archive' })).toBe('archive');
  });
});

describe('MediaUrlCache', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('deduplicates concurrent loads, keys by MIME hint, and prevents leaks during in-flight revoke/revokeAll', async () => {
    const activeUrls = new Set<string>();
    let urlSeq = 0;

    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const url = `blob:tidetrace-test/${++urlSeq}`;
      activeUrls.add(url);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      activeUrls.delete(url);
    });

    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const hashC = 'c'.repeat(64);
    const bytes = new Uint8Array([1, 2, 3, 4]);

    let callsA = 0;
    const deferredA = createDeferred<Uint8Array | null>();
    const deferredB = createDeferred<Uint8Array | null>();
    const deferredC = createDeferred<Uint8Array | null>();

    const cache = new MediaUrlCache((sha) => {
      if (sha === hashA) {
        callsA += 1;
        return deferredA.promise;
      }
      if (sha === hashB) return deferredB.promise;
      if (sha === hashC) return deferredC.promise;
      return Promise.resolve(bytes);
    });

    // 1. 并发去重（同一 sha256 + 同一 MIME 只触发一次读取）
    const p1 = cache.getUrl(hashA, 'image/jpeg');
    const p2 = cache.getUrl(hashA, 'image/jpeg');
    // 2. 不同 MIME 独立建键
    const p3 = cache.getUrl(hashA, 'image/webp');
    expect(callsA).toBe(2);

    deferredA.resolve(bytes);
    const [u1, u2, u3] = await Promise.all([p1, p2, p3]);
    expect(u1).toBeTruthy();
    expect(u1).toBe(u2);
    expect(u3).toBeTruthy();
    expect(u3).not.toBe(u1);
    expect(activeUrls.size).toBe(2);

    // 3. 按 key 回收同时清除同一 sha256 下的全部 MIME 视图
    cache.revoke(hashA);
    expect(activeUrls.size).toBe(0);

    // 4. 加载过程中调用 per-key revoke，结果落地后不泄漏 ObjectURL
    const inFlightB = cache.getUrl(hashB, 'image/png');
    cache.revoke(hashB);
    deferredB.resolve(bytes);
    expect(await inFlightB).toBeNull();
    expect(activeUrls.size).toBe(0);

    // 5. 加载过程中调用 revokeAll，结果落地后不泄漏 ObjectURL
    const inFlightC = cache.getUrl(hashC, 'image/jpeg');
    cache.revokeAll();
    deferredC.resolve(bytes);
    expect(await inFlightC).toBeNull();
    expect(activeUrls.size).toBe(0);
  });
});

describe('archive-store', () => {
  afterEach(() => {
    useArchiveStore.getState().closeArchiveToWelcome();
  });

  it('opens demo archive with injected asset loader and populates history', async () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    await useArchiveStore.getState().openDemoArchive({
      loadAsset: async () => ({ bytes: fakeJpeg, mime: 'image/jpeg' }),
      navigate: false,
    });

    const state = useArchiveStore.getState();
    expect(state.status).toBe('ready');
    expect(state.archive?.meta.fictional).toBe(true);
    expect(state.archive?.meta.title).toBe('苏屿的人生记录本');
    expect(state.archive?.acts.length).toBe(5);
    expect(state.archive?.beats.length).toBe(30);
    expect(state.history.length).toBe(1);
  });

  it('supports serial mutation queue recovery, CRUD, dangling person cleanup (B9.1), moveNode, and undo', async () => {
    const store = new MemoryWebArchiveStore('测试记忆仓库');
    await useArchiveStore.getState().openCustomStore(store, {
      data: createEmptyArchive('测试档案', false),
    });

    const api = () => useArchiveStore.getState();

    // 制造一次串行队列中的校验失败（人物名称不能为空），验证队列错误恢复
    await expect(api().upsertPerson({ name: '   ' })).rejects.toThrow();
    expect(api().saveState).toBe('error');

    // 队列必须自动恢复，后续写入全部成功
    const act1 = await api().upsertAct({ title: '第一幕 · 出发', start: '2020', end: '2022' });
    const act2 = await api().upsertAct({ title: '第二幕 · 远行', start: '2023', end: '2026' });
    const scene1 = await api().upsertScene({ actId: act1.id, title: '盛夏海边' });
    const person = await api().upsertPerson({ name: '林川', role: '老友' });

    const beat = await api().addBeat({
      title: '站台微风',
      text: '傍晚的列车进站了。',
      actId: act1.id,
      sceneId: scene1.id,
      date: '2021-07-15',
      people: [person.id],
      tags: ['出发'],
    });
    expect(api().archive?.beats).toHaveLength(1);
    expect(api().archive?.beats[0]?.people).toEqual([person.id]);

    // updateBeat
    await api().updateBeat(beat.id, {
      title: '站台晚风',
      place: '青岛站',
      featured: true,
    });
    expect(api().archive?.beats[0]?.title).toBe('站台晚风');
    expect(api().archive?.beats[0]?.featured).toBe(true);

    // moveNode（将 beat 从 scene1 移动到 act2）
    await api().moveNode(beat.id, act2.id);
    expect(api().archive?.beats[0]?.actId).toBe(act2.id);
    expect(api().archive?.beats[0]?.sceneId).toBeNull();

    // deletePerson（B9.1：必须自动清理 beat.people 中的悬空人物引用并通过严格 validateArchive）
    await api().deletePerson(person.id);
    const afterDelete = api().archive!;
    expect(afterDelete.persons).toHaveLength(0);
    expect(afterDelete.beats[0]?.people).toEqual([]);
    expect(() => validateArchive(afterDelete)).not.toThrow();

    // undoLastChange 应恢复被删除的人物及其引用
    expect(api().canUndo).toBe(true);
    const undone = await api().undoLastChange();
    expect(undone).toBe(true);
    expect(api().canUndo).toBe(false);
    expect(api().archive?.persons).toHaveLength(1);
    expect(api().archive?.persons[0]?.id).toBe(person.id);
    expect(api().archive?.beats[0]?.people).toEqual([person.id]);
  });
});
