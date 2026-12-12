import {
  DESCRIPTION_MAX_CHARS,
  LABEL_MAX_CHARS,
  NEARBY_TEXT_MAX_CHARS,
  OPTIONS_MAX_COUNT,
  OVERLAY_HOST_PREFIX,
} from '@shared/constants'
import type { Confidence, FieldOption, LabelSource } from '@shared/types'

/**
 * The resolution order is centralized here so Phase 2 can flip to the W3C
 * accname order (aria-labelledby > aria-label > native label) in one line.
 * Our product spec deliberately puts native labels first.
 */
export const LABEL_PRIORITY: readonly LabelSource[] = [
  'label-for',
  'label-wrap',
  'aria-labelledby',
  'aria-label',
  'placeholder',
  'name',
  'nearby',
  'none',
] as const

export interface LabelMeta {
  label: string
  labelSource: LabelSource
  labelConfidence: Confidence
  description?: string
  requiredHint?: boolean
  optionalHint?: boolean
}

export interface NearbyText {
  text: string
  confidence: 'low'
}

interface CleanedText {
  text: string
  requiredHint: boolean
  optionalHint: boolean
}

const TYPE_WORDS: Record<string, string> = {
  text: 'Text', search: 'Search', tel: 'Telephone', url: 'URL', email: 'Email',
  password: 'Password', number: 'Number', date: 'Date', time: 'Time',
  month: 'Month', week: 'Week', 'datetime-local': 'Date and time', range: 'Range',
  color: 'Color', file: 'File', select: 'Select', textarea: 'Text area',
  checkbox: 'Checkbox', radio: 'Radio', 'checkbox-group': 'Checkbox group',
}

/** Normalized, display-safe control type. Never reads a control's current value. */
export function normalizeType(el: Element): string {
  const tag = el.tagName.toLowerCase()
  if (tag === 'input') {
    const type = el.getAttribute('type')?.toLowerCase() ?? 'text'
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) return 'text'
    // React-select and similar kits render a text input with role=combobox (or
    // aria-haspopup) as the visible control for a custom dropdown.
    if (type === 'text' || type === 'search') {
      const role = el.getAttribute('role')
      if (role === 'combobox' || role === 'listbox') return 'combobox'
      const popup = el.getAttribute('aria-haspopup')
      if (popup === 'listbox' || popup === 'tree' || popup === 'true') return 'combobox'
    }
    return type
  }
  if (tag === 'select') return 'select'
  if (tag === 'textarea') return 'textarea'
  const role = el.getAttribute('role')
  if (role) return role
  const hasPopup = el.getAttribute('aria-haspopup')
  if (hasPopup === 'listbox' || hasPopup === 'tree' || hasPopup === 'true') return 'select'
  if (el.hasAttribute('contenteditable')) return 'textbox'
  return tag
}

function humanizedType(el: Element): string {
  const type = normalizeType(el)
  return TYPE_WORDS[type] || humanizeName(type) || 'Custom'
}

function cap(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function stripMarkers(raw: string): CleanedText {
  let text = raw.replace(/\s+/gu, ' ').trim()
  const result: CleanedText = { text: '', requiredHint: false, optionalHint: false }
  const leading = /^(?:\*+|\((?:required|mandatory|optional)\))[\s:]*/iu
  const trailing = /[\s:]*(?:\*+|\((?:required|mandatory|optional)\))$/iu

  let changed = true
  while (changed) {
    changed = false
    const first = text.match(leading)
    if (first) {
      if (/required|mandatory|^\*/iu.test(first[0])) result.requiredHint = true
      if (/optional/iu.test(first[0])) result.optionalHint = true
      text = text.slice(first[0].length).trim()
      changed = true
    }
    const last = text.match(trailing)
    if (last) {
      if (/required|mandatory|\*/iu.test(last[0])) result.requiredHint = true
      if (/optional/iu.test(last[0])) result.optionalHint = true
      text = text.slice(0, text.length - last[0].length).trim()
      changed = true
    }
  }
  result.text = text
  return result
}

function cleanString(raw: string | null | undefined): CleanedText {
  if (!raw) return { text: '', requiredHint: false, optionalHint: false }
  return stripMarkers(raw)
}

/** Humanize a field name without ASCII-only assumptions (Kannada/Hindi safe). */
export function humanizeName(raw: string): string {
  const bracketParts = Array.from(raw.matchAll(/\[([^\]]+)\]/gu), (match) => match[1] ?? '')
  const base = raw.replace(/\[[^\]]*\]/gu, ' ')
  const segments = bracketParts.length > 0 ? bracketParts : [base]
  const words: string[] = []

  for (const segment of segments) {
    const spaced = segment
      .replace(/[._\-\s]+/gu, ' ')
      .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
      .replace(/(\p{L})(\p{N})/gu, '$1 $2')
      .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    for (const word of spaced.match(/[\p{L}\p{N}]+/gu) ?? []) words.push(word.toLowerCase())
  }

  return words
    .map((word, index) =>
      index === 0 ? word.charAt(0).toLocaleUpperCase() + word.slice(1) : word,
    )
    .join(' ')
}

