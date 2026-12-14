import {
  type ActRecord,
  type ArchiveDocument,
  type ArchiveNode,
  type BeatRecord,
  type BeatSource,
  type BeatStory,
  type MediaRef,
  type PersonRecord,
  type SceneRecord,
  type SelfProfile,
  type SortMode,
  assertDomain,
  createAct,
  createBeat,
  createPerson,
  createScene,
  findArchiveNode,
  getNextOrder,
  isActNode,
  isBeatNode,
  isSceneNode,
  moveArchiveNode,
  nowIso,
  removeArchiveNode,
  reorderChildren,
} from '@tidetrace/core';

export interface AddBeatInput {
  readonly text?: string;
  readonly title?: string;
  readonly actId?: string | null;
  readonly sceneId?: string | null;
  readonly date?: string;
  readonly place?: string;
  readonly felt?: string;
  readonly later?: string;
  readonly sourceText?: string;
  readonly people?: readonly string[];
  readonly tags?: readonly string[];
  readonly media?: readonly MediaRef[];
  readonly featured?: boolean;
  readonly source?: BeatSource;
  readonly onTimeline?: boolean | null;
}

export interface UpdateBeatPatch {
  readonly title?: string;
  readonly actId?: string | null;
  readonly sceneId?: string | null;
  readonly date?: string;
  readonly place?: string;
  readonly story?: Partial<BeatStory>;
  readonly sourceText?: string;
  readonly people?: readonly string[];
  readonly tags?: readonly string[];
  readonly media?: readonly MediaRef[];
  readonly featured?: boolean;
  readonly onTimeline?: boolean | null;
}

export interface UpsertActInput {
  readonly id?: string;
  readonly title: string;
  readonly start?: string;
  readonly end?: string;
  readonly summary?: string;
  readonly sortMode?: SortMode;
}

export interface UpsertSceneInput {
  readonly id?: string;
  readonly actId: string | null;
  readonly title: string;
  readonly start?: string;
  readonly end?: string;
  readonly summary?: string;
  readonly sortMode?: SortMode;
}

export interface UpsertPersonInput {
  readonly id?: string;
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly categories?: readonly string[];
  readonly role?: string;
  readonly view?: string;
  readonly hobbies?: string;
  readonly birthday?: string;
  readonly contact?: string;
  readonly avatar?: MediaRef | null;
  readonly starred?: boolean;
}

export type SelfProfilePatch = Partial<SelfProfile>;

export interface ArchiveMetaPatch {
  readonly title?: string;
  readonly personCategories?: readonly string[] | null;
  readonly personCategoryColors?: Readonly<Record<string, string | undefined>> | null;
}

export function applyAddBeat(draft: ArchiveDocument, input: AddBeatInput): BeatRecord {
  let actId = input.actId ?? null;
  const sceneId = input.sceneId ?? null;
  if (sceneId !== null) {
    const scene = draft.scenes.find((s) => s.id === sceneId);
    assertDomain(scene !== undefined, `找不到指定的场：${sceneId}`);
    actId = scene.actId;
  }

  const beat = createBeat(input.text ?? '', actId, sceneId, input.source ?? 'desk');
  if (input.title !== undefined) beat.title = input.title;
  if (input.date !== undefined) beat.date = input.date;
  if (input.place !== undefined) beat.place = input.place;
  if (input.felt !== undefined) beat.story.felt = input.felt;
  if (input.later !== undefined) beat.story.later = input.later;
  if (input.sourceText !== undefined) beat.sourceText = input.sourceText;
  if (input.people !== undefined) beat.people = [...new Set(input.people)];
  if (input.tags !== undefined) beat.tags = [...input.tags];
  if (input.media !== undefined) beat.media = [...input.media];
  if (input.featured !== undefined) beat.featured = input.featured;
  if (input.onTimeline !== undefined) beat.onTimeline = input.onTimeline;

  const parentKey = beat.sceneId ?? beat.actId ?? 'inbox';
  beat.order = getNextOrder(draft, parentKey);
  draft.beats.push(beat);
  return beat;
}

