import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { HOVER_INTENT_DELAY_MS, HOVER_LEAVE_DELAY_MS } from '@shared/constants'
import type { PageSnapshotController } from './usePageSnapshot'

export interface HoverState {
  fieldId: string
  source: 'panel' | 'page'
}

export interface FieldInteraction {
  hovered: HoverState | null
  externalHoverId: string | null
  panelHoverId: string | null
  selectedId: string | null
  onPointerEnter: (fieldId: string) => void
  onPointerLeave: () => void
  onFocus: (fieldId: string) => void
  onBlur: () => void
  onSelect: (fieldId: string) => void
  onKeyDown: (event: KeyboardEvent, fieldId: string) => void
}

export function useFieldInteraction(controller: PageSnapshotController): FieldInteraction {
  const [hovered, setHovered] = useState<HoverState | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const fieldId = controller.hoveredFromPage
    if (!fieldId) {
      setHovered((previous) => (previous?.source === 'page' ? null : previous))
      return
    }
    setHovered({ fieldId, source: 'page' })
  }, [controller.hoveredFromPage])

  useEffect(() => {
    const onDocumentPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-sathi-field-row]')) return
      controller.clearPinned()
      setSelectedId(null)
    }
    document.addEventListener('pointerdown', onDocumentPointerDown)
    return () => {
      document.removeEventListener('pointerdown', onDocumentPointerDown)
      if (enterTimer.current) clearTimeout(enterTimer.current)
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [controller])

  const cancelEnter = (): void => {
    if (enterTimer.current) {
      clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
  }
  const cancelLeave = (): void => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
  }

  const onPointerEnter = (fieldId: string): void => {
    cancelLeave()
    cancelEnter()
    enterTimer.current = setTimeout(() => {
      enterTimer.current = null
      controller.highlight(fieldId)
      setHovered({ fieldId, source: 'panel' })
    }, HOVER_INTENT_DELAY_MS)
  }

  const onPointerLeave = (): void => {
    cancelEnter()
    cancelLeave()
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = null
      if (hovered?.source === 'panel') controller.clearHighlight()
      setHovered((previous) => (previous?.source === 'panel' ? null : previous))
    }, HOVER_LEAVE_DELAY_MS)
  }

  const onFocus = (fieldId: string): void => {
    cancelEnter()
    cancelLeave()
    controller.highlight(fieldId)
    setHovered({ fieldId, source: 'panel' })
  }

  const onBlur = (): void => {
    cancelEnter()
    cancelLeave()
    if (hovered?.source === 'panel') controller.clearHighlight()
    setHovered((previous) => (previous?.source === 'panel' ? null : previous))
  }

  const onSelect = (fieldId: string): void => {
    cancelEnter()
    cancelLeave()
    controller.focusField(fieldId)
    setSelectedId(fieldId)
  }

  const onKeyDown = (event: KeyboardEvent, fieldId: string): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(fieldId)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      controller.clearPinned()
      controller.clearHighlight()
      setSelectedId(null)
      setHovered(null)
    }
  }

  return {
    hovered,
    externalHoverId: hovered?.source === 'page' ? hovered.fieldId : null,
    panelHoverId: hovered?.source === 'panel' ? hovered.fieldId : null,
    selectedId,
    onPointerEnter,
    onPointerLeave,
    onFocus,
    onBlur,
    onSelect,
    onKeyDown,
  }
}
