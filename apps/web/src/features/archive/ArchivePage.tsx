import {
  type ArchiveDocument,
  collectMediaHashes,
  listChildren,
} from '@tidetrace/core';
import { type FormEvent, useMemo, useState } from 'react';
import { isFolderStoreSupported } from '../../adapters';
import { VectorIcon } from '../../components/VectorIcon';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';
import { ArchiveBackupSection } from './ArchiveBackupSection';
import { ArchivePrefsSection } from './ArchivePrefsSection';

export interface ArchivePageProps {
  readonly archive: ArchiveDocument;
}

interface ArchiveTitleFormProps {
  readonly initialTitle: string;
  readonly readOnly: boolean;
  readonly onSave: (nextTitle: string) => Promise<void>;
}

function ArchiveTitleForm({ initialTitle, readOnly, onSave }: ArchiveTitleFormProps) {
  const [title, setTitle] = useState(initialTitle);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly || saving) return;
    const clean = title.trim();
    if (!clean) {
      setError('档案标题不能为空。');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="archive-title-form" onSubmit={(e) => void handleSubmit(e)}>
      <label className="tt-field archive-title-field">
        <span>档案标题</span>
        <div className="archive-title-row">
          <input
            type="text"
            value={title}
            disabled={readOnly || saving}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="例如：苏屿的人生记录本"
          />
          <button type="submit" className="tt-btn primary" disabled={readOnly || saving}>
            {saving ? '保存中…' : '保存标题'}
          </button>
        </div>
      </label>
      {error ? (
        <p className="tt-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function formatHistoryTime(iso: string): string {
  if (!iso) return '时间未知';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('zh-CN', { hour12: false });
}

export function ArchivePage({ archive }: ArchivePageProps) {
  const status = useArchiveStore((s) => s.status);
  const storeKind = useArchiveStore((s) => s.storeKind);
  const storeLabel = useArchiveStore((s) => s.storeLabel);
  const readOnly = useArchiveStore((s) => s.readOnly);
  const version = useArchiveStore((s) => s.version);
  const history = useArchiveStore((s) => s.history);
  const updateArchiveMeta = useArchiveStore((s) => s.updateArchiveMeta);
  const openBrowserArchive = useArchiveStore((s) => s.openBrowserArchive);
  const openFolderArchive = useArchiveStore((s) => s.openFolderArchive);
  const closeArchiveToWelcome = useArchiveStore((s) => s.closeArchiveToWelcome);
  const restoreHistoryVersion = useArchiveStore((s) => s.restoreHistoryVersion);
  const pushToast = useUiStore((s) => s.pushToast);

  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const inboxCount = useMemo(() => listChildren(archive, 'inbox').length, [archive]);
  const mediaCount = useMemo(() => collectMediaHashes(archive).length, [archive]);
  const folderSupported = isFolderStoreSupported();
  const busyLoading = status === 'loading';

  const handleSaveTitle = async (nextTitle: string): Promise<void> => {
    await updateArchiveMeta({ title: nextTitle });
    pushToast({ message: `档案标题已更新为「${nextTitle}」`, tone: 'success' });
  };

  const handleRestore = async (generationId: string, seq: number): Promise<void> => {
    if (readOnly || restoringId !== null) return;
    setRestoringId(generationId);
    try {
      await restoreHistoryVersion(generationId);
      setConfirmRestoreId(null);
      pushToast({ message: `已恢复至快照 #${seq}`, tone: 'success' });
    } catch (err) {
      pushToast({
        message: `恢复快照失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <section className="page-stage archive-stage" aria-labelledby="archive-page-heading">
      <header className="tt-card tt-card-glass page-hero-card">
        <VectorIcon id="constellationCorner" />
        <div className="page-hero-top">
          <div>
            <p className="tt-card-eyebrow">06 · ARCHIVE</p>
            <h1 id="archive-page-heading" className="page-title">
              本地档案与备份
            </h1>
            <p className="page-lead">
              记下由你，带走随你。管理本地存储、便携 ZIP 备份、历史快照与偏好设置。
            </p>
          </div>
          <div className="archive-badges">
            {archive.meta.fictional ? <span className="tt-card-badge">示例档案</span> : null}
            {readOnly ? <span className="tt-card-badge">只读模式</span> : null}
          </div>
        </div>
      </header>

      <div className="archive-grid">
        <section className="tt-card tt-card-glass archive-card" aria-label="档案概览">
          <h2 className="tt-card-title">档案概览</h2>
          <ArchiveTitleForm
            key={`${archive.archiveId}:${archive.meta.title}`}
            initialTitle={archive.meta.title}
            readOnly={readOnly}
            onSave={handleSaveTitle}
          />

          <div className="archive-stats-grid" aria-label="档案统计">
            <div className="archive-stat-item">
              <span className="archive-stat-val">{archive.acts.length}</span>
              <span className="archive-stat-label">幕</span>
            </div>
            <div className="archive-stat-item">
              <span className="archive-stat-val">{archive.scenes.length}</span>
              <span className="archive-stat-label">场</span>
            </div>
            <div className="archive-stat-item">
              <span className="archive-stat-val">{archive.beats.length}</span>
              <span className="archive-stat-label">瞬间</span>
            </div>
            <div className="archive-stat-item">
              <span className="archive-stat-val">{inboxCount}</span>
              <span className="archive-stat-label">收件箱</span>
            </div>
            <div className="archive-stat-item">
              <span className="archive-stat-val">{archive.persons.length}</span>
              <span className="archive-stat-label">人物</span>
            </div>
            <div className="archive-stat-item">
              <span className="archive-stat-val">{mediaCount}</span>
              <span className="archive-stat-label">媒体文件</span>
            </div>
          </div>

          <dl className="tt-card-facts">
            <dt>档案编号</dt>
            <dd>{archive.archiveId}</dd>
            <dt>修订版本</dt>
            <dd>rev {archive.rev}</dd>
            <dt>当前存储</dt>
            <dd>{storeLabel || '本地存储'}</dd>
          </dl>
        </section>

        <section className="tt-card tt-card-glass archive-card" aria-label="存储位置切换">
          <div className="archive-card-head">
            <VectorIcon id="storageLocal" width={20} height={20} />
            <h2 className="tt-card-title">本地存储与切换</h2>
          </div>
          <p className="tt-card-body">
            所有文字、照片与历史快照均完全保存在你的设备本地，可随时在浏览器存档与本地文件夹之间切换。
          </p>
          <div className="tt-card-actions archive-action-col">
            <button
              type="button"
              className="tt-btn primary"
              disabled={storeKind === 'browser' || busyLoading}
              onClick={() => void openBrowserArchive({ createFresh: false, navigate: false })}
            >
              切换至浏览器本地存档
            </button>
            {folderSupported ? (
              <>
                <button
                  type="button"
                  className="tt-btn"
                  disabled={busyLoading}
                  onClick={() => void openFolderArchive({ create: false, navigate: false })}
                >
                  打开本地文件夹档案
                </button>
                <button
                  type="button"
                  className="tt-btn"
                  disabled={busyLoading}
                  onClick={() => void openFolderArchive({ create: true, navigate: false })}
                >
                  新建本地文件夹档案
                </button>
              </>
            ) : (
              <p className="tt-card-meta">
                当前浏览器不支持直接读写本地文件夹，可通过浏览器本地存档与便携 ZIP 备份管理数据。
              </p>
            )}
            <button
              type="button"
              className="tt-btn ghost"
              onClick={closeArchiveToWelcome}
            >
              返回欢迎页
            </button>
          </div>
        </section>
      </div>

      <ArchiveBackupSection archive={archive} />
      <ArchivePrefsSection archive={archive} />

      <section className="tt-card tt-card-glass archive-card" aria-label="历史快照">
        <div className="archive-card-head">
          <h2 className="tt-card-title">历史提交快照（{history.length}）</h2>
        </div>
        {history.length === 0 ? (
          <p className="tt-card-meta">当前存储暂无可恢复的历史版本快照。</p>
        ) : (
          <ul className="archive-history-list">
            {history.map((item) => {
              const isCurrent = item.seq === version;
              const isConfirming = confirmRestoreId === item.id;
              return (
                <li key={item.id} className="archive-history-row">
                  <div className="archive-history-info">
                    <div className="archive-history-title">
                      <span className="drawer-date">#{item.seq}</span>
                      <span>{item.action || '保存快照'}</span>
                      {isCurrent ? <span className="tt-card-badge">当前版本</span> : null}
                    </div>
                    <p className="tt-card-meta">{formatHistoryTime(item.at)}</p>
                  </div>

                  <div className="archive-history-actions">
                    {isConfirming ? (
                      <div className="desk-confirm-inline">
                        <button
                          type="button"
                          className="tt-btn danger"
                          disabled={readOnly || restoringId !== null}
                          onClick={() => void handleRestore(item.id, item.seq)}
                        >
                          {restoringId === item.id ? '恢复中…' : '确认恢复'}
                        </button>
                        <button
                          type="button"
                          className="tt-btn ghost"
                          disabled={restoringId !== null}
                          onClick={() => setConfirmRestoreId(null)}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="tt-btn"
                        disabled={readOnly || isCurrent || restoringId !== null}
                        onClick={() => setConfirmRestoreId(item.id)}
                      >
                        恢复此版本
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
