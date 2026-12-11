export interface ModelToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ModelToolCall {
  id: string
  name: string
  arguments: unknown
}

export type ModelMessage =
  | { role: 'user' | 'assistant'; content: string; toolCalls?: ModelToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface ModelTurnInput {
  model: string
  system: string
  messages: ModelMessage[]
  tools: ModelToolDefinition[]
  maxOutputTokens: number
  temperature: number
  signal: AbortSignal
}

export interface ModelTurn {
  toolCalls: ModelToolCall[]
}

export interface ModelProvider {
  stream(
    input: ModelTurnInput,
    onText: (delta: string) => Promise<void>,
  ): Promise<ModelTurn>
}

export interface AgentTool {
  definition: ModelToolDefinition
  execute: (input: unknown, signal: AbortSignal) => Promise<string>
}
