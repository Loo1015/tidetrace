import type {
  ActRecord,
  ArchiveDocument,
  BeatRecord,
  BeatSource,
  MediaKind,
  MediaRef,
  PersonRecord,
  PreviewMime,
  SceneRecord,
} from './archive.ts';
import { createId, nowIso } from './primitives.ts';

export function createEmptyArchive(title = '我的人生档案', fictional = false): ArchiveDocument {
  return {
    format: 'lifeline-archive',
    version: 1,
    archiveId: createId(),
    rev: 0,
    savedAt: '',
    meta: {
      title,
      fictional,
      createdAt: nowIso(),
      rootSortMode: 'date',
      migratedPrivacy: false,
    },
    acts: [],
    scenes: [],
    beats: [],
    persons: [],
  };
}

export function createAct(title = '新的一幕'): ActRecord {
  return {
    id: createId(),
    title,
    start: '',
    end: '',
    summary: '',
    order: 0,
    sortMode: 'date',
  };
}

export function createScene(actId: string | null, title = '新的一场'): SceneRecord {
  return {
    ...createAct(title),
    actId,
  };
}

export function createBeat(
  text = '',
  actId: string | null = null,
  sceneId: string | null = null,
  source: BeatSource = 'desk',
): BeatRecord {
  const firstLine = text.trim().split(/\r?\n/)[0] ?? '';
  const timestamp = nowIso();
  return {
    id: createId(),
    title: Array.from(firstLine).slice(0, 40).join(''),
    actId,
    sceneId,
    date: '',
    place: '',
    order: 0,
    story: { happened: text, felt: '', later: '' },
    sourceText: '',
    people: [],
    tags: [],
    media: [],
    featured: false,
    source,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function createPerson(name = ''): PersonRecord {
  return {
    id: createId(),
    name,
    aliases: [],
    categories: [],
    role: '',
    view: '',
    hobbies: '',
    birthday: '',
    contact: '',
    avatar: null,
    starred: false,
  };
}

export function createMediaRef(
  name: string,
  kind: MediaKind,
  original: string,
  preview = '',
  previewType: PreviewMime = '',
): MediaRef {
  return {
    id: createId(),
    name,
    kind,
    original,
    preview,
    previewType,
    visible: true,
    caption: '',
  };
}
