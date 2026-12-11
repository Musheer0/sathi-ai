import { RotateCw, Settings2, Wifi } from 'lucide-react'
import type { RefObject } from 'react'
import type { SnapshotStatus } from '../hooks/usePageSnapshot'

interface HeaderProps {
  status: SnapshotStatus
  onRescan: () => void
  onTestServer: () => void
  onOpenSettings: () => void
  settingsLabel: string
  settingsButtonRef: RefObject<HTMLButtonElement>
}

const STATUS_LABEL: Record<SnapshotStatus, string> = {
  loading: 'Scanning…',
  ready: 'Ready',
  empty: 'Ready',
  restricted: 'Restricted',
  error: 'Error',
}

const STATUS_CLASS: Record<SnapshotStatus, string> = {
  loading: 'bg-amber-50 text-amber-700 ring-amber-200',
  ready: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  empty: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  restricted: 'bg-slate-100 text-slate-600 ring-slate-200',
  error: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export function Header({
  status, onRescan, onTestServer, onOpenSettings, settingsLabel, settingsButtonRef,
}: HeaderProps) {
  const spinning = status === 'loading'
  return (
    <header className="flex items-center gap-2 border-b border-sathi-border bg-white px-3 py-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
        <defs>
          <linearGradient id="sathi-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#14b8a6" />
            <stop offset="1" stopColor="#6366f1" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#sathi-mark)" />
        <path d="M23 9c-2-2-5-3-8-2-4 1-6 5-5 9 1 3 4 5 7 5 4 1 6 3 5 5-1 2-4 3-7 1"
          fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <h1 className="text-[15px] font-semibold tracking-tight">Sathi AI</h1>
      <span data-testid="status" className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_CLASS[status]}`}>
        {STATUS_LABEL[status]}
      </span>
      <div className="ml-auto flex items-center gap-1">
        {import.meta.env.DEV && (
          <button
            type="button"
            onClick={onTestServer}
            aria-label="Test agent server"
            className="rounded-lg p-2 text-sathi-muted hover:bg-slate-100 hover:text-sathi-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sathi-accent"
          >
            <Wifi size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={onRescan}
          disabled={spinning}
          aria-label="Rescan page"
          className="rounded-lg p-2 text-sathi-muted hover:bg-slate-100 hover:text-sathi-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sathi-accent"
        >
          <RotateCw size={16} className={spinning ? 'animate-spin' : ''} />
        </button>
        <button
          ref={settingsButtonRef}
          type="button"
          onClick={onOpenSettings}
          aria-label={settingsLabel}
          className="rounded-lg p-2 text-sathi-muted hover:bg-slate-100 hover:text-sathi-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sathi-accent"
        >
          <Settings2 size={16} />
        </button>
      </div>
    </header>
  )
}
