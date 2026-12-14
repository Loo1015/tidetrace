import {
  type ArchiveDocument,
  type LegacyMigrationResult,
  MAX_PACKAGE,
  type MediaFileInput,
  type UnpackedArchive,
  ingestMediaFile,
  migrateLegacyArchive,
  packArchiveBlob,
  unpackArchive,
} from '@tidetrace/core';
import { type ChangeEvent, useEffect, useState } from 'react';
import { createBrowserMediaTranscoder } from '../../adapters';
import { sanitizeFileStem } from '../../lib/archive-helpers';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface ArchiveBackupSectionProps {
  readonly archive: ArchiveDocument;
}

interface CompanionIndex {
  readonly byRelPath: ReadonlyMap<string, File>;
  readonly byBasename: ReadonlyMap<string, File | 'ambiguous'>;
}

function normalizeLegacyPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');
}

function buildCompanionIndex(files: readonly File[]): CompanionIndex {
  const byRelPath = new Map<string, File>();
  const byBasename = new Map<string, File | 'ambiguous'>();

  for (const file of files) {
    const webkitRel = 'webkitRelativePath' in file && typeof file.webkitRelativePath === 'string'
      ? file.webkitRelativePath
      : '';
    if (webkitRel) {
      const norm = normalizeLegacyPath(webkitRel);
      byRelPath.set(norm, file);
      const slash = norm.indexOf('/');
      if (slash >= 0) {
        const stripped = norm.slice(slash + 1);
        if (stripped) byRelPath.set(stripped, file);
      }
    }
    const base = file.name;
    const prev = byBasename.get(base);
    if (prev === undefined) byBasename.set(base, file);
    else if (prev !== file) byBasename.set(base, 'ambiguous');
  }

  return { byRelPath, byBasename };
}

