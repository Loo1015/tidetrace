export const HASH_PATTERN = /^[a-f0-9]{64}$/;
export const STABLE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;
export const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const ISO_UTC_MS_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type BinaryInput = Uint8Array | ArrayBuffer | Blob;

export function createId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function cloneArchive<T>(value: T): T {
  return structuredClone(value);
}

export function assertDomain(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && ISO_UTC_MS_PATTERN.test(value) && Number.isFinite(Date.parse(value));
}

export function encodeUtf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

export function decodeUtf8(value: Uint8Array | ArrayBuffer): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(value);
}

export function encodeJson(value: unknown): Uint8Array {
  return encodeUtf8(JSON.stringify(value, null, 2) + '\n');
}

export async function toUint8Array(value: BinaryInput): Promise<Uint8Array> {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(await value.arrayBuffer());
}

export async function sha256Hex(value: BinaryInput): Promise<string> {
  const bytes = await toUint8Array(value);
  // Copy into a fresh ArrayBuffer-backed Uint8Array to satisfy strict BufferSource typing across ES2022/Node/Web.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i++) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

export function decodeBase64(encoded: string): Uint8Array {
  const clean = encoded.replace(/\s+/g, '');
  assertDomain(clean.length % 4 === 0, 'Base64 编码长度无效');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outputLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(outputLen);
  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charCodeAt(i + 2);
    const c3 = clean.charCodeAt(i + 3);
    const v0 = c0 < 128 ? (BASE64_LOOKUP[c0] ?? -1) : -1;
    const v1 = c1 < 128 ? (BASE64_LOOKUP[c1] ?? -1) : -1;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? (BASE64_LOOKUP[c2] ?? -1) : -1;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? (BASE64_LOOKUP[c3] ?? -1) : -1;
    assertDomain(v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0, 'Base64 字符无效');
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outIdx < outputLen) out[outIdx++] = (triple >>> 16) & 0xff;
    if (outIdx < outputLen) out[outIdx++] = (triple >>> 8) & 0xff;
    if (outIdx < outputLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

export function isValidArchiveDate(value: unknown): value is string {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}){0,2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return y > 0 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function archiveDateStart(value: string): string {
  return value ? (value + '-01-01').slice(0, 10) : '';
}

export function archiveDateEnd(value: string): string {
  if (!value || value.length === 10) return value;
  if (value.length === 4) return `${value}-12-31`;
  const parts = value.split('-').map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 1;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m, 0);
  return `${value}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
