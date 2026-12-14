import { useUiStore } from '../stores/ui-store';
import { VectorIcon } from './VectorIcon';

export function MobileGuidancePage() {
  const setBypassMobileGuidance = useUiStore((s) => s.setBypassMobileGuidance);

  return (
    <section className="mobile-guidance" aria-labelledby="mobile-guide-title">
      <div className="tt-card tt-card-glass mobile-guide-card">
        <VectorIcon id="constellationCorner" />
        <p className="tt-card-eyebrow">TIDETRACE · WORKBENCH</p>
        <h1 id="mobile-guide-title" className="mobile-guide-title">
          汐迹 · 桌面沉浸工作台
        </h1>
        <p className="tt-card-body mobile-guide-lead">
          完整的人生时间线、幕场胶片、人物星图与本地文件夹档案专为大屏桌面端（宽度 &gt; 900px）打磨，保留从容的翻阅视野。
        </p>

        <VectorIcon id="starDivider" />

        <dl className="tt-card-facts mobile-guide-facts">
          <dt>桌面端</dt>
          <dd>电脑浏览器（Chrome / Edge）打开，直接读写本地文件夹档案与离线 ZIP 备份</dd>
          <dt>随手记</dt>
          <dd>移动端随口语音记录与照片收集将由汐迹 App（Capacitor）与微信小程序承载</dd>
        </dl>

        <div className="tt-card-actions mobile-guide-actions">
          <button
            type="button"
            className="tt-btn primary"
            onClick={() => setBypassMobileGuidance(true)}
          >
            仍要预览桌面版
          </button>
        </div>
      </div>
    </section>
  );
}
