export type SkyThemeId = 'a' | 'b' | 'c' | 'd';

export type SkyHideableLayer =
  | 'grads'
  | 'halo'
  | 'clouds'
  | 'sun'
  | 'ridges'
  | 'near'
  | 'milky'
  | 'stars';

export interface SkyPalette {
  readonly grads: readonly (readonly string[])[];
  readonly sun: readonly [string, string, string];
  readonly halo: string;
  readonly ridgeWarm: readonly [string, string];
  readonly ridgeCold: readonly [string, string];
  readonly near: string;
  readonly cloud: readonly [string, string];
  readonly stars: readonly string[];
  readonly starDensity: number;
  readonly nebula: readonly string[];
  readonly dust: string;
  readonly glitter: string;
  readonly safelight: string;
  readonly dawn: string;
  readonly moon: string;
  readonly flare?: boolean;
  readonly grid?: boolean;
}

export interface SkyPlateFrame {
  readonly w: number;
  readonly h: number;
  readonly horizon: number;
  readonly sunX: number;
}

export interface SkyPlateEntry {
  readonly src: string;
  readonly full?: boolean;
  readonly hide?: readonly SkyHideableLayer[];
}

export interface SkyPlatesManifest {
  readonly version: 1;
  readonly frame?: Partial<SkyPlateFrame>;
  readonly a?: readonly (SkyPlateEntry | null)[];
  readonly b?: readonly (SkyPlateEntry | null)[];
  readonly c?: readonly (SkyPlateEntry | null)[];
  readonly d?: readonly (SkyPlateEntry | null)[];
}

export const SKY_HIDEABLE_LAYERS: readonly SkyHideableLayer[] = [
  'grads',
  'halo',
  'clouds',
  'sun',
  'ridges',
  'near',
  'milky',
  'stars',
];

// 地平线曲线（0 晚霞 -> 1 余晖 -> 2 蓝调 -> 3 银河星图推至 100% 纯夜空 -> 4 暗房 -> 5 黎明）
export const SKY_HORIZON_STOPS: readonly number[] = [58, 71, 89, 100, 85, 72];
export const SKY_HORIZON_MAX = Math.max(...SKY_HORIZON_STOPS);
export const SKY_HORIZON_MIN = Math.min(...SKY_HORIZON_STOPS);

export const DEFAULT_PLATE_FRAME: SkyPlateFrame = Object.freeze({
  w: 2048,
  h: 1728,
  horizon: 0.648,
  sunX: 0.68,
});

export const DEFAULT_PLATE_HIDE: readonly (readonly SkyHideableLayer[])[] = Object.freeze([
  ['grads', 'clouds'],
  ['grads', 'clouds'],
  ['grads', 'clouds'],
  ['grads', 'milky'],
  ['grads'],
  ['grads'],
]);

export const SKY_ROUTE_T: Readonly<Record<string, number>> = Object.freeze({
  '': 0,
  timeline: 0,
  act: 0.6,
  desk: 1,
  people: 2,
  person: 2.18,
  starmap: 3,
  memorial: 4,
  archive: 5,
  draft: 5,
  rescue: 5,
});

const PALETTE_A: SkyPalette = {
  grads: [
    ['#241838', '#4a2d50', '#8e4a63', '#d9746a', '#f6a36d', '#ffd08a', '#b8696b', '#7a4a62', '#34213c'],
    ['#1d1634', '#36275a', '#6d3f72', '#b65a78', '#e98a7c', '#f7b48a', '#6e4364', '#4a2f50', '#2c1d38'],
    ['#0f1736', '#1c2a5a', '#334a85', '#6b6aa0', '#c88a8c', '#eaa88a', '#26284e', '#1b1a3a', '#121027'],
    ['#07081a', '#0d0e2c', '#171840', '#251f50', '#2f2658', '#3a2c5e', '#2e2554', '#161131', '#0a0716'],
    ['#08060f', '#0f0a1a', '#170f24', '#1f1428', '#271627', '#2c1828', '#1a0e18', '#120a12', '#0b060a'],
    ['#060814', '#0a0f24', '#121a38', '#1c2648', '#2c3456', '#5a4a5e', '#17142a', '#0f0c1c', '#0a0814'],
  ],
  sun: ['#fff4d8', '#ffd48e', '#ff9e66'],
  halo: 'rgba(255,196,120,.55)',
  ridgeWarm: ['rgba(125,72,104,.78)', '#5b3655'],
  ridgeCold: ['rgba(38,38,78,.85)', '#181633'],
  near: '#120b1a',
  cloud: ['rgba(255,170,150,', 'rgba(255,205,150,'],
  stars: ['#fff3e0', '#ffe2c0', '#dfe6ff'],
  starDensity: 1,
  nebula: ['rgba(190,120,200,', 'rgba(255,170,150,', 'rgba(120,120,220,', 'rgba(255,220,200,'],
  dust: '255,214,150',
  glitter: '255,214,160',
  safelight: 'rgba(200,60,50,.5)',
  dawn: 'rgba(255,170,120,.4)',
  moon: '#fff3dc',
};

