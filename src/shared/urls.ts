/** Shared by the background router and the side panel; no browser globals used. */

export function isRestrictedUrl(url: string): boolean {
  if (!url) return true
  const value = url.toLowerCase()
  return (
    value.startsWith('chrome://') ||
    value.startsWith('chrome-extension://') ||
    value.startsWith('about:') ||
    value.startsWith('view-source:') ||
    value.startsWith('file:') ||
    value.startsWith('edge://') ||
    value.startsWith('moz-extension://') ||
    value.startsWith('devtools://') ||
    value.includes('chromewebstore.google.com')
  )
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
