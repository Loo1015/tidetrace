import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage', 'android', 'ios', 'playwright-report', 'test-results']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

let failed = false;
const fail = (msg) => {
  console.error('FAIL:', msg);
  failed = true;
};

// 1. 禁止 26MB 桌面完整字体进入 Web 公网目录
const forbiddenFont = path.join(rootDir, 'apps', 'web', 'public', 'fonts', 'LXGWWenKaiScreen.ttf');
if (fs.existsSync(forbiddenFont)) {
  fail('26MB LXGWWenKaiScreen.ttf must not live in apps/web/public/fonts/');
}

// 2. 扫描源码安全红线、CSS @import、单向架构依赖与文件行数告警
const sourceFiles = [
  ...walk(path.join(rootDir, 'packages')),
  ...walk(path.join(rootDir, 'apps')),
].filter((f) => /\.(ts|tsx|js|jsx|css)$/.test(f));

const forbiddenCodeRe = /\b(innerHTML|insertAdjacentHTML|dangerouslySetInnerHTML)\b/;
const cssImportRe = /^\s*@import\b/m;
const externalUrlRe = /https?:\/\/[^\s'"<>)]+/g;

for (const file of sourceFiles) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/).length;

  if (/\.(ts|tsx|js|jsx)$/.test(file)) {
    if (forbiddenCodeRe.test(text)) {
      fail(`Forbidden raw HTML injection pattern in ${rel}`);
    }
    if (lines > 500) {
      console.warn(`WARN: ${rel} has ${lines} lines (> 500 line soft guideline)`);
    }
  }

  if (file.endsWith('.css')) {
    if (cssImportRe.test(text)) {
      fail(`Forbidden CSS @import in ${rel}`);
    }
    const urls = (text.match(externalUrlRe) || []).filter((u) => !u.includes('w3.org/2000/svg'));
    if (urls.length) {
      fail(`External URL found in ${rel}: ${urls.join(', ')}`);
    }
  }

  // 分层单向依赖守卫
  const imports = [...text.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  if (rel.startsWith('packages/core/src/')) {
    for (const spec of imports) {
      if (spec === 'react' || spec === 'react-dom' || spec.startsWith('@tidetrace/engines') || spec.startsWith('@tidetrace/web')) {
        fail(`Layer violation: ${rel} must not import ${spec}`);
      }
    }
  }
  if (rel.startsWith('packages/engines/src/')) {
    for (const spec of imports) {
      if (spec === 'react' || spec === 'react-dom' || spec.startsWith('@tidetrace/web')) {
        fail(`Layer violation: ${rel} must not import ${spec}`);
      }
    }
  }
  const featMatch = rel.match(/^apps\/web\/src\/features\/([^/]+)\//);
  if (featMatch) {
    const ownFeature = featMatch[1];
    for (const spec of imports) {
      const cross = spec.match(/(?:^|\/)features\/([^/]+)\//);
      if (cross && cross[1] !== ownFeature) {
        fail(`Cross-feature internal import in ${rel} -> ${spec}`);
      }
    }
  }
}

// 3. 校验三仓契约快照存在
for (const name of ['openapi.v1.json', 'archive.v1.schema.json', 'agent-organize.v1.schema.json']) {
  if (!fs.existsSync(path.join(rootDir, 'contracts', name))) {
    fail(`Missing contract snapshot: contracts/${name}`);
  }
}

if (failed) process.exit(1);
console.log(`OK architecture guardrails (${sourceFiles.length} source files checked)`);
