import type { FillApplicationResult } from '@shared/messages'
import { computeLabelMeta, getBackingSelect, getLabelText, normalizeType } from './labels'
import { isSensitive } from './grouping'
import { references } from './references'
import { getVisualTarget } from './scanner'

export interface FillInstruction {
  fieldId: string
  answer: string
}

const OPTION_LIKE_SELECTOR =
  '[role="option"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="treeitem"]'
const TEXT_INPUT_TYPES = new Set([
  'text', 'email', 'tel', 'url', 'search', 'number',
  'date', 'time', 'month', 'week', 'datetime-local',
])
const TRUTHY_PATTERN = /^(?:true|yes|y|1|on|checked|selected)$/iu

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s\u00a0]+/gu, ' ')
    .replace(/[.,;:!?]+$/u, '')
    .trim()
}

function splitAnswers(answer: string): string[] {
  return answer.split(/\s*[,;]\s*/u).map(normalize).filter(Boolean)
}

function dispatch(element: Element, type: 'input' | 'change'): void {
  element.dispatchEvent(new Event(type, { bubbles: true, composed: true }))
}

function labelForMember(element: Element, index: number): string {
  return computeLabelMeta(element, index + 1).label
}

function matchesWanted(label: string, wanted: string[]): boolean {
  const normalized = normalize(label)
  if (!normalized) return false
  return wanted.some((entry) =>
    normalized === entry || normalized.includes(entry) || entry.includes(normalized),
  )
}

/** Find a native <option> by its visible label first, then by its value. */
function matchOption(options: HTMLOptionElement[], answer: string): HTMLOptionElement | null {
  const wanted = normalize(answer)
  if (!wanted) return null
  return options.find((option) => normalize(getLabelText(option)) === wanted) ??
    options.find((option) => normalize(option.value) === wanted) ??
    options.find((option) => normalize(getLabelText(option)).includes(wanted)) ??
    null
}

function applySelect(select: HTMLSelectElement, answer: string): boolean {
  const option = matchOption(Array.from(select.options), answer)
  if (!option) return false
  select.selectedIndex = option.index
  dispatch(select, 'input')
  dispatch(select, 'change')
  return true
}

/** Write through the native setter so React/Preact value trackers notice. */
function applyTextControl(
  control: HTMLInputElement | HTMLTextAreaElement,
  answer: string,
): boolean {
  if (control.disabled || control.readOnly) return false
  if (control instanceof HTMLInputElement) {
    const type = normalizeType(control)
    if (!TEXT_INPUT_TYPES.has(type)) return false
  }
  const prototype = control instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (!setter) return false
  setter.call(control, answer)
  dispatch(control, 'input')
  dispatch(control, 'change')
  return true
}

function applyContentEditable(element: HTMLElement, answer: string): boolean {
  element.textContent = answer
  dispatch(element, 'input')
  dispatch(element, 'change')
  return true
}

function checkableState(element: Element): boolean | null {
  if (element instanceof HTMLInputElement) {
    if (element.type !== 'checkbox' && element.type !== 'radio') return null
    return element.checked
  }
  if (
    element.getAttribute('role') === 'checkbox' ||
    element.getAttribute('role') === 'radio' ||
    element.getAttribute('role') === 'switch'
  ) {
    return element.getAttribute('aria-checked') === 'true'
  }
  return null
}

function setChecked(element: Element, checked: boolean): boolean {
  const current = checkableState(element)
  if (current === null) return false
  if (current !== checked) (element as HTMLElement).click()
  return true
}

/** Radio/checkbox groups: check every member whose visible label matches. */
function applyGroup(members: Element[], answer: string): boolean {
  const wanted = splitAnswers(answer)
  if (wanted.length === 0) return false
  let applied = false
  members.forEach((member, index) => {
    if (!matchesWanted(labelForMember(member, index), wanted)) return
    if (setChecked(member, true)) applied = true
  })
  return applied
}

function applySingleCheckbox(element: Element, answer: string): boolean {
  const normalized = normalize(answer)
  const wanted = TRUTHY_PATTERN.test(normalized)
    ? true
    : /^(?:false|no|n|0|off|unchecked)$/iu.test(normalized)
      ? false
      : matchesWanted(labelForMember(element, 1), [normalized])
  return setChecked(element, wanted)
}

function findCustomOptions(element: Element): Element[] {
  const root = element.getRootNode()
  const ids = (element.getAttribute('aria-controls') ?? element.getAttribute('aria-owns') ?? '')
    .split(/\s+/u)
    .filter(Boolean)
  const containers: ParentNode[] = []
  for (const id of ids) {
    if (!('querySelectorAll' in root)) break
    for (const node of Array.from((root as Document | ShadowRoot).querySelectorAll('[id]'))) {
      if (node.getAttribute('id') === id) containers.push(node)
    }
  }
  const own = element.querySelectorAll(OPTION_LIKE_SELECTOR)
  // React-select and similar kits portal the menu to <body> and only add
  // aria-controls after it opens, so also look at visible popup roots.
  const popups = 'querySelectorAll' in root
    ? Array.from((root as Document | ShadowRoot).querySelectorAll(
        '[role="listbox"],[role="tree"],[role="menu"]',
      ))
    : []
  return [
    ...containers.flatMap((container) => Array.from(container.querySelectorAll(OPTION_LIKE_SELECTOR))),
    ...Array.from(own),
    ...popups.flatMap((popup) => Array.from(popup.querySelectorAll(OPTION_LIKE_SELECTOR))),
  ]
}

