import type { ChatMessage } from './types.js';
import type { LlmConfig } from './config.js';
import type { ModelClient, ModelResponse, ToolCall, ToolDefinition } from './types.js';

export function createOpenAIClient(
  llm: LlmConfig,
  fetchImpl: typeof fetch = fetch
): ModelClient {
  return {
    async complete(
      messages: ChatMessage[],
      tools: ToolDefinition[],
      signal?: AbortSignal
    ): Promise<ModelResponse> {
      const response = await fetchImpl(`${llm.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${llm.apiKey}`,
        },
        body: JSON.stringify({
          model: llm.model,
          messages,
          tools,
          tool_choice: 'auto',
        }),
        signal,
      });
      if (!response.ok) {
        throw new Error(`model_http_${response.status}`);
      }
      const data = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id?: string;
              type?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      const message = data?.choices?.[0]?.message ?? {};
      const toolCalls: ToolCall[] = (message.tool_calls ?? []).map((call, index) => ({
        id: typeof call?.id === 'string' && call.id ? call.id : `call_${index}`,
        type: 'function',
        function: {
          name: String(call?.function?.name ?? ''),
          arguments:
            typeof call?.function?.arguments === 'string'
              ? call.function.arguments
              : JSON.stringify(call?.function?.arguments ?? {}),
        },
      }));
      return {
        content: typeof message.content === 'string' ? message.content : null,
        toolCalls,
      };
    },
  };
}
