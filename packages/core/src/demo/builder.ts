import type { ArchiveDocument, MediaRef, PreviewMime } from '../schema/archive.ts';
import {
  createAct,
  createBeat,
  createEmptyArchive,
  createMediaRef,
  createPerson,
  createScene,
} from '../schema/factories.ts';
import { assertDomain, decodeBase64, sha256Hex } from '../schema/primitives.ts';
import { validateArchive } from '../schema/validate.ts';
import { DEMO_EMBEDDED_PORTRAITS } from './embedded-assets.ts';
import {
  DEMO_ACTS,
  DEMO_ARCHIVE_TITLE,
  DEMO_BEATS,
  DEMO_INBOX_BEATS,
  DEMO_PERSONS,
  DEMO_PERSON_CATEGORIES,
  DEMO_PERSON_CATEGORY_COLORS,
  DEMO_PHOTO_MANIFEST,
  DEMO_PORTRAIT_MANIFEST,
  DEMO_SCENES,
} from './seed.ts';

export interface DemoAssetData {
  bytes: Uint8Array;
  mime?: Exclude<PreviewMime, ''>;
}

export type DemoAssetLoader = (relPath: string) => Promise<DemoAssetData | null>;

export interface DemoBuildOptions {
  loadAsset?: DemoAssetLoader;
  requirePortraits?: boolean;
}

export interface DemoArchiveBundle {
  data: ArchiveDocument;
  media: Map<string, Uint8Array>;
}

function parseDataUriMime(header: string): Exclude<PreviewMime, ''> {
  const mime = header.slice(5, header.indexOf(';'));
  if (mime === 'image/webp' || mime === 'image/png' || mime === 'image/jpeg') return mime;
  return 'image/webp';
}

export async function buildDemoArchive(options: DemoBuildOptions = {}): Promise<DemoArchiveBundle> {
  const { loadAsset, requirePortraits = Boolean(loadAsset) } = options;
  const data = createEmptyArchive(DEMO_ARCHIVE_TITLE, true);
  data.meta.personCategories = [...DEMO_PERSON_CATEGORIES];
  data.meta.personCategoryColors = { ...DEMO_PERSON_CATEGORY_COLORS };

  data.persons = DEMO_PERSONS.map(([name, categories, role, view, aliases, birthday, hobbies]) => ({
    ...createPerson(name),
    categories: [...categories],
    role,
    view,
    aliases: [...aliases],
    birthday,
    hobbies,
  }));

  data.acts = DEMO_ACTS.map(([title, start, end, summary], index) => ({
    ...createAct(title),
    start,
    end,
    summary,
    order: (index + 1) * 1024,
  }));

  data.scenes = DEMO_SCENES.map(([actIdx, title, start, end], index) => {
    const parentAct = data.acts[actIdx];
    assertDomain(parentAct !== undefined, `示例幕索引越界：${actIdx}`);
    return {
      ...createScene(parentAct.id, title),
      start,
      end,
      order: (index + 1) * 1024,
    };
  });

  data.beats = DEMO_BEATS.map(
    ([actIdx, date, title, happened, felt, later, place, ppl, tags, featured, sceneIdx, onTl], index) => {
      const parentAct = data.acts[actIdx];
      assertDomain(parentAct !== undefined, `示例瞬间幕索引越界：${actIdx}`);
      const parentScene = sceneIdx != null ? data.scenes[sceneIdx] : undefined;
      const beat = {
        ...createBeat(happened, parentAct.id, parentScene?.id ?? null),
        title,
        date,
        place,
        story: { happened, felt: felt || '', later: later || '' },
        people: ppl
          .map((idx) => data.persons[idx]?.id)
          .filter((id): id is string => id !== undefined),
        tags: [...tags],
        featured,
        order: (index + 1) * 1024,
      };
      if (typeof onTl === 'boolean') beat.onTimeline = onTl;
      return beat;
    },
  );

  for (const [date, title, happened, place, ppl, tags, source] of DEMO_INBOX_BEATS) {
    data.beats.push({
      ...createBeat(happened, null, null, source),
      title,
      date,
      place,
      people: ppl
        .map((idx) => data.persons[idx]?.id)
        .filter((id): id is string => id !== undefined),
      tags: [...tags],
    });
  }

  const media = new Map<string, Uint8Array>();

  async function addEmbeddedPhoto(name: string, dataUri: string): Promise<MediaRef> {
    const commaIdx = dataUri.indexOf(',');
    assertDomain(commaIdx > 0, '内置示例图片 Data URI 无效');
    const header = dataUri.slice(0, commaIdx);
    const encoded = dataUri.slice(commaIdx + 1);
    const mime = parseDataUriMime(header);
    const bytes = decodeBase64(encoded);
    const hash = await sha256Hex(bytes);
    media.set(hash, bytes);
    return createMediaRef(name, 'photo', hash, hash, mime);
  }

  async function addExternalPhoto(name: string, relPath: string): Promise<MediaRef | null> {
    if (!loadAsset) return null;
    try {
      const loaded = await loadAsset(relPath);
      if (!loaded || loaded.bytes.byteLength === 0) return null;
      const bytes = loaded.bytes.slice();
      const hash = await sha256Hex(bytes);
      media.set(hash, bytes);
      return createMediaRef(name, 'photo', hash, hash, loaded.mime ?? 'image/jpeg');
    } catch {
      return null;
    }
  }

  if (loadAsset) {
    for (const [title, caption, visible, relPath] of DEMO_PHOTO_MANIFEST) {
      const beat = data.beats.find((b) => b.title === title);
      if (!beat) continue;
      const ref = await addExternalPhoto(`${caption}.jpg`, relPath);
      if (ref) beat.media.push({ ...ref, caption, visible });
    }
  }

  for (const person of data.persons) {
    const embeddedUri = DEMO_EMBEDDED_PORTRAITS[person.name];
    if (embeddedUri) {
      person.avatar = await addEmbeddedPhoto(`${person.name}.webp`, embeddedUri);
      continue;
    }
    const relPath = DEMO_PORTRAIT_MANIFEST[person.name];
    if (relPath && loadAsset) {
      const ref = await addExternalPhoto(`${person.name}.jpg`, relPath);
      if (!ref && requirePortraits) {
        throw new Error(`虚构示例头像读取失败：${person.name}。请检查静态资源路径后重试。`);
      }
      if (ref) person.avatar = ref;
    }
  }

  validateArchive(data);
  return { data, media };
}
