import { describe, expect, it } from 'vitest';
import { createEmptyArchive, isValidArchiveDate } from '../src/index.ts';

describe('@tidetrace/core archive schema', () => {
  it('creates a v1 lifeline-archive compatible empty document', () => {
    const doc = createEmptyArchive('测试档案', false);
    expect(doc.format).toBe('lifeline-archive');
    expect(doc.version).toBe(1);
    expect(doc.rev).toBe(0);
    expect(doc.meta.title).toBe('测试档案');
    expect(doc.acts).toEqual([]);
    expect(doc.beats).toEqual([]);
  });

  it('validates partial and full archive dates', () => {
    expect(isValidArchiveDate('')).toBe(true);
    expect(isValidArchiveDate('2026')).toBe(true);
    expect(isValidArchiveDate('2026-12')).toBe(true);
    expect(isValidArchiveDate('2026-12-14')).toBe(true);
    expect(isValidArchiveDate('2026-02-30')).toBe(false);
    expect(isValidArchiveDate('invalid')).toBe(false);
  });
});
