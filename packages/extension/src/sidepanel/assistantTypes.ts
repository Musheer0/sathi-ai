import type { AgentEvent, HighlightInstruction } from '@sathi/shared'

export type AssistantSource = Extract<AgentEvent, { type: 'sources' }>['items'][number]

export interface AssistantUiMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  highlights?: HighlightInstruction[]
  appliedRefs?: string[]
  skippedRefs?: string[]
  sources?: AssistantSource[]
  searched?: boolean
  error?: {
    code: string
    message: string
    retryAfterSeconds?: number
  }
}
