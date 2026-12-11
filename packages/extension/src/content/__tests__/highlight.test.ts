import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSnapshot, references } from '../references'
import { highlightManager } from '../highlight'
import type { HighlightInstruction } from '@sathi/shared'

function instructions(): HighlightInstruction[] {
  const snapshot = buildSnapshot(1, 'https://example.test/form', 'Form')
  const refs = snapshot.sections.flatMap((section) => section.fields.map((field) => field.id))
  return refs.map((ref, order) => ({
    ref,
    reason: `Complete field ${order + 1}`,
    kind: order === 0 ? 'focus' : 'next',
    order,
  }))
}

beforeEach(() => {
  highlightManager.destroy()
  references.clear()
  document.body.innerHTML = '<form><label for="name">Name</label><input id="name"><label for="email">Email</label><input id="email"></form>'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 30, width: 100, height: 20,
    toJSON: () => ({}),
  } as DOMRect)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 42))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  highlightManager.destroy()
  vi.unstubAllGlobals()
})

describe('agent highlights', () => {
  it('keeps agent overlays independent from the hover and pin layer', () => {
    const items = instructions()
    const agent = highlightManager.setAgentHighlights(items, 'set', false)
    highlightManager.highlight(items[0]!.ref, { mode: 'hover' })

    expect(agent.applied).toEqual(items.map((item) => item.ref))
    expect(highlightManager.getDebugState()).toMatchObject({
      activeId: items[0]!.ref,
      agentCount: 2,
      frameRunning: true,
    })
    highlightManager.clearAgentHighlights()
    expect(highlightManager.getDebugState()).toMatchObject({
      activeId: items[0]!.ref,
      agentCount: 0,
      frameRunning: true,
    })
  })

  it('navigates a tour and exits cleanly on request', () => {
    const items = instructions()
    const onState = vi.fn()
    highlightManager.setTourStateHandler(onState)
    highlightManager.setAgentHighlights(items, 'tour', false)

    expect(highlightManager.getDebugState().tourState).toEqual({
      index: 0,
      total: 2,
      ref: items[0]!.ref,
    })
    expect(highlightManager.tourNext()).toEqual({ index: 1, total: 2, ref: items[1]!.ref })
    expect(highlightManager.tourNext()).toBeNull()
    expect(highlightManager.tourPrevious()).toEqual({ index: 0, total: 2, ref: items[0]!.ref })
    highlightManager.exitTour()

    expect(highlightManager.getDebugState().tourState).toBeNull()
    expect(onState).toHaveBeenLastCalledWith({ index: -1, total: 0, ref: '' })
  })

  it('prunes removed references and clamps tour state to the remaining target', () => {
    const items = instructions()
    highlightManager.setTourStateHandler(vi.fn())
    highlightManager.setAgentHighlights(items, 'tour', false)

    highlightManager.pruneAgentHighlights(new Set([items[1]!.ref]))
    expect(highlightManager.getDebugState()).toMatchObject({
      agentCount: 1,
      tourState: { index: 0, total: 1, ref: items[1]!.ref },
    })
    highlightManager.pruneAgentHighlights(new Set())
    expect(highlightManager.getDebugState()).toMatchObject({ agentCount: 0, tourState: null, frameRunning: false })
  })

  it('skips stale refs and cancels the shared animation frame when cleared', () => {
    const items = instructions()
    const stale = { ...items[0]!, ref: 'sathi-field-9999' }
    const result = highlightManager.setAgentHighlights([stale, items[1]!], 'set', false)

    expect(result).toEqual({ applied: [items[1]!.ref], skipped: [stale.ref] })
    expect(highlightManager.getDebugState().frameRunning).toBe(true)
    highlightManager.clearAgentHighlights()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(42)
    expect(highlightManager.getDebugState().frameRunning).toBe(false)
  })
})