function findById(root: Node, id: string): Element | null {
  if (!('querySelectorAll' in root)) return null
  const elements = (root as Document | ShadowRoot | Element).querySelectorAll('[id]')
  for (const element of Array.from(elements)) {
    if (element.getAttribute('id') === id) return element
  }
  return null
}

function resolveIds(el: Element, value: string | null): Element[] {
  if (!value) return []
  const root = el.getRootNode()
  return value
    .split(/\s+/u)
    .filter(Boolean)
    .map((id) => findById(root, id))
    .filter((node): node is Element => node !== null)
}

function isDecorative(node: Element): boolean {
  return (
    node.getAttribute('aria-hidden') === 'true' ||
    /(?:^|\s)(?:icon|decor|spacer)(?:$|\s)/iu.test(node.className || '') ||
    node.id.startsWith(OVERLAY_HOST_PREFIX)
  )
}

/**
 * Text of a label-like node. Clones first so the live DOM (and every control
 * value) is untouched; controls, scripts, styles and aria-hidden nodes are
 * dropped from the clone. textContent is used because innerText is unreliable
 * on detached clones.
 */
export function getLabelText(node: Node): string {
  return cap(extractLabelText(node).text, LABEL_MAX_CHARS)
}

function extractLabelText(node: Node): CleanedText {
  if (node.nodeType === 3) return cleanString(node.textContent)
  if (node.nodeType !== 1) return cleanString(null)
  const element = node as Element
  if (isDecorative(element) || element.tagName === 'HEAD') return cleanString(null)

  const clone = element.cloneNode(true) as Element
  clone
    .querySelectorAll('input,select,textarea,button,script,style,[aria-hidden="true"],[inert]')
    .forEach((child) => child.remove())
  clone.querySelectorAll(`[id^="${OVERLAY_HOST_PREFIX}"]`).forEach((child) => child.remove())
  return cleanString(clone.textContent)
}

function isHeadingElement(element: Element): boolean {
  return /^h[1-6]$/.test(element.tagName.toLowerCase()) || element.getAttribute('role') === 'heading'
}

function textFromSibling(node: Node): string {
  if (node.nodeType === 3) return getLabelText(node)
  if (node.nodeType === 1 && !isDecorative(node as Element) && !isHeadingElement(node as Element)) {
    return getLabelText(node)
  }
  return ''
}

function shortEnough(text: string): boolean {
  return text.length > 0 && text.length <= NEARBY_TEXT_MAX_CHARS
}

/** Max three DOM hops; never returns long prose (probably instructions). */
export function findNearbyText(el: Element): NearbyText | null {
  const parent = el.parentElement
  if (parent) {
    let sibling = el.previousSibling
    let hops = 0
    while (sibling && hops < 3) {
      const text = textFromSibling(sibling)
      if (shortEnough(text)) return { text, confidence: 'low' }
      sibling = sibling.previousSibling
      hops += 1
    }

    let ancestorSibling = parent.previousElementSibling
    hops = 0
    while (ancestorSibling && hops < 3) {
      const text = isHeadingElement(ancestorSibling) ? '' : getLabelText(ancestorSibling)
      if (shortEnough(text)) return { text, confidence: 'low' }
      ancestorSibling = ancestorSibling.previousElementSibling
      hops += 1
    }
  }

  const cell = el.closest('th,td')
  if (cell) {
    let previous = cell.previousElementSibling
    let hops = 0
    while (previous && hops < 3) {
      const text = getLabelText(previous)
      if (shortEnough(text)) return { text, confidence: 'low' }
      previous = previous.previousElementSibling
      hops += 1
    }
  }

  const dd = el.closest('dd')
  if (dd) {
    let previous = dd.previousElementSibling
    let hops = 0
    while (previous && hops < 3) {
      const text = previous.tagName.toLowerCase() === 'dt' ? getLabelText(previous) : ''
      if (shortEnough(text)) return { text, confidence: 'low' }
      previous = previous.previousElementSibling
      hops += 1
    }
  }

  // Closest ancestor's first text-bearing child that precedes the control.
  let ancestor = el.parentElement
  let depth = 0
  while (ancestor && depth < 3) {
    for (const child of Array.from(ancestor.children)) {
      if (child === el || child.contains(el)) break
      const text = isHeadingElement(child) ? '' : getLabelText(child)
      if (shortEnough(text)) return { text, confidence: 'low' }
    }
    ancestor = ancestor.parentElement
    depth += 1
  }
  return null
}

