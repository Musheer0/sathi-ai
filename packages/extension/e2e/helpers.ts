import type { BrowserContext, Page } from './playwright'

export async function tabIdFor(
  context: BrowserContext,
  extensionId: string,
  urlPart: string,
): Promise<number> {
  const helper = await context.newPage()
  try {
    await helper.goto(`chrome-extension://${extensionId}/sidepanel.html`)
    const tabId = await helper.evaluate(async (needle: string) => {
      const tabs = await chrome.tabs.query({})
      return tabs.find((tab) => (tab.url ?? '').includes(needle))?.id ?? null
    }, urlPart)
    if (typeof tabId !== 'number') throw new Error(`No tab found for ${urlPart}`)
    return tabId
  } finally {
    await helper.close()
  }
}

export async function openPanel(
  context: BrowserContext,
  extensionId: string,
  tabId: number,
): Promise<Page> {
  const panel = await context.newPage()
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${tabId}`)
  await panel.getByTestId('status').waitFor()
  return panel
}

export interface DebugRect {
  x: number
  y: number
  width: number
  height: number
}

export interface DebugState {
  activeId: string | null
  visible: boolean
  rect: DebugRect | null
  observer?: { mutations: number; relevant: number; rescans: number; connected: boolean; connects: number; disconnects: number }
  flags?: { mainStarted: number; beforeObserver: number; afterObserver: number }
}

export async function debugState(panel: Page, tabId: number): Promise<DebugState> {
  return panel.evaluate(async (id) => chrome.tabs.sendMessage(id, {
    type: 'GET_DEBUG_STATE', tabId: id, origin: 'panel',
  }), tabId) as Promise<DebugState>
}

export async function fieldIds(panel: Page, tabId: number): Promise<string[]> {
  return panel.evaluate(async (id) => chrome.tabs.sendMessage(id, {
    type: 'GET_FIELD_IDS', tabId: id, origin: 'panel',
  }), tabId) as Promise<string[]>
}

export async function panelFieldCount(panel: Page): Promise<number> {
  const text = await panel.getByTestId('field-count').textContent()
  return Number.parseInt(text ?? '0', 10)
}
