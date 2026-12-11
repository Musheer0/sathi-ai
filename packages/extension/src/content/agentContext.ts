import {
  type AgentContext,
  type AgentField,
  type PageContext,
  type SnapshotForAgent,
  type UserState,
} from '@sathi/shared'
import { redactUntrustedText } from '@sathi/shared/serialize'
import type { FormField, PageSnapshot } from '@shared/types'
import { highlightManager } from './highlight'
import { isVisible } from './scanner'
import { references } from './references'
import { getHoveredField } from './pageHover'

export const INCLUDE_FILLED_STATE = true
const MAX_INSTRUCTIONS = 3000
const MAX_CONTEXT_ITEMS = 40
const HELP_PATTERN = /help|hint|instruction|note|alert|info|notice|guideline/i
const STEP_PATTERN = /\b(?:step|page)\s+\d{1,2}\s+(?:of|\/)\s+\d{1,2}\b/i
const EDITABLE_TEXT_SELECTOR =
  '[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="listbox"],[role="searchbox"],[role="spinbutton"]'

function isEditable(element: Element): boolean {
  return element.closest(EDITABLE_TEXT_SELECTOR) !== null
}

function visibleText(element: Element, maxLength: number): string {
  if (!isVisible(element) || isEditable(element)) return ''
  const clone = element.cloneNode(true) as Element
  clone.querySelectorAll(
    `input,textarea,select,script,style,${EDITABLE_TEXT_SELECTOR},[aria-hidden="true"],[hidden]`,
  ).forEach((child) => child.remove())
  const clean = redactUntrustedText((clone.textContent ?? '').replace(/\s+/gu, ' ').trim())
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean
}

