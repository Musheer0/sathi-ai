import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentEvent, AgentRequest } from '@sathi/shared'
import { AgentClientError, createAgentRequest, requestFreshAgentContext, streamAgentEvents } from '../api/agentClient'
import type { AssistantSettings } from '../api/settings'
import type { AssistantUiMessage } from '../assistantTypes'
import { assistantStrings } from '../i18n'
import type { PageSnapshotController, SnapshotStatus } from './usePageSnapshot'

interface ActiveRequest {
  controller: AbortController
  assistantMessageId: string
  tabId: number
  abortReason: 'stopped' | 'superseded' | 'page_changed' | null
}

interface PageKey {
  tabId: number | null
  url: string
  navigationVersion: number
}

export interface AssistantController {
  messages: AssistantUiMessage[]
  streaming: boolean
  statusText: string
  hasActiveHighlights: boolean
  send: (question: string) => void
  stop: () => void
  newChat: () => void
  retry: () => void
  applyHighlights: (items: NonNullable<AssistantUiMessage['highlights']>, mode: 'set' | 'tour') => void
  clearHighlights: () => void
  applyFill: (
    messageId: string,
    items: Array<{ ref: string; answer: string }>,
  ) => void
}

export function useAssistant(
  controller: PageSnapshotController,
  settings: AssistantSettings,
  panelTab: 'fields' | 'assistant',
  pageStatus: SnapshotStatus,
): AssistantController {
  const [messages, setMessages] = useState<AssistantUiMessage[]>([])
  const messagesRef = useRef<AssistantUiMessage[]>([])
  const [streaming, setStreaming] = useState(false)
  const [statusText, setStatusText] = useState('')
  const [hasActiveHighlights, setHasActiveHighlights] = useState(false)
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID())
  const activeRequestRef = useRef<ActiveRequest | null>(null)
  const historyRef = useRef<AgentRequest['messages']>([])
  const lastQuestionRef = useRef('')
  const panelTabRef = useRef(panelTab)
  const pageStatusRef = useRef(pageStatus)
  const pageKeyRef = useRef<PageKey>({ tabId: null, url: '', navigationVersion: 0 })
  const strings = assistantStrings(settings.language)

  panelTabRef.current = panelTab
  pageStatusRef.current = pageStatus

  const replaceMessages = useCallback((next: AssistantUiMessage[]) => {
    messagesRef.current = next
    setMessages(next)
  }, [])

  const updateMessage = useCallback((
    id: string,
    update: (message: AssistantUiMessage) => AssistantUiMessage,
  ) => {
    replaceMessages(messagesRef.current.map((message) => message.id === id ? update(message) : message))
  }, [replaceMessages])

  const abortActive = useCallback((reason: ActiveRequest['abortReason']) => {
    const active = activeRequestRef.current
    if (!active) return
    active.abortReason = reason
    active.controller.abort(new Error(reason ?? 'Assistant request cancelled'))
    updateMessage(active.assistantMessageId, (message) => ({ ...message, streaming: false }))
    activeRequestRef.current = null
    setStreaming(false)
    setStatusText('')
  }, [updateMessage])

  const stop = useCallback(() => {
    abortActive('stopped')
    setStatusText(strings.stopped)
  }, [abortActive, strings.stopped])

  const newChat = useCallback(() => {
    abortActive('stopped')
    controller.clearAgentHighlights()
    setHasActiveHighlights(false)
    setStatusText('')
    historyRef.current = []
    lastQuestionRef.current = ''
    setConversationId(crypto.randomUUID())
    replaceMessages([])
  }, [abortActive, controller.clearAgentHighlights, replaceMessages])

  useEffect(() => {
    const next: PageKey = {
      tabId: controller.activeTabId,
      url: controller.info?.url ?? '',
      navigationVersion: controller.navigationVersion,
    }
    const previous = pageKeyRef.current
    const pageChanged = previous.tabId !== null && (
      previous.tabId !== next.tabId ||
      Boolean(previous.url && next.url && previous.url !== next.url) ||
      previous.navigationVersion !== next.navigationVersion
    )
    if (pageChanged) {
      const active = activeRequestRef.current
      if (active) {
        active.abortReason = 'page_changed'
        active.controller.abort(new Error('Page changed'))
        activeRequestRef.current = null
        setStreaming(false)
      }
      if (previous.tabId !== null) controller.clearAgentHighlightsForTab(previous.tabId)
      replaceMessages([])
      setHasActiveHighlights(false)
      setStatusText(strings.pageChanged)
      historyRef.current = []
      setConversationId(crypto.randomUUID())
    }
    pageKeyRef.current = next
  }, [
    controller.activeTabId,
    controller.info?.url,
    controller.navigationVersion,
    controller.clearAgentHighlightsForTab,
    replaceMessages,
    strings.pageChanged,
    updateMessage,
  ])

  useEffect(() => () => {
    const active = activeRequestRef.current
    if (active) active.controller.abort(new Error('Assistant panel closed'))
  }, [])

  const send = useCallback((rawQuestion: string) => {
    const question = rawQuestion.trim()
    const tabId = controller.activeTabId
    if (!question || tabId === null || panelTabRef.current !== 'assistant') return
    if (pageStatusRef.current === 'restricted') return

    abortActive('superseded')
    lastQuestionRef.current = question
    const assistantMessageId = crypto.randomUUID()
    const nextMessages = [
      ...messagesRef.current,
      { id: crypto.randomUUID(), role: 'user' as const, content: question },
      { id: assistantMessageId, role: 'assistant' as const, content: '', streaming: true },
    ]
    replaceMessages(nextMessages)
    const active: ActiveRequest = {
      controller: new AbortController(),
      assistantMessageId,
      tabId,
      abortReason: null,
    }
    activeRequestRef.current = active
    setStreaming(true)
    setStatusText('')

    void (async () => {
      let turnMessages: AgentRequest['messages'] = []
      let assistantText = ''
      try {
        const context = await requestFreshAgentContext(tabId, active.controller.signal)
        if (active.controller.signal.aborted) return
        if (context.snapshot.sections.length === 0) {
          updateMessage(assistantMessageId, (message) => ({
            ...message,
            streaming: false,
            error: { code: 'empty_snapshot', message: strings.noFields },
          }))
          return
        }
        turnMessages = [
          ...historyRef.current,
          { role: 'user' as const, content: question },
        ].slice(-12)
        const request = createAgentRequest(context, turnMessages, settings, conversationId)
        for await (const event of streamAgentEvents(request, active.controller.signal)) {
          if (active.controller.signal.aborted) return
          await handleEvent(event, active, assistantMessageId, updateMessage, {
            controller,
            setHasActiveHighlights,
            setStatusText,
            setStreaming,
          })
          if (event.type === 'text_delta') assistantText += event.text
          if (event.type === 'done') {
            historyRef.current = [
              ...turnMessages,
              { role: 'assistant' as const, content: assistantText },
            ].slice(-12)
          }
        }
      } catch (error: unknown) {
        if (active.abortReason === 'page_changed') {
          setStatusText(strings.pageChanged)
        } else if (!active.controller.signal.aborted) {
          const failure = error instanceof AgentClientError
            ? error
            : new AgentClientError('The assistant could not complete this request. Please try again.', 'agent_error')
          updateMessage(assistantMessageId, (message) => ({
            ...message,
            streaming: false,
            error: {
              code: failure.code,
              message: failure.message,
              retryAfterSeconds: failure.retryAfterSeconds,
            },
          }))
        }
      } finally {
        if (activeRequestRef.current === active) {
          activeRequestRef.current = null
          setStreaming(false)
          setStatusText('')
          updateMessage(assistantMessageId, (message) => ({ ...message, streaming: false }))
        }
      }
    })()
  }, [
    abortActive,
    controller,
    conversationId,
    replaceMessages,
    settings,
    strings.noFields,
    strings.pageChanged,
    updateMessage,
  ])

  const retry = useCallback(() => {
    if (lastQuestionRef.current) send(lastQuestionRef.current)
  }, [send])

  const applyHighlights = useCallback((
    items: NonNullable<AssistantUiMessage['highlights']>,
    mode: 'set' | 'tour',
  ) => {
    const tabId = controller.activeTabId
    if (tabId === null || panelTabRef.current !== 'assistant') return
    void controller.setAgentHighlightsForTab(tabId, items, mode, mode === 'tour').then(
      (result) => setHasActiveHighlights(result.applied.length > 0),
      () => setHasActiveHighlights(false),
    )
  }, [controller.activeTabId, controller.setAgentHighlightsForTab])

  const clearHighlights = useCallback(() => {
    const tabId = controller.activeTabId
    if (tabId !== null) controller.clearAgentHighlightsForTab(tabId)
    setHasActiveHighlights(false)
  }, [controller.activeTabId, controller.clearAgentHighlightsForTab])

  const applyFill = useCallback((
    messageId: string,
    items: Array<{ ref: string; answer: string }>,
  ) => {
    const tabId = controller.activeTabId
    if (tabId === null || items.length === 0) return
    void controller.fillFieldsForTab(tabId, items).then(
      (result) => updateMessage(messageId, (message) => ({
        ...message,
        fillStatus: { applied: result.applied, skipped: result.skipped },
        fillError: false,
      })),
      () => updateMessage(messageId, (message) => ({
        ...message,
        fillError: true,
      })),
    )
  }, [controller.activeTabId, controller.fillFieldsForTab, updateMessage])

  return {
    messages,
    streaming,
    statusText,
    hasActiveHighlights,
    send,
    stop,
    newChat,
    retry,
    applyHighlights,
    clearHighlights,
    applyFill,
  }
}

