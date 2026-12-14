/**
 * @tidetrace/mobile — Capacitor 原生壳层适配器与运行时契约入口。
 */
export const MOBILE_SHELL_STATUS = 'adapters-ready' as const;

export { decodeBase64Payload, detectMobileRuntime, encodeBase64 } from './runtime.ts';
export type { CapacitorGlobalLike, MobilePlatform, MobileRuntimeInfo } from './runtime.ts';

export {
  createCapacitorFilesystemDriver,
  createMemoryNativeFsDriver,
  isNotFoundError,
  resolveSafeRelativePath,
} from './native-fs.ts';
export type {
  CapacitorFileInfoLike,
  CapacitorFilesystemDriverOptions,
  CapacitorFilesystemPluginLike,
  NativeFileStat,
  NativeFilesystemDriver,
} from './native-fs.ts';

export { NativeStore } from './native-store.ts';
export type {
  NativeAppendBeatOptions,
  NativeArchiveSnapshot,
  NativeCommitOptions,
  NativeGenerationSummary,
  NativeStoreOpenOptions,
} from './native-store.ts';

export {
  DEFAULT_MAX_BITRATE_KBPS,
  DEFAULT_PHOTO_MAX_EDGE,
  DEFAULT_PHOTO_QUALITY,
  DEFAULT_VIDEO_POSTER_MAX_EDGE,
  DEFAULT_VIDEO_POSTER_TIME_SEC,
  HARD_MAX_BITRATE_KBPS,
  HARD_MAX_SHORT_EDGE,
  MIN_BITRATE_KBPS,
  MIN_SHORT_EDGE,
  NativeMediaTranscoder,
  createCapacitorMediaPluginDriver,
} from './native-media-transcoder.ts';
export type {
  NativeMediaPluginDriver,
  NativeMediaTranscoderOptions,
  NativePhotoPreviewRequest,
  NativePhotoPreviewResponse,
  NativeVideoPosterRequest,
  NativeVideoPosterResponse,
  NativeVideoTranscodeRequest,
  NativeVideoTranscodeResponse,
  TranscodedVideoResult,
  VideoCodec,
  VideoTranscodeOptions,
} from './native-media-transcoder.ts';

export {
  NativePhotoPicker,
  classifyMobileMediaKind,
  createCapacitorPhotoPickerDriver,
} from './native-photo-picker.ts';
export type {
  NativePickedAsset,
  NativePhotoPickerDriver,
  NativeSharePayload,
  NormalizedSharePayload,
  PhotoPermissionState,
  PickMediaOptions,
  PickMediaResult,
  PickedMediaWithExif,
} from './native-photo-picker.ts';

export {
  MobileNavigationStack,
  bindCapacitorBackButton,
  bindWindowPopState,
} from './back-stack.ts';
export type {
  CapacitorAppPluginLike,
  CapacitorBackButtonEvent,
  CapacitorPluginListenerHandle,
  MobileNavLayer,
  MobileNavPeek,
  PopStateTargetLike,
} from './back-stack.ts';
