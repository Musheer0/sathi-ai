import { GoogleGenAI, type Content, type FunctionCall, type Part } from '@google/genai'
import Groq from 'groq-sdk'
import type { AgentRequest } from '@sathi/shared'
import type {
  ModelMessage,
  ModelProvider,
  ModelToolCall,
  ModelToolDefinition,
  ModelTurnInput,
} from './types.js'
import { env } from '../env.js'

function parseArguments(value: string | undefined): unknown {
  if (!value) return {}
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toGroqMessages(system: string, messages: ModelMessage[]): Groq.Chat.ChatCompletionMessageParam[] {
  const result: Groq.Chat.ChatCompletionMessageParam[] = [{ role: 'system', content: system }]
  for (const message of messages) {
    if (message.role === 'tool') {
      result.push({ role: 'tool', tool_call_id: message.toolCallId, content: message.content })
    } else if (message.role === 'assistant' && message.toolCalls?.length) {
      result.push({
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map((toolCall) => ({
          id: toolCall.id,
          type: 'function',
          function: { name: toolCall.name, arguments: JSON.stringify(toolCall.arguments) },
        })),
      })
    } else {
      result.push({ role: message.role, content: message.content })
    }
  }
  return result
}

function groqTools(tools: ModelToolDefinition[]): Groq.Chat.ChatCompletionTool[] {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }))
}

class GroqProvider implements ModelProvider {
  constructor(private readonly client: Groq) {}

  async stream(
    input: ModelTurnInput,
    onText: (delta: string) => Promise<void>,
  ): Promise<{ toolCalls: ModelToolCall[] }> {
    const stream = await this.client.chat.completions.create({
      model: input.model,
      messages: toGroqMessages(input.system, input.messages),
      tools: groqTools(input.tools),
      tool_choice: input.tools.length ? 'auto' : 'none',
      parallel_tool_calls: false,
      max_completion_tokens: input.maxOutputTokens,
      temperature: input.temperature,
      stream: true,
    }, { signal: input.signal, maxRetries: 0 })

    const calls = new Map<number, { id: string; name: string; arguments: string }>()
    for await (const chunk of stream) {
      if (input.signal.aborted) break
      const delta = chunk.choices[0]?.delta
      if (typeof delta?.content === 'string') await onText(delta.content)
      for (const part of delta?.tool_calls ?? []) {
        const existing = calls.get(part.index) ?? { id: '', name: '', arguments: '' }
        if (part.id) existing.id = part.id
        if (part.function?.name) existing.name += part.function.name
        if (part.function?.arguments) existing.arguments += part.function.arguments
        calls.set(part.index, existing)
      }
    }
    return {
      toolCalls: [...calls.entries()]
        .sort(([left], [right]) => left - right)
        .map(([index, call]) => ({
          id: call.id || `groq-${index}`,
          name: call.name,
          arguments: parseArguments(call.arguments),
        })),
    }
  }
}

function geminiContents(messages: ModelMessage[]): Content[] {
  const result: Content[] = []
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]!
    if (message.role === 'tool') {
      const parts: Part[] = []
      while (index < messages.length && messages[index]!.role === 'tool') {
        const toolMessage = messages[index]!
        if (toolMessage.role !== 'tool') break
        parts.push({
          functionResponse: {
            id: toolMessage.toolCallId,
            name: toolMessage.name,
            response: { output: parseArguments(toolMessage.content) },
          },
        })
        index += 1
      }
      index -= 1
      result.push({
        role: 'user',
        parts,
      })
      continue
    }
    const parts: Part[] = []
    if (message.content) parts.push({ text: message.content })
    for (const toolCall of message.toolCalls ?? []) {
      parts.push({
        functionCall: {
          id: toolCall.id,
          name: toolCall.name,
          args: isRecord(toolCall.arguments)
            ? toolCall.arguments
            : { invalidArguments: toolCall.arguments },
        } satisfies FunctionCall,
      })
    }
    result.push({ role: message.role === 'assistant' ? 'model' : 'user', parts })
  }
  return result
}

function geminiTools(tools: ModelToolDefinition[]) {
  if (tools.length === 0) return undefined
  return [{
    functionDeclarations: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: tool.parameters,
    })),
  }]
}

class GeminiProvider implements ModelProvider {
  constructor(private readonly client: GoogleGenAI) {}

  async stream(
    input: ModelTurnInput,
    onText: (delta: string) => Promise<void>,
  ): Promise<{ toolCalls: ModelToolCall[] }> {
    const response = await this.client.models.generateContentStream({
      model: input.model,
      contents: geminiContents(input.messages),
      config: {
        systemInstruction: input.system,
        tools: geminiTools(input.tools),
        maxOutputTokens: input.maxOutputTokens,
        temperature: input.temperature,
        abortSignal: input.signal,
      },
    })
    const toolCalls: ModelToolCall[] = []
    for await (const chunk of response) {
      if (input.signal.aborted) break
      for (const candidate of chunk.candidates ?? []) {
        for (const part of candidate.content?.parts ?? []) {
          if (typeof part.text === 'string') await onText(part.text)
          if (part.functionCall) {
            toolCalls.push({
              id: part.functionCall.id ?? `gemini-${toolCalls.length}`,
              name: part.functionCall.name || 'unknown_tool',
              arguments: part.functionCall.args ?? {},
            })
          }
        }
      }
    }
    return { toolCalls }
  }
}

export function createModelProvider(): ModelProvider {
  if (env.AI === 'GROQ') {
    if (!env.GROQ_API_KEY) throw new Error('GROQ_API_KEY is not configured')
    return new GroqProvider(new Groq({ apiKey: env.GROQ_API_KEY }))
  }
  if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not configured')
  return new GeminiProvider(new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }))
}

export function pickModel(_request?: AgentRequest): string {
  if (!env.AGENT_MODEL) throw new Error('AGENT_MODEL is not configured')
  return env.AGENT_MODEL
}
