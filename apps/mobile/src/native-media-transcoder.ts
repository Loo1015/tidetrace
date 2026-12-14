import {
  type EncodedPreview,
  type IngestedMedia,
  MAX_MEDIA,
  type MediaFileInput,
  type MediaTranscoder,
  type PreviewMime,
  assertDomain,
  createMediaRef,
  createSerialMediaQueue,
  isPlainObject,
  sha256Hex,
} from '@tidetrace/core';
import { decodeBase64Payload, encodeBase64 } from './runtime.ts';

export const DEFAULT_PHOTO_MAX_EDGE = 1600;
export const DEFAULT_PHOTO_QUALITY = 0.84;
export const DEFAULT_VIDEO_POSTER_MAX_EDGE = 1280;
export const DEFAULT_VIDEO_POSTER_TIME_SEC = 1;
export const HARD_MAX_SHORT_EDGE = 1080;
export const MIN_SHORT_EDGE = 240;
export const DEFAULT_MAX_BITRATE_KBPS = 4500;
export const HARD_MAX_BITRATE_KBPS = 20_000;
export const MIN_BITRATE_KBPS = 250;

export type VideoCodec = 'h264' | 'hevc';

export interface VideoTranscodeOptions {
  readonly maxShortEdge?: number;
  readonly maxBitrateKbps?: number;
  readonly codec?: VideoCodec;
  readonly stripAudio?: boolean;
}

export interface TranscodedVideoResult {
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly codec: VideoCodec;
  readonly poster?: EncodedPreview | null;
}

export interface NativePhotoPreviewRequest {
  readonly base64: string;
  readonly fileName: string;
  readonly mime?: string;
  readonly maxEdge: number;
  readonly quality: number;
}

export interface NativePhotoPreviewResponse {
  readonly base64: string;
  readonly mime: string;
  readonly width?: number;
  readonly height?: number;
}

export interface NativeVideoPosterRequest {
  readonly base64: string;
  readonly fileName: string;
  readonly mime?: string;
  readonly maxEdge: number;
  readonly atTimeSec: number;
}

export interface NativeVideoPosterResponse {
  readonly base64: string;
  readonly mime: string;
  readonly width?: number;
  readonly height?: number;
  readonly durationSec?: number;
}

export interface NativeVideoTranscodeRequest {
  readonly base64: string;
  readonly fileName: string;
  readonly mime?: string;
  readonly maxShortEdge: number;
  readonly maxBitrateKbps: number;
  readonly codec: VideoCodec;
  readonly stripAudio?: boolean;
}

export interface NativeVideoTranscodeResponse {
  readonly base64: string;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly codec?: VideoCodec;
  readonly posterBase64?: string;
  readonly posterMime?: string;
}

export interface NativeMediaPluginDriver {
  encodePhotoPreview(req: NativePhotoPreviewRequest): Promise<NativePhotoPreviewResponse>;
  captureVideoPoster(req: NativeVideoPosterRequest): Promise<NativeVideoPosterResponse | null>;
  transcodeVideo1080p(req: NativeVideoTranscodeRequest): Promise<NativeVideoTranscodeResponse>;
}

export interface NativeMediaTranscoderOptions {
  readonly photoMaxEdge?: number;
  readonly photoQuality?: number;
  readonly videoPosterMaxEdge?: number;
  readonly videoPosterTimeSec?: number;
}

type AllowedPreviewMime = Exclude<PreviewMime, ''>;
const ALLOWED_PREVIEW_MIMES: ReadonlySet<string> = new Set([
  'image/webp',
  'image/png',
  'image/jpeg',
]);

function assertMediaInputBytes(bytes: Uint8Array): void {
  assertDomain(
    bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= MAX_MEDIA,
    '输入媒体须大于 0 字节且不超过 64 MiB',
  );
}

function assertPositiveFinite(value: number, label: string): void {
  assertDomain(
    typeof value === 'number' && Number.isFinite(value) && value > 0,
    `${label}必须为大于 0 的有限数字`,
  );
}

function assertNonNegativeFinite(value: number, label: string): void {
  assertDomain(
    typeof value === 'number' && Number.isFinite(value) && value >= 0,
    `${label}必须为非负有限数字`,
  );
}

function parsePreviewMime(mime: unknown): AllowedPreviewMime {
  const normalized = typeof mime === 'string' ? mime.trim().toLowerCase() : '';
  assertDomain(ALLOWED_PREVIEW_MIMES.has(normalized), `不支持的预览图片 MIME：${String(mime)}`);
  return normalized as AllowedPreviewMime;
}

function decodeCheckedOutput(base64: unknown, label: string): Uint8Array {
  assertDomain(typeof base64 === 'string' && base64.trim().length > 0, `${label}缺少有效的 Base64 数据`);
  const bytes = decodeBase64Payload(base64);
  assertDomain(
    bytes.byteLength > 0 && bytes.byteLength <= MAX_MEDIA,
    `${label}输出大小无效（须大于 0 字节且不超过 64 MiB）`,
  );
  return bytes;
}

