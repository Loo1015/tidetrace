import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildDemoArchive, createEmptyArchive, validateArchive } from '../../packages/core/src/index.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('three-repo contracts guard', () => {
  it('locks required OpenAPI and JSON Schema snapshots from tidetrace-server', async () => {
    const openapi = JSON.parse(fs.readFileSync(path.join(rootDir, 'contracts/openapi.v1.json'), 'utf8'));
    const archiveSchema = JSON.parse(fs.readFileSync(path.join(rootDir, 'contracts/archive.v1.schema.json'), 'utf8'));
    const agentSchema = JSON.parse(fs.readFileSync(path.join(rootDir, 'contracts/agent-organize.v1.schema.json'), 'utf8'));
    const minimalFixture = JSON.parse(fs.readFileSync(path.join(rootDir, 'tests/fixtures/minimal-archive.json'), 'utf8'));

    expect(openapi.info?.title).toBe('Tidetrace API');
    expect(openapi.paths?.['/api/health']).toBeDefined();

    const doc = createEmptyArchive('契约校验', false);
    const { data: demoDoc } = await buildDemoArchive();
    for (const candidate of [doc, minimalFixture, demoDoc]) {
      expect(validateArchive(candidate).fixes).toEqual([]);
      for (const requiredKey of archiveSchema.required ?? []) {
        expect(candidate).toHaveProperty(requiredKey);
      }
      for (const key of Object.keys(candidate)) {
        expect(archiveSchema.properties).toHaveProperty(key);
      }
    }

    expect(agentSchema.properties).toHaveProperty('mode');
    expect(agentSchema.properties).toHaveProperty('reply');
    expect(agentSchema.properties).toHaveProperty('draft');
    expect(agentSchema.properties).toHaveProperty('prompts');
  });
});
