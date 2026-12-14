import {
  type ActRecord,
  type ArchiveDocument,
  type ByokDraftResult,
  createId,
  isActNode,
  isValidArchiveDate,
  listChildren,
} from '@tidetrace/core';
import { recommendActForDate } from '../../lib/archive-helpers';

export interface BotProposal {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly place: string;
  readonly happened: string;
  readonly rawText: string;
  readonly actId: string | null;
  readonly recommendedActId: string | null;
  readonly people: readonly string[];
  readonly featured: boolean;
  readonly onTimeline: boolean;
  readonly inferences: readonly string[];
  readonly reply: string;
}

const ISO_DATE_RE = /(?:^|[^\d])(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?=$|[^\d])/;
const CN_FULL_DATE_RE = /(\d{4})\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日号])?/;
const CN_YEAR_RE = /(\d{4})\s*年/;
const RELATIVE_TODAY_RE = /(?:今天|刚才|今晚|刚刚)/;
const PLACE_RE =
  /(?:在|去了|回到)([\u4e00-\u9fa5A-Za-z0-9·]{2,12}?)(?:[，。！？,\s]|一起|和|跟|吃|看|拍|散步|遇见|聊|$)/;
const FEATURED_RE =
  /(?:第一次|毕业|领证|婚礼|出生|高考|录取|获奖|搬家|重逢|告别|纪念日|难忘|人生|重要)/;

function pad2(raw: string): string {
  return raw.padStart(2, '0');
}

function formatLocalDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const candidate = `${y}-${m}-${d}`;
  return isValidArchiveDate(candidate) ? candidate : '';
}

/**
 * 提取文本中的首个有效日期（B9.2）：
 * 一旦 ISO 或中文完整日期（含月/日）语法命中但不是合法日历日期（如 2024-02-30 / 2024年2月30日），
 * 立即返回空字符串，绝不回落到 cnYear。
 */
function extractDateFromText(text: string, now: Date): string {
  const isoMatch = ISO_DATE_RE.exec(text);
  if (isoMatch) {
    const year = isoMatch[1]!;
    const month = pad2(isoMatch[2]!);
    const day = isoMatch[3] ? pad2(isoMatch[3]) : '';
    const candidate = day ? `${year}-${month}-${day}` : `${year}-${month}`;
    return isValidArchiveDate(candidate) ? candidate : '';
  }

  const cnFullMatch = CN_FULL_DATE_RE.exec(text);
  if (cnFullMatch) {
    const year = cnFullMatch[1]!;
    const month = pad2(cnFullMatch[2]!);
    const day = cnFullMatch[3] ? pad2(cnFullMatch[3]) : '';
    const candidate = day ? `${year}-${month}-${day}` : `${year}-${month}`;
    return isValidArchiveDate(candidate) ? candidate : '';
  }

  const cnYearMatch = CN_YEAR_RE.exec(text);
  if (cnYearMatch) {
    const candidate = cnYearMatch[1]!;
    return isValidArchiveDate(candidate) ? candidate : '';
  }

  if (RELATIVE_TODAY_RE.test(text)) {
    return formatLocalDate(now);
  }

  return '';
}

function extractPlaceFromText(text: string): string {
  const match = PLACE_RE.exec(text);
  return match?.[1]?.trim() ?? '';
}

function matchPeopleIds(text: string, archive: ArchiveDocument): string[] {
  const lower = text.toLocaleLowerCase();
  const matched: string[] = [];
  for (const person of archive.persons) {
    const tokens = [person.name, ...person.aliases]
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (tokens.some((token) => lower.includes(token.toLocaleLowerCase()))) {
      matched.push(person.id);
    }
  }
  return matched;
}

function pickLatestAct(archive: ArchiveDocument): ActRecord | null {
  const acts = listChildren(archive, 'root').filter(isActNode);
  if (acts.length === 0) return null;
  let best = acts[acts.length - 1]!;
  let bestKey = best.start || best.end || '';
  for (const act of acts) {
    const key = act.start || act.end || '';
    if (key && (!bestKey || key.localeCompare(bestKey) > 0)) {
      best = act;
      bestKey = key;
    }
  }
  return best;
}

function buildTitleFromText(text: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? '';
  const sliced = Array.from(firstLine).slice(0, 22).join('').trim();
  return sliced || '随手记下的一刻';
}

export function extractLocalProposal(
  text: string,
  archive: ArchiveDocument,
  now: Date = new Date(),
): BotProposal {
  const rawText = text.trim();
  const date = extractDateFromText(rawText, now);
  const place = extractPlaceFromText(rawText);
  const people = matchPeopleIds(rawText, archive);
  const dateMatchedAct = date ? recommendActForDate(archive, date) : null;
  const recommendedAct = dateMatchedAct ?? pickLatestAct(archive);
  const recommendedActId = recommendedAct?.id ?? null;
  const featured = FEATURED_RE.test(rawText);
  const title = buildTitleFromText(rawText);

  const inferences: string[] = [];
  if (date) inferences.push(`识别到日期：${date}`);
  if (place) inferences.push(`识别到地点：${place}`);
  if (people.length > 0) {
    const names = people
      .map((id) => archive.persons.find((p) => p.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    if (names.length > 0) inferences.push(`关联档案人物：${names.join('、')}`);
  }
  if (recommendedAct) {
    inferences.push(
      dateMatchedAct
        ? `按日期推荐归属幕：「${recommendedAct.title}」`
        : `默认推荐最新一幕：「${recommendedAct.title}」`,
    );
  } else {
    inferences.push('当前档案暂无幕，建议先存收件箱');
  }

  return {
    id: createId(),
    title,
    date,
    place,
    happened: rawText,
    rawText,
    actId: recommendedActId,
    recommendedActId,
    people,
    featured,
    onTimeline: featured,
    inferences,
    reply: '我先把这段回忆整理成待审批提案啦，核对一下日期、归属幕和人物就能入库～',
  };
}

export function mergeByokDraftIntoProposal(
  base: BotProposal,
  draft: ByokDraftResult,
): BotProposal {
  const nextTitle = draft.title.trim() || base.title;
  const nextHappened = draft.happened.trim() || base.happened;
  const mergedInferences = [...new Set([...draft.inferences, ...base.inferences])].slice(0, 6);

  return {
    ...base,
    title: nextTitle,
    happened: nextHappened,
    inferences: mergedInferences,
    reply: '云端助手已整理好回忆提案，请核对归属幕与人物后确认入库～',
  };
}
