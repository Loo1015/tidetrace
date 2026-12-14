import { ingestMediaFile } from '@tidetrace/core';
import { describe, expect, it, vi } from 'vitest';
import {
  type CapacitorAppPluginLike,
  type CapacitorPluginListenerHandle,
  MOBILE_SHELL_STATUS,
  MobileNavigationStack,
  type NativeMediaPluginDriver,
  NativeMediaTranscoder,
  NativePhotoPicker,
  type NativePhotoPickerDriver,
  type PopStateTargetLike,
  bindCapacitorBackButton,
  bindWindowPopState,
  classifyMobileMediaKind,
  createCapacitorMediaPluginDriver,
  createCapacitorPhotoPickerDriver,
  decodeBase64Payload,
  detectMobileRuntime,
  encodeBase64,
} from '../src/index.ts';

function buildMinimalExifJpeg(dateTimeOriginal: string, cameraModel: string): Uint8Array {
  const tiff = new ArrayBuffer(512);
  const view = new DataView(tiff);
  const bytes = new Uint8Array(tiff);
  view.setUint16(0, 0x4949, false);
  view.setUint16(2, 0x002a, true);
  view.setUint32(4, 8, true);

  let heap = 256;
  const writeAscii = (text: string): { offset: number; count: number } => {
    const start = heap;
    for (let i = 0; i < text.length; i++) bytes[heap++] = text.charCodeAt(i);
    bytes[heap++] = 0;
    return { offset: start, count: text.length + 1 };
  };

  const modelStr = writeAscii(cameraModel);
  const dtStr = writeAscii(dateTimeOriginal);
  const exifIfdOffset = 128;

  view.setUint16(8, 2, true);
  view.setUint16(10, 0x0110, true);
  view.setUint16(12, 2, true);
  view.setUint32(14, modelStr.count, true);
  view.setUint32(18, modelStr.offset, true);
  view.setUint16(22, 0x8769, true);
  view.setUint16(24, 4, true);
  view.setUint32(26, 1, true);
  view.setUint32(30, exifIfdOffset, true);
  view.setUint32(34, 0, true);

  view.setUint16(exifIfdOffset, 1, true);
  view.setUint16(exifIfdOffset + 2, 0x9003, true);
  view.setUint16(exifIfdOffset + 4, 2, true);
  view.setUint32(exifIfdOffset + 6, dtStr.count, true);
  view.setUint32(exifIfdOffset + 10, dtStr.offset, true);
  view.setUint32(exifIfdOffset + 14, 0, true);

  const app1Len = 8 + heap;
  const jpeg = new Uint8Array(4 + app1Len + 2);
  jpeg.set([0xff, 0xd8, 0xff, 0xe1, (app1Len >>> 8) & 0xff, app1Len & 0xff], 0);
  jpeg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
  jpeg.set(bytes.subarray(0, heap), 12);
  jpeg.set([0xff, 0xd9], 12 + heap);
  return jpeg;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

describe('runtime bridge and 3-byte-aligned Base64', () => {
  it('exports adapters-ready status and roundtrips Base64 across chunk boundaries', () => {
    expect(MOBILE_SHELL_STATUS).toBe('adapters-ready');

    for (const len of [0, 1, 2, 3, 4, 24575, 24576, 24577, 100_000]) {
      const input = new Uint8Array(len);
      for (let i = 0; i < len; i++) input[i] = (i * 131 + 17) & 0xff;
      const encoded = encodeBase64(input);
      const firstEq = encoded.indexOf('=');
      if (firstEq !== -1) expect(firstEq).toBeGreaterThanOrEqual(encoded.length - 2);
      expect(bytesEqual(decodeBase64Payload(encoded), input)).toBe(true);
    }

    const sample = new Uint8Array([72, 105, 33]);
    expect(decodeBase64Payload(`data:image/png;base64,${encodeBase64(sample)}`)).toEqual(sample);
    expect(decodeBase64Payload('')).toEqual(new Uint8Array(0));
    expect(decodeBase64Payload('   ')).toEqual(new Uint8Array(0));
  });

  it('normalizes iOS/Android/Web runtime, honors isPluginAvailable, and blocks prototype keys', () => {
    const webRt = detectMobileRuntime({});
    expect(webRt.platform).toBe('web');
    expect(webRt.isNative).toBe(false);
    expect(webRt.hasPlugin('Filesystem')).toBe(false);
    expect(webRt.getPlugin('Filesystem')).toBeNull();

    const fsPlugin = { readFile: vi.fn() };
    const iosRt = detectMobileRuntime({
      Capacitor: {
        getPlatform: () => ' IOS ',
        isNativePlatform: () => true,
        isPluginAvailable: (name: string) => name === 'Filesystem',
        Plugins: { Filesystem: fsPlugin, Hidden: { noop: true } },
      },
    });
    expect(iosRt.platform).toBe('ios');
    expect(iosRt.isNative).toBe(true);
    expect(iosRt.hasPlugin('Filesystem')).toBe(true);
    expect(iosRt.getPlugin('Filesystem')).toBe(fsPlugin);
    expect(iosRt.hasPlugin('Hidden')).toBe(false);
    expect(iosRt.getPlugin('Hidden')).toBeNull();

    const androidRt = detectMobileRuntime({
      Capacitor: { getPlatform: () => 'Android', Plugins: { App: { addListener: vi.fn() } } },
    });
    expect(androidRt.platform).toBe('android');
    expect(androidRt.isNative).toBe(true);
    expect(androidRt.hasPlugin('App')).toBe(true);

    for (const key of ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(iosRt.hasPlugin(key)).toBe(false);
      expect(iosRt.getPlugin(key)).toBeNull();
      expect(androidRt.hasPlugin(key)).toBe(false);
      expect(androidRt.getPlugin(key)).toBeNull();
    }
  });
});

describe('NativeMediaTranscoder', () => {
  it('runs ingestMediaFile without queue deadlock, serializes direct calls (peak === 1), and clamps 1080p transcode', async () => {
    let active = 0;
    let peak = 0;
    const previewOut = encodeBase64(new Uint8Array([1, 2, 3, 4]));
    const videoOut = encodeBase64(new Uint8Array([5, 6, 7, 8, 9]));
    let lastReq: { maxShortEdge: number; maxBitrateKbps: number; codec: string } | null = null;
    const wait = () => new Promise<void>((r) => setTimeout(r, 8));

    const driver: NativeMediaPluginDriver = {
      async encodePhotoPreview() {
        active += 1;
        peak = Math.max(peak, active);
        await wait();
        active -= 1;
        return { base64: previewOut, mime: 'image/webp', width: 1600, height: 1200 };
      },
      async captureVideoPoster() {
        active += 1;
        peak = Math.max(peak, active);
        await wait();
        active -= 1;
        return { base64: previewOut, mime: 'image/jpeg', durationSec: 12.5 };
      },
      async transcodeVideo1080p(req) {
        lastReq = { maxShortEdge: req.maxShortEdge, maxBitrateKbps: req.maxBitrateKbps, codec: req.codec };
        active += 1;
        peak = Math.max(peak, active);
        await wait();
        active -= 1;
        return {
          base64: videoOut,
          mime: 'video/mp4',
          width: 1920,
          height: 1080,
          durationSec: 12.5,
          codec: 'h264',
          posterBase64: previewOut,
          posterMime: 'image/webp',
        };
      },
    };

    const transcoder = new NativeMediaTranscoder(driver);
    const ingestedPhoto = await ingestMediaFile(
      { name: 'sea.jpg', bytes: new Uint8Array([9, 8, 7, 6]), mime: 'image/jpeg' },
      'photo',
      transcoder,
    );
    expect(ingestedPhoto.ref.kind).toBe('photo');
    expect(ingestedPhoto.ref.previewType).toBe('image/webp');
    expect(ingestedPhoto.media.size).toBe(2);

    peak = 0;
    const raw = new Uint8Array([4, 3, 2, 1]);
    await Promise.all([
      transcoder.encodePhotoPreview(raw, 'a.jpg', 'image/jpeg'),
      transcoder.captureVideoPoster(raw, 'b.mp4', 'video/mp4'),
      transcoder.transcodeVideo1080p(raw, 'c.mov', 'video/quicktime', {
        maxShortEdge: 2160,
        maxBitrateKbps: 50_000,
      }),
    ]);
    expect(peak).toBe(1);
    expect(lastReq).toEqual({ maxShortEdge: 1080, maxBitrateKbps: 20_000, codec: 'h264' });

    const ingestedVideo = await transcoder.ingestTranscodedVideo(
      { name: 'clip.mov', bytes: raw, mime: 'video/quicktime' },
      { maxShortEdge: 100, codec: 'hevc' },
    );
    expect(lastReq).toEqual({ maxShortEdge: 240, maxBitrateKbps: 4500, codec: 'hevc' });
    expect(ingestedVideo.ref.kind).toBe('video');
    expect(ingestedVideo.ref.previewType).toBe('image/webp');
    expect(ingestedVideo.media.size).toBe(2);
    expect(ingestedVideo.video.width).toBe(1920);
  });

  it('rejects invalid MIME, 0-byte outputs, and incomplete plugin drivers', async () => {
    expect(() => createCapacitorMediaPluginDriver({})).toThrow('encodePhotoPreview');
    const transcoder = new NativeMediaTranscoder({
      async encodePhotoPreview() {
        return { base64: encodeBase64(new Uint8Array([1])), mime: 'image/svg+xml' };
      },
      async captureVideoPoster() {
        return { base64: '', mime: 'image/webp' };
      },
      async transcodeVideo1080p() {
        return {
          base64: encodeBase64(new Uint8Array([1, 2])),
          mime: 'application/octet-stream',
          width: 1920,
          height: 1080,
          durationSec: 3,
        };
      },
    });
    const bytes = new Uint8Array([1, 2, 3]);
    await expect(transcoder.encodePhotoPreview(bytes, 'x.jpg')).rejects.toThrow('MIME');
    await expect(transcoder.captureVideoPoster(bytes, 'x.mp4')).rejects.toThrow('Base64');
    await expect(transcoder.transcodeVideo1080p(bytes, 'x.mp4')).rejects.toThrow('MIME');
  });
});

describe('NativePhotoPicker', () => {
  it('short-circuits denied permission and supports limited/permissionless with EXIF and HEIC fallback', async () => {
    const pickSpy = vi.fn<NativePhotoPickerDriver['pickMedia']>();
    const deniedPicker = new NativePhotoPicker({
      checkPermission: async () => 'denied',
      pickMedia: pickSpy,
    });
    expect(await deniedPicker.pickMedia({ maxCount: 3 })).toEqual({
      assets: [],
      permissionState: 'denied',
      exifSummary: null,
    });
    expect(pickSpy).not.toHaveBeenCalled();

    const exifJpeg = buildMinimalExifJpeg('2026:08:15 19:20:00', 'iPhone 16 Pro');
    const heicBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);

    for (const perm of ['limited', 'permissionless'] as const) {
      const picker = new NativePhotoPicker(
        createCapacitorPhotoPickerDriver({
          checkPermission: async () => perm,
          pickMedia: async () => ({
            assets: [
              { name: '../DCIM/sunset.jpg', bytes: exifJpeg, mime: 'image/jpeg', width: 4032, height: 3024 },
              {
                name: 'IMG_002.HEIC',
                base64: encodeBase64(heicBytes),
                mime: 'image/heic',
                capturedAt: '2026-08-14T10:15:00Z',
                lat: 30.5728,
                lng: 104.0668,
                camera: 'Apple iPhone',
              },
              { name: 'icon.svg', bytes: new Uint8Array([60, 115, 118, 103, 62]), mime: 'image/svg+xml' },
              { name: 'extra.jpg', bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' },
            ],
          }),
        }),
      );

      const res = await picker.pickMedia({ maxCount: 3 });
      expect(res.permissionState).toBe(perm);
      expect(res.assets).toHaveLength(3);
      expect(res.assets[0]?.file.name).toBe('sunset.jpg');
      expect(res.assets[0]?.exif?.date).toBe('2026-08-15');
      expect(res.assets[0]?.exif?.camera).toBe('iPhone 16 Pro');
      expect(res.assets[1]?.kind).toBe('photo');
      expect(res.assets[1]?.exif?.date).toBe('2026-08-14');
      expect(res.assets[1]?.exif?.place).toBe('成都');
      expect(res.assets[2]?.kind).toBe('attachment');
      expect(res.exifSummary?.date).toBe('2026-08-14');
      expect(res.exifSummary?.place).toBe('成都');
    }

    expect(classifyMobileMediaKind('image/svg+xml', 'pic.png')).toBe('attachment');
    expect(classifyMobileMediaKind('video/mp4', 'clip.mp4')).toBe('video');
    expect(classifyMobileMediaKind(undefined, 'live.HEIC')).toBe('photo');
  });

  it('normalizes incoming share payloads, clears share queue, and returns null when empty', async () => {
    const clearSpy = vi.fn(async () => {});
    let sharePayload: { text?: string; assets?: { name: string; bytes: Uint8Array; mime: string }[] } | null = {
      text: '  路过春熙路  ',
      assets: [{ name: 'share.jpg', bytes: buildMinimalExifJpeg('2026:10:01 12:00:00', 'Sony A7'), mime: 'image/jpeg' }],
    };

    const picker = new NativePhotoPicker({
      checkPermission: async () => 'permissionless',
      pickMedia: async () => ({ assets: [] }),
      getIncomingShare: async () => sharePayload,
      clearIncomingShare: clearSpy,
    });

    const consumed = await picker.consumeSharePayload();
    expect(consumed?.text).toBe('路过春熙路');
    expect(consumed?.items).toHaveLength(1);
    expect(consumed?.files).toHaveLength(1);
    expect(consumed?.exifSummary?.camera).toBe('Sony A7');
    expect(clearSpy).toHaveBeenCalledTimes(1);

    sharePayload = { text: '   ', assets: [] };
    expect(await picker.consumeSharePayload()).toBeNull();
    sharePayload = null;
    expect(await picker.consumeSharePayload()).toBeNull();
  });
});

describe('MobileNavigationStack and native back bindings', () => {
  it('unwinds in strict layer priority, replaces duplicate ids, and handles re-entrant dismiss safely', () => {
    const stack = new MobileNavigationStack();
    const order: string[] = [];

    expect(stack.handleBackButton()).toBe(false);
    expect(() => stack.push('modal', '   ', () => {})).toThrow();

    stack.push('tab', 'tab-people', () => order.push('tab-people'));
    stack.push('detail', 'detail-1', () => order.push('detail-1'));
    stack.push('drawer', 'drawer-1', () => {
      stack.remove('drawer-1');
      order.push('drawer-1');
    });
    const staleUnsub = stack.push('modal', 'modal-1', () => order.push('stale-modal'));
    stack.push('modal', 'modal-1', () => order.push('fresh-modal'));
    staleUnsub();
    stack.push('lightbox', 'lightbox-1', () => order.push('lightbox-1'));

    expect(stack.size()).toBe(5);
    expect(stack.peek()).toEqual({ layer: 'lightbox', id: 'lightbox-1' });
    for (let i = 0; i < 5; i++) expect(stack.handleBackButton()).toBe(true);
    expect(stack.handleBackButton()).toBe(false);
    expect(order).toEqual(['lightbox-1', 'fresh-modal', 'drawer-1', 'detail-1', 'tab-people']);
  });

  it('auto-removes Capacitor backButton listener on early unbind before registration resolves and binds popstate', async () => {
    const stack = new MobileNavigationStack();
    const removeSpy = vi.fn();
    let resolveHandle!: (handle: CapacitorPluginListenerHandle) => void;
    let capturedListener!: (event: { canGoBack: boolean }) => void;

    const appPlugin: CapacitorAppPluginLike = {
      addListener(_eventName, listener) {
        capturedListener = listener;
        return new Promise<CapacitorPluginListenerHandle>((resolve) => {
          resolveHandle = resolve;
        });
      },
    };

    const rootSpy = vi.fn();
    const unbind = bindCapacitorBackButton(appPlugin, stack, rootSpy);
    unbind();
    unbind();
    capturedListener({ canGoBack: false });
    expect(rootSpy).not.toHaveBeenCalled();

    resolveHandle({ remove: removeSpy });
    await Promise.resolve();
    await Promise.resolve();
    expect(removeSpy).toHaveBeenCalledTimes(1);

    const listeners = new Set<(event: unknown) => void>();
    const fakeWin: PopStateTargetLike = {
      addEventListener: (_type, fn) => listeners.add(fn),
      removeEventListener: (_type, fn) => listeners.delete(fn),
    };
    const popDismiss = vi.fn();
    const popRoot = vi.fn();
    const unbindPop = bindWindowPopState(fakeWin, stack, popRoot);
    stack.push('drawer', 'ios-drawer', popDismiss);

    for (const fn of listeners) fn({ type: 'popstate' });
    expect(popDismiss).toHaveBeenCalledTimes(1);
    expect(popRoot).not.toHaveBeenCalled();

    for (const fn of listeners) fn({ type: 'popstate' });
    expect(popRoot).toHaveBeenCalledTimes(1);

    unbindPop();
    expect(listeners.size).toBe(0);
  });
});
