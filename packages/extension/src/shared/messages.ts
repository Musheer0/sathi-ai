import type { PageInfo, PageSnapshot } from './types'
import type { HighlightInstruction } from '@sathi/shared'
import { assertSafePayload } from './valueGuard'

export type MessageOrigin = 'panel' | 'page' | 'background'

/**
 * One discriminated union for every message in the extension.
 * Messages that target a page always carry an explicit `tabId`; there is no
 * global "current page" snapshot shared between tabs.
 */
export type ExtensionMessage =
  | { type: 'GET_PAGE_SNAPSHOT'; tabId: number; origin: 'panel' }
  | { type: 'GET_AGENT_CONTEXT'; tabId: number; origin: 'panel' }
  | { type: 'PAGE_SNAPSHOT_UPDATED'; tabId: number; origin: 'page'; snapshot: PageSnapshot }
  | { type: 'PAGE_INFO_UPDATED'; tabId: number; origin: 'page'; info: PageInfo }
  | {
      type: 'HIGHLIGHT_FIELD'
      tabId: number
      origin: 'panel' | 'page'
      fieldId: string
      mode: 'hover' | 'pin'
      scroll: boolean
    }
  | {
      type: 'HIGHLIGHT_FIELDS'
      tabId: number
      origin: 'panel'
      items: HighlightInstruction[]
      mode: 'set' | 'tour'
      scroll: boolean
    }
  | { type: 'CLEAR_AGENT_HIGHLIGHTS'; tabId: number; origin: 'panel' }
  | {
      type: 'FILL_FIELDS'
      tabId: number
      origin: 'panel'
      items: Array<{ fieldId: string; answer: string }>
    }
  | { type: 'TOUR_NEXT'; tabId: number; origin: 'panel' }
  | { type: 'TOUR_PREV'; tabId: number; origin: 'panel' }
  | { type: 'TOUR_EXIT'; tabId: number; origin: 'panel' }
  | { type: 'TOUR_STATE'; tabId: number; origin: 'page'; index: number; total: number; ref: string }
  | { type: 'CLEAR_HIGHLIGHT'; tabId: number; origin: 'panel' | 'page'; mode?: 'hover' | 'pin' | 'all' }
  | { type: 'FOCUS_FIELD'; tabId: number; origin: 'panel'; fieldId: string }
  | { type: 'FIELD_HOVERED'; tabId: number; origin: 'page' | 'panel'; fieldId: string | null }
  | { type: 'FIELD_FOCUSED'; tabId: number; origin: 'page'; fieldId: string | null }
  | { type: 'HIGHLIGHT_LOST'; tabId: number; origin: 'page'; fieldId: string }
  | { type: 'PAGE_NAVIGATED'; tabId: number; origin: 'page' | 'background'; url: string }
  | { type: 'ACTIVE_TAB_CHANGED'; tabId: number; origin: 'background'; url: string }
  | { type: 'RESTRICTED_PAGE'; tabId: number; origin: 'background'; url: string; reason: string }
  | { type: 'PING'; tabId: number; origin: 'panel' | 'background' }
  /** Test-only introspection of the closed overlay; answered only on flagged test pages. */
  | { type: 'GET_DEBUG_STATE'; tabId: number; origin: 'panel' }
  | { type: 'GET_FIELD_IDS'; tabId: number; origin: 'panel' }

export type MessageType = ExtensionMessage['type']

/** Messages that are sent from the panel/background to a specific page. */
export type PageTargetedMessage = Extract<ExtensionMessage, { tabId: number }>

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** A page-targeted message before the caller supplies the mandatory tabId. */
export type OutgoingPageMessage = DistributiveOmit<PageTargetedMessage, 'tabId'>

export interface HighlightApplicationResult {
  applied: string[]
  skipped: string[]
}

export function isHighlightApplicationResult(value: unknown): value is HighlightApplicationResult {
  return isRecord(value) &&
    Array.isArray(value['applied']) &&
    value['applied'].every((ref) => typeof ref === 'string') &&
    Array.isArray(value['skipped']) &&
    value['skipped'].every((ref) => typeof ref === 'string')
}

export type FillApplicationResult = HighlightApplicationResult

export function isFillApplicationResult(value: unknown): value is FillApplicationResult {
  return isHighlightApplicationResult(value)
}

const MESSAGE_TYPES = new Set<MessageType>([
  'GET_PAGE_SNAPSHOT',
  'GET_AGENT_CONTEXT',
  'PAGE_SNAPSHOT_UPDATED',
  'PAGE_INFO_UPDATED',
  'HIGHLIGHT_FIELD',
  'HIGHLIGHT_FIELDS',
  'CLEAR_AGENT_HIGHLIGHTS',
  'FILL_FIELDS',
  'TOUR_NEXT',
  'TOUR_PREV',
  'TOUR_EXIT',
  'TOUR_STATE',
  'CLEAR_HIGHLIGHT',
  'FOCUS_FIELD',
  'FIELD_HOVERED',
  'FIELD_FOCUSED',
  'HIGHLIGHT_LOST',
  'PAGE_NAVIGATED',
  'ACTIVE_TAB_CHANGED',
  'RESTRICTED_PAGE',
  'PING',
  'GET_DEBUG_STATE',
  'GET_FIELD_IDS',
])

