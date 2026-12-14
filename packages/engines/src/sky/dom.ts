import { buildSkyGradient, createSeededRng } from './math.ts';
import { createRidgeSvg } from './painter.ts';
import { SKY_HORIZON_STOPS, type SkyHideableLayer, type SkyPalette } from './palettes.ts';

export interface PlateRuntime {
  layer: HTMLDivElement;
  src?: string;
  hide?: Set<SkyHideableLayer>;
  ready: number;
  started: boolean;
  fadeStart: number;
}

export interface SkyDomNodes {
  root: HTMLDivElement;
  grads: HTMLDivElement[];
  plates: PlateRuntime[];
  platesBox: HTMLDivElement;
  fullPlatesBox: HTMLDivElement;
  halo: HTMLDivElement;
  cloudCv: HTMLCanvasElement;
  clouds: HTMLDivElement;
  milkyCv: HTMLCanvasElement;
  milky: HTMLDivElement;
  starCanvases: HTMLCanvasElement[];
  stars: HTMLDivElement;
  celestialClip: HTMLDivElement;
  celestialIn: HTMLDivElement;
  venus: HTMLDivElement;
  sun: HTMLDivElement;
  sunclip: HTMLDivElement;
  flare: HTMLDivElement | null;
  moon: HTMLDivElement;
  warm: SVGSVGElement;
  cold: SVGSVGElement;
  ridges: HTMLDivElement;
  near: HTMLDivElement;
  reflection: HTMLDivElement;
  fx: HTMLCanvasElement;
  fxCtx: CanvasRenderingContext2D | null;
  safelight: HTMLDivElement;
  dawn: HTMLDivElement;
  grid: HTMLDivElement;
  glow: HTMLDivElement;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function buildSkyDom(palette: SkyPalette): SkyDomNodes {
  const root = el('div', 'll-sky');
  root.style.setProperty('--safe', palette.safelight);
  root.style.setProperty('--dawn', palette.dawn);
  root.style.setProperty('--reflection', `rgba(${palette.glitter},.24)`);

  const grads = palette.grads.map((colors, i) => {
    const layer = el('div', 'g');
    layer.style.backgroundImage = buildSkyGradient(colors, SKY_HORIZON_STOPS[i] ?? 58);
    return layer;
  });

  const plates: PlateRuntime[] = SKY_HORIZON_STOPS.map(() => ({
    layer: el('div', 'plate'),
    ready: 0,
    started: false,
    fadeStart: 0,
  }));
  const platesBox = el('div', 'plates');
  platesBox.append(...plates.map((p) => p.layer));
  const fullPlatesBox = el('div', 'plates-full');

  const halo = el('div', 'halo');
  halo.style.backgroundImage = `radial-gradient(ellipse at center, ${palette.halo} 0%, rgba(255,180,110,.16) 22%, transparent 55%)`;

  const cloudCv = el('canvas');
  const clouds = el('div', 'clouds');
  clouds.append(cloudCv);

  const milkyCv = el('canvas');
  const milkyIn = el('div', 'milky-in');
  milkyIn.append(milkyCv);
  const milky = el('div', 'milky');
  milky.append(milkyIn);

  const starCanvases = [1, 2, 3].map((idx) => el('canvas', `st st${idx}`));
  const sparks = Array.from({ length: 7 }, (_, i) => {
    const spark = el('i', 'spark');
    const rand = createSeededRng(500 + i);
    spark.style.left = `${6 + rand() * 88}%`;
    spark.style.top = `${4 + rand() * 64}%`;
    spark.style.animationDelay = `${-rand() * 5}s`;
    return spark;
  });
  const stars = el('div', 'stars');
  stars.append(...starCanvases, ...sparks);

  const celestialIn = el('div', 'celestial-in');
  celestialIn.append(milky, stars);
  const celestialClip = el('div', 'celestial-clip');
  celestialClip.append(celestialIn);

  const venus = el('div', 'venus-wrap');
  venus.append(el('i', 'venus'));

  const sun = el('div', 'sun');
  sun.style.backgroundImage = `radial-gradient(circle at 50% 42%, ${palette.sun[0]} 0%, ${palette.sun[1]} 52%, ${palette.sun[2]} 100%)`;
  sun.style.setProperty('--sun-shadow', `0 0 40px ${palette.sun[1]}aa, 0 0 120px ${palette.sun[2]}55`);
  const sunclip = el('div', 'sunclip');
  sunclip.append(sun);

  const flare = palette.flare ? el('div', 'flare') : null;
  const moon = el('div', 'moon');
  moon.style.setProperty('--moon-shadow', `inset -13px 7px 0 0 ${palette.moon}, -4px 2px 26px -6px ${palette.moon}aa`);

  const warm = createRidgeSvg(400, [
    [31, 170, 95, 7, palette.ridgeWarm[0]],
    [37, 300, 55, 6, palette.ridgeWarm[1]],
  ]);
  const cold = createRidgeSvg(400, [
    [31, 170, 95, 7, palette.ridgeCold[0]],
    [37, 300, 55, 6, palette.ridgeCold[1]],
  ]);
  const ridges = el('div', 'ridges');
  ridges.append(warm, cold);

  const near = el('div', 'near-wrap');
  near.append(createRidgeSvg(300, [[97, 150, 40, 4, palette.near]]));

  const reflection = el('div', 'reflection');
  const fx = el('canvas', 'fx');
  const fxCtx = fx.getContext('2d');
  const safelight = el('div', 'safelight');
  const dawn = el('div', 'dawn');
  const grid = el('div', 'grid');
  const glow = el('div', 'pointer-glow');

  root.append(
    ...grads,
    platesBox,
    fullPlatesBox,
    halo,
    grid,
    celestialClip,
    venus,
    clouds,
    sunclip,
    ...(flare ? [flare] : []),
    moon,
    ridges,
    reflection,
    near,
    safelight,
    dawn,
    fx,
    glow,
    el('div', 'vig'),
  );

  return {
    root,
    grads,
    plates,
    platesBox,
    fullPlatesBox,
    halo,
    cloudCv,
    clouds,
    milkyCv,
    milky,
    starCanvases,
    stars,
    celestialClip,
    celestialIn,
    venus,
    sun,
    sunclip,
    flare,
    moon,
    warm,
    cold,
    ridges,
    near,
    reflection,
    fx,
    fxCtx,
    safelight,
    dawn,
    grid,
    glow,
  };
}
