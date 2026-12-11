import { useCallback, useState } from 'react'
import { EmptyState, type EmptyVariant } from './components/EmptyState'
import { FieldList } from './components/FieldList'
import { Header } from './components/Header'
import { PageInfo } from './components/PageInfo'
import { SearchBox } from './components/SearchBox'
import { useFieldInteraction } from './hooks/useFieldInteraction'
import { usePageSnapshot, type SnapshotStatus } from './hooks/usePageSnapshot'
import { testAgentServer } from './api/agentClient'

const DEV_STATES = new Set(['loading', 'empty', 'restricted', 'error'])

function devStatus(): SnapshotStatus | null {
  const raw = new URLSearchParams(location.search).get('state')
  return raw && DEV_STATES.has(raw) ? (raw as SnapshotStatus) : null
}

export function App() {
  const controller = usePageSnapshot()
  const interaction = useFieldInteraction(controller)
  const [query, setQuery] = useState('')
  const [serverTest, setServerTest] = useState('')
  const onQueryChange = useCallback((value: string) => setQuery(value), [])
  const status = devStatus() ?? controller.status
  const snapshot = controller.snapshot
  const sections = status === 'ready' ? (snapshot?.sections ?? []) : []
  const onTestServer = useCallback(async () => {
    if (controller.activeTabId === null) return
    setServerTest('Testing server…')
    try {
      setServerTest(await testAgentServer(controller.activeTabId))
    } catch (error: unknown) {
      setServerTest(error instanceof Error ? error.message : 'Server test failed')
    }
  }, [controller.activeTabId])

  return (
    <div className="flex h-full min-h-0 flex-col bg-sathi-bg text-sathi-text">
      <Header status={status} onRescan={controller.rescan} onTestServer={onTestServer} />
      {serverTest && <p role="status" className="border-b border-sathi-border px-3 py-1 text-xs">{serverTest}</p>}
      {controller.tourState && controller.tourState.total > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-sathi-border px-3 py-2" aria-label="Form field tour">
          <span className="text-xs font-medium">
            Step {controller.tourState.index + 1} of {controller.tourState.total}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              className="rounded border border-sathi-border px-2 py-1 text-xs disabled:opacity-40"
              disabled={controller.tourState.index <= 0}
              onClick={controller.tourPrevious}
            >
              Previous
            </button>
            <button
              type="button"
              className="rounded border border-sathi-border px-2 py-1 text-xs disabled:opacity-40"
              disabled={controller.tourState.index >= controller.tourState.total - 1}
              onClick={controller.tourNext}
            >
              Next
            </button>
            <button
              type="button"
              className="rounded bg-sathi-border px-2 py-1 text-xs"
              onClick={controller.exitTour}
            >
              Exit
            </button>
          </div>
        </div>
      )}
      {snapshot && (
        <PageInfo
          hostname={controller.info?.hostname ?? snapshot.hostname}
          url={controller.info?.url ?? snapshot.url}
          title={controller.info?.title || snapshot.title}
          fieldCount={snapshot.totalFields}
          sectionCount={snapshot.sections.length}
        />
      )}
      {(status === 'ready' || (status === 'empty' && sections.length > 0)) && <SearchBox onQueryChange={onQueryChange} />}
      <main className="min-h-0 flex-1" aria-label="Form fields">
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
      </main>
    </div>
  )
}
