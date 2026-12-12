import { isExtensionMessage, sendToRuntime, type ExtensionMessage } from '@shared/messages'
import { assertSafePayload } from '@shared/valueGuard'
import { highlightManager, focusField } from './highlight'
import { observerDebug, startObserver } from './observer'
import { setPanelHover, startPageHover } from './pageHover'
import { buildSnapshot, references } from './references'
import { getAgentContext } from './agentContext'
import { applyFill } from './fill'

/** Double-injection guard: survives extension reinjection into the same tab. */
const LOADED_FLAG = Symbol.for('sathi-ai/content-loaded')
const globalScope = globalThis as unknown as Record<symbol, boolean | undefined>

function emit(message: ExtensionMessage): void {
  try {
    void sendToRuntime(message).catch(() => undefined)
  } catch {
    // Panel closed or runtime invalidated: nothing to do.
  }
}

const debugFlags = { mainStarted: 0, beforeObserver: 0, afterObserver: 0 }

function main(): void {
  if (!chrome.runtime?.id) return
  debugFlags.mainStarted += 1
  console.info('[Sathi AI] content script ready')
  let currentTabId = 0

  highlightManager.setTourStateHandler((state) => {
    emit({ type: 'TOUR_STATE', tabId: currentTabId, origin: 'page', ...state })
  })

  // Real navigation clears references; bfcache (persisted) keeps them stable.
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      references.clear()
      highlightManager.destroy()
    }
  })

  startPageHover({ tabId: () => currentTabId, emit })
  debugFlags.beforeObserver += 1
  startObserver({
    tabId: () => currentTabId,
    onSnapshot: (snapshot) => {
      emit({ type: 'PAGE_SNAPSHOT_UPDATED', tabId: currentTabId, origin: 'page', snapshot })
    },
    onHighlightLost: (fieldId) => {
      highlightManager.clearAll()
      emit({ type: 'HIGHLIGHT_LOST', tabId: currentTabId, origin: 'page', fieldId })
    },
  })
  debugFlags.afterObserver += 1

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !isExtensionMessage(message)) return false

    switch (message.type) {
      case 'GET_PAGE_SNAPSHOT':
        currentTabId = message.tabId
        const snapshot = buildSnapshot(message.tabId)
        assertSafePayload(snapshot)
        sendResponse(snapshot)
        return false
      case 'GET_AGENT_CONTEXT': {
        currentTabId = message.tabId
        const freshSnapshot = buildSnapshot(message.tabId)
        const context = getAgentContext(freshSnapshot)
        assertSafePayload(context)
        sendResponse(context)
        return false
      }
      case 'HIGHLIGHT_FIELD':
        if (message.origin === 'panel') {
          setPanelHover(message.mode === 'hover', message.fieldId)
        }
        highlightManager.highlight(message.fieldId, { mode: message.mode, scroll: message.scroll })
        return false
      case 'HIGHLIGHT_FIELDS':
        if (message.origin === 'panel') {
          const result = highlightManager.setAgentHighlights(message.items, message.mode, message.scroll)
          sendResponse(result)
        }
        return false
      case 'CLEAR_AGENT_HIGHLIGHTS':
        if (message.origin === 'panel') highlightManager.clearAgentHighlights()
        return false
      case 'FILL_FIELDS': {
        if (message.origin !== 'panel') return false
        void applyFill(message.items).then(
          (result) => sendResponse(result),
          () => sendResponse({ applied: [], skipped: message.items.map((item) => item.fieldId) }),
        )
        return true
      }
      case 'TOUR_NEXT':
        if (message.origin === 'panel') highlightManager.tourNext()
        return false
      case 'TOUR_PREV':
        if (message.origin === 'panel') highlightManager.tourPrevious()
        return false
      case 'TOUR_EXIT':
        if (message.origin === 'panel') highlightManager.exitTour()
        return false
      case 'CLEAR_HIGHLIGHT':
        if (message.origin === 'panel') setPanelHover(false, null)
        if (message.mode === 'hover') highlightManager.clearHover()
        else if (message.mode === 'pin') highlightManager.clearPinned()
        else highlightManager.clearAll()
        return false
      case 'FOCUS_FIELD': {
        const resolved = references.resolve(message.fieldId)
        if (!resolved) return false
        focusField(resolved.primary)
        highlightManager.highlight(message.fieldId, { mode: 'pin', scroll: true })
        return false
      }
      case 'GET_DEBUG_STATE':
        if (!location.search.includes('sathi-test')) return false
        sendResponse({
          ...highlightManager.getDebugState(),
          observer: { ...observerDebug },
          flags: { ...debugFlags },
        })
        return false
      case 'GET_FIELD_IDS':
        if (!location.search.includes('sathi-test')) return false
        sendResponse(buildSnapshot(message.tabId).sections.flatMap((section) => section.fields.map((field) => field.id)))
        return false
      case 'PAGE_NAVIGATED': {
        currentTabId = message.tabId
        const snapshot = buildSnapshot(message.tabId)
        emit({
          type: 'PAGE_INFO_UPDATED',
          tabId: message.tabId,
          origin: 'page',
          info: {
            tabId: message.tabId,
            url: snapshot.url,
            hostname: snapshot.hostname,
            title: snapshot.title,
          },
        })
        emit({ type: 'PAGE_SNAPSHOT_UPDATED', tabId: message.tabId, origin: 'page', snapshot })
        return false
      }
      default:
        return false
    }
  })

  const initial = buildSnapshot(0)
  emit({
    type: 'PAGE_INFO_UPDATED',
    tabId: 0,
    origin: 'page',
    info: { tabId: 0, url: initial.url, hostname: initial.hostname, title: initial.title },
  })
  emit({ type: 'PAGE_SNAPSHOT_UPDATED', tabId: 0, origin: 'page', snapshot: initial })

  if (location.hash.includes('sathi-dev')) void import('./dev').then((module) => module.runDevCommands())
}

if (!globalScope[LOADED_FLAG]) {
  globalScope[LOADED_FLAG] = true
  main()
}
