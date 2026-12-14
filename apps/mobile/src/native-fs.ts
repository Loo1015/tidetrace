import { assertDomain, decodeUtf8, encodeUtf8, isPlainObject } from '@tidetrace/core';
import { decodeBase64Payload, encodeBase64 } from './runtime.ts';

export interface NativeFileStat {
  readonly size: number;
  readonly kind?: 'file' | 'directory';
}

export interface NativeFilesystemDriver {
  readText(path: string): Promise<string | null>;
  writeText(path: string, content: string): Promise<void>;
  readBinary(path: string): Promise<Uint8Array | null>;
  writeBinary(path: string, bytes: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  stat?(path: string): Promise<NativeFileStat | null>;
  listDir(path: string): Promise<readonly string[]>;
  deleteFile?(path: string): Promise<void>;
}

export interface CapacitorFileInfoLike {
  readonly name: string;
  readonly type?: string;
  readonly size?: number;
}

export interface CapacitorFilesystemPluginLike {
  readFile(opts: {
    path: string;
    directory?: string;
    encoding?: string;
  }): Promise<{ data: string | Blob }>;
  writeFile(opts: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
    recursive?: boolean;
  }): Promise<unknown>;
  stat(opts: {
    path: string;
    directory?: string;
  }): Promise<{ type?: string; size?: number; uri?: string }>;
  readdir(opts: {
    path: string;
    directory?: string;
  }): Promise<{ files: ReadonlyArray<string | CapacitorFileInfoLike> }>;
  deleteFile?(opts: { path: string; directory?: string }): Promise<unknown>;
}

export interface CapacitorFilesystemDriverOptions {
  readonly rootDir?: string;
  readonly directory?: string;
}

const DEFAULT_ROOT_DIR = 'tidetrace-archive';
const DEFAULT_DIRECTORY = 'DATA';
const NOT_FOUND_MESSAGE_RE = /does not exist|not found/i;

function validateRelativeSegments(input: string, label: string, allowEmpty: boolean): string {
  assertDomain(typeof input === 'string', `${label}必须为字符串`);
  if (input === '') {
    assertDomain(allowEmpty, `${label}不能为空`);
    return '';
  }
  assertDomain(input.trim().length > 0, `${label}不能为空`);
  assertDomain(
    !input.includes('\\') &&
      !input.includes('\0') &&
      !input.includes(':') &&
      !input.startsWith('/') &&
      !input.endsWith('/'),
    `非法${label}：${input}`,
  );
  const segments = input.split('/');
  for (const segment of segments) {
    assertDomain(
      segment.length > 0 && segment !== '.' && segment !== '..',
      `非法${label}：${input}`,
    );
  }
  return segments.join('/');
}

export function resolveSafeRelativePath(rootDir: string, relPath: string): string {
  const safeRoot = validateRelativeSegments(rootDir, '根目录路径', false);
  if (relPath === '') return safeRoot;
  const safeRel = validateRelativeSegments(relPath, '相对路径', false);
  return `${safeRoot}/${safeRel}`;
}

export function isNotFoundError(err: unknown): boolean {
  if (err == null) return false;
  if (typeof err === 'string') {
    return (
      err.includes('ENOENT') ||
      err.includes('OS-PLUG-FILE-0008') ||
      NOT_FOUND_MESSAGE_RE.test(err)
    );
  }

  let name = '';
  let code = '';
  let message = '';

  if (err instanceof Error) {
    name = err.name;
    message = err.message;
  }
  if (isPlainObject(err) || err instanceof Error) {
    const rec = err as unknown as Record<string, unknown>;
    if (!name && typeof rec.name === 'string') name = rec.name;
    if (typeof rec.code === 'string') code = rec.code;
    if (!message && typeof rec.message === 'string') message = rec.message;
  }

  if (name === 'NotFoundError') return true;
  if (code === 'ENOENT' || code === 'OS-PLUG-FILE-0008') return true;
  if (message && (NOT_FOUND_MESSAGE_RE.test(message) || message.includes('OS-PLUG-FILE-0008'))) {
    return true;
  }
  return false;
}

function assertCapacitorFilesystemPlugin(plugin: unknown): asserts plugin is CapacitorFilesystemPluginLike {
  assertDomain(isPlainObject(plugin), 'Capacitor Filesystem 插件对象无效');
  assertDomain(typeof plugin.readFile === 'function', 'Capacitor Filesystem 缺少 readFile');
  assertDomain(typeof plugin.writeFile === 'function', 'Capacitor Filesystem 缺少 writeFile');
  assertDomain(typeof plugin.stat === 'function', 'Capacitor Filesystem 缺少 stat');
  assertDomain(typeof plugin.readdir === 'function', 'Capacitor Filesystem 缺少 readdir');
  if (plugin.deleteFile !== undefined) {
    assertDomain(typeof plugin.deleteFile === 'function', 'Capacitor Filesystem deleteFile 必须为函数');
  }
}

