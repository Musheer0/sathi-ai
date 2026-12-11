# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: extension.spec.ts >> dynamically added fields appear quickly without changing existing ids
- Location: e2e\extension.spec.ts:66:1

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByTestId('field-count')
Expected: "4 fields"
Received: "3 fields"
Timeout:  5000ms

Call log:
  - Expect "toHaveText" getByTestId('field-count') with timeout 5000ms
  - waiting for getByTestId('field-count')
    14 × locator resolved to <span data-testid="field-count" class="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">3 fields</span>
       - unexpected value "3 fields"

```

```yaml
- text: 3 fields
```

# Test source

```ts
  1   | import { expect, test } from './fixtures'
  2   | import { debugState, fieldIds, openPanel, panelFieldCount, tabIdFor } from './helpers'
  3   | 
  4   | const BASE = 'http://127.0.0.1:4174/test-pages'
  5   | 
  6   | test.beforeEach(async ({ page }) => {
  7   |   await page.goto(`${BASE}/simple.html?sathi-test=1`)
  8   | })
  9   | 
  10  | test('reports field counts per page', async ({ context, extensionId, page }) => {
  11  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/simple.html')
  12  |   const panel = await openPanel(context, extensionId, tabId)
  13  |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  14  |   await expect(panel.getByTestId('field-count')).toHaveText('6 fields')
  15  |   await expect(panel.getByTestId('section-count')).toHaveText('2 sections')
  16  |   await expect(panel.getByText('Email address')).toBeVisible()
  17  |   void page
  18  | })
  19  | 
  20  | test('uses safe fallback labels for unlabeled controls', async ({ context, extensionId, page }) => {
  21  |   await page.goto(`${BASE}/unlabeled.html?sathi-test=1`)
  22  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/unlabeled.html')
  23  |   const panel = await openPanel(context, extensionId, tabId)
  24  |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  25  |   await expect(panel.getByText('Enter your city')).toBeVisible()
  26  |   await expect(panel.getByText('First name')).toBeVisible()
  27  |   await expect(panel.getByText('Nearby text label').first()).toBeVisible()
  28  |   await expect(panel.getByText('Spoken label')).toBeVisible()
  29  |   await expect(panel.getByText('Text field 1')).toBeVisible()
  30  | })
  31  | 
  32  | test('groups the government form into radio and checkbox groups', async ({ context, extensionId, page }) => {
  33  |   await page.goto(`${BASE}/government.html?sathi-test=1`)
  34  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/government.html')
  35  |   const panel = await openPanel(context, extensionId, tabId)
  36  |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  37  |   const count = await panelFieldCount(panel)
  38  |   expect(count).toBeGreaterThan(60)
  39  |   await expect(panel.getByTestId('section-count')).toHaveText('8 sections')
  40  |   await expect(panel.getByText(/Radio group · 6 options/).first()).toBeVisible()
  41  |   await expect(panel.getByText(/Checkbox group · 2 options/).first()).toBeVisible()
  42  |   await expect(panel.getByText(/Dropdown · 3 options/).first()).toBeVisible()
  43  | })
  44  | 
  45  | test('the overlay matches the highlighted input within 4px', async ({ context, extensionId, page }) => {
  46  |   await page.goto(`${BASE}/highlight.html?sathi-test=1`)
  47  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/highlight.html')
  48  |   const panel = await openPanel(context, extensionId, tabId)
  49  |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  50  | 
  51  |   const target = page.locator('#normal')
  52  |   await panel.getByText('Normal input').hover()
  53  |   await expect.poll(async () => (await debugState(panel, tabId)).visible).toBe(true)
  54  | 
  55  |   const overlay = (await debugState(panel, tabId)).rect
  56  |   const input = await target.evaluate((element) => {
  57  |     const rect = element.getBoundingClientRect()
  58  |     return { x: rect.x - 3, y: rect.y - 3, width: rect.width + 6, height: rect.height + 6 }
  59  |   })
  60  |   expect(overlay).not.toBeNull()
  61  |   for (const key of ['x', 'y', 'width', 'height'] as const) {
  62  |     expect(Math.abs(overlay![key] - input[key])).toBeLessThanOrEqual(4)
  63  |   }
  64  | })
  65  | 
  66  | test('dynamically added fields appear quickly without changing existing ids', async ({ context, extensionId, page }) => {
  67  |   await page.goto(`${BASE}/dynamic.html?sathi-test=1`)
  68  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/dynamic.html')
  69  |   const panel = await openPanel(context, extensionId, tabId)
  70  |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  71  |   const before = await panelFieldCount(panel)
  72  |   const idsBefore = await fieldIds(panel, tabId)
  73  | 
  74  |   page.on('console', (message) => console.log('PAGE_CONSOLE', message.text()))
  75  |   panel.on('console', (message) => console.log('PANEL_CONSOLE', message.text()))
  76  |   await page.getByRole('button', { name: 'Add field (after 1s)' }).click()
  77  |   await page.waitForTimeout(2500)
  78  |   console.log('DEBUG_IDS_AFTER', await fieldIds(panel, tabId), 'DEBUG_OBSERVER', JSON.stringify((await debugState(panel, tabId)).observer))
> 79  |   await expect(panel.getByTestId('field-count')).toHaveText(`${before + 1} fields`, { timeout: 5000 })
      |                                                  ^ Error: expect(locator).toHaveText(expected) failed
  80  | 
  81  |   const idsAfter = await fieldIds(panel, tabId)
  82  |   for (const id of idsBefore) expect(idsAfter).toContain(id)
  83  | })
  84  | 
  85  | test('switching tabs updates the hostname', async ({ context, extensionId, page }) => {
  86  |   const tabId = await tabIdFor(context, extensionId, '/test-pages/simple.html')
  87  |   const panel = await openPanel(context, extensionId, tabId)
  88  |   await expect(panel.getByTestId('hostname')).toHaveText('127.0.0.1')
  89  | 
  90  |   const second = await context.newPage()
  91  |   await second.goto('http://localhost:4174/test-pages/simple.html')
  92  |   await second.bringToFront()
  93  |   const secondTabId = await tabIdFor(context, extensionId, 'localhost:4174/test-pages/simple.html')
  94  |   await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${secondTabId}`)
  95  |   await expect(panel.getByTestId('hostname')).toHaveText('localhost')
  96  | })
  97  | 
  98  | test('SPA navigation triggers a fresh snapshot', async ({ context, extensionId, page }) => {
  99  |   await page.goto(`${BASE}/dynamic.html?sathi-test=1`)
  100 |   const tabId = await tabIdFor(context, extensionId, '/test-pages/dynamic.html')
  101 |   const panel = await openPanel(context, extensionId, tabId)
  102 |   await expect(panel.getByTestId('status')).toHaveText('Ready')
  103 |   const before = await panel.getByTestId('hostname').getAttribute('title')
  104 |   expect(before).toContain('/test-pages/dynamic.html')
  105 | 
  106 |   await page.getByRole('button', { name: 'pushState navigation' }).click()
  107 |   await expect(panel.getByTestId('hostname')).toHaveAttribute('title', /\/step-2/)
  108 | })
  109 | 
```