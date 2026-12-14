import { type ByokAgentConfig, validateByokAgentConfig } from '@tidetrace/core';

export const BYOK_ENDPOINT_STORAGE_KEY = 'lifeline.agent.endpoint';
export const BYOK_MODEL_STORAGE_KEY = 'lifeline.agent.model';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ByokPrefs {
  readonly endpoint: string;
  readonly model: string;
}

let activeByokConfig: ByokAgentConfig | null = null;

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * 仅从本地存储读取非敏感的 endpoint 与 model 偏好；API 密钥绝不落盘（B1）。
 */
export function loadByokPrefs(storage?: StorageLike): ByokPrefs {
  const store = resolveStorage(storage);
  if (!store) return { endpoint: '', model: '' };
  try {
    return {
      endpoint: store.getItem(BYOK_ENDPOINT_STORAGE_KEY) ?? '',
      model: store.getItem(BYOK_MODEL_STORAGE_KEY) ?? '',
    };
  } catch {
    return { endpoint: '', model: '' };
  }
}

/**
 * 返回当前页面会话内存中生效的 BYOK 配置浅拷贝，未配置时返回 null。
 */
export function getActiveByokConfig(): ByokAgentConfig | null {
  return activeByokConfig ? { ...activeByokConfig } : null;
}

/**
 * 校验并保存 BYOK 配置：仅持久化 endpoint 与 model，完整配置（含 key）仅存本页模块内存。
 * 当 keyInput 留空且内存已有生效密钥时，复用现有密钥。
 */
export function saveByokConfig(
  endpoint: string,
  model: string,
  keyInput: string,
  storage?: StorageLike,
): ByokAgentConfig {
  const trimmedKey = keyInput.trim();
  const effectiveKey = trimmedKey || activeByokConfig?.key || '';
  const validated = validateByokAgentConfig(endpoint.trim(), model.trim(), effectiveKey);

  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(BYOK_ENDPOINT_STORAGE_KEY, validated.endpoint);
      store.setItem(BYOK_MODEL_STORAGE_KEY, validated.model);
    } catch {
      // 隐私模式或存储受限时仍允许当前会话在内存使用
    }
  }

  activeByokConfig = { ...validated };
  return { ...validated };
}

/**
 * 清除内存中的 BYOK 配置（含 API 密钥）；clearPrefs 为 true 时一并清除本地 endpoint/model 偏好。
 */
export function clearByokConfig(clearPrefs = false, storage?: StorageLike): void {
  activeByokConfig = null;
  if (!clearPrefs) return;
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(BYOK_ENDPOINT_STORAGE_KEY);
    store.removeItem(BYOK_MODEL_STORAGE_KEY);
  } catch {
    // 忽略存储受限异常
  }
}
