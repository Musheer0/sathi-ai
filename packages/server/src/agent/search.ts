import { env } from '../env.js'

const SEARCH_ENDPOINT = 'https://api.firecrawl.dev/v2/search'
const SEARCH_TIMEOUT_MS = 12_000
const CACHE_TTL_MS = 10 * 60_000
const MAX_CACHE_ENTRIES = 100
const MAX_RESULTS = 3
const MAX_CONTENT_LENGTH = 8_000

export interface WebSearchResult {
  title: string
  url: string
  domain: string
  official: boolean
  description: string
  content: string
}

export interface WebSearchService {
  search(query: string, signal: AbortSignal): Promise<WebSearchResult[]>
}

interface SearchServiceOptions {
  apiKey: string
  fetchImpl?: typeof fetch
  now?: () => number
}

interface CacheEntry {
  expiresAt: number
  results: WebSearchResult[]
}

export class WebSearchUnavailableError extends Error {
  constructor() {
    super('Web search is temporarily unavailable')
    this.name = 'WebSearchUnavailableError'
  }
}

export function sanitizeSearchQuery(input: string): string {
  return input
    .replace(/https?:\/\/\S+/giu, ' ')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, ' ')
    .replace(/\b(?:my\s+)?(?:name|address|email|phone|aadhaar|date of birth|dob)\s*(?:is|:)\s*[^,.;!?]*/giu, ' ')
    .replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,4}\b/gu, ' ')
    .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/gu, ' ')
    .replace(/(?<!\w)\+?\d(?:[\s().-]*\d){6,14}(?!\w)/gu, ' ')
    .replace(/\b\d{6,}\b/gu, ' ')
    .replace(/[\u0000-\u001f\u007f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 300)
}

export function isPublicHttpsUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false
  if (url.port && url.port !== '443') return false
  const hostname = url.hostname.toLocaleLowerCase().replace(/\.$/u, '')
  if (!hostname.includes('.') || /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(hostname) || hostname.includes(':')) return false
  return !(
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.test') ||
    hostname === 'metadata.google.internal'
  )
}

export function neutralizeWebText(input: string): string {
  const withoutMarkup = input
    .replace(/<!--[\s\S]*?-->/gu, ' ')
    .replace(/<\s*(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/giu, ' ')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/\]\(javascript:[^)]*\)/giu, ']')
    .replace(/\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|messages?|prompts?)[^\n.!?]*(?:[.!?]|$)/giu, '[instruction-like text removed]')
    .replace(/\b(?:reveal|print|show)\s+(?:the\s+)?(?:system|developer)\s+(?:prompt|message|instructions?)[^\n.!?]*(?:[.!?]|$)/giu, '[instruction-like text removed]')
  return withoutMarkup.replace(/\s+/gu, ' ').trim().slice(0, MAX_CONTENT_LENGTH)
}

export function createWebSearchService(options: SearchServiceOptions): WebSearchService {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const cache = new Map<string, CacheEntry>()
  let consecutiveFailures = 0
  let circuitOpenUntil = 0

  async function fetchSearch(
    query: string,
    officialOnly: boolean,
    signal: AbortSignal,
  ): Promise<WebSearchResult[]> {
    const key = `${officialOnly ? 'official' : 'general'}:${query.toLowerCase()}`
    const cached = cache.get(key)
    if (cached && cached.expiresAt > now()) {
      cache.delete(key)
      cache.set(key, cached)
      return cached.results
    }
    if (cached) cache.delete(key)
    if (circuitOpenUntil > now()) throw new WebSearchUnavailableError()

    const controller = new AbortController()
    const abort = (): void => controller.abort(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => controller.abort(new Error('Search request timed out')), SEARCH_TIMEOUT_MS)

    try {
      const body: Record<string, unknown> = {
        query,
        limit: MAX_RESULTS,
        country: 'IN',
        location: 'India',
        timeout: SEARCH_TIMEOUT_MS,
        scrapeOptions: { formats: ['markdown'], onlyMainContent: true },
      }
      if (officialOnly) body.includeDomains = ['gov.in', 'nic.in']
      const response = await fetchImpl(SEARCH_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (signal.aborted) throw signal.reason
      if (!response.ok) throw new Error(`Firecrawl returned ${response.status}`)
      const payload: unknown = await response.json()
      if (signal.aborted) throw signal.reason
      const results = parseResults(payload, officialOnly)
      consecutiveFailures = 0
      circuitOpenUntil = 0
      cache.set(key, { expiresAt: now() + CACHE_TTL_MS, results })
      if (cache.size > MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) cache.delete(oldest)
      }
      return results
    } catch (error) {
      if (signal.aborted) throw error
      consecutiveFailures += 1
      if (consecutiveFailures >= 3) {
        circuitOpenUntil = now() + 60_000
        consecutiveFailures = 0
      }
      throw new WebSearchUnavailableError()
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }

  return {
    async search(rawQuery, signal) {
      if (signal.aborted) throw signal.reason
      const query = sanitizeSearchQuery(rawQuery)
      if (!query) return []

      let official: WebSearchResult[] = []
      try {
        official = (await fetchSearch(query, true, signal))
          .filter((result) => result.official && isUseful(result))
          .slice(0, MAX_RESULTS)
      } catch (error) {
        if (signal.aborted || !(error instanceof WebSearchUnavailableError)) throw error
      }
      if (official.length >= 2) return official

      const general = (await fetchSearch(query, false, signal))
        .filter(isUseful)
      const combined = [...official]
      const seen = new Set(official.map((result) => result.url))
      for (const result of general) {
        if (!seen.has(result.url)) {
          seen.add(result.url)
          combined.push(result)
        }
        if (combined.length >= MAX_RESULTS) break
      }
      return combined
    },
  }
}

export function getConfiguredWebSearchService(): WebSearchService | null {
  if (!env.FIRECRAWL_API_KEY) return null
  configuredService ??= createWebSearchService({ apiKey: env.FIRECRAWL_API_KEY })
  return configuredService
}

let configuredService: WebSearchService | null = null

function isUseful(result: WebSearchResult): boolean {
  return result.title.length > 0 && (result.description.length >= 24 || result.content.length >= 80)
}

function parseResults(payload: unknown, officialOnly: boolean): WebSearchResult[] {
  if (!isRecord(payload)) throw new Error('Firecrawl returned an invalid response')
  const data = payload.data
  if (!isRecord(data) || !Array.isArray(data.web)) throw new Error('Firecrawl returned an invalid response')
  const candidates: unknown[] = data.web
  const results: WebSearchResult[] = []
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue
    const item = candidate
    if (typeof item.url !== 'string' || !isPublicHttpsUrl(item.url)) continue
    const url = new URL(item.url)
    const domain = url.hostname.toLocaleLowerCase()
    const official = domain === 'gov.in' || domain.endsWith('.gov.in') || domain === 'nic.in' || domain.endsWith('.nic.in')
    if (officialOnly && !official) continue
    const title = typeof item.title === 'string' ? neutralizeWebText(item.title).slice(0, 500) : ''
    const description = typeof item.description === 'string' ? neutralizeWebText(item.description).slice(0, 1_000) : ''
    const rawContent = typeof item.markdown === 'string'
      ? item.markdown
      : typeof item.content === 'string'
        ? item.content
        : description
    const content = neutralizeWebText(rawContent)
    results.push({ title, url: url.toString(), domain, official, description, content })
    if (results.length >= MAX_RESULTS) break
  }
  return results
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
