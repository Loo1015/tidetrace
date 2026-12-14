import type { DemoAssetLoader, PreviewMime } from '@tidetrace/core';

function resolveDefaultBaseUrl(): string {
  const meta = import.meta as { env?: { BASE_URL?: string } };
  return meta.env?.BASE_URL ?? '/';
}

function normalizeMime(contentType: string | null, relPath: string): Exclude<PreviewMime, ''> {
  const raw = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (raw === 'image/webp' || raw === 'image/png' || raw === 'image/jpeg') {
    return raw;
  }
  const lower = relPath.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

export function createWebDemoAssetLoader(baseUrl?: string): DemoAssetLoader {
  const rawBase = baseUrl ?? resolveDefaultBaseUrl();
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return async (relPath: string) => {
    const cleanRel = relPath.replace(/^\/+/, '');
    const res = await fetch(`${base}${cleanRel}`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) return null;
    return {
      bytes: new Uint8Array(buf),
      mime: normalizeMime(res.headers.get('content-type'), cleanRel),
    };
  };
}
