import {
  type ArchiveDocument,
  isActNode,
  isValidArchiveDate,
  listChildren,
} from '@tidetrace/core';
import { useMemo, useState } from 'react';
import { resolveCategoryColor } from '../../lib/archive-helpers';
import type { BotProposal } from './bot-heuristics';

export interface BotProposalCardProps {
  readonly archive: ArchiveDocument;
  readonly proposal: BotProposal;
  readonly readOnly: boolean;
  readonly busy: boolean;
  readonly onApprove: (draft: BotProposal) => void;
  readonly onSaveInbox: (draft: BotProposal) => void;
  readonly onDiscard: (proposalId: string) => void;
}

export function BotProposalCard({
  archive,
  proposal,
  readOnly,
  busy,
  onApprove,
  onSaveInbox,
  onDiscard,
}: BotProposalCardProps) {
  const [title, setTitle] = useState(proposal.title);
  const [date, setDate] = useState(proposal.date);
  const [place, setPlace] = useState(proposal.place);
  const [happened, setHappened] = useState(proposal.happened);
  const [actId, setActId] = useState<string | null>(proposal.actId);
  const [people, setPeople] = useState<string[]>(() => [...proposal.people]);
  const [featured, setFeatured] = useState(proposal.featured);
  const [onTimeline, setOnTimeline] = useState(proposal.onTimeline);
  const [error, setError] = useState<string | null>(null);

  const acts = useMemo(() => listChildren(archive, 'root').filter(isActNode), [archive]);

  // Improvement 4：展示档案全部人物，已自动匹配的人物排在前面
  const sortedPersons = useMemo(() => {
    const initialMatched = new Set(proposal.people);
    return [...archive.persons].sort((a, b) => {
      const aMatched = initialMatched.has(a.id) ? 0 : 1;
      const bMatched = initialMatched.has(b.id) ? 0 : 1;
      return aMatched - bMatched;
    });
  }, [archive.persons, proposal.people]);

  const togglePerson = (personId: string): void => {
    setPeople((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId],
    );
  };

  const buildSanitizedDraft = (forceInbox: boolean): BotProposal | null => {
    const cleanDate = date.trim();
    if (!isValidArchiveDate(cleanDate)) {
      setError('日期格式无效，请使用 YYYY、YYYY-MM 或 YYYY-MM-DD（或留空）。');
      return null;
    }
    setError(null);
    const validPersonIds = new Set(archive.persons.map((p) => p.id));
    const safeActId =
      forceInbox || actId === null
        ? null
        : archive.acts.some((a) => a.id === actId)
          ? actId
          : null;

    return {
      ...proposal,
      title: title.trim() || proposal.title,
      date: cleanDate,
      place: place.trim(),
      happened: happened.trim() || proposal.rawText,
      actId: safeActId,
      people: people.filter((id) => validPersonIds.has(id)),
      featured,
      onTimeline,
    };
  };

  return (
    <article className="tt-card tt-card-sheet tbot-proposal-card" aria-label="待审批回忆提案">
      <div className="tbot-proposal-fields">
        <label className="tt-field">
          <span>标题</span>
          <input
            type="text"
            aria-label="提案标题"
            value={title}
            disabled={readOnly || busy}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <div className="form-grid-2">
          <label className="tt-field">
            <span>识别日期</span>
            <input
              type="text"
              aria-label="提案日期"
              value={date}
              disabled={readOnly || busy}
              placeholder="YYYY-MM-DD"
              onChange={(e) => {
                setDate(e.target.value);
                if (error) setError(null);
              }}
            />
          </label>
          <label className="tt-field">
            <span>地点</span>
            <input
              type="text"
              aria-label="提案地点"
              value={place}
              disabled={readOnly || busy}
              placeholder="可留空"
              onChange={(e) => setPlace(e.target.value)}
            />
          </label>
        </div>

        <label className="tt-field">
          <span>经过</span>
          <textarea
            rows={2}
            aria-label="提案经过"
            value={happened}
            disabled={readOnly || busy}
            onChange={(e) => setHappened(e.target.value)}
          />
        </label>

        <details className="tbot-raw-details">
          <summary>查看原话</summary>
          <p>{proposal.rawText}</p>
        </details>

        {proposal.inferences.length > 0 ? (
          <ul className="tbot-inferences" aria-label="整理依据">
            {proposal.inferences.map((note, idx) => (
              <li key={`${idx}-${note}`}>{note}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="tbot-qa-block">
        <p className="tbot-qa-label">Q1 归属哪一幕？</p>
        <div className="tbot-pill-wrap" role="group" aria-label="归属哪一幕">
          {acts.map((act) => {
            const isRecommended = act.id === proposal.recommendedActId;
            return (
              <button
                key={act.id}
                type="button"
                className="tt-filter-pill tbot-qa-pill"
                disabled={readOnly || busy}
                aria-pressed={actId === act.id}
                onClick={() => setActId(act.id)}
              >
                <span>{act.title || '未命名幕'}</span>
                {isRecommended ? <span className="tbot-rec-tag">✦ 推荐</span> : null}
              </button>
            );
          })}
          <button
            type="button"
            className="tt-filter-pill tbot-qa-pill"
            disabled={readOnly || busy}
            aria-pressed={actId === null}
            onClick={() => setActId(null)}
          >
            <span>先放收件箱</span>
            {proposal.recommendedActId === null ? (
              <span className="tbot-rec-tag">✦ 推荐</span>
            ) : null}
          </button>
        </div>
      </div>

      <div className="tbot-qa-block">
        <p className="tbot-qa-label">Q2 提到的人物？</p>
        {sortedPersons.length === 0 ? (
          <p className="tt-card-meta">档案中暂无人物，可稍后在人物页补充。</p>
        ) : (
          <div className="tbot-people-wrap" role="group" aria-label="提到的人物">
            {sortedPersons.map((person) => {
              const selected = people.includes(person.id);
              const color = resolveCategoryColor(
                person.categories[0] ?? '其他',
                archive.meta.personCategoryColors,
              );
              return (
                <button
                  key={person.id}
                  type="button"
                  className="tt-filter-pill tbot-qa-pill"
                  disabled={readOnly || busy}
                  aria-pressed={selected}
                  onClick={() => togglePerson(person.id)}
                >
                  <span
                    className="person-dot"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <span>{person.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="tbot-qa-block">
        <p className="tbot-qa-label">Q3 时间线标记</p>
        <div className="tbot-pill-wrap" role="group" aria-label="时间线标记">
          <button
            type="button"
            className="tt-filter-pill tbot-qa-pill"
            disabled={readOnly || busy}
            aria-pressed={featured}
            onClick={() => setFeatured((v) => !v)}
          >
            ★ 设为精选
          </button>
          <button
            type="button"
            className="tt-filter-pill tbot-qa-pill"
            disabled={readOnly || busy}
            aria-pressed={onTimeline}
            onClick={() => setOnTimeline((v) => !v)}
          >
            展示在时间线
          </button>
        </div>
      </div>

      {error ? (
        <p className="tt-form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="tt-card-foot tbot-proposal-foot">
        <button
          type="button"
          className="tt-btn primary outliner-sm-btn"
          disabled={readOnly || busy}
          onClick={() => {
            const draft = buildSanitizedDraft(false);
            if (draft) onApprove(draft);
          }}
        >
          ✓ 确认入库
        </button>
        <button
          type="button"
          className="tt-btn outliner-sm-btn"
          disabled={readOnly || busy}
          onClick={() => {
            const draft = buildSanitizedDraft(true);
            if (draft) onSaveInbox(draft);
          }}
        >
          先存收件箱
        </button>
        <button
          type="button"
          className="tt-btn ghost outliner-sm-btn"
          disabled={busy}
          onClick={() => onDiscard(proposal.id)}
        >
          × 丢弃
        </button>
      </div>
    </article>
  );
}
