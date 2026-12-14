import { type ArchiveDocument, listChildren } from '@tidetrace/core';
import { useEffect, useMemo, useState } from 'react';
import { useArchiveStore } from '../stores/archive-store';
import type { AppRoute } from '../stores/router';
import { useUiStore } from '../stores/ui-store';
import { VectorIcon } from './VectorIcon';

export interface FeaturePlaceholderProps {
  readonly route: AppRoute;
  readonly archive: ArchiveDocument;
}

interface RouteMeta {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
}

function describeRoute(route: AppRoute, archive: ArchiveDocument): RouteMeta {
  switch (route.name) {
    case 'timeline':
      return {
        eyebrow: '01 · TIMELINE',
        title: '人生时间线',
        subtitle: '在日落海平线与暮光胶片轨道间展开每一幕往事，Batch 3-2 将接入可拖拽时间线舞台。',
      };
    case 'act': {
      const act = archive.acts.find((a) => a.id === route.actId);
      return {
        eyebrow: '01 · ACT DETAIL',
        title: act?.title || '幕内详情',
        subtitle: act?.summary || '查看这一幕下的各场与瞬间脉络。',
      };
    }
    case 'desk':
      return {
        eyebrow: '02 · WORKBENCH',
        title: '记录工作台',
        subtitle: '整理收件箱中的零碎瞬间、编排幕与场，以及随口记下今天的故事。',
      };
    case 'people':
      return {
        eyebrow: '03 · PEOPLE',
        title: '生命里的人',
        subtitle: '亲人、同窗、挚友与同行者，按回忆热度与共度瞬间汇成人物档案。',
      };
    case 'person': {
      const person = archive.persons.find((p) => p.id === route.personId);
      return {
        eyebrow: '03 · PERSON',
        title: person?.name || '人物档案',
        subtitle: person?.role || '回看与 TA 共同经历的每一段时光。',
      };
    }
    case 'starmap':
      return {
        eyebrow: '04 · STARMAP',
        title: '人物星图',
        subtitle: '在深空星轨中按羁绊引力凝望彼此的轨迹，Batch 3-3 将挂载星图物理引擎。',
      };
    case 'memorial':
      return {
        eyebrow: '05 · MEMORIAL',
        title: '纪念馆',
        subtitle: '暗房红灯下的精选相纸与时光回响，珍藏值得反复翻阅的瞬间。',
      };
    case 'archive':
      return {
        eyebrow: '06 · ARCHIVE',
        title: '本地档案与备份',
        subtitle: '记下由你，带走随你。管理本地存储、历史快照恢复与可移植档案包。',
      };
    default:
      return {
        eyebrow: 'TIDETRACE',
        title: '汐迹工作区',
        subtitle: '私密离线的人生记忆档案馆。',
      };
  }
}

interface PreviewPhotoItem {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly sha256: string;
  readonly mime: string;
}

