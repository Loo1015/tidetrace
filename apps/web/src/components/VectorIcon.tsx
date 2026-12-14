import { TIDETRACE_VECTORS, type VectorId } from '@tidetrace/ui-tokens';
import { createElement } from 'react';

export interface VectorIconProps {
  readonly id: VectorId;
  readonly className?: string;
  readonly ariaLabel?: string;
  readonly width?: number | string;
  readonly height?: number | string;
}

const SVG_ATTR_MAP: Readonly<Record<string, string>> = {
  'stroke-width': 'strokeWidth',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-opacity': 'strokeOpacity',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
};

function toReactSvgProp(name: string): string {
  if (name.startsWith('aria-') || name.startsWith('data-')) return name;
  const mapped = SVG_ATTR_MAP[name];
  if (mapped) return mapped;
  return name.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function mapSvgAttrs(attrs: Readonly<Record<string, string | number>>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(attrs)) {
    out[toReactSvgProp(key)] = value;
  }
  return out;
}

export function VectorIcon({ id, className, ariaLabel, width, height }: VectorIconProps) {
  const spec = TIDETRACE_VECTORS[id];
  const cls = className ?? spec.defaultClass;
  const fullClassName = cls ? `tt-vec ${cls}` : 'tt-vec';

  return (
    <svg
      viewBox={spec.viewBox}
      fill="none"
      width={width}
      height={height}
      className={fullClassName}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      role={ariaLabel ? 'img' : undefined}
    >
      {spec.shapes.map((shape, index) =>
        createElement(shape.tag ?? 'path', {
          key: `${spec.id}-${index}`,
          ...mapSvgAttrs(shape.attrs),
        }),
      )}
    </svg>
  );
}
