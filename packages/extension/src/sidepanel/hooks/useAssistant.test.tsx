import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentContext } from '@sathi/shared'
import { AgentClientError } from '../api/agentClient'
import { DEFAULT_ASSISTANT_SETTINGS } from '../api/settings'
import type { PageSnapshotController, SnapshotStatus } from './usePageSnapshot'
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
    fillFieldsForTab: vi.fn(async () => ({ applied: [], skipped: [] })),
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
  let settings = DEFAULT_ASSISTANT_SETTINGS
  let panelTab: 'fields' | 'assistant' = 'assistant'
  let pageStatus: SnapshotStatus = 'ready'

  function Harness() {
    assistant = useAssistant(controller, settings, panelTab, pageStatus)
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
    settings = DEFAULT_ASSISTANT_SETTINGS
    panelTab = 'assistant'
    pageStatus = 'ready'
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

  it('stores fill proposals and only fills after approval', async () => {
    const fillFieldsForTab = vi.fn(async () => ({ applied: ['sathi-field-1'], skipped: [] }))
    controller = makeController({ fillFieldsForTab })
    await act(async () => { render() })
    agentApi.streamAgentEvents.mockImplementation(async function* () {
      yield {
        type: 'fill_proposal',
        items: [{
          ref: 'sathi-field-1',
          label: 'Full name',
          kind: 'text' as const,
          value: 'Asha',
        }],
      }
      yield { type: 'done' }
    })

    await act(async () => { assistant.send('Fill my name') })
    await waitFor(() => !assistant.streaming)

    const message = assistant.messages.at(-1)
    expect(message?.fillProposals).toEqual([
      { ref: 'sathi-field-1', label: 'Full name', kind: 'text', value: 'Asha' },
    ])
    expect(fillFieldsForTab).not.toHaveBeenCalled()

    await act(async () => {
      assistant.applyFill(message!.id, [{ ref: 'sathi-field-1', answer: 'Asha' }])
    })
    await waitFor(() => Boolean(assistant.messages.at(-1)?.fillStatus))

    expect(fillFieldsForTab).toHaveBeenCalledWith(42, [{ ref: 'sathi-field-1', answer: 'Asha' }])
    expect(assistant.messages.at(-1)?.fillStatus).toEqual({
      applied: ['sathi-field-1'],
      skipped: [],
    })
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

  it('cancels the older request when a second message is sent', async () => {
    const signals: AbortSignal[] = []
    let firstStarted: () => void = () => undefined
    let secondStarted: () => void = () => undefined
    let releaseFirst: () => void = () => undefined
    let releaseSecond: () => void = () => undefined
    const firstReady = new Promise<void>((resolve) => { firstStarted = resolve })
    const secondReady = new Promise<void>((resolve) => { secondStarted = resolve })
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    const secondGate = new Promise<void>((resolve) => { releaseSecond = resolve })
    agentApi.streamAgentEvents.mockImplementation(async function* (
      _request: unknown,
      signal: AbortSignal,
    ) {
      signals.push(signal)
      const gate = signals.length === 1 ? firstGate : secondGate
      if (signals.length === 1) firstStarted()
      else secondStarted()
      await gate
      if (signal.aborted) throw signal.reason
      yield { type: 'done' }
    })

    await act(async () => { assistant.send('First question') })
    await act(async () => { await firstReady })
    await act(async () => { assistant.send('Second question') })
    await act(async () => { await secondReady })

    expect(signals[0]?.aborted).toBe(true)
    expect(assistant.messages.filter((message) => message.role === 'user').map((message) => message.content))
      .toEqual(['First question', 'Second question'])

    await act(async () => {
      releaseSecond()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    releaseFirst()
    await waitFor(() => !assistant.streaming)
  })

  it('aborts and clears the previous tab when switching captured tabs', async () => {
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
    const nextTab = makeController({
      activeTabId: 99,
      info: { tabId: 99, hostname: 'other.example', url: 'https://other.example/', title: 'Other page' },
    })
    await act(async () => { render(nextTab) })

    expect(requestSignal?.aborted).toBe(true)
    expect(controller.clearAgentHighlightsForTab).toHaveBeenCalledWith(42)
    expect(assistant.messages).toEqual([])
    expect(assistant.statusText).toBe('Page changed; ask again.')
    await act(async () => {
      releaseStream()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  })

  it('reports a localized empty-page error and provider errors', async () => {
    settings = { ...DEFAULT_ASSISTANT_SETTINGS, language: 'kn' }
    agentApi.requestFreshAgentContext.mockResolvedValue({
      ...context,
      snapshot: { ...context.snapshot, sections: [] },
    })
    await act(async () => { render() })
    await act(async () => { assistant.send('Help me') })
    await waitFor(() => assistant.messages.some((message) => message.error?.code === 'empty_snapshot'))
    expect(assistant.messages.at(-1)?.error?.message).toContain('ಯಾವುದೇ ಫಾರ್ಮ್ ಫೀಲ್ಡ್‌ಗಳು')

    agentApi.requestFreshAgentContext.mockResolvedValue(context)
    agentApi.streamAgentEvents.mockImplementation(async function* () {
      throw new AgentClientError('The assistant is busy. Please try again shortly.', 'rate_limited', 30)
    })
    await act(async () => { assistant.send('Try again') })
    await waitFor(() => assistant.messages.at(-1)?.error?.code === 'rate_limited')
    expect(assistant.messages.at(-1)?.error).toMatchObject({
      message: 'The assistant is busy. Please try again shortly.',
      retryAfterSeconds: 30,
    })
  })
})
