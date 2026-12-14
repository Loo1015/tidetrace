import { THEMES, THEME_IDS } from '@tidetrace/ui-tokens';
import { useEffect } from 'react';
import { isFolderStoreSupported } from '../../adapters';
import { VectorIcon } from '../../components/VectorIcon';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

function formatSavedTime(iso?: string): string {
  if (!iso) return '刚刚保存';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WelcomePage() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);

  const status = useArchiveStore((s) => s.status);
  const browserSummary = useArchiveStore((s) => s.browserSummary);
  const errorMessage = useArchiveStore((s) => s.errorMessage);
  const openDemoArchive = useArchiveStore((s) => s.openDemoArchive);
  const openBrowserArchive = useArchiveStore((s) => s.openBrowserArchive);
  const openFolderArchive = useArchiveStore((s) => s.openFolderArchive);

  const isLoading = status === 'loading';
  const folderSupported = isFolderStoreSupported();

  useEffect(() => {
    document.title = '汐迹 · Tidetrace — 人生记录本';
  }, []);

  return (
    <div className="welcome-stage">
      <header className="welcome-top-bar">
        <div className="wordmark" aria-label="汐迹 Tidetrace">
          <VectorIcon id="starMark" className="wm-star" width={18} height={18} />
          <span className="wm-cn">汐迹</span>
          <span className="wm-en">Tidetrace</span>
        </div>

        <div className="theme-switcher" role="group" aria-label="四套暮光主题">
          {THEME_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className="theme-pill"
              title={THEMES[id].note}
              aria-pressed={theme === id}
              onClick={() => setTheme(id)}
            >
              {THEMES[id].name}
            </button>
          ))}
        </div>
      </header>

      <main className="welcome-wrap">
        <section className="welcome-hero">
          <p className="welcome-eyebrow">OFFLINE PERSONAL LIFE ARCHIVE</p>
          <h1 className="welcome-title">汐迹 · 人生记录本</h1>
          <p className="welcome-subtitle">
            潮落有汐迹，心中有希冀 · 私密离线的人生记忆档案馆
          </p>
        </section>

        {status === 'error' && errorMessage ? (
          <div className="banner error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        <section className="welcome-entries" aria-label="进入档案方式">
          {browserSummary?.exists ? (
            <article className="tt-card tt-card-glass welcome-card welcome-card-resume">
              <div className="tt-card-head">
                <div>
                  <p className="tt-card-eyebrow">LOCAL BROWSER ARCHIVE</p>
                  <h2 className="tt-card-title">{browserSummary.title || '我的记录本'}</h2>
                  <p className="tt-card-meta">
                    已存 {browserSummary.beatCount ?? 0} 条瞬间 · 最近保存{' '}
                    {formatSavedTime(browserSummary.savedAt)}
                  </p>
                </div>
                <span className="tt-card-badge">上次编辑</span>
              </div>
              <div className="tt-card-actions">
                <button
                  type="button"
                  className="tt-btn primary"
                  disabled={isLoading}
                  onClick={() => {
                    void openBrowserArchive({ createFresh: false });
                  }}
                >
                  继续我的记录本
                </button>
              </div>
            </article>
          ) : null}

          <article className="tt-card tt-card-glass welcome-card welcome-card-featured">
            <VectorIcon id="constellationCorner" />
            <div className="tt-card-head">
              <div>
                <p className="tt-card-eyebrow">INTERACTIVE DEMO</p>
                <h2 className="tt-card-title">苏屿的人生记录本</h2>
                <p className="tt-card-body">
                  含 5 幕时间线、30 条往事瞬间、10 位同行人物与 38 张离线影像，随时试翻、试改，不影响个人数据。
                </p>
              </div>
              <span className="tt-card-badge">推荐先看</span>
            </div>
            <div className="tt-card-actions">
              <button
                type="button"
                className="tt-btn primary"
                disabled={isLoading}
                onClick={() => {
                  void openDemoArchive();
                }}
              >
                {isLoading ? '正在载入档案…' : '体验交互式示例 · 苏屿的人生记录本'}
              </button>
            </div>
          </article>

          <div className="welcome-grid">
            <article className="tt-card tt-card-glass welcome-card">
              <div className="tt-card-head">
                <div>
                  <p className="tt-card-eyebrow">BROWSER STORAGE</p>
                  <h2 className="tt-card-title">浏览器本地记录本</h2>
                  <p className="tt-card-body">
                    零配置开箱即写，自动落盘至当前浏览器 IndexedDB，随时导出完整 ZIP 备份包。
                  </p>
                </div>
                <VectorIcon id="emptyBook" width={30} height={30} />
              </div>
              <div className="tt-card-actions">
                <button
                  type="button"
                  className="tt-btn"
                  disabled={isLoading}
                  onClick={() => {
                    void openBrowserArchive({ createFresh: true });
                  }}
                >
                  新建空白记录本（浏览器本地）
                </button>
              </div>
            </article>

            <article className="tt-card tt-card-glass welcome-card">
              <div className="tt-card-head">
                <div>
                  <p className="tt-card-eyebrow">LOCAL FOLDER</p>
                  <h2 className="tt-card-title">电脑本地文件夹档案</h2>
                  <p className="tt-card-body">
                    以纯文本快照与内容寻址媒体直接保存在你自己的硬盘目录中，记下由你，带走随你。
                  </p>
                </div>
                <VectorIcon id="storageLocal" width={24} height={24} />
              </div>
              <div className="tt-card-actions welcome-folder-row">
                <button
                  type="button"
                  className="tt-btn"
                  disabled={isLoading || !folderSupported}
                  onClick={() => {
                    void openFolderArchive({ create: false });
                  }}
                >
                  打开本地文件夹档案
                </button>
                <button
                  type="button"
                  className="tt-btn ghost"
                  disabled={isLoading || !folderSupported}
                  onClick={() => {
                    void openFolderArchive({ create: true });
                  }}
                >
                  新建本地文件夹档案
                </button>
              </div>
              {!folderSupported ? (
                <p className="welcome-hint">
                  当前浏览器暂不支持目录直写，建议使用桌面版 Chrome 或 Edge 开启文件夹档案。
                </p>
              ) : null}
            </article>
          </div>
        </section>

        <ol className="welcome-steps" aria-label="记录方式">
          <li>
            <span>随口记一句</span>
            <small>不用先想分类，先收进工作台收件箱</small>
          </li>
          <li>
            <span>安放进时间线</span>
            <small>按「幕 · 场 · 瞬间」自然铺开人生阶段</small>
          </li>
          <li>
            <span>数据完全归你</span>
            <small>离线可翻、历史可回溯、整包随时带走</small>
          </li>
        </ol>
      </main>
    </div>
  );
}
