import {
  OptimisticConflictError,
  createBeat,
  createEmptyArchive,
  createId,
  createMediaRef,
  encodeUtf8,
  sha256Hex,
} from '@tidetrace/core';
import { describe, expect, it, vi } from 'vitest';
import {
  type CapacitorFilesystemPluginLike,
  NativeStore,
  createCapacitorFilesystemDriver,
  createMemoryNativeFsDriver,
  encodeBase64,
  isNotFoundError,
  resolveSafeRelativePath,
} from '../src/index.ts';

function createMockCapacitorFilesystem(options: { returnBlobOnBinary?: boolean } = {}) {
  const store = new Map<string, Uint8Array>();

  const makeNotFound = (path: string, usePluginCode = false): Error => {
    const err = new Error(`File does not exist: ${path}`) as Error & { code?: string };
    if (usePluginCode) err.code = 'OS-PLUG-FILE-0008';
    return err;
  };

  const plugin: CapacitorFilesystemPluginLike = {
    async readFile(opts) {
      const bytes = store.get(opts.path);
      if (!bytes) throw makeNotFound(opts.path, opts.path.includes('commits'));
      if (opts.encoding === 'utf8') {
        return { data: new TextDecoder('utf-8').decode(bytes) };
      }
      if (options.returnBlobOnBinary) {
        return { data: new Blob([new Uint8Array(bytes)]) };
      }
      return { data: encodeBase64(bytes) };
    },
    async writeFile(opts) {
      if (opts.encoding === 'utf8') {
        store.set(opts.path, encodeUtf8(opts.data));
      } else {
        const binary = Buffer.from(opts.data, 'base64');
        store.set(opts.path, new Uint8Array(binary));
      }
      return { uri: `file:///${opts.path}` };
    },
    async stat(opts) {
      const bytes = store.get(opts.path);
      if (bytes) return { type: 'file', size: bytes.byteLength, uri: `file:///${opts.path}` };
      const prefix = `${opts.path}/`;
      for (const key of store.keys()) {
        if (key.startsWith(prefix)) return { type: 'directory', size: 0, uri: `file:///${opts.path}` };
      }
      throw makeNotFound(opts.path, true);
    },
    async readdir(opts) {
      const prefix = `${opts.path}/`;
      const children = new Map<string, { name: string; type: string; size: number }>();
      for (const [key, bytes] of store.entries()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        const slash = rest.indexOf('/');
        if (slash >= 0) {
          const dirName = rest.slice(0, slash);
          children.set(dirName, { name: dirName, type: 'directory', size: 0 });
        } else {
          children.set(rest, { name: rest, type: 'file', size: bytes.byteLength });
        }
      }
      if (children.size === 0 && opts.path !== 'tidetrace-archive') {
        throw makeNotFound(opts.path, true);
      }
      return { files: Array.from(children.values()) };
    },
    async deleteFile(opts) {
      if (!store.delete(opts.path)) throw makeNotFound(opts.path, true);
      return {};
    },
  };

  return { plugin, store };
}

