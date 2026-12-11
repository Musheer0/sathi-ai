import { AlertTriangle, FileSearch, LoaderCircle, ShieldX } from 'lucide-react'

export type EmptyVariant = 'loading' | 'empty' | 'restricted' | 'error'

interface EmptyStateProps {
  variant: EmptyVariant
  reason?: string
  onRetry?: () => void
}

export function EmptyState({ variant, reason, onRetry }: EmptyStateProps) {
  if (variant === 'loading') {
    return (
      <div className="p-4 space-y-3" aria-busy="true" aria-label="Scanning page">
        <div className="sathi-skeleton h-4 w-1/2 rounded" />
        <div className="sathi-skeleton h-3 w-3/4 rounded" />
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="sathi-skeleton h-10 w-full rounded-sathi-row" />
        ))}
        <p className="flex items-center gap-2 text-[12px] text-sathi-muted">
          <LoaderCircle size={14} className="animate-spin" /> Scanning this page…
        </p>
      </div>
    )
  }

  const content = {
    empty: {
      icon: <FileSearch size={28} />,
      title: 'No form fields found',
      text: 'This page does not appear to have any form fields we can inspect.',
    },
    restricted: {
      icon: <ShieldX size={28} />,
      title: 'Restricted page',
      text: reason || "Chrome doesn't let extensions inspect this page.",
    },
    error: {
      icon: <AlertTriangle size={28} />,
      title: 'Could not scan this page',
      text: reason || 'Something went wrong while inspecting this page.',
    },
  }[variant]

  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-sathi-muted">{content.icon}</div>
      <h2 className="text-[14px] font-semibold">{content.title}</h2>
      <p className="mt-1 text-[12px] leading-relaxed text-sathi-muted">{content.text}</p>
      {variant === 'error' && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-lg bg-sathi-accent px-3 py-1.5 text-[12px] font-medium text-white hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sathi-accent"
        >
          Retry
        </button>
      )}
    </div>
  )
}
