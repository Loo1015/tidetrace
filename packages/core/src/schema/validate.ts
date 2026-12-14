import type { ArchiveDocument, MediaRef, ValidationOptions, ValidationResult } from './archive.ts';
import {
  HASH_PATTERN,
  STABLE_ID_PATTERN,
  archiveDateEnd,
  archiveDateStart,
  assertDomain,
  isIsoTimestamp,
  isPlainObject,
  isValidArchiveDate,
} from './primitives.ts';

export { HASH_PATTERN, STABLE_ID_PATTERN, isValidArchiveDate } from './primitives.ts';
export { createEmptyArchive } from './factories.ts';

type FieldChecker = (value: unknown) => boolean;
type FieldMap = Record<string, FieldChecker>;

function checkRecord(record: unknown, fields: FieldMap, optional: FieldMap = {}): void {
  assertDomain(
    isPlainObject(record) &&
      Object.entries(fields).every(([key, check]) => Object.hasOwn(record, key) && check(record[key])) &&
      Object.keys(record).every(
        (key) => Object.hasOwn(fields, key) || (Object.hasOwn(optional, key) && (optional[key]?.(record[key]) ?? false)),
      ),
    `档案字段无效：${Object.keys(fields).join('、')}`,
  );
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
const isStableId = (v: unknown): v is string => isString(v) && STABLE_ID_PATTERN.test(v);
const isHash = (v: unknown): v is string => isString(v) && HASH_PATTERN.test(v);
const isSortMode: FieldChecker = (v) => v === 'date' || v === 'manual';
const isParentId: FieldChecker = (v) => v === null || isStableId(v);
const isOrder: FieldChecker = (v) => typeof v === 'number' && Number.isFinite(v);
const isNonNegInt: FieldChecker = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isMediaKind: FieldChecker = (v) => v === 'photo' || v === 'video' || v === 'attachment';
const isPreviewMime: FieldChecker = (v) =>
  v === '' || v === 'image/webp' || v === 'image/png' || v === 'image/jpeg';
const isBeatSource: FieldChecker = (v) =>
  v === 'desk' || v === 'quick' || v === 'agent' || v === 'import-v060';

export function validateMediaRef(ref: unknown): ref is MediaRef {
  checkRecord(ref, {
    id: isStableId,
    name: isString,
    kind: isMediaKind,
    original: isHash,
    preview: (v) => v === '' || isHash(v),
    previewType: isPreviewMime,
    visible: isBool,
    caption: isString,
  });
  const media = ref as MediaRef;
  assertDomain(
    Boolean(media.preview) === Boolean(media.previewType) &&
      (media.kind === 'video' || Boolean(media.preview) === (media.kind === 'photo')),
    '媒体与展示副本不匹配',
  );
  return true;
}

function validateSelfProfile(record: unknown): boolean {
  if (record === null || record === undefined) return true;
  checkRecord(record, {
    name: isString,
    bio: isString,
    birthday: isString,
    avatar: (v) => v === null || validateMediaRef(v),
  });
  return true;
}

export function validateArchive(raw: unknown, options: ValidationOptions = {}): ValidationResult {
  const repair = options.repair === true;
  checkRecord(raw, {
    format: (v) => v === 'lifeline-archive',
    version: (v) => v === 1,
    archiveId: isStableId,
    rev: isNonNegInt,
    savedAt: (v) => v === '' || isIsoTimestamp(v),
    meta: isPlainObject,
    acts: Array.isArray,
    scenes: Array.isArray,
    beats: Array.isArray,
    persons: Array.isArray,
  });

  const data = raw as ArchiveDocument;
  checkRecord(
    data.meta,
    {
      title: isString,
      fictional: isBool,
      createdAt: isIsoTimestamp,
      rootSortMode: isSortMode,
      migratedPrivacy: isBool,
    },
    {
      personCategories: (v) => v === null || v === undefined || isStrings(v),
      personCategoryColors: (v) =>
        v === null || v === undefined || (isPlainObject(v) && Object.values(v).every(isString)),
      self: validateSelfProfile,
    },
  );

  const seenIds = new Set<string>();
  for (const list of [data.acts, data.scenes, data.beats, data.persons] as unknown[][]) {
    for (const item of list) {
      assertDomain(
        isPlainObject(item) && isStableId(item.id) && !seenIds.has(item.id),
        '记录 ID 缺失或重复',
      );
      seenIds.add(item.id);
    }
  }

  const groupFields: FieldMap = {
    id: isStableId,
    title: isString,
    start: isValidArchiveDate,
    end: isValidArchiveDate,
    summary: isString,
    order: isOrder,
    sortMode: isSortMode,
  };
  for (const act of data.acts) {
    checkRecord(act, groupFields);
    assertDomain(
      !act.start || !act.end || archiveDateStart(act.start) <= archiveDateEnd(act.end),
      '开始日期晚于结束日期',
    );
  }
  const sceneFields: FieldMap = { ...groupFields, actId: isParentId };
  for (const scene of data.scenes) {
    checkRecord(scene, sceneFields);
    assertDomain(
      !scene.start || !scene.end || archiveDateStart(scene.start) <= archiveDateEnd(scene.end),
      '开始日期晚于结束日期',
    );
  }

  for (const person of data.persons) {
    checkRecord(person, {
      id: isStableId,
      name: (v) => isString(v) && v.trim().length > 0,
      aliases: isStrings,
      categories: isStrings,
      role: isString,
      view: isString,
      hobbies: isString,
      birthday: isString,
      contact: isString,
      avatar: (v) => v === null || validateMediaRef(v),
      starred: isBool,
    });
  }

  for (const beat of data.beats) {
    checkRecord(
      beat,
      {
        id: isStableId,
        title: isString,
        actId: isParentId,
        sceneId: isParentId,
        date: isValidArchiveDate,
        place: isString,
        order: isOrder,
        story: isPlainObject,
        sourceText: isString,
        people: (v) => Array.isArray(v) && v.every(isStableId),
        tags: isStrings,
        media: (v) => Array.isArray(v) && v.every(validateMediaRef),
        featured: isBool,
        source: isBeatSource,
        createdAt: isIsoTimestamp,
        updatedAt: isIsoTimestamp,
      },
      {
        onTimeline: (v) => v === null || v === undefined || isBool(v),
      },
    );
    checkRecord(beat.story, {
      happened: isString,
      felt: isString,
      later: isString,
    });
    assertDomain(new Set(beat.media.map((m) => m.id)).size === beat.media.length, '同一瞬间内的媒体 ID 重复');
  }

  const actIds = new Set(data.acts.map((a) => a.id));
  const validScenes = new Map<string, string>(
    data.scenes
      .filter((s): s is typeof s & { actId: string } => s.actId !== null && actIds.has(s.actId))
      .map((s) => [s.id, s.actId]),
  );
  const personIds = new Set(data.persons.map((p) => p.id));
  const fixes: string[] = [];

  const applyFix = (message: string, change: () => void): void => {
    assertDomain(repair, message);
    fixes.push(message);
    change();
  };

  if (validScenes.size !== data.scenes.length) {
    applyFix('移除没有有效归属的场，保留其瞬间', () => {
      data.scenes = data.scenes.filter((s) => validScenes.has(s.id));
    });
  }

  for (const beat of data.beats) {
    if (beat.actId !== null && !actIds.has(beat.actId)) {
      applyFix(`${beat.id} 移到收件箱`, () => {
        beat.actId = null;
      });
    }
    if (beat.sceneId !== null && validScenes.get(beat.sceneId) !== beat.actId) {
      applyFix(`${beat.id} 清除失效的场引用`, () => {
        beat.sceneId = null;
      });
    }
    const linked = [...new Set(beat.people.filter((pid) => personIds.has(pid)))];
    if (linked.length !== beat.people.length) {
      applyFix(`${beat.id} 清理重复或失效的人物引用`, () => {
        beat.people = linked;
      });
    }
  }

  return { data, fixes };
}
