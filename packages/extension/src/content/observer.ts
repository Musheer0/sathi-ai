import { CANDIDATE_SELECTOR, OVERLAY_HOST_PREFIX } from '@shared/constants'
import type { PageSnapshot } from '@shared/types'
import { highlightManager } from './highlight'
import { buildSnapshot, references, snapshotSignature } from './references'

const ATTRIBUTE_FILTER = [
  'type', 'disabled', 'required', 'readonly', 'placeholder', 'name', 'id', 'for',
  'hidden', 'style', 'class', 'aria-label', 'aria-labelledby', 'aria-describedby',
  'aria-required', 'aria-hidden', 'aria-disabled', 'open', 'contenteditable', 'role',
]

const RELEVANT_SELECTOR = [
  CANDIDATE_SELECTOR,
  'label', 'legend', 'option', 'fieldset', 'form', 'summary',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', '[role="heading"]', '[role="radiogroup"]',
].join(',')

const VISIBILITY_ANCESTOR_SELECTOR = '[style],[class],[hidden],[open],[inert],[aria-hidden]'
const DEBOUNCE_MS = 250
const MAX_WAIT_MS = 1200
const BACKOFF_INTERVAL_MS = 1000
const BATCH_WINDOW_MS = 2000
const BATCH_LIMIT = 50
/** Safety net for widgets that appear without a mutation we can classify. */
const PERIODIC_RESCAN_MS = 4000
/** Let an async render finish after a Calculate/Next click. */
const INTERACTION_RESCAN_DELAYS_MS = [350, 1200] as const

const OBSERVER_CONFIG: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ATTRIBUTE_FILTER,
  characterData: true,
}

export const observerDebug = {
  mutations: 0, relevant: 0, rescans: 0, connected: false, connects: 0, disconnects: 0,
}

export interface ObserverHooks {
  tabId: () => number
  onSnapshot: (snapshot: PageSnapshot) => void
  onHighlightLost: (fieldId: string) => void
}

export interface ObserverHandle {
  stop: () => void
}

function isOverlayNode(node: Node): boolean {
  let current: Node | null = node
  while (current) {
    if (current.nodeType === 1 && (current as Element).id.startsWith(OVERLAY_HOST_PREFIX)) return true
    const root = current.getRootNode()
    if (root instanceof ShadowRoot && root.host?.id.startsWith(OVERLAY_HOST_PREFIX)) return true
    current = current.parentNode
  }
  return false
}

function isIgnoredTarget(node: Node): boolean {
  if (isOverlayNode(node)) return true
  if (node.nodeType !== 1) return false
  return Boolean((node as Element).closest('script,style,canvas,svg'))
}

function nodeRelevant(node: Node): boolean {
  if (node.nodeType === 3) {
    const parent = node.parentElement
    return Boolean(parent?.matches('label,legend,option,h1,h2,h3,h4,h5,h6,[role="heading"]'))
  }
  if (node.nodeType !== 1) return false
  const element = node as Element
  if (element.matches(RELEVANT_SELECTOR) || element.querySelector(RELEVANT_SELECTOR) !== null) {
    return true
  }
  // A web component may attach an open shadow root and render its form inside it.
  return element.shadowRoot !== null && element.shadowRoot.querySelector(RELEVANT_SELECTOR) !== null
}

function attributeRelevant(mutation: MutationRecord, memo: WeakMap<Element, boolean>): boolean {
  const target = mutation.target
  if (target.nodeType !== 1) return false
  const element = target as Element
  if (element.matches(RELEVANT_SELECTOR)) return true
  if (!element.matches(VISIBILITY_ANCESTOR_SELECTOR)) return false
  let relevant = memo.get(element)
  if (relevant === undefined) {
    relevant = element.querySelector(CANDIDATE_SELECTOR) !== null
    memo.set(element, relevant)
  }
  return relevant
}

