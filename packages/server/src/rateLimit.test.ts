import { afterEach, describe, expect, it } from 'vitest'
import { checkRateLimit, consumeDailySearchBudget, resetRateLimitsForTest } from './rateLimit.js'

describe('daily search budget', () => {
  afterEach(() => resetRateLimitsForTest())

  it('limits each install independently and resets at the UTC day boundary', () => {
    const now = Date.UTC(2026, 0, 1, 12)

    for (let count = 0; count < 30; count += 1) {
      expect(consumeDailySearchBudget('install-a', now)).toBe(true)
    }
    expect(consumeDailySearchBudget('install-a', now)).toBe(false)
    expect(consumeDailySearchBudget('install-b', now)).toBe(true)
    expect(consumeDailySearchBudget('install-a', Date.UTC(2026, 0, 2))).toBe(true)
  })
})

describe('request rate limit', () => {
  afterEach(() => resetRateLimitsForTest())

  it('limits requests per install and IP within a sliding window', () => {
    const now = Date.UTC(2026, 0, 1, 12)

    for (let count = 0; count < 20; count += 1) {
      expect(checkRateLimit('127.0.0.1', 'install-a', now + count)).toEqual({ allowed: true })
    }
    expect(checkRateLimit('127.0.0.1', 'install-a', now + 20)).toMatchObject({
      allowed: false,
      reason: 'rate',
    })
    expect(checkRateLimit('127.0.0.1', 'install-b', now + 20)).toEqual({ allowed: true })
    expect(checkRateLimit('127.0.0.1', 'install-a', now + 60_001)).toEqual({ allowed: true })
  })
})
