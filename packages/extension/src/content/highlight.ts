import { OVERLAY_HOST_PREFIX } from '@shared/constants'
import { getVisualTarget } from './scanner'
import { references, type ResolvedReference } from './references'

type HighlightMode = 'hover' | 'pin'

interface ActiveTarget {
  id: string
  resolved: ResolvedReference
  elements: Element[]
  clipChain: Element[]
  signature: string
}

interface RectLike {
  x: number
  y: number
  width: number
  height: number
}

const STYLE = `
@property --sathi-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}
.sathi-wrap {
  position: absolute;
  left: 0;
  top: 0;
  box-sizing: border-box;
  pointer-events: none;
  opacity: 0;
  display: none;
  transition: opacity 180ms ease;
  will-change: transform, width, height;
}
.sathi-wrap.is-visible { display: block; opacity: 1; }
.sathi-wrap.is-flashing { animation: sathi-flash 420ms ease-out 1; }
.sathi-glow,
.sathi-ring {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border-radius: var(--sathi-radius, 8px);
  pointer-events: none;
}
.sathi-glow {
  background: conic-gradient(from var(--sathi-angle), #14b8a6, #6366f1, #22d3ee, #14b8a6);
  filter: blur(10px);
  opacity: 0.62;
  animation: sathi-pulse 1.8s ease-in-out infinite;
}
.sathi-ring {
  padding: 2px;
  background: conic-gradient(from var(--sathi-angle), #14b8a6, #6366f1, #22d3ee, #14b8a6);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  animation: sathi-spin 3s linear infinite;
}
@keyframes sathi-spin { to { --sathi-angle: 360deg; } }
@keyframes sathi-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.8; } }
@keyframes sathi-flash {
  from { scale: 1.04; filter: brightness(1.4); }
  to { scale: 1; filter: brightness(1); }
}
@media (prefers-reduced-motion: reduce) {
  .sathi-ring { animation: none; background: linear-gradient(135deg, #14b8a6, #6366f1); }
  .sathi-glow { animation: none; opacity: 0.45; }
  .sathi-wrap { transition: opacity 120ms linear; }
  .sathi-wrap.is-flashing { animation: none; }
}
`

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2
}

function unionRect(elements: Element[]): DOMRect | null {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const element of elements) {
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) continue
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.right)
    bottom = Math.max(bottom, rect.bottom)
  }
  if (!Number.isFinite(left)) return null
  return {
    x: left, y: top, left, top, right, bottom,
    width: right - left, height: bottom - top,
    toJSON: () => ({}),
  } as DOMRect
}

function clipAncestors(element: Element): Element[] {
  const chain: Element[] = []
  let current: Element | null = element.parentElement
  let crossed = false
  while (current) {
    const style = getComputedStyle(current)
    if (['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX) ||
        ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowY)) {
      chain.push(current)
    }
    if (!current.parentElement && !crossed) {
      const root = current.getRootNode()
      if (root instanceof ShadowRoot && root.host) {
        crossed = true
        current = root.host
        continue
      }
    }
    current = current.parentElement
  }
  return chain
}

