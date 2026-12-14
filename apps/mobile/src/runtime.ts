import { assertDomain, decodeBase64, isPlainObject } from '@tidetrace/core';

export type MobilePlatform = 'ios' | 'android' | 'web';

export interface CapacitorGlobalLike {
  readonly isNativePlatform?: () => boolean;
  readonly getPlatform?: () => string;
  readonly isPluginAvailable?: (name: string) => boolean;
  readonly Plugins?: Readonly<Record<string, unknown>>;
}

export interface MobileRuntimeInfo {
  readonly isNative: boolean;
  readonly platform: MobilePlatform;
  hasPlugin(name: string): boolean;
  getPlugin<T>(name: string): T | null;
}

const FORBIDDEN_PLUGIN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
// Exact multiple of 3 (8192 triplets) so intermediate flushes never emit '=' padding.
const BASE64_FLUSH_BYTES = 24_576;
const DATA_URI_BASE64_RE = /^data:[^;,]+(?:;[^;,]+)*;base64,/i;

function isSafePluginName(name: string): boolean {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.trim() === name &&
    !FORBIDDEN_PLUGIN_KEYS.has(name)
  );
}

function readCapacitorGlobal(globalObj: unknown): CapacitorGlobalLike | null {
  if (globalObj === null || typeof globalObj !== 'object') return null;
  const candidate = (globalObj as { readonly Capacitor?: unknown }).Capacitor;
  if (!isPlainObject(candidate)) return null;
  return candidate as CapacitorGlobalLike;
}

function getOwnPlugin(plugins: Readonly<Record<string, unknown>> | undefined, name: string): unknown {
  if (!isPlainObject(plugins)) return null;
  if (!Object.prototype.hasOwnProperty.call(plugins, name)) return null;
  const plugin = plugins[name];
  return plugin == null ? null : plugin;
}

export function detectMobileRuntime(globalObj: unknown = globalThis): MobileRuntimeInfo {
  const cap = readCapacitorGlobal(globalObj);
  const rawPlatform = typeof cap?.getPlatform === 'function' ? cap.getPlatform() : '';
  const normalized = typeof rawPlatform === 'string' ? rawPlatform.trim().toLowerCase() : '';
  const platform: MobilePlatform =
    normalized === 'ios' || normalized === 'android' ? normalized : 'web';
  const isNative =
    typeof cap?.isNativePlatform === 'function'
      ? Boolean(cap.isNativePlatform())
      : platform !== 'web';

  const hasPlugin = (name: string): boolean => {
    if (!cap || !isSafePluginName(name)) return false;
    if (typeof cap.isPluginAvailable === 'function') {
      return Boolean(cap.isPluginAvailable(name));
    }
    return getOwnPlugin(cap.Plugins, name) !== null;
  };

  const getPlugin = <T>(name: string): T | null => {
    if (!cap || !isSafePluginName(name)) return null;
    if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable(name)) {
      return null;
    }
    const found = getOwnPlugin(cap.Plugins, name);
    return found === null ? null : (found as T);
  };

  return { isNative, platform, hasPlugin, getPlugin };
}

/**
 * Pure 3-byte-aligned Base64 encoder without Buffer/btoa dependencies.
 */
export function encodeBase64(bytes: Uint8Array): string {
  const len = bytes.byteLength;
  if (len === 0) return '';

  const chunks: string[] = [];
  for (let offset = 0; offset < len; offset += BASE64_FLUSH_BYTES) {
    const end = Math.min(offset + BASE64_FLUSH_BYTES, len);
    const fullEnd = end - ((end - offset) % 3);
    let chunk = '';
    let i = offset;

    for (; i < fullEnd; i += 3) {
      const b0 = bytes[i]!;
      const b1 = bytes[i + 1]!;
      const b2 = bytes[i + 2]!;
      const triple = (b0 << 16) | (b1 << 8) | b2;
      chunk +=
        BASE64_ALPHABET[(triple >>> 18) & 0x3f]! +
        BASE64_ALPHABET[(triple >>> 12) & 0x3f]! +
        BASE64_ALPHABET[(triple >>> 6) & 0x3f]! +
        BASE64_ALPHABET[triple & 0x3f]!;
    }

    const rem = end - i;
    if (rem === 1) {
      const b0 = bytes[i]!;
      chunk +=
        BASE64_ALPHABET[(b0 >>> 2) & 0x3f]! +
        BASE64_ALPHABET[(b0 & 0x03) << 4]! +
        '==';
    } else if (rem === 2) {
      const b0 = bytes[i]!;
      const b1 = bytes[i + 1]!;
      chunk +=
        BASE64_ALPHABET[(b0 >>> 2) & 0x3f]! +
        BASE64_ALPHABET[((b0 & 0x03) << 4) | (b1 >>> 4)]! +
        BASE64_ALPHABET[(b1 & 0x0f) << 2]! +
        '=';
    }

    chunks.push(chunk);
  }

  return chunks.join('');
}

export function decodeBase64Payload(raw: string): Uint8Array {
  assertDomain(typeof raw === 'string', 'Base64 载荷必须为字符串');
  const trimmed = raw.trim();
  if (trimmed.length === 0) return new Uint8Array(0);
  const stripped = trimmed.replace(DATA_URI_BASE64_RE, '').trim();
  if (stripped.length === 0) return new Uint8Array(0);
  return decodeBase64(stripped);
}
