import type { MediaKind, MediaRef, PreviewMime } from '../schema/archive.ts';
import { createMediaRef } from '../schema/factories.ts';
import { assertDomain, sha256Hex } from '../schema/primitives.ts';
import { MAX_MEDIA } from './zip.ts';

export interface MediaFileInput {
  name: string;
  bytes: Uint8Array;
  mime?: string;
}

export interface EncodedPreview {
  bytes: Uint8Array;
  mime: Exclude<PreviewMime, ''>;
  durationSec?: number;
}

/**
 * 宿主端媒体转码与封面抽取适配器（Web Canvas / Capacitor 原生硬件转码各自实现），
 * 保持 @tidetrace/core 零 DOM 与零浏览器依赖。
 */
export interface MediaTranscoder {
  encodePhotoPreview(bytes: Uint8Array, fileName: string, mime?: string): Promise<EncodedPreview>;
  captureVideoPoster?(bytes: Uint8Array, fileName: string, mime?: string): Promise<EncodedPreview | null>;
}

export interface IngestedMedia {
  ref: MediaRef;
  media: Map<string, Uint8Array>;
}

export type SerialMediaQueue = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * 串行媒体处理队列（ADR-004）：确保同一时刻仅解码一张大图或视频帧，防止移动端峰值内存 OOM。
 */
export function createSerialMediaQueue(): SerialMediaQueue {
  let chain: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  };
}

const defaultQueue = createSerialMediaQueue();
const ALLOWED_PREVIEW_MIMES: ReadonlySet<string> = new Set(['image/webp', 'image/png', 'image/jpeg']);

export async function ingestMediaFile(
  file: MediaFileInput,
  kind: MediaKind = 'photo',
  transcoder?: MediaTranscoder,
  queue: SerialMediaQueue = defaultQueue,
): Promise<IngestedMedia> {
  return queue(async () => {
    assertDomain(
      file && file.bytes.byteLength > 0 && file.bytes.byteLength <= MAX_MEDIA,
      '单个文件须大于 0 字节且不超过 64 MiB',
    );
    const originalBytes = file.bytes.slice();
    const original = await sha256Hex(originalBytes);
    const media = new Map<string, Uint8Array>([[original, originalBytes]]);

    if (kind === 'attachment') {
      return { ref: createMediaRef(file.name, kind, original), media };
    }

    if (kind === 'video') {
      const poster = transcoder?.captureVideoPoster
        ? await transcoder.captureVideoPoster(originalBytes, file.name, file.mime)
        : null;
      if (poster) {
        assertDomain(
          poster.bytes.byteLength > 0 && ALLOWED_PREVIEW_MIMES.has(poster.mime),
          '视频封面格式无效',
        );
        const posterHash = await sha256Hex(poster.bytes);
        media.set(posterHash, poster.bytes.slice());
        return { ref: createMediaRef(file.name, kind, original, posterHash, poster.mime), media };
      }
      return { ref: createMediaRef(file.name, kind, original), media };
    }

    assertDomain(transcoder !== undefined, '处理照片需要宿主提供 MediaTranscoder 实现');
    const display = await transcoder.encodePhotoPreview(originalBytes, file.name, file.mime);
    assertDomain(
      display && display.bytes.byteLength > 0 && ALLOWED_PREVIEW_MIMES.has(display.mime),
      '照片展示副本生成失败',
    );
    const preview = await sha256Hex(display.bytes);
    media.set(preview, display.bytes.slice());
    return { ref: createMediaRef(file.name, kind, original, preview, display.mime), media };
  });
}
