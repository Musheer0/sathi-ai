import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_ASSISTANT_SETTINGS,
  loadAssistantSettings,
  saveAssistantSettings,
  type AssistantSettings,
} from '../api/settings'

export interface AssistantSettingsController {
  settings: AssistantSettings
  ready: boolean
  error: string | null
  update: (patch: Partial<AssistantSettings>) => Promise<void>
}

export function useAssistantSettings(): AssistantSettingsController {
  const [settings, setSettings] = useState(DEFAULT_ASSISTANT_SETTINGS)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void loadAssistantSettings().then(
      (stored) => {
        if (!active) return
        setSettings(stored)
        setReady(true)
      },
      () => {
        if (!active) return
        setError('Could not load assistant settings.')
        setReady(true)
      },
    )
    return () => { active = false }
  }, [])

  const update = useCallback(async (patch: Partial<AssistantSettings>): Promise<void> => {
    const next = { ...settings, ...patch }
    try {
      await saveAssistantSettings(next)
      setSettings(next)
      setError(null)
    } catch {
      setError('Could not save assistant settings.')
    }
  }, [settings])

  return { settings, ready, error, update }
}
