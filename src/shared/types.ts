/** Serializable metadata only. No DOM nodes, no field values, no raw HTML. */

export type LabelSource =
  | 'label-for'
  | 'label-wrap'
  | 'aria-labelledby'
  | 'aria-label'
  | 'placeholder'
  | 'name'
  | 'nearby'
  | 'none'

export type Confidence = 'high' | 'low'
export type ElementKind = 'native' | 'custom'

export interface FieldOption {
  /** Option label text only. `value` is read from HTMLOptionElement, never from a control. */
  label: string
  value: string
  disabled: boolean
  isPlaceholder?: boolean
}

export interface FormField {
  /** Stable, page-lifetime reference id (`sathi-field-N`). */
  id: string
  tagName: string
  kind: ElementKind
  /** Normalized control type: text, email, select, radio, checkbox-group, password, ... */
  type: string
  label: string
  labelSource: LabelSource
  labelConfidence: Confidence
  description?: string
  placeholder?: string
  name?: string
  required: boolean
  requiredHint?: boolean
  optionalHint?: boolean
  disabled: boolean
  readOnly: boolean
  visible: boolean
  options?: FieldOption[]
  optionsTruncated?: number
  sectionId: string
  sectionTitle: string
  parentTitle?: string
  formId?: string
  isGroup: boolean
  /** True for password / OTP / payment fields; Phase 2 must refuse these. */
  sensitive?: boolean
}

export interface FormSection {
  /** Deterministic from the section key, never from array position. */
  id: string
  title: string
  parentTitle?: string
  confidence?: Confidence
  fields: FormField[]
}

export interface PageInfo {
  tabId: number
  url: string
  hostname: string
  title: string
  restricted?: boolean
  reason?: string
}

export interface PageSnapshot {
  schemaVersion: 1
  tabId: number
  url: string
  hostname: string
  title: string
  sections: FormSection[]
  totalFields: number
  /** Date.now() at scan completion, used to drop out-of-order panel updates. */
  capturedAt: number
}