interface EventHandlerContext {
  controller: PageSnapshotController
  setHasActiveHighlights: (value: boolean) => void
  setStatusText: (value: string) => void
  setStreaming: (value: boolean) => void
}

async function handleEvent(
  event: AgentEvent,
  active: ActiveRequest,
  assistantMessageId: string,
  updateMessage: (
    id: string,
    update: (message: AssistantUiMessage) => AssistantUiMessage,
  ) => void,
  context: EventHandlerContext,
): Promise<void> {
  switch (event.type) {
    case 'status':
      context.setStatusText(event.text)
      if (/search/i.test(event.text)) {
        updateMessage(assistantMessageId, (message) => ({ ...message, searched: true }))
      }
      return
    case 'text_delta':
      updateMessage(assistantMessageId, (message) => ({
        ...message,
        content: message.content + event.text,
      }))
      return
    case 'highlight':
      if (event.mode === 'clear') {
        context.controller.clearAgentHighlightsForTab(active.tabId)
        context.setHasActiveHighlights(false)
        return
      }
      try {
        const result = await context.controller.setAgentHighlightsForTab(
          active.tabId,
          event.items,
          event.mode,
          true,
        )
        context.setHasActiveHighlights(result.applied.length > 0)
        updateMessage(assistantMessageId, (message) => ({
          ...message,
          highlights: event.items,
          appliedRefs: result.applied,
          skippedRefs: result.skipped,
        }))
      } catch {
        if (active.controller.signal.aborted) throw active.controller.signal.reason
        context.setHasActiveHighlights(false)
        updateMessage(assistantMessageId, (message) => ({
          ...message,
          highlights: event.items,
          skippedRefs: event.items.map((item) => item.ref),
        }))
      }
      return
    case 'fill_proposal':
      updateMessage(assistantMessageId, (message) => {
        const merged = new Map((message.fillProposals ?? []).map((item) => [item.ref, item]))
        for (const item of event.items) merged.set(item.ref, item)
        return {
          ...message,
          fillProposals: Array.from(merged.values()).slice(0, 8),
          fillStatus: undefined,
          fillError: false,
        }
      })
      return
    case 'sources':
      updateMessage(assistantMessageId, (message) => ({ ...message, sources: event.items }))
      return
    case 'done':
      context.setStreaming(false)
      context.setStatusText('')
      updateMessage(assistantMessageId, (message) => ({ ...message, streaming: false }))
      return
    case 'error':
      context.setStreaming(false)
      context.setStatusText('')
      updateMessage(assistantMessageId, (message) => ({
        ...message,
        streaming: false,
        error: { code: event.code, message: event.message },
      }))
      return
  }
}
