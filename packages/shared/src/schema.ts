import { z } from 'zod'

export const fieldKinds = [
  'text',
  'email',
  'tel',
  'url',
  'search',
  'number',
  'date',
  'time',
  'month',
  'week',
  'datetime-local',
  'select',
  'textarea',
  'radio-group',
  'checkbox',
  'checkbox-group',
  'file',
  'password',
  'range',
  'color',
  'custom',
] as const

export const labelSources = [
  'label-for',
  'label-wrap',
  'aria-labelledby',
  'aria-label',
  'placeholder',
  'name',
  'nearby',
  'none',
] as const

const refSchema = z.string().regex(/^sathi-field-\d+$/)

const commonField = {
  ref: refSchema,
  label: z.string().max(500),
  kind: z.enum(fieldKinds),
  sensitive: z.boolean(),
}

const sensitiveFieldSchema = z.object({
  ...commonField,
  sensitive: z.literal(true),
}).strict()

const publicFieldSchema = z.object({
  ...commonField,
  sensitive: z.literal(false),
  labelSource: z.enum(labelSources),
  required: z.boolean(),
  disabled: z.boolean(),
  readOnly: z.boolean(),
  filled: z.boolean().optional(),
  invalid: z.boolean().optional(),
  description: z.string().max(1000).optional(),
  options: z.array(z.string().max(300)).max(40).optional(),
  optionsTruncated: z.number().int().nonnegative().optional(),
  placeholder: z.string().max(300).optional(),
}).strict()

export const AgentFieldSchema = z.discriminatedUnion('sensitive', [
  sensitiveFieldSchema,
  publicFieldSchema,
])

export const SnapshotForAgentSchema = z.object({
  url: z.string().url().refine((value) => {
    const parsed = new URL(value)
    return parsed.search === '' && parsed.hash === '' && value === `${parsed.origin}${parsed.pathname}`
  }, 'URL must contain only origin and pathname'),
  hostname: z.string().min(1).max(253),
  title: z.string().max(500),
  capturedAt: z.number().int().nonnegative(),
  sections: z.array(z.object({
    id: z.string().max(200),
    title: z.string().max(500),
    parentTitle: z.string().max(500).optional(),
    fields: z.array(AgentFieldSchema),
  })),
  totals: z.object({
    fields: z.number().int().nonnegative(),
    required: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
  }),
})

export const PageContextSchema = z.object({
  headings: z.array(z.string().max(500)).max(100),
  instructions: z.array(z.string().max(300)).max(100),
  buttons: z.array(z.string().max(200)).max(100),
  stepIndicator: z.string().max(200).optional(),
  language: z.string().max(35).optional(),
}).superRefine((context, ctx) => {
  const total = context.instructions.reduce((length, item) => length + item.length, 0)
  if (total > 3000) {
    ctx.addIssue({ code: 'custom', message: 'Instruction text exceeds 3000 characters' })
  }
})

export const UserStateSchema = z.object({
  focusedRef: refSchema.optional(),
  hoveredRef: refSchema.optional(),
  hoveredControl: z.string().max(180).optional(),
  hoveredSection: z.string().max(180).optional(),
  pinnedRef: refSchema.optional(),
})

export const AgentContextSchema = z.object({
  snapshot: SnapshotForAgentSchema,
  pageContext: PageContextSchema,
  userState: UserStateSchema,
})

export const AgentRequestSchema = z.object({
  conversationId: z.string().uuid(),
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(8000),
  })).max(12),
  snapshot: SnapshotForAgentSchema,
  pageContext: PageContextSchema,
  userState: UserStateSchema,
  settings: z.object({
    language: z.enum(['auto', 'en', 'kn']),
    webSearch: z.boolean(),
  }),
})

export const HighlightInstructionSchema = z.object({
  ref: refSchema,
  reason: z.string().max(90),
  kind: z.enum(['focus', 'info', 'warning', 'next']),
  order: z.number().int().nonnegative().optional(),
})

/** A value the model proposes for one field. Nothing is filled until the user approves it. */
export const FillProposalSchema = z.object({
  ref: refSchema,
  label: z.string().max(300),
  kind: z.enum(fieldKinds),
  value: z.string().min(1).max(200),
  reason: z.string().max(120).optional(),
  options: z.array(z.string().max(300)).max(40).optional(),
})

export const SourceSchema = z.object({
  title: z.string().max(500),
  url: z.string().url(),
  domain: z.string().max(253),
  official: z.boolean(),
})

export const AgentEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('status'), text: z.string().max(500) }),
  z.object({ type: z.literal('text_delta'), text: z.string().max(10000) }),
  z.object({
    type: z.literal('highlight'),
    mode: z.enum(['set', 'tour', 'clear']),
    items: z.array(HighlightInstructionSchema).max(8),
  }),
  z.object({ type: z.literal('fill_proposal'), items: z.array(FillProposalSchema).max(8) }),
  z.object({ type: z.literal('sources'), items: z.array(SourceSchema).max(4) }),
  z.object({ type: z.literal('done'), usage: z.record(z.string(), z.number()).optional() }),
  z.object({ type: z.literal('error'), code: z.string().max(100), message: z.string().max(500) }),
])

export type SnapshotForAgent = z.infer<typeof SnapshotForAgentSchema>
export type PageContext = z.infer<typeof PageContextSchema>
export type UserState = z.infer<typeof UserStateSchema>
export type AgentContext = z.infer<typeof AgentContextSchema>
export type AgentRequest = z.infer<typeof AgentRequestSchema>
export type HighlightInstruction = z.infer<typeof HighlightInstructionSchema>
export type FillProposal = z.infer<typeof FillProposalSchema>
export type AgentEvent = z.infer<typeof AgentEventSchema>
export type AgentField = z.infer<typeof AgentFieldSchema>

export const validateAgentRequest = (value: unknown): AgentRequest => AgentRequestSchema.parse(value)
export const validateAgentEvent = (value: unknown): AgentEvent => AgentEventSchema.parse(value)
export const validateHighlightInstruction = (value: unknown): HighlightInstruction =>
  HighlightInstructionSchema.parse(value)
