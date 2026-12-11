import { useCallback, useMemo, useRef, useState } from 'react'
import { EmptyState, type EmptyVariant } from './components/EmptyState'
import { FieldList } from './components/FieldList'
import { Header } from './components/Header'
import { PageInfo } from './components/PageInfo'
import { SearchBox } from './components/SearchBox'
import { AssistantView } from './components/AssistantView'
import { SettingsDialog } from './components/SettingsDialog'
import type { AssistantUiMessage } from './assistantTypes'
import { assistantStrings } from './i18n'
import { useFieldInteraction } from './hooks/useFieldInteraction'
import { usePageSnapshot, type SnapshotStatus } from './hooks/usePageSnapshot'
import { useAssistantSettings } from './hooks/useAssistantSettings'
import { testAgentServer } from './api/agentClient'
import type { HighlightInstruction } from '@sathi/shared'

const DEV_STATES = new Set(['loading', 'empty', 'restricted', 'error'])

function devStatus(): SnapshotStatus | null {
  const raw = new URLSearchParams(location.search).get('state')
  return raw && DEV_STATES.has(raw) ? (raw as SnapshotStatus) : null
}

export function App() {
  const controller = usePageSnapshot()
  const interaction = useFieldInteraction(controller)
  const settingsController = useAssistantSettings()
  const [activePanel, setActivePanel] = useState<'fields' | 'assistant'>('fields')
  const [query, setQuery] = useState('')
  const [serverTest, setServerTest] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [messages, setMessages] = useState<AssistantUiMessage[]>([])
  const [agentHighlightsActive, setAgentHighlightsActive] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const onQueryChange = useCallback((value: string) => setQuery(value), [])
  const strings = assistantStrings(settingsController.settings.language)
  const status = devStatus() ?? controller.status
  const applyHighlights = useCallback(async (
    items: HighlightInstruction[],
    mode: 'set' | 'tour',
  ) => {
    const result = await controller.setAgentHighlights(items, mode, mode === 'tour')
    if (result?.applied.length) setAgentHighlightsActive(true)
  }, [controller.setAgentHighlights])
  const onNewChat = useCallback(() => {
    setMessages([])
    controller.clearAgentHighlights()
    setAgentHighlightsActive(false)
  }, [controller.clearAgentHighlights])
  const snapshot = controller.snapshot
  const sections = status === 'ready' ? (snapshot?.sections ?? []) : []
  const fieldLabels = useMemo(() => new Map(
    (snapshot?.sections ?? []).flatMap((section) =>
      section.fields.map((field) => [field.id, field.label] as const),
    ),
  ), [snapshot])
  const onTestServer = useCallback(async () => {
    if (controller.activeTabId === null) return
    setServerTest('Testing server…')
    try {
      setServerTest(await testAgentServer(controller.activeTabId))
    } catch (error: unknown) {
      setServerTest(error instanceof Error ? error.message : 'Server test failed')
    }
  }, [controller.activeTabId])
  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
    settingsButtonRef.current?.focus()
  }, [])

  return (
    <div className="flex h-full min-h-0 flex-col bg-sathi-bg text-sathi-text">
      <Header
        status={status}
        onRescan={controller.rescan}
        onTestServer={onTestServer}
        onOpenSettings={() => setSettingsOpen(true)}
        settingsLabel={strings.settings}
        settingsButtonRef={settingsButtonRef}
      />
      {serverTest && <p role="status" className="border-b border-sathi-border px-3 py-1 text-xs">{serverTest}</p>}
      <div role="tablist" aria-label="Sathi views" className="grid grid-cols-2 gap-1 border-b border-sathi-border bg-white px-3 py-2">
        <button
          id="fields-tab"
          type="button"
          role="tab"
          aria-selected={activePanel === 'fields'}
          aria-controls="fields-panel"
          onClick={() => setActivePanel('fields')}
          className={`rounded-lg px-3 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-sathi-accent ${
            activePanel === 'fields' ? 'bg-teal-50 text-teal-800' : 'text-sathi-muted hover:bg-slate-50'
          }`}
        >
          {strings.fields}
        </button>
        <button
          id="assistant-tab"
          type="button"
          role="tab"
          aria-selected={activePanel === 'assistant'}
          aria-controls="assistant-panel"
          onClick={() => setActivePanel('assistant')}
          className={`rounded-lg px-3 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-sathi-accent ${
            activePanel === 'assistant' ? 'bg-indigo-50 text-indigo-800' : 'text-sathi-muted hover:bg-slate-50'
          }`}
        >
          {strings.assistant}
        </button>
      </div>
      {snapshot && (
        <PageInfo
          hostname={controller.info?.hostname ?? snapshot.hostname}
          url={controller.info?.url ?? snapshot.url}
          title={controller.info?.title || snapshot.title}
          fieldCount={snapshot.totalFields}
          sectionCount={snapshot.sections.length}
        />
      )}
      <main className="min-h-0 flex-1">
        <div
          id="fields-panel"
          role="tabpanel"
          aria-labelledby="fields-tab"
          aria-hidden={activePanel !== 'fields'}
          style={{ display: activePanel === 'fields' ? 'flex' : 'none' }}
          className="h-full min-h-0 flex-col"
        >
          {(status === 'ready' || (status === 'empty' && sections.length > 0)) && <SearchBox onQueryChange={onQueryChange} />}
          <div className="min-h-0 flex-1" aria-label="Form fields">
            {status === 'loading' || status === 'restricted' || status === 'error' || status === 'empty' ? (
              <EmptyState
                variant={status as EmptyVariant}
                reason={controller.reason}
                onRetry={controller.rescan}
              />
            ) : (
              <FieldList
                sections={sections}
                query={query}
                interaction={interaction}
                selectedId={interaction.selectedId}
                panelHoverId={interaction.panelHoverId}
                externalHoverId={interaction.externalHoverId}
                activeField={controller.activeField}
              />
            )}
          </div>
        </div>
        <div
          id="assistant-panel"
          role="tabpanel"
          aria-labelledby="assistant-tab"
          aria-hidden={activePanel !== 'assistant'}
          style={{ display: activePanel === 'assistant' ? 'block' : 'none' }}
          className="h-full min-h-0"
        >
          <AssistantView
            language={settingsController.settings.language}
            status={status}
            reason={controller.reason}
            messages={messages}
            streaming={false}
            statusText=""
            hasHighlightedField={Boolean(controller.activeField || interaction.selectedId)}
            hasActiveHighlights={agentHighlightsActive}
            fieldLabels={fieldLabels}
            tourState={controller.tourState}
            onNewChat={onNewChat}
            onHoverField={controller.highlight}
            onClearHover={controller.clearHighlight}
            onPinField={controller.pinField}
            onShowAll={(items) => { void applyHighlights(items, 'set') }}
            onStartTour={(items) => { void applyHighlights(items, 'tour') }}
            onClearHighlights={() => {
              controller.clearAgentHighlights()
              setAgentHighlightsActive(false)
            }}
            onTourPrevious={controller.tourPrevious}
            onTourNext={controller.tourNext}
            onExitTour={controller.exitTour}
          />
        </div>
      </main>
      {settingsOpen && (
        <SettingsDialog
          language={settingsController.settings.language}
          settings={settingsController.settings}
          ready={settingsController.ready}
          error={settingsController.error}
          onClose={closeSettings}
          onUpdate={settingsController.update}
        />
      )}
    </div>
  )
}
