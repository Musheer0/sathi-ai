import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentContext } from '@sathi/shared'
import { DEFAULT_ASSISTANT_SETTINGS } from '../api/settings'
import type { PageSnapshotController } from './usePageSnapshot'
import { useAssistant, type AssistantController } from './useAssistant'

const agentApi = vi.hoisted(() => ({
  requestFreshAgentContext: vi.fn(),
  createAgentRequest: vi.fn(),
  streamAgentEvents: vi.fn(),
}))

vi.mock('../api/agentClient', () => ({
  AgentClientError: class AgentClientError extends Error {
    constructor(
      message: string,
      readonly code: string,
      readonly retryAfterSeconds?: number,
    ) {
      super(message)
    }
  },
  ...agentApi,
}))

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
      }],
    }],
    totals: { fields: 1, required: 1, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: {},
}

function makeController(overrides: Partial<PageSnapshotController> = {}): PageSnapshotController {
  return {
    snapshot: null,
    status: 'ready',
    reason: '',
    info: { tabId: 42, hostname: 'example.gov.in', url: context.snapshot.url, title: 'Application' },
    activeTabId: 42,
    navigationVersion: 0,
    hoveredFromPage: null,
    activeField: null,
    tourState: null,
    rescan: vi.fn(),
    highlight: vi.fn(),
    clearHighlight: vi.fn(),
    clearPinned: vi.fn(),
    focusField: vi.fn(),
    pinField: vi.fn(),
    setAgentHighlights: vi.fn(),
    setAgentHighlightsForTab: vi.fn(async () => ({ applied: ['sathi-field-1'], skipped: [] })),
    clearAgentHighlights: vi.fn(),
    clearAgentHighlightsForTab: vi.fn(),
    tourNext: vi.fn(),
    tourPrevious: vi.fn(),
    exitTour: vi.fn(),
    ...overrides,
  }
}

describe('useAssistant', () => {
  let root: Root
  let container: HTMLDivElement
  let assistant: AssistantController
  let controller: PageSnapshotController

  function Harness() {
    assistant = useAssistant(controller, DEFAULT_ASSISTANT_SETTINGS, 'assistant', 'ready')
    return null
  }

  function render(nextController = controller): void {
    controller = nextController
    root.render(<Harness />)
  }

  async function waitFor(predicate: () => boolean): Promise<void> {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (predicate()) return
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }
    throw new Error('Timed out waiting for assistant state')
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    controller = makeController()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    agentApi.requestFreshAgentContext.mockResolvedValue(context)
    agentApi.createAgentRequest.mockImplementation((_context, messages, settings, conversationId) => ({
      ...context,
      messages,
      settings,
      conversationId,
    }))
    await act(async () => { render() })
  })

  afterEach(async () => {
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('fetches fresh context and applies streamed highlights to the captured tab', async () => {
    const instructions = [{
      ref: 'sathi-field-1',
      kind: 'focus' as const,
      message: 'Enter your name',
    }]
    agentApi.streamAgentEvents.mockImplementation(async function* () {
      yield { type: 'text_delta', text: 'Start with your name.' }
      yield { type: 'highlight', mode: 'set', items: instructions }
      yield { type: 'done' }
    })

    await act(async () => { assistant.send(' What should I fill first? ') })
    await waitFor(() => !assistant.streaming)

    expect(agentApi.requestFreshAgentContext).toHaveBeenCalledWith(42, expect.any(AbortSignal))
    expect(agentApi.createAgentRequest).toHaveBeenCalledWith(
      context,
      [{ role: 'user', content: 'What should I fill first?' }],
      DEFAULT_ASSISTANT_SETTINGS,
      expect.any(String),
    )
    expect(controller.setAgentHighlightsForTab).toHaveBeenCalledWith(42, instructions, 'set', true)
    expect(assistant.messages.map((message) => message.content)).toEqual([
      'What should I fill first?',
      'Start with your name.',
    ])
    expect(assistant.hasActiveHighlights).toBe(true)
  })

  it('aborts a running request when the captured page navigates', async () => {
    let requestSignal: AbortSignal | undefined
    let signalReady: () => void = () => undefined
    let releaseStream: () => void = () => undefined
    const ready = new Promise<void>((resolve) => { signalReady = resolve })
    const streamGate = new Promise<void>((resolve) => { releaseStream = resolve })
    agentApi.streamAgentEvents.mockImplementation(async function* (
      _request: unknown,
      signal: AbortSignal,
    ) {
      requestSignal = signal
      signalReady()
      await streamGate
      if (signal.aborted) throw signal.reason
      yield { type: 'done' }
    })

    await act(async () => { assistant.send('Check this application') })
    await act(async () => { await ready })
    const navigatedController = makeController({
      activeTabId: 42,
      info: { tabId: 42, hostname: 'example.gov.in', url: `${context.snapshot.url}/step-2`, title: 'Application' },
      navigationVersion: 1,
    })
    await act(async () => { render(navigatedController) })

    expect(requestSignal?.aborted).toBe(true)
    expect(assistant.messages).toEqual([])
    expect(assistant.statusText).toBe('Page changed; ask again.')
    await act(async () => {
      releaseStream()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => !assistant.streaming)
  })

  it('reports when the user stops a response', async () => {
    let requestSignal: AbortSignal | undefined
    let signalReady: () => void = () => undefined
    let releaseStream: () => void = () => undefined
    const ready = new Promise<void>((resolve) => { signalReady = resolve })
    const streamGate = new Promise<void>((resolve) => { releaseStream = resolve })
    agentApi.streamAgentEvents.mockImplementation(async function* (
      _request: unknown,
      signal: AbortSignal,
    ) {
      requestSignal = signal
      signalReady()
      await streamGate
      if (signal.aborted) throw signal.reason
      yield { type: 'done' }
    })

    await act(async () => { assistant.send('Explain this field') })
    await act(async () => { await ready })
    await act(async () => { assistant.stop() })

    expect(requestSignal?.aborted).toBe(true)
    expect(assistant.statusText).toBe('Response stopped.')
    await act(async () => {
      releaseStream()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => !assistant.streaming)
  })
})
