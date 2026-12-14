const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface GalaxyTrailOptions {
  readonly viewport: HTMLElement;
  readonly trailCanvas: HTMLCanvasElement;
  readonly edgesLayer?: HTMLElement | null;
  readonly tintRgb?: string;
  readonly isReducedMotion?: () => boolean;
  readonly onParallax?: (nx: number, ny: number) => void;
}

export interface GalaxyTrailController {
  resize(width: number, height: number, dpr?: number): void;
  reset(): void;
  destroy(): void;
}

interface CometParticle {
  x: number;
  y: number;
  life: number;
  radius: number;
  vx: number;
  vy: number;
}

/**
 * 人物星图光标星尘尾迹与夜空微视差引擎（30fps 节能节奏，预渲染光晕贴图，零 React 依赖）。
 */
export function mountGalaxyTrail(options: GalaxyTrailOptions): GalaxyTrailController {
  const {
    viewport,
    trailCanvas,
    edgesLayer = null,
    tintRgb = '255,220,165',
    isReducedMotion = () => false,
    onParallax,
  } = options;

  const g = trailCanvas.getContext('2d');
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const spriteCtx = sprite.getContext('2d');
  if (spriteCtx) {
    const rg = spriteCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,252,244,1)');
    rg.addColorStop(0.28, `rgba(${tintRgb},.72)`);
    rg.addColorStop(0.65, `rgba(${tintRgb},.2)`);
    rg.addColorStop(1, `rgba(${tintRgb},0)`);
    spriteCtx.fillStyle = rg;
    spriteCtx.fillRect(0, 0, 32, 32);
  }

  let width = 0;
  let height = 0;
  let raf = 0;
  let lastFrame: number | undefined;
  let pointer: readonly [number, number] | undefined;
  let particles: CometParticle[] = [];

  const frame = (now: number): void => {
    raf = 0;
    if (document.hidden || isReducedMotion()) return;
    const elapsed = lastFrame === undefined ? 34 : now - lastFrame;
    if (elapsed < 33) {
      schedule();
      return;
    }
    const frames = elapsed / (1000 / 60);
    lastFrame = now;

    if (pointer) {
      onParallax?.(pointer[0], pointer[1]);
      if (edgesLayer) {
        edgesLayer.style.translate = `${(-pointer[0] * 10).toFixed(1)}px ${(-pointer[1] * 10).toFixed(1)}px`;
      }
      pointer = undefined;
    }

    if (g) {
      g.clearRect(0, 0, width, height);
      g.globalCompositeOperation = 'lighter';
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life -= 0.028 * frames;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * frames;
        p.y += p.vy * frames;
        g.globalAlpha = p.life;
        g.drawImage(sprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }

    if (particles.length) schedule();
    else lastFrame = undefined;
  };

  const schedule = (): void => {
    if (!raf && !document.hidden && !isReducedMotion()) {
      raf = requestAnimationFrame(frame);
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!width || !height || event.pointerType === 'touch' || isReducedMotion() || document.hidden) return;
    const rect = viewport.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    pointer = [clamp(x / width - 0.5, -0.5, 0.5), clamp(y / height - 0.5, -0.5, 0.5)];
    if (g) {
      for (let i = 0; i < 2; i++) {
        particles.push({
          x,
          y,
          life: 0.9,
          radius: 3 * (1 + Math.random() * 2.2),
          vx: (Math.random() - 0.5) * 0.6,
          vy: (Math.random() - 0.5) * 0.6 + 0.2,
        });
      }
      if (particles.length > 90) particles.splice(0, particles.length - 90);
    }
    schedule();
  };

  const onPointerLeave = (): void => {
    pointer = undefined;
    edgesLayer?.style.removeProperty('translate');
    onParallax?.(0, 0);
  };

  const reset = (): void => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastFrame = undefined;
    particles = [];
    g?.clearRect(0, 0, width, height);
    onPointerLeave();
  };

  viewport.addEventListener('pointermove', onPointerMove);
  viewport.addEventListener('pointerleave', onPointerLeave);

  return {
    resize(nextWidth, nextHeight, dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2)) {
      reset();
      width = nextWidth;
      height = nextHeight;
      trailCanvas.width = Math.round(width * dpr);
      trailCanvas.height = Math.round(height * dpr);
      g?.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    reset,
    destroy() {
      reset();
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
