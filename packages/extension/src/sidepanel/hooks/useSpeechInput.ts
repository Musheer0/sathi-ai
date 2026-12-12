import { useCallback, useEffect, useRef, useState } from 'react'
import type { AssistantLanguage } from '../api/settings'

/**
 * Minimal Web Speech API surface. The DOM typings do not include
 * SpeechRecognition on all TypeScript versions, so we declare only what we use.
 */
interface SpeechAlternative {
  transcript: string
}
interface SpeechResult {
  isFinal: boolean
  readonly length: number
  [index: number]: SpeechAlternative
}
interface SpeechResultList {
  readonly length: number
  [index: number]: SpeechResult
}
interface SpeechResultEvent extends Event {
  resultIndex: number
  results: SpeechResultList
}
interface SpeechErrorEvent extends Event {
  error: string
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onstart: (() => void) | null
  onend: (() => void) | null
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: SpeechErrorEvent) => void) | null
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

export type SpeechInputError = 'unsupported' | 'denied' | 'failed'

export interface SpeechInputController {
  supported: boolean
  listening: boolean
  interim: string
  error: SpeechInputError | null
  start: () => void
  stop: () => void
}

interface SpeechInputOptions {
  language: AssistantLanguage
  onTranscript: (text: string) => void
  enabled?: boolean
}

function recognitionConstructor(): SpeechRecognitionConstructor | null {
  const scope = globalThis as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

export function speechLanguage(language: AssistantLanguage): string {
  if (language === 'kn') return 'kn-IN'
  if (language === 'en') return 'en-IN'
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('kn')) {
    return 'kn-IN'
  }
  return 'en-IN'
}

/**
 * Voice dictation for the composer. Transcripts land in the draft for review;
 * nothing is sent to the server until the user presses Send.
 */
export function useSpeechInput({ language, onTranscript, enabled = true }: SpeechInputOptions): SpeechInputController {
  const [supported] = useState(() => recognitionConstructor() !== null)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<SpeechInputError | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mountedRef = useRef(true)
  const transcriptRef = useRef(onTranscript)
  transcriptRef.current = onTranscript

  const stop = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition) return
    try {
      recognition.stop()
    } catch {
      // Already stopped.
    }
  }, [])

  useEffect(() => {
    if (!enabled) stop()
  }, [enabled, stop])

  const start = useCallback(() => {
    if (!enabled) return
    const Constructor = recognitionConstructor()
    if (!Constructor) {
      setError('unsupported')
      return
    }

    let recognition = recognitionRef.current
    if (!recognition) {
      recognition = new Constructor()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.onstart = () => {
        if (!mountedRef.current) return
        setError(null)
        setListening(true)
      }
      recognition.onend = () => {
        if (!mountedRef.current) return
        setListening(false)
        setInterim('')
      }
      recognition.onresult = (event) => {
        if (!mountedRef.current) return
        let finalText = ''
        let interimText = ''
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index]
          if (!result) continue
          const text = result[0]?.transcript ?? ''
          if (result.isFinal) finalText += text
          else interimText += text
        }
        setInterim(interimText.trim())
        const cleaned = finalText.replace(/\s+/gu, ' ').trim()
        if (cleaned) transcriptRef.current(cleaned)
      }
      recognition.onerror = (event) => {
        if (!mountedRef.current) return
        if (event.error === 'aborted') return
        setListening(false)
        setInterim('')
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') setError('denied')
        else setError('failed')
      }
      recognitionRef.current = recognition
    }

    recognition.lang = speechLanguage(language)
    setError(null)
    setInterim('')
    try {
      recognition.start()
    } catch {
      setError('failed')
    }
  }, [enabled, language])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const recognition = recognitionRef.current
      recognitionRef.current = null
      if (!recognition) return
      recognition.onstart = null
      recognition.onend = null
      recognition.onresult = null
      recognition.onerror = null
      try {
        recognition.abort()
      } catch {
        // Already stopped.
      }
    }
  }, [])

  return { supported, listening, interim, error, start, stop }
}
