import type { ArchiveDocument, MediaKind, MediaRef } from '../schema/archive.ts';
import { createAct, createBeat, createEmptyArchive, createPerson } from '../schema/factories.ts';
import {
  archiveDateEnd,
  archiveDateStart,
  assertDomain,
  isPlainObject,
  isValidArchiveDate,
} from '../schema/primitives.ts';
import { validateArchive } from '../schema/validate.ts';
import type { IngestedMedia, MediaFileInput } from './media-pipeline.ts';

export interface LegacyTimelineData {
  version: 1 | 2;
  settings?: Record<string, unknown>;
  stages: unknown[];
  events: unknown[];
  persons?: unknown[];
  [key: string]: unknown;
}

export type LegacyFileLoader = (relativePath: string) => Promise<MediaFileInput | null | undefined>;
export type LegacyMediaMaker = (file: MediaFileInput, kind: MediaKind) => Promise<IngestedMedia>;

export interface LegacyMigrationResult {
  data: ArchiveDocument;
  media: Map<string, Uint8Array>;
  report: string[];
}

// eslint-disable-next-line no-control-regex
const SAFE_LEGACY_PATH_PATTERN = /^(?:(?:photos|avatars|attachments|media)\/)?[^/\\:\x00-\x1f]+$/u;

export function parseLegacyTimelineData(source: string): LegacyTimelineData {
  const match = /^\uFEFF?\s*window\.TIMELINE_DATA\s*=\s*([\s\S]*?)\s*;?\s*$/.exec(source);
  const rawJson = match?.[1] ?? source.trim();
  const parsed: unknown = JSON.parse(rawJson);
  assertDomain(
    isPlainObject(parsed) &&
      (parsed.version === 1 || parsed.version === 2) &&
      Array.isArray(parsed.stages) &&
      Array.isArray(parsed.events) &&
      (parsed.version === 1 || Array.isArray(parsed.persons)),
    '旧 data.js 缺少幕、瞬间或人物数组',
  );
  return parsed as LegacyTimelineData;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

function resolveLegacyMediaVisibility(row: unknown): boolean {
  if (typeof row === 'string') return true;
  if (!isPlainObject(row)) return true;
  return row.visible === undefined
    ? row.hidden !== true
    : row.visible === true && row.hidden !== true;
}

export async function migrateLegacyArchive(
  source: string,
  loadFile: LegacyFileLoader,
  makeMedia: LegacyMediaMaker,
): Promise<LegacyMigrationResult> {
  const old = parseLegacyTimelineData(source);
  const settings = isPlainObject(old.settings) ? old.settings : undefined;
  const data = createEmptyArchive(asText(settings?.title) || '旧档案迁移');
  data.meta.migratedPrivacy = settings?.hidePhotos === true;

  const report: string[] = [];
  const media = new Map<string, Uint8Array>();
  const personMap = new Map<unknown, string>();
  const seenEvents = new Set<unknown>();

  const issue = (label: string, message: string): void => {
    report.push(`${label}：${message}`);
  };
  const warnUnknown = (label: string, row: Record<string, unknown>, allowed: readonly string[]): void => {
    const unknownKeys = Object.keys(row).filter((k) => !allowed.includes(k));
    if (unknownKeys.length) issue(label, `未识别字段 ${unknownKeys.join('、')}`);
  };
  const parseDate = (value: unknown, label: string): string => {
    if (value == null || value === '') return '';
    if (isValidArchiveDate(value)) return value;
    issue(label, `日期格式未识别 ${String(value)}`);
    return '';
  };

  async function addMedia(row: unknown, context: string, kind: MediaKind): Promise<MediaRef | null> {
    if (!row) return null;
    const rowObj = isPlainObject(row) ? row : null;
    const filePath = typeof row === 'string' ? row : rowObj ? (rowObj.file ?? rowObj.path) : undefined;
    if (rowObj) {
      warnUnknown(context, rowObj, ['file', 'path', 'name', 'caption', 'visible', 'hidden', 'kind']);
    }
    if (
      typeof filePath !== 'string' ||
      !SAFE_LEGACY_PATH_PATTERN.test(filePath) ||
      filePath.split('/').some((part) => /^\.+$/.test(part))
    ) {
      issue(context, '无法识别媒体路径');
      return null;
    }
    try {
      const file = await loadFile(filePath);
      assertDomain(file != null, '找不到文件');
      const result = await makeMedia(file, kind);
      result.ref.visible = resolveLegacyMediaVisibility(row);
      result.ref.caption = rowObj ? asText(rowObj.caption) : '';
      for (const [hash, bytes] of result.media) media.set(hash, bytes);
      return result.ref;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      issue(context, `${err.name === 'NotFoundError' ? '缺文件' : err.message} ${filePath}`);
      return null;
    }
  }

  warnUnknown('档案', old, ['version', 'settings', 'stages', 'events', 'persons']);
  if (settings) {
    warnUnknown('设置', settings, ['title', 'subtitle', 'hidePhotos']);
    if (settings.subtitle) issue('设置', '旧副标题未迁移');
  }

  for (const [i, rawStage] of old.stages.entries()) {
    assertDomain(isPlainObject(rawStage), '旧幕不是记录');
    const act = createAct(asText(rawStage.name) || `旧幕 ${i + 1}`);
    const tag = `幕 ${i + 1}`;
    act.start = parseDate(rawStage.start, tag);
    act.end = parseDate(rawStage.end, tag);
    if (act.start && act.end && archiveDateStart(act.start) > archiveDateEnd(act.end)) {
      issue(tag, '起止日期颠倒，清空结束日期');
      act.end = '';
    }
    act.summary = asText(rawStage.desc);
    act.order = (i + 1) * 1024;
    data.acts.push(act);
    warnUnknown(tag, rawStage, ['id', 'name', 'start', 'end', 'desc']);
  }

  for (const [i, rawPerson] of (old.persons ?? []).entries()) {
    assertDomain(isPlainObject(rawPerson), '旧人物不是记录');
    const tag = `人物 ${i + 1}`;
    const next = createPerson(asText(rawPerson.name).trim() || `旧人物 ${i + 1}`);
    next.role = asText(rawPerson.role);
    next.view = asText(rawPerson.view);
    next.hobbies = asText(rawPerson.hobbies);
    next.birthday = asText(rawPerson.birthday);
    next.contact = asText(rawPerson.contact);
    next.aliases = asStrings(rawPerson.aliases);
    next.categories = asStrings(rawPerson.categories);
    const singleCategory = asText(rawPerson.category);
    if (!next.categories.length && singleCategory) next.categories = [singleCategory];
    next.starred = rawPerson.starred === true;
    next.avatar = await addMedia(rawPerson.avatar, tag, 'photo');
    if (rawPerson.id != null && !personMap.has(rawPerson.id)) {
      personMap.set(rawPerson.id, next.id);
    } else {
      issue(tag, '缺少或重复旧人物 ID');
    }
    data.persons.push(next);
    warnUnknown(tag, rawPerson, [
      'id',
      'name',
      'role',
      'view',
      'hobbies',
      'birthday',
      'contact',
      'avatar',
      'aliases',
      'categories',
      'category',
      'starred',
    ]);
  }

  for (const [i, rawEvent] of old.events.entries()) {
    assertDomain(isPlainObject(rawEvent), '旧瞬间不是记录');
    const tag = `瞬间 ${i + 1}`;
    if (rawEvent.id == null || seenEvents.has(rawEvent.id)) {
      issue(tag, '缺少或重复旧瞬间 ID，分配独立新 ID');
    }
    seenEvents.add(rawEvent.id);

    const beat = createBeat(asText(rawEvent.note), null, null, 'import-v060');
    beat.title = asText(rawEvent.title) || beat.title;
    beat.date = parseDate(rawEvent.date, tag);
    beat.place = asText(rawEvent.place);
    beat.tags = asStrings(rawEvent.tags);
    beat.featured = rawEvent.important === true || rawEvent.featured === true;

    const matchingActs = beat.date
      ? data.acts.filter(
          (a) =>
            Boolean(a.start) &&
            archiveDateStart(a.start) <= archiveDateEnd(beat.date) &&
            (!a.end || archiveDateEnd(a.end) >= archiveDateStart(beat.date)),
        )
      : [];
    if (matchingActs.length > 1) issue(tag, '匹配多个幕，放入旧顺序中的第一个幕');
    beat.actId = matchingActs[0]?.id ?? null;
    if (!beat.actId) issue(tag, '未匹配到幕，放入收件箱');
    beat.order = (i + 1) * 1024;

    for (const pid of Array.isArray(rawEvent.people) ? rawEvent.people : []) {
      const mapped = personMap.get(pid);
      if (mapped) {
        beat.people.push(mapped);
      } else if (old.version === 1 && typeof pid === 'string' && pid.trim()) {
        const person = createPerson(pid.trim());
        personMap.set(pid, person.id);
        data.persons.push(person);
        beat.people.push(person.id);
        issue(tag, '旧文字人物转为可整理的人物条目');
      } else {
        issue(tag, `未识别人物引用 ${String(pid)}`);
      }
    }
    beat.people = [...new Set(beat.people)];

    const mediaBuckets: ReadonlyArray<readonly [string, MediaKind]> = [
      ['photos', 'photo'],
      ['attachments', 'attachment'],
    ];
    for (const [key, kind] of mediaBuckets) {
      const bucket = rawEvent[key];
      if (bucket != null && !Array.isArray(bucket)) issue(tag, `${key} 不是列表`);
      for (const row of Array.isArray(bucket) ? bucket : []) {
        const ref = await addMedia(row, tag, kind);
        if (ref) beat.media.push(ref);
        else if (!row) issue(tag, '空媒体引用');
      }
    }

    data.beats.push(beat);
    warnUnknown(tag, rawEvent, [
      'id',
      'title',
      'date',
      'place',
      'note',
      'tags',
      'people',
      'important',
      'featured',
      'photos',
      'attachments',
    ]);
  }

  validateArchive(data);
  return { data, media, report };
}
