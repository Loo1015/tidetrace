import {
  buildDemoArchive,
  createAct,
  createBeat,
  createEmptyArchive,
  createScene,
  validateArchive,
} from '@tidetrace/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  extractLocalProposal,
  mergeByokDraftIntoProposal,
} from '../src/features/agent-bot/bot-heuristics';
import {
  classifyUploadMediaKind,
  normalizeHexColor,
  recommendActForDate,
  sanitizeFileStem,
} from '../src/lib/archive-helpers';
import {
  BYOK_ENDPOINT_STORAGE_KEY,
  BYOK_MODEL_STORAGE_KEY,
  type StorageLike,
  clearByokConfig,
  getActiveByokConfig,
  loadByokPrefs,
  saveByokConfig,
} from '../src/lib/byok-config';
import {
  applyUpdateArchiveMeta,
  applyUpdateBeat,
} from '../src/stores/archive-mutations';

function createMemoryStorage(): { storage: StorageLike; dump: Map<string, string> } {
  const dump = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (key) => dump.get(key) ?? null,
    setItem: (key, value) => {
      dump.set(key, value);
    },
    removeItem: (key) => {
      dump.delete(key);
    },
  };
  return { storage, dump };
}

describe('extractLocalProposal & mergeByokDraftIntoProposal (B3.1, B9.2)', () => {
  it('extracts ISO, Chinese full, Chinese year, and relative dates accurately', async () => {
    const { data: demo } = await buildDemoArchive();
    const fixedNow = new Date(2026, 5, 15, 10, 0, 0);

    const isoFull = extractLocalProposal('2014-05-22 在厦门鼓浪屿吹海风', demo, fixedNow);
    expect(isoFull.date).toBe('2014-05-22');

    const cnMonth = extractLocalProposal('2012年9月在武汉和周舟吃热干面', demo, fixedNow);
    expect(cnMonth.date).toBe('2012-09');
    expect(cnMonth.place).toBe('武汉');
    const zhou = demo.persons.find((p) => p.name === '周舟')!;
    const luojia = demo.acts.find((a) => a.title === '珞珈山下四年')!;
    expect(cnMonth.people).toContain(zhou.id);
    expect(cnMonth.recommendedActId).toBe(luojia.id);
    expect(cnMonth.actId).toBe(luojia.id);

    const cnYear = extractLocalProposal('2010年第一次坐绿皮火车远行', demo, fixedNow);
    expect(cnYear.date).toBe('2010');

    const relative = extractLocalProposal('今天和老周去东湖散步', demo, fixedNow);
    expect(relative.date).toBe('2026-06-15');
    expect(relative.people).toContain(zhou.id);
  });

  it('rejects invalid ISO (2024-02-30) and invalid Chinese (2024年2月30日) dates without falling back to cnYear (B9.2)', async () => {
    const { data: demo } = await buildDemoArchive();
    const fixedNow = new Date(2026, 5, 15);

    const badIso = extractLocalProposal('2024-02-30 记下奇怪的一天', demo, fixedNow);
    expect(badIso.date).toBe('');

    const badCn = extractLocalProposal('2024年2月30日 在上海散步', demo, fixedNow);
    expect(badCn.date).toBe('');
  });

  it('extracts place, matches person aliases, falls back to actId null on empty-act archive, and merges BYOK draft', () => {
    const empty = createEmptyArchive('空白手札', false);
    const proposal = extractLocalProposal('去了苏州平江路散步，很安静', empty);

    expect(proposal.place).toBe('苏州平江路');
    expect(proposal.actId).toBeNull();
    expect(proposal.recommendedActId).toBeNull();

    const merged = mergeByokDraftIntoProposal(proposal, {
      title: '平江路傍晚散步',
      happened: '傍晚沿着苏州平江路慢慢走完了一整条石板路。',
      inferences: ['推测为轻松散步场景'],
    });
    expect(merged.title).toBe('平江路傍晚散步');
    expect(merged.happened).toBe('傍晚沿着苏州平江路慢慢走完了一整条石板路。');
    expect(merged.inferences).toContain('推测为轻松散步场景');
    expect(merged.place).toBe('苏州平江路');
    expect(merged.actId).toBeNull();
  });
});

describe('recommendActForDate (B9.1)', () => {
  it('handles open-ended acts, undated acts, boundary year 2014, and invalid dates', async () => {
    const { data: demo } = await buildDemoArchive();

    const boundary = recommendActForDate(demo, '2014-07-05');
    expect(boundary?.title).toBe('珞珈山下四年');

    const openEnded = recommendActForDate(demo, '2026-08-01');
    expect(openEnded?.title).toBe('把日子过慢下来');

    expect(recommendActForDate(demo, '2024-02-30')).toBeNull();
    expect(recommendActForDate(demo, '')).toBeNull();

    const custom = createEmptyArchive('无日期幕测试', false);
    const undated = { ...createAct('未定时间幕'), start: '', end: '', order: 1024 };
    const openAct = { ...createAct('新阶段'), start: '2022', end: '', order: 2048 };
    custom.acts.push(undated, openAct);

    expect(recommendActForDate(custom, '2023-05-01')?.id).toBe(openAct.id);
    expect(recommendActForDate(custom, '2019-01-01')).toBeNull();
  });
});

