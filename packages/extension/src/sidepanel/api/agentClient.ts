import { parseSSE, validateAgentRequest, type AgentRequest, type AgentEvent } from '@sathi/shared'
import type { FormField, PageSnapshot } from '@shared/types'
import { getInstallId } from './installId'

const FIELD_KINDS = new Set([
  'text', 'email', 'tel', 'number', 'date', 'time', 'select', 'textarea',
  'radio-group', 'checkbox', 'checkbox-group', 'file', 'password', 'range', 'color', 'custom',
])

function agentFieldKind(field: FormField): AgentRequest['snapshot']['sections'][number]['fields'][number]['kind'] {
  if (field.type === 'radio') return 'radio-group'
  if (field.type === 'checkbox-group') return 'checkbox-group'
  return FIELD_KINDS.has(field.type)
    ? field.type as AgentRequest['snapshot']['sections'][number]['fields'][number]['kind']
    : 'custom'
}

function requestForSnapshot(snapshot: PageSnapshot): AgentRequest {
  const pageUrl = new URL(snapshot.url)
  return validateAgentRequest({
    conversationId: crypto.randomUUID(),
    messages: [{ role: 'user', content: 'hello' }],
    snapshot: {
      url: `${pageUrl.origin}${pageUrl.pathname}`,
      hostname: snapshot.hostname,
      title: snapshot.title,
      capturedAt: snapshot.capturedAt,
      sections: snapshot.sections.map((section) => ({
        id: section.id,
        title: section.title,
        ...(section.parentTitle ? { parentTitle: section.parentTitle } : {}),
        fields: section.fields.map((field) => {
          const base = {
            ref: field.id,
            label: field.label,
            kind: agentFieldKind(field),
            sensitive: Boolean(field.sensitive),
          }
          if (field.sensitive) return base
          return {
            ...base,
            sensitive: false as const,
            labelSource: field.labelSource,
            required: field.required,
            disabled: field.disabled,
            readOnly: field.readOnly,
            ...(field.description ? { description: field.description } : {}),
            ...(field.options ? {
              options: field.options.slice(0, 40).map((option) => option.label),
              ...(field.optionsTruncated ? { optionsTruncated: field.optionsTruncated } : {}),
            } : {}),
            ...(field.placeholder ? { placeholder: field.placeholder } : {}),
          }
        }),
      })),
      totals: {
        fields: snapshot.totalFields,
        required: snapshot.sections.flatMap((section) => section.fields).filter((field) => field.required).length,
        invalid: 0,
      },
    },
    pageContext: { headings: [], instructions: [], buttons: [] },
    userState: {},
    settings: { language: 'auto', webSearch: false },
  })
}

export async function testAgentServer(snapshot: PageSnapshot): Promise<string> {
  const installId = await getInstallId()
  const origin = import.meta.env.VITE_AGENT_SERVER_ORIGIN || 'http://localhost:3000'
  const response = await fetch(`${origin}/v1/agent/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sathi-Install-Id': installId,
    },
    body: JSON.stringify(requestForSnapshot(snapshot)),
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
