export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatEvent {
  type?: string;
  message?: string;
  text?: string;
}

export const STORAGE_KEY = 'carcompare.assistant.messages.v1';
export const DEFAULT_MAX_MESSAGES = 20;

export function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object') return false;
  const item = value as { role?: unknown; content?: unknown };
  return (
    (item.role === 'user' || item.role === 'assistant') &&
    typeof item.content === 'string'
  );
}

export function parseStoredMessages(raw: string | null): ChatMessage[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isChatMessage)
      .map((m) => ({ role: m.role, content: m.content }));
  } catch {
    return [];
  }
}

export function buildRequestMessages(
  messages: readonly ChatMessage[],
  maxMessages: number = DEFAULT_MAX_MESSAGES
): ChatMessage[] {
  if (maxMessages <= 0) return [];
  const valid = messages
    .filter(isChatMessage)
    .map((m) => ({ role: m.role, content: m.content }));
  let recent = valid.slice(-maxMessages);
  while (recent.length > 0 && recent[0].role !== 'user') {
    recent = recent.slice(1);
  }
  return recent;
}

export function parseSseChunk(chunk: string): ChatEvent[] {
  const events: ChatEvent[] = [];
  for (const line of chunk.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice('data:'.length).trim();
    if (!payload) continue;
    try {
      const event: unknown = JSON.parse(payload);
      if (event && typeof event === 'object' && !Array.isArray(event)) {
        events.push(event as ChatEvent);
      }
    } catch {
      // 忽略格式不完整的单个事件，继续读取后续事件
    }
  }
  return events;
}

export function parseSseBuffer(buffer: string): { events: ChatEvent[]; rest: string } {
  const events: ChatEvent[] = [];
  let rest = buffer;
  let boundary = rest.indexOf('\n\n');
  while (boundary !== -1) {
    events.push(...parseSseChunk(rest.slice(0, boundary)));
    rest = rest.slice(boundary + 2);
    boundary = rest.indexOf('\n\n');
  }
  return { events, rest };
}

export function errorMessage(status: number, code: string): string {
  if (status === 503 || code === 'assistant_not_configured') return '助手暂不可用';
  if (status === 429 || code === 'rate_limited') return '请求过于频繁，请稍后重试';
  if (status === 413 || code === 'payload_too_large' || code === 'message_too_long') {
    return '问题内容过长，请精简后重试';
  }
  if (status === 400 || code === 'invalid_request') return '请求内容不合法，请检查后重试';
  return '请求失败，请稍后重试';
}
