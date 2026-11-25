'use strict';

globalThis.LifelinePortable = (() => {
  const L = Lifeline;
  // Product limit for a ZIP created and verified in a desktop browser's memory.
  const MAX_PACKAGE = 512 * 1024 * 1024;
  const MAX_MEDIA = 64 * 1024 * 1024;
  const MAX_ENTRIES = 16000;
  const crcTable = Uint32Array.from({length: 256}, (_, start) => {
    let c = start;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    return c;
  });
  function crc32(data) {
    let c = 0xffffffff;
    for (const byte of data) c = (c >>> 8) ^ crcTable[(c ^ byte) & 255];
    return (c ^ 0xffffffff) >>> 0;
  }
  const seq = length => new Uint8Array(length);
  const view = data => new DataView(data.buffer, data.byteOffset, data.byteLength);
  const head = (size, magic) => {
    const block = seq(size);
    view(block).setUint32(0, magic, true);
    return block;
  };
  const goodPath = path => /^(?:archive\.json|manifest\.json|media\/[a-f0-9]{64}\.[a-z0-9]{1,10})$/.test(path);
  function zip(entries) {
    L.assert(entries.size <= MAX_ENTRIES, '备份文件数超出上限');
    let offset = 0, centralSize = 0;
    const local = [], central = [];
    for (const [name, data] of entries) {
      L.assert(goodPath(name), '不支持的备份路径');
      const filename = L.bytes(name);
      const crc = crc32(data);
      const file = head(30, 0x04034b50);
      const f = view(file);
      for (const [pos, value] of [[4,20], [6,0x800], [12,33], [26,filename.length]]) f.setUint16(pos, value, true);
      for (const [pos, value] of [[14,crc], [18,data.length], [22,data.length]]) f.setUint32(pos, value, true);
      const dir = head(46, 0x02014b50);
      const d = view(dir);
      for (const [pos, value] of [[4,20], [6,20], [8,0x800], [14,33], [28,filename.length]]) d.setUint16(pos, value, true);
      for (const [pos, value] of [[16,crc], [20,data.length], [24,data.length], [42,offset]]) d.setUint32(pos, value, true);
      local.push(file, filename, data);
      central.push(dir, filename);
      offset += file.length + filename.length + data.length;
      centralSize += dir.length + filename.length;
      L.assert(offset + centralSize + 22 <= MAX_PACKAGE, '备份超过 512 MiB');
    }
    const end = head(22, 0x06054b50);
    const e = view(end);
    e.setUint16(8, entries.size, true);
    e.setUint16(10, entries.size, true);
    e.setUint32(12, centralSize, true);
    e.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], {type: 'application/zip'});
  }
  async function inflate(data, size) {
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const output = seq(size);
    let at = 0;
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        L.assert(at + value.length <= size, '压缩文件解包超过声明长度');
        output.set(value, at);
        at += value.length;
      }
      L.assert(at === size, '压缩文件解包长度不符');
      return output;
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  async function unzip(blob) {
    L.assert(blob.size >= 22 && blob.size <= MAX_PACKAGE, 'ZIP 长度不符或超过 512 MiB');
    const data = new Uint8Array(await blob.arrayBuffer());
    const v = view(data);
    const u16 = at => v.getUint16(at, true), u32 = at => v.getUint32(at, true);
    const end = data.length - 22;
    L.assert(u32(end) === 0x06054b50 && u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 20) === 0,
      'ZIP 尾部无效（支持汐迹单卷备份）');
    const count = u16(end + 10), central = u32(end + 16);
    L.assert(count > 0 && count <= MAX_ENTRIES && count === u16(end + 8) && central + u32(end + 12) === end,
      'ZIP 目录无效');
    let at = central, total = 0;
    const entries = new Map(), ranges = [];
    for (let i = 0; i < count; i++) {
      L.assert(at + 46 <= end && u32(at) === 0x02014b50, 'ZIP 目录条目无效');
      const flags = u16(at + 8), method = u16(at + 10), crc = u32(at + 16);
      const compressed = u32(at + 20), size = u32(at + 24), offset = u32(at + 42);
      const len = u16(at + 28), next = at + 46 + len + u16(at + 30) + u16(at + 32);
      total += size;
      L.assert(next <= end && offset + 30 <= central && u16(at + 34) === 0 &&
        (flags & ~0x800) === 0 && (method === 0 || method === 8) && total <= MAX_PACKAGE,
        'ZIP 条目超限或使用了不支持的格式');
      const name = L.decode(data.subarray(at + 46, at + 46 + len));
      L.assert(goodPath(name) && !entries.has(name), 'ZIP 路径无效或重复');
      L.assert(u32(offset) === 0x04034b50 && u16(offset + 6) === flags && u16(offset + 8) === method &&
        u32(offset + 14) === crc && u32(offset + 18) === compressed &&
        u32(offset + 22) === size && u16(offset + 26) === len, 'ZIP 文件头不符');
      const start = offset + 30 + len + u16(offset + 28), stop = start + compressed;
      L.assert(stop <= central && L.decode(data.subarray(offset + 30, offset + 30 + len)) === name,
        'ZIP 文件路径或长度不符');
      const stored = data.subarray(start, stop);
      const content = method === 0 ? stored : await inflate(stored, size);
      L.assert(content.length === size && crc32(content) === crc, 'ZIP CRC 校验失败：' + name);
      ranges.push([offset, stop]);
      entries.set(name, content);
      at = next;
    }
    L.assert(at === end, 'ZIP 目录长度不符');
    ranges.sort((a, b) => a[0] - b[0]);
    let previous = 0;
    for (const [start, end] of ranges) {
      L.assert(start === previous, 'ZIP 存在重叠或未列出的数据');
      previous = end;
    }
    L.assert(previous === central, 'ZIP 存在未列出的数据');
    return entries;
  }
  async function pack(data, getBlob) {
    L.validate(data);
    const entries = new Map([['archive.json', L.json(data)]]);
    const suffix = new Map();
    for (const r of L.refs(data)) {
      suffix.set(r.original, r.name.toLowerCase().match(/\.([a-z0-9]{1,10})$/)?.[1] || 'bin');
      if (r.preview) suffix.set(r.preview, r.previewType === 'image/png' ? 'png' : 'webp');
    }
    let total = entries.get('archive.json').length;
    for (const hash of L.hashes(data)) {
      const blob = await getBlob(hash);
      L.assert(blob instanceof Blob && blob.size <= MAX_MEDIA, '媒体缺失或超过单文件上限：' + hash);
      total += blob.size;
      L.assert(total <= MAX_PACKAGE, '备份超过 512 MiB');
      const raw = new Uint8Array(await blob.arrayBuffer());
      L.assert(await L.sha(raw) === hash, '媒体 SHA-256 校验失败：' + hash);
      entries.set('media/' + hash + '.' + suffix.get(hash), raw);
    }
    const files = [];
    for (const [path, bytes] of entries) files.push({path, bytes: bytes.length, sha256: await L.sha(bytes)});
    entries.set('manifest.json', L.json({format: 'lifeline-zip', version: 1, files}));
    return zip(entries);
  }
  async function unpack(blob) {
    const entries = await unzip(blob);
    L.assert(entries.has('manifest.json') && entries.has('archive.json'), '备份缺少清单或档案');
    const manifest = JSON.parse(L.decode(entries.get('manifest.json')));
    L.assert(manifest.format === 'lifeline-zip' && manifest.version === 1 && Array.isArray(manifest.files) &&
      manifest.files.length === entries.size - 1, '备份清单格式或条目数不符');
    const verified = new Set();
    const blobs = new Map();
    for (const item of manifest.files) {
      const {path, bytes, sha256} = item;
      L.assert(path !== 'manifest.json' && entries.has(path) && !verified.has(path) &&
        Number.isSafeInteger(bytes) && L.hashPattern.test(sha256), '备份清单条目无效');
      const raw = entries.get(path);
      L.assert(raw.length === bytes && await L.sha(raw) === sha256, '备份清单校验失败：' + path);
      verified.add(path);
      if (path.startsWith('media/')) {
        L.assert(raw.length <= MAX_MEDIA && path.split('/')[1].split('.')[0] === sha256 &&
          !blobs.has(sha256), '媒体路径、哈希或大小不符');
        blobs.set(sha256, new Blob([raw]));
      }
    }
    L.assert(verified.has('archive.json'), '清单没有档案条目');
    const parsed = JSON.parse(L.decode(entries.get('archive.json')));
    const {data, fixes} = L.validate(parsed, {repair: true});
    const hashes = L.hashes(data);
    L.assert(hashes.length === blobs.size && hashes.every(hash => blobs.has(hash)), '备份缺少引用媒体或包含多余媒体');
    return {data, blobs, fixes};
  }
  async function captureVideoPoster(blob, {time = null, maxEdge = 1280} = {}) {
    let video, url, timeout, finished = false;
    try {
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      url = URL.createObjectURL(blob);
      return await new Promise((resolve, reject) => {
        timeout = setTimeout(() => resolve(null), 10000);
        let positioned = false, drawing = false;
        const draw = async () => {
          if (finished || drawing || !positioned || video.seeking || video.readyState < 2) return;
          drawing = true;
          try {
            const {videoWidth, videoHeight, duration} = video;
            if (!videoWidth || !videoHeight) { resolve(null); return; }
            const scale = Math.min(1, maxEdge / Math.max(videoWidth, videoHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(videoWidth * scale));
            canvas.height = Math.max(1, Math.round(videoHeight * scale));
            canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
            const encode = type => new Promise(done => canvas.toBlob(done, type, 0.84));
            let display = await encode('image/webp');
            if (finished) return;
            if (!display || !['image/webp', 'image/png'].includes(display.type)) display = await encode('image/png');
            if (finished) return;
            resolve(display ? {blob: display, hash: await L.sha(display), type: display.type, duration} : null);
          } catch (e) { reject(e); }
        };
        video.onerror = () => resolve(null);
        video.onloadedmetadata = () => {
          const duration = Number.isFinite(video.duration) ? video.duration : 0;
          try {
            const target = time == null ? Math.min(1, duration * 0.1) : Math.min(Math.max(0, time), Math.max(0, duration - 0.05));
            if (target !== video.currentTime) video.currentTime = target;
            positioned = true;
            draw();
          } catch (e) { reject(e); }
        };
        video.onloadeddata = video.onseeked = draw;
        video.src = url;
      });
    } catch {
      return null;
    } finally {
      finished = true;
      clearTimeout(timeout);
      if (url) URL.revokeObjectURL(url);
      if (video) {
        video.onerror = video.onloadedmetadata = video.onloadeddata = video.onseeked = null;
        video.removeAttribute('src');
        video.load();
      }
    }
  }
  // 串行媒体处理队列：保证手机端（尤其是 iOS Safari）同一时刻仅解码一张大图或视频帧，防止 Canvas 峰值内存 OOM。
  let mediaQueue = Promise.resolve();
  function enqueueMedia(task) {
    const run = mediaQueue.then(task, task);
    mediaQueue = run.catch(() => {});
    return run;
  }
  async function processFile(file, kind = 'photo') {
    return enqueueMedia(async () => {
      L.assert(file && file.size > 0 && file.size <= MAX_MEDIA, '单个文件须大于 0 字节且不超过 64 MiB');
      const original = await L.sha(file);
      const blobs = new Map([[original, file.slice()]]);
      if (kind === 'attachment') return {ref: L.media(file.name, kind, original), blobs};
      if (kind === 'video') {
        const poster = await captureVideoPoster(file);
        if (poster) blobs.set(poster.hash, poster.blob);
        return {ref: L.media(file.name, kind, original, poster?.hash, poster?.type), blobs};
      }
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      let display;
      try {
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, 0.86));
        display = await encode('image/webp');
        if (!display || !['image/webp', 'image/png'].includes(display.type)) display = await encode('image/png');
      } finally {
        bitmap.close();
        canvas.width = 0;
        canvas.height = 0;
      }
      L.assert(display && ['image/webp', 'image/png'].includes(display.type), '照片展示副本生成失败');
      const preview = await L.sha(display);
      blobs.set(preview, display);
      return {ref: L.media(file.name, kind, original, preview, display.type), blobs};
    });
  }
  function parseLegacy(source) {
    const match = /^\uFEFF?\s*window\.TIMELINE_DATA\s*=\s*([\s\S]*?)\s*;?\s*$/.exec(source);
    // The optional BOM is literal and the expression body must be strict JSON.
    const json = match ? match[1] : source.trim();
    const data = JSON.parse(json);
    L.assert(data && [1, 2].includes(data.version) && Array.isArray(data.stages) && Array.isArray(data.events) &&
      (data.version === 1 || Array.isArray(data.persons)), '旧 data.js 缺少幕、瞬间或人物数组');
    return data;
  }
  async function migrate(source, loadFile, makeMedia = processFile) {
    const old = parseLegacy(source), data = L.empty(old.settings?.title || '旧档案迁移');
    data.meta.migratedPrivacy = old.settings?.hidePhotos === true;
    const report = [], blobs = new Map(), persons = new Map(), seenEvents = new Set();
    const issue = (label, message) => report.push(label + '：' + message);
    const text = value => typeof value === 'string' ? value : '';
    const strings = value => Array.isArray(value) ? value.filter(x => typeof x === 'string') : [];
    const unknown = (label, row, fields) => {
      const keys = Object.keys(row).filter(k => !fields.includes(k));
      if (keys.length) issue(label, '未识别字段 ' + keys.join('、'));
    };
    const date = (value, label) => {
      if (value == null || value === '') return '';
      if (L.dateValid(value)) return value;
      issue(label, '日期格式未识别 ' + String(value));
      return '';
    };
    function mediaVisibility(row) {
      return typeof row === 'string' || (row.visible === undefined ? row.hidden !== true : row.visible === true && row.hidden !== true);
    }
    async function addMedia(row, context, kind) {
      if (!row) return null;
      const filePath = typeof row === 'string' ? row : row.file || row.path;
      if (typeof row === 'object') unknown(context, row, ['file','path','name','caption','visible','hidden','kind']);
      if (typeof filePath !== 'string' || !/^(?:(?:photos|avatars|attachments|media)\/)?[^/\\:\x00-\x1f]+$/u.test(filePath) ||
        filePath.split('/').some(part => /^\.+$/.test(part))) {
        issue(context, '无法识别媒体路径');
        return null;
      }
      try {
        const file = await loadFile(filePath);
        L.assert(file, '找不到文件');
        const result = await makeMedia(file, kind);
        result.ref.visible = mediaVisibility(row);
        result.ref.caption = text(row.caption);
        for (const [hash, blob] of result.blobs) blobs.set(hash, blob);
        return result.ref;
      } catch (error) {
        issue(context, (error.name === 'NotFoundError' ? '缺文件' : error.message) + ' ' + filePath);
        return null;
      }
    }
    unknown('档案', old, ['version','settings','stages','events','persons']);
    if (old.settings) unknown('设置', old.settings, ['title','subtitle','hidePhotos']);
    if (old.settings?.subtitle) issue('设置', '旧副标题未迁移');
    for (const [i, s] of old.stages.entries()) {
      L.assert(s && typeof s === 'object' && !Array.isArray(s), '旧幕不是记录');
      const a = L.act(text(s.name) || '旧幕 ' + (i + 1));
      const tag = '幕 ' + (i + 1);
      a.start = date(s.start, tag);
      a.end = date(s.end, tag);
      if (a.start && a.end && L.dateStart(a.start) > L.dateEnd(a.end)) {
        issue(tag, '起止日期颠倒，清空结束日期');
        a.end = '';
      }
      a.summary = text(s.desc);
      a.order = (i + 1) * 1024;
      data.acts.push(a);
      unknown(tag, s, ['id','name','start','end','desc']);
    }
    for (const [i, p] of (old.persons || []).entries()) {
      L.assert(p && typeof p === 'object' && !Array.isArray(p), '旧人物不是记录');
      const tag = '人物 ' + (i + 1);
      const next = L.person(text(p.name).trim() || '旧人物 ' + (i + 1));
      for (const key of ['role','view','hobbies','birthday','contact']) next[key] = text(p[key]);
      next.aliases = strings(p.aliases);
      next.categories = strings(p.categories);
      if (!next.categories.length && text(p.category)) next.categories = [p.category];
      next.starred = p.starred === true;
      next.avatar = await addMedia(p.avatar, tag, 'photo');
      if (p.id != null && !persons.has(p.id)) persons.set(p.id, next.id);
      else issue(tag, '缺少或重复旧人物 ID');
      data.persons.push(next);
      unknown(tag, p, ['id','name','role','view','hobbies','birthday','contact','avatar','aliases','categories','category','starred']);
    }
    for (const [i, e] of old.events.entries()) {
      L.assert(e && typeof e === 'object' && !Array.isArray(e), '旧瞬间不是记录');
      const tag = '瞬间 ' + (i + 1);
      if (e.id == null || seenEvents.has(e.id)) issue(tag, '缺少或重复旧瞬间 ID，分配独立新 ID');
      seenEvents.add(e.id);
      const b = L.beat(text(e.note), null, null, 'import-v060');
      b.title = text(e.title) || b.title;
      b.date = date(e.date, tag);
      b.place = text(e.place);
      b.tags = strings(e.tags);
      b.featured = e.important === true || e.featured === true;
      const matching = b.date ? data.acts.filter(a => a.start && L.dateStart(a.start) <= L.dateEnd(b.date) &&
        (!a.end || L.dateEnd(a.end) >= L.dateStart(b.date))) : [];
      if (matching.length > 1) issue(tag, '匹配多个幕，放入旧顺序中的第一个幕');
      b.actId = matching[0]?.id || null;
      if (!b.actId) issue(tag, '未匹配到幕，放入收件箱');
      b.order = (i + 1) * 1024;
      for (const pid of Array.isArray(e.people) ? e.people : []) {
        if (persons.has(pid)) b.people.push(persons.get(pid));
        else if (old.version === 1 && typeof pid === 'string' && pid.trim()) {
          const p = L.person(pid.trim());
          persons.set(pid, p.id);
          data.persons.push(p);
          b.people.push(p.id);
          issue(tag, '旧文字人物转为可整理的人物条目');
        } else issue(tag, '未识别人物引用 ' + String(pid));
      }
      b.people = [...new Set(b.people)];
      for (const [key, type] of [['photos', 'photo'], ['attachments', 'attachment']]) {
        if (e[key] != null && !Array.isArray(e[key])) issue(tag, key + ' 不是列表');
        for (const row of Array.isArray(e[key]) ? e[key] : []) {
          const ref = await addMedia(row, tag, type);
          if (ref) b.media.push(ref);
          else if (!row) issue(tag, '空媒体引用');
        }
      }
      data.beats.push(b);
      unknown(tag, e, ['id','title','date','place','note','tags','people','important','featured','photos','attachments']);
    }
    L.validate(data);
    return {data, blobs, report};
  }
  return {MAX_MEDIA, MAX_PACKAGE, crc32, zip, unzip, pack, unpack, processFile, captureVideoPoster, parseLegacy, migrate};
})();