export function getDescription(el: Element): string | undefined {
  const parts: string[] = []
  for (const node of resolveIds(el, el.getAttribute('aria-describedby'))) {
    const text = getLabelText(node)
    if (text) parts.push(text)
  }
  const next = el.nextElementSibling
  if (next && /help|hint|desc|error|note/iu.test(next.className || '')) {
    const text = getLabelText(next)
    if (text) parts.push(text)
  }
  const description = cap(Array.from(new Set(parts)).join(' ').trim(), DESCRIPTION_MAX_CHARS)
  return description || undefined
}

export interface SelectOptionsResult {
  options: FieldOption[]
  optionsTruncated: number
}

/** Option labels and option values only; no control values are ever touched. */
export function getOptions(select: HTMLSelectElement): SelectOptionsResult {
  const options: FieldOption[] = []
  const all = Array.from(select.options)
  const visible = all.slice(0, OPTIONS_MAX_COUNT)

  visible.forEach((option, index) => {
    const label = cap(getLabelText(option), LABEL_MAX_CHARS)
    const value = option.value
    options.push({
      label,
      value,
      disabled: option.disabled || Boolean(option.parentElement?.hasAttribute('disabled')),
      isPlaceholder: index === 0 && (value === '' || /^(?:select|choose|pick|please select)/iu.test(label)),
    })
  })

  return { options, optionsTruncated: Math.max(0, all.length - OPTIONS_MAX_COUNT) }
}

const OPTION_LIKE_SELECTOR =
  '[role="option"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="treeitem"]'

function optionsFromNodes(nodes: Element[]): SelectOptionsResult | null {
  if (nodes.length === 0) return null
  const visible = nodes.slice(0, OPTIONS_MAX_COUNT)
  return {
    options: visible.map((node, index) => {
      const label = cap(getLabelText(node), LABEL_MAX_CHARS)
      const value = node.getAttribute('data-value') ?? node.getAttribute('value') ?? label
      return {
        label,
        value,
        disabled: node.getAttribute('aria-disabled') === 'true' ||
          (node instanceof HTMLOptionElement && node.disabled),
        isPlaceholder: index === 0 && (value === '' || /^(?:select|choose|pick|please select)/iu.test(label)),
      }
    }),
    optionsTruncated: Math.max(0, nodes.length - OPTIONS_MAX_COUNT),
  }
}

/** The native select backing a custom dropdown, if it is still in the DOM. */
export function getBackingSelect(el: Element): HTMLSelectElement | null {
  const root = el.getRootNode()
  for (const attribute of ['aria-controls', 'aria-owns']) {
    for (const id of (el.getAttribute(attribute) ?? '').split(/\s+/u).filter(Boolean)) {
      const target = findById(root, id)
      if (target instanceof HTMLSelectElement) return target
    }
  }
  const own = el.querySelector('select')
  if (own instanceof HTMLSelectElement) return own
  const container = el.closest(
    'label,fieldset,td,[role="group"],[class*="field" i],[class*="form-group" i],[class*="control" i]',
  )
  const nearby = container?.querySelector('select')
  if (nearby instanceof HTMLSelectElement) return nearby
  const previous = el.previousElementSibling
  if (previous instanceof HTMLSelectElement) return previous
  return null
}

/**
 * Options for a native select, a role=combobox trigger, or a custom listbox.
 * Custom widgets either expose a role=option list (while open) or keep a hidden
 * native select as their data source; both are readable without touching values.
 */
