import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverContracts = path.resolve(rootDir, '..', 'tidetrace-server', 'contracts');
const clientContracts = path.join(rootDir, 'contracts');

if (!fs.existsSync(serverContracts)) {
  console.error('Cannot find sibling server contracts directory:', serverContracts);
  process.exit(1);
}

fs.mkdirSync(clientContracts, { recursive: true });
const files = fs.readdirSync(serverContracts).filter((f) => f.endsWith('.json')).sort();
for (const file of files) {
  const src = path.join(serverContracts, file);
  const dst = path.join(clientContracts, file);
  const next = fs.readFileSync(src, 'utf8');
  const prev = fs.existsSync(dst) ? fs.readFileSync(dst, 'utf8') : null;
  if (next !== prev) {
    fs.writeFileSync(dst, next, 'utf8');
    console.log('UPDATED:', `contracts/${file}`);
  } else {
    console.log('UP-TO-DATE:', `contracts/${file}`);
  }
}
