export interface TrailParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  ph: number;
}

export function createStardustSprite(themeId: 'a' | 'b' | 'c' | 'd'): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const ctx = sprite.getContext('2d');
  if (ctx) {
    const rgb = themeId === 'c' ? '200,224,255' : '255,220,147';
    const rg = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,250,235,1)');
    rg.addColorStop(0.25, `rgba(${rgb},.78)`);
    rg.addColorStop(0.6, `rgba(${rgb},.24)`);
    rg.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 32, 32);
  }
  return sprite;
}

export function renderWaveAxis(
  ctx: CanvasRenderingContext2D,
  width: number,
  waveInk: string,
  waveGlow: string,
  waveSpark: string,
  elapsedSec: number,
  still: boolean,
  lineY: (x: number) => number,
): void {
  ctx.beginPath();
  ctx.moveTo(0, lineY(0));
  for (let x = 4; x <= width + 4; x += 4) ctx.lineTo(x, lineY(x));
  ctx.strokeStyle = waveGlow;
  ctx.globalAlpha = 0.17;
  ctx.lineWidth = 15;
  ctx.stroke();
  ctx.strokeStyle = waveInk;
  ctx.globalAlpha = 0.38;
  ctx.lineWidth = 6.8;
  ctx.stroke();
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 2.05;
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (!still && waveSpark) {
    const x = ((elapsedSec * 115) % (width + 440)) - 220;
    ctx.strokeStyle = waveSpark;
    ctx.fillStyle = waveSpark;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.moveTo(x - 36, lineY(x - 36));
    for (let px = x - 30; px <= x - 12; px += 6) ctx.lineTo(px, lineY(px));
    ctx.stroke();
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.moveTo(x - 14, lineY(x - 14));
    for (let px = x - 10; px <= x; px += 5) ctx.lineTo(px, lineY(px));
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(x, lineY(x), 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export function pushPluckSparks(
  particles: TrailParticle[],
  x: number,
  y: number,
  dir: 1 | -1,
): void {
  for (let k = 0; k < 5; k++) {
    if (particles.length >= 110) particles.shift();
    const max = 0.9 + Math.random() * 0.9;
    particles.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 6,
      r: 2.8 + Math.random() * 3.8,
      vx: (Math.random() - 0.5) * 44,
      vy: -dir * (18 + Math.random() * 34) + (Math.random() - 0.5) * 16,
      life: max,
      max,
      ph: Math.random() * 6.283,
    });
  }
}

export function pushCursorStardust(particles: TrailParticle[], x: number, y: number): void {
  for (let k = 0; k < 2; k++) {
    if (particles.length >= 110) particles.shift();
    const max = 1.5 + Math.random() * 1.3;
    particles.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      r: 2.6 + Math.random() * 4.4,
      vx: (Math.random() - 0.5) * 14,
      vy: 12 + Math.random() * 20,
      life: max,
      max,
      ph: Math.random() * 6.283,
    });
  }
}

export function stepAndDrawStardust(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  particles: TrailParticle[],
  dt: number,
  elapsedSec: number,
): void {
  if (!particles.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]!;
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y -= p.vy * dt;
    const lifeRatio = p.life / p.max;
    const sparkle = 0.72 + 0.28 * Math.sin(elapsedSec * 7 + p.ph);
    const sz = p.r * (1.2 + (1 - lifeRatio) * 0.5) * sparkle;
    ctx.globalAlpha = Math.min(1, lifeRatio * lifeRatio * 1.15 * sparkle);
    ctx.drawImage(sprite, p.x - sz, p.y - sz, sz * 2, sz * 2);
  }
  ctx.restore();
}