export function startObserver(hooks: ObserverHooks): ObserverHandle {
  let lastSignature = snapshotSignature(buildSnapshot(hooks.tabId()))
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let idleHandle: number | null = null
  let firstRelevantAt = 0
  let backoff = false
  let backoffAnnounced = false
  let batchTimes: number[] = []
  let stopped = false
  let connected = false
  let lastRescanAt = Date.now()

  const rootObserver = new MutationObserver(handleMutations)
  const shadowObservers = new Map<ShadowRoot, MutationObserver>()

  function observeNewShadowRoots(nodes: ArrayLike<Node>): void {
    const attach = (root: ShadowRoot): void => {
      if (shadowObservers.has(root)) return
      const observer = new MutationObserver(handleMutations)
      observer.observe(root, OBSERVER_CONFIG)
      shadowObservers.set(root, observer)
    }
    const walk = (element: Element): void => {
      if (element.id.startsWith(OVERLAY_HOST_PREFIX)) return
      if (element.shadowRoot) attach(element.shadowRoot)
      for (const child of Array.from(element.children)) walk(child)
    }
    for (const node of Array.from(nodes)) {
      if (node.nodeType === 1) walk(node as Element)
    }
  }

  function handleMutations(mutations: MutationRecord[]): void {
    if (stopped || !connected) return
    const now = Date.now()
    batchTimes = batchTimes.filter((time) => now - time <= BATCH_WINDOW_MS)
    batchTimes.push(now)
    if (batchTimes.length > BATCH_LIMIT && !backoff) {
      backoff = true
      if (!backoffAnnounced) {
        console.warn('[Sathi AI] high mutation rate detected; backing off rescan frequency')
        backoffAnnounced = true
      }
    }

    for (const mutation of mutations) {
      if (mutation.type === 'childList') observeNewShadowRoots(mutation.addedNodes)
    }

    const memo = new WeakMap<Element, boolean>()
    const relevant = mutations.some((mutation) => {
      if (isIgnoredTarget(mutation.target)) return false
      if (mutation.type === 'characterData') {
        return nodeRelevant(mutation.target)
      }
      if (mutation.type === 'attributes') {
        return attributeRelevant(mutation, memo)
      }
      const nodes = [...Array.from(mutation.addedNodes), ...Array.from(mutation.removedNodes)]
      return nodes.some((node) => !isIgnoredTarget(node) && nodeRelevant(node))
    })
    observerDebug.mutations += mutations.length
    if (relevant) observerDebug.relevant += 1
    if (!relevant) return
    scheduleFlush(now)
  }

  function scheduleFlush(now: number): void {
    if (debounceTimer) return
    if (firstRelevantAt === 0) firstRelevantAt = now
    const waited = now - firstRelevantAt
    const minimum = backoff ? BACKOFF_INTERVAL_MS : DEBOUNCE_MS
    const delay = waited >= MAX_WAIT_MS || waited >= minimum ? 0 : minimum - waited

    if (delay === 0) {
      flushSoon()
      return
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      flushSoon()
    }, delay)
  }

  function flushSoon(): void {
    if (stopped || !connected) return
    if (idleHandle !== null) return
    if (typeof requestIdleCallback === 'function') {
      idleHandle = requestIdleCallback(runRescan, { timeout: 250 })
    } else {
      idleHandle = window.setTimeout(runRescan, 0)
    }
  }

  function runRescan(): void {
    idleHandle = null
    if (stopped || !connected) return
    observerDebug.rescans += 1
    lastRescanAt = Date.now()
    firstRelevantAt = 0

    const snapshot = buildSnapshot(hooks.tabId())
    const liveRefs = new Set(snapshot.sections.flatMap((section) => section.fields.map((field) => field.id)))
    highlightManager.pruneAgentHighlights(liveRefs)
    const signature = snapshotSignature(snapshot)
    if (signature !== lastSignature) {
      lastSignature = signature
      hooks.onSnapshot(snapshot)
    }

    const activeId = highlightManager.getDebugState().activeId
    if (activeId && !references.resolve(activeId)) hooks.onHighlightLost(activeId)
    observeShadowRoots()
  }

  function observeShadowRoots(): void {
    const found = new Set<ShadowRoot>()
    for (const element of Array.from(document.querySelectorAll('*'))) {
      if (element.shadowRoot && !element.id.startsWith(OVERLAY_HOST_PREFIX)) found.add(element.shadowRoot)
    }
    for (const root of found) {
      if (shadowObservers.has(root)) continue
      const observer = new MutationObserver(handleMutations)
      observer.observe(root, OBSERVER_CONFIG)
      shadowObservers.set(root, observer)
    }
    for (const [root, observer] of shadowObservers) {
      if (found.has(root)) continue
      observer.disconnect()
      shadowObservers.delete(root)
    }
  }

  function connect(): void {
    if (connected || stopped) return
    connected = true
    observerDebug.connected = true
    observerDebug.connects += 1
    rootObserver.observe(document.documentElement, OBSERVER_CONFIG)
    observeShadowRoots()
  }

  function disconnect(): void {
    connected = false
    observerDebug.connected = false
    observerDebug.disconnects += 1
    rootObserver.disconnect()
    for (const observer of shadowObservers.values()) observer.disconnect()
  }

  function forceRescan(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = null
    firstRelevantAt = 0
    flushSoon()
  }

  const onVisibility = (): void => { if (document.visibilityState === 'visible') forceRescan() }
  const onLoad = (): void => forceRescan()
  const onHistory = (): void => forceRescan()
  const onPageHide = (): void => disconnect()
  const onPageShow = (): void => connect()
  const onInteraction = (event: Event): void => {
    const target = event.target
    if (target && target instanceof Node && isOverlayNode(target)) return
    for (const delay of INTERACTION_RESCAN_DELAYS_MS) {
      window.setTimeout(() => { if (!stopped) forceRescan() }, delay)
    }
  }

  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('load', onLoad)
  window.addEventListener('popstate', onHistory)
  window.addEventListener('hashchange', onHistory)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  document.addEventListener('click', onInteraction, true)
  document.addEventListener('change', onInteraction, true)
  document.addEventListener('animationend', onInteraction, true)
  document.addEventListener('transitionend', onInteraction, true)

  const navigation = (window as unknown as {
    navigation?: { addEventListener: (type: string, listener: () => void) => void; removeEventListener: (type: string, listener: () => void) => void }
  }).navigation
  navigation?.addEventListener('navigatesuccess', onHistory)

  let lastUrl = location.href
  const urlTimer = setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      forceRescan()
      return
    }
    if (document.visibilityState === 'visible' && Date.now() - lastRescanAt >= PERIODIC_RESCAN_MS) {
      forceRescan()
    }
  }, 2000)

  connect()

  return {
    stop: () => {
      stopped = true
      disconnect()
      if (debounceTimer) clearTimeout(debounceTimer)
      if (idleHandle !== null) {
        if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idleHandle)
        else clearTimeout(idleHandle)
      }
      clearInterval(urlTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('click', onInteraction, true)
      document.removeEventListener('change', onInteraction, true)
      document.removeEventListener('animationend', onInteraction, true)
      document.removeEventListener('transitionend', onInteraction, true)
      window.removeEventListener('load', onLoad)
      window.removeEventListener('popstate', onHistory)
      window.removeEventListener('hashchange', onHistory)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      navigation?.removeEventListener('navigatesuccess', onHistory)
    },
  }
}
