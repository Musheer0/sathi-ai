import type { FormField, FormSection, PageSnapshot } from '@shared/types'
import type { GroupedField } from './grouping'
import { groupFields, hashKey } from './grouping'
import { isVisible, scanElements } from './scanner'

export interface ResolvedReference {
  primary: Element
  members: Element[]
}

interface Entry {
  elements: WeakRef<Element>[]
  groupKey?: string
  fingerprint?: string
  lastSeenScan: number
  stale: boolean
}

/**
 * Page-lifetime element references. Only WeakRef/WeakMap point at DOM nodes;
 * nothing here keeps a node alive after it is removed from the document.
 */
export class ReferenceRegistry {
  private idByElement = new WeakMap<Element, string>()
  private reverseByElement = new WeakMap<Element, string>()
  private readonly entryById = new Map<string, Entry>()
  private readonly groupKeyToId = new Map<string, string>()
  private readonly candidatesByFingerprint = new Map<string, string[]>()
  private currentByFingerprint = new Map<string, string[]>()
  private baseCounts = new Map<string, number>()
  private readonly usedThisScan = new Set<string>()
  private scanNumber = 0
  private counter = 0

  beginScan(): void {
    this.scanNumber += 1
    this.usedThisScan.clear()
    this.currentByFingerprint = new Map()
    this.baseCounts = new Map()
  }

  endScan(): void {
    for (const [id, entry] of this.entryById) {
      if (this.scanNumber - entry.lastSeenScan >= 3) this.entryById.delete(id)
    }
    this.candidatesByFingerprint.clear()
    for (const [fingerprint, ids] of this.currentByFingerprint) {
      this.candidatesByFingerprint.set(fingerprint, [...ids])
    }
  }

  private fingerprintFor(field: GroupedField): { fingerprint: string } {
    const base = [
      field.type,
      field.name ?? '',
      field.label,
      field.sectionTitle,
    ].join('|')
    const ordinal = (this.baseCounts.get(base) ?? 0) + 1
    this.baseCounts.set(base, ordinal)
    const fingerprint = `${base}|${ordinal}`
    this.currentByFingerprint.set(fingerprint, [''])
    return { fingerprint }
  }

  private mapReverse(el: Element, id: string): void {
    this.reverseByElement.set(el, id)
  }

  private mapAssociatedLabels(element: Element, id: string): void {
    const labels = (element as Element & { labels?: NodeListOf<HTMLLabelElement> }).labels
    if (labels) for (const label of Array.from(labels)) this.mapReverse(label, id)
    let ancestor = element.parentElement
    while (ancestor) {
      if (ancestor.tagName === 'LABEL') this.mapReverse(ancestor, id)
      ancestor = ancestor.parentElement
    }
    const root = element.getRootNode()
    const ownId = element.getAttribute('id')
    if (ownId && 'querySelectorAll' in root) {
      for (const label of Array.from((root as Document | ShadowRoot).querySelectorAll('label[for]'))) {
        if (label.getAttribute('for') === ownId) this.mapReverse(label, id)
      }
    }
    if (element instanceof HTMLSelectElement) {
      for (const option of Array.from(element.options)) this.mapReverse(option, id)
    }
  }

  register(field: GroupedField): string {
    const primary = field.elements[0]!
    const { fingerprint } = this.fingerprintFor(field)
    const assignFingerprint = (id: string): void => {
      const ids = this.currentByFingerprint.get(fingerprint)
      if (ids) ids[0] = id
    }
    const direct = this.idByElement.get(primary)
    if (direct) {
      assignFingerprint(direct)
      this.markSeen(direct, field, fingerprint)
      return direct
    }

    let id: string | undefined
    if (field.groupKey) {
      const grouped = this.groupKeyToId.get(field.groupKey)
      if (grouped && !this.usedThisScan.has(grouped)) id = grouped
    }

    if (!id) {
      const candidates = this.candidatesByFingerprint.get(fingerprint) ?? []
      id = candidates.find((candidate) => {
        if (this.usedThisScan.has(candidate)) return false
        const entry = this.entryById.get(candidate)
        if (!entry?.fingerprint) return false
        const oldPrimary = entry.elements[0]?.deref()
        // Second-chance match only when the old node is gone (React re-render).
        return !oldPrimary || !oldPrimary.isConnected
      })
    }

    if (!id) {
      id = `sathi-field-${this.counter + 1}`
      this.counter += 1
    }

    this.usedThisScan.add(id)
    assignFingerprint(id)
    field.id = id

    for (const element of field.elements) {
      this.idByElement.set(element, id)
      this.mapAssociatedLabels(element, id)
    }
    this.markSeen(id, field, fingerprint)
    if (field.groupKey) this.groupKeyToId.set(field.groupKey, id)
    return id
  }

  private markSeen(id: string, field: GroupedField, fingerprint: string): void {
    this.entryById.set(id, {
      elements: field.elements.map((element) => new WeakRef(element)),
      groupKey: field.groupKey,
      fingerprint,
      lastSeenScan: this.scanNumber,
      stale: false,
    })
  }

  resolve(id: string): ResolvedReference | null {
    const entry = this.entryById.get(id)
    if (!entry) return null
    const members = entry.elements
      .map((ref) => ref.deref())
      .filter((element): element is Element => Boolean(element?.isConnected))
    const primary = members[0]
    if (!primary || !isVisible(primary) || primary.hasAttribute('disabled')) {
      entry.stale = true
      return null
    }
    entry.stale = false
    return { primary, members }
  }

  idForElement(element: Element): string | null {
    return this.idByElement.get(element) ?? this.reverseByElement.get(element) ?? null
  }

  clear(): void {
    this.idByElement = new WeakMap()
    this.reverseByElement = new WeakMap()
    this.entryById.clear()
    this.groupKeyToId.clear()
    this.candidatesByFingerprint.clear()
    this.currentByFingerprint.clear()
    this.usedThisScan.clear()
    // WeakMap contents become collectable once the nodes are gone; the counter
    // deliberately keeps increasing so ids are never reused in a page lifetime.
  }
}

export const references = new ReferenceRegistry()

/** Compose scanner -> labels/grouping -> references into one serializable snapshot. */
export function buildSnapshot(
  tabId = 0,
  url = location.href,
  title = document.title,
): PageSnapshot {
  const grouped = groupFields(scanElements())
  references.beginScan()
  const sections: FormSection[] = grouped.map((section) => ({
    id: section.id,
    title: section.title,
    parentTitle: section.parentTitle,
    confidence: section.confidence,
    fields: [],
  }))

  grouped.forEach((section, index) => {
    for (const field of section.fields) {
      const id = references.register(field)
      const { elements: _elements, groupKey: _groupKey, ...serializable } = field
      void _elements
      void _groupKey
      const value: FormField = { ...serializable, id }
      sections[index]!.fields.push(value)
    }
  })
  references.endScan()

  return {
    schemaVersion: 1,
    tabId,
    url,
    hostname: safeHostname(url),
    title,
    sections,
    totalFields: sections.reduce((total, section) => total + section.fields.length, 0),
    capturedAt: Date.now(),
  }
}

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/** Cheap stable signature of snapshot structure, used to skip no-op broadcasts. */
export function snapshotSignature(snapshot: PageSnapshot): string {
  const parts: string[] = []
  for (const section of snapshot.sections) {
    parts.push(`S:${section.id}:${section.title}`)
    for (const field of section.fields) {
      parts.push(
        `F:${field.id}:${field.type}:${field.label}:${field.labelSource}:${field.required ? 1 : 0}:${field.options?.length ?? 0}`,
      )
    }
  }
  return hashKey(parts.join('\n'))
}
