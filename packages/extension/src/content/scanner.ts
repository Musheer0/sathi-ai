import type { ElementKind } from '@shared/types'
import {
  CANDIDATE_SELECTOR,
  NATIVE_CANDIDATE_SELECTOR,
  OVERLAY_HOST_PREFIX,
} from '@shared/constants'

export interface ScannedElement {
  element: Element
  kind: ElementKind
  visible: boolean
  disabled: boolean
  readOnly: boolean
  required: boolean
  /** The box that should be highlighted: the element, or a visible label for styled-hidden inputs. */
  visualTarget: Element
}

type ScanRoot = Document | ShadowRoot

function isElement(node: Node): node is Element {
  return node.nodeType === 1
}

function isNativeControl(el: Element): boolean {
  return el.matches(NATIVE_CANDIDATE_SELECTOR)
}

function isOverlayHost(el: Element): boolean {
  return el.id.startsWith(OVERLAY_HOST_PREFIX)
}

function isInsideOverlay(el: Element): boolean {
  const root = el.getRootNode()
  if (root instanceof ShadowRoot && isOverlayHost(root.host)) return true
  return el.closest(`[id^="${OVERLAY_HOST_PREFIX}"]`) !== null
}

/*
 * De-duplication rule: a custom (role/contenteditable) candidate is dropped when
 *  - an ancestor is a native control (the native control is the canonical field), or
 *  - it wraps/contains a native control (e.g. div[role=combobox] > input), or
 *  - an ancestor is itself another custom candidate (outermost wins).
 * Native controls are never dropped by this rule.
 */
function isRedundantCustom(el: Element): boolean {
  if (isNativeControl(el)) return false
  if (el.closest(NATIVE_CANDIDATE_SELECTOR)) return true
  const wrapped = Array.from(el.querySelectorAll(NATIVE_CANDIDATE_SELECTOR))
  // A hidden native select behind a custom dropdown must not swallow the visible trigger.
  if (wrapped.some((native) => !styleHidesControl(native))) return true
  let parent = el.parentElement
  while (parent) {
    if (!isNativeControl(parent) && parent.matches(CANDIDATE_SELECTOR)) return true
    parent = parent.parentElement
  }
  return false
}

/** Walk ancestors, crossing out of an open shadow root through its host once. */
function ancestorChain(el: Element): Element[] {
  const chain: Element[] = []
  let current: Element | null = el
  let crossedShadow = false
  while (current) {
    chain.push(current)
    const root = current.getRootNode()
    if (!current.parentElement && !crossedShadow && root instanceof ShadowRoot && root.host) {
      crossedShadow = true
      current = root.host
    } else {
      current = current.parentElement
    }
  }
  return chain
}

function hasStructuralHiddenAncestor(el: Element): boolean {
  return ancestorChain(el).some(
    (node) =>
      node.hasAttribute('hidden') ||
      node.hasAttribute('inert') ||
      node.getAttribute('aria-hidden') === 'true',
  )
}

function styleVisibleByCss(el: Element): boolean {
  for (const node of ancestorChain(el)) {
    const style = getComputedStyle(node)
    if (style.display === 'none') return false
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return false
    if (Number(style.opacity) === 0) return false
  }
  return true
}

function hasNonEmptyBox(el: Element): boolean {
  const rect = el.getBoundingClientRect()
  return rect.width > 0 || rect.height > 0
}

