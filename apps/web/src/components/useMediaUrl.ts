import { useEffect, useState } from 'react';
import { useArchiveStore } from '../stores/archive-store';

interface ResolvedEntry {
  readonly key: string;
  readonly url: string | null;
}

/**
 * 解析内容寻址媒体 Object URL（B5.1）：
 * - 订阅 `mediaEpoch`，确保切档/恢复版本/重新导入后立即重新拉取；
 * - 只要 `sha256` 变空或切换，立即同步返回 `null`，避免 Lightbox 切换时闪现旧图。
 */
export function useMediaUrl(
  sha256: string | null | undefined,
  mimeHint?: string,
): string | null {
  const resolveMediaUrl = useArchiveStore((s) => s.resolveMediaUrl);
  const mediaEpoch = useArchiveStore((s) => s.mediaEpoch);

  const normalizedHash = sha256 ? sha256.trim() : '';
  const requestKey = normalizedHash ? `${mediaEpoch}|${normalizedHash}|${mimeHint ?? ''}` : '';

  const [resolved, setResolved] = useState<ResolvedEntry>({ key: '', url: null });

  useEffect(() => {
    if (!normalizedHash || !requestKey) return;
    let cancelled = false;

    void resolveMediaUrl(normalizedHash, mimeHint).then((nextUrl) => {
      if (cancelled) return;
      setResolved({ key: requestKey, url: nextUrl });
    });

    return () => {
      cancelled = true;
    };
  }, [normalizedHash, requestKey, mimeHint, resolveMediaUrl, mediaEpoch]);

  if (!requestKey) return null;
  return resolved.key === requestKey ? resolved.url : null;
}