describe('sanitizeFileStem, normalizeHexColor & classifyUploadMediaKind (B6.1, B7.2)', () => {
  it('preserves Chinese titles, strips Windows illegal/control chars, and falls back when empty', () => {
    expect(sanitizeFileStem('苏屿的人生记录本')).toBe('苏屿的人生记录本');
    expect(sanitizeFileStem('我的: <回忆> / 2026*?|\u0007...')).toBe('我的-回忆-2026');
    expect(sanitizeFileStem('   ///...   ')).toBe('tidetrace-archive');
    expect(Array.from(sanitizeFileStem('汐'.repeat(80))).length).toBe(64);
    expect(normalizeHexColor('#c5a6ff')).toBe('#c5a6ff');
    expect(normalizeHexColor('invalid', '#112233')).toBe('#112233');
  });

  it('routes SVG to attachment and uses extension fallback when MIME is empty', () => {
    expect(classifyUploadMediaKind({ name: 'diagram.svg', type: 'image/svg+xml' })).toBe('attachment');
    expect(classifyUploadMediaKind({ name: 'icon.SVG', type: '' })).toBe('attachment');
    expect(classifyUploadMediaKind({ name: 'photo.JPG', type: '' })).toBe('photo');
    expect(classifyUploadMediaKind({ name: 'clip.mov', type: '' })).toBe('video');
    expect(classifyUploadMediaKind({ name: 'ticket.pdf', type: '' })).toBe('attachment');
    expect(classifyUploadMediaKind({ name: 'still.png', type: 'image/png' })).toBe('photo');
  });
});

describe('byok-config memory-only key boundary (B1)', () => {
  afterEach(() => {
    clearByokConfig(true);
  });

  it('persists only endpoint/model to storage, never persists key, reuses in-memory key, and clears cleanly', () => {
    const { storage, dump } = createMemoryStorage();
    const secret = 'sk-super-secret-memory-only-token';
    const endpoint = 'https://api.example.com/v1/chat/completions';

    const saved = saveByokConfig(endpoint, 'gpt-4o-mini', secret, storage);
    expect(saved).toEqual({ endpoint, model: 'gpt-4o-mini', key: secret });
    expect(getActiveByokConfig()).toEqual(saved);

    // 仅 endpoint/model 写入存储，绝不写入 key
    expect(dump.get(BYOK_ENDPOINT_STORAGE_KEY)).toBe(endpoint);
    expect(dump.get(BYOK_MODEL_STORAGE_KEY)).toBe('gpt-4o-mini');
    expect([...dump.keys()]).toEqual([BYOK_ENDPOINT_STORAGE_KEY, BYOK_MODEL_STORAGE_KEY]);
    expect([...dump.values()].join('|')).not.toContain(secret);
    expect(loadByokPrefs(storage)).toEqual({ endpoint, model: 'gpt-4o-mini' });

    // 留空 key 时复用内存中的生效密钥
    const updated = saveByokConfig(endpoint, 'gpt-4.1-mini', '   ', storage);
    expect(updated.model).toBe('gpt-4.1-mini');
    expect(updated.key).toBe(secret);
    expect(dump.get(BYOK_MODEL_STORAGE_KEY)).toBe('gpt-4.1-mini');
    expect([...dump.values()].join('|')).not.toContain(secret);

    // clearByokConfig(false) 清空内存密钥但保留非敏感偏好
    clearByokConfig(false, storage);
    expect(getActiveByokConfig()).toBeNull();
    expect(loadByokPrefs(storage)).toEqual({ endpoint, model: 'gpt-4.1-mini' });

    // clearByokConfig(true) 同时清理存储偏好
    clearByokConfig(true, storage);
    expect(loadByokPrefs(storage)).toEqual({ endpoint: '', model: '' });
  });
});

describe('applyUpdateBeat & applyUpdateArchiveMeta (B5.1, B5.5)', () => {
  it('clears stale sceneId when switching actId and passes validateArchive', () => {
    const doc = createEmptyArchive('跨幕迁移测试', false);
    const actA = { ...createAct('第一幕'), order: 1024 };
    const actB = { ...createAct('第二幕'), order: 2048 };
    const sceneA = { ...createScene(actA.id, '场 A'), order: 1024 };
    const beat = { ...createBeat('故事正文', actA.id, sceneA.id), order: 1024 };
    doc.acts.push(actA, actB);
    doc.scenes.push(sceneA);
    doc.beats.push(beat);

    applyUpdateBeat(doc, beat.id, { actId: actB.id });
    expect(beat.actId).toBe(actB.id);
    expect(beat.sceneId).toBeNull();
    expect(() => validateArchive(doc)).not.toThrow();
  });

  it('strips empty/undefined category colors, validates non-empty title, and passes validateArchive', () => {
    const doc = createEmptyArchive('原始标题', false);

    applyUpdateArchiveMeta(doc, {
      title: '  新人生档案  ',
      personCategories: [' 亲人 ', '朋友', '亲人', ''],
      personCategoryColors: {
        亲人: ' #ffbf7a ',
        朋友: '',
        同事: undefined,
      },
    });
    expect(doc.meta.title).toBe('新人生档案');
    expect(doc.meta.personCategories).toEqual(['亲人', '朋友']);
    expect(doc.meta.personCategoryColors).toEqual({ 亲人: '#ffbf7a' });
    expect(() => validateArchive(doc)).not.toThrow();

    applyUpdateArchiveMeta(doc, {
      personCategoryColors: { 亲人: '   ', 朋友: undefined },
    });
    expect(doc.meta.personCategoryColors).toBeNull();
    expect(() => validateArchive(doc)).not.toThrow();

    expect(() => applyUpdateArchiveMeta(doc, { title: '   ' })).toThrow('档案标题不能为空');
  });
});
