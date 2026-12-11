import { describe, expect, it } from 'vitest'
import { formatSSE, parseSSE } from './sse.js'

describe('SSE helpers', () => {
  it('formats and parses typed events and keeps an incomplete event for the next chunk', () => {
    const first = formatSSE({ type: 'text_delta', text: 'hello 🌍' })
    const { events, remainder } = parseSSE(`${first}data: {"type":"done"}`)
    expect(events).toEqual([{ type: 'text_delta', text: 'hello 🌍' }])
    expect(remainder).toBe('data: {"type":"done"}')
    expect(parseSSE(`${remainder}\n\n`).events).toEqual([{ type: 'done' }])
  })

  it('ignores SSE heartbeat comments', () => {
    expect(parseSSE(': ping\n\ndata: {"type":"done"}\n\n').events).toEqual([{ type: 'done' }])
  })
})
