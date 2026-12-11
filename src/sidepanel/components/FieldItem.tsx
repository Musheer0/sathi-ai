import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Circle, Lock } from 'lucide-react'
import type { FormField } from '@shared/types'
import { iconFor, typeLabel } from './fieldIcon'
import { HighlightedText } from './HighlightedText'
import type { FieldInteraction } from '../hooks/useFieldInteraction'

export type FieldVisualState = 'default' | 'hover' | 'externalHover' | 'selected'

interface FieldItemProps {
  field: FormField
  ordinal: number
  query: string
  state: FieldVisualState
  activeField: boolean
  interaction: FieldInteraction
  tabIndex: number
}

const STATE_CLASS: Record<FieldVisualState, string> = {
  default: 'border-transparent hover:bg-slate-50',
  hover: 'border-teal-300 bg-teal-50/70',
  externalHover: 'border-l-[3px] border-l-indigo-500 bg-indigo-50/70',
  selected: 'border-teal-400 bg-teal-50 ring-1 ring-teal-200',
}

export function FieldItem({
  field, ordinal, query, state, activeField, interaction, tabIndex,
}: FieldItemProps) {
  const Icon = iconFor(field.type)
  const [expanded, setExpanded] = useState(false)
  const rowRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (state !== 'externalHover') return
    const row = rowRef.current
    const container = row?.closest('[data-sathi-list]')
    if (!row || !container) return
    const rowRect = row.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    if (rowRect.top < containerRect.top) container.scrollTop -= containerRect.top - rowRect.top
    else if (rowRect.bottom > containerRect.bottom) container.scrollTop += rowRect.bottom - containerRect.bottom
  }, [state])

  const inferred = field.labelSource === 'nearby' || field.labelSource === 'name'
  const hasOptions = Boolean(field.options?.length)

  return (
    <div
      ref={rowRef}
      data-sathi-field-row
      data-field-id={field.id}
      role="option"
      aria-selected={state === 'selected'}
      tabIndex={tabIndex}
      title={field.label}
      className={`group rounded-sathi-row border px-2 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-teal-400 ${STATE_CLASS[state]}`}
      onPointerEnter={() => interaction.onPointerEnter(field.id)}
      onPointerLeave={() => interaction.onPointerLeave()}
      onFocus={() => interaction.onFocus(field.id)}
      onBlur={() => interaction.onBlur()}
      onClick={() => interaction.onSelect(field.id)}
      onKeyDown={(event) => interaction.onKeyDown(event, field.id)}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 w-5 shrink-0 text-right text-[11px] tabular-nums text-slate-400">{ordinal}</span>
        <Icon size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-sathi-accent" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-sathi-text">
              <HighlightedText text={field.label} query={query} />
            </span>
            {activeField && <Circle size={7} fill="currentColor" aria-label="Active field" className="shrink-0 text-indigo-500" />}
            {field.sensitive && <Lock size={11} aria-label="Sensitive field" className="shrink-0 text-slate-400" />}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-sathi-muted">
            <span>{typeLabel(field.type, field.options?.length, field.isGroup)}</span>
            {field.required && (
              <span className="rounded bg-rose-50 px-1 font-medium text-rose-600">Required</span>
            )}
            {!field.required && <span className="text-slate-400">Optional</span>}
            {field.disabled && <span className="rounded bg-slate-100 px-1 text-slate-500">disabled</span>}
            {field.readOnly && <span className="rounded bg-slate-100 px-1 text-slate-500">read-only</span>}
            {inferred && <span className="rounded bg-amber-50 px-1 text-amber-700">inferred</span>}
          </div>
        </div>
        {hasOptions && (
          <button
            type="button"
            aria-label={expanded ? 'Hide options' : 'Show options'}
            aria-expanded={expanded}
            onClick={(event) => {
              event.stopPropagation()
              setExpanded((value) => !value)
            }}
            className="rounded p-0.5 text-sathi-muted hover:bg-slate-100"
          >
            <ChevronDown size={14} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {expanded && hasOptions && (
        <ul className="mt-1.5 ml-7 space-y-0.5 border-l border-sathi-border pl-2 text-[11px] text-sathi-muted">
          {field.options!.map((option, index) => (
            <li key={`${field.id}-option-${index}`} className="truncate" title={option.label}>
              <HighlightedText text={option.label} query={query} />
            </li>
          ))}
          {field.optionsTruncated ? (
            <li className="italic">+{field.optionsTruncated} more options</li>
          ) : null}
        </ul>
      )}
    </div>
  )
}
