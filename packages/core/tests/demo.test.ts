import { describe, expect, it } from 'vitest';
import {
  DEMO_PHOTO_MANIFEST,
  DEMO_PORTRAIT_MANIFEST,
  buildDemoArchive,
  encodeUtf8,
  listChildren,
  packArchive,
  sha256Hex,
  unpackArchive,
  validateArchive,
} from '../src/index.ts';

describe('@tidetrace/core demo archive builder', () => {
  it('builds a valid offline fictional demo archive with embedded Lin Zhen portrait', async () => {
    const { data, media } = await buildDemoArchive();
    expect(validateArchive(data).fixes).toEqual([]);
    expect(data.meta.fictional).toBe(true);
    expect(data.meta.title).toBe('苏屿的人生记录本');
    expect(data.persons).toHaveLength(10);
    expect(data.acts).toHaveLength(5);
    expect(data.scenes).toHaveLength(3);
    expect(data.beats).toHaveLength(30);
    expect(listChildren(data, 'inbox')).toHaveLength(4);

    // Check explicit onTimeline overrides preserved from v0.2.0-vanilla
    const chenBeat = data.beats.find((b) => b.title.includes('陈老师'));
    const hsrBeat = data.beats.find((b) => b.title.includes('复兴号'));
    expect(chenBeat?.onTimeline).toBe(false);
    expect(hsrBeat?.onTimeline).toBe(true);

    // Check embedded WebP portrait hash integrity
    const linZhen = data.persons.find((p) => p.name === '林真');
    expect(linZhen?.avatar).not.toBeNull();
    const avatarHash = linZhen!.avatar!.original;
    const avatarBytes = media.get(avatarHash);
    expect(avatarBytes).toBeDefined();
    expect(await sha256Hex(avatarBytes!)).toBe(avatarHash);
    // WebP magic header "RIFF....WEBP"
    expect(new TextDecoder().decode(avatarBytes!.subarray(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(avatarBytes!.subarray(8, 12))).toBe('WEBP');
  });

  it('loads all 30 beat photos + 10 portraits via DemoAssetLoader and round-trips through ZIP', async () => {
    expect(DEMO_PHOTO_MANIFEST).toHaveLength(30);
    expect(Object.keys(DEMO_PORTRAIT_MANIFEST)).toHaveLength(9);

    const { data, media } = await buildDemoArchive({
      loadAsset: async (relPath) => ({
        bytes: encodeUtf8(`synthetic-demo-asset:${relPath}`),
        mime: 'image/jpeg',
      }),
    });

    expect(data.beats.every((b) => b.media.length === 1)).toBe(true);
    expect(data.persons.every((p) => p.avatar !== null)).toBe(true);

    // Full portable round-trip
    const zipBytes = await packArchive(data, async (hash) => media.get(hash));
    const unpacked = await unpackArchive(zipBytes);
    expect(unpacked.fixes).toEqual([]);
    expect(unpacked.data.beats).toHaveLength(30);
    expect(unpacked.media.size).toBe(media.size);
  });

  it('throws descriptive error if required portrait fails to load', async () => {
    await expect(
      buildDemoArchive({
        loadAsset: async () => null,
        requirePortraits: true,
      }),
    ).rejects.toThrow('虚构示例头像读取失败');
  });
});
