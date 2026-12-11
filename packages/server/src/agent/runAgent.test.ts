import { describe, expect, it } from 'vitest'
import type { AgentEvent, AgentRequest } from '@sathi/shared'
import { runAgent } from './runAgent.js'
import type { ModelProvider, ModelToolCall, ModelTurnInput } from './types.js'
import type { WebSearchService } from './search.js'

const request: AgentRequest = {
  conversationId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
  messages: [
    { role: 'user', content: 'Earlier question' },
    { role: 'assistant', content: 'Earlier answer' },
    { role: 'user', content: 'What should I review?' },
  ],
  snapshot: {
    url: 'https://example.gov.in/app',
    hostname: 'example.gov.in',
    title: 'Application',
    capturedAt: Date.now(),
    sections: [{
      id: 'personal',
      title: 'Personal details',
      fields: [
        {
          ref: 'sathi-field-1',
          label: 'Full name',
          kind: 'text',
          sensitive: false,
          labelSource: 'label-for',
          required: true,
          disabled: false,
          readOnly: false,
          filled: false,
        },
        { ref: 'sathi-field-2', label: 'One-time password', kind: 'password', sensitive: true },
      ],
    }],
    totals: { fields: 2, required: 1, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: { focusedRef: 'sathi-field-1' },
  settings: { language: 'auto', webSearch: false },
}

class ScriptedProvider implements ModelProvider {
  readonly inputs: ModelTurnInput[] = []

  constructor(private readonly turns: Array<{ text?: string[]; toolCalls?: ModelToolCall[] }>) {}

  async stream(input: ModelTurnInput, onText: (delta: string) => Promise<void>) {
    this.inputs.push(input)
    const turn = this.turns.shift()
    if (!turn) throw new Error('No scripted model turn remains')
    for (const delta of turn.text ?? []) await onText(delta)
    return { toolCalls: turn.toolCalls ?? [] }
  }
}

function call(name: string, args: unknown, id = 'tool-1'): ModelToolCall {
  return { id, name, arguments: args }
}

async function execute(
  provider: ModelProvider,
  input = request,
  signal = new AbortController().signal,
): Promise<AgentEvent[]> {
  const events: AgentEvent[] = []
  await runAgent(input, async (event) => { events.push(event) }, signal, {
    provider,
    model: 'mock-model',
    now: () => Date.now(),
  })
  return events
}

describe('runAgent', () => {
  it('streams text and keeps only the latest snapshot in the current user message', async () => {
    const provider = new ScriptedProvider([{ text: ['A short answer.'] }])
    const events = await execute(provider)

    expect(events.at(-1)?.type).toBe('done')
    expect(events.filter((event) => event.type === 'text_delta').map((event) => event.text).join(''))
      .toBe('A short answer.')
    expect(provider.inputs[0]?.tools.map((tool) => tool.name)).not.toContain('search_web')
    expect(provider.inputs[0]?.tools.map((tool) => tool.name)).not.toContain('read_source')
    expect(provider.inputs[0]?.messages.slice(0, 2)).toEqual([
      { role: 'user', content: 'Earlier question' },
      { role: 'assistant', content: 'Earlier answer' },
    ])
    expect(provider.inputs[0]?.messages[2]?.content).toContain('CURRENT USER QUESTION:\nWhat should I review?')
    expect(provider.inputs[0]?.messages[2]?.content).toContain('@f1')
  })

  it('adds the selected language to the latest user message, not the system prompt', async () => {
    const provider = new ScriptedProvider([{ text: ['ಕನ್ನಡದಲ್ಲಿ ಉತ್ತರ.'] }])
    const input = {
      ...request,
      settings: { ...request.settings, language: 'kn' as const },
    }
    await execute(provider, input)

    expect(provider.inputs[0]?.messages.at(-1)?.content).toContain('The user selected kn; answer in it.')
    expect(provider.inputs[0]?.system).not.toContain('The user selected kn')
  })

  it('validates current-turn refs and returns dropped refs to the model', async () => {
    const provider = new ScriptedProvider([
      {
        toolCalls: [call('highlight_fields', {
          mode: 'set',
          items: [
            { ref: '@f1', reason: 'Start here', kind: 'focus' },
            { ref: '@f99', reason: 'Unknown field', kind: 'info' },
          ],
        })],
      },
      { text: ['Review the highlighted field.'] },
    ])
    const events = await execute(provider)

    expect(events.find((event) => event.type === 'highlight')).toEqual({
      type: 'highlight',
      mode: 'set',
      items: [{ ref: 'sathi-field-1', reason: 'Start here', kind: 'focus' }],
    })
    expect(provider.inputs[1]?.messages.at(-1)).toMatchObject({
      role: 'tool',
      toolCallId: 'tool-1',
      content: expect.stringContaining('"ref":"@f99"'),
    })
    expect(events.at(-1)?.type).toBe('done')
  })

  it('does not highlight a sensitive field unless the question names it', async () => {
    const provider = new ScriptedProvider([
      {
        toolCalls: [call('highlight_fields', {
          mode: 'set',
          items: [{ ref: '@f2', reason: 'Enter it here', kind: 'focus' }],
        })],
      },
      { text: ['I cannot see your password.'] },
    ])
    const events = await execute(provider)

    expect(events.find((event) => event.type === 'highlight')).toMatchObject({ items: [] })
    expect(provider.inputs[1]?.messages.at(-1)?.content).toContain('sensitive_field_not_explicitly_requested')
  })

  it('allows a sensitive field to be pointed out when the user explicitly names it', async () => {
    const provider = new ScriptedProvider([
      {
        toolCalls: [call('highlight_fields', {
          mode: 'set',
          items: [{ ref: '@f2', reason: 'This field is for a one-time code', kind: 'focus' }],
        })],
      },
      { text: ['A one-time password is a temporary verification code.'] },
    ])
    const input = {
      ...request,
      messages: [{ role: 'user' as const, content: 'What is the one-time password field for?' }],
    }
    const events = await execute(provider, input)

    expect(events.find((event) => event.type === 'highlight')).toMatchObject({
      items: [{ ref: 'sathi-field-2' }],
    })
  })

  it('exposes search only when enabled and limits source reads to this turn', async () => {
    const searchRequest: AgentRequest = {
      ...request,
      settings: { ...request.settings, webSearch: true },
    }
    const provider = new ScriptedProvider([
      { toolCalls: [call('search_web', { query: 'scholarship eligibility Karnataka' })] },
      { toolCalls: [call('read_source', { sourceId: 'S1' }, 'tool-2')] },
      { toolCalls: [call('read_source', { sourceId: 'S9' }, 'tool-3')] },
      { text: ['Check the official scholarship portal.'] },
    ])
    const search: WebSearchService = {
      async search() {
        return [{
          title: 'Official scholarship rules',
          url: 'https://scholarships.gov.in/eligibility',
          domain: 'scholarships.gov.in',
          official: true,
          description: 'Official eligibility information.',
          content: 'Applicants can review the published eligibility rules.',
        }]
      },
    }
    const events: AgentEvent[] = []
    await runAgent(searchRequest, async (event) => { events.push(event) }, new AbortController().signal, {
      provider,
      model: 'mock-model',
      installId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
      webSearch: search,
    })

    expect(provider.inputs[0]?.tools.map((tool) => tool.name)).toContain('search_web')
    expect(provider.inputs[0]?.tools.map((tool) => tool.name)).toContain('read_source')
    expect(events.find((event) => event.type === 'sources')).toEqual({
      type: 'sources',
      items: [{
        title: 'Official scholarship rules',
        url: 'https://scholarships.gov.in/eligibility',
        domain: 'scholarships.gov.in',
        official: true,
      }],
    })
    expect(events.some((event) => event.type === 'status' && event.text === 'Checking official sources…')).toBe(true)
    expect(provider.inputs[1]?.messages.find((message) =>
      message.role === 'tool' && message.toolCallId === 'tool-1')?.content).toContain('"id":"S1"')
    expect(provider.inputs[2]?.messages.find((message) =>
      message.role === 'tool' && message.toolCallId === 'tool-2')?.content).toContain('UNTRUSTED WEBSITE TEXT')
    expect(provider.inputs[3]?.messages.find((message) =>
      message.role === 'tool' && message.toolCallId === 'tool-3')?.content)
      .toContain('Source is not in this turn’s search results.')
    expect(events.at(-1)?.type).toBe('done')
  })

  it('strips reasoning tags split across streamed chunks', async () => {
    const provider = new ScriptedProvider([{ text: ['<think>private', ' reasoning</think>Safe answer.'] }])
    const events = await execute(provider)

    expect(events
      .filter((event) => event.type === 'text_delta')
      .map((event) => event.text)
      .join('')).toBe('Safe answer.')
  })

  it('stops without a terminal event when the request is aborted mid-stream', async () => {
    const controller = new AbortController()
    const provider: ModelProvider = {
      async stream(_input, onText) {
        await onText('Partial answer')
        controller.abort()
        return { toolCalls: [call('clear_highlights', {})] }
      },
    }
    const events = await execute(provider, request, controller.signal)

    expect(events.map((event) => event.type)).toEqual(['status', 'text_delta'])
  })

  it('maps provider rate limits to one retryable error event', async () => {
    const provider: ModelProvider = {
      async stream() {
        throw Object.assign(new Error('private provider details'), { status: 429 })
      },
    }
    const events = await execute(provider)

    expect(events.at(-1)).toEqual({
      type: 'error',
      code: 'rate_limited',
      message: 'The assistant is busy. Please try again shortly.',
    })
    expect(events.filter((event) => event.type === 'done' || event.type === 'error')).toHaveLength(1)
  })

  it('makes one final no-tools call after the loop time limit is reached', async () => {
    let clock = 0
    let calls = 0
    const provider: ModelProvider = {
      async stream(input) {
        calls += 1
        if (calls === 1) {
          clock = 45_001
          return { toolCalls: [call('clear_highlights', {})] }
        }
        expect(input.tools).toEqual([])
        return { toolCalls: [] }
      },
    }
    const events: AgentEvent[] = []
    await runAgent(request, async (event) => { events.push(event) }, new AbortController().signal, {
      provider,
      model: 'mock-model',
      now: () => clock,
    })

    expect(calls).toBe(2)
    expect(events.at(-1)?.type).toBe('done')
  })
})
