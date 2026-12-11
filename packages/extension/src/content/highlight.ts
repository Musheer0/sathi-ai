import { OVERLAY_HOST_PREFIX } from '@shared/constants'
import type { HighlightInstruction } from '@sathi/shared'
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

interface AgentTarget extends ActiveTarget {
  instruction: HighlightInstruction
  wrap: HTMLElement
  badge: HTMLElement
  tooltip: HTMLElement
  nextChip: HTMLElement
  lastRect: RectLike | null
  lastValidation: number
  lastHidden: boolean
}

export interface TourState {
  index: number
  total: number
  ref: string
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
.sathi-agent-wrap { z-index: 200; }
.sathi-agent-glow,
.sathi-agent-ring {
  position: absolute;
  inset: -3px;
  box-sizing: border-box;
  border-radius: var(--sathi-radius, 8px);
  pointer-events: none;
}
.sathi-agent-glow { filter: blur(7px); opacity: .48; }
.sathi-agent-ring { border: 2px solid #6366f1; box-shadow: 0 0 0 1px #fff; }
.sathi-agent-wrap[data-kind="focus"] .sathi-agent-ring { border-color: #6366f1; box-shadow: 0 0 0 1px #fff, 0 0 12px #6366f1aa; }
.sathi-agent-wrap[data-kind="focus"] .sathi-agent-glow { background: #6366f1; }
.sathi-agent-wrap[data-kind="info"] .sathi-agent-ring { border-width: 1.5px; border-color: #0d9488; }
.sathi-agent-wrap[data-kind="info"] .sathi-agent-glow { background: #14b8a6; }
.sathi-agent-wrap[data-kind="warning"] .sathi-agent-ring { border-color: #d97706; animation: sathi-warning-pulse 2.4s ease-in-out infinite; }
.sathi-agent-wrap[data-kind="warning"] .sathi-agent-glow { background: #f59e0b; }
.sathi-agent-wrap[data-kind="next"] .sathi-agent-ring {
  border: 3px solid transparent;
  background: linear-gradient(#fff,#fff) padding-box, conic-gradient(from var(--sathi-angle),#14b8a6,#6366f1,#22d3ee,#14b8a6) border-box;
  animation: sathi-spin 3s linear infinite;
}
.sathi-agent-wrap[data-kind="next"] .sathi-agent-glow { background: linear-gradient(135deg,#14b8a6,#6366f1); }
.sathi-agent-badge {
  position: absolute;
  left: 0;
  top: -13px;
  z-index: 3;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 1px solid #fff;
  border-radius: 999px;
  background: #4338ca;
  color: #fff;
  font: 600 11px/18px system-ui, sans-serif;
  text-align: center;
  box-shadow: 0 1px 5px #0f172a55;
  pointer-events: none;
}
.sathi-agent-tooltip {
  position: absolute;
  left: 0;
  bottom: calc(100% + 7px);
  z-index: 4;
  box-sizing: border-box;
  width: max-content;
  max-width: 260px;
  padding: 6px 9px;
  overflow: hidden;
  border: 1px solid #c7d2fe;
  border-radius: 8px;
  background: #fff;
  color: #1e1b4b;
  box-shadow: 0 4px 14px #0f172a33;
  font: 500 12px/1.35 system-ui, sans-serif;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  pointer-events: none;
}
.sathi-agent-next-chip {
  position: absolute;
  right: 0;
  top: -13px;
  z-index: 3;
  padding: 2px 6px;
  border-radius: 999px;
  background: linear-gradient(100deg,#0d9488,#4f46e5);
  color: #fff;
  font: 600 10px/16px system-ui,sans-serif;
  pointer-events: none;
}
@keyframes sathi-spin { to { --sathi-angle: 360deg; } }
@keyframes sathi-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.8; } }
@keyframes sathi-warning-pulse { 0%,100% { box-shadow: 0 0 0 1px #fff; } 50% { box-shadow: 0 0 10px 2px #f59e0b99; } }
@keyframes sathi-flash {
  from { scale: 1.04; filter: brightness(1.4); }
  to { scale: 1; filter: brightness(1); }
}
@media (prefers-reduced-motion: reduce) {
  .sathi-ring { animation: none; background: linear-gradient(135deg, #14b8a6, #6366f1); }
  .sathi-glow { animation: none; opacity: 0.45; }
  .sathi-wrap { transition: opacity 120ms linear; }
  .sathi-wrap.is-flashing { animation: none; }
  .sathi-agent-ring { animation: none !important; }
  .sathi-agent-glow { opacity: .35; }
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
  private shadow: ShadowRoot | null = null
  private wrap: HTMLElement | null = null
  private hovered: string | null = null
  private pinned: string | null = null
  private active: ActiveTarget | null = null
  private frame = 0
  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  private lastRect: RectLike | null = null
  private lastValidation = 0
  private lastHidden = false
  private agentTargets: AgentTarget[] = []
  private agentMode: 'set' | 'tour' | null = null
  private agentIndex = 0
  private onTourState: ((state: TourState) => void) | null = null
  private escapeListenerAttached = false

  private onEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.agentMode === 'tour') this.exitTour()
  }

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
    this.shadow = shadow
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
    this.frame = 0
    const now = Date.now()
    const active = this.active
    const wrap = this.wrap
    if (active && wrap) {
      if (now - this.lastValidation >= 500) {
        const resolved = references.resolve(active.id)
        if (!resolved) {
          this.deactivate()
        } else {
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
      }

      if (this.active) {
        const isLive = active.elements.some((element) => element.isConnected)
        const rect = isLive ? unionRect(active.elements) : null
        if (!rect) {
          this.deactivate()
        } else {
          const expanded = {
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
        }
      }
    }

    this.updateAgentTargets(now)
    this.scheduleFrame()
  }

  private activate(id: string | null): void {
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
      this.deactivate()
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
    this.wrap!.style.zIndex = this.hovered ? '400' : '100'
    this.wrap!.classList.add('is-visible')

    if (this.active.id !== this.previousTargetId) {
      this.wrap!.classList.remove('is-flashing')
      // Force a style flush once per new target so the flash keyframe restarts.
      void this.wrap!.offsetWidth
      this.wrap!.classList.add('is-flashing')
    }
    this.previousTargetId = this.active.id
    this.scheduleFrame()
  }

  private previousTargetId: string | null = null

  private cancelFrame(): void {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private hasTrackedOverlays(): boolean {
    return this.active !== null || this.agentTargets.length > 0
  }

  private scheduleFrame(): void {
    if (!this.frame && this.hasTrackedOverlays()) this.frame = requestAnimationFrame(this.tick)
  }

  private deactivate(): void {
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
    if (!this.hasTrackedOverlays()) this.cancelFrame()
  }

  setTourStateHandler(handler: (state: TourState) => void): void {
    this.onTourState = handler
  }

  setAgentHighlights(
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
    scroll: boolean,
  ): { applied: string[]; skipped: string[] } {
    this.clearAgentHighlights()
    const ordered = items
      .map((instruction, index) => ({ instruction, index }))
      .sort((left, right) =>
        (left.instruction.order ?? left.index) - (right.instruction.order ?? right.index) ||
        left.index - right.index,
      )
    const skipped = ordered.slice(8).map(({ instruction }) => instruction.ref)
    const seen = new Set<string>()
    for (const { instruction } of ordered.slice(0, 8)) {
      if (seen.has(instruction.ref)) {
        skipped.push(instruction.ref)
        continue
      }
      seen.add(instruction.ref)
      const resolved = references.resolve(instruction.ref)
      if (!resolved) {
        skipped.push(instruction.ref)
        continue
      }
      this.agentTargets.push(this.createAgentTarget({
        ...instruction,
        reason: instruction.reason.slice(0, 90),
      }, resolved))
    }

    if (this.agentTargets.length === 0) {
      this.agentMode = null
      return { applied: [], skipped }
    }

    this.agentMode = mode
    this.agentIndex = 0
    if (mode === 'tour') this.attachEscapeListener()
    this.updateAgentView()
    const first = references.resolve(this.agentTargets[0]!.id)
    if (first && (mode === 'tour' || scroll)) ensureVisible(first.primary, 0)
    this.scheduleFrame()
    if (mode === 'tour') this.emitTourState()
    return { applied: this.agentTargets.map((target) => target.id), skipped }
  }

  clearAgentHighlights(notifyTour = true): void {
    const wasTour = this.agentMode === 'tour'
    for (const target of this.agentTargets) target.wrap.remove()
    this.agentTargets = []
    this.agentMode = null
    this.agentIndex = 0
    this.detachEscapeListener()
    if (!this.active) this.cancelFrame()
    if (wasTour && notifyTour) this.onTourState?.({ index: -1, total: 0, ref: '' })
  }

  pruneAgentHighlights(validRefs: ReadonlySet<string>): void {
    const activeRef = this.agentTargets[this.agentIndex]?.id
    const removedBeforeActive = this.agentTargets
      .slice(0, this.agentIndex)
      .filter((target) => !validRefs.has(target.id)).length
    this.agentTargets = this.agentTargets.filter((target) => {
      if (validRefs.has(target.id)) return true
      target.wrap.remove()
      return false
    })
    if (this.agentTargets.length === 0) {
      this.clearAgentHighlights()
      return
    }
    const activeIndex = this.agentTargets.findIndex((target) => target.id === activeRef)
    this.agentIndex = activeIndex >= 0
      ? activeIndex
      : Math.max(0, Math.min(this.agentIndex - removedBeforeActive, this.agentTargets.length - 1))
    this.updateAgentView()
    this.scheduleFrame()
    if (this.agentMode === 'tour') this.emitTourState()
  }

  tourNext(): TourState | null {
    if (this.agentMode !== 'tour' || this.agentIndex >= this.agentTargets.length - 1) return null
    this.agentIndex += 1
    return this.activateTourItem()
  }

  tourPrevious(): TourState | null {
    if (this.agentMode !== 'tour' || this.agentIndex <= 0) return null
    this.agentIndex -= 1
    return this.activateTourItem()
  }

  exitTour(): void {
    if (this.agentMode === 'tour') this.clearAgentHighlights()
  }

  private createAgentTarget(instruction: HighlightInstruction, resolved: ResolvedReference): AgentTarget {
    this.mount()
    const elements = targetElements(resolved)
    const wrap = document.createElement('div')
    wrap.className = 'sathi-wrap sathi-agent-wrap'
    wrap.dataset.kind = instruction.kind
    const glow = document.createElement('div')
    glow.className = 'sathi-agent-glow'
    const ring = document.createElement('div')
    ring.className = 'sathi-agent-ring'
    const badge = document.createElement('span')
    badge.className = 'sathi-agent-badge'
    const tooltip = document.createElement('span')
    tooltip.className = 'sathi-agent-tooltip'
    tooltip.textContent = instruction.reason
    const nextChip = document.createElement('span')
    nextChip.className = 'sathi-agent-next-chip'
    nextChip.textContent = 'Next'
    wrap.append(glow, ring, badge, tooltip, nextChip)
    this.shadow?.append(wrap)
    return {
      id: instruction.ref,
      instruction,
      resolved,
      elements,
      clipChain: clipAncestors(elements[0]!),
      signature: targetSignature(elements),
      wrap,
      badge,
      tooltip,
      nextChip,
      lastRect: null,
      lastValidation: Date.now(),
      lastHidden: false,
    }
  }

  private updateAgentView(): void {
    for (let index = 0; index < this.agentTargets.length; index += 1) {
      const target = this.agentTargets[index]!
      const active = index === this.agentIndex
      const visible = this.agentMode !== 'tour' || active
      target.badge.textContent = String(index + 1)
      target.tooltip.style.display = active ? '-webkit-box' : 'none'
      target.nextChip.style.display = target.instruction.kind === 'next' ? 'block' : 'none'
      target.wrap.style.zIndex = active ? '300' : '200'
      target.wrap.style.display = visible ? 'block' : 'none'
      if (!visible) target.wrap.classList.remove('is-visible')
    }
  }

  private updateAgentTargets(now: number): void {
    for (let index = this.agentTargets.length - 1; index >= 0; index -= 1) {
      const target = this.agentTargets[index]!
      if (now - target.lastValidation >= 500) {
        const resolved = references.resolve(target.id)
        if (!resolved) {
          target.wrap.remove()
          this.agentTargets.splice(index, 1)
          if (index < this.agentIndex) this.agentIndex -= 1
          continue
        }
        const elements = targetElements(resolved)
        const signature = targetSignature(elements)
        target.resolved = resolved
        if (signature !== target.signature) {
          target.elements = elements
          target.signature = signature
          target.clipChain = clipAncestors(elements[0]!)
        }
        target.lastValidation = now
      }

      const visible = this.agentMode !== 'tour' || index === this.agentIndex
      if (!visible) continue
      const rect = unionRect(target.elements)
      if (!rect || !target.elements.some((element) => element.isConnected)) {
        target.wrap.remove()
        this.agentTargets.splice(index, 1)
        if (index < this.agentIndex) this.agentIndex -= 1
        continue
      }
      const expanded = {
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
      const clipped = clippedRect(expanded, target.clipChain)
      if (!clipped) {
        target.wrap.classList.remove('is-visible')
        target.lastHidden = true
        continue
      }
      target.lastHidden = false
      target.wrap.classList.add('is-visible')
      target.wrap.style.setProperty('--sathi-radius', radiusFor(target.resolved.primary, target.elements.length > 1))
      this.writeAgentRect(target, clipped)
    }
    if (this.agentTargets.length === 0 && this.agentMode !== null) this.clearAgentHighlights()
    else if (this.agentTargets.length > 0) this.agentIndex = Math.min(this.agentIndex, this.agentTargets.length - 1)
    this.updateAgentView()
  }

  private writeAgentRect(target: AgentTarget, rect: RectLike): void {
    if (
      target.lastRect &&
      roundHalf(target.lastRect.x) === roundHalf(rect.x) &&
      roundHalf(target.lastRect.y) === roundHalf(rect.y) &&
      roundHalf(target.lastRect.width) === roundHalf(rect.width) &&
      roundHalf(target.lastRect.height) === roundHalf(rect.height)
    ) return
    target.wrap.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`
    target.wrap.style.width = `${rect.width}px`
    target.wrap.style.height = `${rect.height}px`
    const tooltipLeft = Math.max(-rect.x, Math.min(0, window.innerWidth - rect.x - 260))
    target.tooltip.style.left = `${tooltipLeft}px`
    const placeAbove = rect.y > 80
    target.tooltip.style.bottom = placeAbove ? 'calc(100% + 7px)' : 'auto'
    target.tooltip.style.top = placeAbove ? 'auto' : `${rect.height + 7}px`
    target.badge.style.top = rect.y < 18 ? `${Math.max(0, rect.height)}px` : '-13px'
    target.lastRect = rect
  }

  private attachEscapeListener(): void {
    if (this.escapeListenerAttached) return
    document.addEventListener('keydown', this.onEscape, { capture: true, passive: true })
    this.escapeListenerAttached = true
  }

  private detachEscapeListener(): void {
    if (!this.escapeListenerAttached) return
    document.removeEventListener('keydown', this.onEscape, { capture: true })
    this.escapeListenerAttached = false
  }

  private activateTourItem(): TourState {
    const target = this.agentTargets[this.agentIndex]!
    const resolved = references.resolve(target.id)
    if (resolved) ensureVisible(resolved.primary, 0)
    this.updateAgentView()
    this.scheduleFrame()
    return this.emitTourState()
  }

  private emitTourState(): TourState {
    const state = {
      index: this.agentIndex,
      total: this.agentTargets.length,
      ref: this.agentTargets[this.agentIndex]?.id ?? '',
    }
    this.onTourState?.(state)
    return state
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
  getDebugState(): {
    activeId: string | null
    visible: boolean
    rect: RectLike | null
    agentCount: number
    tourState: TourState | null
    frameRunning: boolean
  } {
    return {
      activeId: this.active?.id ?? null,
      visible: Boolean(this.wrap?.classList.contains('is-visible')),
      rect: this.lastRect,
      agentCount: this.agentTargets.length,
      tourState: this.agentMode === 'tour' ? {
        index: this.agentIndex,
        total: this.agentTargets.length,
        ref: this.agentTargets[this.agentIndex]?.id ?? '',
      } : null,
      frameRunning: Boolean(this.frame),
    }
  }

  destroy(): void {
    this.clearAgentHighlights(false)
    this.cancelFrame()
    if (this.fadeTimer) clearTimeout(this.fadeTimer)
    this.fadeTimer = null
    this.active = null
    this.hovered = null
    this.pinned = null
    this.host?.remove()
    this.host = null
    this.shadow = null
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