const PALETTE_B: SkyPalette = {
  grads: [
    ['#160f22', '#2e1a3a', '#6a2f48', '#c2503f', '#f08a3c', '#ffc26a', '#8a4436', '#4a2630', '#1e1218'],
    ['#120d22', '#2a1c44', '#5c2c58', '#b0475a', '#e9775a', '#f5a26a', '#46253a', '#2a1828', '#120a12'],
    ['#0a1424', '#12284a', '#1f4a72', '#4f6f90', '#c98a6e', '#f0a070', '#15203a', '#0f1628', '#080b14'],
    ['#05060f', '#090b1c', '#10132c', '#181c3c', '#1f2346', '#2a2e52', '#20244a', '#0f0f22', '#06050c'],
    ['#060406', '#0c070a', '#140a0e', '#1c0d10', '#261012', '#2e1214', '#160909', '#0c0505', '#070303'],
    ['#04060c', '#080d1a', '#0e182c', '#16243c', '#22344c', '#455458', '#10141e', '#090b12', '#05060a'],
  ],
  sun: ['#fff1cc', '#ffbe5c', '#ff7a3a'],
  halo: 'rgba(255,150,70,.6)',
  ridgeWarm: ['rgba(110,46,52,.85)', '#33161f'],
  ridgeCold: ['rgba(22,32,56,.9)', '#0a0e1c'],
  near: '#060407',
  cloud: ['rgba(255,130,90,', 'rgba(255,190,110,'],
  stars: ['#fff6e6', '#ffd9a8', '#cfe0ff'],
  starDensity: 0.85,
  nebula: ['rgba(255,140,90,', 'rgba(120,150,220,', 'rgba(255,200,140,', 'rgba(90,120,180,'],
  dust: '255,186,110',
  glitter: '255,190,120',
  safelight: 'rgba(230,50,40,.6)',
  dawn: 'rgba(120,200,220,.3)',
  moon: '#f3ecdf',
  flare: true,
};

const PALETTE_C: SkyPalette = {
  grads: [
    ['#1a1640', '#3a2a66', '#7a4a86', '#d0708e', '#f7a08e', '#ffd2a6', '#8a5e86', '#54407a', '#1a1638'],
    ['#141236', '#2a2560', '#54408a', '#9a5a96', '#e08a98', '#f5b2a0', '#45386e', '#2c2450', '#171433'],
    ['#0a1232', '#13245a', '#24418a', '#4f6cb0', '#a08ab8', '#e0b0b0', '#1b2350', '#121838', '#0a0d24'],
    ['#04051a', '#080b28', '#0f1440', '#161d52', '#1c245e', '#262e6a', '#1e2660', '#0f1434', '#050616'],
    ['#05060f', '#090a1a', '#0f1024', '#15162e', '#1b1a36', '#22203e', '#0f0e22', '#0a0a18', '#06060e'],
    ['#03050f', '#071024', '#0c1a3a', '#142a56', '#1e3a66', '#4a6a86', '#0f1a34', '#0a1226', '#060a16'],
  ],
  sun: ['#fff6ec', '#ffd2b0', '#ff9a9a'],
  halo: 'rgba(255,180,170,.5)',
  ridgeWarm: ['rgba(112,82,140,.72)', '#463270'],
  ridgeCold: ['rgba(30,40,92,.85)', '#0e1436'],
  near: '#070920',
  cloud: ['rgba(255,170,190,', 'rgba(255,210,200,'],
  stars: ['#f4f7ff', '#cfe0ff', '#ffe9f0'],
  starDensity: 1.35,
  nebula: ['rgba(130,110,255,', 'rgba(120,200,255,', 'rgba(255,150,200,', 'rgba(170,140,255,'],
  dust: '200,220,255',
  glitter: '230,220,255',
  safelight: 'rgba(120,90,220,.35)',
  dawn: 'rgba(130,200,255,.35)',
  moon: '#eef3ff',
  grid: true,
};

export const SKY_PALETTES: Readonly<Record<SkyThemeId, SkyPalette>> = {
  a: PALETTE_A,
  b: PALETTE_B,
  c: PALETTE_C,
  d: PALETTE_A,
};

export function normalizeSkyTheme(value: unknown): SkyThemeId {
  return value === 'a' || value === 'b' || value === 'c' || value === 'd' ? value : 'a';
}

export function isTimelineSkyRoute(route: string): boolean {
  return route === '' || route === 'timeline' || route === 'welcome';
}

export function resolveRouteSkyTime(route: string): number {
  if (Object.hasOwn(SKY_ROUTE_T, route)) return SKY_ROUTE_T[route] ?? 0;
  return isTimelineSkyRoute(route) ? 0 : 5;
}

/**
 * 抽屉打开时天色向最深夜空（t = 3）轻挪 0.12，增强聚焦沉浸感。
 */
export function computeDuskTarget(t: number): number {
  return t < 3 ? Math.min(3, t + 0.12) : Math.max(3, t - 0.12);
}
