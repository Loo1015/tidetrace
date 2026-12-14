import { toArrayBufferBytes } from './storage-types';

/**
 * 媒体 Object URL 缓存：
 * - 以 `${sha256}|${mimeHint ?? ''}` 建键，区分不同 MIME 视图；
 * - 并发去重（inFlight），同时用 generation + promise 身份校验防御并发 revoke 泄漏。
 */
export class MediaUrlCache {
  private readonly getBytes: (sha256: string) => Promise<Uint8Array | null>;
  private readonly urls = new Map<string, string>();
  private readonly inFlight = new Map<string, Promise<string | null>>();
  private generation = 0;

  constructor(getBytes: (sha256: string) => Promise<Uint8Array | null>) {
    this.getBytes = getBytes;
  }

  getUrl(sha256: string, mimeHint?: string): Promise<string | null> {
    const key = `${sha256}|${mimeHint ?? ''}`;
    const cached = this.urls.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      return pending;
    }

    const token = this.generation;
    const slot: { promise?: Promise<string | null> } = {};
    const promise: Promise<string | null> = (async () => {
      try {
        const bytes = await this.getBytes(sha256);
        if (!bytes || bytes.byteLength === 0) {
          return null;
        }
        // 若加载期间发生 revoke(sha256) 或 revokeAll()，直接放弃并不泄漏 Object URL
        if (this.generation !== token || this.inFlight.get(key) !== slot.promise) {
          return null;
        }
        const url = URL.createObjectURL(
          new Blob([toArrayBufferBytes(bytes)], { type: mimeHint || 'application/octet-stream' }),
        );
        // 双重检查：确保未被同步失效，若已失效则立即回收
        if (this.generation !== token || this.inFlight.get(key) !== slot.promise) {
          URL.revokeObjectURL(url);
          return null;
        }
        this.urls.set(key, url);
        return url;
      } finally {
        if (this.inFlight.get(key) === slot.promise) {
          this.inFlight.delete(key);
        }
      }
    })();

    slot.promise = promise;
    this.inFlight.set(key, promise);
    return promise;
  }

  revoke(sha256: string): void {
    const prefix = `${sha256}|`;
    for (const [key, url] of this.urls) {
      if (key.startsWith(prefix)) {
        URL.revokeObjectURL(url);
        this.urls.delete(key);
      }
    }
    for (const key of this.inFlight.keys()) {
      if (key.startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
  }

  revokeAll(): void {
    this.generation += 1;
    for (const url of this.urls.values()) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
    this.inFlight.clear();
  }
}
