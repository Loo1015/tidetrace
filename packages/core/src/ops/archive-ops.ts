import type {
  ActRecord,
  ArchiveDocument,
  ArchiveNode,
  ArchiveNodeKind,
  BeatFilter,
  BeatRecord,
  MediaRef,
  PersonStat,
  SceneRecord,
  SortMode,
} from '../schema/archive.ts';
import { archiveDateEnd, archiveDateStart, assertDomain, nowIso } from '../schema/primitives.ts';

export function collectMediaRefs(data: ArchiveDocument): MediaRef[] {
  const out: MediaRef[] = [];
  for (const beat of data.beats) out.push(...beat.media);
  for (const person of data.persons) {
    if (person.avatar) out.push(person.avatar);
  }
  if (data.meta?.self?.avatar) out.push(data.meta.self.avatar);
  return out;
}

export function collectMediaHashes(data: ArchiveDocument): string[] {
  const set = new Set<string>();
  for (const ref of collectMediaRefs(data)) {
    if (ref.original) set.add(ref.original);
    if (ref.preview) set.add(ref.preview);
  }
  return [...set].sort();
}

export function filterVisibleMedia(list: readonly MediaRef[], privateMode = false): MediaRef[] {
  return privateMode ? [] : list.filter((m) => m.visible);
}

export function isBeatNode(item: ArchiveNode): item is BeatRecord {
  return 'story' in item;
}

export function isSceneNode(item: ArchiveNode): item is SceneRecord {
  return !('story' in item) && 'actId' in item;
}

export function isActNode(item: ArchiveNode): item is ActRecord {
  return !('story' in item) && !('actId' in item);
}

export function getNodeKind(item: ArchiveNode): ArchiveNodeKind {
  if (isBeatNode(item)) return 'beat';
  if (isSceneNode(item)) return 'scene';
  return 'act';
}

export function findArchiveNode(data: ArchiveDocument, key: string): ArchiveNode | undefined {
  return (
    data.acts.find((x) => x.id === key) ??
    data.scenes.find((x) => x.id === key) ??
    data.beats.find((x) => x.id === key)
  );
}

export function getNodeLabel(item: ArchiveNode | null | undefined): string {
  if (!item) return '未命名';
  if (item.title) return item.title;
  if (isBeatNode(item)) return item.media.length ? '照片 / 附件' : '未命名瞬间';
  return '未命名';
}

export function getParentKey(item: ArchiveNode): string {
  if (isBeatNode(item)) return item.sceneId ?? item.actId ?? 'inbox';
  if (isSceneNode(item)) return item.actId ?? 'inbox';
  return 'root';
}

export function compareByManualOrder(
  a: Pick<ArchiveNode, 'order' | 'id'>,
  b: Pick<ArchiveNode, 'order' | 'id'>,
): number {
  return a.order - b.order || a.id.localeCompare(b.id);
}

export function compareBeatsByDate(a: BeatRecord, b: BeatRecord): number {
  return (a.date || '~').localeCompare(b.date || '~') || compareByManualOrder(a, b);
}

