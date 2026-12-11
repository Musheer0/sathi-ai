const INSTALL_ID_KEY = 'sathiInstallId'
let installIdPromise: Promise<string> | undefined

export function getInstallId(): Promise<string> {
  installIdPromise ??= loadOrCreateInstallId()
  return installIdPromise
}

async function loadOrCreateInstallId(): Promise<string> {
  const stored = await chrome.storage.local.get(INSTALL_ID_KEY)
  const existing: unknown = stored[INSTALL_ID_KEY]
  if (typeof existing === 'string' && isUuid(existing)) return existing

  const installId = crypto.randomUUID()
  await chrome.storage.local.set({ [INSTALL_ID_KEY]: installId })
  return installId
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
