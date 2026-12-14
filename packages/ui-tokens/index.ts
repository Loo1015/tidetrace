export type ThemeId = 'a' | 'b' | 'c' | 'd';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  note: string;
  peopleLabel: string;
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  a: { id: 'a', name: '余晖手札', note: '暖色纸面与手写标题', peopleLabel: '一起的人' },
  b: { id: 'b', name: '暮色放映厅', note: '琥珀漏光与 35mm 胶片', peopleLabel: '出场' },
  c: { id: 'c', name: '星河档案馆', note: '深空玻璃与星轨刻度', peopleLabel: '同行' },
  d: { id: 'd', name: '油彩余晖', note: '手绘油画天幕与暖色手札', peopleLabel: '一起的人' },
};
