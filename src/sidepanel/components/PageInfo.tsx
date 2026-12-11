interface PageInfoProps {
  hostname: string
  url: string
  title: string
  fieldCount: number
  sectionCount: number
}

export function PageInfo({ hostname, url, title, fieldCount, sectionCount }: PageInfoProps) {
  return (
    <section aria-label="Current page" className="border-b border-sathi-border bg-white px-3 py-2.5">
      <p data-testid="hostname" className="truncate text-[13px] font-semibold text-sathi-text" title={url || hostname}>{hostname || 'Unknown page'}</p>
      <p className="line-clamp-2 text-xs text-sathi-muted" title={title}>{title || 'No title'}</p>
      <div className="mt-2 flex gap-1.5">
        <span data-testid="field-count" className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">{fieldCount} fields</span>
        <span data-testid="section-count" className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{sectionCount} sections</span>
      </div>
    </section>
  )
}
