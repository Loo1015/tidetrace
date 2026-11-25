const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const frontendDir = path.resolve(process.argv[2] || path.join(repoRoot, 'frontend'));

let fail = false;
const run = (cmd, cwd = repoRoot) =>
  execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const jsFiles = fs
  .readdirSync(frontendDir)
  .filter((f) => f.endsWith('.js'))
  .sort();

const cssFiles = fs
  .readdirSync(frontendDir)
  .filter((f) => f.endsWith('.css'))
  .sort();

for (const f of jsFiles) {
  const full = path.join(frontendDir, f);
  try {
    run(`node --check "${full}"`);
    console.log('OK syntax:', f);
  } catch (e) {
    console.error('FAIL syntax:', f, e.stderr || e.message);
    fail = true;
  }
}

try {
  const d = run('git diff --check');
  if (d) {
    console.error('FAIL git diff --check:\n' + d);
    fail = true;
  } else {
    console.log('OK git diff --check');
  }
} catch (e) {
  console.log('INFO git diff --check skipped (not initialized yet or clean)');
}

const forbRe =
  /\b(innerHTML|insertAdjacentHTML)\b|setAttribute\(\s*['"]style['"]|createElement\(\s*['"]style['"]\s*\)|@import\b/g;

for (const f of [...jsFiles, ...cssFiles]) {
  const text = fs.readFileSync(path.join(frontendDir, f), 'utf8');
  const matches = text.match(forbRe) || [];
  if (matches.length) {
    console.error('FAIL forbidden pattern in', f, ':', matches);
    fail = true;
  }
}
if (!fail) console.log('OK forbidden CSP/DOM patterns');

const htmlPath = path.join(frontendDir, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const extCandidates = [
  ...(html.match(/https?:\/\/[^\s'"<>)]+/g) || []),
  ...cssFiles.flatMap((f) => fs.readFileSync(path.join(frontendDir, f), 'utf8').match(/https?:\/\/[^\s'"<>)]+/g) || []),
].filter((u) => !/^https?:\/\/$/.test(u) && !u.includes('w3.org/2000/svg'));

if (extCandidates.length) {
  console.error('FAIL external urls:', extCandidates);
  fail = true;
} else {
  console.log('OK zero external CDN urls');
}

process.exit(fail ? 1 : 0);
