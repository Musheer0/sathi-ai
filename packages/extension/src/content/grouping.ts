import type { FieldOption, FormField, FormSection, LabelSource, Confidence } from '@shared/types'
import { SENSITIVE_AUTOCOMPLETE_TOKENS, SENSITIVE_IDENTIFIER_PATTERN } from '@shared/constants'
import { computeLabelMeta, getControlOptions, getLabelText, humanizeName, normalizeType } from './labels'
import { isListable, type ScannedElement } from './scanner'

export interface GroupedField extends FormField {
  /** All DOM members of a radio/checkbox group; the first one is the primary. */
  elements: Element[]
  groupKey?: string
}

export interface GroupedSection extends Omit<FormSection, 'fields'> {
  fields: GroupedField[]
}

interface SectionInfo {
  key: string
  title: string
  parentTitle?: string
  confidence: Confidence
}

interface GroupBucket {
  key: string
  members: ScannedElement[]
  type: string
  groupKey?: string
  radiogroup?: Element
}

interface Heading {
  element: Element
  text: string
  confidence: Confidence
}

const CONTAINER_SELECTOR = 'fieldset,form,section,article,[role="group"],[role="region"],dialog,details'
const SECTION_LIKE_SELECTOR = 'section,article,[role="group"],[role="region"],dialog,details'
const HEADING_SELECTOR = 'h1,h2,h3,h4,h5,h6,[role="heading"],strong,div'
export function hashKey(value: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

function follows(before: Element, after: Element): boolean {
  return (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

interface KeyContext {
  keys: WeakMap<Node, string>
  next: number
}

function keyFor(node: Node, ctx: KeyContext, prefix: string): string {
  let key = ctx.keys.get(node)
  if (!key) {
    key = `${prefix}-${ctx.next}`
    ctx.next += 1
    ctx.keys.set(node, key)
  }
  return key
}

function rootKey(el: Element, ctx: KeyContext): string {
  return keyFor(el.getRootNode(), ctx, 'root')
}

function formKey(form: Element, ctx: KeyContext): string {
  return keyFor(form, ctx, 'form')
}

function firstLegend(fieldset: Element): Element | null {
  const first = fieldset.firstElementChild
  return first?.tagName === 'LEGEND' ? first : null
}

function sectionContainer(el: Element): Element | null {
  return el.closest(CONTAINER_SELECTOR)
}

function containerIdentity(el: Element): Node {
  return sectionContainer(el) ?? el.getRootNode()
}

function visibleHeadingText(el: Element): string {
  const text = getLabelText(el)
  if (!text || text.length > 80) return ''
  return text
}

function collectHeadings(root: ParentNode): Heading[] {
  const headings: Heading[] = []
  for (const el of Array.from(root.querySelectorAll(HEADING_SELECTOR))) {
    const tag = el.tagName.toLowerCase()
    const isSemanticHeading = /^h[1-6]$/.test(tag) || el.getAttribute('role') === 'heading'
    if (!isSemanticHeading) {
      const style = getComputedStyle(el)
      const weight = Number.parseInt(style.fontWeight, 10)
      const size = Number.parseFloat(style.fontSize)
      if (!(weight >= 600 || Number.isNaN(weight)) || (Number.isFinite(size) && size < 16)) continue
    }
    const text = visibleHeadingText(el)
    if (text) headings.push({ element: el, text, confidence: 'low' })
  }
  return headings.sort((a, b) => (follows(a.element, b.element) ? -1 : follows(b.element, a.element) ? 1 : 0))
}

function lastHeadingBefore(el: Element, headings: Heading[]): Heading | null {
  let low = 0
  let high = headings.length - 1
  let found: Heading | null = null
  while (low <= high) {
    const middle = (low + high) >>> 1
    if (follows(headings[middle]!.element, el)) {
      found = headings[middle]!
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  if (!found || containerIdentity(found.element) !== containerIdentity(el)) return null
  return found
}

function labelledByText(el: Element, attribute: string): string {
  const root = el.getRootNode()
  if (!('querySelectorAll' in root)) return ''
  const ids = (el.getAttribute(attribute) ?? '').split(/\s+/u).filter(Boolean)
  const texts: string[] = []
  for (const id of ids) {
    for (const node of Array.from((root as Document | ShadowRoot).querySelectorAll('[id]'))) {
      if (node.getAttribute('id') === id) {
        const text = getLabelText(node)
        if (text) texts.push(text)
        break
      }
    }
  }
  return texts.join(' ')
}

function sectionLikeTitle(el: Element): string {
  return (
    el.getAttribute('aria-label') ||
    labelledByText(el, 'aria-labelledby') ||
    (el.querySelector('summary') ? getLabelText(el.querySelector('summary')!) : '') ||
    humanizeName(el.getAttribute('name') ?? '') ||
    humanizeName(el.id) ||
    el.tagName.charAt(0).toLocaleUpperCase() + el.tagName.slice(1).toLowerCase()
  )
}

function formTitle(form: HTMLFormElement): string {
  const direct = Array.from(form.children).find((child) => /^h[1-6]$/.test(child.tagName.toLowerCase()))
  const heading = direct ? getLabelText(direct) : ''
  return (
    form.getAttribute('aria-label') ||
    labelledByText(form, 'aria-labelledby') ||
    heading ||
    humanizeName(form.getAttribute('name') ?? '') ||
    humanizeName(form.id) ||
    'Form'
  )
}

function resolveSection(
  el: Element,
  headings: Heading[],
  ctx: KeyContext,
  formNumbers: Map<Element, number>,
  forceHeadingFallback: boolean,
): SectionInfo {
  const fieldset = el.closest('fieldset')
  if (fieldset) {
    const legend = firstLegend(fieldset)
    const title = legend ? getLabelText(legend) : ''
    if (title) {
      const outer = fieldset.parentElement?.closest('fieldset')
      const outerLegend = outer ? firstLegend(outer) : null
      return {
        key: `fieldset:${formKey(fieldset, ctx)}`,
        title,
        parentTitle: outerLegend ? getLabelText(outerLegend) || undefined : undefined,
        confidence: 'high',
      }
    }
  }

  const form = el.closest('form')
  // Conflict in the spec: the priority list puts `form` above `heading`, but
  // the required test for a form with h2 blocks expects heading sub-sections.
  // Safer choice: a heading wins when it lives inside the same form as the
  // field (it is what the user actually sees); otherwise the form title wins.
  if (!forceHeadingFallback) {
    const heading = lastHeadingBefore(el, headings)
    if (heading && (!form || heading.element.closest('form') === form)) {
      return { key: `heading:${hashKey(heading.text)}`, title: heading.text, confidence: 'low' }
    }
  }

  if (form) {
    const key = formKey(form, ctx)
    let title = formTitle(form)
    if (title === 'Form') title = `Form ${formNumbers.get(form) ?? 1}`
    return { key: `form:${key}`, title, confidence: 'high' }
  }

  const sectionLike = el.closest(SECTION_LIKE_SELECTOR)
  if (sectionLike) {
    const title = sectionLikeTitle(sectionLike)
    return { key: `section-like:${hashKey(`${sectionLike.tagName}:${title}`)}`, title, confidence: 'low' }
  }

  return { key: 'general', title: 'General', confidence: 'low' }
}

function collectionRoot(nodes: ScannedElement[]): ParentNode {
  return nodes[0]?.element.getRootNode() as ParentNode ?? document
}

function radiogroupFor(el: Element): Element | null {
  return el.closest('[role="radiogroup"]')
}

function groupKeyForRadio(el: Element, ctx: KeyContext): string {
  const radiogroup = radiogroupFor(el)
  if (radiogroup) return `radiogroup:${formKey(radiogroup, ctx)}`
  const owner = el.closest('form')
  const scope = owner ? formKey(owner, ctx) : rootKey(el, ctx)
  const name = el.getAttribute('name') ?? el.getAttribute('aria-label')
  return name ? `radio:${scope}:${name}` : `radio-single:${formKey(el, ctx)}`
}

function groupKeyForCheckbox(el: Element, ctx: KeyContext): string {
  const name = el.getAttribute('name')
  if (name) {
    const owner = el.closest('form')
    const scope = owner ? formKey(owner, ctx) : rootKey(el, ctx)
    return `checkbox:${scope}:${name}`
  }
  const container = el.closest('fieldset,[role="group"]')
  if (container) {
    const label = firstLegend(container)
      ? getLabelText(firstLegend(container)!)
      : labelledByText(container, 'aria-labelledby') || container.getAttribute('aria-label') || ''
    if (label) return `checkbox:${formKey(container, ctx)}`
  }
  return `checkbox-single:${formKey(el, ctx)}`
}

function groupLabel(bucket: GroupBucket): { label: string; source: LabelSource } {
  const primary = bucket.members[0]!.element
  const fieldset = primary.closest('fieldset')
  const legend = fieldset ? firstLegend(fieldset) : null
  const legendText = legend ? getLabelText(legend) : ''
  if (legendText) return { label: legendText, source: 'label-wrap' }

  if (bucket.radiogroup) {
    const fromAria = bucket.radiogroup.getAttribute('aria-label')?.trim()
    if (fromAria) return { label: fromAria, source: 'aria-label' }
    const referenced = labelledByText(bucket.radiogroup, 'aria-labelledby')
    if (referenced) return { label: referenced, source: 'aria-labelledby' }
  }

  const name = primary.getAttribute('name')
  if (name) return { label: humanizeName(name), source: 'name' }
  const primaryMeta = computeLabelMeta(primary, 1)
  return { label: primaryMeta.label, source: primaryMeta.labelSource }
}

function optionLabels(bucket: GroupBucket): FieldOption[] {
  return bucket.members.map((member, index) => ({
    label: computeLabelMeta(member.element, index + 1).label,
    value: String(index),
    disabled: member.disabled,
  }))
}

export function isSensitive(el: Element, type: string, label: string): boolean {
  const autocompleteTokens = (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/u)
  const sensitiveAutocomplete = autocompleteTokens.some(
    (token) => SENSITIVE_AUTOCOMPLETE_TOKENS.has(token) || token.startsWith('cc-'),
  )
  const labels = Array.from((el as Element & { labels?: NodeListOf<HTMLLabelElement> }).labels ?? [])
    .map((node) => node.textContent ?? '')
    .join(' ')
  const identifiers = [
    el.getAttribute('name') ?? '',
    el.getAttribute('id') ?? '',
    el.getAttribute('aria-label') ?? '',
    labels,
    label,
  ].join(' ')
  return type === 'password' || sensitiveAutocomplete || SENSITIVE_IDENTIFIER_PATTERN.test(identifiers)
}

function buildField(
  bucket: GroupBucket,
  ordinal: number,
  sections: Map<Element, SectionInfo>,
  ctx: KeyContext,
): GroupedField {
  const primary = bucket.members[0]!.element
  const flags = bucket.members[0]!
  const meta = computeLabelMeta(primary, ordinal)
  const type = bucket.type
  // Option metadata is kept separate from control state; raw field contents
  // are reduced to booleans locally before any agent-context snapshot is made.
  const controlOptions = bucket.members.length === 1 ? getControlOptions(primary) : null
  const section = sections.get(primary) ?? { key: 'general', title: 'General', confidence: 'low' as Confidence }
  const form = primary.closest('form')
  const label = bucket.members.length > 1 ? groupLabel(bucket) : { label: meta.label, source: meta.labelSource }
  const sensitive = bucket.members.some((member) => isSensitive(member.element, type, label.label))

  return {
    id: `pending-${hashKey(bucket.key)}`,
    elements: bucket.members.map((member) => member.element),
    groupKey: bucket.members.length > 1 ? bucket.key : undefined,
    tagName: primary.tagName.toLowerCase(),
    kind: flags.kind,
    type,
    label: label.label,
    labelSource: label.source,
    labelConfidence: bucket.members.length > 1 ? 'high' : meta.labelConfidence,
    description: meta.description,
    requiredHint: meta.requiredHint,
    optionalHint: meta.optionalHint,
    placeholder: primary.getAttribute('placeholder') ?? undefined,
    name: primary.getAttribute('name') ?? undefined,
    required: bucket.members.some((member) => member.required) ||
      bucket.radiogroup?.getAttribute('aria-required') === 'true',
    disabled: flags.disabled,
    readOnly: flags.readOnly,
    visible: flags.visible,
    options: bucket.members.length > 1 ? optionLabels(bucket) : controlOptions?.options,
    optionsTruncated: bucket.members.length > 1 ? undefined : controlOptions?.optionsTruncated,
    sectionId: `section-${hashKey(section.key)}`,
    sectionTitle: section.title,
    parentTitle: section.parentTitle,
    formId: form ? `form-${hashKey(formKey(form, ctx))}` : undefined,
    isGroup: bucket.members.length > 1,
    sensitive,
  }
}

/** Turn raw scanned candidates into stable logical fields and ordered sections. */
export function groupFields(scanned: ScannedElement[]): GroupedSection[] {
  const listable = scanned.filter(isListable)
  if (listable.length === 0) return []

  const ctx: KeyContext = { keys: new WeakMap<Node, string>(), next: 0 }
  const formNumbers = new Map<Element, number>()
  let formCount = 0
  for (const field of listable) {
    const form = field.element.closest('form')
    if (form && !formNumbers.has(form)) {
      formCount += 1
      formNumbers.set(form, formCount)
    }
  }

  const headings = collectHeadings(collectionRoot(listable))
  const sections = new Map<Element, SectionInfo>()
  for (const field of listable) {
    sections.set(field.element, resolveSection(field.element, headings, ctx, formNumbers, false))
  }

  const generalCount = Array.from(sections.values()).filter((section) => section.key === 'general').length
  let forceHeadingFallback = false
  if (generalCount / listable.length > 0.8) {
    console.warn('[Sathi AI] over 80% of fields landed in General; trying heading-like fallback')
    forceHeadingFallback = true
    for (const field of listable) {
      sections.set(field.element, resolveSection(field.element, headings, ctx, formNumbers, forceHeadingFallback))
    }
  }

  const buckets = new Map<string, GroupBucket>()
  const add = (key: string, field: ScannedElement, type: string, radiogroup?: Element): void => {
    const existing = buckets.get(key)
    if (existing) existing.members.push(field)
    else buckets.set(key, { key, members: [field], type, radiogroup })
  }

  const checkboxKeyCounts = new Map<string, number>()
  for (const field of listable) {
    if (normalizeType(field.element) === 'checkbox') {
      const key = groupKeyForCheckbox(field.element, ctx)
      checkboxKeyCounts.set(key, (checkboxKeyCounts.get(key) ?? 0) + 1)
    }
  }

  const order = new Map<Element, number>()
  listable.forEach((field, index) => order.set(field.element, index))

  listable.forEach((field) => {
    const type = normalizeType(field.element)
    if (type === 'radio') {
      add(groupKeyForRadio(field.element, ctx), field, 'radio', radiogroupFor(field.element) ?? undefined)
      return
    }
    if (type === 'checkbox') {
      const key = groupKeyForCheckbox(field.element, ctx)
      if ((checkboxKeyCounts.get(key) ?? 0) > 1) {
        add(key, field, 'checkbox-group')
        return
      }
    }
    add(`single:${order.get(field.element)}`, field, type)
  })

  const orderedBuckets = Array.from(buckets.values()).sort((a, b) => {
    const firstA = Math.min(...a.members.map((member) => order.get(member.element) ?? Number.MAX_SAFE_INTEGER))
    const firstB = Math.min(...b.members.map((member) => order.get(member.element) ?? Number.MAX_SAFE_INTEGER))
    return firstA - firstB
  })

  let ordinal = 0
  const fields = orderedBuckets.map((bucket) => {
    ordinal += 1
    return buildField(bucket, ordinal, sections, ctx)
  })

  const sectionConfidence = new Map<string, Confidence>()
  for (const section of sections.values()) {
    sectionConfidence.set(`section-${hashKey(section.key)}`, section.confidence)
  }

  const result: GroupedSection[] = []
  for (const field of fields) {
    const last = result[result.length - 1]
    if (last && last.id === field.sectionId) {
      last.fields.push(field)
    } else {
      result.push({
        id: field.sectionId,
        title: field.sectionTitle,
        parentTitle: field.parentTitle,
        confidence: sectionConfidence.get(field.sectionId) ?? 'low',
        fields: [field],
      })
    }
  }
  return result
}