function addUnique(items: string[], text: string, maxCount: number): void {
  const normalized = text.replace(/\s+/gu, ' ').trim()
  if (!normalized || items.length >= maxCount) return
  if (!items.some((item) => item.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
    items.push(normalized)
  }
}

export function getPageContext(): PageContext {
  const headings: string[] = []
  for (const element of Array.from(document.querySelectorAll('h1,h2,h3'))) {
    addUnique(headings, visibleText(element, 300), MAX_CONTEXT_ITEMS)
  }

  const instructions: string[] = []
  let instructionChars = 0
  const addInstruction = (element: Element): void => {
    const text = visibleText(element, 300)
    if (!text || instructions.length >= MAX_CONTEXT_ITEMS) return
    if (instructions.some((item) => item.toLocaleLowerCase() === text.toLocaleLowerCase())) return
    const remaining = MAX_INSTRUCTIONS - instructionChars
    if (remaining <= 0) return
    const trimmed = text.length > remaining ? `${text.slice(0, Math.max(0, remaining - 1))}…` : text
    if (!trimmed) return
    instructions.push(trimmed)
    instructionChars += trimmed.length
  }

  for (const element of Array.from(document.querySelectorAll('[class],[role]'))) {
    const className = element.getAttribute('class') ?? ''
    const role = element.getAttribute('role') ?? ''
    if (HELP_PATTERN.test(className) || HELP_PATTERN.test(role)) addInstruction(element)
  }
  for (const element of Array.from(document.querySelectorAll(
    'p,li,article,dialog,[role="dialog"],[role="alert"],[role="status"],[class*="modal" i],[class*="card" i]',
  ))) {
    addInstruction(element)
  }
  for (const paragraph of Array.from(document.querySelectorAll('p'))) {
    const text = visibleText(paragraph, 301)
    if (text.length >= 20 && text.length <= 300) addInstruction(paragraph)
  }

  const buttons: string[] = []
  for (const element of Array.from(document.querySelectorAll(
    'button,a,[role="button"],[role="link"],input[type="submit"],input[type="button"],[onclick]',
  ))) {
    const labelFallback = [
      element.getAttribute('aria-label'),
      element.getAttribute('title'),
      element.matches('input[type="submit"],input[type="button"]')
        ? element.getAttribute('value')
        : null,
    ].find((value) => value?.trim())
    const text = visibleText(element, 200) || redactUntrustedText(labelFallback ?? '').trim()
    addUnique(buttons, text, MAX_CONTEXT_ITEMS)
  }

  let stepIndicator: string | undefined
  for (const element of Array.from(document.querySelectorAll('[aria-current="step"],[class*="step" i],[id*="step" i]'))) {
    const text = visibleText(element, 200)
    if (text && (element.getAttribute('aria-current') === 'step' || STEP_PATTERN.test(text))) {
      stepIndicator = text
      break
    }
  }

  const language = redactUntrustedText(document.documentElement.lang).trim().slice(0, 35)
  return {
    headings,
    instructions,
    buttons,
    ...(stepIndicator ? { stepIndicator } : {}),
    ...(language ? { language } : {}),
  }
}

function isInvalid(element: Element): boolean {
  try {
    return element.matches(':user-invalid')
  } catch {
    return element.getAttribute('aria-invalid') === 'true'
  }
}

function hasValue(element: Element): boolean {
  const role = element.getAttribute('role')
  if (role === 'radio' || role === 'checkbox' || role === 'switch') {
    return element.getAttribute('aria-checked') === 'true'
  }
  if (role === 'combobox' || role === 'listbox') {
    return element.querySelector('[aria-selected="true"]') !== null
  }
  if (element instanceof HTMLInputElement) {
    if (element.type === 'checkbox' || element.type === 'radio') return element.checked
    if (element.type === 'file') return (element.files?.length ?? 0) > 0
    return element.value.length > 0
  }
  if (element instanceof HTMLTextAreaElement) return element.value.length > 0
  if (element instanceof HTMLSelectElement) return element.selectedIndex > 0 || element.value.length > 0
  if (element.hasAttribute('contenteditable') || role === 'textbox') {
    return (element.textContent ?? '').trim().length > 0
  }
  return false
}

function safeText(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const sanitized = redactUntrustedText(value).replace(/\s+/gu, ' ').trim()
  return sanitized || undefined
}

function publicField(field: FormField): AgentField {
  const label = safeText(field.label) ?? 'Unlabeled field'
  const kind = field.type === 'radio'
    ? 'radio-group'
    : field.type === 'checkbox-group'
      ? 'checkbox-group'
      : field.type
  const permittedKind = [
    'text', 'email', 'tel', 'number', 'date', 'time', 'select', 'textarea',
    'radio-group', 'checkbox', 'checkbox-group', 'file', 'password', 'range', 'color',
  ].includes(kind) ? kind as AgentField['kind'] : 'custom'
  const base = {
    ref: field.id,
    label,
    kind: permittedKind,
    sensitive: Boolean(field.sensitive),
  }
  if (field.sensitive) return { ...base, sensitive: true }

  const resolved = references.resolve(field.id)
  const members = resolved?.members ?? []
  const options = field.options?.slice(0, 40).map((option) => safeText(option.label) ?? '')
  const omittedOptions = Math.max(0, (field.options?.length ?? 0) - 40)
  const valueState = INCLUDE_FILLED_STATE && members.length > 0
    ? members.some((member) => hasValue(member))
    : undefined
  const invalidState = members.some((member) => isInvalid(member))

  return {
    ...base,
    sensitive: false,
    labelSource: field.labelSource,
    required: field.required,
    disabled: field.disabled,
    readOnly: field.readOnly,
    ...(valueState !== undefined ? { filled: valueState } : {}),
    ...(members.length > 0 ? { invalid: invalidState } : {}),
    ...(safeText(field.description) ? { description: safeText(field.description) } : {}),
    ...(options ? {
      options,
      ...((field.optionsTruncated ?? 0) + omittedOptions > 0
        ? { optionsTruncated: (field.optionsTruncated ?? 0) + omittedOptions }
        : {}),
    } : {}),
    ...(safeText(field.placeholder) ? { placeholder: safeText(field.placeholder) } : {}),
  }
}

export function getAgentSnapshot(snapshot: PageSnapshot): SnapshotForAgent {
  const url = new URL(snapshot.url)
  const sections = snapshot.sections.map((section) => ({
    id: section.id,
    title: safeText(section.title) ?? 'Section',
    ...(safeText(section.parentTitle) ? { parentTitle: safeText(section.parentTitle) } : {}),
    fields: section.fields.map(publicField),
  }))
  const fields = sections.flatMap((section) => section.fields)
  return {
    url: `${url.origin}${url.pathname}`,
    hostname: snapshot.hostname,
    title: safeText(snapshot.title) ?? '',
    capturedAt: snapshot.capturedAt,
    sections,
    totals: {
      fields: fields.length,
      required: fields.filter((field) => !field.sensitive && field.required).length,
      invalid: fields.filter((field) => !field.sensitive && field.invalid).length,
    },
  }
}

export function getUserState(): UserState {
  const focused = document.activeElement ? references.idForElement(document.activeElement) : null
  const { hoveredRef: panelHoveredRef, pinnedRef } = highlightManager.getInteractionRefs()
  const hoveredRef = panelHoveredRef ?? getHoveredField()
  return {
    ...(focused ? { focusedRef: focused } : {}),
    ...(hoveredRef ? { hoveredRef } : {}),
    ...(pinnedRef ? { pinnedRef } : {}),
  }
}

export function getAgentContext(snapshot: PageSnapshot): AgentContext {
  const context = {
    snapshot: getAgentSnapshot(snapshot),
    pageContext: getPageContext(),
    userState: getUserState(),
  }
  return context
}
