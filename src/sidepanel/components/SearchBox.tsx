import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'

interface SearchBoxProps {
  onQueryChange: (query: string) => void
}

export function SearchBox({ onQueryChange }: SearchBoxProps) {
  const [raw, setRaw] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => onQueryChange(raw), 150)
    return () => clearTimeout(timer)
  }, [raw, onQueryChange])

  return (
    <div className="border-b border-sathi-border bg-white px-3 py-2">
      <div className="relative">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sathi-muted" />
        <input
          type="search"
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          placeholder="Find a field…"
          aria-label="Search fields"
          className="w-full rounded-lg border border-sathi-border bg-sathi-bg py-1.5 pl-8 pr-8 text-[13px] outline-none placeholder:text-slate-400 focus:border-sathi-accent focus:ring-2 focus:ring-teal-100"
        />
        {raw && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setRaw('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-sathi-muted hover:bg-slate-100"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