/** Own-style hiding used by both real controls and their custom replacements. */function styleHidesControl(el: Element): boolean {
  const style = getComputedStyle(el)
  const clip = `${style.clipPath || ''} ${style.clip || ''}`
  return (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse' ||
    Number(style.opacity) === 0 ||
    /inset\s*\(|rect\s*\(\s*0(px)?\s*,/i.test(clip) ||
    parseFloat(style.width) <= 1 ||
    parseFloat(style.height) <= 1 ||
    Number.parseFloat(style.left) <= -999 ||
    Number.parseFloat(style.top) <= -999
  )
}

function isStyledHiddenControl(el: Element): boolean {
  const type = el.getAttribute('type')?.toLowerCase() ?? ''
  const controlLike =
    el.matches('input,select,textarea') ||
    el.matches('[role="checkbox"],[role="radio"],[role="switch"],[contenteditable]')
  if (!controlLike) return false

  const semantic = ['checkbox', 'radio', 'file'].includes(type) ||
    el.matches('[role="checkbox"],[role="radio"],[role="switch"]')
  if (!semantic) return false

  return styleHidesControl(el)
}

/** True for a widget that opens a list/tree of choices (native select excluded). */
function isCustomDropdown(el: Element): boolean {
  if (el.matches('select')) return false
  const popup = el.getAttribute('aria-haspopup')
  return el.getAttribute('role') === 'combobox' ||
    popup === 'listbox' ||
    popup === 'tree' ||
    popup === 'true'
}

/**
 * The rendered box around a visually hidden custom dropdown. React-select and
 * similar kits draw the control in a wrapper while keeping a 0-opacity input.
 */
function visibleShellFor(el: Element): Element | null {
  let current = el.parentElement
  let depth = 0
  while (current && depth < 5) {
    if (styleVisibleByCss(current) && hasUsableBox(current)) return current
    current = current.parentElement
    depth += 1
  }
  current = el.parentElement
  depth = 0
  while (current && depth < 5) {
    if (styleVisibleByCss(current) && hasNonEmptyBox(current)) return current
    current = current.parentElement
    depth += 1
  }
  return null
}

function hasUsableBox(el: Element): boolean {
  const rect = el.getBoundingClientRect()
  return rect.width >= 8 && rect.height >= 8
}

/**
 * Controls that UI kits commonly hide behind a custom widget: a native select
 * replaced by a styled dropdown, or a file input replaced by an upload button.
 */
function isProxyHiddenControl(el: Element): boolean {
  return el.matches('select') || el.matches('input[type="file"]')
}

/** True when every ancestor is rendered; the control itself may be visually hidden. */
function ancestorsRendered(el: Element): boolean {
  let ancestor = el.parentElement
  while (ancestor) {
    const style = getComputedStyle(ancestor)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      Number(style.opacity) === 0
    ) {
      return false
    }
    ancestor = ancestor.parentElement
  }
  return true
}

const CUSTOM_TRIGGER_SELECTOR =
  '[role="combobox"],[aria-haspopup="listbox"],[aria-haspopup="tree"],[aria-haspopup="true"]'

/** The visible custom dropdown that proxies a hidden native select, if any. */
function visibleCustomTrigger(el: Element): Element | null {
  const container = el.closest(
    'label,fieldset,td,[role="group"],[class*="field" i],[class*="form-group" i],[class*="control" i]',
  ) ?? el.parentElement
  if (!container) return null
  const selector = el.matches('input[type="file"]')
    ? `${CUSTOM_TRIGGER_SELECTOR},button,[role="button"]`
    : CUSTOM_TRIGGER_SELECTOR
  for (const trigger of Array.from(container.querySelectorAll(selector))) {
    if (trigger === el || trigger.contains(el) || el.contains(trigger)) continue
    if (isVisible(trigger)) return trigger
  }
  return null
}

function labelsFor(el: Element): Element[] {
  const own = (el as Element & { labels?: NodeListOf<HTMLLabelElement> }).labels
  if (own && own.length > 0) return Array.from(own)
  const chain = ancestorChain(el)
  const wrapping = chain.find((node) => node.tagName === 'LABEL')
  return wrapping ? [wrapping] : []
}

function isLabelVisible(label: Element): boolean {
  if (!styleVisibleByCss(label) || !hasNonEmptyBox(label)) return false
  if (typeof label.checkVisibility === 'function') {
    return label.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  }
  return true
}

function visibleLabelFor(el: Element): Element | null {
  return labelsFor(el).find((label) => isLabelVisible(label)) ?? null
}

/** Returns the visible label box for a styled-hidden control, else the element itself. */
export function getVisualTarget(el: Element): Element {
  // Custom widgets proxying a hidden select/file input come first: the visible
  // trigger is a better highlight target than the label beside it.
  if (isProxyHiddenControl(el) && styleHidesControl(el)) {
    return visibleCustomTrigger(el) ?? visibleLabelFor(el) ?? el
  }
  // React-select style widgets keep a 0-opacity combobox input; point at the
  // rendered control wrapper instead.
  if (isCustomDropdown(el) && styleHidesControl(el)) {
    return visibleShellFor(el) ?? visibleLabelFor(el) ?? el
  }
  if (isStyledHiddenControl(el)) {
    const label = visibleLabelFor(el)
    if (label) return label
  }
  return el
}

export function isVisible(el: Element): boolean {
  if (isInsideOverlay(el)) return false
  if (hasStructuralHiddenAncestor(el)) return false

  // A visually hidden native control paired with a visible label is still a field.
  if (isStyledHiddenControl(el) && visibleLabelFor(el)) return true

  // A hidden native select/file input replaced by a custom widget is still a field.
  if (isProxyHiddenControl(el) && styleHidesControl(el)) {
    if (!ancestorsRendered(el)) return false
    const trigger = visibleCustomTrigger(el)
    // The visible custom dropdown is the canonical field for a hidden select;
    // a hidden file input has no candidate replacement, so it stays listable.
    if (el.matches('select') && trigger) return false
    return visibleLabelFor(el) !== null || trigger !== null
  }

  // A visually hidden custom dropdown (React-select style) is still a field
  // when its rendered wrapper or label is visible.
  if (isCustomDropdown(el) && styleHidesControl(el)) {
    if (!ancestorsRendered(el)) return false
    return visibleShellFor(el) !== null || visibleLabelFor(el) !== null
  }

  const cssVisible = typeof el.checkVisibility === 'function'
    ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    : styleVisibleByCss(el)

  return cssVisible && hasNonEmptyBox(el)
}

function booleanAttribute(el: Element, name: string): boolean {
  return el.hasAttribute(name) || Boolean((el as unknown as Record<string, unknown>)[name])
}

export function isListable(field: ScannedElement): boolean {
  return field.visible && !field.disabled
}

/**
 * Find every candidate in one root, then recurse into every OPEN shadow root.
 * Closed shadow roots and iframes are out of scope for Phase 1; we never read
 * `element.shadowRoot` of a closed root (it is null) and never cross frames.
 * Future enhancement: chrome.dom.openOrClosedShadowRoot for closed roots.
 */
export function scanElements(root: ScanRoot = document): ScannedElement[] {
  const result: ScannedElement[] = []
  const visited = new Set<ScanRoot>()

  const walk = (current: ScanRoot): void => {
    if (visited.has(current)) return
    visited.add(current)

    // Exactly one query per root. We query all elements so that shadow hosts
    // (which are not themselves candidates) are visited in document order too;
    // candidate matching is then a pure `matches()` filter.
    const elements = Array.from(current.querySelectorAll('*')).filter(isElement)

    for (const el of elements) {
      if (isInsideOverlay(el)) continue
      if (el.matches(CANDIDATE_SELECTOR) && !isRedundantCustom(el)) {
        result.push({
          element: el,
          kind: isNativeControl(el) ? 'native' : 'custom',
          visible: isVisible(el),
          disabled: booleanAttribute(el, 'disabled') || el.getAttribute('aria-disabled') === 'true',
          readOnly:
            booleanAttribute(el, 'readOnly') ||
            el.hasAttribute('readonly') ||
            (el.getAttribute('aria-readonly') === 'true' && !isCustomDropdown(el)) ||
            el.getAttribute('contenteditable') === 'false',
          required: booleanAttribute(el, 'required') || el.getAttribute('aria-required') === 'true',
          visualTarget: getVisualTarget(el),
        })
      }
      // Shadow content is rendered at the host's position, so recurse here to
      // keep the flat-tree (document) order of the result.
      if (el.shadowRoot) walk(el.shadowRoot)
    }
  }

  walk(root)
  return result
}
