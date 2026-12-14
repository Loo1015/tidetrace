import {
  type ExifBatchSummary,
  type ExifInfo,
  MAX_MEDIA,
  type MediaFileInput,
  type MediaKind,
  type NamedExifInfo,
  assertDomain,
  formatGps,
  isPlainObject,
  isValidArchiveDate,
  parseExifDate,
  parseExifFromBuffer,
  resolvePlace,
} from '@tidetrace/core';
import { decodeBase64Payload } from './runtime.ts';

export type PhotoPermissionState = 'prompt' | 'limited' | 'granted' | 'denied' | 'permissionless';

export interface NativePickedAsset {
  readonly name: string;
  readonly base64?: string;
  readonly bytes?: Uint8Array;
  readonly mime?: string;
  readonly width?: number;
  readonly height?: number;
  readonly durationSec?: number;
  readonly capturedAt?: string;
  readonly lat?: number | null;
  readonly lng?: number | null;
  readonly camera?: string;
}

export interface PickedMediaWithExif {
  readonly file: MediaFileInput;
  readonly kind: MediaKind;
  readonly exif: ExifInfo | null;
  readonly width?: number;
  readonly height?: number;
  readonly durationSec?: number;
}

export interface PickMediaOptions {
  readonly maxCount?: number;
  readonly allowVideo?: boolean;
  readonly includeExif?: boolean;
}

export interface PickMediaResult {
  readonly assets: readonly PickedMediaWithExif[];
  readonly permissionState: PhotoPermissionState;
  readonly exifSummary: ExifBatchSummary | null;
}

export interface NativeSharePayload {
  readonly text?: string;
  readonly assets?: readonly NativePickedAsset[];
}

export interface NormalizedSharePayload {
  readonly text: string;
  readonly items: readonly PickedMediaWithExif[];
  readonly files: readonly MediaFileInput[];
  readonly exifSummary: ExifBatchSummary | null;
}

export interface NativePhotoPickerDriver {
  checkPermission(): Promise<PhotoPermissionState>;
  pickMedia(options: { readonly maxCount: number; readonly allowVideo: boolean }): Promise<{
    readonly assets: readonly NativePickedAsset[];
    readonly permissionState?: PhotoPermissionState;
  }>;
  getIncomingShare?(): Promise<NativeSharePayload | null>;
  clearIncomingShare?(): Promise<void>;
}

const VALID_PERMISSIONS: ReadonlySet<string> = new Set([
  'prompt',
  'limited',
  'granted',
  'denied',
  'permissionless',
]);

const PHOTO_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
  '.heic',
  '.heif',
]);

const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(['.mp4', '.mov', '.m4v', '.webm']);
const DEFAULT_MAX_COUNT = 9;
const MAX_FILENAME_LENGTH = 255;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i]!;
    }
  }
  return out;
}

function sanitizeFileName(raw: string): string {
  if (typeof raw !== 'string') return 'media.bin';
  const segments = raw.split(/[/\\]/).filter((s) => s.length > 0);
  const base = segments.at(-1) ?? '';
  const cleaned = stripControlChars(base).trim().slice(0, MAX_FILENAME_LENGTH);
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'media.bin';
  return cleaned;
}

function extractExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot).toLowerCase();
}

export function classifyMobileMediaKind(mime: string | undefined, fileName: string): MediaKind {
  const normMime = (mime ?? '').trim().toLowerCase().split(';')[0]?.trim() ?? '';
  const ext = extractExtension(sanitizeFileName(fileName));

  if (normMime === 'image/svg+xml' || ext === '.svg') return 'attachment';
  if (normMime.startsWith('image/') || PHOTO_EXTENSIONS.has(ext)) return 'photo';
  if (normMime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) return 'video';
  return 'attachment';
}

function assertPermissionState(state: unknown): PhotoPermissionState {
  assertDomain(
    typeof state === 'string' && VALID_PERMISSIONS.has(state),
    `未知相册权限状态：${String(state)}`,
  );
  return state as PhotoPermissionState;
}

