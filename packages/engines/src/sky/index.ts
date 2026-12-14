export {
  DEFAULT_PLATE_FRAME,
  DEFAULT_PLATE_HIDE,
  SKY_HIDEABLE_LAYERS,
  SKY_HORIZON_MAX,
  SKY_HORIZON_MIN,
  SKY_HORIZON_STOPS,
  SKY_PALETTES,
  SKY_ROUTE_T,
  computeDuskTarget,
  isTimelineSkyRoute,
  normalizeSkyTheme,
  resolveRouteSkyTime,
} from './palettes.ts';
export type {
  SkyHideableLayer,
  SkyPalette,
  SkyPlateEntry,
  SkyPlateFrame,
  SkyPlatesManifest,
  SkyThemeId,
} from './palettes.ts';
export {
  bell,
  buildRidgePath,
  buildSkyGradient,
  clampSkyT,
  computeGimbalLayout,
  computeSkyFrameState,
  createSeededRng,
  easeInOutCubic,
  mix,
  smoothstep,
} from './math.ts';
export type { GimbalLayout, SkyFrameState } from './math.ts';
export { mountSkyEngine } from './controller.ts';
export type { SkyEngineController, SkyEngineOptions } from './controller.ts';
