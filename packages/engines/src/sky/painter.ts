import { buildRidgePath, createSeededRng } from './math.ts';
import { SKY_HORIZON_MAX, type SkyPalette } from './palettes.ts';

export interface DustParticle {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly ph: number;
  readonly r: number;
}

export interface GlitterParticle {
  readonly d: number;
  readonly x: number;
  readonly ph: number;
  readonly sp: number;
  readonly len: number;
}

export interface MeteorState {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  progress: number;
}

export interface ParticleFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  horizonPct: number;
  particleTimeMs: number;
  nowMs: number;
  dtMs: number;
  palette: SkyPalette;
  dustWeight: number;
  waterWeight: number;
  meteorWeight: number;
  threshold: number;
  dustParticles: readonly DustParticle[];
  glitterParticles: readonly GlitterParticle[];
  meteor: MeteorState | null;
  meteorAt: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createRidgeSvg(
  height: number,
  layers: ReadonlyArray<readonly [seed: number, base: number, amplitude: number, waves: number, fill: string]>,
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 1600 ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  for (const [seed, base, amplitude, waves, fill] of layers) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', buildRidgePath(seed, 1600, height, base, amplitude, waves));
    path.setAttribute('fill', fill);
    svg.append(path);
  }
  return svg;
}

export function createDustParticles(): DustParticle[] {
  return Array.from({ length: 46 }, (_, i) => {
    const rand = createSeededRng(900 + i);
    return { x: rand(), y: rand(), s: 0.3 + rand() * 0.7, ph: rand() * 6.28, r: 0.6 + rand() * 1.8 };
  });
}

export function createGlitterParticles(): GlitterParticle[] {
  return Array.from({ length: 110 }, (_, i) => {
    const rand = createSeededRng(1300 + i);
    return {
      d: rand(),
      x: rand() - 0.5,
      ph: rand() * 6.28,
      sp: 0.6 + rand() * 1.6,
      len: 0.4 + rand(),
    };
  });
}

