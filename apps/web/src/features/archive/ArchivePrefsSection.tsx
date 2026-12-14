import type { ArchiveDocument } from '@tidetrace/core';
import { THEMES, THEME_IDS } from '@tidetrace/ui-tokens';
import { type FormEvent, useMemo, useState } from 'react';
import {
  getMergedPersonCategories,
  normalizeHexColor,
  resolveCategoryColor,
} from '../../lib/archive-helpers';
import {
  clearByokConfig,
  getActiveByokConfig,
  loadByokPrefs,
  saveByokConfig,
} from '../../lib/byok-config';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';

export interface ArchivePrefsSectionProps {
  readonly archive: ArchiveDocument;
}

interface ColorPaletteEditorProps {
  readonly categories: readonly string[];
  readonly customColors: Readonly<Record<string, string>> | null | undefined;
  readonly readOnly: boolean;
  readonly onSave: (colors: Record<string, string>) => Promise<void>;
  readonly onReset: () => Promise<void>;
}

function ColorPaletteEditor({
  categories,
  customColors,
  readOnly,
  onSave,
  onReset,
}: ColorPaletteEditorProps) {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const effectiveValue = (cat: string): string =>
    normalizeHexColor(overrides[cat] ?? resolveCategoryColor(cat, customColors));

  const handleSave = async (): Promise<void> => {
    if (readOnly || saving) return;
    setSaving(true);
    try {
      const next: Record<string, string> = {};
      for (const cat of categories) {
        next[cat] = effectiveValue(cat);
      }
      await onSave(next);
      setOverrides({});
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (): Promise<void> => {
    if (readOnly || saving) return;
    setSaving(true);
    try {
      await onReset();
      setOverrides({});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="archive-sub-panel">
      <h3 className="archive-sub-title">人物分类星图色板</h3>
      <div className="archive-color-grid">
        {categories.map((cat) => {
          const hex = effectiveValue(cat);
          return (
            <label key={cat} className="archive-color-item">
              <input
                type="color"
                value={hex}
                disabled={readOnly || saving}
                aria-label={`${cat} 颜色`}
                onChange={(e) =>
                  setOverrides((prev) => ({
                    ...prev,
                    [cat]: normalizeHexColor(e.target.value, hex),
                  }))
                }
              />
              <span>{cat}</span>
            </label>
          );
        })}
      </div>
      <div className="tt-card-actions">
        <button
          type="button"
          className="tt-btn primary"
          disabled={readOnly || saving}
          onClick={() => void handleSave()}
        >
          {saving ? '保存中…' : '保存色板'}
        </button>
        <button
          type="button"
          className="tt-btn ghost"
          disabled={readOnly || saving}
          onClick={() => void handleReset()}
        >
          恢复默认色板
        </button>
      </div>
    </div>
  );
}

export function ArchivePrefsSection({ archive }: ArchivePrefsSectionProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const updateArchiveMeta = useArchiveStore((s) => s.updateArchiveMeta);

  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);
  const skyTransition = useUiStore((s) => s.skyTransition);
  const setSkyTransition = useUiStore((s) => s.setSkyTransition);
  const privateMode = useUiStore((s) => s.privateMode);
  const setPrivateMode = useUiStore((s) => s.setPrivateMode);
  const quietMode = useUiStore((s) => s.quietMode);
  const setQuietMode = useUiStore((s) => s.setQuietMode);
  const pushToast = useUiStore((s) => s.pushToast);

  const categories = useMemo(() => getMergedPersonCategories(archive), [archive]);
  const initialPrefs = useMemo(() => loadByokPrefs(), []);

  const [endpoint, setEndpoint] = useState(initialPrefs.endpoint);
  const [model, setModel] = useState(initialPrefs.model);
  // B1.4：密码输入框绝不回填内存中的活动密钥
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [byokActive, setByokActive] = useState(() => getActiveByokConfig() !== null);
  const [byokError, setByokError] = useState<string | null>(null);

  const handleSaveByok = (event: FormEvent): void => {
    event.preventDefault();
    try {
      const saved = saveByokConfig(endpoint, model, apiKeyInput);
      setEndpoint(saved.endpoint);
      setModel(saved.model);
      setApiKeyInput('');
      setByokActive(true);
      setByokError(null);
      pushToast({ message: '已在本页启用云端 BYOK 整理（密钥仅存内存）', tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setByokError(msg);
      pushToast({ message: `BYOK 配置无效：${msg}`, tone: 'error' });
    }
  };

  const handleClearByok = (): void => {
    clearByokConfig(false);
    setApiKeyInput('');
    setByokActive(false);
    setByokError(null);
    pushToast({ message: '已清除本页内存中的 API 密钥', tone: 'info' });
  };

  const paletteKey = `${archive.archiveId}:${JSON.stringify(archive.meta.personCategoryColors ?? null)}`;

  return (
    <section className="tt-card tt-card-glass archive-card" aria-label="偏好设置与云端配置">
      <h2 className="tt-card-title">偏好、外观与 Agent 设置</h2>

      <div className="archive-sub-panel">
        <h3 className="archive-sub-title">天幕与纸面主题</h3>
        <div
          className="archive-theme-grid"
          role="group"
          aria-label="档案偏好主题选择"
        >
          {THEME_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className="archive-theme-btn"
              aria-pressed={theme === id}
              onClick={() => setTheme(id)}
            >
              <span className="archive-theme-name">{THEMES[id].name}</span>
              <span className="archive-theme-note">{THEMES[id].note}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="archive-switches-grid" aria-label="界面与陪伴偏好">
        <label className="archive-switch-row">
          <div>
            <span className="archive-switch-title">减弱动效</span>
            <p className="tt-card-meta">停止竹蜻蜓旋转、星尘尾迹与大幅过渡动画。</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="减弱动效"
            checked={reducedMotion}
            onChange={(e) => setReducedMotion(e.target.checked)}
          />
        </label>

        <label className="archive-switch-row">
          <div>
            <span className="archive-switch-title">天幕平滑过渡</span>
            <p className="tt-card-meta">切换不同视图时，让背景天色缓步漫过黄昏与夜空。</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="天幕平滑过渡"
            checked={skyTransition}
            onChange={(e) => setSkyTransition(e.target.checked)}
          />
        </label>

        <label className="archive-switch-row">
          <div>
            <span className="archive-switch-title">照片隐私隐匿</span>
            <p className="tt-card-meta">柔焦遮蔽全部影像（随时可按快捷键 P 切换）。</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="照片隐私隐匿"
            checked={privateMode}
            onChange={(e) => setPrivateMode(e.target.checked)}
          />
        </label>

        <label className="archive-switch-row">
          <div>
            <span className="archive-switch-title">竹蜻蜓安静模式</span>
            <p className="tt-card-meta">开启后关闭右下角小汐主动情绪气泡，仅在主动呼出时响应。</p>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="竹蜻蜓安静模式"
            checked={quietMode}
            onChange={(e) => setQuietMode(e.target.checked)}
          />
        </label>
      </div>

      <div className="archive-divider-grid">
        <ColorPaletteEditor
          key={paletteKey}
          categories={categories}
          customColors={archive.meta.personCategoryColors}
          readOnly={readOnly}
          onSave={async (colors) => {
            try {
              await updateArchiveMeta({ personCategoryColors: colors });
              pushToast({ message: '已保存人物分类色板', tone: 'success' });
            } catch (err) {
              pushToast({
                message: `保存色板失败：${err instanceof Error ? err.message : String(err)}`,
                tone: 'error',
              });
            }
          }}
          onReset={async () => {
            try {
              await updateArchiveMeta({ personCategoryColors: null });
              pushToast({ message: '已恢复默认分类色板', tone: 'info' });
            } catch (err) {
              pushToast({
                message: `恢复默认色板失败：${err instanceof Error ? err.message : String(err)}`,
                tone: 'error',
              });
            }
          }}
        />

        <form className="archive-sub-panel archive-byok-form" onSubmit={handleSaveByok}>
          <div className="archive-byok-head">
            <h3 className="archive-sub-title">BYOK 云端 Agent 配置</h3>
            <span className="tt-card-badge">
              {byokActive
                ? '当前状态：本页已启用云端整理'
                : '当前状态：未配置密钥（使用离线轻整理引擎）'}
            </span>
          </div>

          <p className="tt-card-meta">
            密钥仅保存在本页内存中，刷新或关闭页面即自动清除，不会写入档案或本地存储。
          </p>

          <label className="tt-field">
            <span>Chat Completions 接口地址（HTTPS）</span>
            <input
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://api.example.com/v1/chat/completions"
            />
          </label>

          <div className="form-grid-2">
            <label className="tt-field">
              <span>模型名称</span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="例如：gpt-4o-mini"
              />
            </label>
            <label className="tt-field">
              <span>API 密钥</span>
              <input
                type="password"
                value={apiKeyInput}
                autoComplete="off"
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  byokActive ? '密钥仅存本页内存，留空沿用当前密钥' : 'sk-...'
                }
              />
            </label>
          </div>

          {byokError ? (
            <p className="tt-form-error" role="alert">
              {byokError}
            </p>
          ) : null}

          <div className="tt-card-actions">
            <button type="submit" className="tt-btn primary">
              保存配置
            </button>
            <button
              type="button"
              className="tt-btn ghost"
              disabled={!byokActive && !apiKeyInput}
              onClick={handleClearByok}
            >
              清除密钥
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
