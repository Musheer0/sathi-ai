/**
 * Dev-only structural payload guard.
 *
 * Hard scope rule: we never read a control's current value, not even to compare
 * it. Instead the guard rejects payloads that contain a DOM node, a function,
 * or an unexpected `value` key. The only permitted `value` key is on a select
 * option descriptor (label + disabled), which is option metadata, not a field
 * value.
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