describe('native-fs path safety and Capacitor v5–v7 driver', () => {
  it('rejects path traversal on driver paths and invalid root dirs', async () => {
    expect(resolveSafeRelativePath('tidetrace-archive', '')).toBe('tidetrace-archive');
    expect(resolveSafeRelativePath('tidetrace-archive', 'commits/a.json')).toBe(
      'tidetrace-archive/commits/a.json',
    );

    const badRelPaths = ['../x', 'a/../b', './a', 'a\\b', '/abs', 'a/b/', 'a//b', 'C:foo', 'a\0b'];
    for (const bad of badRelPaths) {
      expect(() => resolveSafeRelativePath('tidetrace-archive', bad)).toThrow();
    }
    expect(() => resolveSafeRelativePath('../escape', 'a')).toThrow();
    expect(() => resolveSafeRelativePath('', 'a')).toThrow();

    const fsDriver = createMemoryNativeFsDriver();
    for (const bad of ['../x', 'a\\b', '/abs']) {
      await expect(fsDriver.readText(bad)).rejects.toThrow();
      await expect(fsDriver.writeText(bad, 'x')).rejects.toThrow();
      await expect(fsDriver.readBinary(bad)).rejects.toThrow();
      await expect(fsDriver.listDir(bad)).rejects.toThrow();
    }
  });

  it('classifies not-found errors accurately and rethrows permission errors', async () => {
    expect(isNotFoundError(new Error('File does not exist'))).toBe(true);
    expect(isNotFoundError({ code: 'OS-PLUG-FILE-0008' })).toBe(true);
    expect(isNotFoundError({ code: 'ENOENT' })).toBe(true);
    expect(isNotFoundError(new DOMException('missing', 'NotFoundError'))).toBe(true);
    expect(isNotFoundError(new Error('Permission denied'))).toBe(false);

    const permPlugin: CapacitorFilesystemPluginLike = {
      async readFile() {
        throw new Error('Permission denied');
      },
      async writeFile() {
        throw new Error('Permission denied');
      },
      async stat() {
        throw new Error('Permission denied');
      },
      async readdir() {
        throw new Error('Permission denied');
      },
    };
    const driver = createCapacitorFilesystemDriver(permPlugin);
    await expect(driver.readText('lifeline-folder.json')).rejects.toThrow('Permission denied');
    await expect(driver.exists('lifeline-folder.json')).rejects.toThrow('Permission denied');
    await expect(driver.listDir('commits')).rejects.toThrow('Permission denied');
  });

  it('roundtrips NativeStore through Capacitor v5–v7 Filesystem mock with FileInfo[] and Blob reads', async () => {
    const { plugin } = createMockCapacitorFilesystem({ returnBlobOnBinary: true });
    const driver = createCapacitorFilesystemDriver(plugin);

    const store = await NativeStore.open(driver, { create: true, label: 'iOS 本机档案' });
    expect(store.kind).toBe('native');
    expect(store.label).toBe('iOS 本机档案');

    const payload = new Uint8Array([10, 20, 30, 40, 50]);
    const hash = await sha256Hex(payload);
    await store.putMedia(hash, payload, 'image/webp');
    expect(await store.hasMedia(hash)).toBe(true);
    expect(await store.getMediaBytes(hash)).toEqual(payload);

    const archive = createEmptyArchive('移动档案');
    const beat = createBeat('夜风');
    beat.media.push(createMediaRef('night.jpg', 'photo', hash, hash, 'image/webp'));
    archive.beats.push(beat);

    const saved = await store.saveArchive(archive, 0);
    expect(saved.version).toBe(1);

    const reopened = await NativeStore.open(driver);
    const loaded = await reopened.loadArchive();
    expect(loaded?.version).toBe(1);
    expect(loaded?.archive.beats).toHaveLength(1);
    expect(loaded?.archive.beats[0]?.title).toBe('夜风');
    expect(await reopened.listHistory()).toHaveLength(1);
  });
});

describe('NativeStore lifecycle, media, and optimistic concurrency', () => {
  it('enforces create/open preconditions, optimistic locks, and O(1) stat-backed write-once media', async () => {
    const driver = createMemoryNativeFsDriver();
    await expect(NativeStore.open(driver)).rejects.toThrow('此目录没有汐迹档案');

    await driver.writeText('stray.txt', 'occupied');
    await expect(NativeStore.open(driver, { create: true })).rejects.toThrow('空目录');
    await driver.deleteFile?.('stray.txt');

    const store = await NativeStore.open(driver, { create: true });
    expect(await store.loadArchive()).toBeNull();

    const archive = createEmptyArchive('测试档案');
    const v1 = await store.saveArchive(archive, 0);
    expect(v1.version).toBe(1);
    await expect(store.saveArchive(archive, 0)).rejects.toBeInstanceOf(OptimisticConflictError);

    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const hash = await sha256Hex(bytes);
    await expect(store.putMedia('not-a-hash', bytes, 'image/png')).rejects.toThrow();
    await expect(store.putMedia(hash, new Uint8Array(0), 'image/png')).rejects.toThrow();
    await expect(store.putMedia(hash, new Uint8Array([9, 9]), 'image/png')).rejects.toThrow('校验失败');

    await store.putMedia(hash, bytes, 'image/png');
    // Idempotent write-once for identical content
    await store.putMedia(hash, bytes, 'image/png');

    // O(1) stat-backed hasMedia must NOT call readBinary
    const readBinarySpy = vi.spyOn(driver, 'readBinary');
    expect(await store.hasMedia(hash)).toBe(true);
    expect(readBinarySpy).not.toHaveBeenCalled();

    // Corrupted existing blob must NOT be silently overwritten
    await driver.writeBinary(`media/${hash}.blob`, new Uint8Array([9, 9, 9]));
    await expect(store.putMedia(hash, bytes, 'image/png')).rejects.toThrow('已存在或损坏');
  });

  it('lists history newest-first and restores earlier generations', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });

    const a1 = createEmptyArchive('第一版');
    a1.beats.push(createBeat('初见'));
    await store.commitArchive(a1, 0, { action: '初始化' });

    const a2 = createEmptyArchive('第二版');
    a2.beats.push(createBeat('初见'), createBeat('再见'));
    await store.commitArchive(a2, 1, { action: '添加再见' });

    const history = await store.listHistory();
    expect(history.map((h) => h.seq)).toEqual([2, 1]);
    expect(history[1]?.action).toBe('初始化');

    const restored = await store.restoreGeneration(history[1]!.id);
    expect(restored.version).toBe(3);
    expect(restored.archive.meta.title).toBe('第一版');
    expect(restored.archive.beats).toHaveLength(1);
  });
});

