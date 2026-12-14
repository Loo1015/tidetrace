import {
  type ArchiveDocument,
  collectMediaRefs,
  isPlainObject,
  isUuid,
} from '@tidetrace/core';
import type { BrowserArchiveProbe } from './storage-types';

export const BROWSER_DB_NAME = 'lifeline-desktop-v1';
export const BROWSER_DB_VERSION = 1;
export const BROWSER_STORE_NAME = 'records';
const OWNER_LOCK = 'lifeline-desktop-v1-writer';

export const generationKey = (id: string): string => `generation/${id}`;
export const mediaKey = (hash: string): string => `media/${hash}`;

export function openBrowserDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('当前环境不支持浏览器本地 IndexedDB 存储。'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(BROWSER_DB_NAME, BROWSER_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BROWSER_STORE_NAME)) {
        db.createObjectStore(BROWSER_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开浏览器本地数据库'));
    request.onblocked = () => reject(new Error('存储版本被其他标签页占用'));
  });
}

export function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('本地存储读取失败'));
  });
}

export function readKV<T>(db: IDBDatabase, key: IDBValidKey): Promise<T | undefined> {
  return requestValue(
    db.transaction(BROWSER_STORE_NAME, 'readonly').objectStore(BROWSER_STORE_NAME).get(key),
  ) as Promise<T | undefined>;
}

export function openReadWriteTx(db: IDBDatabase): IDBTransaction {
  try {
    return db.transaction(BROWSER_STORE_NAME, 'readwrite', { durability: 'strict' });
  } catch {
    return db.transaction(BROWSER_STORE_NAME, 'readwrite');
  }
}

export function finishTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('存档事务已中止'));
    tx.onerror = () => reject(tx.error ?? new Error('存档事务执行失败'));
  });
}

export function inferMediaMime(archive: ArchiveDocument, hash: string): string {
  for (const ref of collectMediaRefs(archive)) {
    if (ref.preview === hash && ref.previewType) return ref.previewType;
    if (ref.original === hash && ref.preview === hash && ref.previewType) return ref.previewType;
  }
  return 'application/octet-stream';
}

function extractProbe(raw: unknown): BrowserArchiveProbe | null {
  if (!isPlainObject(raw) || !isPlainObject(raw.archive)) return null;
  const archive = raw.archive;
  const meta = isPlainObject(archive.meta) ? archive.meta : null;
  const title = typeof meta?.title === 'string' && meta.title ? meta.title : '汐迹 · 人生记录本';
  const beatCount = Array.isArray(archive.beats) ? archive.beats.length : 0;
  const savedAt =
    typeof raw.at === 'string' && raw.at
      ? raw.at
      : typeof archive.savedAt === 'string'
        ? archive.savedAt
        : undefined;
  return { exists: true, title, beatCount, savedAt };
}

/**
 * 申请同源唯一写入锁；若被其他标签页占用则返回 null（宿主应以只读模式打开）。
 */
export async function acquireBrowserOwnerLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return () => {};
  }
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(OWNER_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        return new Promise<void>((release) => {
          let released = false;
          resolve(() => {
            if (released) return;
            released = true;
            release();
          });
        });
      })
      .catch(reject);
  });
}

/**
 * 仅只读探测浏览器 IndexedDB 中是否已有本地档案，不抢占写入锁。
 */
export async function probeBrowserArchive(): Promise<BrowserArchiveProbe> {
  if (typeof indexedDB === 'undefined') return { exists: false };
  let db: IDBDatabase | null = null;
  try {
    db = await openBrowserDatabase();
    const headId = await readKV<unknown>(db, 'head');
    if (isUuid(headId)) {
      const headRec = await readKV<unknown>(db, generationKey(headId));
      const probed = extractProbe(headRec);
      if (probed) return probed;
    }
    const all = await requestValue(
      db
        .transaction(BROWSER_STORE_NAME, 'readonly')
        .objectStore(BROWSER_STORE_NAME)
        .getAll(IDBKeyRange.bound('generation/', 'generation/\uffff')),
    );
    const sorted = [...all].sort((a, b) => {
      const sa = isPlainObject(a) && typeof a.seq === 'number' ? a.seq : 0;
      const sb = isPlainObject(b) && typeof b.seq === 'number' ? b.seq : 0;
      return sb - sa;
    });
    for (const item of sorted) {
      const probed = extractProbe(item);
      if (probed) return probed;
    }
    return { exists: false };
  } catch {
    return { exists: false };
  } finally {
    db?.close();
  }
}