function clippedRect(rect: DOMRect, chain: Element[]): RectLike | null {
  let left = rect.left
  let top = rect.top
  let right = rect.right
  let bottom = rect.bottom
  for (const ancestor of chain) {
    const clip = ancestor.getBoundingClientRect()
    left = Math.max(left, clip.left)
    top = Math.max(top, clip.top)
    right = Math.min(right, clip.right)
    bottom = Math.min(bottom, clip.bottom)
    if (right <= left || bottom <= top) return null
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function radiusFor(element: Element, group: boolean): string {
  if (group) return '10px'
  const raw = getComputedStyle(element).borderRadius || '0px'
  const first = raw.split('/')[0]!.trim().split(/\s+/u)[0] ?? '0px'
  return /^\d+(?:\.\d+)?(?:px|%|rem|em)$/.test(first) ? first : '8px'
}

function targetElements(resolved: ResolvedReference): Element[] {
  return resolved.members.map((member) => getVisualTarget(member))
}

function targetSignature(elements: Element[]): string {
  return elements.map((element) => {
    const root = element.getRootNode()
    return `${element.tagName}:${element.id}:${root instanceof ShadowRoot ? 'shadow' : 'light'}`
  }).join('|')
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

export class HighlightManager {
  private host: HTMLElement | null = null
  private wrap: HTMLElement | null = null
  private hovered: string | null = null
  private pinned: string | null = null
  private active: ActiveTarget | null = null
  private frame = 0
  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  private lastRect: RectLike | null = null
  private lastValidation = 0
  private lastHidden = false

  private mount(): void {
    if (this.host?.isConnected && this.wrap?.isConnected) return
    if (this.host) this.host.remove()

    const host = document.createElement('div')
    host.id = `${OVERLAY_HOST_PREFIX}${Math.random().toString(36).slice(2, 10)}`
    host.style.cssText =
      'all: initial; position: fixed; inset: 0; width: 0; height: 0; z-index: 2147483647; pointer-events: none;'
    document.documentElement.appendChild(host)

    // Closed shadow root: the page cannot query, style or observe our nodes.
    const shadow = host.attachShadow({ mode: 'closed' })
    const style = document.createElement('style')
    style.textContent = STYLE
    const wrap = document.createElement('div')
    wrap.className = 'sathi-wrap'
    const glow = document.createElement('div')
    glow.className = 'sathi-glow'
    const ring = document.createElement('div')
    ring.className = 'sathi-ring'
    wrap.append(glow, ring)
    shadow.append(style, wrap)

    this.host = host
    this.wrap = wrap
  }

  private writeRect(rect: RectLike): void {
    const wrap = this.wrap
    if (!wrap) return
    if (this.lastRect &&
        roundHalf(this.lastRect.x) === roundHalf(rect.x) &&
        roundHalf(this.lastRect.y) === roundHalf(rect.y) &&
        roundHalf(this.lastRect.width) === roundHalf(rect.width) &&
        roundHalf(this.lastRect.height) === roundHalf(rect.height)) return

    wrap.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`
    wrap.style.width = `${rect.width}px`
    wrap.style.height = `${rect.height}px`
    this.lastRect = rect
  }

  private tick = (): void => {
    const active = this.active
    const wrap = this.wrap
    if (!active || !wrap) return

    const now = Date.now()
    if (now - this.lastValidation >= 500) {
      const resolved = references.resolve(active.id)
      if (!resolved) {
        this.deactivate()
        return
      }
      const elements = targetElements(resolved)
      const signature = targetSignature(elements)
      active.resolved = resolved
      if (signature !== active.signature) {
        active.elements = elements
        active.signature = signature
        active.clipChain = clipAncestors(elements[0]!)
      }
      this.lastValidation = now
    }

    const isLive = active.elements.some((element) => element.isConnected)
    if (!isLive) {
      this.deactivate()
      return
    }

    const rect = unionRect(active.elements)
    if (!rect) {
      this.deactivate()
      return
    }
    // The ring is drawn 3px outside the control so the glow sits just outside it.
    const expanded: DOMRect = {
      ...rect,
      x: rect.x - 3,
      y: rect.y - 3,
      left: rect.left - 3,
      top: rect.top - 3,
      right: rect.right + 3,
      bottom: rect.bottom + 3,
      width: rect.width + 6,
      height: rect.height + 6,
    } as DOMRect
    const visibleRect = clippedRect(expanded, active.clipChain)
    if (!visibleRect) {
      if (!this.lastHidden) {
        wrap.classList.remove('is-visible')
        this.lastHidden = true
      }
    } else {
      if (this.lastHidden) {
        wrap.classList.add('is-visible')
        this.lastHidden = false
      }
      this.writeRect(visibleRect)
    }
    this.frame = requestAnimationFrame(this.tick)
  }

  private activate(id: string | null): void {
    this.cancelFrame()
    if (this.fadeTimer) {
      clearTimeout(this.fadeTimer)
      this.fadeTimer = null
    }

    if (!id) {
      this.deactivate()
      return
    }

    const resolved = references.resolve(id)
    if (!resolved) {
      this.active = null
      return
    }

    this.mount()
    const elements = targetElements(resolved)
    const isGroup = elements.length > 1
    this.wrap!.style.setProperty('--sathi-radius', radiusFor(resolved.primary, isGroup))
    this.lastRect = null
    this.lastHidden = false
    this.lastValidation = Date.now()

    this.active = {
      id,
      resolved,
      elements,
      clipChain: clipAncestors(elements[0]!),
      signature: targetSignature(elements),
    }

    this.wrap!.style.display = 'block'
    this.wrap!.style.opacity = '1'
    this.wrap!.classList.add('is-visible')

    if (this.active.id !== this.previousTargetId) {
      this.wrap!.classList.remove('is-flashing')
      // Force a style flush once per new target so the flash keyframe restarts.
      void this.wrap!.offsetWidth
      this.wrap!.classList.add('is-flashing')
    }
    this.previousTargetId = this.active.id
    this.frame = requestAnimationFrame(this.tick)
  }

  private previousTargetId: string | null = null

  private cancelFrame(): void {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private deactivate(): void {
    this.cancelFrame()
    this.active = null
    this.previousTargetId = null
    if (!this.wrap) return
    this.wrap.classList.remove('is-visible', 'is-flashing')
    this.wrap.style.opacity = '0'
    if (this.fadeTimer) clearTimeout(this.fadeTimer)
    this.fadeTimer = setTimeout(() => {
      if (this.wrap) this.wrap.style.display = 'none'
      this.fadeTimer = null
    }, 180)
  }

  highlight(id: string, options: { mode: HighlightMode; scroll?: boolean }): void {
    if (options.mode === 'hover') this.hovered = id
    else this.pinned = id

    if (options.scroll) {
      const resolved = references.resolve(id)
      if (resolved) ensureVisible(resolved.primary)
    }
    const next = this.hovered ?? this.pinned
    if (next === this.active?.id && this.wrap?.classList.contains('is-visible')) return
    this.activate(next)
  }

  clearHover(): void {
    if (!this.hovered) return
    this.hovered = null
    this.activate(this.pinned)
  }

  clearPinned(): void {
    if (!this.pinned) return
    this.pinned = null
    this.activate(this.hovered)
  }

  clearAll(): void {
    this.hovered = null
    this.pinned = null
    this.activate(null)
  }

  getInteractionRefs(): { hoveredRef: string | null; pinnedRef: string | null } {
    return { hoveredRef: this.hovered, pinnedRef: this.pinned }
  }

  /** Test/debug visibility of the closed overlay without exposing page nodes. */
  getDebugState(): { activeId: string | null; visible: boolean; rect: RectLike | null } {
    return {
      activeId: this.active?.id ?? null,
      visible: Boolean(this.wrap?.classList.contains('is-visible')),
      rect: this.lastRect,
    }
  }

  destroy(): void {
    this.cancelFrame()
    if (this.fadeTimer) clearTimeout(this.fadeTimer)
    this.fadeTimer = null
    this.active = null
    this.hovered = null
    this.pinned = null
    this.host?.remove()
    this.host = null
    this.wrap = null
  }
}

export function ensureVisible(element: Element, margin = 80): void {
  const rect = element.getBoundingClientRect()
  const height = window.innerHeight
  const width = window.innerWidth
  const outside =
    rect.top < margin || rect.left < margin ||
    rect.bottom > height - margin || rect.right > width - margin
  if (!outside) return
  element.scrollIntoView({
    block: 'center',
    inline: 'nearest',
    behavior: reducedMotion() ? 'auto' : 'smooth',
  })
}

const FOCUSABLE_TEXT_TYPES = new Set([
  'text', 'search', 'tel', 'url', 'email', 'password', 'number',
  'date', 'time', 'month', 'week', 'datetime-local', 'textarea',
])

/** Focus only text-like controls; never click, open a picker or focus a file input. */
export function focusField(element: Element): void {
  const tag = element.tagName.toLowerCase()
  const type = element.getAttribute('type')?.toLowerCase() ?? ''
  const editable = element.hasAttribute('contenteditable') || Boolean(element.getAttribute('role'))
  const allowed =
    tag === 'textarea' ||
    (tag === 'input' && FOCUSABLE_TEXT_TYPES.has(type)) ||
    (tag === 'select') ||
    editable
  if (!allowed) return
  ensureVisible(element)
  const focusable = element as Element & { focus?: (options?: FocusOptions) => void }
  if (typeof focusable.focus === 'function') focusable.focus({ preventScroll: true })
}

export const highlightManager = new HighlightManager()
