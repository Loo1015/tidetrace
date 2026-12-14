import type { EncodedPreview, MediaTranscoder, PreviewMime } from '@tidetrace/core';
import { toArrayBufferBytes } from './storage-types';

const PHOTO_MAX_EDGE = 1600;
const VIDEO_MAX_EDGE = 1280;
const WEBP_QUALITY = 0.84;
const VIDEO_TIMEOUT_MS = 10_000;

function fitDimensions(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height, 1);
  if (longest <= maxEdge) return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function encodeCanvasPreview(canvas: HTMLCanvasElement): Promise<EncodedPreview> {
  let blob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);
  let outMime: Exclude<PreviewMime, ''> = 'image/webp';

  if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/png')) {
    blob = await canvasToBlob(canvas, 'image/png');
    outMime = 'image/png';
  } else if (blob.type === 'image/png') {
    outMime = 'image/png';
  }

  if (!blob || blob.size === 0) {
    throw new Error('浏览器无法导出预览图片');
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mime: outMime };
}

export function createBrowserMediaTranscoder(): MediaTranscoder {
  return {
    async encodePhotoPreview(bytes: Uint8Array, _fileName: string, mime?: string): Promise<EncodedPreview> {
      const blob = new Blob([toArrayBufferBytes(bytes)], {
        type: mime || 'application/octet-stream',
      });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      try {
        const size = fitDimensions(bitmap.width, bitmap.height, PHOTO_MAX_EDGE);
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法获取 2D 画布上下文');
        ctx.drawImage(bitmap, 0, 0, size.width, size.height);
        return await encodeCanvasPreview(canvas);
      } finally {
        bitmap.close();
        canvas.width = 0;
        canvas.height = 0;
      }
    },

    async captureVideoPoster(
      bytes: Uint8Array,
      _fileName: string,
      mime?: string,
    ): Promise<EncodedPreview | null> {
      const objectUrl = URL.createObjectURL(
        new Blob([toArrayBufferBytes(bytes)], { type: mime || 'video/mp4' }),
      );
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      const canvas = document.createElement('canvas');
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        const ready = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok: boolean): void => {
            if (settled) return;
            settled = true;
            if (timer !== undefined) {
              clearTimeout(timer);
              timer = undefined;
            }
            resolve(ok);
          };

          timer = setTimeout(() => finish(false), VIDEO_TIMEOUT_MS);

          video.onerror = () => finish(false);
          video.onseeked = () => finish(true);
          video.onloadeddata = () => {
            if (video.currentTime === 0 && (!Number.isFinite(video.duration) || video.duration <= 0)) {
              finish(true);
            }
          };
          video.onloadedmetadata = () => {
            const target =
              Number.isFinite(video.duration) && video.duration > 0
                ? Math.min(1, video.duration * 0.1)
                : 0;
            if (target > 0) {
              try {
                video.currentTime = target;
              } catch {
                finish(video.readyState >= 2);
              }
            } else if (video.readyState >= 2) {
              finish(true);
            }
          };
          video.src = objectUrl;
        });

        if (!ready || video.videoWidth === 0 || video.videoHeight === 0) {
          return null;
        }

        const size = fitDimensions(video.videoWidth, video.videoHeight, VIDEO_MAX_EDGE);
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, size.width, size.height);
        const encoded = await encodeCanvasPreview(canvas);
        const durationSec =
          Number.isFinite(video.duration) && video.duration >= 0 ? video.duration : undefined;
        return durationSec !== undefined ? { ...encoded, durationSec } : encoded;
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(objectUrl);
        canvas.width = 0;
        canvas.height = 0;
      }
    },
  };
}
