export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AssistantSettings {
  llm: LlmConfig | null;
  allowedOrigin: string | null;
  trustProxy: boolean;
  maxBodyBytes: number;
  maxMessages: number;
  maxMessageChars: number;
  maxToolRounds: number;
  requestTimeoutMs: number;
  rateLimitPerMinute: number;
}

const DEFAULTS = {
  maxBodyBytes: 65536,
  maxMessages: 20,
  maxMessageChars: 4000,
  maxToolRounds: 6,
  requestTimeoutMs: 60000,
  rateLimitPerMinute: 20,
} as const;

function positiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): AssistantSettings {
  const baseUrl = env.LLM_BASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const apiKey = env.LLM_API_KEY?.trim() ?? '';
  const model = env.LLM_MODEL?.trim() ?? '';
  const llm = baseUrl && apiKey && model ? { baseUrl, apiKey, model } : null;

  return {
    llm,
    allowedOrigin: env.ALLOWED_ORIGIN?.trim() || null,
    trustProxy: env.TRUST_PROXY === '1',
    maxBodyBytes: positiveInt(env.MAX_BODY_BYTES, DEFAULTS.maxBodyBytes),
    maxMessages: positiveInt(env.MAX_MESSAGES, DEFAULTS.maxMessages),
    maxMessageChars: positiveInt(env.MAX_MESSAGE_CHARS, DEFAULTS.maxMessageChars),
    maxToolRounds: positiveInt(env.MAX_TOOL_ROUNDS, DEFAULTS.maxToolRounds),
    requestTimeoutMs: positiveInt(env.REQUEST_TIMEOUT_MS, DEFAULTS.requestTimeoutMs),
    rateLimitPerMinute: positiveInt(env.RATE_LIMIT_PER_MINUTE, DEFAULTS.rateLimitPerMinute),
  };
}