export function listChildren(
  data: ArchiveDocument,
  key = 'root',
  forceMode?: SortMode,
): ArchiveNode[] {
  if (key === 'inbox') {
    return data.beats
      .filter((b) => !b.actId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  }
  const container = findArchiveNode(data, key);
  const group: ArchiveNode[] =
    key === 'root'
      ? [...data.acts]
      : [...data.scenes, ...data.beats].filter((x) => getParentKey(x) === key);

  const containerMode =
    container && !isBeatNode(container) ? container.sortMode : undefined;
  const sortMode = forceMode ?? (key === 'root' ? data.meta.rootSortMode : containerMode);

  const sortDateOf = (item: ArchiveNode): string => {
    if (isBeatNode(item)) return item.date || '~';
    if (item.start) return item.start;
    if (isSceneNode(item)) {
      const earliest = data.beats
        .filter((b) => b.sceneId === item.id && b.date)
        .map((b) => b.date)
        .sort()[0];
      return earliest || '~';
    }
    return '~';
  };

  return group.sort(
    sortMode === 'manual'
      ? compareByManualOrder
      : (a, b) => sortDateOf(a).localeCompare(sortDateOf(b)) || compareByManualOrder(a, b),
  );
}

export function getNextOrder(data: ArchiveDocument, key: string): number {
  const existing = listChildren(data, key, 'manual').map((x) => x.order);
  return Math.max(0, ...existing) + 1024;
}

export function reorderChildren(data: ArchiveDocument, key: string, list: ArchiveNode[]): void {
  if (key === 'root') {
    data.meta.rootSortMode = 'manual';
  } else {
    const container = findArchiveNode(data, key);
    assertDomain(container && !isBeatNode(container), `找不到可排序容器：${key}`);
    container.sortMode = 'manual';
  }
  list.forEach((item, index) => {
    item.order = (index + 1) * 1024;
  });
}

export function moveArchiveNode(
  data: ArchiveDocument,
  item: SceneRecord | BeatRecord,
  target: string,
): void {
  const dest = findArchiveNode(data, target);
  const type = getNodeKind(item);
  const previous = getParentKey(item);
  if (previous === target) return;
  const slot = getNextOrder(data, target);

  if (type === 'beat' && isBeatNode(item)) {
    assertDomain(target === 'inbox' || (dest !== undefined && !isBeatNode(dest)), '请选择幕、场或收件箱');
    item.sceneId = dest && isSceneNode(dest) ? dest.id : null;
    item.actId = dest ? (isSceneNode(dest) ? dest.actId : dest.id) : null;
    item.updatedAt = nowIso();
  } else {
    assertDomain(isSceneNode(item) && dest !== undefined && isActNode(dest), '场只能移动到幕下');
    item.actId = dest.id;
    const stamp = nowIso();
    for (const beat of data.beats) {
      if (beat.sceneId === item.id) {
        beat.actId = dest.id;
        beat.updatedAt = stamp;
      }
    }
  }
  item.order = slot;
}

export function removeArchiveNode(data: ArchiveDocument, item: ArchiveNode): void {
  const type = getNodeKind(item);
  if (type === 'act') {
    for (const beat of data.beats.filter((b) => b.actId === item.id)) {
      moveArchiveNode(data, beat, 'inbox');
    }
    data.scenes = data.scenes.filter((s) => s.actId !== item.id);
    data.acts = data.acts.filter((a) => a.id !== item.id);
    return;
  }
  if (type === 'scene' && isSceneNode(item)) {
    const fallbackTarget = item.actId ?? 'inbox';
    for (const beat of data.beats.filter((b) => b.sceneId === item.id)) {
      moveArchiveNode(data, beat, fallbackTarget);
    }
    data.scenes = data.scenes.filter((s) => s.id !== item.id);
    return;
  }
  data.beats = data.beats.filter((b) => b.id !== item.id);
}

const comparePersonStatByName = (a: PersonStat, b: PersonStat): number =>
  a.person.name.localeCompare(b.person.name, 'zh-CN') || a.person.id.localeCompare(b.person.id);

export function computePeopleStats(
  data: ArchiveDocument,
  sort: 'featured' | 'count' = 'featured',
): PersonStat[] {
  return data.persons
    .map((person) => {
      const linked = data.beats.filter((b) => b.people.includes(person.id)).sort(compareBeatsByDate);
      return {
        person,
        linked,
        count: linked.length,
        featured: linked.filter((b) => b.featured).length,
      };
    })
    .sort((a, b) =>
      sort === 'count'
        ? b.count - a.count || b.featured - a.featured || comparePersonStatByName(a, b)
        : b.featured - a.featured || b.count - a.count || comparePersonStatByName(a, b),
    );
}

export function matchesBeatFilter(
  data: ArchiveDocument,
  beat: BeatRecord,
  filter: BeatFilter,
): boolean {
  const needle = filter.query?.trim().toLocaleLowerCase();
  if (needle) {
    const names = data.persons
      .filter((p) => beat.people.includes(p.id))
      .flatMap((p) => [p.name, ...p.aliases]);
    const searchable = [
      beat.title,
      beat.place,
      beat.date,
      beat.story.happened,
      beat.story.felt,
      beat.story.later,
      ...beat.tags,
      ...names,
    ]
      .join(' ')
      .toLocaleLowerCase();
    if (!searchable.includes(needle)) return false;
  }
  if (filter.person && !beat.people.includes(filter.person)) return false;
  if (filter.tag && !beat.tags.includes(filter.tag)) return false;
  if (filter.featured && !beat.featured) return false;
  if (filter.from && !(beat.date && archiveDateEnd(beat.date) >= archiveDateStart(filter.from))) {
    return false;
  }
  if (filter.to && !(beat.date && archiveDateStart(beat.date) <= archiveDateEnd(filter.to))) {
    return false;
  }
  return true;
}
