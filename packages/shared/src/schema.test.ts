import { describe, expect, it } from 'vitest'
import { AgentRequestSchema } from './schema.js'

const baseRequest = {
  conversationId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
  messages: [{ role: 'user', content: 'What next?' }],
  snapshot: {
    url: 'https://example.gov.in/app',
    hostname: 'example.gov.in',
    title: 'Application',
    capturedAt: Date.now(),
    sections: [{
      id: 's1',
      title: 'Personal',
      fields: [
        { ref: 'sathi-field-1', label: 'Password', kind: 'password', sensitive: true },
        { ref: 'sathi-field-2', label: 'Name', kind: 'text', sensitive: false, labelSource: 'label-for', required: true, disabled: false, readOnly: false },
      ],
    }],
    totals: { fields: 2, required: 1, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: {},
  settings: { language: 'auto', webSearch: true },
}

describe('AgentRequestSchema', () => {
  it('accepts minimal sensitive metadata and normal non-sensitive state', () => {
    expect(AgentRequestSchema.safeParse(baseRequest).success).toBe(true)
  })

  it('rejects private state attached to a sensitive field', () => {
    const invalid = {
      ...baseRequest,
      snapshot: {
        ...baseRequest.snapshot,
        sections: [{
          ...baseRequest.snapshot.sections[0],
          fields: [
            { ref: 'sathi-field-1', label: 'Password', kind: 'password', sensitive: true, filled: true },
            baseRequest.snapshot.sections[0].fields[1],
          ],
        }],
      },
    }
    expect(AgentRequestSchema.safeParse(invalid).success).toBe(false)
  })

  it('rejects URLs with query strings or fragments', () => {
    const invalid = structuredClone(baseRequest)
    invalid.snapshot.url = 'https://example.gov.in/app?session=private'
    expect(AgentRequestSchema.safeParse(invalid).success).toBe(false)
  })
})
