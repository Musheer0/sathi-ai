import { sendToRuntime, type ExtensionMessage } from '@shared/messages'
import { isRestrictedUrl } from '@shared/urls'

const NAVIGATION_DEBOUNCE_MS = 150
const navigationTimers = new Map<number, ReturnType<typeof setTimeout>>()

function broadcast(message: ExtensionMessage): void {
  try {
    void sendToRuntime(message).catch(() => undefined)
  } catch {
    // No receiver (panel closed) or stale extension context: ignore.
  }
}

function applyPanelBehavior(): void {
  try {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((error: unknown) => console.warn('[Sathi AI] could not set side panel behavior', error))
  } catch {
    // Panel API not available in this context.
  }
}

function scheduleNavigation(tabId: number, url: string): void {
  const existing = navigationTimers.get(tabId)
  if (existing) clearTimeout(existing)
  navigationTimers.set(
    tabId,
    setTimeout(() => {
      navigationTimers.delete(tabId)
      broadcast({ type: 'PAGE_NAVIGATED', tabId, origin: 'background', url })
    }, NAVIGATION_DEBOUNCE_MS),
  )
}

function onFrameNavigation(details: chrome.webNavigation.WebNavigationFramedCallbackDetails): void {
  if (details.frameId === 0) scheduleNavigation(details.tabId, details.url)
}

async function announceActiveTab(tabId: number): Promise<void> {
  try {
    const tab = await chrome.tabs.get(tabId)
    broadcast({ type: 'ACTIVE_TAB_CHANGED', tabId, origin: 'background', url: tab.url ?? '' })
  } catch {
    // Tab was closed while we were looking it up.
  }
}

async function injectIntoOpenTabs(): Promise<void> {
  const entry = chrome.runtime.getManifest().content_scripts?.[0]?.js?.[0]
  if (!entry) return
  let tabs: chrome.tabs.Tab[]
  try {
    tabs = await chrome.tabs.query({})
  } catch {
    return
  }
  for (const tab of tabs) {
    if (typeof tab.id !== 'number' || !tab.url || isRestrictedUrl(tab.url)) continue
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [entry] })
    } catch {
      // Restricted or navigated-away tab: the next navigation will inject it.
    }
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  applyPanelBehavior()
  if (details.reason === 'install' || details.reason === 'update') void injectIntoOpenTabs()
})
chrome.runtime.onStartup.addListener(applyPanelBehavior)

chrome.tabs.onActivated.addListener(({ tabId }) => void announceActiveTab(tabId))
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    scheduleNavigation(tabId, tab.url ?? changeInfo.url ?? '')
  }
})
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return
  void chrome.tabs
    .query({ active: true, windowId })
    .then((tabs) => {
      const tab = tabs[0]
      if (typeof tab?.id === 'number') void announceActiveTab(tab.id)
    })
    .catch(() => undefined)
})

chrome.webNavigation.onCommitted.addListener(onFrameNavigation)
chrome.webNavigation.onHistoryStateUpdated.addListener(onFrameNavigation)
chrome.webNavigation.onReferenceFragmentUpdated.addListener(onFrameNavigation)

export {}