describe('NativeStore atomic appendBeat and idempotency', () => {
  it('rejects uninitialized store and path-traversal clientOpId', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });
    const beat = createBeat('测试');

    await expect(store.appendBeat(beat, 'op-uninit')).rejects.toThrow(
      '尚未初始化档案，无法原子追加瞬间',
    );
    await store.saveArchive(createEmptyArchive('已初始化'), 0);

    await expect(store.appendBeat(beat, '../lifeline-folder')).rejects.toThrow('非法路径字符');
    await expect(store.appendBeat(beat, 'a/b')).rejects.toThrow('非法路径字符');
    await expect(store.appendBeat(beat, 'a\\b')).rejects.toThrow('非法路径字符');
    await expect(store.appendBeat(beat, '   ')).rejects.toThrow();
    await expect(store.appendBeat(beat, 'x'.repeat(257))).rejects.toThrow();

    // Manifest remained completely untouched
    const manifestRaw = await driver.readText('lifeline-folder.json');
    expect(manifestRaw).toContain('"lifeline-folder"');
  });

  it('supports idempotent replay across reopen, crash-window self-healing, concurrency, and media attachments', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });
    await store.saveArchive(createEmptyArchive('日常档案'), 0);

    // 1. Optional media attachment + idempotent replay across store re-open
    const photoBytes = new Uint8Array([11, 22, 33, 44]);
    const photoHash = await sha256Hex(photoBytes);
    const beatWithPhoto = createBeat('雨后晚霞');
    beatWithPhoto.media.push(createMediaRef('sunset.jpg', 'photo', photoHash, photoHash, 'image/webp'));

    const s1 = await store.appendBeat(beatWithPhoto, 'op-sunset-1', {
      media: new Map([[photoHash, photoBytes]]),
      action: '快捷记录',
    });
    expect(s1.version).toBe(2);
    expect(s1.archive.beats).toHaveLength(1);
    expect(await store.hasMedia(photoHash)).toBe(true);

    const reopened = await NativeStore.open(driver);
    const s1Replay = await reopened.appendBeat(beatWithPhoto, 'op-sunset-1');
    expect(s1Replay.version).toBe(2);
    expect(s1Replay.archive.beats).toHaveLength(1);

    // 2. Crash-window self-healing: missing ops/<hash>.json AND corrupt ops/<hash>.json
    const opHash = await sha256Hex(encodeUtf8('op-sunset-1'));
    const opPath = `ops/${opHash}.json`;
    await driver.deleteFile?.(opPath);
    const healedMissing = await reopened.appendBeat(beatWithPhoto, 'op-sunset-1');
    expect(healedMissing.version).toBe(2);
    expect(healedMissing.archive.beats).toHaveLength(1);
    expect(await driver.readText(opPath)).toContain('"op-sunset-1"');

    await driver.writeText(opPath, '{corrupted-json');
    const healedCorrupt = await reopened.appendBeat(beatWithPhoto, 'op-sunset-1');
    expect(healedCorrupt.version).toBe(2);
    expect(healedCorrupt.archive.beats).toHaveLength(1);
    expect(await driver.readText(opPath)).toContain('"op-sunset-1"');

    // 3. Concurrent Promise.all of distinct ops AND duplicate clientOpId ops
    const bA = createBeat('并发 A');
    const bB = createBeat('并发 B');
    const bC = createBeat('并发 C');
    const results = await Promise.all([
      reopened.appendBeat(bA, 'op-conc-a'),
      reopened.appendBeat(bA, 'op-conc-a'),
      reopened.appendBeat(bB, 'op-conc-b'),
      reopened.appendBeat(bC, 'op-conc-c'),
      reopened.appendBeat(bB, 'op-conc-b'),
    ]);

    expect(results).toHaveLength(5);
    const finalSnap = await reopened.loadArchive();
    expect(finalSnap?.version).toBe(5); // v2 + 3 unique concurrent ops
    expect(finalSnap?.archive.beats.map((b) => b.title)).toEqual([
      '雨后晚霞',
      '并发 A',
      '并发 B',
      '并发 C',
    ]);
  });
});

