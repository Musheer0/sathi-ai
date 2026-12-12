import { expect, test } from './fixtures'
import { debugState, fieldIds, openPanel, panelFieldCount, tabIdFor } from './helpers'

const BASE = 'http://127.0.0.1:4174/test-pages'

test.beforeEach(async ({ page }) => {
  await page.goto(`${BASE}/simple.html?sathi-test=1`)
})

test('reports field counts per page', async ({ context, extensionId, page }) => {
  const tabId = await tabIdFor(context, extensionId, '/test-pages/simple.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  await expect(panel.getByTestId('field-count')).toHaveText('6 fields')
  await expect(panel.getByTestId('section-count')).toHaveText('2 sections')
  await expect(panel.getByText('Email address')).toBeVisible()
  void page
})

test('uses safe fallback labels for unlabeled controls', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/unlabeled.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/unlabeled.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  await expect(panel.getByText('Enter your city')).toBeVisible()
  await expect(panel.getByText('First name')).toBeVisible()
  await expect(panel.getByText('Nearby text label').first()).toBeVisible()
  await expect(panel.getByText('Spoken label')).toBeVisible()
  await expect(panel.getByText('Text field 1')).toBeVisible()
})

test('groups the government form into radio and checkbox groups', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/government.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/government.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  const count = await panelFieldCount(panel)
  expect(count).toBeGreaterThan(60)
  await expect(panel.getByTestId('section-count')).toHaveText('8 sections')
  await expect(panel.getByText(/Radio group · 6 options/).first()).toBeVisible()
  await expect(panel.getByText(/Checkbox group · 2 options/).first()).toBeVisible()
  await expect(panel.getByText(/Dropdown · 3 options/).first()).toBeVisible()
})

test('the overlay matches the highlighted input within 4px', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/highlight.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/highlight.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')

  const target = page.locator('#normal')
  await panel.getByText('Normal input').hover()
  await expect.poll(async () => (await debugState(panel, tabId)).visible).toBe(true)

  const overlay = (await debugState(panel, tabId)).rect
  const input = await target.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { x: rect.x - 3, y: rect.y - 3, width: rect.width + 6, height: rect.height + 6 }
  })
  expect(overlay).not.toBeNull()
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(overlay![key] - input[key])).toBeLessThanOrEqual(4)
  }
})

test('dynamically added fields appear quickly without changing existing ids', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/dynamic.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/dynamic.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  const before = await panelFieldCount(panel)
  const idsBefore = await fieldIds(panel, tabId)

  page.on('console', (message) => console.log('PAGE_CONSOLE', message.text()))
  panel.on('console', (message) => console.log('PANEL_CONSOLE', message.text()))
  await page.getByRole('button', { name: 'Add field (after 1s)' }).click()
  await page.waitForTimeout(2500)
  const dbg = await debugState(panel, tabId)
  console.log('DEBUG_IDS_AFTER', await fieldIds(panel, tabId), 'DEBUG_OBSERVER', JSON.stringify(dbg.observer), 'DEBUG_FLAGS', JSON.stringify(dbg.flags))
  await expect(panel.getByTestId('field-count')).toHaveText(`${before + 1} fields`, { timeout: 5000 })

  const idsAfter = await fieldIds(panel, tabId)
  for (const id of idsBefore) expect(idsAfter).toContain(id)
})

test('picks up fields generated after Calculate, including custom dropdowns, radios and file uploads', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/generated.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/generated.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  expect(await panelFieldCount(panel)).toBe(3)

  await page.getByRole('button', { name: 'Calculate' }).click()
  await expect(panel.getByTestId('field-count')).toHaveText('7 fields', { timeout: 10_000 })
  await expect(panel.getByText('Computed tax')).toBeVisible()
  await expect(panel.getByText('Filing frequency')).toBeVisible()
  await expect(panel.getByText('Supporting invoice')).toBeVisible()
  await expect(panel.getByText('Shadow field')).toBeVisible()
  await expect(panel.getByText(/Radio group · 2 options/)).toBeVisible()

  const filingRow = panel.locator('[data-field-id]').filter({ hasText: 'Filing frequency' }).first()
  await expect(filingRow.getByText(/Dropdown · 3 options/)).toBeVisible()
  await filingRow.getByRole('button', { name: 'Show options' }).click()
  await expect(filingRow.getByText('Quarterly')).toBeVisible()
})

