import type { MediaRef } from '@tidetrace/core';
import { inferMediaMime } from '../lib/archive-helpers';
import { useMediaUrl } from './useMediaUrl';

export interface MediaImageProps {
  readonly media: MediaRef | null | undefined;
  readonly alt: string;
  readonly className?: string;
  readonly eager?: boolean;
  readonly onLoadDimensions?: (width: number, height: number) => void;
}

/**
 * 统一相纸/缩略图影像渲染组件（B5.3 & Improvement 4）：
 * - 视频仅解析 `media.preview` 封面帧，绝不将视频原始字节传给 `<img>`；
 * - 外层自带 `overflow: hidden` 容器，确保隐私隐匿 `scale(1.04)` 模糊不溢出边框。
 */
export function MediaImage({
  media,
  alt,
  className,
  eager = false,
  onLoadDimensions,
}: MediaImageProps) {
  const isVideo = media?.kind === 'video';
  const isPhoto = media?.kind === 'photo';

  const sha256 = isVideo
    ? media.preview || null
    : isPhoto
      ? media.preview || media.original || null
      : null;

  const mimeHint =
    media && sha256
      ? inferMediaMime(media, isVideo || media.preview ? 'preview' : 'original')
      : undefined;

  const src = useMediaUrl(sha256, mimeHint);
  const frameClass = className ? `media-frame ${className}` : 'media-frame';

  if (isVideo && !media.preview) {
    return (
      <div className={`${frameClass} media-video-empty`} data-private-media="true">
        <span className="media-video-badge" aria-label="视频">
          <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
            <path d="M8 5.5v13l10.5-6.5z" />
          </svg>
        </span>
      </div>
    );
  }

  return (
    <div className={frameClass}>
      {src ? (
        <img
          src={src}
          alt={alt}
          className="photo"
          data-private-media="true"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              onLoadDimensions?.(naturalWidth, naturalHeight);
            }
          }}
        />
      ) : (
        <div className="photo-placeholder" aria-hidden="true" />
      )}
      {isVideo ? (
        <span className="media-video-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor">
            <path d="M8 5.5v13l10.5-6.5z" />
          </svg>
        </span>
      ) : null}
    </div>
  );
}