function matchCustomOption(options: Element[], answer: string): Element | null {
  const wanted = normalize(answer)
  if (!wanted) return null
  const label = (node: Element): string => normalize(getLabelText(node))
  const value = (node: Element): string => normalize(node.getAttribute('data-value') ?? '')
  return options.find((node) => label(node) === wanted || value(node) === wanted) ??
    options.find((node) => label(node).includes(wanted)) ??
    null
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function pressMouse(target: Element, types: string[]): void {
  for (const type of types) {
    target.dispatchEvent(new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
    }))
  }
}

async function waitForOptions(element: Element, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout
  for (;;) {
    if (findCustomOptions(element).length > 0) return true
    if (Date.now() >= deadline) return false
    await delay(50)
  }
}

/** Open a closed custom dropdown just long enough to read its option nodes. */
async function openDropdown(element: Element): Promise<boolean> {
  const target = getVisualTarget(element)
  try {
    (element as HTMLElement).focus?.()
  } catch {
    // Some custom widgets are not focusable.
  }
  pressMouse(target, ['pointerdown', 'mousedown', 'mouseup'])
  if (await waitForOptions(element, 400)) return true
  pressMouse(target, ['click'])
  return waitForOptions(element, 400)
}

async function waitForMatchingOption(
  element: Element,
  answer: string,
  timeout: number,
): Promise<Element | null> {
  const deadline = Date.now() + timeout
  for (;;) {
    const option = matchCustomOption(findCustomOptions(element), answer)
    if (option) return option
    if (Date.now() >= deadline) return null
    await delay(50)
  }
}

function closeDropdown(element: Element): void {
  const target = getVisualTarget(element)
  target.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  }))
}

/**
 * Custom dropdowns either keep a hidden native select, expose option nodes, or
 * render the menu only after an interaction. In the last case we open the menu
 * during fill (after explicit approval), click the matching label, and close it
 * again. A text autocomplete that is not read-only falls back to typing.
 */
async function applyCustomSelect(element: Element, answer: string): Promise<boolean> {
  const backing = getBackingSelect(element)
  if (backing && applySelect(backing, answer)) return true

  let option = matchCustomOption(findCustomOptions(element), answer)
  if (!option) {
    await openDropdown(element)
    option = await waitForMatchingOption(element, answer, 700)
  }
  if (option) {
    ;(option as HTMLElement).click()
    dispatch(element, 'input')
    dispatch(element, 'change')
    return true
  }

  closeDropdown(element)
  const autocomplete = element instanceof HTMLInputElement &&
    element.getAttribute('aria-autocomplete') !== null &&
    element.getAttribute('aria-readonly') !== 'true'
  if (autocomplete) return applyTextControl(element, answer)
  return false
}

async function applyOne(fieldId: string, answer: string): Promise<boolean> {
  const resolved = references.resolve(fieldId)
  if (!resolved) return false

  const { primary, members } = resolved
  const type = normalizeType(primary)
  if (members.some((member, index) => isSensitive(member, normalizeType(member), labelForMember(member, index + 1)))) {
    return false
  }
  if (type === 'file' || type === 'password') return false
  if (members.some((member) => member.hasAttribute('disabled'))) return false

  if (members.length > 1) return applyGroup(members, answer)

  if (primary instanceof HTMLSelectElement) return applySelect(primary, answer)
  if (primary instanceof HTMLTextAreaElement) return applyTextControl(primary, answer)
  if (primary instanceof HTMLInputElement) {
    if (primary.type === 'checkbox') return applySingleCheckbox(primary, answer)
    if (primary.type === 'radio') return setChecked(primary, true)
    const isDropdown = type === 'combobox' || primary.hasAttribute('aria-haspopup')
    if (isDropdown) return applyCustomSelect(primary, answer)
    return applyTextControl(primary, answer)
  }
  if (
    type === 'select' ||
    type === 'combobox' ||
    type === 'listbox' ||
    primary.hasAttribute('aria-haspopup')
  ) {
    return applyCustomSelect(primary, answer)
  }
  if (primary.hasAttribute('contenteditable') || type === 'textbox') {
    return applyContentEditable(primary as HTMLElement, answer)
  }
  if (setChecked(primary, true)) return true
  return false
}

/**
 * Apply user-approved values to the live page. Values only travel
 * panel -> content script after explicit approval; nothing is read back.
 * Custom dropdowns are handled one at a time so only one menu is open.
 */
export async function applyFill(instructions: FillInstruction[]): Promise<FillApplicationResult> {
  const applied: string[] = []
  const skipped: string[] = []
  const seen = new Set<string>()
  for (const instruction of instructions) {
    if (seen.has(instruction.fieldId)) continue
    seen.add(instruction.fieldId)
    let ok = false
    try {
      ok = await applyOne(instruction.fieldId, instruction.answer)
    } catch {
      ok = false
    }
    if (ok) applied.push(instruction.fieldId)
    else skipped.push(instruction.fieldId)
  }
  return { applied, skipped }
}
