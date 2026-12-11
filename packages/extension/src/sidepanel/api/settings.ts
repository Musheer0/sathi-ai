export type AssistantLanguage = 'auto' | 'en' | 'kn'

export interface AssistantSettings {
  language: AssistantLanguage
  webSearch: boolean
  shareFilledState: boolean
}

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  language: 'auto',
  webSearch: true,
  shareFilledState: true,
}

const STORAGE_KEY = 'sathiAssistantSettings'

export async function loadAssistantSettings(): Promise<AssistantSettings> {
  const stored = await chrome.storage.local.get(STORAGE_KEY)
  return parseAssistantSettings(stored[STORAGE_KEY])
}

export async function saveAssistantSettings(settings: AssistantSettings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: settings })
}

function parseAssistantSettings(value: unknown): AssistantSettings {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_ASSISTANT_SETTINGS }
  const record = value as Record<string, unknown>
  return {
    language: record['language'] === 'en' || record['language'] === 'kn' || record['language'] === 'auto'
      ? record['language']
      : DEFAULT_ASSISTANT_SETTINGS.language,
    webSearch: typeof record['webSearch'] === 'boolean'
      ? record['webSearch']
      : DEFAULT_ASSISTANT_SETTINGS.webSearch,
    shareFilledState: typeof record['shareFilledState'] === 'boolean'
      ? record['shareFilledState']
      : DEFAULT_ASSISTANT_SETTINGS.shareFilledState,
  }
}