export function applyUpdateBeat(
  draft: ArchiveDocument,
  beatId: string,
  patch: UpdateBeatPatch,
): BeatRecord {
  const node = findArchiveNode(draft, beatId);
  assertDomain(node !== undefined && isBeatNode(node), `找不到瞬间：${beatId}`);

  if (patch.title !== undefined) node.title = patch.title;
  if (patch.sceneId !== undefined) {
    node.sceneId = patch.sceneId;
    if (patch.sceneId !== null) {
      const scene = draft.scenes.find((s) => s.id === patch.sceneId);
      assertDomain(scene !== undefined, `找不到指定的场：${patch.sceneId}`);
      node.actId = scene.actId;
    } else if (patch.actId !== undefined) {
      node.actId = patch.actId;
    }
  } else if (patch.actId !== undefined) {
    node.actId = patch.actId;
    if (
      patch.actId === null ||
      (node.sceneId !== null &&
        !draft.scenes.some((s) => s.id === node.sceneId && s.actId === patch.actId))
    ) {
      node.sceneId = null;
    }
  }
  if (patch.date !== undefined) node.date = patch.date;
  if (patch.place !== undefined) node.place = patch.place;
  if (patch.story !== undefined) {
    node.story = {
      happened: patch.story.happened ?? node.story.happened,
      felt: patch.story.felt ?? node.story.felt,
      later: patch.story.later ?? node.story.later,
    };
  }
  if (patch.sourceText !== undefined) node.sourceText = patch.sourceText;
  if (patch.people !== undefined) node.people = [...new Set(patch.people)];
  if (patch.tags !== undefined) node.tags = [...patch.tags];
  if (patch.media !== undefined) node.media = [...patch.media];
  if (patch.featured !== undefined) node.featured = patch.featured;
  if (patch.onTimeline !== undefined) node.onTimeline = patch.onTimeline;
  node.updatedAt = nowIso();
  return node;
}

export function applyDeleteBeat(draft: ArchiveDocument, beatId: string): void {
  const node = findArchiveNode(draft, beatId);
  assertDomain(node !== undefined && isBeatNode(node), `找不到瞬间：${beatId}`);
  removeArchiveNode(draft, node);
}

export function applyMoveNode(
  draft: ArchiveDocument,
  nodeId: string,
  targetParentKey: string,
): void {
  const node = findArchiveNode(draft, nodeId);
  assertDomain(node !== undefined && (isBeatNode(node) || isSceneNode(node)), `无法移动节点：${nodeId}`);
  moveArchiveNode(draft, node, targetParentKey);
}

export function applyReorderNodes(
  draft: ArchiveDocument,
  parentKey: string,
  orderedIds: readonly string[],
): void {
  const resolved: ArchiveNode[] = orderedIds.map((id) => {
    const node = findArchiveNode(draft, id);
    assertDomain(node !== undefined, `排序节点不存在：${id}`);
    return node;
  });
  reorderChildren(draft, parentKey, resolved);
}

export function applyUpsertAct(draft: ArchiveDocument, input: UpsertActInput): ActRecord {
  if (input.id) {
    const existing = findArchiveNode(draft, input.id);
    assertDomain(existing !== undefined && isActNode(existing), `找不到幕：${input.id}`);
    existing.title = input.title;
    if (input.start !== undefined) existing.start = input.start;
    if (input.end !== undefined) existing.end = input.end;
    if (input.summary !== undefined) existing.summary = input.summary;
    if (input.sortMode !== undefined) existing.sortMode = input.sortMode;
    return existing;
  }
  const act = createAct(input.title);
  if (input.start !== undefined) act.start = input.start;
  if (input.end !== undefined) act.end = input.end;
  if (input.summary !== undefined) act.summary = input.summary;
  if (input.sortMode !== undefined) act.sortMode = input.sortMode;
  act.order = getNextOrder(draft, 'root');
  draft.acts.push(act);
  return act;
}

export function applyDeleteAct(draft: ArchiveDocument, actId: string): void {
  const act = findArchiveNode(draft, actId);
  assertDomain(act !== undefined && isActNode(act), `找不到幕：${actId}`);
  removeArchiveNode(draft, act);
}

export function applyUpsertScene(draft: ArchiveDocument, input: UpsertSceneInput): SceneRecord {
  if (input.id) {
    const existing = findArchiveNode(draft, input.id);
    assertDomain(existing !== undefined && isSceneNode(existing), `找不到场：${input.id}`);
    existing.title = input.title;
    if (input.actId !== existing.actId && input.actId !== null) {
      moveArchiveNode(draft, existing, input.actId);
    }
    if (input.start !== undefined) existing.start = input.start;
    if (input.end !== undefined) existing.end = input.end;
    if (input.summary !== undefined) existing.summary = input.summary;
    if (input.sortMode !== undefined) existing.sortMode = input.sortMode;
    return existing;
  }
  assertDomain(
    input.actId !== null && draft.acts.some((a) => a.id === input.actId),
    '创建场必须归属于有效的一幕',
  );
  const scene = createScene(input.actId, input.title);
  if (input.start !== undefined) scene.start = input.start;
  if (input.end !== undefined) scene.end = input.end;
  if (input.summary !== undefined) scene.summary = input.summary;
  if (input.sortMode !== undefined) scene.sortMode = input.sortMode;
  scene.order = getNextOrder(draft, input.actId);
  draft.scenes.push(scene);
  return scene;
}

