/**
 * Dev-only structural payload guard.
 *
 * Control contents never cross the message boundary. The content script may
 * reduce a non-sensitive control locally to a boolean, but this guard rejects
 * DOM nodes, functions, and unexpected `value` keys in every payload.
 */
function isOptionDescriptor(value: object): boolean {
  return 'label' in value && 'disabled' in value && Object.keys(value).length <= 4
}

function scan(value: unknown, path: string): void {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function') throw new Error(`Unsafe function in message at ${path}`)
    return
  }
  if (typeof Node !== 'undefined' && value instanceof Node) {
    throw new Error(`DOM node cannot cross the messaging boundary at ${path}`)
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scan(item, `${path}[${index}]`))
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === 'function') throw new Error(`Unsafe function in message at ${path}.${key}`)
    if (key === 'value' && !isOptionDescriptor(value)) {
      throw new Error(`Unexpected value field in message at ${path}.${key}`)
    }
    scan(child, `${path}.${key}`)
  }
}

export function assertSafePayload(message: unknown): void {
  if (import.meta.env.DEV) scan(message, 'message')
}
