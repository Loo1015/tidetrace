export type VectorShapeTag = 'path' | 'circle' | 'rect' | 'ellipse' | 'line' | 'polygon';

export interface VectorShapeSpec {
  readonly tag?: VectorShapeTag;
  readonly attrs: Readonly<Record<string, string | number>>;
}

export interface VectorSpec {
  readonly id: VectorId;
  readonly viewBox: string;
  readonly defaultClass: string;
  readonly shapes: readonly VectorShapeSpec[];
}

export type VectorId =
  | 'washiTape'
  | 'photoCorner'
  | 'starMark'
  | 'filmSprocket'
  | 'mailbox'
  | 'waxSeal'
  | 'postmark'
  | 'flightPath'
  | 'constellationCorner'
  | 'emptyBook'
  | 'storageLocal'
  | 'storageCloud'
  | 'starDivider'
  | 'botStamp';

/**
 * 汐迹四层卡片系统（L1–L4）与天幕界面共用的纯声明式 SVG 矢量套件。
 * 零外部 URL、零原始 HTML 注入；React 与原生 DOM 宿主均可直接消费。
 */
export const TIDETRACE_VECTORS: Readonly<Record<VectorId, VectorSpec>> = {
  // ── L1 · 相纸类矢量 ──
  washiTape: {
    id: 'washiTape',
    viewBox: '0 0 80 24',
    defaultClass: 'tt-orn-tape',
    shapes: [
      {
        attrs: {
          d: 'M4 3 L76 2 L74 7 L77 12 L74 17 L76 21 L4 22 L6 17 L3 12 L6 7 Z',
          fill: 'currentColor',
          opacity: '0.68',
        },
      },
      {
        attrs: {
          d: 'M10 8 H70',
          stroke: 'currentColor',
          'stroke-width': '0.6',
          'stroke-dasharray': '3 4',
          opacity: '0.45',
        },
      },
    ],
  },
  photoCorner: {
    id: 'photoCorner',
    viewBox: '0 0 24 24',
    defaultClass: 'tt-orn-corner tl',
    shapes: [
      {
        attrs: {
          d: 'M2 18 V4 Q2 2 4 2 H18',
          stroke: 'currentColor',
          'stroke-width': '1.6',
          'stroke-linecap': 'round',
        },
      },
      {
        attrs: {
          d: 'M2 12 L12 2',
          stroke: 'currentColor',
          'stroke-width': '1.1',
          opacity: '0.65',
        },
      },
    ],
  },
  starMark: {
    id: 'starMark',
    viewBox: '0 0 24 24',
    defaultClass: '',
    shapes: [
      {
        attrs: {
          d: 'M12 2 L14.1 9.9 L22 12 L14.1 14.1 L12 22 L9.9 14.1 L2 12 L9.9 9.9 Z',
          fill: 'currentColor',
        },
      },
    ],
  },
  filmSprocket: {
    id: 'filmSprocket',
    viewBox: '0 0 96 14',
    defaultClass: '',
    shapes: [
      { tag: 'rect', attrs: { x: 2, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42' } },
      { tag: 'rect', attrs: { x: 22, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42' } },
      { tag: 'rect', attrs: { x: 42, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42' } },
      { tag: 'rect', attrs: { x: 62, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42' } },
      { tag: 'rect', attrs: { x: 82, y: 3, width: 10, height: 8, rx: 1.5, fill: 'currentColor', opacity: '0.42' } },
    ],
  },

  // ── L2 · 信笺与邮筒类矢量 ──
  mailbox: {
    id: 'mailbox',
    viewBox: '0 0 48 48',
    defaultClass: 'tt-orn-illus',
    shapes: [
      {
        attrs: {
          d: 'M10 22 A14 14 0 0 1 38 22 V38 H10 Z',
          stroke: 'currentColor',
          'stroke-width': '1.6',
          'stroke-linejoin': 'round',
        },
      },
      { attrs: { d: 'M16 20 H32', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round' } },
      { attrs: { d: 'M24 38 V44', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } },
      { attrs: { d: 'M18 44 H30', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } },
      {
        attrs: {
          d: 'M34 11 V19 M34 11 L41 13.5 L34 16',
          stroke: 'currentColor',
          'stroke-width': '1.4',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
      },
    ],
  },
  waxSeal: {
    id: 'waxSeal',
    viewBox: '0 0 28 28',
    defaultClass: 'tt-orn-seal',
    shapes: [
      { tag: 'circle', attrs: { cx: 14, cy: 14, r: 10.5, fill: 'currentColor', opacity: '0.9' } },
      { tag: 'circle', attrs: { cx: 14, cy: 14, r: 7.5, stroke: '#fff4e6', 'stroke-width': '0.9', opacity: '0.7' } },
      {
        attrs: {
          d: 'M14 8.8 L15.3 12.7 L19.2 14 L15.3 15.3 L14 19.2 L12.7 15.3 L8.8 14 L12.7 12.7 Z',
          fill: '#fff4e6',
          opacity: '0.92',
        },
      },
    ],
  },
  postmark: {
    id: 'postmark',
    viewBox: '0 0 56 56',
    defaultClass: 'tt-orn-postmark',
    shapes: [
      { tag: 'circle', attrs: { cx: 24, cy: 28, r: 17, stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-dasharray': '3 2' } },
      { tag: 'circle', attrs: { cx: 24, cy: 28, r: 12, stroke: 'currentColor', 'stroke-width': '0.9' } },
      { attrs: { d: 'M12 28 H36', stroke: 'currentColor', 'stroke-width': '0.9' } },
      { attrs: { d: 'M39 20 Q44 18 48 20 T55 20', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round' } },
      { attrs: { d: 'M39 28 Q44 26 48 28 T55 28', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round' } },
      { attrs: { d: 'M39 36 Q44 34 48 36 T55 36', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linecap': 'round' } },
    ],
  },
  flightPath: {
    id: 'flightPath',
    viewBox: '0 0 88 28',
    defaultClass: '',
    shapes: [
      {
        attrs: {
          d: 'M4 22 Q32 4 64 14',
          stroke: 'currentColor',
          'stroke-width': '1.2',
          'stroke-dasharray': '3 3',
          'stroke-linecap': 'round',
        },
      },
      { attrs: { d: 'M64 14 L82 8 L73 20 L71 15 Z', fill: 'currentColor' } },
    ],
  },

  // ── L3 · 浮光功能卡类矢量 ──
  constellationCorner: {
    id: 'constellationCorner',
    viewBox: '0 0 64 40',
    defaultClass: 'tt-orn-constellation',
    shapes: [
      { attrs: { d: 'M8 30 L24 14 L42 20 L56 8', stroke: 'currentColor', 'stroke-width': '0.9', opacity: '0.65' } },
      { tag: 'circle', attrs: { cx: 8, cy: 30, r: 2, fill: 'currentColor' } },
      { tag: 'circle', attrs: { cx: 24, cy: 14, r: 2.5, fill: 'currentColor' } },
      { tag: 'circle', attrs: { cx: 42, cy: 20, r: 1.8, fill: 'currentColor' } },
      { tag: 'circle', attrs: { cx: 56, cy: 8, r: 2.8, fill: 'currentColor' } },
    ],
  },
  emptyBook: {
    id: 'emptyBook',
    viewBox: '0 0 48 48',
    defaultClass: 'tt-orn-illus',
    shapes: [
      {
        attrs: {
          d: 'M8 12 Q16 9 24 13 Q32 9 40 12 V37 Q32 34 24 38 Q16 34 8 37 Z',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          'stroke-linejoin': 'round',
        },
      },
      { attrs: { d: 'M24 13 V38', stroke: 'currentColor', 'stroke-width': '1.3' } },
      {
        attrs: {
          d: 'M13 20 H20 M13 25 H19 M28 20 H35 M28 25 H34',
          stroke: 'currentColor',
          'stroke-width': '1.2',
          'stroke-linecap': 'round',
          opacity: '0.7',
        },
      },
    ],
  },
  storageLocal: {
    id: 'storageLocal',
    viewBox: '0 0 24 24',
    defaultClass: '',
    shapes: [
      {
        attrs: {
          d: 'M3 7 A2 2 0 0 1 5 5 H9.5 L11.5 7.5 H19 A2 2 0 0 1 21 9.5 V17 A2 2 0 0 1 19 19 H5 A2 2 0 0 1 3 17 Z',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          'stroke-linejoin': 'round',
        },
      },
    ],
  },
  storageCloud: {
    id: 'storageCloud',
    viewBox: '0 0 24 24',
    defaultClass: '',
    shapes: [
      {
        attrs: {
          d: 'M7 18 H17.5 A4 4 0 0 0 18 10.1 A5.5 5.5 0 0 0 7.3 8.8 A4.2 4.2 0 0 0 7 18 Z',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          'stroke-linejoin': 'round',
        },
      },
    ],
  },

  // ── L4 · 速览与浮层类矢量 ──
  starDivider: {
    id: 'starDivider',
    viewBox: '0 0 200 14',
    defaultClass: 'tt-orn-divider',
    shapes: [
      { attrs: { d: 'M4 7 H88 M112 7 H196', stroke: 'currentColor', 'stroke-width': '0.8', opacity: '0.5' } },
      {
        attrs: {
          d: 'M100 2 L101.6 5.4 L105 7 L101.6 8.6 L100 12 L98.4 8.6 L95 7 L98.4 5.4 Z',
          fill: 'currentColor',
        },
      },
    ],
  },
  botStamp: {
    id: 'botStamp',
    viewBox: '0 0 28 28',
    defaultClass: '',
    shapes: [
      { attrs: { d: 'M14 5 V10', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' } },
      { tag: 'ellipse', attrs: { cx: 9.5, cy: 5.5, rx: 4.5, ry: 1.4, fill: 'currentColor', opacity: '0.85' } },
      { tag: 'ellipse', attrs: { cx: 18.5, cy: 5.5, rx: 4.5, ry: 1.4, fill: 'currentColor', opacity: '0.85' } },
      { tag: 'circle', attrs: { cx: 14, cy: 17.5, r: 7.5, stroke: 'currentColor', 'stroke-width': '1.5' } },
      { tag: 'circle', attrs: { cx: 11.5, cy: 16.5, r: 1, fill: 'currentColor' } },
      { tag: 'circle', attrs: { cx: 16.5, cy: 16.5, r: 1, fill: 'currentColor' } },
      { attrs: { d: 'M12 20 Q14 21.8 16 20', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round' } },
    ],
  },
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * 纯 DOM 矢量构造器（供非 React 引擎/脚本直接挂载 SVG 节点，零原始 HTML 注入）。
 */
export function createVectorElement(id: VectorId, className?: string): SVGSVGElement {
  const spec = TIDETRACE_VECTORS[id];
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', spec.viewBox);
  el.setAttribute('fill', 'none');
  el.setAttribute('aria-hidden', 'true');
  const cls = className ?? spec.defaultClass;
  el.setAttribute('class', cls ? `tt-vec ${cls}` : 'tt-vec');
  for (const shape of spec.shapes) {
    const child = document.createElementNS(SVG_NS, shape.tag ?? 'path');
    for (const [k, v] of Object.entries(shape.attrs)) {
      child.setAttribute(k, String(v));
    }
    el.append(child);
  }
  return el;
}
