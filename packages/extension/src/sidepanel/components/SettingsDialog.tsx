import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { AssistantLanguage, AssistantSettings } from '../api/settings'
import { assistantStrings } from '../i18n'

interface SettingsDialogProps {
  language: AssistantLanguage
  settings: AssistantSettings
  ready: boolean
  error: string | null
  onClose: () => void
  onUpdate: (patch: Partial<AssistantSettings>) => Promise<void>
}

export function SettingsDialog({
  language, settings, ready, error, onClose, onUpdate,
}: SettingsDialogProps) {
  const strings = assistantStrings(language)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const [showShared, setShowShared] = useState(false)

  useEffect(() => {
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/30 p-3 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="max-h-[90%] w-full max-w-md overflow-y-auto rounded-sathi-card bg-white p-4 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="settings-title" className="text-sm font-semibold">{strings.settingsTitle}</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label={strings.close}
            onClick={onClose}
            className="rounded-lg p-2 text-sathi-muted hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sathi-accent"
          >
            <X size={16} />
          </button>
        </div>

        <label className="block text-xs font-medium" htmlFor="assistant-language">{strings.language}</label>
        <select
          id="assistant-language"
          value={settings.language}
          disabled={!ready}
          onChange={(event) => {
            const value = event.currentTarget.value
            if (value === 'auto' || value === 'en' || value === 'kn') void onUpdate({ language: value })
          }}
          className="mt-1 w-full rounded-lg border border-sathi-border bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-sathi-accent"
        >
          <option value="auto">{strings.auto}</option>
          <option value="en">{strings.english}</option>
          <option value="kn">{strings.kannada}</option>
        </select>

        <label className="mt-4 flex items-start gap-3 rounded-lg border border-sathi-border p-3">
          <input
            type="checkbox"
            checked={settings.webSearch}
            disabled={!ready}
            onChange={(event) => { void onUpdate({ webSearch: event.currentTarget.checked }) }}
            className="mt-0.5 accent-teal-700"
          />
          <span>
            <span className="block text-xs font-medium">{strings.allowSearch}</span>
            <span className="mt-1 block text-[11px] leading-relaxed text-sathi-muted">{strings.searchExplanation}</span>
          </span>
        </label>

        <label className="mt-3 flex items-start gap-3 rounded-lg border border-sathi-border p-3">
          <input
            type="checkbox"
            checked={settings.shareFilledState}
            disabled={!ready}
            onChange={(event) => { void onUpdate({ shareFilledState: event.currentTarget.checked }) }}
            className="mt-0.5 accent-teal-700"
          />
          <span>
            <span className="block text-xs font-medium">{strings.shareFilled}</span>
            <span className="mt-1 block text-[11px] leading-relaxed text-sathi-muted">{strings.filledExplanation}</span>
          </span>
        </label>

        <button
          type="button"
          aria-expanded={showShared}
          onClick={() => setShowShared((open) => !open)}
          className="mt-4 text-xs font-medium text-sathi-accent-2 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-sathi-accent"
        >
          {strings.whatShared}
        </button>
        {showShared && (
          <section aria-label={strings.sharedTitle} className="mt-2 rounded-lg bg-slate-50 p-3">
            <h3 className="text-xs font-semibold">{strings.sharedTitle}</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-sathi-muted">{strings.sharedText}</p>
          </section>
        )}
        {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error || strings.settingsError}</p>}
      </section>
    </div>
  )
}
