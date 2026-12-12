import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { LoaderCircle, Mic, Plus, Send, Square, X } from 'lucide-react'
import type { FillProposal, HighlightInstruction } from '@sathi/shared'
import type { SnapshotStatus } from '../hooks/usePageSnapshot'
import type { AssistantLanguage } from '../api/settings'
import type { AssistantSource, AssistantUiMessage } from '../assistantTypes'
import { assistantStrings, quickSuggestions } from '../i18n'
import { useSpeechInput } from '../hooks/useSpeechInput'
import { MarkdownContent } from './MarkdownContent'

const KIND_CLASS: Record<HighlightInstruction['kind'], string> = {
  focus: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  info: 'border-teal-200 bg-teal-50 text-teal-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  next: 'border-violet-200 bg-violet-50 text-violet-900',
}

interface AssistantViewProps {
  language: AssistantLanguage
  status: SnapshotStatus
  reason: string
  messages: AssistantUiMessage[]
  streaming: boolean
  statusText: string
  hasHighlightedField: boolean
  hasActiveHighlights: boolean
  fieldLabels: ReadonlyMap<string, string>
  tourState: { index: number; total: number; ref: string } | null
  onSend?: (question: string) => void
  onStop?: () => void
  onNewChat: () => void
  onRetry?: () => void
  onHoverField: (ref: string) => void
  onClearHover: () => void
  onPinField: (ref: string) => void
  onShowAll: (items: HighlightInstruction[]) => void
  onStartTour: (items: HighlightInstruction[]) => void
  onClearHighlights: () => void
  onTourPrevious: () => void
  onTourNext: () => void
  onExitTour: () => void
  onFill: (messageId: string, items: Array<{ ref: string; answer: string }>) => void
}

interface MessageProps {
  message: AssistantUiMessage
  index: number
  fieldLabels: ReadonlyMap<string, string>
  strings: ReturnType<typeof assistantStrings>
  onRetry?: () => void
  onHoverField: (ref: string) => void
  onClearHover: () => void
  onPinField: (ref: string) => void
  onShowAll: (items: HighlightInstruction[]) => void
  onStartTour: (items: HighlightInstruction[]) => void
  onFill: (messageId: string, items: Array<{ ref: string; answer: string }>) => void
}

