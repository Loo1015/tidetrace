import { isPlainObject } from '../schema/primitives.ts';

export interface ByokAgentConfig {
  endpoint: string;
  model: string;
  key: string;
}

export interface ByokDraftResult {
  title: string;
  happened: string;
  inferences: string[];
}

export interface ByokFetchLike {
  (
    input: string,
    init?: {
      method?: string;
      credentials?: string;
      redirect?: string;
      referrerPolicy?: string;
      cache?: string;
      signal?: AbortSignal;
      headers?: Record<string, string>;
      body?: string;
    },
  ): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}

const BYOK_SYSTEM_INSTRUCTION =
  '从用户原话整理一条忠于原文的回忆。只返回 JSON 对象，字段 title、happened 为字符串，inferences 为最多五条字符串的数组。猜测只能放 inferences，不得写进 happened。不要返回其它字段。';

export function validateByokAgentConfig(endpoint: string, model: string, key: string): ByokAgentConfig {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('请输入完整的 HTTPS Chat Completions 请求地址');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.endsWith('/chat/completions')
  ) {
    throw new Error('地址须为 HTTPS，路径以 /chat/completions 结尾，且不含账号、查询参数或片段');
  }
  const cleanModel = model.trim();
  const cleanKey = key.trim();
  if (!cleanModel || !cleanKey) {
    throw new Error('请输入模型名和 API 密钥');
  }
  return { endpoint: url.href, model: cleanModel, key: cleanKey };
}

export function buildByokDraftRequest(model: string, text: string): {
  model: string;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  stream: false;
} {
  return {
    model,
    messages: [
      { role: 'system', content: BYOK_SYSTEM_INSTRUCTION },
      { role: 'user', content: text },
    ],
    stream: false,
  };
}

export function parseByokDraftContent(content: unknown, secretKey?: string): ByokDraftResult {
  try {
    if (typeof content !== 'string') throw new Error('invalid');
    const parsed: unknown = JSON.parse(content);
    if (
      !isPlainObject(parsed) ||
      typeof parsed.title !== 'string' ||
      typeof parsed.happened !== 'string' ||
      !parsed.happened.trim()
    ) {
      throw new Error('invalid');
    }
    const redact = (value: string): string =>
      secretKey ? value.split(secretKey).join('［密钥已移除］') : value;
    const rawInferences = Array.isArray(parsed.inferences) ? parsed.inferences : [];
    const inferences = rawInferences
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 5)
      .map((x) => redact(x).slice(0, 1200));

    return {
      title: redact(parsed.title).slice(0, 160),
      happened: redact(parsed.happened).slice(0, 30_000),
      inferences,
    };
  } catch {
    throw new Error('模型没有返回可识别的草稿。原话已留在收件箱。');
  }
}

export async function requestByokDraft(
  settings: ByokAgentConfig,
  text: string,
  send: ByokFetchLike = fetch as unknown as ByokFetchLike,
): Promise<ByokDraftResult> {
  try {
    const response = await send(settings.endpoint, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(40_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.key}`,
      },
      body: JSON.stringify(buildByokDraftRequest(settings.model, text)),
    });
    if (!response.ok) throw new Error('http');
    const body = await response.json();
    const choices = isPlainObject(body) && Array.isArray(body.choices) ? body.choices : [];
    const first = choices[0];
    const message = isPlainObject(first) && isPlainObject(first.message) ? first.message : null;
    return parseByokDraftContent(message?.content, settings.key);
  } catch {
    throw new Error('草稿请求失败。请检查接口地址、密钥、模型名及服务商的浏览器 CORS 配置。原话已留在收件箱。');
  }
}
