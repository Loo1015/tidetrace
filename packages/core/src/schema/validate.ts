import type { ArchiveDocument } from './archive.ts';

export const HASH_PATTERN = /^[a-f0-9]{64}$/;
export const STABLE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

export function isValidArchiveDate(value: string): boolean {
  if (value === '') return true;
  if (!/^\d{4}(?:-\d{2}){0,2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return y > 0 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function createEmptyArchive(title = '我的人生档案', fictional = false): ArchiveDocument {
  return {
    format: 'lifeline-archive',
    version: 1,
    archiveId: crypto.randomUUID(),
    rev: 0,
    savedAt: '',
    meta: {
      title,
      fictional,
      createdAt: new Date().toISOString(),
      rootSortMode: 'date',
      migratedPrivacy: false,
    },
    acts: [],
    scenes: [],
    beats: [],
    persons: [],
  };
}
