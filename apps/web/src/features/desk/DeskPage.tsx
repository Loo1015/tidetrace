import { type ArchiveDocument, isBeatNode, listChildren } from '@tidetrace/core';
import { type FormEvent, type KeyboardEvent, useMemo, useState } from 'react';
import { VectorIcon } from '../../components/VectorIcon';
import { useArchiveStore } from '../../stores/archive-store';
import { useUiStore } from '../../stores/ui-store';
import { DeskBeatEditor } from './DeskBeatEditor';
import { DeskInboxPanel } from './DeskInboxPanel';
import { DeskOutliner } from './DeskOutliner';

export interface DeskPageProps {
  readonly archive: ArchiveDocument;
}

export function DeskPage({ archive }: DeskPageProps) {
  const readOnly = useArchiveStore((s) => s.readOnly);
  const addBeat = useArchiveStore((s) => s.addBeat);
  const undoLastChange = useArchiveStore((s) => s.undoLastChange);
  const pushToast = useUiStore((s) => s.pushToast);

  const [activePane, setActivePane] = useState<'inbox' | 'beat'>('inbox');
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(null);
  const [quickText, setQuickText] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  const inboxBeats = useMemo(
    () => listChildren(archive, 'inbox').filter(isBeatNode),
    [archive],
  );

  // Improvement 3：若选中的瞬间已不存在（如被删除或撤回），自动安全回落到收件箱面板
  const selectedBeat = useMemo(
    () => (selectedBeatId ? archive.beats.find((b) => b.id === selectedBeatId) ?? null : null),
    [archive.beats, selectedBeatId],
  );

  const showingEditor = activePane === 'beat' && selectedBeat !== null;

  const handleSelectBeat = (beatId: string): void => {
    setSelectedBeatId(beatId);
    setActivePane('beat');
  };

  const handleOpenInbox = (): void => {
    setActivePane('inbox');
  };

  const submitQuickCapture = async (): Promise<void> => {
    const clean = quickText.trim();
    if (!clean || readOnly || quickSaving) return;
    setQuickSaving(true);
    try {
      const created = await addBeat({
        text: clean,
        actId: null,
        sceneId: null,
        source: 'quick',
      });
      setQuickText('');
      setActivePane('inbox');
      pushToast({
        message: `已收进收件箱：「${created.title || clean.slice(0, 18)}」`,
        tone: 'success',
        durationMs: 4200,
        action: {
          label: '撤回',
          onAction: async () => {
            if (await undoLastChange()) {
              pushToast({ message: '已撤回刚才的随手记录', tone: 'info' });
            }
          },
        },
      });
    } catch (err) {
      pushToast({
        message: `收件箱写入失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      });
    } finally {
      setQuickSaving(false);
    }
  };

  const handleQuickSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submitQuickCapture();
  };

  const handleQuickKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitQuickCapture();
    }
  };

  return (
    <section className="page-stage desk-stage" aria-labelledby="desk-page-heading">
      <header className="tt-card tt-card-glass desk-header-card">
        <VectorIcon id="constellationCorner" />
        <div className="page-hero-top">
          <div>
            <p className="tt-card-eyebrow">02 · WORKBENCH</p>
            <h1 id="desk-page-heading" className="page-title">
              02 · 工作台
            </h1>
            <p className="page-lead">
              共 {archive.acts.length} 幕 · {archive.scenes.length} 场 · {archive.beats.length}{' '}
              条瞬间，收件箱还有 {inboxBeats.length} 条待归位。
            </p>
          </div>

          <div className="tt-card-actions">
            <button
              type="button"
              className={!showingEditor ? 'tt-btn primary' : 'tt-btn'}
              aria-pressed={!showingEditor}
              onClick={handleOpenInbox}
            >
              收件箱（{inboxBeats.length}）
            </button>
          </div>
        </div>

        <form className="desk-quick-bar" onSubmit={handleQuickSubmit}>
          <input
            type="text"
            className="tt-input desk-quick-input"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={handleQuickKeyDown}
            placeholder="随手记一句，Enter 直接收进收件箱"
            aria-label="随手记一句，Enter 直接收进收件箱"
            disabled={readOnly || quickSaving}
          />
          <button
            type="submit"
            className="tt-btn primary"
            disabled={readOnly || quickSaving || !quickText.trim()}
          >
            {quickSaving ? '正在记录…' : '收进收件箱'}
          </button>
        </form>
      </header>

      <div className="desk-layout">
        <DeskOutliner
          archive={archive}
          activePane={showingEditor ? 'beat' : 'inbox'}
          selectedBeatId={showingEditor ? selectedBeat.id : null}
          onOpenInbox={handleOpenInbox}
          onSelectBeat={handleSelectBeat}
        />

        <div className="desk-workspace">
          {showingEditor ? (
            <DeskBeatEditor
              key={selectedBeat.id}
              archive={archive}
              beat={selectedBeat}
              onBackToInbox={handleOpenInbox}
              onDeleted={() => {
                setSelectedBeatId(null);
                setActivePane('inbox');
              }}
            />
          ) : (
            <DeskInboxPanel
              archive={archive}
              inboxBeats={inboxBeats}
              onSelectBeat={handleSelectBeat}
            />
          )}
        </div>
      </div>
    </section>
  );
}