export function getControlOptions(el: Element): SelectOptionsResult | null {
  if (el instanceof HTMLSelectElement) return getOptions(el)

  const root = el.getRootNode()
  for (const attribute of ['aria-controls', 'aria-owns']) {
    for (const id of (el.getAttribute(attribute) ?? '').split(/\s+/u).filter(Boolean)) {
      const target = findById(root, id)
      if (!target) continue
      const options = optionsFromNodes(Array.from(target.querySelectorAll(OPTION_LIKE_SELECTOR)))
      if (options) return options
    }
  }

  const ownOptions = optionsFromNodes(Array.from(el.querySelectorAll(OPTION_LIKE_SELECTOR)))
  if (ownOptions) return ownOptions

  const select = getBackingSelect(el)
  if (select) return getOptions(select)

  const container = el.closest(
    'label,fieldset,td,[role="group"],[class*="field" i],[class*="form-group" i],[class*="control" i]',
  )
  const popup = container?.querySelector('[role="listbox"],[role="tree"],[role="menu"]')
  return popup ? optionsFromNodes(Array.from(popup.querySelectorAll(OPTION_LIKE_SELECTOR))) : null
}

function labelsForControl(el: Element): Element[] {
  const root = el.getRootNode()
  if (!('querySelectorAll' in root)) return []
  const id = el.getAttribute('id')
  const own = (el as Element & { labels?: NodeListOf<HTMLLabelElement> }).labels
  if (own && own.length > 0 && id) {
    const fromLabels = Array.from(own).filter((label) => label.getAttribute('for') === id)
    if (fromLabels.length > 0) return fromLabels
  }
  const explicit = id
    ? Array.from((root as Document | ShadowRoot).querySelectorAll('label[for]')).filter(
        (label) => label.getAttribute('for') === id,
      )
    : []
  return explicit
}

interface ResolvedLabel {
  text: string
  requiredHint: boolean
  optionalHint: boolean
}

function resolveBySource(el: Element, source: LabelSource): ResolvedLabel | null {
  switch (source) {
    case 'label-for': {
      const texts = labelsForControl(el)
        .map((label) => extractLabelText(label))
        .filter((entry) => entry.text.length > 0)
      if (texts.length === 0) return null
      return {
        text: texts.map((entry) => entry.text).join(' '),
        requiredHint: texts.some((entry) => entry.requiredHint),
        optionalHint: texts.some((entry) => entry.optionalHint),
      }
    }
    case 'label-wrap': {
      let ancestor = el.parentElement
      while (ancestor) {
        if (ancestor.tagName === 'LABEL') {
          const entry = extractLabelText(ancestor)
          if (entry.text) return entry
        }
        ancestor = ancestor.parentElement
      }
      return null
    }
    case 'aria-labelledby': {
      const texts = resolveIds(el, el.getAttribute('aria-labelledby'))
        .map((node) => extractLabelText(node))
        .filter((entry) => entry.text.length > 0)
      if (texts.length === 0) return null
      return {
        text: texts.map((entry) => entry.text).join(' '),
        requiredHint: texts.some((entry) => entry.requiredHint),
        optionalHint: texts.some((entry) => entry.optionalHint),
      }
    }
    case 'aria-label':
      return cleanString(el.getAttribute('aria-label'))
    case 'placeholder':
      return cleanString(el.getAttribute('placeholder'))
    case 'name': {
      const name = el.getAttribute('name')
      const text = name ? humanizeName(name) : ''
      return text ? { text, requiredHint: false, optionalHint: false } : null
    }
    case 'nearby': {
      const nearby = findNearbyText(el)
      return nearby ? { text: nearby.text, requiredHint: false, optionalHint: false } : null
    }
    case 'none':
      return null
  }
}

/** Compute the winning label and supplementary metadata for one control. */
export function computeLabelMeta(el: Element, ordinal: number): LabelMeta {
  const description = getDescription(el)

  for (const source of LABEL_PRIORITY) {
    const resolved = resolveBySource(el, source)
    if (!resolved || !resolved.text) continue
    return {
      label: cap(resolved.text, LABEL_MAX_CHARS),
      labelSource: source,
      labelConfidence: source === 'nearby' || source === 'name' || source === 'none' ? 'low' : 'high',
      description,
      requiredHint: resolved.requiredHint || undefined,
      optionalHint: resolved.optionalHint || undefined,
    }
  }

  return {
    label: `${humanizedType(el)} field ${ordinal}`,
    labelSource: 'none',
    labelConfidence: 'low',
    description,
  }
}