export function applyDeleteScene(draft: ArchiveDocument, sceneId: string): void {
  const scene = findArchiveNode(draft, sceneId);
  assertDomain(scene !== undefined && isSceneNode(scene), `找不到场：${sceneId}`);
  removeArchiveNode(draft, scene);
}

export function applyUpsertPerson(draft: ArchiveDocument, input: UpsertPersonInput): PersonRecord {
  if (input.id) {
    const existing = draft.persons.find((p) => p.id === input.id);
    assertDomain(existing !== undefined, `找不到人物：${input.id}`);
    existing.name = input.name;
    if (input.aliases !== undefined) existing.aliases = [...input.aliases];
    if (input.categories !== undefined) existing.categories = [...input.categories];
    if (input.role !== undefined) existing.role = input.role;
    if (input.view !== undefined) existing.view = input.view;
    if (input.hobbies !== undefined) existing.hobbies = input.hobbies;
    if (input.birthday !== undefined) existing.birthday = input.birthday;
    if (input.contact !== undefined) existing.contact = input.contact;
    if (input.avatar !== undefined) existing.avatar = input.avatar;
    if (input.starred !== undefined) existing.starred = input.starred;
    return existing;
  }
  const person = createPerson(input.name);
  if (input.aliases !== undefined) person.aliases = [...input.aliases];
  if (input.categories !== undefined) person.categories = [...input.categories];
  if (input.role !== undefined) person.role = input.role;
  if (input.view !== undefined) person.view = input.view;
  if (input.hobbies !== undefined) person.hobbies = input.hobbies;
  if (input.birthday !== undefined) person.birthday = input.birthday;
  if (input.contact !== undefined) person.contact = input.contact;
  if (input.avatar !== undefined) person.avatar = input.avatar;
  if (input.starred !== undefined) person.starred = input.starred;
  draft.persons.push(person);
  return person;
}

export function applyDeletePerson(draft: ArchiveDocument, personId: string): void {
  const exists = draft.persons.some((p) => p.id === personId);
  assertDomain(exists, `找不到人物：${personId}`);
  draft.persons = draft.persons.filter((p) => p.id !== personId);
  // B9.1：删除人物前先清理全部瞬间中的悬空引用，确保 validateArchive 严格通过
  const stamp = nowIso();
  for (const beat of draft.beats) {
    if (beat.people.includes(personId)) {
      beat.people = beat.people.filter((pid) => pid !== personId);
      beat.updatedAt = stamp;
    }
  }
}

export function applyUpdateSelfProfile(
  draft: ArchiveDocument,
  patch: SelfProfilePatch,
): SelfProfile {
  const current: SelfProfile = draft.meta.self ?? {
    name: '',
    bio: '',
    birthday: '',
    avatar: null,
  };
  const next: SelfProfile = {
    name: patch.name ?? current.name,
    bio: patch.bio ?? current.bio,
    birthday: patch.birthday ?? current.birthday,
    avatar: patch.avatar !== undefined ? patch.avatar : current.avatar,
  };
  draft.meta.self = next;
  return next;
}

export function applyUpdateArchiveMeta(
  draft: ArchiveDocument,
  patch: ArchiveMetaPatch,
): ArchiveDocument['meta'] {
  if (patch.title !== undefined) {
    const cleanTitle = patch.title.trim();
    assertDomain(cleanTitle.length > 0, '档案标题不能为空');
    draft.meta.title = cleanTitle;
  }
  if (patch.personCategories !== undefined) {
    if (patch.personCategories === null) {
      draft.meta.personCategories = null;
    } else {
      const seen = new Set<string>();
      const cleaned: string[] = [];
      for (const item of patch.personCategories) {
        const val = item.trim();
        if (!val || seen.has(val)) continue;
        seen.add(val);
        cleaned.push(val);
      }
      draft.meta.personCategories = cleaned;
    }
  }
  if (patch.personCategoryColors !== undefined) {
    if (patch.personCategoryColors === null) {
      draft.meta.personCategoryColors = null;
    } else {
      const cleaned: Record<string, string> = {};
      for (const [key, value] of Object.entries(patch.personCategoryColors)) {
        const cleanKey = key.trim();
        const cleanVal = typeof value === 'string' ? value.trim() : '';
        if (cleanKey && cleanVal) {
          cleaned[cleanKey] = cleanVal;
        }
      }
      draft.meta.personCategoryColors = Object.keys(cleaned).length > 0 ? cleaned : null;
    }
  }
  return draft.meta;
}
