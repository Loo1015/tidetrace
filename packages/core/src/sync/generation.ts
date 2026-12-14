import { collectMediaHashes } from '../ops/archive-ops.ts';
import type { ArchiveDocument } from '../schema/archive.ts';
import {
  type BinaryInput,
  assertDomain,
  cloneArchive,
  isPlainObject,
  isUuid,
  nowIso,
  sha256Hex,
  toUint8Array,
} from '../schema/primitives.ts';
import { validateArchive } from '../schema/validate.ts';
import type { CommitOperation, GenerationRecord } from './contract.ts';

export function prepareGeneration(
  base: GenerationRecord | null,
  archive: ArchiveDocument,
  op: CommitOperation,
): GenerationRecord {
  assertDomain(isUuid(op.id), '提交操作 ID 必须为 UUID');
  const data = cloneArchive(archive);
  validateArchive(data);
  data.rev = Math.max(base?.archive.rev ?? 0, data.rev) + 1;
  data.savedAt = nowIso();
  const newSlot = !base || op.newSlot === true;
  return {
    id: op.id,
    parent: base?.id ?? null,
    seq: (base?.seq ?? 0) + 1,
    slotId: newSlot ? op.id : op.slotId ?? base.slotId,
    previous: op.previous !== undefined ? op.previous : newSlot ? base?.id ?? null : base.previous,
    action: op.action,
    notes: op.notes ? [...op.notes] : [],
    at: data.savedAt,
    archive: data,
  };
}

export function validateGeneration(
  raw: unknown,
  expectedId: string,
): GenerationRecord & { fixes: string[] } {
  assertDomain(isPlainObject(raw), '提交记录无效');
  const rec = raw as Record<string, unknown>;
  const archiveRaw = rec.archive;
  const archiveSavedAt = isPlainObject(archiveRaw) ? archiveRaw.savedAt : undefined;
  assertDomain(
    rec.id === expectedId &&
      isUuid(rec.id) &&
      isUuid(rec.slotId) &&
      (rec.parent === null || isUuid(rec.parent)) &&
      (rec.previous === null || isUuid(rec.previous)) &&
      typeof rec.seq === 'number' &&
      Number.isSafeInteger(rec.seq) &&
      rec.seq > 0 &&
      typeof rec.action === 'string' &&
      Array.isArray(rec.notes) &&
      rec.notes.every((x) => typeof x === 'string') &&
      typeof rec.at === 'string' &&
      rec.at === archiveSavedAt,
    '提交记录无效',
  );
  const { data, fixes } = validateArchive(archiveRaw, { repair: true });
  return {
    id: rec.id as string,
    parent: rec.parent as string | null,
    seq: rec.seq as number,
    slotId: rec.slotId as string,
    previous: rec.previous as string | null,
    action: rec.action as string,
    notes: [...(rec.notes as string[])],
    at: rec.at as string,
    archive: data,
    fixes,
  };
}

export async function verifyArchiveMedia(
  archive: ArchiveDocument,
  getBytes: (hash: string) => Promise<BinaryInput | null | undefined>,
): Promise<void> {
  for (const hash of collectMediaHashes(archive)) {
    const raw = await getBytes(hash);
    assertDomain(raw != null, `媒体缺失或损坏：${hash}`);
    const bytes = await toUint8Array(raw);
    assertDomain(bytes.byteLength > 0 && (await sha256Hex(bytes)) === hash, `媒体缺失或损坏：${hash}`);
  }
}