export function createCapacitorMediaPluginDriver(plugin: unknown): NativeMediaPluginDriver {
  assertDomain(isPlainObject(plugin), 'TidetraceMedia 原生插件对象无效');
  assertDomain(
    typeof plugin.encodePhotoPreview === 'function',
    'TidetraceMedia 缺少 encodePhotoPreview 方法',
  );
  assertDomain(
    typeof plugin.captureVideoPoster === 'function',
    'TidetraceMedia 缺少 captureVideoPoster 方法',
  );
  assertDomain(
    typeof plugin.transcodeVideo1080p === 'function',
    'TidetraceMedia 缺少 transcodeVideo1080p 方法',
  );

  const raw = plugin as unknown as NativeMediaPluginDriver;
  return {
    encodePhotoPreview: (req) => raw.encodePhotoPreview(req),
    captureVideoPoster: (req) => raw.captureVideoPoster(req),
    transcodeVideo1080p: (req) => raw.transcodeVideo1080p(req),
  };
}

export class NativeMediaTranscoder implements MediaTranscoder {
  private readonly driver: NativeMediaPluginDriver;
  private readonly photoMaxEdge: number;
  private readonly photoQuality: number;
  private readonly videoPosterMaxEdge: number;
  private readonly videoPosterTimeSec: number;
  // Encapsulated private serial queue prevents re-entrancy deadlocks with ingestMediaFile's outer queue.
  private readonly queue = createSerialMediaQueue();

  constructor(driver: NativeMediaPluginDriver, options: NativeMediaTranscoderOptions = {}) {
    this.driver = createCapacitorMediaPluginDriver(driver);
    const photoMaxEdge = options.photoMaxEdge ?? DEFAULT_PHOTO_MAX_EDGE;
    const photoQuality = options.photoQuality ?? DEFAULT_PHOTO_QUALITY;
    const videoPosterMaxEdge = options.videoPosterMaxEdge ?? DEFAULT_VIDEO_POSTER_MAX_EDGE;
    const videoPosterTimeSec = options.videoPosterTimeSec ?? DEFAULT_VIDEO_POSTER_TIME_SEC;

    assertPositiveFinite(photoMaxEdge, 'photoMaxEdge');
    assertDomain(
      typeof photoQuality === 'number' && Number.isFinite(photoQuality) && photoQuality > 0 && photoQuality <= 1,
      'photoQuality 必须位于 (0, 1] 区间',
    );
    assertPositiveFinite(videoPosterMaxEdge, 'videoPosterMaxEdge');
    assertNonNegativeFinite(videoPosterTimeSec, 'videoPosterTimeSec');

    this.photoMaxEdge = Math.round(photoMaxEdge);
    this.photoQuality = photoQuality;
    this.videoPosterMaxEdge = Math.round(videoPosterMaxEdge);
    this.videoPosterTimeSec = videoPosterTimeSec;
  }

  private async encodePhotoPreviewUnlocked(
    bytes: Uint8Array,
    fileName: string,
    mime?: string,
  ): Promise<EncodedPreview> {
    assertMediaInputBytes(bytes);
    const res = await this.driver.encodePhotoPreview({
      base64: encodeBase64(bytes),
      fileName,
      mime,
      maxEdge: this.photoMaxEdge,
      quality: this.photoQuality,
    });
    assertDomain(isPlainObject(res), '原生照片编码返回无效结果');
    const outMime = parsePreviewMime(res.mime);
    const outBytes = decodeCheckedOutput(res.base64, '照片预览');
    if (res.width !== undefined) assertPositiveFinite(res.width, 'width');
    if (res.height !== undefined) assertPositiveFinite(res.height, 'height');
    return { bytes: outBytes, mime: outMime };
  }

  private async captureVideoPosterUnlocked(
    bytes: Uint8Array,
    fileName: string,
    mime?: string,
  ): Promise<EncodedPreview | null> {
    assertMediaInputBytes(bytes);
    const res = await this.driver.captureVideoPoster({
      base64: encodeBase64(bytes),
      fileName,
      mime,
      maxEdge: this.videoPosterMaxEdge,
      atTimeSec: this.videoPosterTimeSec,
    });
    if (res == null) return null;
    assertDomain(isPlainObject(res), '原生视频封面返回无效结果');
    const outMime = parsePreviewMime(res.mime);
    const outBytes = decodeCheckedOutput(res.base64, '视频封面');
    if (res.width !== undefined) assertPositiveFinite(res.width, 'width');
    if (res.height !== undefined) assertPositiveFinite(res.height, 'height');
    if (res.durationSec !== undefined) assertNonNegativeFinite(res.durationSec, 'durationSec');
    return res.durationSec !== undefined
      ? { bytes: outBytes, mime: outMime, durationSec: res.durationSec }
      : { bytes: outBytes, mime: outMime };
  }