function parseCapturedAt(raw: string | undefined): { date: string; time: string } {
  if (typeof raw !== 'string') return { date: '', time: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { date: '', time: '' };

  const exifDate = parseExifDate(trimmed);
  if (exifDate) return { date: exifDate.date, time: exifDate.time };

  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}:\d{2}))?/);
  if (isoMatch && isoMatch[1] && isValidArchiveDate(isoMatch[1])) {
    return { date: isoMatch[1], time: isoMatch[2] ?? '' };
  }
  return { date: '', time: '' };
}

function buildNativeExifFallback(asset: NativePickedAsset): ExifInfo | null {
  const { date, time } = parseCapturedAt(asset.capturedAt);
  const lat = asset.lat;
  const lng = asset.lng;
  const hasGps =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0);
  const camera = typeof asset.camera === 'string' ? asset.camera.trim() : '';

  if (!date && !hasGps && !camera) return null;
  return {
    date,
    time,
    lat: hasGps ? Number(lat.toFixed(6)) : null,
    lng: hasGps ? Number(lng.toFixed(6)) : null,
    gpsText: hasGps ? formatGps(lat, lng) : '',
    place: hasGps ? resolvePlace(lat, lng) : '',
    camera,
    orientation: 1,
  };
}

function extractAssetBytes(asset: NativePickedAsset): Uint8Array {
  let bytes: Uint8Array;
  if (asset.bytes instanceof Uint8Array) {
    bytes = asset.bytes.slice();
  } else if (typeof asset.base64 === 'string') {
    bytes = decodeBase64Payload(asset.base64);
  } else {
    throw new Error('选中媒体缺少二进制载荷');
  }
  assertDomain(
    bytes.byteLength > 0 && bytes.byteLength <= MAX_MEDIA,
    '单个媒体文件须大于 0 字节且不超过 64 MiB',
  );
  return bytes;
}

function normalizePickedAsset(asset: NativePickedAsset, includeExif: boolean): PickedMediaWithExif {
  assertDomain(isPlainObject(asset), '选中媒体条目格式无效');
  const name = sanitizeFileName(asset.name);
  const mime = typeof asset.mime === 'string' && asset.mime.trim().length > 0 ? asset.mime.trim() : undefined;
  const bytes = extractAssetBytes(asset);
  const kind = classifyMobileMediaKind(mime, name);

  let exif: ExifInfo | null = null;
  if (includeExif && kind === 'photo') {
    exif = parseExifFromBuffer(bytes) ?? buildNativeExifFallback(asset);
  }

  const file: MediaFileInput = mime !== undefined ? { name, bytes, mime } : { name, bytes };
  const width =
    typeof asset.width === 'number' && Number.isFinite(asset.width) && asset.width > 0
      ? asset.width
      : undefined;
  const height =
    typeof asset.height === 'number' && Number.isFinite(asset.height) && asset.height > 0
      ? asset.height
      : undefined;
  const durationSec =
    typeof asset.durationSec === 'number' && Number.isFinite(asset.durationSec) && asset.durationSec >= 0
      ? asset.durationSec
      : undefined;

  return {
    file,
    kind,
    exif,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
  };
}

function summarizeExif(items: readonly PickedMediaWithExif[]): ExifBatchSummary | null {
  const named: NamedExifInfo[] = [];
  for (const item of items) {
    if (item.exif) {
      named.push({ name: item.file.name, ...item.exif });
    }
  }
  if (named.length === 0) return null;

  const dates = named.map((x) => x.date).filter(Boolean).sort();
  const earliestDate = dates[0] ?? '';
  const withPlace = named.find((x) => x.place);
  const withGps = withPlace ?? named.find((x) => x.gpsText);
  const withCam = named.find((x) => x.camera);

  return {
    date: earliestDate,
    time: earliestDate ? (named.find((x) => x.date === earliestDate)?.time ?? '') : '',
    lat: withGps?.lat ?? null,
    lng: withGps?.lng ?? null,
    gpsText: withGps?.gpsText ?? '',
    place: withPlace?.place ?? '',
    camera: withCam?.camera ?? '',
    items: named,
  };
}

