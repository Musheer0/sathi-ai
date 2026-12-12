import { SHOW_OVERLAY_ON_PAGE_HOVER } from '@shared/constants'
import type { ExtensionMessage } from '@shared/messages'
import { highlightManager } from './highlight'
import { references } from './references'

export interface PageHoverHooks {
  tabId: () => number
  emit: (message: ExtensionMessage) => void
}

let panelHoverActive = false
let panelHoverField: string | null = null
let pageHoverField: string | null = null
let lastHoveredElement: Element | null = null
let pendingField: string | null | undefined
let lastX = -1
let lastY = -1
let frame = 0

/** Called when a panel-origin hover highlight arrives (or is cleared). */
export function setPanelHover(active: boolean, fieldId: string | null): void {
  panelHoverActive = active
  panelHoverField = fieldId
}

export function getHoveredField(): string | null {
  return pageHoverField
}

/** Element currently under the pointer, so the agent can name the hovered button or section. */
export function getHoveredElement(): Element | null {
  return lastHoveredElement
}

function resolveId(target: EventTarget | null): string | null {
  const path = target && 'composedPath' in target
    ? (target as unknown as Event).composedPath()
    : []
  let element: Element | null = (path[0] as Element | undefined) ?? (target instanceof Element ? target : null)
  for (let hop = 0; element && hop <= 4; hop += 1) {
    const id = references.idForElement(element)
    if (id) return id
    const root = element.getRootNode()
    element = element.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
  }
  return null
}

export function startPageHover(hooks: PageHoverHooks): () => void {
  const flush = (): void => {
    frame = 0
    const next = pendingField
    pendingField = undefined
    if (next === undefined || panelHoverActive) return
    if (next === pageHoverField) return
    // The panel echoes nothing back for page-origin hovers, but guard anyway.
    if (next !== null && next === panelHoverField) return
    pageHoverField = next
    hooks.emit({
      type: 'FIELD_HOVERED',
      tabId: hooks.tabId(),
      origin: 'page',
      fieldId: next,
    })
    if (SHOW_OVERLAY_ON_PAGE_HOVER && next) {
      highlightManager.highlight(next, { mode: 'hover', scroll: false })
    }
  }

  const queue = (fieldId: string | null): void => {
    pendingField = fieldId
    if (!frame) frame = requestAnimationFrame(flush)
  }

  const onPointerOver = (event: PointerEvent): void => {
    lastHoveredElement = event.target instanceof Element ? event.target : null
    if (event.clientX === lastX && event.clientY === lastY) return
    lastX = event.clientX
    lastY = event.clientY
    queue(resolveId(event.target))
  }
  const onPointerOut = (event: PointerEvent): void => {
    if (!event.relatedTarget) {
      lastHoveredElement = null
      queue(null)
    } else {
      queue(resolveId(event.relatedTarget))
    }
  }
  const onFocusIn = (event: FocusEvent): void => {
    hooks.emit({
      type: 'FIELD_FOCUSED',
      tabId: hooks.tabId(),
      origin: 'page',
      fieldId: resolveId(event.target),
    })
  }
  const onFocusOut = (): void => {
    hooks.emit({ type: 'FIELD_FOCUSED', tabId: hooks.tabId(), origin: 'page', fieldId: null })
  }

  // Capture phase + passive: we never block or consume a site event.
  document.addEventListener('pointerover', onPointerOver, { capture: true, passive: true })
  document.addEventListener('pointerout', onPointerOut, { capture: true, passive: true })
  document.addEventListener('pointerleave', onPointerOut, { capture: true, passive: true })
  document.addEventListener('focusin', onFocusIn, { capture: true, passive: true })
  document.addEventListener('focusout', onFocusOut, { capture: true, passive: true })

  return () => {
    document.removeEventListener('pointerover', onPointerOver, { capture: true })
    document.removeEventListener('pointerout', onPointerOut, { capture: true })
    document.removeEventListener('pointerleave', onPointerOut, { capture: true })
    document.removeEventListener('focusin', onFocusIn, { capture: true })
    document.removeEventListener('focusout', onFocusOut, { capture: true })
    lastHoveredElement = null
    if (frame) cancelAnimationFrame(frame)
  }
}