export function FeaturePlaceholder({ route, archive }: FeaturePlaceholderProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const storeLabel = useArchiveStore((s) => s.storeLabel);
  const historyCount = useArchiveStore((s) => s.history.length);
  const resolveMediaUrl = useArchiveStore((s) => s.resolveMediaUrl);
  const closeArchiveToWelcome = useArchiveStore((s) => s.closeArchiveToWelcome);
  const privateMode = useUiStore((s) => s.privateMode);

  const meta = useMemo(() => describeRoute(route, archive), [route, archive]);
  const inboxCount = useMemo(() => listChildren(archive, 'inbox').length, [archive]);
  const featuredCount = useMemo(
    () => archive.beats.filter((b) => b.featured).length,
    [archive.beats],
  );

  const previewItems = useMemo<PreviewPhotoItem[]>(() => {
    const out: PreviewPhotoItem[] = [];
    for (const beat of archive.beats) {
      const firstPhoto = beat.media.find((m) => m.kind === 'photo' && m.visible && m.preview);
      if (!firstPhoto) continue;
      out.push({
        id: beat.id,
        title: beat.title || '未命名瞬间',
        date: beat.date || '待补日期',
        sha256: firstPhoto.preview,
        mime: firstPhoto.previewType || 'image/jpeg',
      });
      if (out.length >= 4) break;
    }
    return out;
  }, [archive.beats]);

  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    setResolvedUrls({});
    if (previewItems.length === 0) return;

    void Promise.all(
      previewItems.map(async (item) => {
        const url = await resolveMediaUrl(item.sha256, item.mime);
        return [item.id, url] as const;
      }),
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, string> = {};
      for (const [id, url] of pairs) {
        if (url) next[id] = url;
      }
      setResolvedUrls(next);
    });

    return () => {
      active = false;
    };
  }, [previewItems, resolveMediaUrl]);

  return (
    <section className="placeholder-stage" aria-labelledby="placeholder-heading">
      <div className="tt-card tt-card-glass placeholder-hero">
        <VectorIcon id="constellationCorner" />
        <div className="tt-card-head">
          <div>
            <p className="tt-card-eyebrow">{meta.eyebrow}</p>
            <h1 id="placeholder-heading" className="placeholder-title">
              {meta.title}
            </h1>
            <p className="tt-card-body placeholder-subtitle">{meta.subtitle}</p>
          </div>
          <div className="placeholder-badges">
            {archive.meta.fictional ? <span className="tt-card-badge">示例档案</span> : null}
            {readOnly ? <span className="tt-card-badge">只读模式</span> : null}
            {privateMode ? <span className="tt-card-badge">照片已隐匿</span> : null}
          </div>
        </div>

        <VectorIcon id="starDivider" />

        <div className="placeholder-metrics" aria-label="档案实时统计">
          <div className="metric-chip">
            <span className="metric-value">{archive.acts.length}</span>
            <span className="metric-label">幕 · 人生阶段</span>
          </div>
          <div className="metric-chip">
            <span className="metric-value">{archive.scenes.length}</span>
            <span className="metric-label">场 · 专题片段</span>
          </div>
          <div className="metric-chip">
            <span className="metric-value">{archive.beats.length}</span>
            <span className="metric-label">条瞬间（精选 {featuredCount}）</span>
          </div>
          <div className="metric-chip">
            <span className="metric-value">{archive.persons.length}</span>
            <span className="metric-label">位同行人物</span>
          </div>
          <div className="metric-chip">
            <span className="metric-value">{inboxCount}</span>
            <span className="metric-label">条待归位收件箱</span>
          </div>
          <div className="metric-chip">
            <span className="metric-value">{historyCount}</span>
            <span className="metric-label">条本地提交快照</span>
          </div>
        </div>

        <dl className="tt-card-facts placeholder-facts">
          <dt>当前存储</dt>
          <dd>{storeLabel || '本地档案'}</dd>
          <dt>隐私快捷</dt>
          <dd>在非输入区域按 P 键可随时一键隐匿或恢复照片展示</dd>
        </dl>

        <div className="tt-card-actions placeholder-links">
          {route.name !== 'timeline' ? (
            <a className="tt-btn" href="#/timeline">
              回到时间线
            </a>
          ) : null}
          {route.name !== 'desk' ? (
            <a className="tt-btn" href="#/desk">
              前往工作台（{inboxCount} 待归位）
            </a>
          ) : null}
          {route.name !== 'people' ? (
            <a className="tt-btn" href="#/people">
              翻阅人物列表
            </a>
          ) : null}
          {route.name !== 'archive' ? (
            <a className="tt-btn" href="#/archive">
              管理本地档案
            </a>
          ) : null}
          <button type="button" className="tt-btn ghost" onClick={closeArchiveToWelcome}>
            返回欢迎页
          </button>
        </div>
      </div>

      {previewItems.length > 0 ? (
        <div className="placeholder-preview-grid" aria-label="已载入相纸速览">
          {previewItems.map((item) => {
            const src = resolvedUrls[item.id];
            return (
              <article key={item.id} className="tt-card tt-card-paper placeholder-paper-card">
                <div className="placeholder-photo-frame">
                  {src ? (
                    <img
                      src={src}
                      alt={item.title}
                      className="photo"
                      data-private-media="true"
                      loading="lazy"
                    />
                  ) : (
                    <div className="photo-placeholder" aria-hidden="true" />
                  )}
                </div>
                <p className="tt-card-meta">{item.date}</p>
                <h2 className="tt-card-title">{item.title}</h2>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
