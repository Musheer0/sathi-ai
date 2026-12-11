import {
  AgentContextSchema,
  parseSSE,
  serializeSnapshot,
  validateAgentRequest,
  type AgentEvent,
} from '@sathi/shared'
import { getInstallId } from './installId'

export async function testAgentServer(tabId: number): Promise<string> {
  const rawContext: unknown = await chrome.tabs.sendMessage(tabId, {
    type: 'GET_AGENT_CONTEXT',
    tabId,
    origin: 'panel',
  })
  const context = AgentContextSchema.parse(rawContext)
  if (import.meta.env.DEV) {
    console.info('[Sathi AI] serialized agent context:\n' + serializeSnapshot(
      context.snapshot,
      context.pageContext,
      context.userState,
    ))
  }
  const request = validateAgentRequest({
    conversationId: crypto.randomUUID(),
    messages: [{ role: 'user', content: 'hello' }],
    ...context,
    settings: { language: 'auto', webSearch: false },
  })
  const installId = await getInstallId()
  const origin = import.meta.env.VITE_AGENT_SERVER_ORIGIN || 'http://localhost:3000'
  const response = await fetch(`${origin}/v1/agent/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sathi-Install-Id': installId,
    },
    body: JSON.stringify(request),
  })
  if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`)

  const body = await response.text()
  const { events, remainder } = parseSSE(body)
  if (remainder.trim()) throw new Error('Server returned an incomplete SSE event')
  return events
    .filter((event): event is Extract<AgentEvent, { type: 'text_delta' }> => event.type === 'text_delta')
    .map((event) => event.text)
    .join('')
}