export function createCapacitorFilesystemDriver(
  plugin: CapacitorFilesystemPluginLike,
  options: CapacitorFilesystemDriverOptions = {},
): NativeFilesystemDriver {
  assertCapacitorFilesystemPlugin(plugin);
  const rootDir = resolveSafeRelativePath(options.rootDir ?? DEFAULT_ROOT_DIR, '');
  const directory = options.directory ?? DEFAULT_DIRECTORY;
  assertDomain(typeof directory === 'string' && directory.trim().length > 0, 'Filesystem directory 无效');

  const stat = async (relPath: string): Promise<NativeFileStat | null> => {
    const path = resolveSafeRelativePath(rootDir, relPath);
    try {
      const info = await plugin.stat({ path, directory });
      const size =
        typeof info.size === 'number' && Number.isFinite(info.size) && info.size >= 0
          ? info.size
          : 0;
      if (info.type === 'file' || info.type === 'directory') {
        return { size, kind: info.type };
      }
      return { size };
    } catch (err) {
      if (isNotFoundError(err)) return null;
      throw err;
    }
  };

  const driver: NativeFilesystemDriver = {
    async readText(relPath: string): Promise<string | null> {
      const path = resolveSafeRelativePath(rootDir, relPath);
      try {
        const res = await plugin.readFile({ path, directory, encoding: 'utf8' });
        if (typeof res.data === 'string') return res.data;
        if (typeof Blob !== 'undefined' && res.data instanceof Blob) {
          return res.data.text();
        }
        throw new Error(`Filesystem.readFile 返回未知文本类型：${path}`);
      } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
      }
    },

    async writeText(relPath: string, content: string): Promise<void> {
      const path = resolveSafeRelativePath(rootDir, relPath);
      await plugin.writeFile({
        path,
        data: content,
        directory,
        encoding: 'utf8',
        recursive: true,
      });
    },

    async readBinary(relPath: string): Promise<Uint8Array | null> {
      const path = resolveSafeRelativePath(rootDir, relPath);
      try {
        const res = await plugin.readFile({ path, directory });
        if (typeof res.data === 'string') {
          return decodeBase64Payload(res.data);
        }
        if (typeof Blob !== 'undefined' && res.data instanceof Blob) {
          return new Uint8Array(await res.data.arrayBuffer());
        }
        throw new Error(`Filesystem.readFile 返回未知二进制类型：${path}`);
      } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
      }
    },

    async writeBinary(relPath: string, bytes: Uint8Array): Promise<void> {
      const path = resolveSafeRelativePath(rootDir, relPath);
      await plugin.writeFile({
        path,
        data: encodeBase64(bytes),
        directory,
        recursive: true,
      });
    },

    async exists(relPath: string): Promise<boolean> {
      return (await stat(relPath)) !== null;
    },

    stat,

    async listDir(relPath: string): Promise<readonly string[]> {
      const path = resolveSafeRelativePath(rootDir, relPath);
      try {
        const res = await plugin.readdir({ path, directory });
        const entries = Array.isArray(res.files) ? res.files : [];
        return entries
          .map((entry) => (typeof entry === 'string' ? entry : entry.name))
          .filter((name): name is string => typeof name === 'string' && name.length > 0);
      } catch (err) {
        if (isNotFoundError(err)) return [];
        throw err;
      }
    },
  };

  if (typeof plugin.deleteFile === 'function') {
    const deleteFn = plugin.deleteFile.bind(plugin);
    driver.deleteFile = async (relPath: string): Promise<void> => {
      const path = resolveSafeRelativePath(rootDir, relPath);
      try {
        await deleteFn({ path, directory });
      } catch (err) {
        if (isNotFoundError(err)) return;
        throw err;
      }
    };
  }

  return driver;
}

export function createMemoryNativeFsDriver(rootDir = DEFAULT_ROOT_DIR): NativeFilesystemDriver {
  const safeRoot = resolveSafeRelativePath(rootDir, '');
  const files = new Map<string, Uint8Array>();

  const hasDirectoryPrefix = (fullPath: string): boolean => {
    const prefix = `${fullPath}/`;
    for (const key of files.keys()) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  };

  return {
    async readText(relPath: string): Promise<string | null> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      const bytes = files.get(fullPath);
      return bytes !== undefined ? decodeUtf8(bytes) : null;
    },

    async writeText(relPath: string, content: string): Promise<void> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      files.set(fullPath, encodeUtf8(content));
    },

    async readBinary(relPath: string): Promise<Uint8Array | null> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      const bytes = files.get(fullPath);
      return bytes !== undefined ? bytes.slice() : null;
    },

    async writeBinary(relPath: string, bytes: Uint8Array): Promise<void> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      files.set(fullPath, bytes.slice());
    },

    async exists(relPath: string): Promise<boolean> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      return files.has(fullPath) || hasDirectoryPrefix(fullPath);
    },

    async stat(relPath: string): Promise<NativeFileStat | null> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      const bytes = files.get(fullPath);
      if (bytes !== undefined) {
        return { size: bytes.byteLength, kind: 'file' };
      }
      if (hasDirectoryPrefix(fullPath)) {
        return { size: 0, kind: 'directory' };
      }
      return null;
    },

    async listDir(relPath: string): Promise<readonly string[]> {
      const dirPath = resolveSafeRelativePath(safeRoot, relPath);
      const prefix = `${dirPath}/`;
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        const slash = rest.indexOf('/');
        const child = slash >= 0 ? rest.slice(0, slash) : rest;
        if (child.length > 0) names.add(child);
      }
      return Array.from(names).sort();
    },

    async deleteFile(relPath: string): Promise<void> {
      const fullPath = resolveSafeRelativePath(safeRoot, relPath);
      files.delete(fullPath);
    },
  };
}
