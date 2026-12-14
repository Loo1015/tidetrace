export type AgentOrganizeMode = 'quick_record' | 'companion_chat' | 'companion_wrapup';
export type AgentDatePrecision = 'year' | 'month' | 'day' | '';

export interface AgentDraft {
  title: string;
  date: string;
  datePrecision: AgentDatePrecision;
  place: string;
  happened: string;
  felt: string;
  later: string;
  rawTranscript: string;
  suggestedActId: string | null;
  suggestedPersonIds: string[];
  tags: string[];
  featured: boolean;
}

export interface ActOption {
  id: string;
  title: string;
}

export interface ActSelectPrompt {
  type: 'act_select';
  label: string;
  options: ActOption[];
  recommendedId: string | null;
}

export interface PersonCandidate {
  id: string;
  name: string;
  alias: string | null;
}

export interface PersonDisambiguatePrompt {
  type: 'person_disambiguate';
  mention: string;
  candidates: PersonCandidate[];
  allowCreate: boolean;
}

export interface MetaConfirmPrompt {
  type: 'meta_confirm';
  fields: Array<'date' | 'place' | 'featured'>;
}

export type AgentPrompt = ActSelectPrompt | PersonDisambiguatePrompt | MetaConfirmPrompt;

/**
 * 与 contracts/agent-organize.v1.schema.json 对齐的前后台双 Agent 响应契约。
 */
export interface AgentOrganizeResponse {
  mode: AgentOrganizeMode;
  reply: string;
  draft: AgentDraft | null;
  prompts: AgentPrompt[];
}
