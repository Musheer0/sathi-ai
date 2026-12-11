import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { streamSSE } from 'hono/streaming'
import { AgentRequestSchema } from '@sathi/shared'
import { env } from './env.js'
import { checkRateLimit } from './rateLimit.js'

type Bindings = { incoming: IncomingMessage }
type Variables = { requestId: string }

export const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()
const allowedExtensionOrigin = env.EXTENSION_ID ? `chrome-extension://${env.EXTENSION_ID}` : null
const devOrigin = /^http:\/\/localhost(?::\d+)?$/
const maxBodyBytes = 60 * 1024

app.use('*', cors({
  origin: (origin) => {
    if (allowedExtensionOrigin && origin === allowedExtensionOrigin) return origin
    if (env.NODE_ENV !== 'production' && devOrigin.test(origin)) return origin
    return null
  },
  allowHeaders: ['Content-Type', 'X-Sathi-Install-Id'],
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  maxAge: 600,
}))

app.use('*', async (c, next) => {
  const requestId = randomUUID()
  c.set('requestId', requestId)
  const startedAt = Date.now()
  await next()
  console.info(JSON.stringify({
    requestId,
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    durationMs: Date.now() - startedAt,
  }))
})

app.get('/health', (c) => c.json({ status: 'ok' }))

app.post('/v1/agent/chat', async (c) => {
  const declaredLength = Number(c.req.header('content-length') ?? 0)
  if (declaredLength > maxBodyBytes) return c.json({ error: 'Request body exceeds 60 KB' }, 413)

  const installId = c.req.header('X-Sathi-Install-Id')
  if (!installId || !zUuid(installId)) return c.json({ error: 'A valid X-Sathi-Install-Id is required' }, 400)
  const ip = c.env?.incoming?.socket.remoteAddress ?? 'unknown'
  const limit = checkRateLimit(ip, installId)
  if (!limit.allowed) {
    return c.json({
      error: limit.reason === 'daily' ? 'Daily request limit reached' : 'Too many requests',
      retryAfterSeconds: limit.retryAfterSeconds,
    }, 429, { 'Retry-After': String(limit.retryAfterSeconds) })
  }

  const rawBody = await c.req.raw.arrayBuffer()
  if (rawBody.byteLength > maxBodyBytes) return c.json({ error: 'Request body exceeds 60 KB' }, 413)

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(new TextDecoder().decode(rawBody)) as unknown
  } catch {
    return c.json({ error: 'Request body must be valid JSON' }, 400)
  }
  const parsed = AgentRequestSchema.safeParse(parsedJson)
  if (!parsed.success) return c.json({ error: 'Invalid agent request' }, 400)

  return streamSSE(c, async (stream) => {
    await stream.writeSSE({ data: JSON.stringify({ type: 'status', text: 'Preparing your answer…' }), event: 'message' })
    await stream.writeSSE({ data: JSON.stringify({ type: 'text_delta', text: 'hello' }), event: 'message' })
    await stream.writeSSE({ data: JSON.stringify({ type: 'done' }), event: 'message' })
  }, (error) => {
    console.error(JSON.stringify({ requestId: c.get('requestId'), error: 'SSE stream failed' }))
    throw error
  })
})

function zUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
