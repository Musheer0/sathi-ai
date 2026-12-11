import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ASSISTANT_SETTINGS,
  loadAssistantSettings,
  saveAssistantSettings,
} from './api/settings'
import { assistantStrings, quickSuggestions } from './i18n'

describe('assistant settings', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uses the privacy-conscious defaults when no settings are stored', async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } },
    })

    await expect(loadAssistantSettings()).resolves.toEqual(DEFAULT_ASSISTANT_SETTINGS)
  })

  it('persists validated settings in extension local storage', async () => {
    const set = vi.fn(async () => undefined)
    vi.stubGlobal('chrome', { storage: { local: { get: vi.fn(), set } } })
    const settings = { language: 'kn' as const, webSearch: false, shareFilledState: false }

    await saveAssistantSettings(settings)

    expect(set).toHaveBeenCalledWith({ sathiAssistantSettings: settings })
  })

  it('falls back only invalid fields from a stored settings object', async () => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async () => ({
            sathiAssistantSettings: { language: 'fr', webSearch: false, shareFilledState: 'yes' },
          })),
        },
      },
    })

    await expect(loadAssistantSettings()).resolves.toEqual({
      language: 'auto',
      webSearch: false,
      shareFilledState: true,
    })
  })
})

describe('assistant localization', () => {
  it('localizes quick prompts and includes the highlighted-field suggestion only when relevant', () => {
    expect(quickSuggestions('en', false)).toEqual([
      'What should I fill first?',
      'Which required fields are missing?',
      'Check this page for mistakes',
    ])
    expect(quickSuggestions('kn', true)).toContain('ಹೈಲೈಟ್ ಮಾಡಿದ ಫೀಲ್ಡ್ ವಿವರಿಸಿ')
    expect(assistantStrings('kn').assistant).toBe('ಸಹಾಯಕ')
  })
})
