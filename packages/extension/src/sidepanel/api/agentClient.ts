import {
  AgentContextSchema,
  parseSSE,
  validateAgentRequest,
  type AgentEvent,
  type AgentRequest,
  type AgentContext,
} from '@sathi/shared'
import { getInstallId } from './installId'
import type { AssistantSettings } from './settings'

const CONTEXT_TIMEOUT_MS = 3_000
const REQUEST_TIMEOUT_MS = 60_000

export class AgentClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'AgentClientError'
  }
}

export async function requestFreshAgentContext(
  tabId: number,
  signal: AbortSignal,
): Promise<AgentContext> {
  if (signal.aborted) throw signal.reason
  let timeout: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined
  const request = chrome.tabs.sendMessage(tabId, {
    type: 'GET_AGENT_CONTEXT',
    tabId,
    origin: 'panel',
  })
  const cancelled = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new AgentClientError(
      'Could not refresh the page context in time.',
      'context_timeout',
    )), CONTEXT_TIMEOUT_MS)
    onAbort = () => reject(signal.reason)
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    const raw: unknown = await Promise.race([request, cancelled])
    return AgentContextSchema.parse(raw)
  } finally {
    if (timeout) clearTimeout(timeout)
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

export async function* decodeAgentEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<AgentEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let complete = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const parsed = parseSSE(buffer)
      buffer = parsed.remainder
      for (const event of parsed.events) yield event
      if (done) {
        complete = true
        if (buffer.trim()) throw new AgentClientError('The assistant stream ended unexpectedly.', 'incomplete_stream')
        return
      }
    }
  } finally {
    if (!complete) {
      try {
        await reader.cancel()
      } catch {
        // The stream may already be closed by an abort.
      }
    }
    reader.releaseLock()
  }
}

export async function* streamAgentEvents(
  request: AgentRequest,
  signal: AbortSignal,
): AsyncGenerator<AgentEvent> {
  if (signal.aborted) throw signal.reason
  const controller = new AbortController()
  const abort = (): void => controller.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('Assistant request timed out')), REQUEST_TIMEOUT_MS)
  let completed = false

  try {
    const installId = await getInstallId()
    const origin = import.meta.env.VITE_AGENT_SERVER_ORIGIN || 'http://localhost:3000'
    const response = await fetch(`${origin}/v1/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sathi-Install-Id': installId,
      },
      body: JSON.stringify(validateAgentRequest(request)),
      signal: controller.signal,
    }).catch((error: unknown) => {
      if (signal.aborted) throw error
      if (controller.signal.aborted) {
        throw new AgentClientError('The assistant request timed out.', 'timeout')
      }
      throw new AgentClientError('Could not connect to the assistant server.', 'offline')
    })

    if (!response.ok) throw await responseError(response)
    if (!response.body) throw new AgentClientError('The assistant server returned no stream.', 'invalid_stream')

    let terminalSeen = false
    for await (const event of decodeAgentEvents(response.body)) {
      if (signal.aborted) throw signal.reason
      if (terminalSeen) throw new AgentClientError('The assistant stream continued after its terminal event.', 'invalid_stream')
      if (event.type === 'done' || event.type === 'error') terminalSeen = true
      yield event
    }
    if (!terminalSeen) throw new AgentClientError('The assistant stream ended before completing.', 'incomplete_stream')
    completed = true
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    if (!completed) controller.abort()
  }
}

export async function testAgentServer(tabId: number): Promise<string> {
  const controller = new AbortController()
  const context = await requestFreshAgentContext(tabId, controller.signal)
  const request = validateAgentRequest({
    conversationId: crypto.randomUUID(),
    messages: [{ role: 'user', content: 'hello' }],
    ...context,
    settings: { language: 'auto', webSearch: false },
  })
  let text = ''
  for await (const event of streamAgentEvents(request, controller.signal)) {
    if (event.type === 'text_delta') text += event.text
    if (event.type === 'error') throw new AgentClientError(event.message, event.code)
  }
  return text
}

export function createAgentRequest(
  context: AgentContext,
  messages: AgentRequest['messages'],
  settings: AssistantSettings,
  conversationId: string,
): AgentRequest {
  const snapshot = settings.shareFilledState
    ? context.snapshot
    : {
      ...context.snapshot,
      sections: context.snapshot.sections.map((section) => ({
        ...section,
        fields: section.fields.map((field) => {
          if (field.sensitive) return field
          const { filled: _filled, invalid: _invalid, ...withoutState } = field
          return withoutState
        }),
      })),
    }
  return validateAgentRequest({
    conversationId,
    messages: messages.slice(-12),
    snapshot,
    pageContext: context.pageContext,
    userState: context.userState,
    settings: { language: settings.language, webSearch: settings.webSearch },
  })
}

async function responseError(response: Response): Promise<AgentClientError> {
  let retryAfterSeconds: number | undefined
  const header = Number(response.headers.get('Retry-After'))
  if (Number.isFinite(header) && header > 0) retryAfterSeconds = header
  let body: unknown
  try {
    body = await response.json() as unknown
  } catch {
    body = undefined
  }
  if (typeof body === 'object' && body !== null && 'retryAfterSeconds' in body) {
    const retry = Number(body.retryAfterSeconds)
    if (Number.isFinite(retry) && retry > 0) retryAfterSeconds = retry
  }
  if (response.status === 429) {
    return new AgentClientError('The assistant is busy. Please try again shortly.', 'rate_limited', retryAfterSeconds)
  }
  return new AgentClientError(`The assistant server returned HTTP ${response.status}.`, 'server_error')
}