export function AssistantView({
  language,
  status,
  reason,
  messages,
  streaming,
  statusText,
  hasHighlightedField,
  hasActiveHighlights,
  fieldLabels,
  tourState,
  onSend,
  onStop,
  onNewChat,
  onRetry,
  onHoverField,
  onClearHover,
  onPinField,
  onShowAll,
  onStartTour,
  onClearHighlights,
  onTourPrevious,
  onTourNext,
  onExitTour,
  onFill,
}: AssistantViewProps) {
  const strings = assistantStrings(language)
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const followOutputRef = useRef(true)
  const latestStreamingTextRef = useRef('')
  const [announcement, setAnnouncement] = useState('')
  const lastMessage = messages.at(-1)
  latestStreamingTextRef.current = lastMessage?.content ?? ''
  const suggestions = useMemo(
    () => quickSuggestions(language, hasHighlightedField),
    [language, hasHighlightedField],
  )
  const {
    supported: speechSupported,
    listening: speechListening,
    interim: speechInterim,
    error: speechError,
    start: speechStart,
    stop: speechStop,
  } = useSpeechInput({
    language,
    enabled: status !== 'restricted' && Boolean(onSend),
    onTranscript: (text) => setDraft((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text)),
  })
  const visibleDraft = speechListening && speechInterim
    ? `${draft.trim() ? `${draft.trimEnd()} ` : ''}${speechInterim}`
    : draft

  useEffect(() => {
    if (!followOutputRef.current) return
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, statusText])

  useEffect(() => {
    const composer = composerRef.current
    if (!composer) return
    composer.style.height = 'auto'
    composer.style.height = `${Math.max(Math.min(composer.scrollHeight, 128), 36)}px`
  }, [visibleDraft])

  useEffect(() => {
    if (!streaming) return
    const timer = setInterval(() => {
      setAnnouncement(latestStreamingTextRef.current.slice(-180))
    }, 650)
    return () => clearInterval(timer)
  }, [streaming])

  const send = (question: string): void => {
    const normalized = question.trim()
    if (!normalized || status === 'restricted' || !onSend) return
    if (speechListening) speechStop()
    onSend(normalized)
    setDraft('')
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    send(visibleDraft)
  }

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    send(visibleDraft)
  }

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={strings.chatLabel}>
      {(statusText || hasActiveHighlights) && (
        <div className="flex items-center justify-between gap-2 border-b border-sathi-border bg-white px-3 py-1.5">
          <p className="min-w-0 truncate text-[11px] text-sathi-muted" role="status">{statusText}</p>
          {hasActiveHighlights && (
            <button
              type="button"
              onClick={onClearHighlights}
              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-sathi-muted hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sathi-accent"
            >
              {strings.clearHighlights}
            </button>
          )}
        </div>
      )}
      {tourState && tourState.total > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-sathi-border bg-indigo-50/60 px-3 py-2" aria-label="Form field tour">
          <span className="min-w-0 truncate text-xs font-medium">
            {tourState.index + 1} of {tourState.total}: {fieldLabels.get(tourState.ref) ?? tourState.ref}
          </span>
          <div className="flex shrink-0 gap-1">
            <button type="button" disabled={tourState.index <= 0} onClick={onTourPrevious} className="rounded border border-indigo-200 px-2 py-1 text-[11px] disabled:opacity-40">{strings.previous}</button>
            <button type="button" disabled={tourState.index >= tourState.total - 1} onClick={onTourNext} className="rounded border border-indigo-200 px-2 py-1 text-[11px] disabled:opacity-40">{strings.next}</button>
            <button type="button" onClick={onExitTour} aria-label={strings.exit} className="rounded p-1 text-sathi-muted"><X size={14} /></button>
          </div>
        </div>
      )}

      {(status === 'restricted' || status === 'empty') && (
        <div role="status" className="border-b border-sathi-border bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {status === 'restricted'
            ? strings.restricted
            : strings.noFields}
          {reason && status === 'restricted' && <span className="mt-1 block text-[11px]">{reason}</span>}
        </div>
      )}

      <div
        ref={listRef}
        className="sathi-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3"
        aria-label={strings.chatLabel}
        onScroll={(event) => {
          const element = event.currentTarget
          followOutputRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48
        }}
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col justify-center">
            <h2 className="mb-3 text-center text-sm font-semibold">{strings.quickTitle}</h2>
            <SuggestionList suggestions={suggestions} onSelect={send} disabled={!onSend} />
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message, index) => (
              <Message
                key={message.id}
                message={message}
                index={index}
                fieldLabels={fieldLabels}
                strings={strings}
                onRetry={onRetry}
                onHoverField={onHoverField}
                onClearHover={onClearHover}
                onPinField={onPinField}
                onShowAll={onShowAll}
                onStartTour={onStartTour}
                onFill={onFill}
              />
            ))}
            {streaming && lastMessage?.role !== 'assistant' && (
              <p className="flex items-center gap-2 text-xs text-sathi-muted">
                <LoaderCircle size={14} className="animate-spin" /> Sathi is thinking…
              </p>
            )}
          </div>
        )}
      </div>
      <div className="border-t border-sathi-border bg-white p-2">
        {lastMessage?.role === 'assistant' && !streaming && (
          <div className="mb-1.5">
            <SuggestionList suggestions={suggestions} onSelect={send} compact />
          </div>
        )}
        {streaming && onStop && (
          <div className="mb-1.5 flex justify-end">
            <button
              type="button"
              onClick={onStop}
              className="flex items-center gap-1 rounded-full border border-sathi-border px-2.5 py-1 text-[11px] font-medium text-sathi-text hover:bg-slate-50"
            >
              <Square size={11} fill="currentColor" /> {strings.stop}
            </button>
          </div>
        )}
        {!onSend && <p role="status" className="mb-1.5 text-center text-[11px] text-sathi-muted">{strings.assistantUnavailable}</p>}
        {(speechListening || speechError) && (
          <p role="status" className="mb-1.5 flex items-start gap-1.5 px-0.5 text-[11px] leading-snug text-sathi-muted">
            {speechListening ? (
              <>
                <span aria-hidden="true" className="mt-1 h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-rose-500" />
                <span className="line-clamp-2 min-w-0">
                  {speechInterim ? `${strings.voiceListening}: ${speechInterim}` : strings.voiceListening}
                </span>
              </>
            ) : (
              <span className="text-rose-700">
                {speechError === 'denied'
                  ? strings.voiceDenied
                  : speechError === 'unsupported'
                    ? strings.voiceUnsupported
                    : strings.voiceError}
              </span>
            )}
          </p>
        )}
        <form onSubmit={onSubmit} className="rounded-xl border border-sathi-border bg-sathi-bg p-1.5 focus-within:border-sathi-accent focus-within:ring-2 focus-within:ring-teal-100">
          <label className="sr-only" htmlFor="assistant-composer">{strings.composerLabel}</label>
          <textarea
            ref={composerRef}
            id="assistant-composer"
            value={visibleDraft}
            maxLength={800}
            disabled={status === 'restricted' || !onSend}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={onComposerKeyDown}
            placeholder={strings.placeholder}
            rows={1}
            className="max-h-32 min-h-9 w-full resize-none overflow-y-auto bg-transparent px-1 text-[13px] leading-relaxed outline-none placeholder:text-slate-400 disabled:cursor-not-allowed disabled:opacity-50"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              {speechSupported && (
                <button
                  type="button"
                  onClick={speechListening ? speechStop : speechStart}
                  disabled={status === 'restricted' || !onSend}
                  aria-label={speechListening ? strings.voiceStop : strings.voiceStart}
                  aria-pressed={speechListening}
                  title={speechListening ? strings.voiceStop : strings.voiceStart}
                  className={`flex shrink-0 items-center rounded-md p-1 focus-visible:outline-2 focus-visible:outline-sathi-accent disabled:cursor-not-allowed disabled:opacity-40 ${
                    speechListening
                      ? 'bg-rose-50 text-rose-700'
                      : 'text-sathi-muted hover:bg-slate-100 hover:text-sathi-text'
                  }`}
                >
                  <Mic size={13} />
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft('')
                    onNewChat()
                  }}
                  aria-label={strings.newChat}
                  className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-sathi-muted hover:bg-slate-100 hover:text-sathi-text focus-visible:outline-2 focus-visible:outline-sathi-accent"
                >
                  <Plus size={12} /> {strings.newChat}
                </button>
              )}
              {draft.length >= 650 && (
                <span className="truncate text-[10px] text-amber-700" aria-live="off">
                  {strings.characterCount.replace('{count}', String(draft.length))}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={!draft.trim() || status === 'restricted' || !onSend}
              aria-label={strings.send}
              className="rounded-lg bg-sathi-accent px-3 py-1.5 text-xs font-medium text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sathi-accent"
            >
              <span className="flex items-center gap-1.5"><Send size={13} />{strings.send}</span>
            </button>
          </div>
        </form>
      </div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
    </section>
  )
}