test('fills approved values on the live page and skips read-only and file fields', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/generated.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/generated.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')

  await page.getByRole('button', { name: 'Calculate' }).click()
  await expect(panel.getByTestId('field-count')).toHaveText('7 fields', { timeout: 10_000 })

  const refFor = async (label: string): Promise<string> => {
    const value = await panel
      .locator('[data-field-id]')
      .filter({ hasText: label })
      .first()
      .getAttribute('data-field-id')
    if (!value) throw new Error(`No field row for ${label}`)
    return value
  }

  const items = [
    { fieldId: await refFor('Taxpayer category'), answer: 'Regular taxpayer' },
    { fieldId: await refFor('Net taxable income'), answer: '1250' },
    { fieldId: await refFor('Computed tax'), answer: '999' },
    { fieldId: await refFor('Filing frequency'), answer: 'Quarterly' },
    { fieldId: await refFor('Filing period'), answer: 'Quarterly' },
    { fieldId: await refFor('Supporting invoice'), answer: 'invoice.pdf' },
    { fieldId: await refFor('Shadow field'), answer: 'Late value' },
  ]

  const result = await panel.evaluate(async ({ targetTabId, fillItems }) => chrome.tabs.sendMessage(targetTabId, {
    type: 'FILL_FIELDS', tabId: targetTabId, origin: 'panel', items: fillItems,
  }), { targetTabId: tabId, fillItems: items }) as { applied: string[]; skipped: string[] }

  expect(result.applied).toHaveLength(5)
  expect(result.skipped).toHaveLength(2)
  expect(await page.locator('#taxpayer').inputValue()).toBe('regular')
  expect(await page.locator('#income').inputValue()).toBe('1250')
  expect(await page.locator('#filing-frequency').inputValue()).toBe('q')
  expect(await page.locator('input[name="period"][value="q"]').isChecked()).toBe(true)
  expect(await page.locator('#computed-tax').inputValue()).toBe('')
  expect(await page.locator('#shadow-input').inputValue()).toBe('Late value')
  expect(await page.locator('#invoice').evaluate((input) =>
    (input as HTMLInputElement).files?.length ?? 0)).toBe(0)
})

test('detects and fills a React-select style combobox input', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/react-select.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/react-select.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  await expect(panel.getByTestId('field-count')).toHaveText('1 fields')

  const row = panel.locator('[data-field-id]').filter({ hasText: 'Tax payer' }).first()
  await expect(row).toBeVisible()
  const fieldId = await row.getAttribute('data-field-id')
  if (!fieldId) throw new Error('No field row for Tax payer')

  const result = await panel.evaluate(async ({ targetTabId, items }) => chrome.tabs.sendMessage(targetTabId, {
    type: 'FILL_FIELDS', tabId: targetTabId, origin: 'panel', items,
  }), { targetTabId: tabId, items: [{ fieldId, answer: 'Composition taxpayer' }] }) as {
    applied: string[]
    skipped: string[]
  }

  expect(result.applied).toEqual([fieldId])
  expect(result.skipped).toEqual([])
  await expect(page.locator('#tax-value')).toHaveText('Composition taxpayer')
})

test('switching tabs updates the hostname', async ({ context, extensionId, page }) => {
  const tabId = await tabIdFor(context, extensionId, '/test-pages/simple.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('hostname')).toHaveText('127.0.0.1')

  const second = await context.newPage()
  await second.goto('http://localhost:4174/test-pages/simple.html')
  await second.bringToFront()
  const secondTabId = await tabIdFor(context, extensionId, 'localhost:4174/test-pages/simple.html')
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${secondTabId}`)
  await expect(panel.getByTestId('hostname')).toHaveText('localhost')
})

test('SPA navigation triggers a fresh snapshot', async ({ context, extensionId, page }) => {
  await page.goto(`${BASE}/dynamic.html?sathi-test=1`)
  const tabId = await tabIdFor(context, extensionId, '/test-pages/dynamic.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  const before = await panel.getByTestId('hostname').getAttribute('title')
  expect(before).toContain('/test-pages/dynamic.html')

  await page.getByRole('button', { name: 'pushState navigation' }).click()
  await expect(panel.getByTestId('hostname')).toHaveAttribute('title', /\/step-2/)
})

test('assistant settings and fields remain usable at narrow panel widths', async ({ context, extensionId }) => {
  const tabId = await tabIdFor(context, extensionId, '/test-pages/simple.html')
  const panel = await openPanel(context, extensionId, tabId)
  await expect(panel.getByTestId('status')).toHaveText('Ready')
  await panel.setViewportSize({ width: 400, height: 760 })

  await panel.getByRole('button', { name: 'Collapse all' }).click()
  await panel.getByRole('tab', { name: 'Assistant' }).click()
  await expect(panel.getByRole('heading', { name: 'What can I help with?' })).toBeVisible()

  await panel.getByRole('button', { name: 'Settings' }).click()
  const dialog = panel.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Language').selectOption('kn')
  await expect(panel.getByRole('tab', { name: 'ಸಹಾಯಕ' })).toBeVisible()
  await panel.keyboard.press('Escape')
  await expect(panel.getByRole('button', { name: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' })).toBeFocused()
  const composer = panel.getByRole('textbox', { name: 'ಸಾಥಿಗೆ ಸಂದೇಶ' })
  await expect(composer).toBeEnabled()
  await composer.fill('Draft remains available')

  for (const width of [320, 400, 480]) {
    await panel.setViewportSize({ width, height: 760 })
    await panel.getByRole('tab', { name: 'ಸಹಾಯಕ' }).click()
    await expect(composer).toHaveValue('Draft remains available')
    const overflows = await panel.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(overflows, `unexpected horizontal overflow at ${width}px`).toBe(false)
    await panel.getByRole('tab', { name: 'ಫೀಲ್ಡ್‌ಗಳು' }).click()
    await expect(panel.getByRole('button', { name: 'Expand all' })).toBeVisible()
  }

  await panel.setViewportSize({ width: 320, height: 600 })
  await panel.getByRole('tab', { name: 'ಸಹಾಯಕ' }).click()
  await expect(panel.getByRole('heading', { name: 'ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?' })).toBeVisible()
  await expect(composer).toBeVisible()
  const composerBox = await composer.boundingBox()
  expect(composerBox).not.toBeNull()
  expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(600)
})
