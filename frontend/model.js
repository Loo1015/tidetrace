'use strict';

globalThis.Lifeline = (() => {
  const id = () => crypto.randomUUID();
  const now = () => new Date().toISOString();
  const copy = value => structuredClone(value);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const hashPattern = /^[a-f0-9]{64}$/;
  const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const bytes = value => new TextEncoder().encode(value);
  const decode = value => new TextDecoder('utf-8', {fatal: true}).decode(value);
  const json = value => bytes(JSON.stringify(value, null, 2) + '\n');
  const sha = async value => {
    const data = value instanceof Blob ? await value.arrayBuffer() : value;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
      b => b.toString(16).padStart(2, '0')).join('');
  };
  function dateValid(value) {
    if (value === '') return true;
    if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}){0,2}$/.test(value)) return false;
    const [y, m = 1, d = 1] = value.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(y, m - 1, d);
    return y > 0 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }
  const dateStart = value => value ? (value + '-01-01').slice(0, 10) : '';
  function dateEnd(value) {
    if (!value || value.length === 10) return value;
    if (value.length === 4) return value + '-12-31';
    const [y, m] = value.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(y, m, 0);
    return value + '-' + String(date.getUTCDate()).padStart(2, '0');
  }
  function empty(title = '我的人生档案', fictional = false) {
    return {format: 'lifeline-archive', version: 1, archiveId: id(), rev: 0, savedAt: '',
      meta: {title, fictional, createdAt: now(), rootSortMode: 'date', migratedPrivacy: false},
      acts: [], scenes: [], beats: [], persons: []};
  }
  const act = (title = '新的一幕') => ({id: id(), title, start: '', end: '', summary: '', order: 0, sortMode: 'date'});
  const scene = (actId, title = '新的一场') => ({...act(title), actId});
  const beat = (text = '', actId = null, sceneId = null, source = 'desk') => ({
    id: id(), title: Array.from(text.trim().split(/\r?\n/)[0]).slice(0, 40).join(''),
    actId, sceneId, date: '', place: '', order: 0, story: {happened: text, felt: '', later: ''},
    sourceText: '', people: [], tags: [], media: [], featured: false, source, createdAt: now(), updatedAt: now()
  });
  const person = (name = '') => ({id: id(), name, aliases: [], categories: [], role: '',
    view: '', hobbies: '', birthday: '', contact: '', avatar: null, starred: false});
  const media = (name, kind, original, preview = '', previewType = '') =>
    ({id: id(), name, kind, original, preview, previewType, visible: true, caption: ''});
  function checkRecord(record, fields, optional = {}) {
    assert(isObject(record) &&
      Object.entries(fields).every(([key, check]) => Object.hasOwn(record, key) && check(record[key])) &&
      Object.keys(record).every(key => Object.hasOwn(fields, key) || (Object.hasOwn(optional, key) && optional[key](record[key]))),
      '档案字段无效：' + Object.keys(fields).join('、'));
  }
  const string = value => typeof value === 'string';
  const bool = value => typeof value === 'boolean';
  const strings = value => Array.isArray(value) && value.every(string);
  const stableId = value => string(value) && idPattern.test(value);
  const hash = value => string(value) && hashPattern.test(value);
  const mode = value => ['date', 'manual'].includes(value);
  const parent = value => value === null || stableId(value);
  const order = value => Number.isFinite(value);
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const time = value => string(value) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value));
  function checkMedia(ref) {
    checkRecord(ref, {id: stableId, name: string, kind: v => ['photo', 'video', 'attachment'].includes(v),
      original: hash, preview: v => v === '' || hash(v),
      previewType: v => ['', 'image/webp', 'image/png', 'image/jpeg'].includes(v), visible: bool, caption: string});
    assert(Boolean(ref.preview) === Boolean(ref.previewType) &&
      (ref.kind === 'video' || Boolean(ref.preview) === (ref.kind === 'photo')), '媒体与展示副本不匹配');
    return true;
  }
  function checkSelf(record) {
    if (record === null || record === undefined) return true;
    checkRecord(record, {name: string, bio: string, birthday: string, avatar: v => v === null || checkMedia(v)});
    return true;
  }
  function validate(data, {repair = false} = {}) {
    checkRecord(data, {format: v => v === 'lifeline-archive', version: v => v === 1, archiveId: stableId,
      rev: integer, savedAt: v => v === '' || time(v), meta: isObject, acts: Array.isArray,
      scenes: Array.isArray, beats: Array.isArray, persons: Array.isArray});
    checkRecord(data.meta, {title: string, fictional: bool, createdAt: time, rootSortMode: mode, migratedPrivacy: bool},
      {personCategories: strings, personCategoryColors: v => isObject(v) && Object.values(v).every(string), self: checkSelf});
    const seen = new Set();
    for (const list of [data.acts, data.scenes, data.beats, data.persons]) for (const item of list) {
      assert(isObject(item) && stableId(item.id) && !seen.has(item.id), '记录 ID 缺失或重复');
      seen.add(item.id);
    }
    const group = {id: stableId, title: string, start: dateValid, end: dateValid, summary: string, order, sortMode: mode};
    for (const item of [...data.acts, ...data.scenes]) {
      checkRecord(item, data.scenes.includes(item) ? {...group, actId: parent} : group);
      assert(!item.start || !item.end || dateStart(item.start) <= dateEnd(item.end), '开始日期晚于结束日期');
    }
    for (const p of data.persons) checkRecord(p, {id: stableId, name: v => string(v) && v.trim(),
      aliases: strings, categories: strings, role: string, view: string, hobbies: string,
      birthday: string, contact: string, avatar: v => v === null || checkMedia(v), starred: bool});
    for (const b of data.beats) {
      checkRecord(b, {id: stableId, title: string, actId: parent, sceneId: parent, date: dateValid, place: string,
        order, story: isObject, sourceText: string, people: v => Array.isArray(v) && v.every(stableId),
        tags: strings, media: v => Array.isArray(v) && v.every(checkMedia), featured: bool,
        source: v => ['desk', 'quick', 'agent', 'import-v060'].includes(v), createdAt: time, updatedAt: time},
        {onTimeline: bool});
      checkRecord(b.story, {happened: string, felt: string, later: string});
      assert(new Set(b.media.map(x => x.id)).size === b.media.length, '同一瞬间内的媒体 ID 重复');
    }
    const acts = new Set(data.acts.map(a => a.id));
    const scenes = new Map(data.scenes.filter(s => acts.has(s.actId)).map(s => [s.id, s.actId]));
    const people = new Set(data.persons.map(p => p.id));
    const fixes = [];
    function fix(message, change) {
      assert(repair, message);
      fixes.push(message);
      change();
    }
    if (scenes.size !== data.scenes.length) fix('移除没有有效归属的场，保留其瞬间', () => {
      data.scenes = data.scenes.filter(s => scenes.has(s.id));
    });
    for (const b of data.beats) {
      if (b.actId !== null && !acts.has(b.actId)) fix(b.id + ' 移到收件箱', () => { b.actId = null; });
      if (b.sceneId !== null && scenes.get(b.sceneId) !== b.actId)
        fix(b.id + ' 清除失效的场引用', () => { b.sceneId = null; });
      const linked = [...new Set(b.people.filter(p => people.has(p)))];
      if (linked.length !== b.people.length) fix(b.id + ' 清理重复或失效的人物引用', () => { b.people = linked; });
    }
    return {data, fixes};
  }
  function refs(data) {
    return [
      ...data.beats.flatMap(b => b.media),
      ...data.persons.map(p => p.avatar).filter(Boolean),
      ...(data.meta?.self?.avatar ? [data.meta.self.avatar] : [])
    ];
  }
  const hashes = data => [...new Set(refs(data).flatMap(r => [r.original, r.preview]).filter(Boolean))].sort();
  const visibleMedia = (list, privateMode = false) => privateMode ? [] : list.filter(m => m.visible);
  const node = (data, key) => [...data.acts, ...data.scenes, ...data.beats].find(x => x.id === key);
  const kind = item => item.story ? 'beat' : Object.hasOwn(item, 'actId') ? 'scene' : 'act';
  const label = item => item?.title || (item?.story ? (item.media.length ? '照片 / 附件' : '未命名瞬间') : '未命名');
  const parentKey = item => kind(item) === 'act' ? 'root' : item.sceneId || item.actId || 'inbox';
  const manual = (a, b) => a.order - b.order || a.id.localeCompare(b.id);
  const beatDate = (a, b) => (a.date || '~').localeCompare(b.date || '~') || manual(a, b);
  function children(data, key = 'root', forceMode) {
    if (key === 'inbox') return data.beats.filter(b => !b.actId)
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    const container = node(data, key);
    const group = key === 'root' ? [...data.acts] :
      [...data.scenes, ...data.beats].filter(x => parentKey(x) === key);
    const sortMode = forceMode || (key === 'root' ? data.meta.rootSortMode : container?.sortMode);
    const when = x => x.date ?? (x.start || (kind(x) === 'scene' ?
      data.beats.filter(b => b.sceneId === x.id && b.date).map(b => b.date).sort()[0] : '') || '~');
    return group.sort(sortMode === 'manual' ? manual : (a, b) =>
      (when(a) || '~').localeCompare(when(b) || '~') || manual(a, b));
  }
  const nextOrder = (data, key) => Math.max(0, ...children(data, key, 'manual').map(x => x.order)) + 1024;
  function reorder(data, key, list) {
    if (key === 'root') data.meta.rootSortMode = 'manual';
    else node(data, key).sortMode = 'manual';
    list.forEach((item, index) => { item.order = (index + 1) * 1024; });
  }
  function move(data, item, target) {
    const dest = node(data, target);
    const type = kind(item);
    const previous = parentKey(item);
    if (previous === target) return;
    const slot = nextOrder(data, target);
    if (type === 'beat') {
      assert(target === 'inbox' || (dest && kind(dest) !== 'beat'), '请选择幕、场或收件箱');
      item.sceneId = dest && kind(dest) === 'scene' ? dest.id : null;
      item.actId = dest ? dest.actId || dest.id : null;
      item.updatedAt = now();
    } else {
      assert(type === 'scene' && dest && kind(dest) === 'act', '场只能移动到幕下');
      item.actId = dest.id;
      for (const b of data.beats.filter(b => b.sceneId === item.id)) {
        b.actId = dest.id;
        b.updatedAt = now();
      }
    }
    item.order = slot;
  }
  function remove(data, item) {
    const type = kind(item);
    if (type === 'act') {
      for (const b of data.beats.filter(b => b.actId === item.id)) move(data, b, 'inbox');
      data.scenes = data.scenes.filter(s => s.actId !== item.id);
    }
    if (type === 'scene') for (const b of data.beats.filter(b => b.sceneId === item.id)) move(data, b, item.actId);
    const list = {act: 'acts', scene: 'scenes', beat: 'beats'}[type];
    data[list] = data[list].filter(x => x.id !== item.id);
  }
  function peopleStats(data, sort = 'featured') {
    return data.persons.map(p => {
      const linked = data.beats.filter(b => b.people.includes(p.id)).sort(beatDate);
      return {p, linked, count: linked.length, featured: linked.filter(b => b.featured).length};
    }).sort((a, b) => sort === 'count' ? b.count - a.count || b.featured - a.featured || byName(a, b) :
      b.featured - a.featured || b.count - a.count || byName(a, b));
  }
  const byName = (a, b) => a.p.name.localeCompare(b.p.name, 'zh-CN') || a.p.id.localeCompare(b.p.id);
  function matches(data, b, f) {
    const needle = f.query?.trim().toLocaleLowerCase();
    const names = data.persons.filter(p => b.people.includes(p.id)).flatMap(p => [p.name, ...p.aliases]);
    const searchable = [b.title, b.place, b.date, ...Object.values(b.story), ...b.tags, ...names].join(' ').toLocaleLowerCase();
    return (!needle || searchable.includes(needle)) && (!f.person || b.people.includes(f.person)) &&
      (!f.tag || b.tags.includes(f.tag)) &&
      (!f.featured || b.featured) && (!f.from || b.date && dateEnd(b.date) >= dateStart(f.from)) &&
      (!f.to || b.date && dateStart(b.date) <= dateEnd(f.to));
  }
  return {id, now, copy, assert, idPattern, hashPattern, bytes, decode, json, sha, dateValid, dateStart, dateEnd,
    empty, act, scene, beat, person, media, validate, refs, hashes, visibleMedia, node, kind, label, parentKey,
    beatDate, children, nextOrder, reorder, move, remove, peopleStats, matches};
})();
