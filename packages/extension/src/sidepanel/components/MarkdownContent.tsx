import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface MarkdownContentProps {
  content: string
}

const components: Components = {
  a: ({ href, children }) => {
    const safeHref = safeHttpsUrl(href)
    if (!safeHref) return <span>{children}</span>
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all font-medium text-sathi-accent-2 underline underline-offset-2"
      >
        {children}
      </a>
    )
  },
  img: ({ alt }) => <span>{alt}</span>,
  p: ({ children }) => <p className="mb-2 last:mb-0 whitespace-pre-wrap break-words">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-sathi-border pl-3 text-sathi-muted">
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-slate-100 p-2 text-[12px]">{children}</pre>
  ),
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {content}
    </ReactMarkdown>
  )
}

function safeHttpsUrl(href: string | undefined): string | null {
  if (!href) return null
  try {
    const url = new URL(href)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}
