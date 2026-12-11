import { z } from 'zod'
import {
  type AgentEvent,
  type AgentRequest,
  type HighlightInstruction,
} from '@sathi/shared'
import type { AgentTool } from './types.js'
import { decodeRef, encodeRef } from '@sathi/shared'

const ModelHighlightInstructionSchema = z.object({
  ref: z.string().regex(/^@f\d+$/u),
  reason: z.string().max(90),
  kind: z.enum(['focus', 'info', 'warning', 'next']),
  order: z.number().int().nonnegative().optional(),
}).strict()
const HighlightFieldsInputSchema = z.object({
  mode: z.enum(['set', 'tour']),
  items: z.array(ModelHighlightInstructionSchema).max(8),
}).strict()

const ClearHighlightsInputSchema = z.object({}).strict()

type EmitAgentEvent = (event: AgentEvent) => Promise<void>

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const result = z.toJSONSchema(schema, { target: 'draft-7' })
  return result as Record<string, unknown>
}

function normalizeQuestion(value: string): string {
  return value.toLocaleLowerCase().replace(/\s+/gu, ' ').trim()
}

function explicitlyAskedAbout(question: string, field: HighlightInstruction & { label?: string }): boolean {
  const normalized = normalizeQuestion(question)
  if (
    normalized.includes(field.ref.toLocaleLowerCase()) ||
    normalized.includes(encodeRef(field.ref).toLocaleLowerCase())
  ) return true
  if (!field.label) return false
  const label = normalizeQuestion(field.label)
  if (label && normalized.includes(label)) return true
  const generic = new Set(['number', 'no', 'field', 'enter', 'input', 'details', 'information', 'your', 'the'])
  const anchors = label
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2 && !generic.has(word))
  return anchors.some((word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(word)}($|[^\\p{L}\\p{N}])`, 'u').test(normalized))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

function parseInput(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

export function createBaseTools(
  request: AgentRequest,
  latestQuestion: string,
  emit: EmitAgentEvent,
): AgentTool[] {
  const fields = new Map(
    request.snapshot.sections.flatMap((section) =>
      section.fields.map((field) => [field.ref, field] as const),
    ),
  )

  const highlightFields: AgentTool = {
    definition: {
      name: 'highlight_fields',
      description: 'Point to fields in the current snapshot. Never changes the page.',
      parameters: jsonSchema(HighlightFieldsInputSchema),
    },
    execute: async (rawInput) => {
      const parsed = HighlightFieldsInputSchema.safeParse(parseInput(rawInput))
      if (!parsed.success) return JSON.stringify({ error: 'Invalid highlight_fields arguments.' })

      const applied: HighlightInstruction[] = []
      const dropped: Array<{ ref: string; why: string }> = []
      const seen = new Set<string>()
      for (const instruction of parsed.data.items) {
        const ref = decodeRef(instruction.ref)
        if (!ref) {
          dropped.push({ ref: instruction.ref, why: 'not_in_current_snapshot' })
          continue
        }
        const field = fields.get(ref)
        if (!field) {
          dropped.push({ ref: instruction.ref, why: 'not_in_current_snapshot' })
          continue
        }
        if (seen.has(ref)) {
          dropped.push({ ref: instruction.ref, why: 'duplicate_ref' })
          continue
        }
        const canonicalInstruction = { ...instruction, ref }
        if (field.sensitive && !explicitlyAskedAbout(latestQuestion, { ...canonicalInstruction, label: field.label })) {
          dropped.push({ ref: instruction.ref, why: 'sensitive_field_not_explicitly_requested' })
          continue
        }
        seen.add(ref)
        applied.push({ ...canonicalInstruction, reason: instruction.reason.slice(0, 90) })
      }

      await emit({ type: 'highlight', mode: parsed.data.mode, items: applied })
      return JSON.stringify({ applied: applied.map((item) => encodeRef(item.ref)), dropped })
    },
  }

  const clearHighlights: AgentTool = {
    definition: {
      name: 'clear_highlights',
      description: 'Clear all agent field highlights from the current page.',
      parameters: jsonSchema(ClearHighlightsInputSchema),
    },
    execute: async (rawInput) => {
      const parsed = ClearHighlightsInputSchema.safeParse(parseInput(rawInput))
      if (!parsed.success) return JSON.stringify({ error: 'clear_highlights takes no arguments.' })
      await emit({ type: 'highlight', mode: 'clear', items: [] })
      return JSON.stringify({ cleared: true })
    },
  }

  return [highlightFields, clearHighlights]
}

export function formatUserStateLine(request: AgentRequest): string {
  const states = [
    request.userState.focusedRef ? `focused on ${encodeRef(request.userState.focusedRef)}` : null,
    request.userState.hoveredRef ? `hovering over ${encodeRef(request.userState.hoveredRef)}` : null,
    request.userState.pinnedRef ? `pinned ${encodeRef(request.userState.pinnedRef)}` : null,
  ].filter((state): state is string => state !== null)
  return `USER STATE: ${states.length ? states.join('; ') : 'no field is focused, hovered, or pinned'}`
}
