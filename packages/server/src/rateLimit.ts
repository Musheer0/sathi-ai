const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 20
const MAX_DAILY_PER_INSTALL = 200

const requestWindows = new Map<string, number[]>()
const dailyCounts = new Map<string, { day: string; count: number }>()

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; reason: 'rate' | 'daily'; retryAfterSeconds: number }

export function checkRateLimit(ip: string, installId: string, now = Date.now()): RateLimitResult {
  const key = `${ip}:${installId}`
  const active = (requestWindows.get(key) ?? []).filter((timestamp) => now - timestamp < WINDOW_MS)
  if (active.length >= MAX_PER_WINDOW) {
    requestWindows.set(key, active)
    return { allowed: false, reason: 'rate', retryAfterSeconds: Math.max(1, Math.ceil((WINDOW_MS - (now - active[0])) / 1000)) }
  }
  active.push(now)
  requestWindows.set(key, active)

  const day = new Date(now).toISOString().slice(0, 10)
  const daily = dailyCounts.get(installId)
  const count = daily?.day === day ? daily.count : 0
  if (count >= MAX_DAILY_PER_INSTALL) {
    return { allowed: false, reason: 'daily', retryAfterSeconds: secondsUntilUtcDayEnd(now) }
  }
  dailyCounts.set(installId, { day, count: count + 1 })
  return { allowed: true }
}

function secondsUntilUtcDayEnd(now: number): number {
  const nextDay = new Date(now)
  nextDay.setUTCHours(24, 0, 0, 0)
  return Math.ceil((nextDay.getTime() - now) / 1000)
}

export function resetRateLimitsForTest(): void {
  requestWindows.clear()
  dailyCounts.clear()
}
