import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'
import { resetRateLimitsForTest } from './rateLimit.js'

const installId = '9cbe05d6-d149-4e4b-b8ab-6e8c1fd7fb05'
const requestBody = {
  conversationId: '4a4b9ea8-5148-4efb-8801-c4510c69e854',
  messages: [{ role: 'user', content: 'hello' }],
  snapshot: {
    url: 'https://example.gov.in/app',
    hostname: 'example.gov.in',
    title: 'Application',
    capturedAt: 1,
    sections: [],
    totals: { fields: 0, required: 0, invalid: 0 },
  },
  pageContext: { headings: [], instructions: [], buttons: [] },
  userState: {},
  settings: { language: 'auto', webSearch: false },
}

const app = createApp(async (_request, emit, signal) => {
  if (signal.aborted) return
  await emit({ type: 'status', text: 'Preparing your answer…' })
  await emit({ type: 'text_delta', text: 'hello' })
  await emit({ type: 'done' })
})

afterEach(() => {
  resetRateLimitsForTest()
  vi.restoreAllMocks()
})

describe('agent endpoint', () => {
  it('streams status, text, and done events', async () => {
    const response = await app.request('/v1/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sathi-Install-Id': installId },
      body: JSON.stringify(requestBody),
    })
    const body = await response.text()
    expect(response.status).toBe(200)
    expect(body).toContain('"type":"status"')
    expect(body).toContain('"type":"text_delta","text":"hello"')
    expect(body).toContain('"type":"done"')
  })

  it('rejects invalid requests with 400', async () => {
    const response = await app.request('/v1/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sathi-Install-Id': installId },
      body: '{}',
    })
    expect(response.status).toBe(400)
  })

  it('rejects bodies larger than 60 KB', async () => {
    const response = await app.request('/v1/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sathi-Install-Id': installId },
      body: JSON.stringify({ ...requestBody, messages: [{ role: 'user', content: 'x'.repeat(61 * 1024) }] }),
    })
    expect(response.status).toBe(413)
  })

  it('allows localhost development origins and rejects unrelated origins', async () => {
    const allowed = await app.request('/health', { headers: { Origin: 'http://localhost:5173' } })
    const denied = await app.request('/health', { headers: { Origin: 'https://attacker.example' } })
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('does not log request content', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    await app.request('/v1/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sathi-Install-Id': installId },
      body: JSON.stringify({ ...requestBody, messages: [{ role: 'user', content: 'secret-user-message' }] }),
    })
    const output = log.mock.calls.flat().join(' ')
    expect(output).not.toContain('secret-user-message')
    expect(output).toContain('"promptVersion":"sathi-phase2-v1"')
  })

})
