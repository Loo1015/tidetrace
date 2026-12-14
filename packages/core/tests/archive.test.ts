import { describe, expect, it } from 'vitest';
import {
  archiveDateEnd,
  archiveDateStart,
  createAct,
  createBeat,
  createEmptyArchive,
  createMediaRef,
  createPerson,
  createScene,
  decodeBase64,
  encodeUtf8,
  isValidArchiveDate,
  sha256Hex,
  validateArchive,
} from '../src/index.ts';

const VALID_HASH_A = 'a'.repeat(64);
const VALID_HASH_B = 'b'.repeat(64);

describe('@tidetrace/core archive schema & validator', () => {
  it('creates a v1 lifeline-archive compatible empty document and factories', () => {
    const doc = createEmptyArchive('测试档案', false);
    expect(doc.format).toBe('lifeline-archive');
    expect(doc.version).toBe(1);
    expect(doc.rev).toBe(0);
    expect(doc.meta.title).toBe('测试档案');
    expect(doc.acts).toEqual([]);
    expect(doc.beats).toEqual([]);
    expect(validateArchive(doc).fixes).toEqual([]);

    // Emoji-safe 40-char title derivation from first line
    const emojiLine = '🌊'.repeat(45) + '\n第二行不应进入标题';
    const beat = createBeat(emojiLine, null, null, 'quick');
    expect(Array.from(beat.title)).toHaveLength(40);
    expect(beat.story.happened).toBe(emojiLine);
    expect(beat.source).toBe('quick');
  });

  it('validates partial/full archive dates and computes range bounds accurately', () => {
    expect(isValidArchiveDate('')).toBe(true);
    expect(isValidArchiveDate('2026')).toBe(true);
    expect(isValidArchiveDate('2024-02')).toBe(true);
    expect(isValidArchiveDate('2024-02-29')).toBe(true);
    expect(isValidArchiveDate('2026-02-29')).toBe(false);
    expect(isValidArchiveDate('2026-02-30')).toBe(false);
    expect(isValidArchiveDate('invalid')).toBe(false);

    expect(archiveDateStart('')).toBe('');
    expect(archiveDateStart('2024')).toBe('2024-01-01');
    expect(archiveDateStart('2024-05')).toBe('2024-05-01');
    expect(archiveDateStart('2024-05-12')).toBe('2024-05-12');

    expect(archiveDateEnd('')).toBe('');
    expect(archiveDateEnd('2024')).toBe('2024-12-31');
    expect(archiveDateEnd('2024-02')).toBe('2024-02-29');
    expect(archiveDateEnd('2025-02')).toBe('2025-02-28');
    expect(archiveDateEnd('2025-04')).toBe('2025-04-30');
    expect(archiveDateEnd('2025-04-10')).toBe('2025-04-10');
  });

  it('computes SHA-256 hex digests and decodes Base64 cleanly', async () => {
    // Known SHA-256 of "abc"
    expect(await sha256Hex(encodeUtf8('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(new TextDecoder().decode(decodeBase64('SGVsbG8gVGlkZXRyYWNlIQ=='))).toBe('Hello Tidetrace!');
    expect(() => decodeBase64('abc')).toThrow();
  });

  it('accepts server-serialized null optional fields (Pydantic compatibility)', () => {
    const doc = createEmptyArchive('服务端同步档案');
    doc.meta.personCategories = null;
    doc.meta.personCategoryColors = null;
    doc.meta.self = null;
    const beat = createBeat('记录');
    beat.onTimeline = null;
    doc.beats.push(beat);
    expect(validateArchive(doc).fixes).toEqual([]);
  });

  it('enforces media preview invariants and rejects unknown fields or duplicate IDs', () => {
    const doc = createEmptyArchive('校验');
    const beat = createBeat('瞬间');
    // Photo must have preview + previewType
    beat.media.push(createMediaRef('a.jpg', 'photo', VALID_HASH_A));
    doc.beats.push(beat);
    expect(() => validateArchive(doc)).toThrow('媒体与展示副本不匹配');

    // Photo with preview + previewType passes
    beat.media = [createMediaRef('a.jpg', 'photo', VALID_HASH_A, VALID_HASH_B, 'image/webp')];
    expect(validateArchive(doc).fixes).toEqual([]);

    // Attachment must NOT have preview
    beat.media = [createMediaRef('doc.pdf', 'attachment', VALID_HASH_A, VALID_HASH_B, 'image/webp')];
    expect(() => validateArchive(doc)).toThrow('媒体与展示副本不匹配');

    // Video may omit OR provide poster preview
    beat.media = [createMediaRef('clip.mp4', 'video', VALID_HASH_A)];
    expect(validateArchive(doc).fixes).toEqual([]);
    beat.media = [createMediaRef('clip.mp4', 'video', VALID_HASH_A, VALID_HASH_B, 'image/png')];
    expect(validateArchive(doc).fixes).toEqual([]);

    // Duplicate IDs across acts and beats rejected
    const act = createAct('冲突幕');
    act.id = beat.id;
    doc.acts.push(act);
    expect(() => validateArchive(doc)).toThrow('记录 ID 缺失或重复');

    // Unknown property rejected
    const dirty = createEmptyArchive('脏字段') as unknown as Record<string, unknown>;
    dirty.unexpected = true;
    expect(() => validateArchive(dirty)).toThrow('档案字段无效');
  });

  it('repairs broken referential integrity only when repair: true', () => {
    const doc = createEmptyArchive('修复测试');
    const act = createAct('有效幕');
    const person = createPerson('周舟');
    const orphanScene = createScene('missing-act-id', '孤儿场');
    const beat = createBeat('瞬间', 'missing-act-id', orphanScene.id);
    beat.people = [person.id, person.id, 'missing-person-id'];

    doc.acts.push(act);
    doc.persons.push(person);
    doc.scenes.push(orphanScene);
    doc.beats.push(beat);

    expect(() => validateArchive(doc)).toThrow('移除没有有效归属的场');

    const { data, fixes } = validateArchive(doc, { repair: true });
    expect(fixes.length).toBe(4);
    expect(data.scenes).toEqual([]);
    expect(data.beats[0]?.actId).toBeNull();
    expect(data.beats[0]?.sceneId).toBeNull();
    expect(data.beats[0]?.people).toEqual([person.id]);
    expect(validateArchive(data).fixes).toEqual([]);
  });

  it('rejects reversed act or scene date ranges', () => {
    const doc = createEmptyArchive('日期颠倒');
    const act = createAct('坏幕');
    act.start = '2020-05';
    act.end = '2019-12';
    doc.acts.push(act);
    expect(() => validateArchive(doc)).toThrow('开始日期晚于结束日期');
  });
});
