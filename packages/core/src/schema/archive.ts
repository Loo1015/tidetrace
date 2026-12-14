export type SortMode = 'date' | 'manual';
export type MediaKind = 'photo' | 'video' | 'attachment';
export type PreviewMime = '' | 'image/webp' | 'image/png' | 'image/jpeg';
export type BeatSource = 'desk' | 'quick' | 'agent' | 'import-v060';

export interface MediaRef {
  id: string;
  name: string;
  kind: MediaKind;
  original: string;
  preview: string;
  previewType: PreviewMime;
  visible: boolean;
  caption: string;
}

export interface SelfProfile {
  name: string;
  bio: string;
  birthday: string;
  avatar: MediaRef | null;
}

export interface ArchiveMeta {
  title: string;
  fictional: boolean;
  createdAt: string;
  rootSortMode: SortMode;
  migratedPrivacy: boolean;
  personCategories?: string[] | null;
  personCategoryColors?: Record<string, string> | null;
  self?: SelfProfile | null;
}

export interface ActRecord {
  id: string;
  title: string;
  start: string;
  end: string;
  summary: string;
  order: number;
  sortMode: SortMode;
}

export interface SceneRecord extends ActRecord {
  actId: string | null;
}

export interface BeatStory {
  happened: string;
  felt: string;
  later: string;
}

export interface BeatRecord {
  id: string;
  title: string;
  actId: string | null;
  sceneId: string | null;
  date: string;
  place: string;
  order: number;
  story: BeatStory;
  sourceText: string;
  people: string[];
  tags: string[];
  media: MediaRef[];
  featured: boolean;
  source: BeatSource;
  createdAt: string;
  updatedAt: string;
  onTimeline?: boolean | null;
}

export interface PersonRecord {
  id: string;
  name: string;
  aliases: string[];
  categories: string[];
  role: string;
  view: string;
  hobbies: string;
  birthday: string;
  contact: string;
  avatar: MediaRef | null;
  starred: boolean;
}

export interface ArchiveDocument {
  format: 'lifeline-archive';
  version: 1;
  archiveId: string;
  rev: number;
  savedAt: string;
  meta: ArchiveMeta;
  acts: ActRecord[];
  scenes: SceneRecord[];
  beats: BeatRecord[];
  persons: PersonRecord[];
}

export type ArchiveNode = ActRecord | SceneRecord | BeatRecord;
export type ArchiveNodeKind = 'act' | 'scene' | 'beat';
export type ParentKey = 'root' | 'inbox' | (string & {});

export interface ValidationOptions {
  repair?: boolean;
}

export interface ValidationResult {
  data: ArchiveDocument;
  fixes: string[];
}

export interface BeatFilter {
  query?: string;
  person?: string;
  tag?: string;
  featured?: boolean;
  from?: string;
  to?: string;
}

export interface PersonStat {
  person: PersonRecord;
  linked: BeatRecord[];
  count: number;
  featured: number;
}
