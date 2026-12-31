import type { Dataset, ReviewDataset } from '@carcompare/data';

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ModelResponse {
  content: string | null;
  toolCalls: ToolCall[];
}

export interface ModelClient {
  complete(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    signal?: AbortSignal
  ): Promise<ModelResponse>;
}

export type AgentEvent =
  | { type: 'status'; message: string }
  | { type: 'delta'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface AssistantToolContext {
  dataset: Dataset;
  reviews: ReviewDataset;
  siteUrl: string;
}
