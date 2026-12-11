import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentContext, AgentRequest } from '@sathi/shared'
import {
  createAgentRequest,
  decodeAgentEvents,
  requestFreshAgentContext,
  streamAgentEvents,
} from './api/agentClient'
import { DEFAULT_ASSISTANT_SETTINGS } from './api/settings'

const context: AgentContext = {
  snapshot: {
    url: 'https://example.gov.in/application',
    hostname: 'example.gov.in',
    title: 'Application',
    capturedAt: 10,
    sections: [{
      id: 'personal',
      title: 'Personal details',
      fields: [{
        ref: 'sathi-field-1',
        label: 'Full name',
        kind: 'text',
        sensitive: false,
        labelSource: 'label-for',
        required: true,
        disabled: false,
        readOnly: false,
        filled: true,
        invalid: false,
      }],
    }],
    totals: { fields: 1, required: 1, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: {},
}

const request: AgentRequest = {
  conversationId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
  messages: [{ role: 'user', content: 'What should I review?' }],
  ...context,
  settings: { language: 'auto', webSearch: false },
}

afterEach(() => vi.unstubAllGlobals())

describe('agent client', () => {
  it('decodes UTF-8 split across chunks and ignores heartbeat comments', async () => {
    const encoder = new TextEncoder()
    const prefix = encoder.encode(': heartbeat\r\n\r\ndata: {"type":"text_delta","text":"')
    const kannada = encoder.encode('ಕನ್ನಡ')
    const suffix = encoder.encode('"}\r\n\r\n: ping\r\n\r\ndata: {"type":"done"}\r\n\r\n')
    const chunks = [
      prefix,
      kannada.slice(0, 2),
      kannada.slice(2, 5),
      kannada.slice(5),
      suffix,
    ]
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        chunks.forEach((chunk) => stream.enqueue(chunk))
        stream.close()
      },
    })

    const events = []
    for await (const event of decodeAgentEvents(body)) events.push(event)

    expect(events).toEqual([
      { type: 'text_delta', text: 'ಕನ್ನಡ' },
      { type: 'done' },
    ])
  })

  it('rejects an incomplete final SSE event', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('data: {"type":"done"}'))
        stream.close()
      },
    })

    await expect(async () => {
      for await (const _event of decodeAgentEvents(body)) { /* consume */ }
    }).rejects.toThrow('stream ended unexpectedly')
  })

  it('requests a fresh context from the captured tab', async () => {
    const sendMessage = vi.fn(async () => context)
    vi.stubGlobal('chrome', { tabs: { sendMessage } })

    await expect(requestFreshAgentContext(42, new AbortController().signal)).resolves.toEqual(context)
    expect(sendMessage).toHaveBeenCalledWith(42, {
      type: 'GET_AGENT_CONTEXT',
      tabId: 42,
      origin: 'panel',
    })
  })

  it('omits filled and invalid state when the setting is off', () => {
    const messages = Array.from({ length: 15 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' as const : 'assistant' as const,
      content: `turn ${index}`,
    }))
    const built = createAgentRequest(
      context,
      messages,
      { ...DEFAULT_ASSISTANT_SETTINGS, shareFilledState: false },
      request.conversationId,
    )
    const field = built.snapshot.sections[0]?.fields[0]

    expect(built.messages).toHaveLength(12)
    expect(built.messages[0]?.content).toBe('turn 3')
    expect(field && 'filled' in field).toBe(false)
    expect(field && 'invalid' in field).toBe(false)
  })

  it('streams through the only extension fetch and includes the install id', async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({ sathiInstallId: '4a4b9ea8-5148-4efb-8801-c4510c69e854' })) } },
    })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({
        'X-Sathi-Install-Id': '4a4b9ea8-5148-4efb-8801-c4510c69e854',
      })
      expect(JSON.parse(String(init?.body))).toMatchObject({ messages: request.messages })
      return new Response('data: {"type":"text_delta","text":"Answer"}\n\ndata: {"type":"done"}\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const events = []
    for await (const event of streamAgentEvents(request, new AbortController().signal)) events.push(event)

    expect(events.map((event) => event.type)).toEqual(['text_delta', 'done'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requires a terminal event and rejects events after completion', async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({ sathiInstallId: '4a4b9ea8-5148-4efb-8801-c4510c69e854' })) } },
    })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('data: {"type":"text_delta","text":"Partial"}\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      }))
      .mockResolvedValueOnce(new Response('data: {"type":"done"}\n\ndata: {"type":"text_delta","text":"extra"}\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      }))
    vi.stubGlobal('fetch', fetchMock)
    const consume = async (): Promise<void> => {
      for await (const _event of streamAgentEvents(request, new AbortController().signal)) { /* consume */ }
    }

    await expect(consume()).rejects.toMatchObject({ code: 'incomplete_stream' })
    await expect(consume()).rejects.toMatchObject({ code: 'invalid_stream' })
  })

  it('aborts the fetch when the caller cancels', async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({ sathiInstallId: '4a4b9ea8-5148-4efb-8801-c4510c69e854' })) } },
    })
    let requestSignal: AbortSignal | null | undefined
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      requestSignal = init?.signal
      requestSignal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })))
    const controller = new AbortController()
    const iterator = streamAgentEvents(request, controller.signal)
    const pending = iterator.next()
    await Promise.resolve()
    controller.abort()

    await expect(pending).rejects.toBeDefined()
    expect(requestSignal?.aborted).toBe(true)
  })
})
