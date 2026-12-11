import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { base, chromium, expect, type BrowserContext, type Page } from './playwright'

export interface ExtensionFixtures {
  context: BrowserContext
  page: Page
  extensionId: string
}

export const test = base.extend<ExtensionFixtures>({
  context: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'sathi-e2e-'))
    const extensionPath = resolve(process.cwd(), 'dist')
    const context = await chromium.launchPersistentContext(directory, {
      headless: true,
      channel: 'chromium',
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    })
    await use(context)
    await context.close()
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  },

  page: async ({ context }, use) => {
    const page = await context.newPage()
    await use(page)
    await page.close().catch(() => undefined)
  },

  extensionId: async ({ context }, use) => {
    let workers = context.serviceWorkers()
    if (workers.length === 0) {
      const worker = await context.waitForEvent('serviceworker', { timeout: 15_000 })
      workers = [worker]
    }
    const url = workers[0]!.url()
    const id = url.split('/')[2]
    expect(id).toBeTruthy()
    await use(id!)
  },
})

export { expect } from './playwright'