function SuggestionList({
  suggestions, onSelect, disabled = false, compact = false,
}: { suggestions: string[]; onSelect: (question: string) => void; disabled?: boolean; compact?: boolean }) {
  return (
    <div className={compact
      ? 'sathi-scroll flex flex-nowrap gap-2 overflow-x-auto pb-0.5'
      : 'flex flex-wrap justify-center gap-2'}>
      {suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(suggestion)}
          className={`rounded-full border border-sathi-border bg-white px-3 py-1.5 text-[11px] leading-snug text-sathi-text hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sathi-accent ${compact ? 'shrink-0 whitespace-nowrap' : 'text-left'}`}
        >
          {suggestion}
        </button>
      ))}
    </div>
  )
}

function Message({
  message,
  index,
  fieldLabels,
  strings,
  onRetry,
  onHoverField,
  onClearHover,
  onPinField,
  onShowAll,
  onStartTour,
  onFill,
}: MessageProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const isUser = message.role === 'user'
  const highlightItems = message.highlights ?? []
  const skippedCount = message.skippedRefs?.length ?? 0
  return (
    <article className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[92%] min-w-0 rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
        isUser ? 'rounded-br-sm bg-indigo-600 text-white' : 'rounded-bl-sm border border-sathi-border bg-white text-sathi-text'
      }`}>
        {message.content ? (
          message.role === 'assistant'
            ? <MarkdownContent content={message.content} />
            : <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : message.streaming ? (
          <p className="flex items-center gap-2 text-sathi-muted"><LoaderCircle size={14} className="animate-spin" /> Sathi is thinking…</p>
        ) : null}
        {message.streaming && message.content && (
          <span className="ml-1 inline-block h-3 w-1 animate-pulse bg-sathi-accent align-middle" aria-hidden="true" />
        )}
        {message.searched && (
          <p className="mt-2 text-[10px] font-medium text-sathi-muted">{strings.searchIndicator}</p>
        )}
        {message.error && (
          <div role="alert" className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
            <p>{message.error.code === 'rate_limited' && message.error.retryAfterSeconds
              ? strings.retryWait.replace('{seconds}', String(message.error.retryAfterSeconds))
              : message.error.message}</p>
            {onRetry && <button type="button" onClick={onRetry} className="mt-1 font-semibold underline underline-offset-2">{strings.retry}</button>}
          </div>
        )}
        {highlightItems.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {highlightItems.map((item, itemIndex) => (
              <button
                key={`${message.id}-${item.ref}`}
                type="button"
                title={item.reason}
                onPointerEnter={() => onHoverField(item.ref)}
                onPointerLeave={onClearHover}
                onFocus={() => onHoverField(item.ref)}
                onBlur={onClearHover}
                onClick={() => onPinField(item.ref)}
                className={`max-w-full rounded-lg border px-2 py-1 text-left text-[10px] leading-snug focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sathi-accent ${KIND_CLASS[item.kind]}`}
              >
                <span className="mr-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-white/80 font-bold">{itemIndex + 1}</span>
                <span className="font-semibold">{fieldLabels.get(item.ref) ?? item.ref}</span>
                <span className="ml-1 opacity-80">{item.reason}</span>
              </button>
            ))}
          </div>
        )}
        {highlightItems.length >= 2 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => onShowAll(highlightItems)} className="text-[11px] font-medium text-sathi-accent-2 underline underline-offset-2">{strings.showAll}</button>
            <button type="button" onClick={() => onStartTour(highlightItems)} className="text-[11px] font-medium text-sathi-accent-2 underline underline-offset-2">{strings.startTour}</button>
          </div>
        )}
        {skippedCount > 0 && (
          <p className="mt-2 text-[11px] text-slate-500">{strings.skipped.replace('{count}', String(skippedCount))}</p>
        )}
        {message.fillProposals && message.fillProposals.length > 0 && (
          <FillProposalCard message={message} strings={strings} onFill={onFill} />
        )}
        {message.sources && message.sources.length > 0 && (
          <div className="mt-2 border-t border-sathi-border pt-2">
            <button
              type="button"
              aria-expanded={sourcesOpen}
              onClick={() => setSourcesOpen((open) => !open)}
              className="text-[11px] font-medium text-sathi-accent-2 underline underline-offset-2"
            >
              {strings.sources} ({message.sources.length})
            </button>
            {sourcesOpen && (
              <ul className="mt-1 space-y-1">
                {message.sources.map((source) => (
                  <SourceLink key={`${index}-${source.url}`} source={source} strings={strings} />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function FillProposalCard({
  message,
  strings,
  onFill,
}: {
  message: AssistantUiMessage
  strings: ReturnType<typeof assistantStrings>
  onFill: (messageId: string, items: Array<{ ref: string; answer: string }>) => void
}) {
  const proposals = message.fillProposals ?? []
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(proposals.map((proposal) => [proposal.ref, proposal.value])),
  )
  const [selected, setSelected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(proposals.map((proposal) => [proposal.ref, true])),
  )
  const [dismissed, setDismissed] = useState(false)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    setValues((previous) => {
      const next = { ...previous }
      let changed = false
      for (const proposal of proposals) {
        if (!(proposal.ref in next)) {
          next[proposal.ref] = proposal.value
          changed = true
        }
      }
      return changed ? next : previous
    })
    setSelected((previous) => {
      const next = { ...previous }
      let changed = false
      for (const proposal of proposals) {
        if (!(proposal.ref in next)) {
          next[proposal.ref] = true
          changed = true
        }
      }
      return changed ? next : previous
    })
  }, [proposals])

  useEffect(() => {
    if (message.fillStatus || message.fillError) setPending(false)
  }, [message.fillStatus, message.fillError])

  if (dismissed) return null
  const chosen = proposals.filter((proposal) => selected[proposal.ref] && values[proposal.ref]?.trim())

  if (message.fillStatus) {
    const applied = message.fillStatus.applied.length
    const skipped = message.fillStatus.skipped.length
    return (
      <div role="status" className="mt-2 rounded-lg border border-teal-200 bg-teal-50/70 p-2 text-[11px] text-teal-900">
        {applied > 0
          ? (applied === 1 ? strings.fillAppliedOne : strings.fillApplied.replace('{count}', String(applied)))
          : strings.fillNoneApplied}
        {skipped > 0 && (
          <span className="mt-0.5 block text-amber-800">
            {skipped === 1 ? strings.fillSkippedOne : strings.fillSkipped.replace('{count}', String(skipped))}
          </span>
        )}
      </div>
    )
  }

  return (
    <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/70 p-2">
      <p className="text-[11px] font-semibold text-teal-900">{strings.fillTitle}</p>
      <p className="mt-0.5 text-[10px] text-teal-800">{strings.fillDescription}</p>
      <ul className="mt-1.5 space-y-1.5">
        {proposals.map((proposal) => (
          <FillProposalRow
            key={proposal.ref}
            proposal={proposal}
            inputId={`fill-${message.id}-${proposal.ref}`}
            selected={selected[proposal.ref] !== false}
            value={values[proposal.ref] ?? proposal.value}
            strings={strings}
            onToggle={(checked) => setSelected((previous) => ({ ...previous, [proposal.ref]: checked }))}
            onChange={(value) => setValues((previous) => ({ ...previous, [proposal.ref]: value }))}
          />
        ))}
      </ul>
      {message.fillError && (
        <p role="alert" className="mt-1.5 text-[11px] text-rose-700">{strings.fillFailed}</p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-md px-2 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100"
        >
          {strings.fillCancel}
        </button>
        <button
          type="button"
          disabled={pending || chosen.length === 0}
          onClick={() => {
            if (chosen.length === 0) return
            setPending(true)
            onFill(message.id, chosen.map((proposal) => ({
              ref: proposal.ref,
              answer: (values[proposal.ref] ?? proposal.value).trim(),
            })))
          }}
          className="rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending
            ? strings.fillApproved
            : strings.fillApprove.replace('{count}', String(chosen.length))}
        </button>
      </div>
    </div>
  )
}

function FillProposalRow({
  proposal,
  inputId,
  selected,
  value,
  strings,
  onToggle,
  onChange,
}: {
  proposal: FillProposal
  inputId: string
  selected: boolean
  value: string
  strings: ReturnType<typeof assistantStrings>
  onToggle: (checked: boolean) => void
  onChange: (value: string) => void
}) {
  const choices = proposal.kind === 'select' || proposal.kind === 'radio-group'
    ? proposal.options ?? []
    : []
  const inputType = proposal.kind === 'number'
    ? 'number'
    : proposal.kind === 'date'
      ? 'date'
      : proposal.kind === 'time'
        ? 'time'
        : 'text'
  return (
    <li className="flex items-start gap-1.5">
      <input
        type="checkbox"
        checked={selected}
        onChange={(event) => onToggle(event.currentTarget.checked)}
        aria-label={proposal.label}
        className="mt-1.5 h-3 w-3 shrink-0 accent-teal-700"
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={inputId} className="block truncate text-[10px] font-medium text-slate-700">
          {proposal.label}
        </label>
        {choices.length > 0 ? (
          <select
            id={inputId}
            value={value}
            disabled={!selected}
            onChange={(event) => onChange(event.currentTarget.value)}
            className="mt-0.5 w-full rounded border border-teal-200 bg-white px-1.5 py-1 text-[11px] disabled:opacity-50"
          >
            {!choices.includes(value) && <option value={value}>{value}</option>}
            {choices.map((choice) => (
              <option key={choice} value={choice}>{choice}</option>
            ))}
          </select>
        ) : (
          <input
            id={inputId}
            type={inputType}
            value={value}
            maxLength={200}
            disabled={!selected}
            onChange={(event) => onChange(event.currentTarget.value)}
            className="mt-0.5 w-full rounded border border-teal-200 bg-white px-1.5 py-1 text-[11px] disabled:opacity-50"
          />
        )}
        {proposal.reason && (
          <p className="mt-0.5 truncate text-[10px] text-slate-500">{proposal.reason}</p>
        )}
        <span className="sr-only">{strings.fillValueLabel.replace('{field}', proposal.label)}</span>
      </div>
    </li>
  )
}

function SourceLink({ source, strings }: { source: AssistantSource; strings: ReturnType<typeof assistantStrings> }) {
  let url: URL | null = null
  try {
    const parsed = new URL(source.url)
    if (parsed.protocol === 'https:') url = parsed
  } catch {
    url = null
  }
  return (
    <li className="flex flex-wrap items-center gap-1 text-[10px]">
      {url ? (
        <a
          href={url.toString()}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 truncate text-sathi-text underline underline-offset-2"
        >
          {source.domain}
        </a>
      ) : (
        <span className="min-w-0 truncate text-sathi-text">{source.domain}</span>
      )}
      {source.official && <span className="rounded bg-emerald-50 px-1 text-emerald-700">{strings.official}</span>}
      <span className="sr-only">{source.title}</span>
    </li>
  )
}