describe('NativeStore corruption recovery into read-only mode', () => {
  it('recovers into readOnly mode on corrupt commit marker JSON and blocks all writes', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });

    const a1 = createEmptyArchive('完好版本');
    a1.beats.push(createBeat('保留瞬间'));
    await store.saveArchive(a1, 0);

    // Ignore 0-byte aborted commit marker
    await driver.writeText(`commits/${createId()}.json`, '');
    const healthy = await store.loadArchive();
    expect(healthy?.version).toBe(1);
    expect(healthy?.readOnly).toBeUndefined();

    // Inject corrupt commit marker JSON at head
    await driver.writeText(`commits/${createId()}.json`, '{broken-marker-json');

    const recovered = await store.loadArchive();
    expect(recovered?.version).toBe(1);
    expect(recovered?.readOnly).toBe(true);
    expect(recovered?.warning).toBeTruthy();
    expect(store.readOnly).toBe(true);

    const sampleBytes = new Uint8Array([1, 2, 3]);
    const sampleHash = await sha256Hex(sampleBytes);
    await expect(store.saveArchive(a1, 1)).rejects.toThrow('只读模式');
    await expect(store.commitArchive(a1, 1, { action: '写' })).rejects.toThrow('只读模式');
    await expect(store.putMedia(sampleHash, sampleBytes, 'image/png')).rejects.toThrow('只读模式');
    await expect(store.appendBeat(createBeat('x'), 'op-ro')).rejects.toThrow('只读模式');
    const history = await store.listHistory();
    await expect(store.restoreGeneration(history[0]!.id)).rejects.toThrow('只读模式');
  });

  it('recovers into readOnly mode on corrupt head snapshot JSON and blocks all writes', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });

    const a1 = createEmptyArchive('第一快照');
    await store.saveArchive(a1, 0);

    const a2 = createEmptyArchive('第二快照');
    a2.beats.push(createBeat('损坏头提交'));
    await store.saveArchive(a2, 1);

    const history = await store.listHistory();
    const headId = history[0]!.id;
    await driver.writeText(`snapshots/${headId}.json`, '{corrupted-snapshot');

    const recovered = await store.loadArchive();
    expect(recovered?.version).toBe(1);
    expect(recovered?.archive.meta.title).toBe('第一快照');
    expect(recovered?.readOnly).toBe(true);
    expect(recovered?.warning).toBeTruthy();
    expect(store.readOnly).toBe(true);
    await expect(store.saveArchive(a1, 1)).rejects.toThrow('只读模式');
    await expect(store.appendBeat(createBeat('y'), 'op-ro-snap')).rejects.toThrow('只读模式');
  });

  it('rejects mid-chain commit gaps instead of silently skipping them', async () => {
    const driver = createMemoryNativeFsDriver();
    const store = await NativeStore.open(driver, { create: true });

    const a1 = createEmptyArchive('一');
    await store.saveArchive(a1, 0);
    await store.saveArchive(createEmptyArchive('二'), 1);
    await store.saveArchive(createEmptyArchive('三'), 2);

    const history = await store.listHistory();
    const midId = history[1]!.id;
    await driver.writeText(`commits/${midId}.json`, '{corrupted-mid-marker');
    await expect(store.loadArchive()).rejects.toThrow('提交链断开或出现分叉');
  });
});
