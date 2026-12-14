import {
  type ActRecord,
  type ArchiveDocument,
  type BeatRecord,
  type MediaKind,
  type MediaRef,
  archiveDateEnd,
  archiveDateStart,
  isActNode,
  isValidArchiveDate,
  listChildren,
} from '@tidetrace/core';
import { DEFAULT_CATEGORY_COLORS, DEFAULT_PERSON_CATEGORIES } from '@tidetrace/ui-tokens';
import type { LightboxMediaItem } from '../stores/ui-store';

const PHOTO_EXTENSIONS: ReadonlySet<string> = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'avif',
  'bmp',
]);

const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(['mp4', 'm4v', 'webm', 'mov']);

const EXT_TO_MIME: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

function getFileExtension(name: string): string {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot < 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1);
}

/**
 * 判断一条已归属瞬间是否应当以卡片形式登上时间线：
 * 显式 `onTimeline === true` 强制上轴，`onTimeline === false` 强制下轴，未设时跟随 `featured`。
 */
export function isBeatOnTimeline(beat: BeatRecord): boolean {
  return beat.onTimeline === true || (beat.onTimeline !== false && beat.featured);
}

/**
 * 解析人物分类对应的星图 / 标签色值：优先用户自定义色板，其次主题默认色板，最终回退暖米白。
 */
export function resolveCategoryColor(
  category: string,
  customColors?: Readonly<Record<string, string>> | null,
): string {
  const custom = customColors?.[category]?.trim();
  if (custom) return custom;
  return DEFAULT_CATEGORY_COLORS[category] ?? '#e6dccf';
}

/**
 * 合并默认人物分类、档案自定义分类与现有人物上的全部分类（去重保序）。
 */
export function getMergedPersonCategories(archive: ArchiveDocument): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string): void => {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };

  for (const cat of DEFAULT_PERSON_CATEGORIES) push(cat);
  for (const cat of archive.meta.personCategories ?? []) push(cat);
  for (const person of archive.persons) {
    for (const cat of person.categories) push(cat);
  }
  return out;
}

/**
 * 格式化幕 / 场的起止时间跨度。
 */
export function formatDateSpan(start: string, end: string): string {
  const s = start.trim();
  const e = end.trim();
  if (!s && !e) return '日期未填';
  if (s && !e) return `${s} – 至今`;
  if (!s && e) return `至 ${e}`;
  if (s === e) return s;
  return `${s} – ${e}`;
}

/**
 * 为媒体预览图或原始件推导准确的 MIME 类型（B5.2）。
 */
export function inferMediaMime(media: MediaRef, variant: 'preview' | 'original'): string {
  const ext = getFileExtension(media.name);
  const byExt = ext ? EXT_TO_MIME[ext] : undefined;

  if (variant === 'preview') {
    if (media.previewType) return media.previewType;
    if (byExt && byExt.startsWith('image/')) return byExt;
    return 'image/jpeg';
  }

  if (byExt) return byExt;
  return media.kind === 'video' ? 'video/mp4' : media.previewType || 'image/jpeg';
}

/**
 * 判断媒体是否为可视觉展示的公开照片或视频（严格排除 `attachment` 附件 — B8）。
 */
export function isVisualMedia(media: MediaRef): boolean {
  return media.visible && (media.kind === 'photo' || media.kind === 'video');
}

/**
 * 将瞬间的全部可展示影像构造为 Lightbox 播放列表。
 */
export function buildBeatLightboxItems(
  beat: BeatRecord,
  actTitle?: string,
): LightboxMediaItem[] {
  return beat.media.filter(isVisualMedia).map((media) => ({
    media,
    beatId: beat.id,
    beatTitle: beat.title || '未命名瞬间',
    date: beat.date,
    place: beat.place,
    actTitle,
  }));
}

/**
 * 将中英文逗号/顿号分隔的短语解析为去重数组（用于别名与标签快捷编辑）。
 */
export function splitDelimitedTokens(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,，、;\n]+/)) {
    const clean = part.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * 获取人物无头像时的单字徽章文字。
 */
export function getPersonMonogram(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '人';
  return Array.from(trimmed)[0] ?? '人';
}

/**
 * 按有效档案日期推荐归属幕（B9.1）：
 * 仅匹配已填 start 且时间区间与目标日期相交的首个幕，兼容开放结尾（end === ''）。
 */
export function recommendActForDate(archive: ArchiveDocument, date: string): ActRecord | null {
  const clean = date.trim();
  if (!clean || !isValidArchiveDate(clean)) return null;
  const dateStart = archiveDateStart(clean);
  const dateEnd = archiveDateEnd(clean);
  const acts = listChildren(archive, 'root').filter(isActNode);
  for (const act of acts) {
    if (
      Boolean(act.start) &&
      archiveDateStart(act.start) <= dateEnd &&
      (!act.end || archiveDateEnd(act.end) >= dateStart)
    ) {
      return act;
    }
  }
  return null;
}

/**
 * 清理下载文件名主干（B7.2）：去除跨平台非法与控制字符、保留中文标题、裁剪至 64 字符。
 */
export function sanitizeFileStem(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '');
  const sliced = Array.from(cleaned)
    .slice(0, 64)
    .join('')
    .replace(/[.\s-]+$/g, '');
  return sliced || 'tidetrace-archive';
}

/**
 * 规范化颜色选择器值，确保始终为合法 #rrggbb 格式。
 */
export function normalizeHexColor(raw: string | undefined, fallback = '#e6dccf'): string {
  const trimmed = raw?.trim();
  return trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/**
 * 安全识别上传文件的媒体类型（B6.1）：
 * SVG 强制归类为 attachment，避免 createImageBitmap 解码失败；空 MIME 按扩展名兜底。
 */
export function classifyUploadMediaKind(file: { name: string; type?: string }): MediaKind {
  const ext = getFileExtension(file.name);
  const mime = (file.type ?? '').trim().toLowerCase();
  if (ext === 'svg' || mime === 'image/svg+xml') return 'attachment';
  if (mime.startsWith('image/') || PHOTO_EXTENSIONS.has(ext)) return 'photo';
  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) return 'video';
  return 'attachment';
}