export function ArchiveBackupSection({ archive }: ArchiveBackupSectionProps) {
  const storeKind = useArchiveStore((s) => s.storeKind);
  const readOnly = useArchiveStore((s) => s.readOnly);
  const getMediaBytes = useArchiveStore((s) => s.getMediaBytes);
  const importArchiveBundle = useArchiveStore((s) => s.importArchiveBundle);
  const openBrowserArchive = useArchiveStore((s) => s.openBrowserArchive);
  const setPrivateMode = useUiStore((s) => s.setPrivateMode);
  const pushToast = useUiStore((s) => s.pushToast);

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [stagedZip, setStagedZip] = useState<UnpackedArchive | null>(null);

  const [companionFiles, setCompanionFiles] = useState<File[]>([]);
  const [migrating, setMigrating] = useState(false);
  const [stagedLegacy, setStagedLegacy] = useState<LegacyMigrationResult | null>(null);

  // 切换档案时清理待确认的导入预览
  useEffect(() => {
    setStagedZip(null);
    setStagedLegacy(null);
  }, [archive.archiveId]);

  // B7.1：ZIP 导出即使在只读模式下也始终可用；延迟释放 ObjectURL 避免浏览器下载竞态
  const handleExportZip = async (): Promise<void> => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await packArchiveBlob(archive, getMediaBytes);
      const stem = sanitizeFileStem(archive.meta.title);
      const filename = `${stem}-backup.zip`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1500);
      pushToast({ message: `已导出便携备份「${filename}」`, tone: 'success' });
    } catch (err) {
      pushToast({
        message: `导出 ZIP 失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePickZip = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    try {
      if (!file) return;
      if (file.size <= 0 || file.size > MAX_PACKAGE) {
        pushToast({ message: '备份包须大于 0 字节且不超过 512 MiB', tone: 'warn' });
        return;
      }
      setImporting(true);
      const unpacked = await unpackArchive(file);
      setStagedZip(unpacked);
      pushToast({ message: `已校验备份「${unpacked.data.meta.title}」，请确认导入`, tone: 'info' });
    } catch (err) {
      setStagedZip(null);
      pushToast({
        message: `ZIP 校验失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      input.value = '';
      setImporting(false);
    }
  };

  const handleConfirmZipImport = async (): Promise<void> => {
    if (!stagedZip || readOnly || importing) return;
    setImporting(true);
    try {
      await importArchiveBundle(stagedZip.data, stagedZip.media, '导入 ZIP 备份');
      const title = stagedZip.data.meta.title;
      setStagedZip(null);
      pushToast({ message: `已导入备份「${title}」`, tone: 'success' });
    } catch (err) {
      pushToast({
        message: `导入备份失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setImporting(false);
    }
  };

  const handlePickCompanions = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length === 0) return;
    setCompanionFiles(files);
    pushToast({ message: `已暂存 ${files.length} 个旧版随附媒体文件`, tone: 'info' });
  };

  const handlePickLegacyData = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    try {
      if (!file) return;
      setMigrating(true);
      const source = await file.text();
      const index = buildCompanionIndex(companionFiles);
      const transcoder = createBrowserMediaTranscoder();

      const loadFile = async (relativePath: string): Promise<MediaFileInput | null> => {
        const normalized = normalizeLegacyPath(relativePath);
        let matched = index.byRelPath.get(normalized);
        if (!matched) {
          const base = normalized.split('/').pop() ?? normalized;
          const byBase = index.byBasename.get(base);
          if (byBase && byBase !== 'ambiguous') matched = byBase;
        }
        if (!matched) return null;
        return {
          name: matched.name,
          bytes: new Uint8Array(await matched.arrayBuffer()),
          mime: matched.type || undefined,
        };
      };

      const result = await migrateLegacyArchive(source, loadFile, (f, kind) =>
        ingestMediaFile(f, kind, transcoder),
      );
      setStagedLegacy(result);
      pushToast({
        message: `旧版 data.js 预演完成（${result.data.beats.length} 条瞬间），请确认导入`,
        tone: 'info',
      });
    } catch (err) {
      setStagedLegacy(null);
      pushToast({
        message: `解析旧版 data.js 失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      input.value = '';
      setMigrating(false);
    }
  };

  const handleConfirmLegacyImport = async (): Promise<void> => {
    if (!stagedLegacy || readOnly || migrating) return;
    setMigrating(true);
    try {
      await importArchiveBundle(stagedLegacy.data, stagedLegacy.media, '迁移旧版 data.js');
      if (stagedLegacy.data.meta.migratedPrivacy) {
        setPrivateMode(true);
      }
      const title = stagedLegacy.data.meta.title;
      setStagedLegacy(null);
      setCompanionFiles([]);
      pushToast({ message: `已迁入旧版档案「${title}」`, tone: 'success' });
    } catch (err) {
      pushToast({
        message: `迁入旧版档案失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setMigrating(false);
    }
  };

  return (
    <section className="tt-card tt-card-glass archive-card" aria-label="备份导出与导入迁移">
      <h2 className="tt-card-title">便携备份与旧版迁移</h2>

      <div className="archive-backup-row">
        <div>
          <h3 className="archive-sub-title">导出可移植 ZIP 备份</h3>
          <p className="tt-card-meta">
            打包完整 archive.json、全部照片/视频原件与 SHA-256 清单，可离线归档或跨设备恢复。
          </p>
        </div>
        <button
          type="button"
          className="tt-btn primary"
          disabled={exporting}
          onClick={() => void handleExportZip()}
        >
          {exporting ? '正在打包…' : '导出便携 ZIP 备份'}
        </button>
      </div>

      {storeKind === 'memory' ? (
        <div className="banner warn archive-memory-warn" role="alert">
          <span>
            当前处于示例内存存档，导入或迁移内容仅在本次会话有效、刷新后不会持久化。建议先切至浏览器本地存档。
          </span>
          <button
            type="button"
            className="tt-btn primary"
            onClick={() => void openBrowserArchive({ createFresh: false, navigate: false })}
          >
            先切到浏览器本地存档
          </button>
        </div>
      ) : null}

      <div className="archive-divider-grid">
        <div className="archive-sub-panel">
          <h3 className="archive-sub-title">从 ZIP 备份恢复</h3>
          <p className="tt-card-meta">
            选择汐迹导出的 .zip 文件，系统会先完整校验 SHA-256 哈希与结构，再由你确认覆盖导入。
          </p>
          <label className={importing ? 'tt-btn is-disabled' : 'tt-btn'}>
            <span>{importing ? '正在校验…' : '选择 ZIP 备份文件'}</span>
            <input
              type="file"
              className="desk-file-input"
              accept=".zip"
              disabled={importing}
              onChange={(e) => void handlePickZip(e)}
            />
          </label>

          {stagedZip ? (
            <div className="archive-preview-box">
              <p className="archive-preview-title">待导入备份：{stagedZip.data.meta.title}</p>
              <p className="tt-card-meta">
                {stagedZip.data.acts.length} 幕 · {stagedZip.data.beats.length} 条瞬间 ·{' '}
                {stagedZip.data.persons.length} 位人物 · {stagedZip.media.size} 个媒体文件
              </p>
              {stagedZip.fixes.length > 0 ? (
                <ul className="archive-diag-list">
                  {stagedZip.fixes.map((fix, idx) => (
                    <li key={`${idx}-${fix}`}>{fix}</li>
                  ))}
                </ul>
              ) : null}
              <div className="tt-card-actions">
                <button
                  type="button"
                  className="tt-btn primary"
                  disabled={readOnly || importing}
                  onClick={() => void handleConfirmZipImport()}
                >
                  确认导入并覆盖当前档案
                </button>
                <button
                  type="button"
                  className="tt-btn ghost"
                  disabled={importing}
                  onClick={() => setStagedZip(null)}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="archive-sub-panel">
          <h3 className="archive-sub-title">迁移旧版 v0.6.0 data.js</h3>
          <p className="tt-card-meta">
            可先选择旧版 photos / avatars 等随附媒体目录或文件，再选取 data.js 执行离线迁移预演。
          </p>
          <div className="tt-card-actions">
            <label className={migrating ? 'tt-btn ghost is-disabled' : 'tt-btn ghost'}>
              <span>
                {companionFiles.length > 0
                  ? `已选 ${companionFiles.length} 个媒体文件`
                  : '1. 选择旧版随附媒体（可选）'}
              </span>
              <input
                type="file"
                className="desk-file-input"
                multiple
                disabled={migrating}
                onChange={handlePickCompanions}
              />
            </label>
            <label className={migrating ? 'tt-btn ghost is-disabled' : 'tt-btn ghost'}>
              <span>选择媒体文件夹</span>
              <input
                ref={(el) => {
                  if (el) el.setAttribute('webkitdirectory', '');
                }}
                type="file"
                className="desk-file-input"
                multiple
                disabled={migrating}
                onChange={handlePickCompanions}
              />
            </label>
            <label className={migrating ? 'tt-btn is-disabled' : 'tt-btn'}>
              <span>{migrating ? '正在迁移…' : '2. 选择旧版 data.js'}</span>
              <input
                type="file"
                className="desk-file-input"
                accept=".js,.json"
                disabled={migrating}
                onChange={(e) => void handlePickLegacyData(e)}
              />
            </label>
          </div>

          {stagedLegacy ? (
            <div className="archive-preview-box">
              <p className="archive-preview-title">待迁移档案：{stagedLegacy.data.meta.title}</p>
              <p className="tt-card-meta">
                {stagedLegacy.data.acts.length} 幕 · {stagedLegacy.data.beats.length} 条瞬间 ·{' '}
                {stagedLegacy.data.persons.length} 位人物 · {stagedLegacy.media.size} 个媒体文件
              </p>
              {stagedLegacy.report.length > 0 ? (
                <ul className="archive-diag-list">
                  {stagedLegacy.report.map((line, idx) => (
                    <li key={`${idx}-${line}`}>{line}</li>
                  ))}
                </ul>
              ) : null}
              <div className="tt-card-actions">
                <button
                  type="button"
                  className="tt-btn primary"
                  disabled={readOnly || migrating}
                  onClick={() => void handleConfirmLegacyImport()}
                >
                  确认导入迁移档案
                </button>
                <button
                  type="button"
                  className="tt-btn ghost"
                  disabled={migrating}
                  onClick={() => setStagedLegacy(null)}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
