import type { SkyEngineController } from '@tidetrace/engines';

let activeController: SkyEngineController | null = null;

export function attachSkyController(ctrl: SkyEngineController): void {
  activeController = ctrl;
}

export function detachSkyController(ctrl: SkyEngineController): void {
  if (activeController === ctrl) {
    activeController = null;
  }
}

export function setSkyScroll(offset: number, span: number): void {
  activeController?.setScroll(offset, span);
}

export function setSkyPointer(x?: number, y?: number): void {
  activeController?.setPointer(x, y);
}

export function setSkyParallax(x: number, y: number): void {
  activeController?.setParallax(x, y);
}