const ORIGINS = new Set<MessageOrigin>(['panel', 'page', 'background'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Structural validation used by every onMessage handler before trusting a message. */
export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (!isRecord(value)) return false
  const type = value['type']
  if (typeof type !== 'string' || !MESSAGE_TYPES.has(type as MessageType)) return false
  const origin = value['origin']
  if (typeof origin !== 'string' || !ORIGINS.has(origin as MessageOrigin)) return false
  if (typeof value['tabId'] !== 'number' || !Number.isInteger(value['tabId'])) return false

  switch (type) {
    case 'PAGE_SNAPSHOT_UPDATED':
      return isRecord(value['snapshot']) && Array.isArray(value['snapshot']['sections'])
    case 'PAGE_INFO_UPDATED':
      return isRecord(value['info']) && typeof value['info']['url'] === 'string'
    case 'HIGHLIGHT_FIELD':
      return typeof value['fieldId'] === 'string' && (value['mode'] === 'hover' || value['mode'] === 'pin')
    case 'HIGHLIGHT_FIELDS':
      return (
        (value['mode'] === 'set' || value['mode'] === 'tour') &&
        typeof value['scroll'] === 'boolean' &&
        Array.isArray(value['items']) &&
        value['items'].length <= 8 &&
        value['items'].every((item) =>
          isRecord(item) &&
          /^sathi-field-\d+$/.test(String(item['ref'])) &&
          typeof item['reason'] === 'string' &&
          item['reason'].length <= 90 &&
          ['focus', 'info', 'warning', 'next'].includes(String(item['kind'])) &&
          (item['order'] === undefined || (typeof item['order'] === 'number' && Number.isInteger(item['order']) && item['order'] >= 0)),
        )
      )
    case 'TOUR_STATE':
      return (
        value['origin'] === 'page' &&
        Number.isInteger(value['index']) &&
        Number(value['index']) >= -1 &&
        Number.isInteger(value['total']) &&
        Number(value['total']) >= 0 &&
        typeof value['ref'] === 'string'
      )
    case 'FILL_FIELDS':
      return (
        Array.isArray(value['items']) &&
        value['items'].length > 0 &&
        value['items'].length <= 8 &&
        value['items'].every((item) =>
          isRecord(item) &&
          /^sathi-field-\d+$/u.test(String(item['fieldId'])) &&
          typeof item['answer'] === 'string' &&
          item['answer'].length >= 1 &&
          item['answer'].length <= 200,
        )
      )
    case 'FOCUS_FIELD':
      return typeof value['fieldId'] === 'string'
    case 'FIELD_HOVERED':
      return value['fieldId'] === null || typeof value['fieldId'] === 'string'
    case 'FIELD_FOCUSED':
      return value['fieldId'] === null || typeof value['fieldId'] === 'string'
    case 'HIGHLIGHT_LOST':
      return typeof value['fieldId'] === 'string'
    case 'PAGE_NAVIGATED':
    case 'ACTIVE_TAB_CHANGED':
    case 'RESTRICTED_PAGE':
      return typeof value['url'] === 'string'
    default:
      return true
  }
}

function isMissingReceiver(error: unknown): boolean {
  return error instanceof Error && /receiving end does not exist/i.test(error.message)
}

/**
 * Send a typed message to one explicit tab. The panel may be closed while the
 * page is still open, so "Receiving end does not exist" is not an error here.
 */
export function sendToTab(tabId: number, message: OutgoingPageMessage): Promise<void> {
  const payload = { ...message, tabId } as PageTargetedMessage
  assertSafePayload(payload)
  return chrome.tabs.sendMessage(tabId, payload).then(
    () => undefined,
    (error: unknown) => {
      if (!isMissingReceiver(error)) throw error
    },
  )
}

/** Send a page-targeted message and validate its content-script response. */
export function sendToTabWithResponse<T>(
  tabId: number,
  message: OutgoingPageMessage,
  isResponse: (value: unknown) => value is T,
): Promise<T> {
  const payload = { ...message, tabId } as PageTargetedMessage
  assertSafePayload(payload)
  return chrome.tabs.sendMessage(tabId, payload).then((response: unknown) => {
    if (!isResponse(response)) throw new Error('Invalid response from content script')
    return response
  })
}

/** Validate a raw snapshot response from a page before touching panel state. */
export function isPageSnapshot(value: unknown): value is PageSnapshot {
  if (!isRecord(value)) return false
  return (
    value['schemaVersion'] === 1 &&
    typeof value['tabId'] === 'number' &&
    typeof value['capturedAt'] === 'number' &&
    Array.isArray(value['sections']) &&
    typeof value['totalFields'] === 'number'
  )
}

/** Ask one explicit tab for a fresh snapshot. */
export function requestPageSnapshot(tabId: number): Promise<PageSnapshot> {
  const message: PageTargetedMessage = { type: 'GET_PAGE_SNAPSHOT', tabId, origin: 'panel' }
  return chrome.tabs.sendMessage(tabId, message).then((response: unknown) => {
    if (!isPageSnapshot(response)) throw new Error('Invalid page snapshot response')
    return response
  })
}

/** Runtime broadcast; the panel may be closed, so missing receivers are ignored. */
export function sendToRuntime(message: ExtensionMessage): Promise<void> {
  assertSafePayload(message)
  return chrome.runtime.sendMessage(message).then(
    () => undefined,
    (error: unknown) => {
      if (!isMissingReceiver(error)) throw error
    },
  )
}