  private async transcodeVideo1080pUnlocked(
    bytes: Uint8Array,
    fileName: string,
    mime?: string,
    options: VideoTranscodeOptions = {},
  ): Promise<TranscodedVideoResult> {
    assertMediaInputBytes(bytes);
    const rawShortEdge = options.maxShortEdge ?? HARD_MAX_SHORT_EDGE;
    const rawBitrate = options.maxBitrateKbps ?? DEFAULT_MAX_BITRATE_KBPS;
    const codec = options.codec ?? 'h264';

    assertPositiveFinite(rawShortEdge, 'maxShortEdge');
    assertPositiveFinite(rawBitrate, 'maxBitrateKbps');
    assertDomain(codec === 'h264' || codec === 'hevc', `不支持的视频编码格式：${String(codec)}`);

    const maxShortEdge = Math.min(HARD_MAX_SHORT_EDGE, Math.max(MIN_SHORT_EDGE, Math.round(rawShortEdge)));
    const maxBitrateKbps = Math.min(HARD_MAX_BITRATE_KBPS, Math.max(MIN_BITRATE_KBPS, Math.round(rawBitrate)));

    const res = await this.driver.transcodeVideo1080p({
      base64: encodeBase64(bytes),
      fileName,
      mime,
      maxShortEdge,
      maxBitrateKbps,
      codec,
      stripAudio: options.stripAudio,
    });

    assertDomain(isPlainObject(res), '原生视频转码返回无效结果');
    const outMime = typeof res.mime === 'string' ? res.mime.trim().toLowerCase() : '';
    assertDomain(outMime.startsWith('video/'), `视频转码输出 MIME 无效：${String(res.mime)}`);
    const outBytes = decodeCheckedOutput(res.base64, '视频转码');
    assertPositiveFinite(res.width, 'width');
    assertPositiveFinite(res.height, 'height');
    assertNonNegativeFinite(res.durationSec, 'durationSec');
    const outCodec = res.codec ?? codec;
    assertDomain(outCodec === 'h264' || outCodec === 'hevc', `视频转码输出编码无效：${String(outCodec)}`);

    let poster: EncodedPreview | null | undefined;
    if (res.posterBase64 !== undefined) {
      const posterMime = parsePreviewMime(res.posterMime);
      const posterBytes = decodeCheckedOutput(res.posterBase64, '内联视频封面');
      poster = { bytes: posterBytes, mime: posterMime, durationSec: res.durationSec };
    }

    return {
      bytes: outBytes,
      mime: outMime,
      width: res.width,
      height: res.height,
      durationSec: res.durationSec,
      codec: outCodec,
      ...(poster !== undefined ? { poster } : {}),
    };
  }

  encodePhotoPreview(bytes: Uint8Array, fileName: string, mime?: string): Promise<EncodedPreview> {
    return this.queue(() => this.encodePhotoPreviewUnlocked(bytes, fileName, mime));
  }

  captureVideoPoster(
    bytes: Uint8Array,
    fileName: string,
    mime?: string,
  ): Promise<EncodedPreview | null> {
    return this.queue(() => this.captureVideoPosterUnlocked(bytes, fileName, mime));
  }

  transcodeVideo1080p(
    bytes: Uint8Array,
    fileName: string,
    mime?: string,
    options?: VideoTranscodeOptions,
  ): Promise<TranscodedVideoResult> {
    return this.queue(() => this.transcodeVideo1080pUnlocked(bytes, fileName, mime, options));
  }

  ingestTranscodedVideo(
    file: MediaFileInput,
    options?: VideoTranscodeOptions,
  ): Promise<IngestedMedia & { readonly video: TranscodedVideoResult }> {
    return this.queue(async () => {
      assertDomain(file != null && file.bytes instanceof Uint8Array, '视频文件输入无效');
      const transcoded = await this.transcodeVideo1080pUnlocked(
        file.bytes,
        file.name,
        file.mime,
        options,
      );
      const poster =
        transcoded.poster !== undefined
          ? transcoded.poster
          : await this.captureVideoPosterUnlocked(transcoded.bytes, file.name, transcoded.mime);

      const originalBytes = transcoded.bytes.slice();
      const originalHash = await sha256Hex(originalBytes);
      const media = new Map<string, Uint8Array>([[originalHash, originalBytes]]);

      if (poster) {
        const posterBytes = poster.bytes.slice();
        const posterHash = await sha256Hex(posterBytes);
        media.set(posterHash, posterBytes);
        const ref = createMediaRef(file.name, 'video', originalHash, posterHash, poster.mime);
        return { ref, media, video: { ...transcoded, poster } };
      }

      const ref = createMediaRef(file.name, 'video', originalHash);
      return { ref, media, video: { ...transcoded, poster: null } };
    });
  }
}
