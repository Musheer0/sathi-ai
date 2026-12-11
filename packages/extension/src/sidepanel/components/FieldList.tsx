import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import type { FormSection } from '@shared/types'
import { FieldSection } from './FieldSection'
import type { FieldInteraction } from '../hooks/useFieldInteraction'

interface FieldListProps {
  sections: FormSection[]
  query: string
  interaction: FieldInteraction
  selectedId: string | null
  panelHoverId: string | null
  externalHoverId: string | null
  activeField: string | null
}

function subsequenceMatch(haystack: string, needle: string): boolean {
  if (!needle) return true
  let index = 0
  for (const char of haystack) {
    if (char === needle[index]) index += 1
    if (index === needle.length) return true
  }
  return false
}

export function FieldList({
  sections, query, interaction, selectedId, panelHoverId, externalHoverId, activeField,
}: FieldListProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const listRef = useRef<HTMLDivElement | null>(null)
  const needle = query.trim().toLocaleLowerCase()

  const ordinals = useMemo(() => {
    const map = new Map<string, number>()
    let index = 0
    for (const section of sections) {
      for (const field of section.fields) {
        index += 1
        map.set(field.id, index)
      }
    }
    return map
  }, [sections])

  const filtered = useMemo(() => {
    if (!needle) return sections
    return sections
      .map((section) => ({
        ...section,
        fields: section.fields.filter((field) =>
          subsequenceMatch(
            `${field.label} ${section.title} ${field.type} ${field.description ?? ''}`.toLocaleLowerCase(),
            needle,
          ),
        ),
      }))
      .filter((section) => section.fields.length > 0)
  }, [sections, needle])

  const tabIndexes = useMemo(() => {
    const map = new Map<string, number>()
    let first = true
    for (const section of filtered) {
      for (const field of section.fields) {
        map.set(field.id, first ? 0 : -1)
        first = false
      }
    }
    return map
  }, [filtered])

  const allCollapsed = filtered.length > 0 && filtered.every((section) => collapsed.has(section.id))
  const toggleAll = (): void => {
    setCollapsed(allCollapsed ? new Set() : new Set(filtered.map((section) => section.id)))
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-sathi-field-row]') ?? [])
    if (rows.length === 0) return
    event.preventDefault()
    const current = rows.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'ArrowDown'
      ? Math.min(rows.length - 1, current + 1)
      : Math.max(0, current <= 0 ? 0 : current - 1)
    rows[next]?.focus()
  }

  if (filtered.length === 0) {
    return <p className="p-4 text-center text-[13px] text-sathi-muted">No fields match “{query}”.</p>
  }

  return (
    <div data-sathi-list role="listbox" aria-label="Form fields" className="sathi-scroll h-full overflow-y-auto" ref={listRef} onKeyDown={onListKeyDown}>
      <div className="sticky top-0 z-20 flex justify-end border-b border-sathi-border bg-white/95 px-3 py-1 backdrop-blur">
        <button
          type="button"
          onClick={toggleAll}
          className="flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-sathi-muted hover:bg-slate-100"
        >
          {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </button>
      </div>
      {filtered.map((section) => (
        <FieldSection
          key={section.id}
          section={section}
          ordinals={ordinals}
          query={query}
          interaction={interaction}
          selectedId={selectedId}
          panelHoverId={panelHoverId}
          externalHoverId={externalHoverId}
          activeField={activeField}
          open={!collapsed.has(section.id)}
          onToggle={() => setCollapsed((previous) => {
            const next = new Set(previous)
            if (next.has(section.id)) next.delete(section.id)
            else next.add(section.id)
            return next
          })}
          tabIndexes={tabIndexes}
        />
      ))}
    </div>
  )
}
