import { executeTool, SYSTEM_PROMPT, TOOL_DEFINITIONS } from './tools.js';
import type {
  AgentEvent,
  AssistantToolContext,
  ChatMessage,
  ModelClient,
} from './types.js';

export interface RunAgentTurnOptions {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  client: ModelClient;
  ctx: AssistantToolContext;
  maxToolRounds: number;
  signal?: AbortSignal;
  onEvent?: (event: AgentEvent) => void;
}

export async function runAgentTurn(
  opts: RunAgentTurnOptions
): Promise<{ text: string }> {
  const working: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...opts.messages
      .filter(
        (m) =>
          (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
      )
      .map((m) => ({ role: m.role, content: m.content })),
  ];

  for (let round = 0; ; round++) {
    const response = await opts.client.complete(working, TOOL_DEFINITIONS, opts.signal);
    if (response.toolCalls.length === 0) {
      const text = response.content ?? '';
      opts.onEvent?.({ type: 'delta', text });
      opts.onEvent?.({ type: 'done' });
      return { text };
    }

    if (round >= opts.maxToolRounds) {
      opts.onEvent?.({ type: 'error', message: '工具调用轮数超过上限' });
      throw new Error('tool_round_limit');
    }

    working.push({
      role: 'assistant',
      content: response.content,
      tool_calls: response.toolCalls,
    });

    for (const call of response.toolCalls) {
      const name = call.function.name;
      opts.onEvent?.({ type: 'status', message: '正在查询：' + name });
      let args: Record<string, unknown>;
      try {
        const parsed = JSON.parse(call.function.arguments || '{}') as unknown;
        args = (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
          ? parsed
          : {}) as Record<string, unknown>;
      } catch {
        working.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: 'invalid_tool_arguments' }),
        });
        continue;
      }
      const content = executeTool(name, args, opts.ctx);
      working.push({
        role: 'tool',
        tool_call_id: call.id,
        content,
      });
    }
  }
}
