import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GroupedField } from '../grouping'
import { computeLabelMeta, normalizeType } from '../labels'
import { ReferenceRegistry, buildSnapshot, references, snapshotSignature } from '../references'

function rect(): DOMRect {
  return { x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20, toJSON: () => ({}) } as DOMRect
}

function field(el: Element, overrides: Partial<GroupedField> = {}): GroupedField {
  const meta = computeLabelMeta(el, 1)
  return {
    id: 'pending',
    elements: [el],
    tagName: el.tagName.toLowerCase(),
    kind: 'native',
    type: normalizeType(el),
    label: meta.label,
    labelSource: meta.labelSource,
    labelConfidence: meta.labelConfidence,
    required: false,
    disabled: false,
    readOnly: false,
    visible: true,
    sectionId: 'section-a',
    sectionTitle: 'Section A',
    isGroup: false,
    ...overrides,
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect())
})

describe('ReferenceRegistry', () => {
  it('keeps the same id for the same element across two scans', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<input id="a" aria-label="Name">'
    const first = field(document.querySelector('#a')!)

    registry.beginScan()
    const id1 = registry.register(first)
    registry.endScan()
    registry.beginScan()
    const id2 = registry.register(first)
    registry.endScan()

    expect(id1).toBe(id2)
    expect(id1).toMatch(/^sathi-field-\d+$/)
  })

  it('keeps the id when a React-style re-render replaces the element with identical metadata', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<form><input id="a" aria-label="Email"></form>'
    const original = field(document.querySelector('#a')!)
    registry.beginScan()
    const id = registry.register(original)
    registry.endScan()

    original.elements[0]!.remove()
    document.body.innerHTML = '<form><input id="b" aria-label="Email"></form>'
    const replacement = field(document.querySelector('#b')!)
    registry.beginScan()
    const secondId = registry.register(replacement)
    registry.endScan()

    expect(secondId).toBe(id)
  })

  it('gives two identical unlabeled inputs different ids', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<input id="a"><input id="b">'
    registry.beginScan()
    const first = registry.register(field(document.querySelector('#a')!))
    const second = registry.register(field(document.querySelector('#b')!))
    registry.endScan()
    expect(first).not.toBe(second)
  })

  it('resolves to null once the element is detached', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<input id="a" aria-label="Name">'
    const element = document.querySelector('#a')!
    registry.beginScan()
    const id = registry.register(field(element))
    registry.endScan()

    expect(registry.resolve(id)?.primary).toBe(element)
    element.remove()
    expect(registry.resolve(id)).toBeNull()
  })

  it('prunes an entry after three consecutive scans where it was not seen', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<input id="a" aria-label="Name">'
    registry.beginScan()
    const id = registry.register(field(document.querySelector('#a')!))
    registry.endScan()
    for (let scan = 0; scan < 3; scan += 1) {
      registry.beginScan()
      registry.endScan()
    }
    expect(registry.resolve(id)).toBeNull()
  })

  it('maps an associated label back to the control id', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<label for="a">Full name</label><input id="a">'
    const input = document.querySelector('#a')!
    registry.beginScan()
    const id = registry.register(field(input))
    registry.endScan()
    expect(registry.idForElement(document.querySelector('label')!)).toBe(id)
  })

  it('keeps group ids when members are replaced but the groupKey survives', () => {
    const registry = new ReferenceRegistry()
    document.body.innerHTML = '<input id="a" type="radio" name="contact" aria-label="Email">'
    const first = field(document.querySelector('#a')!, { groupKey: 'radio:form:contact' })
    registry.beginScan()
    const id = registry.register(first)
    registry.endScan()

    document.body.innerHTML = '<input id="b" type="radio" name="contact" aria-label="Email changed">'
    const second = field(document.querySelector('#b')!, { groupKey: 'radio:form:contact' })
    registry.beginScan()
    expect(registry.register(second)).toBe(id)
    registry.endScan()
  })
})

describe('snapshot composition', () => {
  beforeEach(() => references.clear())

  it('contains only serializable data and stable ids', () => {
    document.body.innerHTML = '<form><input id="a" aria-label="Name"><input id="b" aria-label="Email"></form>'
    const first = buildSnapshot(1, 'https://example.com/form', 'Form')
    const second = buildSnapshot(1, 'https://example.com/form', 'Form')

    expect(first.totalFields).toBe(2)
    expect(first.hostname).toBe('example.com')
    expect(JSON.stringify(first)).not.toMatch(/htmlElement|\[object HTML/)
    expect(first.sections[0]?.fields.map((field) => field.id)).toEqual(
      second.sections[0]?.fields.map((field) => field.id),
    )
    expect(Object.keys(first)).toContain('capturedAt')
  })

  it('produces a signature that is stable and sensitive to structure', () => {
    document.body.innerHTML = '<form><input id="a" aria-label="Name"></form>'
    const first = buildSnapshot(1)
    const signature = snapshotSignature(first)
    expect(snapshotSignature(buildSnapshot(1))).toBe(signature)

    document.querySelector('#a')!.setAttribute('aria-label', 'Changed')
    const changed = buildSnapshot(1)
    expect(snapshotSignature(changed)).not.toBe(signature)
  })
})