export function paintAtmosphericParticles(
  params: ParticleFrameParams,
): { meteor: MeteorState | null; meteorAt: number } {
  const {
    ctx,
    width: w,
    height: h,
    horizonPct,
    particleTimeMs,
    nowMs,
    dtMs,
    palette,
    dustWeight,
    waterWeight,
    meteorWeight,
    threshold,
    dustParticles,
    glitterParticles,
  } = params;
  let { meteor, meteorAt } = params;
  const hz = (h * horizonPct) / 100;
  const sec = particleTimeMs / 1000;

  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';

  if (dustWeight > threshold) {
    for (const p of dustParticles) {
      const y = (((p.y - sec * 0.012 * p.s) % 1) + 1) % 1;
      const x = (p.x + Math.sin(sec * 0.4 + p.ph) * 0.012) * w;
      const a = dustWeight * (0.25 + 0.5 * (Math.sin(sec * 1.3 + p.ph) * 0.5 + 0.5)) * Math.min(1, y * 3);
      const top = y * h * 0.9;
      const grad = ctx.createRadialGradient(x, top, 0, x, top, p.r * 3.2);
      grad.addColorStop(0, `rgba(${palette.dust},${a})`);
      grad.addColorStop(1, `rgba(${palette.dust},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - p.r * 4, top - p.r * 4, p.r * 8, p.r * 8);
    }
  }

  if (waterWeight > threshold) {
    for (const p of glitterParticles) {
      const y = hz + 3 + p.d ** 1.5 * (h - hz) * 0.9;
      const spread = w * (0.03 + p.d * 0.14);
      const a = waterWeight * Math.max(0, Math.sin(sec * 2.2 * p.sp + p.ph)) ** 3 * (1 - p.d * 0.6) * 0.85;
      if (a < 0.02) continue;
      ctx.fillStyle = `rgba(${palette.glitter},${a})`;
      ctx.fillRect(w * 0.68 + p.x * 2 * spread, y, (6 + 26 * p.len) * (1 - p.d * 0.5), 1.4);
    }
  }

  if (nowMs && meteorWeight > threshold) {
    if (!meteor && nowMs >= meteorAt) {
      const rand = Math.random;
      const angle = 2.5 + rand() * 0.5;
      meteor = {
        x: w * (0.2 + rand() * 0.7),
        y: h * (0.05 + rand() * 0.25),
        dx: Math.cos(angle),
        dy: Math.sin(angle),
        length: w * (0.08 + rand() * 0.08),
        progress: 0,
      };
      meteorAt = nowMs + 4200 + rand() * 6000;
    }
    if (meteor) {
      meteor.progress += dtMs / 900;
      const k = meteor.progress;
      const travel = k * w * 0.25;
      const x = meteor.x + meteor.dx * travel;
      const y = meteor.y + meteor.dy * travel;
      const fade = Math.sin(Math.min(1, k) * Math.PI) * meteorWeight;
      const line = ctx.createLinearGradient(x - meteor.dx * meteor.length, y - meteor.dy * meteor.length, x, y);
      line.addColorStop(0, 'rgba(255,255,255,0)');
      line.addColorStop(1, `rgba(255,250,240,${0.9 * fade})`);
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - meteor.dx * meteor.length, y - meteor.dy * meteor.length);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (k >= 1) meteor = null;
    }
  } else {
    meteor = null;
  }

  return { meteor, meteorAt };
}

export function paintStarfieldLayer(
  canvas: HTMLCanvasElement,
  layerIndex: number,
  width: number,
  height: number,
  palette: SkyPalette,
): void {
  const w = (canvas.width = Math.round(width * 1.06));
  canvas.height = Math.round(height * 1.06);
  const g = canvas.getContext('2d');
  if (!g) return;
  const rand = createSeededRng(100 + layerIndex);
  const hz = height * (SKY_HORIZON_MAX / 100);
  const divisors = [2600, 5200, 16000] as const;
  const bases = [0.45, 0.7, 1.05] as const;
  const spreads = [0.35, 0.45, 0.6] as const;
  const count = Math.round(((width * height) / (divisors[layerIndex] ?? 5200)) * palette.starDensity * (SKY_HORIZON_MAX / 60));

  for (let k = 0; k < count; k++) {
    const y = rand() ** 1.35 * hz * 1.02;
    const x = rand() * w;
    const r = (bases[layerIndex] ?? 0.7) + rand() * (spreads[layerIndex] ?? 0.45);
    g.globalAlpha = (0.35 + rand() * 0.65) * (1 - (y / (hz * 1.15)) * 0.55);
    g.fillStyle = palette.stars[(rand() * palette.stars.length) | 0] ?? '#ffffff';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    if (layerIndex === 2 && rand() < 0.5) {
      const glow = g.createRadialGradient(x, y, 0, x, y, r * 5);
      glow.addColorStop(0, 'rgba(255,255,255,.35)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
    }
  }
}

export function paintMilkyWay(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  palette: SkyPalette,
  dpr: number,
): void {
  const scale = Math.min(Math.min(dpr || 1, 1.25), 1920 / Math.max(1, width));
  const w = (canvas.width = Math.max(320, Math.round(width * scale)));
  const h = (canvas.height = Math.max(240, Math.round(height * scale)));
  const g = canvas.getContext('2d');
  if (!g) return;

  const rand = createSeededRng(77);
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
  const ax = -0.1 * w;
  const ay = 0.92 * h;
  const dx = 1.2 * w;
  const dy = -0.9 * h;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const nx = -dy / len;
  const ny = dx / len;
  const band = Math.hypot(w, h) * 0.21;
  const riftAt = (s: number) => Math.sin(s * 9.5 + 0.6) * band * 0.055 + Math.cos(s * 17.2) * band * 0.022;

  const paintEllipse = (x: number, y: number, rx: number, ry: number, rot: number, inner: string, outer: string): void => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, inner);
    gr.addColorStop(1, outer);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 120; i++) {
    const s = rand();
    const off = gauss() * band * 0.56;
    const rx = band * (0.28 + rand() * 0.44);
    const color = palette.nebula[(rand() * palette.nebula.length) | 0] ?? 'rgba(190,120,200,';
    paintEllipse(ax + dx * s + nx * off, ay + dy * s + ny * off, rx, rx * (0.34 + rand() * 0.32), ang + (rand() - 0.5) * 0.35, `${color}${0.038 + rand() * 0.055})`, `${color}0)`);
  }
  for (let i = 0; i < 230; i++) {
    const s = 0.04 + rand() * 0.92;
    const off = riftAt(s) + (rand() < 0.5 ? -1 : 1) * band * (0.04 + Math.abs(gauss()) * 0.28);
    const rx = band * (0.09 + rand() * 0.24);
    const color = palette.nebula[(rand() * palette.nebula.length) | 0] ?? 'rgba(190,120,200,';
    const alpha = (0.045 + rand() * 0.075) * (0.65 + 0.65 * Math.exp(-(((s - 0.52) / 0.38) ** 2)));
    paintEllipse(ax + dx * s + nx * off, ay + dy * s + ny * off, rx, rx * (0.28 + rand() * 0.42), ang + (rand() - 0.5) * 0.45, `${color}${alpha.toFixed(3)})`, `${color}0)`);
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 110; i++) {
    const s = 0.05 + rand() * 0.9;
    const off = riftAt(s) + gauss() * band * 0.07;
    const rx = band * (0.11 + rand() * 0.22);
    paintEllipse(ax + dx * s + nx * off, ay + dy * s + ny * off, rx, rx * (0.14 + rand() * 0.16), ang + (rand() - 0.5) * 0.28, `rgba(0,0,0,${(0.06 + rand() * 0.1).toFixed(3)})`, 'rgba(0,0,0,0)');
  }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 65; i++) {
    const s = 0.08 + rand() * 0.84;
    const off = riftAt(s) + (rand() < 0.5 ? -1 : 1) * band * (0.06 + rand() * 0.15);
    const rx = band * (0.08 + rand() * 0.18);
    const color = palette.nebula[(rand() * palette.nebula.length) | 0] ?? 'rgba(190,120,200,';
    paintEllipse(ax + dx * s + nx * off, ay + dy * s + ny * off, rx, rx * (0.16 + rand() * 0.18), ang + (rand() - 0.5) * 0.22, `${color}${0.065 + rand() * 0.075})`, `${color}0)`);
  }
  const tints = ['255,248,236', '255,224,196', '224,234,255', '246,214,255'] as const;
  for (let i = 0; i < 6400; i++) {
    const s = rand();
    const off = riftAt(s) + Math.sin(s * 23) * band * 0.04 + gauss() * band * 0.38;
    const r = (0.35 + rand() * 0.55) * scale;
    const a = (0.16 + rand() * 0.52) * (0.45 + 0.65 * Math.exp(-((off / (band * 0.32)) ** 2)));
    g.fillStyle = `rgba(${tints[(rand() * tints.length) | 0]},${a.toFixed(3)})`;
    g.fillRect(ax + dx * s + nx * off, ay + dy * s + ny * off, r, r);
  }
  for (let i = 0; i < 1600; i++) {
    const s = rand();
    const off = riftAt(s) + gauss() * band * 0.3;
    g.fillStyle = `rgba(${tints[(rand() * tints.length) | 0]},${(0.32 + rand() * 0.55).toFixed(3)})`;
    g.beginPath();
    g.arc(ax + dx * s + nx * off, ay + dy * s + ny * off, (0.55 + rand() * 0.65) * scale, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 55; i++) {
    const s = 0.06 + rand() * 0.88;
    const off = riftAt(s) + gauss() * band * 0.34;
    const x = ax + dx * s + nx * off;
    const y = ay + dy * s + ny * off;
    const r = (1 + rand() * 0.65) * scale;
    const tint = tints[(rand() * tints.length) | 0] ?? '255,248,236';
    const glow = g.createRadialGradient(x, y, 0, x, y, r * 4.2);
    glow.addColorStop(0, 'rgba(255,255,255,.85)');
    glow.addColorStop(0.3, `rgba(${tint},.42)`);
    glow.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = glow;
    g.fillRect(x - r * 4.2, y - r * 4.2, r * 8.4, r * 8.4);
  }
  g.globalCompositeOperation = 'source-over';
}

export function paintClouds(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  palette: SkyPalette,
): void {
  const w = (canvas.width = Math.round(width * 0.5));
  const h = (canvas.height = Math.round(height * 0.5));
  const g = canvas.getContext('2d');
  if (!g) return;
  const rand = createSeededRng(55);
  g.filter = 'blur(3px)';
  for (let i = 0; i < 18; i++) {
    const y = h * (0.16 + rand() * 0.4);
    const x = rand() * w;
    const cw = w * (0.18 + rand() * 0.4);
    const ch = h * (0.012 + rand() * 0.03);
    const color = g.createLinearGradient(0, y - ch, 0, y + ch);
    color.addColorStop(0, 'rgba(90,50,110,.18)');
    color.addColorStop(0.7, `${palette.cloud[i % 2]}${0.28 + rand() * 0.3})`);
    color.addColorStop(1, `${palette.cloud[(i + 1) % 2]}.55)`);
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, cw / 2, ch, (rand() - 0.5) * 0.05, 0, Math.PI * 2);
    g.fill();
  }
  g.filter = 'none';
}
