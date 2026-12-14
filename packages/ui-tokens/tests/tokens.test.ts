import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THEMES, THEME_IDS, TIDETRACE_VECTORS, isThemeId } from '../index.ts';

const tokensDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tokens');

describe('@tidetrace/ui-tokens themes, vectors & CSS guardrails', () => {
  it('defines all four canonical themes with spring presets and lightbox effects', () => {
    expect(THEME_IDS).toEqual(['a', 'b', 'c', 'd']);
    for (const id of THEME_IDS) {
      expect(isThemeId(id)).toBe(true);
      expect(THEMES[id].spring.stiffness).toBeGreaterThan(0);
      expect(THEMES[id].spring.damping).toBeGreaterThan(0);
    }
    expect(isThemeId('z')).toBe(false);
    expect(THEMES.b.darkSurface).toBe(true);
    expect(THEMES.c.darkSurface).toBe(true);
    expect(THEMES.a.darkSurface).toBe(false);
    expect(THEMES.d.darkSurface).toBe(false);
  });

  it('exports all 14 pure declarative SVG vector specs', () => {
    const specs = Object.values(TIDETRACE_VECTORS);
    expect(specs).toHaveLength(14);
    for (const spec of specs) {
      expect(spec.viewBox).toMatch(/^\d+ \d+ \d+ \d+$/);
      expect(spec.shapes.length).toBeGreaterThan(0);
    }
  });

  it('keeps all token stylesheets strictly free of !important and @import', () => {
    const cssFiles = fs.readdirSync(tokensDir).filter((f) => f.endsWith('.css'));
    expect(cssFiles.sort()).toEqual(['cards.css', 'layers.css', 'sky.css', 'themes.css', 'tokens.css']);
    for (const file of cssFiles) {
      const content = fs.readFileSync(path.join(tokensDir, file), 'utf8');
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(stripped).not.toMatch(/!important/i);
      expect(stripped).not.toMatch(/^\s*@import\b/m);
      expect(stripped).toContain('@layer');
    }
  });
});
