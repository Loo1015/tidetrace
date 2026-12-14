export type ThemeId = 'a' | 'b' | 'c' | 'd';
export type LightboxEffect = 'develop' | 'iris' | 'flip';

export interface ThemeSpringPreset {
  readonly stiffness: number;
  readonly damping: number;
}

export interface ThemeMeta {
  readonly id: ThemeId;
  readonly name: string;
  readonly note: string;
  readonly tilt: number;
  readonly spring: ThemeSpringPreset;
  readonly storyNum: readonly string[];
  readonly lightbox: LightboxEffect;
  readonly peopleLabel: string;
  readonly darkSurface: boolean;
}

export const THEMES: Readonly<Record<ThemeId, ThemeMeta>> = {
  a: {
    id: 'a',
    name: '余晖手札',
    note: '暖色纸面与手写标题',
    tilt: 7,
    spring: { stiffness: 190, damping: 17 },
    storyNum: [],
    lightbox: 'develop',
    peopleLabel: '一起的人',
    darkSurface: false,
  },
  b: {
    id: 'b',
    name: '暮色放映厅',
    note: '琥珀漏光与 35mm 胶片',
    tilt: 0,
    spring: { stiffness: 300, damping: 34 },
    storyNum: ['SC.01', 'SC.02', 'SC.03'],
    lightbox: 'iris',
    peopleLabel: '出场',
    darkSurface: true,
  },
  c: {
    id: 'c',
    name: '星河档案馆',
    note: '深空玻璃与星轨刻度',
    tilt: 4,
    spring: { stiffness: 230, damping: 24 },
    storyNum: ['01', '02', '03'],
    lightbox: 'flip',
    peopleLabel: '同行',
    darkSurface: true,
  },
  d: {
    id: 'd',
    name: '油彩余晖',
    note: '手绘油画天幕与暖色手札',
    tilt: 7,
    spring: { stiffness: 190, damping: 17 },
    storyNum: [],
    lightbox: 'develop',
    peopleLabel: '一起的人',
    darkSurface: false,
  },
};

export const THEME_IDS: readonly ThemeId[] = ['a', 'b', 'c', 'd'];

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'a' || value === 'b' || value === 'c' || value === 'd';
}

export const DEFAULT_PERSON_CATEGORIES: readonly string[] = ['亲人', '同学', '朋友', 'TA'];

export const DEFAULT_CATEGORY_COLORS: Readonly<Record<string, string>> = {
  亲人: '#ffbf7a',
  朋友: '#ffd9b8',
  同学: '#f4e7a6',
  TA: '#ffb0c4',
  同事: '#c9d8ff',
  老师: '#e6c2ff',
  邻居: '#ffb0a8',
  其他: '#e6dccf',
};

export { TIDETRACE_VECTORS, createVectorElement } from './vectors/specs.ts';
export type { VectorId, VectorShapeSpec, VectorShapeTag, VectorSpec } from './vectors/specs.ts';
