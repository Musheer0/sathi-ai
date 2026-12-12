import { describe, expect, it } from 'vitest'
import type { AgentEvent, AgentRequest } from '@sathi/shared'
import { createBaseTools } from './tools.js'

function publicField(
  ref: string,
  label: string,
  kind: string,
  extra: Record<string, unknown> = {},
): AgentRequest['snapshot']['sections'][number]['fields'][number] {
  return {
    ref,
    label,
    kind: kind as never,
    sensitive: false,
    labelSource: 'label-for',
    required: false,
    disabled: false,
    readOnly: false,
    ...extra,
  } as AgentRequest['snapshot']['sections'][number]['fields'][number]
}

const request: AgentRequest = {
  conversationId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
  messages: [{ role: 'user', content: 'Fill what you can' }],
  snapshot: {
    url: 'https://example.gov.in/app',
    hostname: 'example.gov.in',
    title: 'Application',
    capturedAt: Date.now(),
    sections: [{
      id: 'personal',
      title: 'Personal details',
      fields: [
        publicField('sathi-field-1', 'Full name', 'text'),
        publicField('sathi-field-2', 'State', 'select', { options: ['Karnataka', 'Kerala', 'Tamil Nadu'] }),
        publicField('sathi-field-3', 'Filing period', 'radio-group', { options: ['Monthly', 'Quarterly'] }),
        publicField('sathi-field-4', 'Documents', 'checkbox-group', { options: ['Invoice', 'Receipt', 'Cheque'] }),
        publicField('sathi-field-5', 'Start date', 'date'),
        publicField('sathi-field-6', 'Amount', 'number'),
        publicField('sathi-field-7', 'Custom widget', 'custom'),
        publicField('sathi-field-8', 'Disabled field', 'text', { disabled: true }),
        publicField('sathi-field-9', 'Read only field', 'text', { readOnly: true }),
        { ref: 'sathi-field-10', label: 'One-time password', kind: 'password', sensitive: true },
        publicField('sathi-field-11', 'Website', 'url'),
        publicField('sathi-field-12', 'Closed custom dropdown', 'select'),
      ],
    }],
    totals: { fields: 12, required: 0, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: {},
  settings: { language: 'auto', webSearch: false },
}

async function run(items: unknown[]): Promise<{
  result: Record<string, unknown>
  events: AgentEvent[]
}> {
  const events: AgentEvent[] = []
  const tools = createBaseTools(request, 'Fill what you can', async (event) => {
    events.push(event)
  })
  const tool = tools.find((entry) => entry.definition.name === 'propose_fill')
  if (!tool) throw new Error('propose_fill tool missing')
  const output = await tool.execute({ items }, new AbortController().signal)
  return { result: JSON.parse(output) as Record<string, unknown>, events }
}

describe('propose_fill', () => {
  it('emits reviewed proposals for eligible fields and matches option labels', async () => {
    const { result, events } = await run([
      { ref: '@f1', value: '  Asha   Rao ' },
      { ref: '@f2', value: 'karnataka' },
      { ref: '@f3', value: 'Quarterly' },
      { ref: '@f4', value: 'Invoice; Cheque' },
      { ref: '@f5', value: '2026-04-01' },
      { ref: '@f6', value: '1250.50' },
    ])

    expect(result['dropped']).toEqual([])
    expect(result['proposed']).toEqual([
      { ref: '@f1', label: 'Full name', value: 'Asha Rao' },
      { ref: '@f2', label: 'State', value: 'Karnataka' },
      { ref: '@f3', label: 'Filing period', value: 'Quarterly' },
      { ref: '@f4', label: 'Documents', value: 'Invoice, Cheque' },
      { ref: '@f5', label: 'Start date', value: '2026-04-01' },
      { ref: '@f6', label: 'Amount', value: '1250.50' },
    ])
    expect(events).toHaveLength(1)
    const event = events[0]
    expect(event?.type).toBe('fill_proposal')
    if (event?.type !== 'fill_proposal') throw new Error('wrong event')
    expect(event.items).toHaveLength(6)
    expect(event.items[1]).toMatchObject({
      ref: 'sathi-field-2',
      kind: 'select',
      value: 'Karnataka',
      options: ['Karnataka', 'Kerala', 'Tamil Nadu'],
    })
  })

  it('drops sensitive, disabled, read-only, unsupported and invalid proposals', async () => {
    const first = await run([
      { ref: '@f1', value: 'Asha' },
      { ref: '@f1', value: 'Asha again' },
      { ref: '@f2', value: 'Goa' },
      { ref: '@f5', value: '01/04/2026' },
      { ref: '@f6', value: 'twelve' },
      { ref: '@f7', value: 'anything' },
      { ref: '@f8', value: 'anything' },
      { ref: '@f9', value: 'anything' },
    ])
    const second = await run([
      { ref: '@f10', value: '123456' },
      { ref: '@f99', value: 'unknown' },
    ])

    expect(first.result['proposed']).toEqual([{ ref: '@f1', label: 'Full name', value: 'Asha' }])
    expect(second.result['proposed']).toEqual([])
    expect(first.result['dropped']).toEqual([
      { ref: '@f1', why: 'duplicate_ref' },
      { ref: '@f2', why: 'option_not_found' },
      { ref: '@f5', why: 'invalid_date' },
      { ref: '@f6', why: 'invalid_number' },
      { ref: '@f7', why: 'unsupported_kind' },
      { ref: '@f8', why: 'disabled_field' },
      { ref: '@f9', why: 'read_only_field' },
    ])
    expect(second.result['dropped']).toEqual([
      { ref: '@f10', why: 'sensitive_field' },
      { ref: '@f99', why: 'not_in_current_snapshot' },
    ])
    expect([...first.events, ...second.events]).toHaveLength(1)
  })

  it('rejects an over-limit batch without emitting a proposal', async () => {
    const items = Array.from({ length: 9 }, () => ({ ref: '@f1', value: 'Asha' }))
    const { result, events } = await run(items)
    expect(result).toEqual({ error: 'Invalid propose_fill arguments.' })
    expect(events).toEqual([])
  })

  it('accepts text-like native input kinds such as url', async () => {
    const { result, events } = await run([
      { ref: '@f11', value: 'https://example.gov.in/form' },
    ])
    expect(result['proposed']).toEqual([
      { ref: '@f11', label: 'Website', value: 'https://example.gov.in/form' },
    ])
    expect(events).toHaveLength(1)
  })

  it('accepts a user-approved label for a closed custom dropdown with no known options', async () => {
    const { result, events } = await run([
      { ref: '@f12', value: '  Regular   taxpayer ' },
    ])
    expect(result['proposed']).toEqual([
      { ref: '@f12', label: 'Closed custom dropdown', value: 'Regular taxpayer' },
    ])
    expect(events).toHaveLength(1)
  })
})
