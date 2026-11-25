'use strict';

globalThis.LifelineStorage = (() => {
  const L = Lifeline;
  const DB_NAME = 'lifeline-desktop-v1';
  const OWNER_LOCK = 'lifeline-desktop-v1-writer';
  const storeName = 'records';
  const generationKey = id => 'generation/' + id;
  const mediaKey = hash => 'media/' + hash;
  const folderManifest = 'lifeline-folder.json';
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  const isUuid = value => typeof value === 'string' && uuid.test(value);
  const changed = '存档已变更。当前编辑仍在页面里，请先复制要保留的文字，再重新打开最新版本。';
  const same = (a, b) => (a?.id || null) === (b?.id || null);
  function prepare(base, archive, op) {
    const data = L.copy(archive);
    L.validate(data);
    data.rev = Math.max(base?.archive.rev ?? 0, data.rev) + 1;
    data.savedAt = L.now();
    const newSlot = !base || op.newSlot;
    return {id: op.id, parent: base?.id || null, seq: (base?.seq || 0) + 1,
      slotId: newSlot ? op.id : op.slotId || base.slotId,
      previous: op.previous ?? (newSlot ? base?.id || null : base.previous),
      action: op.action, notes: op.notes || [], at: data.savedAt, archive: data};
  }
  function checkGeneration(record, id) {
    L.assert(record && record.id === id && isUuid(record.id) && isUuid(record.slotId) &&
      (record.parent === null || isUuid(record.parent)) && (record.previous === null || isUuid(record.previous)) &&
      Number.isSafeInteger(record.seq) && record.seq > 0 && typeof record.action === 'string' &&
      Array.isArray(record.notes) && record.notes.every(x => typeof x === 'string') &&
      typeof record.at === 'string' && record.at === record.archive?.savedAt, '提交记录无效');
    const {fixes} = L.validate(record.archive, {repair: true});
    return {...record, fixes};
  }
  async function verifyBlobs(archive, getBlob) {
    for (const hash of L.hashes(archive)) {
      const file = await getBlob(hash);
      L.assert(file instanceof Blob && file.size > 0 && await L.sha(file) === hash, '媒体缺失或损坏：' + hash);
    }
  }
  async function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('存储版本被其他标签页占用'));
    });
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function readKV(db, key) {
    return requestValue(db.transaction(storeName).objectStore(storeName).get(key));
  }
  async function setKV(db, key, value) {
    const tx = db.transaction(storeName, 'readwrite', {durability: 'strict'});
    const done = finish(tx);
    try { tx.objectStore(storeName).put(value, key); }
    catch (e) { tx.abort(); await done.catch(() => {}); throw e; }
    await done;
  }
  function finish(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('存档事务已中止'));
    });
  }
  async function acquireOwner() {
    L.assert(navigator.locks, '当前页面无法使用存档锁。请通过 Windows 启动器打开 Chrome 或 Edge。');
    return new Promise((resolve, reject) => {
      navigator.locks.request(OWNER_LOCK, {ifAvailable: true}, lock => {
        if (!lock) { resolve(null); return; }
        return new Promise(release => resolve(release));
      }).catch(reject);
    });
  }

  class BrowserStore {
    constructor(db, beforePublish = null) {
      this.db = db;
      this.beforePublish = beforePublish;
    }
    getBlob(hash) { return readKV(this.db, mediaKey(hash)); }
    rawGeneration(id) { return readKV(this.db, generationKey(id)); }
    async generation(id) {
      return checkGeneration(await this.rawGeneration(id), id);
    }
    async load() {
      const id = await readKV(this.db, 'head');
      return id ? this.generation(id) : null;
    }
    async history() {
      const entries = await requestValue(this.db.transaction(storeName).objectStore(storeName)
        .getAll(IDBKeyRange.bound('generation/', 'generation/\uffff')));
      return entries.sort((a, b) => b.seq - a.seq);
    }
    async commit(base, archive, blobs, op) {
      const next = prepare(base, archive, op);
      for (const [hash, blob] of blobs) L.assert(L.hashPattern.test(hash) && await L.sha(blob) === hash, '待写媒体校验失败');
      const tx = this.db.transaction(storeName, 'readwrite', {durability: 'strict'});
      const done = finish(tx);
      const store = tx.objectStore(storeName);
      let explanation, result;
      // Requests are scheduled inside their success handlers while the transaction is active.
      const fail = error => { explanation ||= error; tx.abort(); };
      const head = store.get('head');
      head.onsuccess = () => {
        try {
          if (head.result === next.id) {
            const existing = store.get(generationKey(next.id));
            existing.onsuccess = () => {
              try { result = checkGeneration(existing.result, next.id); } catch (error) { fail(error); }
            };
            return;
          }
          L.assert((head.result || null) === next.parent, changed);
          for (const hash of L.hashes(next.archive)) {
            const incoming = blobs.get(hash);
            if (incoming) {
              const key = mediaKey(hash);
              const exists = store.get(key);
              exists.onsuccess = () => {
                try { if (exists.result === undefined) store.add(incoming, key); }
                catch (error) { fail(error); }
              };
            } else {
              const exists = store.getKey(mediaKey(hash));
              exists.onsuccess = () => {
                if (exists.result === undefined) fail(new Error('缺少媒体：' + hash));
              };
            }
          }
          store.add(next, generationKey(next.id));
          store.put(next.id, 'head');
          this.beforePublish?.();
          result = next;
        } catch (error) { fail(error); }
      };
      try { await done; }
      catch (error) { throw explanation || error; }
      return result;
    }
  }

  const readFile = async (dir, name) => (await dir.getFileHandle(name)).getFile();
  const readJson = async (dir, name) => JSON.parse(await (await readFile(dir, name)).text());
  async function maybeFile(dir, name) {
    try { return await readFile(dir, name); }
    catch (error) { if (error.name === 'NotFoundError') return null; throw error; }
  }
  async function writeOnce(dir, name, value, expectedHash = null) {
    const handle = await dir.getFileHandle(name, {create: true});
    const stream = await handle.createWritable({mode: 'exclusive'});
    try {
      const existing = await handle.getFile();
      if (existing.size > 0) {
        L.assert(expectedHash && await L.sha(existing) === expectedHash, '文件已存在或损坏：' + name);
        await stream.abort();
        return;
      }
      await stream.write(value);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }
  class FolderStore {
    constructor(root, location, beforePublish = null) {
      this.root = root;
      this.location = location;
      this.beforePublish = beforePublish;
    }
    static async connect(root, create = false) {
      const existing = await maybeFile(root, folderManifest);
      if (existing) {
        const manifest = JSON.parse(await existing.text());
        L.assert(manifest.format === 'lifeline-folder' && manifest.version === 1 && isUuid(manifest.location),
          '此文件夹的 Lifeline 标识无效');
        return new FolderStore(root, manifest.location);
      }
      L.assert(create, '此文件夹没有 Lifeline 档案');
      for await (const _ of root.values()) throw new Error('请选择独立空文件夹，或打开已有 Lifeline 档案文件夹');
      const location = L.id();
      await writeOnce(root, folderManifest, L.json({format: 'lifeline-folder', version: 1, location}));
      return new FolderStore(root, location);
    }
    async directory(name, create = false) {
      try { return await this.root.getDirectoryHandle(name, {create}); }
      catch (error) { if (!create && error.name === 'NotFoundError') return null; throw error; }
    }
    async getBlob(hash) {
      L.assert(L.hashPattern.test(hash), '媒体路径无效');
      const dir = await this.directory('media');
      return dir ? maybeFile(dir, hash + '.blob') : null;
    }
    async markers() {
      const dir = await this.directory('commits');
      const results = [];
      if (!dir) return results;
      for await (const entry of dir.values()) {
        const id = entry.name.slice(0, -5);
        if (entry.kind !== 'file' || !entry.name.endsWith('.json') || !isUuid(id)) continue;
        const file = await entry.getFile();
        if (!file.size) continue; // A failed pre-close write can leave an empty entry.
        const mark = JSON.parse(await file.text());
        L.assert(mark.id === id && mark.location === this.location && L.hashPattern.test(mark.hash) &&
          Number.isSafeInteger(mark.seq) && mark.seq > 0 && (mark.parent === null || isUuid(mark.parent)) &&
          typeof mark.at === 'string' && typeof mark.action === 'string', '提交标记损坏：' + entry.name);
        results.push(mark);
      }
      results.sort((a, b) => a.seq - b.seq);
      for (let index = 0; index < results.length; index++) {
        L.assert(results[index].seq === index + 1 && results[index].parent === (results[index - 1]?.id || null),
          '档案的提交链断开或出现同时写入的分支。所有快照仍在 snapshots，请先复制档案目录。');
      }
      return results;
    }
    async fromMarker(mark) {
      const dir = await this.directory('snapshots');
      L.assert(dir, '找不到档案快照目录');
      const file = await readFile(dir, mark.id + '.json');
      L.assert(await L.sha(file) === mark.hash, '档案快照校验失败：' + mark.id);
      const record = checkGeneration(JSON.parse(await file.text()), mark.id);
      L.assert(record.seq === mark.seq && record.parent === mark.parent && record.at === mark.at &&
        record.action === mark.action, '档案快照和提交标记不一致');
      return record;
    }
    async load() {
      const marks = await this.markers();
      const last = marks.at(-1);
      if (!last) return null;
      try {
        const current = await this.fromMarker(last);
        await verifyBlobs(current.archive, hash => this.getBlob(hash));
        return current;
      } catch (problem) {
        for (const mark of marks.slice(0, -1).reverse()) {
          try {
            const prior = await this.fromMarker(mark);
            await verifyBlobs(prior.archive, hash => this.getBlob(hash));
            return {...prior, problem: '最近提交损坏。已打开较早快照供只读与导出。' + problem.message};
          } catch { /* Search further back for an intact generation. */ }
        }
        throw problem;
      }
    }
    async generation(id) {
      const mark = (await this.markers()).find(record => record.id === id);
      L.assert(mark, '找不到该历史版本');
      return this.fromMarker(mark);
    }
    async history() { return (await this.markers()).reverse(); }
    async commit(base, archive, blobs, op) {
      const current = (await this.markers()).at(-1);
      if (current?.id === op.id) return this.fromMarker(current);
      L.assert(same(current, base) && !base?.problem, changed);
      const next = prepare(base, archive, op);
      if (L.hashes(next.archive).length) {
        const media = await this.directory('media', true);
        for (const hash of L.hashes(next.archive)) {
          const blob = blobs.get(hash);
          if (blob) {
            L.assert(await L.sha(blob) === hash, '待写媒体校验失败');
            await writeOnce(media, hash + '.blob', blob, hash);
          }
          const file = await maybeFile(media, hash + '.blob');
          L.assert(file?.size > 0 && await L.sha(file) === hash, '媒体缺失或损坏：' + hash);
        }
      }
      const snapshots = await this.directory('snapshots', true);
      const filename = next.id + '.json';
      // A retry can reuse a fully staged snapshot with the same logical operation ID.
      let serialized = L.json(next), hash = await L.sha(serialized);
      const staged = await maybeFile(snapshots, filename);
      if (staged?.size) {
        const prior = JSON.parse(await staged.text());
        for (const record of [prior, next]) {
          record.at = '';
          record.archive.savedAt = '';
        }
        L.assert(JSON.stringify(prior) === JSON.stringify(next), '重试的存档内容已变化，请重新发起保存');
        const original = JSON.parse(await staged.text());
        next.at = original.at;
        next.archive.savedAt = original.archive.savedAt;
        serialized = L.json(next);
        hash = await L.sha(serialized);
      } else await writeOnce(snapshots, filename, serialized, hash);
      L.assert(await L.sha(await readFile(snapshots, filename)) === hash, '快照回读校验失败');
      const commits = await this.directory('commits', true);
      const mark = L.json({id: next.id, location: this.location, seq: next.seq, parent: next.parent,
        action: next.action, at: next.at, hash});
      await this.beforePublish?.();
      L.assert(same((await this.markers()).at(-1), base), changed);
      await writeOnce(commits, filename, mark, await L.sha(mark));
      return next;
    }
  }
  return {openDB, readKV, setKV, acquireOwner, BrowserStore, FolderStore, verifyBlobs, DB_NAME};
})();
