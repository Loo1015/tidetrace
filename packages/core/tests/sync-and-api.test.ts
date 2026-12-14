import { describe, expect, it } from 'vitest';
import {
  InMemoryArchiveStore,
  OptimisticConflictError,
  buildByokDraftRequest,
  createBeat,
  createEmptyArchive,
  createId,
  createMediaRef,
  encodeUtf8,
  parseByokDraftContent,
  prepareGeneration,
  requestByokDraft,
  sha256Hex,
  validateByokAgentConfig,
  validateGeneration,
  verifyArchiveMedia,
} from '../src/index.ts';

describe('@tidetrace/core sync contracts & generation records', () => {
  it('prepares and validates chained generation records and verifies media blobs', async () => {
    const doc = createEmptyArchive('版本链');
    const raw = encodeUtf8('hello-media');
    const hash = await sha256Hex(raw);
    const beat = createBeat('第一条');
    beat.media.push(createMediaRef('a.txt', 'attachment', hash));
    doc.beats.push(beat);

    const gen1 = prepareGeneration(null, doc, { id: createId(), action: 'init' });
    expect(gen1.seq).toBe(1);
    expect(gen1.parent).toBeNull();
    expect(gen1.slotId).toBe(gen1.id);
    expect(gen1.archive.rev).toBe(1);

    const checked1 = validateGeneration(gen1, gen1.id);
    expect(checked1.fixes).toEqual([]);

    // Same slot update preserves slotId & previous
    const gen2 = prepareGeneration(gen1, gen1.archive, { id: createId(), action: 'edit' });
    expect(gen2.seq).toBe(2);
    expect(gen2.parent).toBe(gen1.id);
    expect(gen2.slotId).toBe(gen1.slotId);
    expect(gen2.previous).toBeNull();

    // New slot sets new slotId & previous -> gen2.id
    const gen3 = prepareGeneration(gen2, gen2.archive, {
      id: createId(),
      action: 'checkpoint',
      newSlot: true,
    });
    expect(gen3.slotId).toBe(gen3.id);
    expect(gen3.previous).toBe(gen2.id);

    await expect(verifyArchiveMedia(gen3.archive, async () => raw)).resolves.toBeUndefined();
    await expect(verifyArchiveMedia(gen3.archive, async () => encodeUtf8('tampered'))).rejects.toThrow(
      '媒体缺失或损坏',
    );
  });

  it('enforces optimistic locking, media SHA-256 verification, and idempotent beat append in InMemoryArchiveStore', async () => {
    const store = new InMemoryArchiveStore();
    expect(await store.loadArchive()).toBeNull();

    const initial = createEmptyArchive('内存存储');
    const snap1 = await store.saveArchive(initial, 0);
    expect(snap1.version).toBe(1);
    expect(snap1.archive.rev).toBe(1);

    // Stale expectedVersion raises OptimisticConflictError
    await expect(store.saveArchive(initial, 0)).rejects.toBeInstanceOf(OptimisticConflictError);

    // Atomic beat append with idempotency key
    const beat = createBeat('手机快记一笔', null, null, 'quick');
    const snap2 = await store.appendBeat(beat, 'op-001');
    expect(snap2.version).toBe(2);
    expect(snap2.archive.beats).toHaveLength(1);

    // Repeating same clientOpId is idempotent (no duplicate beat, same version)
    const snap2Dup = await store.appendBeat(beat, 'op-001');
    expect(snap2Dup.version).toBe(2);
    expect(snap2Dup.archive.beats).toHaveLength(1);

    // Media put/has/get with hash validation
    const bytes = encodeUtf8('media-content');
    const hash = await sha256Hex(bytes);
    expect(await store.hasMedia(hash)).toBe(false);
    await store.putMedia(hash, bytes, 'text/plain');
    expect(await store.hasMedia(hash)).toBe(true);
    expect(await store.getMediaBytes(hash)).toEqual(bytes);
    await expect(store.putMedia(hash, encodeUtf8('wrong'), 'text/plain')).rejects.toThrow('SHA-256');
  });
});

describe('@tidetrace/core BYOK agent helper', () => {
  it('validates HTTPS endpoint constraints and redacts secret keys in parsed drafts', async () => {
    expect(() => validateByokAgentConfig('http://api.example.com/v1/chat/completions', 'gpt', 'sk-1')).toThrow();
    expect(() => validateByokAgentConfig('https://api.example.com/v1/other', 'gpt', 'sk-1')).toThrow();
    expect(() => validateByokAgentConfig('https://user:pass@api.example.com/v1/chat/completions', 'gpt', 'sk-1')).toThrow();

    const cfg = validateByokAgentConfig('https://api.example.com/v1/chat/completions', 'gpt-4o-mini', 'sk-secret-999');
    expect(buildByokDraftRequest(cfg.model, '今天下雨').stream).toBe(false);

    const parsed = parseByokDraftContent(
      JSON.stringify({
        title: '关于 sk-secret-999 的雨天',
        happened: '傍晚走过梧桐街，意外提到 sk-secret-999',
        inferences: ['1', '2', '3', '4', '5', '6-dropped'],
      }),
      cfg.key,
    );
    expect(parsed.title).toBe('关于 ［密钥已移除］ 的雨天');
    expect(parsed.happened).not.toContain('sk-secret-999');
    expect(parsed.inferences).toHaveLength(5);

    const fetched = await requestByokDraft(cfg, '原话', async () => ({
      ok: true,
      async json() {
        return {
          choices: [{ message: { content: JSON.stringify({ title: '雨天', happened: '走过老街', inferences: [] }) } }],
        };
      },
    }));
    expect(fetched.title).toBe('雨天');
  });
});
