import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isExtensionMessage,
  isFillApplicationResult,
  isHighlightApplicationResult,
  requestPageSnapshot,
  sendToTab,
  sendToTabWithResponse,
} from '@shared/messages'
import type { FillApplicationResult, HighlightApplicationResult } from '@shared/messages'
import type { PageInfo, PageSnapshot } from '@shared/types'
import type { HighlightInstruction } from '@sathi/shared'
import { hostnameOf, isRestrictedUrl } from '@shared/urls'

export type SnapshotStatus = 'loading' | 'ready' | 'empty' | 'restricted' | 'error'

const REQUEST_TIMEOUT_MS = 2000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Snapshot request timed out')), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (error: unknown) => { clearTimeout(timer); reject(error) },
    )
  })
}

function contentScriptEntry(): string | undefined {
  return chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0]
}

async function injectContentScript(tabId: number): Promise<void> {
  const files = contentScriptEntry()
  if (!files) return
  await chrome.scripting.executeScript({ target: { tabId }, files: [files] })
}

function devTabId(): number | null {
  const raw = new URLSearchParams(location.search).get('tabId')
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

export interface PageSnapshotController {
  snapshot: PageSnapshot | null
  status: SnapshotStatus
  reason: string
  info: PageInfo | null
  activeTabId: number | null
  navigationVersion: number
  hoveredFromPage: string | null
  activeField: string | null
  tourState: { index: number; total: number; ref: string } | null
  rescan: () => void
  highlight: (fieldId: string) => void
  clearHighlight: () => void
  clearPinned: () => void
  focusField: (fieldId: string) => void
  pinField: (fieldId: string, scroll?: boolean) => void
  setAgentHighlights: (
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
    scroll?: boolean,
  ) => Promise<HighlightApplicationResult | null>
  setAgentHighlightsForTab: (
    tabId: number,
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
    scroll?: boolean,
  ) => Promise<HighlightApplicationResult>
  clearAgentHighlights: () => void
  clearAgentHighlightsForTab: (tabId: number) => void
  fillFieldsForTab: (
    tabId: number,
    items: Array<{ ref: string; answer: string }>,
  ) => Promise<FillApplicationResult>
  tourNext: () => void
  tourPrevious: () => void
  exitTour: () => void
}

export function usePageSnapshot(): PageSnapshotController {
  const [activeTabId, setActiveTabId] = useState<number | null>(null)
  const [navigationVersion, setNavigationVersion] = useState(0)
  const [store, setStore] = useState<Map<number, PageSnapshot>>(() => new Map())
  const [status, setStatus] = useState<SnapshotStatus>('loading')
  const [reason, setReason] = useState('')
  const [info, setInfo] = useState<PageInfo | null>(null)
  const [hoveredFromPage, setHoveredFromPage] = useState<string | null>(null)
  const [activeField, setActiveField] = useState<string | null>(null)
  const [tourState, setTourState] = useState<PageSnapshotController['tourState']>(null)
  const activeRef = useRef<number | null>(null)
  const activeUrlRef = useRef('')
  const storeRef = useRef(store)
  const mountedRef = useRef(true)

  const putSnapshot = useCallback((key: number, snapshot: PageSnapshot): void => {
    setStore((previous) => {
      const next = new Map(previous).set(key, snapshot)
      storeRef.current = next
      return next
    })
  }, [])

  const refresh = useCallback(async (tabId: number | null, url?: string) => {
    if (!mountedRef.current) return
    if (tabId === null) return
    setStatus('loading')
    setReason('')

    const tabUrl = url ?? activeUrlRef.current
    if (isRestrictedUrl(tabUrl)) {
      setStatus('restricted')
      setReason('Chrome does not let extensions inspect this page.')
      return
    }

    try {
      let snapshot: PageSnapshot
      try {
        snapshot = await withTimeout(requestPageSnapshot(tabId), REQUEST_TIMEOUT_MS)
      } catch {
        await injectContentScript(tabId)
        snapshot = await withTimeout(requestPageSnapshot(tabId), REQUEST_TIMEOUT_MS)
      }
      if (!mountedRef.current || activeRef.current !== tabId) return
      putSnapshot(tabId, snapshot)
      setStatus(snapshot.totalFields === 0 ? 'empty' : 'ready')
      try {
        const tab = await chrome.tabs.get(tabId)
        if (mountedRef.current && activeRef.current === tabId) {
          setInfo({
            tabId,
            url: tab.url ?? tabUrl,
            hostname: hostnameOf(tab.url ?? tabUrl),
            title: tab.title ?? snapshot.title,
          })
        }
      } catch {
        setInfo({ tabId, url: tabUrl, hostname: hostnameOf(tabUrl), title: snapshot.title })
      }
    } catch (error: unknown) {
      if (!mountedRef.current || activeRef.current !== tabId) return
      setStatus('error')
      setReason(error instanceof Error ? error.message : 'Could not inspect this page.')
    }
  }, [putSnapshot])

  const switchTab = useCallback(async (tabId: number, url: string) => {
    const previous = activeRef.current
    if (previous !== null && previous !== tabId) {
      try {
        await sendToTab(previous, { type: 'CLEAR_HIGHLIGHT', mode: 'all', origin: 'panel' })
        await sendToTab(previous, { type: 'CLEAR_AGENT_HIGHLIGHTS', origin: 'panel' })
      } catch {
        // Old tab may already be gone.
      }
    }
    activeRef.current = tabId
    activeUrlRef.current = url
    setActiveTabId(tabId)
    setHoveredFromPage(null)
    setActiveField(null)
    setTourState(null)
    setInfo({
      tabId,
      url,
      hostname: hostnameOf(url),
      title: '',
    })
    await refresh(tabId, url)
  }, [refresh])

  useEffect(() => {
    mountedRef.current = true
    const forced = devTabId()

    const determineTab = async (): Promise<void> => {
      try {
        if (forced !== null) {
          const tab = await chrome.tabs.get(forced)
          await switchTab(forced, tab.url ?? '')
          return
        }
        const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
        const tab = tabs[0]
        if (typeof tab?.id !== 'number') {
          setStatus('error')
          setReason('No active tab found.')
          return
        }
        await switchTab(tab.id, tab.url ?? '')
      } catch (error: unknown) {
        setStatus('error')
        setReason(error instanceof Error ? error.message : 'Could not resolve the active tab.')
      }
    }

    void determineTab()

    const listener = (
      message: unknown,
      sender: chrome.runtime.MessageSender,
    ): void => {
      if (sender.id !== chrome.runtime.id || !isExtensionMessage(message)) return
      const active = activeRef.current
      switch (message.type) {
        case 'ACTIVE_TAB_CHANGED':
          if (message.tabId !== active) void switchTab(message.tabId, message.url)
          return
        case 'PAGE_NAVIGATED':
          if (message.tabId === active) {
            setNavigationVersion((version) => version + 1)
            void refresh(message.tabId, message.url)
          }
          return
        case 'PAGE_SNAPSHOT_UPDATED': {
          const senderTabId = sender.tab?.id
          if (active === null || senderTabId !== active) return
          console.info('[Sathi AI DEBUG] panel update', sender.tab?.id, active, message.snapshot.totalFields, storeRef.current.get(active)?.capturedAt, message.snapshot.capturedAt)
          const current = storeRef.current.get(active)
          if (current && message.snapshot.capturedAt <= current.capturedAt) return
          putSnapshot(active, message.snapshot)
          setStatus(message.snapshot.totalFields === 0 ? 'empty' : 'ready')
          return
        }
        case 'PAGE_INFO_UPDATED':
          if (active === null || sender.tab?.id !== active) return
          setInfo(message.info)
          return
        case 'FIELD_HOVERED':
          if (message.origin === 'page') setHoveredFromPage(message.fieldId)
          return
        case 'FIELD_FOCUSED':
          if (message.origin === 'page') setActiveField(message.fieldId)
          return
        case 'HIGHLIGHT_LOST':
          if (active === null || sender.tab?.id !== active) return
          setHoveredFromPage(null)
          setActiveField(null)
          return
        case 'TOUR_STATE':
          if (active === null || sender.tab?.id !== active) return
          setTourState({ index: message.index, total: message.total, ref: message.ref })
          return
        default:
          return
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => {
      mountedRef.current = false
      chrome.runtime.onMessage.removeListener(listener)
    }
  }, [putSnapshot, refresh, switchTab])

  const rescan = useCallback(() => {
    void refresh(activeRef.current)
  }, [refresh])

  const highlight = useCallback((fieldId: string) => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, {
      type: 'HIGHLIGHT_FIELD',
      fieldId,
      mode: 'hover',
      scroll: false,
      origin: 'panel',
    }).catch(() => undefined)
  }, [])

  const clearHighlight = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'CLEAR_HIGHLIGHT', mode: 'hover', origin: 'panel' }).catch(() => undefined)
  }, [])

  const clearPinned = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'CLEAR_HIGHLIGHT', mode: 'pin', origin: 'panel' }).catch(() => undefined)
  }, [])

  const focusField = useCallback((fieldId: string) => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'FOCUS_FIELD', fieldId, origin: 'panel' }).catch(() => undefined)
  }, [])

  const pinField = useCallback((fieldId: string, scroll = true) => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, {
      type: 'HIGHLIGHT_FIELD',
      fieldId,
      mode: 'pin',
      scroll,
      origin: 'panel',
    }).catch(() => undefined)
  }, [])

  const setAgentHighlightsForTab = useCallback((
    tabId: number,
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
    scroll = false,
  ): Promise<HighlightApplicationResult> => {
    return sendToTabWithResponse(
      tabId,
      { type: 'HIGHLIGHT_FIELDS', items, mode, scroll, origin: 'panel' },
      isHighlightApplicationResult,
    )
  }, [])

  const clearAgentHighlightsForTab = useCallback((tabId: number) => {
    void sendToTab(tabId, { type: 'CLEAR_AGENT_HIGHLIGHTS', origin: 'panel' }).catch(() => undefined)
  }, [])

  const setAgentHighlights = useCallback((
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
    scroll = false,
  ): Promise<HighlightApplicationResult | null> => {
    const tabId = activeRef.current
    if (tabId === null) return Promise.resolve(null)
    return setAgentHighlightsForTab(tabId, items, mode, scroll)
  }, [setAgentHighlightsForTab])

  const clearAgentHighlights = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    clearAgentHighlightsForTab(tabId)
  }, [clearAgentHighlightsForTab])

  const fillFieldsForTab = useCallback((
    tabId: number,
    items: Array<{ ref: string; answer: string }>,
  ): Promise<FillApplicationResult> => {
    return sendToTabWithResponse(
      tabId,
      {
        type: 'FILL_FIELDS',
        items: items.map((item) => ({ fieldId: item.ref, answer: item.answer })),
        origin: 'panel',
      },
      isFillApplicationResult,
    )
  }, [])

  const tourNext = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'TOUR_NEXT', origin: 'panel' }).catch(() => undefined)
  }, [])

  const tourPrevious = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'TOUR_PREV', origin: 'panel' }).catch(() => undefined)
  }, [])

  const exitTour = useCallback(() => {
    const tabId = activeRef.current
    if (tabId === null) return
    void sendToTab(tabId, { type: 'TOUR_EXIT', origin: 'panel' }).catch(() => undefined)
  }, [])

  return {
    snapshot: activeTabId === null ? null : store.get(activeTabId) ?? null,
    status,
    reason,
    info,
    activeTabId,
    navigationVersion,
    hoveredFromPage,
    activeField,
    tourState,
    rescan,
    highlight,
    clearHighlight,
    clearPinned,
    focusField,
    pinField,
    setAgentHighlights,
    setAgentHighlightsForTab,
    clearAgentHighlights,
    clearAgentHighlightsForTab,
    fillFieldsForTab,
    tourNext,
    tourPrevious,
    exitTour,
  }
}
