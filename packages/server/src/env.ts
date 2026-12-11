import 'dotenv/config'
import { z } from 'zod'

const extensionIdPattern = /^[a-p]{32}$/
const optionalValue = z.preprocess(
  (value) => value === '' ? undefined : value,
  z.string().min(1).optional(),
)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  AI: z.enum(['GROQ', 'GEMINI']).default('GROQ'),
  GROQ_API_KEY: optionalValue,
  GEMINI_API_KEY: optionalValue,
  FIRECRAWL_API_KEY: optionalValue,
  AGENT_MODEL: optionalValue,
  FAST_MODEL: optionalValue,
  EXTENSION_ID: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().regex(extensionIdPattern).optional(),
  ),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) {
  throw new Error(`Invalid server environment: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`)
}

if (parsed.data.NODE_ENV === 'production') {
  const required = [
    parsed.data.AI === 'GROQ' ? parsed.data.GROQ_API_KEY : parsed.data.GEMINI_API_KEY,
    parsed.data.FIRECRAWL_API_KEY,
    parsed.data.AGENT_MODEL,
    parsed.data.FAST_MODEL,
    parsed.data.EXTENSION_ID,
  ]
  if (required.some((value) => !value)) {
    throw new Error('Production requires the selected AI key, FIRECRAWL_API_KEY, AGENT_MODEL, FAST_MODEL, and EXTENSION_ID')
  }
}

export const env = parsed.data
