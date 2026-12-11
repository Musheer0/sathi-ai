import { afterEach, describe, expect, it } from 'vitest'
import { consumeDailySearchBudget, resetRateLimitsForTest } from './rateLimit.js'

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
