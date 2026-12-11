import { ChevronRight } from 'lucide-react'
import type { FormSection } from '@shared/types'
import { FieldItem } from './FieldItem'
import type { FieldInteraction } from '../hooks/useFieldInteraction'

interface FieldSectionProps {
  section: FormSection
  ordinals: Map<string, number>
  query: string
  interaction: FieldInteraction
  selectedId: string | null
  panelHoverId: string | null
  externalHoverId: string | null
  activeField: string | null
  open: boolean
  onToggle: () => void
  tabIndexes: Map<string, number>
}

export function FieldSection({
  section, ordinals, query, interaction, selectedId, panelHoverId,
  externalHoverId, activeField, open, onToggle, tabIndexes,
}: FieldSectionProps) {
  return (
    <section aria-label={section.title} className="scroll-mt-12">
      <h3 className="sticky top-0 z-10 border-b border-sathi-border bg-white/95 backdrop-blur">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[12px] font-semibold uppercase tracking-wide text-sathi-muted hover:text-sathi-text"
        >
          <ChevronRight size={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
          <span className="min-w-0 flex-1 truncate" title={section.parentTitle ? `${section.parentTitle} › ${section.title}` : section.title}>
            {section.parentTitle && <span className="font-normal normal-case text-slate-400">{section.parentTitle} › </span>}
            {section.title}
          </span>
          <span className="rounded bg-slate-100 px-1.5 text-[10px] font-medium text-slate-500">{section.fields.length}</span>
        </button>
      </h3>
      {open && (
        <div className="space-y-1 p-2" role="group" aria-label={`${section.title} fields`}>
          {section.fields.map((field) => {
            let state: 'default' | 'hover' | 'externalHover' | 'selected' = 'default'
            if (field.id === externalHoverId) state = 'externalHover'
            if (field.id === panelHoverId) state = 'hover'
            if (field.id === selectedId) state = 'selected'
            return (
              <FieldItem
                key={field.id}
                field={field}
                ordinal={ordinals.get(field.id) ?? 0}
                query={query}
                state={state}
                activeField={activeField === field.id}
                interaction={interaction}
                tabIndex={tabIndexes.get(field.id) ?? -1}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}