export function createCapacitorPhotoPickerDriver(plugin: unknown): NativePhotoPickerDriver {
  assertDomain(isPlainObject(plugin), 'TidetracePhotoPicker 原生插件对象无效');
  assertDomain(
    typeof plugin.checkPermission === 'function',
    'TidetracePhotoPicker 缺少 checkPermission 方法',
  );
  assertDomain(
    typeof plugin.pickMedia === 'function',
    'TidetracePhotoPicker 缺少 pickMedia 方法',
  );
  if (plugin.getIncomingShare !== undefined) {
    assertDomain(
      typeof plugin.getIncomingShare === 'function',
      'TidetracePhotoPicker getIncomingShare 必须为函数',
    );
  }
  if (plugin.clearIncomingShare !== undefined) {
    assertDomain(
      typeof plugin.clearIncomingShare === 'function',
      'TidetracePhotoPicker clearIncomingShare 必须为函数',
    );
  }

  const raw = plugin as unknown as NativePhotoPickerDriver;
  const driver: NativePhotoPickerDriver = {
    checkPermission: () => raw.checkPermission(),
    pickMedia: (opts) => raw.pickMedia(opts),
  };
  if (typeof raw.getIncomingShare === 'function') {
    driver.getIncomingShare = () => raw.getIncomingShare!();
  }
  if (typeof raw.clearIncomingShare === 'function') {
    driver.clearIncomingShare = () => raw.clearIncomingShare!();
  }
  return driver;
}

export class NativePhotoPicker {
  private readonly driver: NativePhotoPickerDriver;

  constructor(driver: NativePhotoPickerDriver) {
    this.driver = createCapacitorPhotoPickerDriver(driver);
  }

  async checkPermission(): Promise<PhotoPermissionState> {
    return assertPermissionState(await this.driver.checkPermission());
  }

  async pickMedia(options: PickMediaOptions = {}): Promise<PickMediaResult> {
    const maxCount = options.maxCount ?? DEFAULT_MAX_COUNT;
    assertDomain(
      typeof maxCount === 'number' && Number.isSafeInteger(maxCount) && maxCount >= 1,
      'maxCount 必须为大于等于 1 的整数',
    );
    const allowVideo = options.allowVideo ?? true;
    const includeExif = options.includeExif ?? true;

    const permission = await this.checkPermission();
    if (permission === 'denied') {
      return { assets: [], permissionState: 'denied', exifSummary: null };
    }

    const picked = await this.driver.pickMedia({ maxCount, allowVideo });
    const permissionState =
      picked.permissionState !== undefined
        ? assertPermissionState(picked.permissionState)
        : permission;

    const rawAssets = Array.isArray(picked.assets) ? picked.assets.slice(0, maxCount) : [];
    const items = rawAssets.map((asset) => normalizePickedAsset(asset, includeExif));
    const exifSummary = includeExif ? summarizeExif(items) : null;

    return { assets: items, permissionState, exifSummary };
  }

  async consumeSharePayload(): Promise<NormalizedSharePayload | null> {
    if (typeof this.driver.getIncomingShare !== 'function') return null;
    const incoming = await this.driver.getIncomingShare();
    if (!incoming) return null;

    const text = typeof incoming.text === 'string' ? incoming.text.trim() : '';
    const rawAssets = Array.isArray(incoming.assets) ? incoming.assets : [];
    const items = rawAssets.map((asset) => normalizePickedAsset(asset, true));

    if (text.length === 0 && items.length === 0) return null;

    const files = items.map((item) => item.file);
    const exifSummary = summarizeExif(items);
    await this.driver.clearIncomingShare?.();
    return { text, items, files, exifSummary };
  }
}
